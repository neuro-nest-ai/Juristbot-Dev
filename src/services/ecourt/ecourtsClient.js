const axios = require('axios');
const { q } = require('./ecourtDb');
const { EcourtError } = require('./validate');

const P = '/api/partner';
const enc = encodeURIComponent;
/** Act keys look like "2023/45" (year/number) and go into the path as they are. */
const actKey = (k) => String(k).split('/').map(enc).join('/');

const PATHS = {
  // Cases
  search: `${P}/search`,
  capabilities: `${P}/search/capabilities`,
  enums: `${P}/enums`,
  caseDetail: (cnr) => `${P}/case/${cnr}`,
  provisions: (cnr) => `${P}/case/${cnr}/provisions`,
  order: (cnr, f) => `${P}/case/${cnr}/order/${enc(f)}`,
  orderAi: (cnr, f) => `${P}/case/${cnr}/order-ai/${enc(f)}`,
  orderMd: (cnr, f) => `${P}/case/${cnr}/order-md/${enc(f)}`,
  refresh: (cnr) => `${P}/case/${cnr}/refresh`,
  bulkRefresh: `${P}/case/bulk-refresh`,
  bulkRefreshStatus: `${P}/case/bulk-refresh-status`,
  // Cause list
  states: `${P}/causelist/court-structure/states`,
  districts: (s) => `${P}/causelist/court-structure/states/${enc(s)}/districts`,
  complexes: (s, d) => `${P}/causelist/court-structure/states/${enc(s)}/districts/${enc(d)}/complexes`,
  courts: (s, d, c) => `${P}/causelist/court-structure/states/${enc(s)}/districts/${enc(d)}/complexes/${enc(c)}/courts`,
  availableDates: `${P}/causelist/available-dates`,
  causeSearch: `${P}/causelist/search`,
  cnrBatch: `${P}/causelist/cnr/batch`,
  // Electoral
  electoralSearch: `${P}/electoral/search`,
  epic: (e) => `${P}/electoral/epic/${enc(e)}`,
  electoralCapabilities: `${P}/electoral/capabilities`,
  // LegalCheck
  lcSubmit: `${P}/legal-check`,
  lcList: process.env.ECOURT_PATH_LC_LIST || `${P}/legal-check`,
  lcModels: process.env.ECOURT_PATH_LC_MODELS || `${P}/legal-check/models`,
  lcStatus: (c) => `${P}/legal-check/${enc(c)}`,
  lcReport: (c) => `${P}/legal-check/${enc(c)}/report`,
  lcLog: (c) => `${P}/legal-check/${enc(c)}/log`,
  // Acts & Sections
  actSection: (k, n) => `${P}/acts/${actKey(k)}/sections/${enc(n)}`,
  sectionsBatch: `${P}/acts/sections/batch`,
  sectionEquivalents: (k, n) => `${P}/acts/${actKey(k)}/sections/${enc(n)}/equivalents`,
  resolveAct: `${P}/acts/resolve`,
  searchSections: `${P}/acts/search`,
  corpusStatus: process.env.ECOURT_PATH_ACTS_STATUS || `${P}/acts/status`,
};

const http = axios.create({ paramsSerializer: { indexes: null } });
const baseUrl = () => (process.env.ECOURTS_BASE_URL || 'https://webapi.ecourtsindia.com').replace(/\/$/, '');

function clean(params) {
  if (!params) return undefined;
  const out = {};
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    if (Array.isArray(v)) {
      const arr = v.filter((x) => x !== undefined && x !== null && x !== '');
      if (arr.length) out[k] = arr;
    } else out[k] = v;
  }
  return out;
}

async function logCall(row) {
  try {
    await q(
      'INSERT INTO ecourt_api_calls (user_id, method, endpoint, http_status, request_id, duration_ms, error_code) VALUES (?,?,?,?,?,?,?)',
      [row.userId ? String(row.userId) : null, row.method, String(row.path).slice(0, 255), row.status || null, row.requestId || null, row.ms, row.error || null],
    );
  } catch (_) { /* logging must never break a request */ }
}

/** Friendly text for the upstream error codes in the docs. */
const UPSTREAM_TEXT = {
  RATE_LIMIT_MINUTE: 'Court data service is busy (per-minute limit). Please try again in a minute.',
  RATE_LIMIT_HOUR: 'Court data service hourly limit reached. Please try again later.',
  RATE_LIMIT_DAY: 'Court data service daily limit reached. Please try again tomorrow.',
  RATE_LIMIT_CONCURRENT: 'Too many requests at once. Please try again in a few seconds.',
  TOO_MANY_CONVERSIONS: 'The order converter is busy. Please try again in about 3 minutes.',
  INSUFFICIENT_CREDITS: 'eCourts service credits are over. Please contact the admin.',
  SUBSCRIPTION_REQUIRED: 'eCourts service subscription needed. Please contact the admin.',
  INVALID_TOKEN: 'eCourts service key is not valid. Please contact the admin.',
  TOKEN_INACTIVE: 'eCourts service key is inactive. Please contact the admin.',
  TOKEN_EXPIRED: 'eCourts service key has expired. Please contact the admin.',
  ACCOUNT_INACTIVE: 'eCourts service account is inactive. Please contact the admin.',
};

/**
 * @param {'GET'|'POST'} method
 * @param {string} path
 * @param {{params?:object, data?:object, headers?:object, userId?:string, auth?:boolean, raw?:boolean}} opts
 *   raw=true → returns the bytes (Buffer) + content type, for PDF downloads
 * @returns {Promise<{status:number, data:any, meta:any, retryAfter?:string, contentType?:string}>}
 */
async function ecourts(method, path, opts = {}) {
  const { params, data, headers = {}, userId, auth = true, raw = false } = opts;
  const key = process.env.ECOURTS_API_KEY;
  if (auth && !key) throw new EcourtError(500, 'ECOURTS_NOT_CONFIGURED', 'eCourts API key is not set on the server');

  const started = Date.now();
  try {
    const res = await http.request({
      method,
      url: /^https?:/.test(path) ? path : baseUrl() + path,
      params: clean(params),
      data,
      responseType: raw ? 'arraybuffer' : 'json',
      timeout: Number(process.env.ECOURTS_TIMEOUT_MS || 310000),
      maxContentLength: Infinity,
      headers: { Accept: raw ? '*/*' : 'application/json', ...(auth ? { Authorization: `Bearer ${key}` } : {}), ...headers },
    });
    const contentType = String(res.headers['content-type'] || '');
    let body = res.data;
    if (raw && /json/i.test(contentType)) {
      try { body = JSON.parse(Buffer.from(res.data).toString('utf8')); } catch (_) { /* keep bytes */ }
    }
    const isBytes = raw && Buffer.isBuffer(body);
    await logCall({ userId, method, path, status: res.status, requestId: !isBytes && body && body.meta && body.meta.request_id, ms: Date.now() - started });
    if (isBytes) return { status: res.status, data: body, contentType, meta: null };
    return {
      status: res.status,
      data: body && body.data !== undefined ? body.data : body,
      meta: body && body.meta,
      retryAfter: res.headers['retry-after'],
      contentType,
    };
  } catch (e) {
    if (e instanceof EcourtError) throw e;
    const r = e.response;
    if (!r) {
      const code = e.code === 'ECONNABORTED' || e.code === 'ETIMEDOUT' ? 'UPSTREAM_TIMEOUT' : 'UPSTREAM_UNREACHABLE';
      await logCall({ userId, method, path, ms: Date.now() - started, error: code });
      throw new EcourtError(504, code, 'eCourts API did not respond, please try again');
    }
    let b = r.data || {};
    if (Buffer.isBuffer(b) || b instanceof ArrayBuffer) { try { b = JSON.parse(Buffer.from(b).toString('utf8')); } catch (_) { b = {}; } }
    const code = (b.error && b.error.code) || b.code || `HTTP_${r.status}`;
    const message = UPSTREAM_TEXT[code] || (b.error && b.error.message) || b.message || 'eCourts API error';
    const requestId = b.meta && b.meta.request_id;
    await logCall({ userId, method, path, status: r.status, requestId, ms: Date.now() - started, error: code });
    // 401/402/403 from upstream are OUR account problems — never shown as the user's auth problem
    const status = [401, 402, 403].includes(r.status) ? 502 : r.status;
    throw new EcourtError(status, code, message, { retryAfter: r.headers && r.headers['retry-after'], requestId, upstreamStatus: r.status });
  }
}

module.exports = { ecourts, P, PATHS };