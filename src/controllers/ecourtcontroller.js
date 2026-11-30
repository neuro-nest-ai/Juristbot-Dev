/**
 * eCourts controller — every eCourtsIndia partner endpoint behind Jurist Bot's API.
 * Mounted under /ecourt (src/routes/ecourtRoute.js).
 *
 * Billing (1 credit = ₹1): each paid action takes the ECOURT_PRICE_* amount from the user's Credits,
 * then wallet (services/ecourt/ecourtWallet.js). A failed upstream call is refunded. Saved answers are free.
 *
 * Sections: 0. Account  1. Reference  2. Cases & orders  3. Refresh  4. Cause list
 *           5. Electoral  6. LegalCheck  7. Acts & Sections  8. My Cases
 */
const crypto = require('crypto');
const { q, parseJson } = require('../services/ecourt/ecourtDb');
const { ecourts, PATHS } = require('../services/ecourt/ecourtsClient');
const { EcourtError, assertCnr, assertOrderFile, parseCnrList, pickDefined } = require('../services/ecourt/validate');
const store = require('../services/ecourt/caseStore');
const { normalizeCaseDetail } = require('../services/ecourt/caseNormalize');
const { nameMatchScore } = require('../services/ecourt/names');
const wallet = require('../services/ecourt/ecourtWallet');
const { runEcourtSync } = require('../cron/Ecourtsync');

/* ------------------------------------------------------------------ helpers */

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const known = err instanceof EcourtError;
    const status = known && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error('[ecourt]', err);
    if (res.headersSent) return;
    if (err.retryAfter) res.set('Retry-After', String(err.retryAfter));
    res.status(status).json({
      error: {
        code: known ? err.code : 'INTERNAL',
        message: known ? err.message : 'Something went wrong',
        ...(err.requestId ? { requestId: err.requestId } : {}),
      },
    });
  }
};

/**
 * Logged-in user id.
 *  1. req.user (set by your auth middleware from the token) — always wins.
 *  2. Otherwise the user_id the React app sends (user?.id from useAuth): ?user_id= on GET, { user_id } in the body.
 */
function userId(req) {
  const u = req.user || {};
  const fromToken = u.id || u.userId || u.user_id || u._id;
  if (fromToken) return String(fromToken);
  const sent = (req.query && req.query.user_id) || (req.body && req.body.user_id);
  const id = sent == null ? '' : String(sent).trim();
  if (id && id !== 'undefined' && id !== 'null' && id.length <= 64) return id;
  throw new EcourtError(401, 'UNAUTHENTICATED', 'Please sign in again');
}

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const asArray = (v) => (v === undefined ? undefined : (Array.isArray(v) ? v : [v]));
const hours = (name, def) => Number(process.env[name] || def);

/** In-memory memo for free reference data (court structure, enums, capabilities). */
const memo = new Map();
async function memoized(key, ttlMs, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value;
  const value = await fn();
  memo.set(key, { at: Date.now(), value });
  if (memo.size > 2000) memo.clear();
  return value;
}

/** { credits, wallet, prices } — sent with paid responses so the page can update its balance pill. */
async function balancePayload(uid) {
  return { ...(await wallet.getBalance(uid)), prices: wallet.priceList() };
}

/** Charge → run the upstream call → refund if it fails. */
async function paid(uid, key, opts, fn) {
  const ch = await wallet.charge(uid, key, opts);
  try {
    const out = await fn(ch);
    return { out, ch };
  } catch (e) {
    await wallet.refund(ch, e.code || 'upstream_failed');
    throw e;
  }
}

/** Attach billing info to an object response. */
async function withBilling(uid, body, ch, cached) {
  return { ...(body && typeof body === 'object' && !Array.isArray(body) ? body : { data: body }), cached: Boolean(cached), charged: wallet.chargeInfo(ch), balance: await balancePayload(uid) };
}

/* ========================================================= 0. Account */

// GET /ecourt/usage
exports.getUsage = handle(async (req, res) => {
  res.json(await balancePayload(userId(req)));
});

// GET /ecourt/charges?limit=50 — this user's eCourts charges
exports.listCharges = handle(async (req, res) => {
  const uid = userId(req);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 50, 1), 200);
  const rows = await q(
    `SELECT id, action, ref, qty, amount, charged_from, status, refund_reason,
            DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at
       FROM ecourt_charges WHERE user_id=? ORDER BY id DESC LIMIT ?`,
    [uid, limit],
  );
  res.json({ charges: rows.map((r) => ({ ...r, amount: Number(r.amount) })) });
});

/* ===================================================== 1. Reference (free) */

exports.getSearchCapabilities = handle(async (req, res) => {
  const uid = userId(req);
  res.json(await memoized('capabilities', 3600e3, async () => (await ecourts('GET', PATHS.capabilities, { userId: uid })).data));
});

// GET /ecourt/enums?types=caseStatus,caseType
exports.getEnums = handle(async (req, res) => {
  userId(req);
  const types = String(req.query.types || '').replace(/[^A-Za-z,]/g, '');
  res.json(await memoized(`enums:${types}`, 3600e3, async () => (await ecourts('GET', PATHS.enums, { params: { types }, auth: false })).data));
});

/* ================================================= 2. Cases & orders */

const SEARCH_SCALARS = ['query', 'nameMatchMode', 'filingDateFrom', 'filingDateTo', 'page', 'pageSize', 'sortBy', 'sortOrder'];
const SEARCH_ARRAYS = ['litigants', 'petitioners', 'respondents', 'advocates', 'judges', 'courtCodes', 'caseTypes',
  'caseStatuses', 'stateCodes', 'courtLevels', 'caseNumbers', 'actsAndSections'];

// GET /ecourt/search   (Search price; same search within ECOURT_SEARCH_CACHE_HOURS is free)
exports.searchCases = handle(async (req, res) => {
  const uid = userId(req);
  const params = {};
  for (const k of SEARCH_SCALARS) if (req.query[k] !== undefined && req.query[k] !== '') params[k] = String(req.query[k]).slice(0, 200);
  for (const k of SEARCH_ARRAYS) {
    const v = asArray(req.query[k]);
    if (v) params[k] = v.map((x) => String(x).trim().slice(0, 120)).filter(Boolean).slice(0, 20);
  }
  if (params.pageSize) params.pageSize = String(Math.min(200, Math.max(1, Number(params.pageSize) || 20)));
  const hasCriterion = Object.keys(params).some((k) => !['page', 'pageSize', 'nameMatchMode', 'sortBy', 'sortOrder'].includes(k) && params[k].length !== 0);
  if (!hasCriterion) throw new EcourtError(400, 'MISSING_SEARCH_CRITERIA', 'Add a keyword, a name or a filter');

  const hit = await store.readCache('search', params, hours('ECOURT_SEARCH_CACHE_HOURS', 1));
  if (hit) return res.json(await withBilling(uid, hit.data, null, true));
  const { out, ch } = await paid(uid, 'search', { ref: params.query || JSON.stringify(params).slice(0, 200) }, async () => (await ecourts('GET', PATHS.search, { params, userId: uid })).data);
  await store.writeCache('search', params, params.query, out);
  res.json(await withBilling(uid, out, ch, false));
});

// GET /ecourt/cases/:cnr?fresh=1   (saved copy free for ECOURT_CASE_CACHE_HOURS; else Case Detail price)
exports.getCaseDetail = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  if (req.query.fresh !== '1') {
    const hit = await store.readCachedCase(cnr);
    if (hit) return res.json(await withBilling(uid, hit, null, true));
  }
  const { out, ch } = await paid(uid, 'case_detail', { ref: cnr }, async () => store.fetchCase(cnr, uid));
  res.json(await withBilling(uid, { data: out.data, fetchedAt: null }, ch, false));
});

// GET /ecourt/cases/:cnr/provisions   (Provisions price × sections returned; saved 7 days)
exports.getProvisions = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  const hit = await store.readCache('provisions', cnr, hours('ECOURT_PROVISIONS_CACHE_HOURS', 168));
  if (hit) return res.json(await withBilling(uid, { provisions: hit.data }, null, true));
  // One unit up front (the count is only known after the call), the rest after.
  const { out, ch } = await paid(uid, 'provisions', { ref: cnr }, async () => (await ecourts('GET', PATHS.provisions(cnr), { userId: uid })).data);
  const list = Array.isArray(out) ? out : (out && (out.provisions || out.sections || out.items)) || [];
  let extra = null;
  if (list.length === 0) await wallet.refund(ch, 'empty_result');
  else if (list.length > 1) {
    try { extra = await wallet.charge(uid, 'provisions', { qty: list.length - 1, ref: `${cnr} (+${list.length - 1})` }); } catch (_) { /* already delivered */ }
  }
  await store.writeCache('provisions', cnr, cnr, out);
  const total = { from: ch && ch.from, amount: Math.round(((ch ? ch.amount : 0) + (extra ? extra.amount : 0)) * 100) / 100 };
  res.json({ provisions: out, cached: false, charged: total.amount > 0 ? total : null, balance: await balancePayload(uid) });
});

// GET /ecourt/cases/:cnr/orders/:file/ai   → 200 ready | 202 processing (retry in ~20 s)
exports.getOrderAi = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  const file = assertOrderFile(req.params.file);
  const rows = await q('SELECT extracted_text, ai_json FROM ecourt_order_ai WHERE cnr=? AND filename=? AND ai_json IS NOT NULL', [cnr, file]);
  if (rows[0]) {
    return res.json(await withBilling(uid, { status: 'ready', extractedText: rows[0].extracted_text, aiAnalysis: parseJson(rows[0].ai_json) }, null, true));
  }
  const { out, ch } = await paid(uid, 'order_ai', { ref: `${cnr}/${file}` }, async () => (await ecourts('GET', PATHS.orderAi(cnr, file), { userId: uid })).data);
  if (!out || !out.aiAnalysis) {
    await wallet.refund(ch, 'ai_not_ready'); // still generating upstream — not charged
    return res.status(202).json({ status: 'processing', retryAfterSeconds: 20, charged: null, balance: await balancePayload(uid) });
  }
  await q(
    `INSERT INTO ecourt_order_ai (cnr, filename, extracted_text, ai_json) VALUES (?,?,?,?)
     ON DUPLICATE KEY UPDATE extracted_text=VALUES(extracted_text), ai_json=VALUES(ai_json)`,
    [cnr, file, out.extractedText || null, JSON.stringify(out.aiAnalysis)],
  );
  res.json(await withBilling(uid, { status: 'ready', extractedText: out.extractedText, aiAnalysis: out.aiAnalysis }, ch, false));
});

/** Order Markdown & PDF (paid). Saves the markdown AND the PDF, so the PDF tab is free afterwards. */
async function fetchOrderMd(uid, cnr, file, signed) {
  return paid(uid, 'order_md', { ref: `${cnr}/${file}` }, async () => {
    const data = (await ecourts('GET', PATHS.orderMd(cnr, file), { params: { signed: String(signed) }, userId: uid })).data || {};
    if (!data.markdownContent && !data.pdfBase64) throw new EcourtError(502, 'EMPTY_ORDER', 'This order could not be converted. Please try again later.');
    if (data.markdownContent) {
      await q('INSERT INTO ecourt_order_ai (cnr, filename, markdown) VALUES (?,?,?) ON DUPLICATE KEY UPDATE markdown=VALUES(markdown)', [cnr, file, data.markdownContent]);
    }
    if (data.pdfBase64) await store.writeOrderFile(cnr, file, signed, Buffer.from(data.pdfBase64, 'base64'));
    return data;
  });
}

// GET /ecourt/cases/:cnr/orders/:file/markdown
exports.getOrderMarkdown = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  const file = assertOrderFile(req.params.file);
  const rows = await q('SELECT markdown FROM ecourt_order_ai WHERE cnr=? AND filename=? AND markdown IS NOT NULL', [cnr, file]);
  if (rows[0]) return res.json(await withBilling(uid, { markdown: rows[0].markdown }, null, true));
  const { out, ch } = await fetchOrderMd(uid, cnr, file, true);
  res.json(await withBilling(uid, { markdown: out.markdownContent || null }, ch, false));
});

const isPdf = (b) => Buffer.isBuffer(b) && b.length > 4 && b.subarray(0, 1024).toString('latin1').includes('%PDF-');

/** Order Download (PDF): the file itself, base64 in JSON, or a download URL — whichever upstream sends. */
async function downloadOrder(uid, cnr, file, signed) {
  const r = await ecourts('GET', PATHS.order(cnr, file), { params: { signed: String(signed) }, userId: uid, raw: true });
  if (isPdf(r.data)) return r.data;
  const d = (r.data && typeof r.data === 'object' && !Buffer.isBuffer(r.data)) ? (r.data.data || r.data) : {};
  const b64 = d.pdfBase64 || d.base64 || d.fileBase64 || d.content;
  if (b64) { const buf = Buffer.from(String(b64), 'base64'); if (isPdf(buf)) return buf; }
  const url = d.downloadUrl || d.signedUrl || d.url || d.fileUrl;
  if (url && /^https?:/.test(url)) {
    const f = await ecourts('GET', url, { raw: true, auth: false, userId: uid });
    if (isPdf(f.data)) return f.data;
  }
  return null;
}

// GET /ecourt/cases/:cnr/orders/:file/pdf?signed=true|false   (saved PDF free)
exports.downloadOrderPdf = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  const file = assertOrderFile(req.params.file);
  const signed = req.query.signed !== 'false';
  let body = await store.readOrderFile(cnr, file, signed);
  let ch = null;
  if (!body) {
    const r = await paid(uid, 'order_pdf', { ref: `${cnr}/${file}` }, async () => downloadOrder(uid, cnr, file, signed));
    body = r.out;
    ch = r.ch;
    if (!body) {
      // Order Download gave no file → refund it and use Order Markdown & PDF instead.
      await wallet.refund(ch, 'no_pdf_in_order_download');
      const md = await fetchOrderMd(uid, cnr, file, signed);
      ch = md.ch;
      body = md.out.pdfBase64 ? Buffer.from(md.out.pdfBase64, 'base64') : null;
      if (!body) { await wallet.refund(ch, 'no_pdf'); throw new EcourtError(502, 'NO_PDF', 'The PDF could not be produced, try again later'); }
    } else {
      await store.writeOrderFile(cnr, file, signed, body);
    }
  }
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `attachment; filename="ecourtsindia-${signed ? 'truecopy' : 'unsigned'}-${cnr}-${file}"`,
    'Content-Length': String(body.length),
    'Access-Control-Expose-Headers': 'Content-Disposition, X-Ec-Charged',
    'X-Ec-Charged': ch ? `${ch.from}:${ch.amount}` : '',
    'Cache-Control': 'private, no-store',
  });
  res.send(body);
});

/* ========================================================== 3. Refresh */

/** Charge refresh per CNR (one charge row each, so a failed one can be refunded on its own). */
async function chargeRefreshes(uid, cnrs, source) {
  const need = wallet.priceOf('refresh') * cnrs.length;
  const bal = await wallet.getBalance(uid);
  if (bal.credits < need && bal.wallet < need) {
    throw new EcourtError(402, 'INSUFFICIENT_BALANCE', `This needs ₹${need.toFixed(2)}. Your credits and wallet balance are not enough — please recharge.`);
  }
  const charges = {};
  for (const c of cnrs) charges[c] = await wallet.charge(uid, 'refresh', { ref: c });
  await q('INSERT INTO ecourt_refresh_requests (user_id, cnr, source, status) VALUES ?', [cnrs.map((c) => [uid, c, source, 'PENDING'])]);
  return charges;
}

// POST /ecourt/cases/:cnr/refresh  → 202 QUEUED; open the case with ?fresh=1 after 5–10 s
exports.refreshCase = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  const charges = await chargeRefreshes(uid, [cnr], 'single');
  try {
    const r = await ecourts('POST', PATHS.refresh(cnr), { userId: uid });
    res.status(202).json(await withBilling(uid, r.data, charges[cnr], false));
  } catch (e) {
    await wallet.refund(charges[cnr], e.code);
    await q("UPDATE ecourt_refresh_requests SET status='FAILED', failure_reason=?, completed_at=NOW() WHERE user_id=? AND cnr=? AND status='PENDING' ORDER BY id DESC LIMIT 1", [String(e.code).slice(0, 64), uid, cnr]);
    throw e;
  }
});

// POST /ecourt/cases/bulk-refresh   { cnrs: [...] | "text" }   (Refresh price × N)
exports.bulkRefresh = handle(async (req, res) => {
  const uid = userId(req);
  const { valid, invalid, duplicates } = parseCnrList(req.body && req.body.cnrs, 50);
  if (!valid.length) throw new EcourtError(400, 'INVALID_CNR', 'No valid CNRs in the list');
  const charges = await chargeRefreshes(uid, valid, 'bulk');
  let data;
  try {
    if (valid.length === 1) {
      await ecourts('POST', PATHS.refresh(valid[0]), { userId: uid }); // upstream bulk needs 2–50
      data = { refreshed: [], queued: [valid[0]], invalid: [] };
    } else {
      data = (await ecourts('POST', PATHS.bulkRefresh, { data: { cnrs: valid }, userId: uid })).data || {};
    }
  } catch (e) {
    for (const c of valid) await wallet.refund(charges[c], e.code);
    await q("UPDATE ecourt_refresh_requests SET status='FAILED', failure_reason=?, completed_at=NOW() WHERE user_id=? AND source='bulk' AND status='PENDING'", [String(e.code).slice(0, 64), uid]);
    throw e;
  }
  const upInvalid = data.invalid || [];
  for (const c of upInvalid) if (charges[c]) await wallet.refund(charges[c], 'invalid_cnr');
  const total = valid.filter((c) => !upInvalid.includes(c)).length * wallet.priceOf('refresh');
  res.json({
    refreshed: data.refreshed || [],
    queued: data.queued || [],
    invalid: [...new Set([...upInvalid, ...invalid])],
    duplicatesRemoved: duplicates,
    charged: total > 0 ? { amount: Math.round(total * 100) / 100 } : null,
    balance: await balancePayload(uid),
  });
});

/** A refresh that FAILED upstream (and was refunded there) is refunded to the user too. */
async function settleRefresh(uid, it) {
  if (it.status !== 'COMPLETED' && it.status !== 'FAILED' && it.status !== 'TIMEOUT') return;
  const status = it.status === 'TIMEOUT' ? 'FAILED' : it.status;
  const upd = await q(
    `UPDATE ecourt_refresh_requests SET status=?, credits=?, refunded=?, failure_reason=?, completed_at=NOW()
      WHERE cnr=? AND user_id=? AND status='PENDING' ORDER BY id DESC LIMIT 1`,
    [status, it.creditsCharged != null ? it.creditsCharged : null, it.refunded ? 1 : 0, it.failureReason || null, it.cnr, uid],
  );
  if (upd.affectedRows && status === 'FAILED') {
    const ch = await q("SELECT id FROM ecourt_charges WHERE user_id=? AND action='refresh' AND ref=? AND status='charged' ORDER BY id DESC LIMIT 1", [uid, it.cnr]);
    if (ch[0]) await wallet.refundById(ch[0].id, `refresh_${String(it.failureReason || 'failed').toLowerCase()}`);
  }
}

// POST /ecourt/cases/bulk-refresh-status   { cnrs: [...] }   (free)
exports.bulkRefreshStatus = handle(async (req, res) => {
  const uid = userId(req);
  const { valid, invalid } = parseCnrList(req.body && req.body.cnrs, 50);
  const extra = invalid.map((cnr) => ({ cnr, status: 'INVALID' }));
  if (!valid.length) return res.json({ results: extra });
  const r = await ecourts('POST', PATHS.bulkRefreshStatus, { data: { cnrs: valid }, userId: uid });
  const results = (r.data && r.data.results) || [];
  for (const it of results) await settleRefresh(uid, it);
  res.json({ results: [...results, ...extra], balance: await balancePayload(uid) });
});

/* ======================================================== 4. Cause list */

const seg = (v) => String(v).slice(0, 40);
const csTtl = 12 * 3600e3;

// Court structure: State → District → Complex → Court (free)
exports.getStates = handle(async (req, res) => {
  const uid = userId(req);
  res.json(await memoized('cs:states', csTtl, async () => (await ecourts('GET', PATHS.states, { userId: uid })).data));
});
exports.getDistricts = handle(async (req, res) => {
  const uid = userId(req);
  const p = PATHS.districts(seg(req.params.state));
  res.json(await memoized(`cs:${p}`, csTtl, async () => (await ecourts('GET', p, { userId: uid })).data));
});
exports.getComplexes = handle(async (req, res) => {
  const uid = userId(req);
  const p = PATHS.complexes(seg(req.params.state), seg(req.params.district));
  res.json(await memoized(`cs:${p}`, csTtl, async () => (await ecourts('GET', p, { userId: uid })).data));
});
exports.getCourts = handle(async (req, res) => {
  const uid = userId(req);
  const p = PATHS.courts(seg(req.params.state), seg(req.params.district), seg(req.params.complex));
  res.json(await memoized(`cs:${p}`, csTtl, async () => (await ecourts('GET', p, { userId: uid })).data));
});

const LOCATION_KEYS = ['state', 'districtCode', 'courtComplexCode', 'courtNo', 'court'];

// GET /ecourt/causelist/available-dates   (free)
exports.getAvailableDates = handle(async (req, res) => {
  const uid = userId(req);
  const params = pickDefined(req.query, LOCATION_KEYS);
  if (!Object.keys(params).length) throw new EcourtError(400, 'MISSING_LOCATION', 'Pick at least a state');
  res.json((await ecourts('GET', PATHS.availableDates, { params, userId: uid })).data);
});

const CAUSE_KEYS = ['q', 'date', 'startDate', 'endDate', 'judge', 'advocate', 'litigant', 'listType', 'bench', 'limit', 'offset', 'includeCourtroom', ...LOCATION_KEYS];

// GET /ecourt/causelist/search   (Cause List Search price; same board within ECOURT_CAUSELIST_CACHE_HOURS is free)
exports.searchCauseList = handle(async (req, res) => {
  const uid = userId(req);
  const params = pickDefined(req.query, CAUSE_KEYS);
  const filters = Object.keys(params).filter((k) => !['limit', 'offset', 'includeCourtroom'].includes(k));
  if (!filters.length) throw new EcourtError(400, 'MISSING_SEARCH_CRITERIA', 'Add at least one filter');
  params.limit = String(Math.min(200, Number(params.limit) || 50));
  const hit = await store.readCache('causelist', params, hours('ECOURT_CAUSELIST_CACHE_HOURS', 1));
  if (hit) return res.json(await withBilling(uid, hit.data, null, true));
  const { out, ch } = await paid(uid, 'causelist_search', { ref: params.date || params.q || params.state }, async () => (await ecourts('GET', PATHS.causeSearch, { params, userId: uid })).data);
  await store.writeCache('causelist', params, params.date, out);
  res.json(await withBilling(uid, out, ch, false));
});

// POST /ecourt/causelist/cnr-batch   { cnrs: [...] }   (CNR Check price × N, up to 100)
exports.checkCnrBatch = handle(async (req, res) => {
  const uid = userId(req);
  const { valid, invalid } = parseCnrList(req.body && req.body.cnrs, 100);
  if (!valid.length) throw new EcourtError(400, 'INVALID_CNR', 'No valid CNRs in the list');
  const { out, ch } = await paid(uid, 'cnr_check', { qty: valid.length, ref: `${valid.length} CNRs` }, async () => (await ecourts('POST', PATHS.cnrBatch, { data: { cnrs: valid }, userId: uid })).data);
  const results = Array.isArray(out) ? out : (out && out.results) || [];
  res.json({ results, invalid, charged: wallet.chargeInfo(ch), balance: await balancePayload(uid) });
});

/* ===================================================== 5. Electoral
 * DPDP: a purpose + consent is required and logged; addresses, house numbers, polling stations
 * and relatives' details never leave the server.
 */
const EPIC_RE = /^[A-Z]{3}\d{7}$/;
const EPIC_PURPOSES = ['client_kyc', 'legal_check_identity', 'employment_verification'];

exports.getElectoralCapabilities = handle(async (req, res) => {
  const uid = userId(req);
  res.json(await memoized('electoral:caps', 3600e3, async () => (await ecourts('GET', PATHS.electoralCapabilities, { userId: uid })).data));
});

function checkConsent(b) {
  if (!EPIC_PURPOSES.includes(b.purpose)) throw new EcourtError(400, 'INVALID_PURPOSE', 'Choose a purpose');
  if (b.consent !== true) throw new EcourtError(400, 'CONSENT_REQUIRED', 'The person must consent (DPDP Act, 2023)');
}

// POST /ecourt/electoral/epic/verify  { epic, name, purpose, consent:true }   (Electoral price)
exports.verifyEpic = handle(async (req, res) => {
  const uid = userId(req);
  const b = req.body || {};
  const epic = String(b.epic || '').trim().toUpperCase();
  const name = String(b.name || '').trim();
  if (!EPIC_RE.test(epic)) throw new EcourtError(400, 'INVALID_EPIC', 'EPIC should be 3 letters and 7 digits');
  if (name.length < 2) throw new EcourtError(400, 'MISSING_NAME', 'Enter the name to compare');
  checkConsent(b);

  const epicHash = sha256(epic);
  const consent = await q('INSERT INTO ecourt_consent_records (user_id, kind, subject_hash, purpose, ip) VALUES (?,?,?,?,?)', [uid, 'epic_verify', epicHash, b.purpose, req.ip]);
  const { out, ch } = await paid(uid, 'electoral', { ref: 'epic' }, async () => (await ecourts('GET', PATHS.epic(epic), { userId: uid })).data);
  const person = out && out.persons && out.persons[0];
  const occ = person ? [...(person.occurrences || [])].sort((x, y) => (y.year || 0) - (x.year || 0))[0] : null;
  const score = person ? nameMatchScore(name, person.nameLatin || (occ && occ.nameLatin)) : 0;
  const result = {
    found: Boolean(person),
    nameMatch: score >= 80,
    matchScore: score,
    nameOnRoll: (person && person.nameLatin) || null,
    stateName: (occ && occ.stateName) || null,
    districtName: (occ && occ.districtName) || null,
    acNumber: occ && occ.acNumber != null ? occ.acNumber : null,
    acName: (occ && occ.acName) || null,
    latestRollYear: (occ && occ.year) || null,
    rollType: (occ && occ.rollType) || null,
    deleted: occ ? Boolean(occ.deleted) : null,
  };
  if (!person) await wallet.refund(ch, 'empty_result');
  await q('INSERT INTO ecourt_epic_verifications (user_id, consent_id, epic_hash, found, name_match, match_score) VALUES (?,?,?,?,?,?)',
    [uid, consent.insertId, epicHash, result.found ? 1 : 0, result.nameMatch ? 1 : 0, score]);
  res.json(await withBilling(uid, result, person ? ch : null, false));
});

// POST /ecourt/electoral/search  { name, relativeName?, stateCode?, districtCode?, age?, purpose, consent:true }  (Electoral price)
// Returns name-level fields only, to help confirm a party's identity.
exports.searchElectoral = handle(async (req, res) => {
  const uid = userId(req);
  const b = req.body || {};
  const name = String(b.name || '').trim();
  if (name.length < 3) throw new EcourtError(400, 'MISSING_NAME', 'Enter at least 3 letters of the name');
  checkConsent(b);
  const params = pickDefined({
    name, relativeName: b.relativeName, stateCode: b.stateCode, districtCode: b.districtCode, age: b.age,
    nameMatchMode: b.nameMatchMode, page: b.page, pageSize: Math.min(20, Number(b.pageSize) || 20),
  }, ['name', 'relativeName', 'stateCode', 'districtCode', 'age', 'nameMatchMode', 'page', 'pageSize']);
  await q('INSERT INTO ecourt_consent_records (user_id, kind, subject_hash, purpose, ip) VALUES (?,?,?,?,?)', [uid, 'epic_verify', sha256(`search|${name}`), b.purpose, req.ip]);
  const { out, ch } = await paid(uid, 'electoral', { ref: 'search' }, async () => (await ecourts('GET', PATHS.electoralSearch, { params, userId: uid })).data);
  const persons = (out && (out.results || out.persons)) || [];
  const people = persons.map((p) => {
    const occ = [...(p.occurrences || [])].sort((x, y) => (y.year || 0) - (x.year || 0))[0] || {};
    return {
      name: p.nameLatin || occ.nameLatin || p.name || null,
      relativeName: p.relativeNameLatin || occ.relativeNameLatin || null,
      age: occ.age != null ? occ.age : (p.age != null ? p.age : null),
      gender: occ.gender || p.gender || null,
      stateName: occ.stateName || null,
      districtName: occ.districtName || null,
      acName: occ.acName || null,
      latestRollYear: occ.year || null,
    };
  });
  if (!people.length) await wallet.refund(ch, 'empty_result');
  res.json({ people, totalHits: (out && out.totalHits) || people.length, charged: people.length ? wallet.chargeInfo(ch) : null, balance: await balancePayload(uid) });
});

/* ======================================================== 6. LegalCheck */

const LC_PURPOSES = ['vendor_onboarding', 'employment_screening', 'tenant_verification', 'partnership_due_diligence', 'litigation_research'];

async function ownCheck(uid, code) {
  if (!/^LC-[A-Z0-9]{4,20}$/.test(String(code))) throw new EcourtError(400, 'INVALID_CODE', 'Unknown check code');
  const rows = await q('SELECT * FROM ecourt_legal_checks WHERE code=? AND user_id=?', [code, uid]);
  if (!rows[0]) throw new EcourtError(404, 'NOT_FOUND', 'Check not found');
  return rows[0];
}

/** A check that failed upstream is refunded there once — refund the user once too. */
async function refundFailedCheck(code) {
  const ch = await q("SELECT id FROM ecourt_charges WHERE action='legal_check' AND ref=? AND status='charged' LIMIT 1", [code]);
  if (ch[0]) await wallet.refundById(ch[0].id, 'legal_check_failed');
}

// GET /ecourt/legal-check/models   (free)
exports.getLegalCheckModels = handle(async (req, res) => {
  const uid = userId(req);
  res.json(await memoized('lc:models', 3600e3, async () => (await ecourts('GET', PATHS.lcModels, { userId: uid })).data));
});

// POST /ecourt/legal-check  { subject_type, subject:{...}, config:{purpose,...}, consent:{confirmed:true} }  (Legal Check price)
exports.submitLegalCheck = handle(async (req, res) => {
  const uid = userId(req);
  const { subject_type: type, subject = {}, config: cfg = {}, consent } = req.body || {};
  if (type !== 'individual' && type !== 'company') throw new EcourtError(400, 'INVALID_SUBJECT_TYPE', 'Choose individual or company');
  const name = type === 'individual' ? subject.name : subject.company_name;
  if (!name || String(name).trim().length < 2) throw new EcourtError(400, 'MISSING_NAME', 'Subject name is required');
  if (type === 'individual' && !subject.father_name) throw new EcourtError(400, 'MISSING_FATHER_NAME', "Father's name is required for individuals");
  if (!LC_PURPOSES.includes(cfg.purpose)) throw new EcourtError(400, 'INVALID_PURPOSE', 'Choose a lawful purpose');
  if (!consent || consent.confirmed !== true) throw new EcourtError(400, 'CONSENT_REQUIRED', 'Confirm consent or another lawful basis (DPDP Act, 2023)');

  const subjectHash = sha256([type, name, subject.father_name, subject.date_of_birth, subject.cin].join('|').toLowerCase());
  // Same subject, same user, same day → same key → upstream never double-charges a double click
  const idemKey = `jb-${uid}-${subjectHash.slice(0, 24)}-${new Date().toISOString().slice(0, 10)}`.slice(0, 255);
  const already = await q('SELECT code, status FROM ecourt_legal_checks WHERE idempotency_key=? AND user_id=?', [idemKey, uid]);
  if (already[0]) return res.status(202).json({ code: already[0].code, status: already[0].status, duplicate: true, charged: null, balance: await balancePayload(uid) });

  const consentRow = await q('INSERT INTO ecourt_consent_records (user_id, kind, subject_hash, purpose, ip) VALUES (?,?,?,?,?)', [uid, 'legal_check', subjectHash, cfg.purpose, req.ip]);
  const body = {
    subject_type: type,
    subject: type === 'individual'
      ? pickDefined(subject, ['name', 'father_name', 'aliases', 'date_of_birth', 'addresses', 'gender', 'notes'])
      : pickDefined(subject, ['company_name', 'directors', 'registered_addresses', 'cin', 'gst', 'pan', 'company_type', 'notes']),
    config: pickDefined(cfg, ['model', 'purpose', 'ticket_size', 'client_ref_no']),
  };
  const { out, ch } = await paid(uid, 'legal_check', { ref: 'pending' }, async () => (await ecourts('POST', PATHS.lcSubmit, { data: body, headers: { 'Idempotency-Key': idemKey }, userId: uid })).data);
  if (ch) await q('UPDATE ecourt_charges SET ref=? WHERE id=?', [out.code, ch.id]);
  await q(
    `INSERT INTO ecourt_legal_checks (code, user_id, subject_type, subject_name, purpose, client_ref_no, idempotency_key, status, consent_id)
     VALUES (?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE status=VALUES(status)`,
    [out.code, uid, type, String(name).slice(0, 255), cfg.purpose, cfg.client_ref_no || null, idemKey, out.status || 'queued', consentRow.insertId],
  );
  res.status(202).json(await withBilling(uid, out, ch, false));
});

// GET /ecourt/legal-check/:code   (free; honour Retry-After while queued/running)
exports.getLegalCheckStatus = handle(async (req, res) => {
  const uid = userId(req);
  const row = await ownCheck(uid, req.params.code);
  const r = await ecourts('GET', PATHS.lcStatus(row.code), { userId: uid });
  const st = r.data && r.data.status;
  if (st && st !== row.status) {
    await q(`UPDATE ecourt_legal_checks SET status=?, completed_at=IF(? IN ('completed','failed'), NOW(), completed_at) WHERE code=?`, [st, st, row.code]);
    if (st === 'failed') await refundFailedCheck(row.code);
  }
  if (r.retryAfter) res.set('Retry-After', String(r.retryAfter));
  res.json(r.data);
});

// GET /ecourt/legal-check/:code/report?verbosity=&bands=&min_score=&include=   (free; 409 NOT_READY passes through)
exports.getLegalCheckReport = handle(async (req, res) => {
  const uid = userId(req);
  const row = await ownCheck(uid, req.params.code);
  const params = pickDefined(req.query, ['verbosity', 'bands', 'min_score', 'include']);
  const r = await ecourts('GET', PATHS.lcReport(row.code), { params, userId: uid });
  const risk = (r.data && r.data.risk) || {};
  await q(
    `UPDATE ecourt_legal_checks SET status='completed', risk_score=?, risk_band=?, report_json=?, completed_at=COALESCE(completed_at, NOW()) WHERE code=?`,
    [risk.score != null ? risk.score : null, risk.band || null, JSON.stringify(r.data), row.code],
  );
  res.json(r.data);
});

// GET /ecourt/legal-check/:code/log   (free)
exports.getLegalCheckLog = handle(async (req, res) => {
  const uid = userId(req);
  const row = await ownCheck(uid, req.params.code);
  res.json((await ecourts('GET', PATHS.lcLog(row.code), { userId: uid })).data);
});

// GET /ecourt/legal-check — this user's checks from OUR table (the upstream list is partner-wide, never shown as-is)
exports.listLegalChecks = handle(async (req, res) => {
  const uid = userId(req);
  const rows = await q(
    `SELECT code, subject_type, subject_name, purpose, client_ref_no, status, risk_score, risk_band,
            DATE_FORMAT(created_at, '%Y-%m-%d %H:%i') AS created_at, DATE_FORMAT(completed_at, '%Y-%m-%d %H:%i') AS completed_at
       FROM ecourt_legal_checks WHERE user_id=? ORDER BY created_at DESC LIMIT 100`,
    [uid],
  );
  res.json({ checks: rows });
});

/* ================================================== 7. Acts & Sections */

const ACT_KEY_RE = /^[A-Za-z0-9._/-]{1,40}$/;
const SECTION_RE = /^[0-9]{1,4}[A-Za-z]{0,3}(\([0-9A-Za-z]{1,4}\)){0,4}$/; // 302, 498A, 115(2), 6(1)(a)
function actArgs(src) {
  const key = String((src && (src.key || src.act)) || '').trim();
  const n = String((src && (src.n || src.section)) || '').replace(/\s+/g, '');
  if (!ACT_KEY_RE.test(key)) throw new EcourtError(400, 'INVALID_ACT', 'Act key looks like 2023/45 (year/number)');
  if (!SECTION_RE.test(n.replace(/\s+/g, ''))) throw new EcourtError(400, 'INVALID_SECTION', 'Section looks like 302, 498A or 115(2)');
  return { key, n };
}
const actTtl = () => hours('ECOURT_ACTS_CACHE_HOURS', 720);

/** Cached + charged single call for the acts endpoints. emptyIf(data) → true refunds (nothing found). */
async function actsCall(req, res, { kind, priceKey, parts, label, path, params, emptyIf }) {
  const uid = userId(req);
  const hit = await store.readCache(kind, parts, actTtl());
  if (hit) return res.json(await withBilling(uid, { result: hit.data }, null, true));
  const { out, ch } = await paid(uid, priceKey, { ref: label }, async () => (await ecourts('GET', path, { params, userId: uid })).data);
  const empty = emptyIf ? emptyIf(out) : !out;
  if (empty) await wallet.refund(ch, 'empty_result');
  else await store.writeCache(kind, parts, label, out);
  res.json(await withBilling(uid, { result: out }, empty ? null : ch, false));
}

const listOf = (d) => (Array.isArray(d) ? d : (d && (d.results || d.matches || d.sections || d.items)) || []);

// GET /ecourt/acts/section?key=2023/45&n=115(2)   (Act Section price)
exports.getActSection = handle(async (req, res) => {
  const { key, n } = actArgs(req.query);
  await actsCall(req, res, { kind: 'act_section', priceKey: 'act_section', parts: [key, n], label: `${key} s.${n}`, path: PATHS.actSection(key, n) });
});

// GET /ecourt/acts/equivalents?key=1860/45&n=302   (Section Equivalents price — old ↔ new code)
exports.getSectionEquivalents = handle(async (req, res) => {
  const { key, n } = actArgs(req.query);
  await actsCall(req, res, { kind: 'equivalents', priceKey: 'section_equivalents', parts: [key, n], label: `${key} s.${n}`, path: PATHS.sectionEquivalents(key, n) });
});

// GET /ecourt/acts/resolve?name=IPC   (Resolve Act Name price — charged only for a single match)
exports.resolveAct = handle(async (req, res) => {
  const name = String(req.query.name || req.query.q || '').trim().slice(0, 120);
  if (name.length < 2) throw new EcourtError(400, 'MISSING_NAME', 'Type an act name, e.g. IPC or Bharatiya Nyaya Sanhita');
  await actsCall(req, res, {
    kind: 'resolve_act', priceKey: 'resolve_act', parts: name.toLowerCase(), label: name, path: PATHS.resolveAct, params: { name, q: name },
    emptyIf: (d) => { const l = listOf(d); return Array.isArray(d) || l.length ? l.length !== 1 : !d; },
  });
});

// GET /ecourt/acts/search?q=cheating   (Search Sections price — charged per call, even with no hits)
exports.searchSections = handle(async (req, res) => {
  const uid = userId(req);
  const text = String(req.query.q || '').trim().slice(0, 200);
  if (text.length < 2) throw new EcourtError(400, 'MISSING_SEARCH_CRITERIA', 'Type a word or a section');
  const params = pickDefined(req.query, ['q', 'act', 'limit', 'offset']);
  params.q = text;
  const hit = await store.readCache('search_sections', params, actTtl());
  if (hit) return res.json(await withBilling(uid, { result: hit.data }, null, true));
  const { out, ch } = await paid(uid, 'search_sections', { ref: text }, async () => (await ecourts('GET', PATHS.searchSections, { params, userId: uid })).data);
  await store.writeCache('search_sections', params, text, out);
  res.json(await withBilling(uid, { result: out }, ch, false));
});

// POST /ecourt/acts/sections/batch  { items: [{ key, n }, …] }  (Act Section price × sections found)
exports.getSectionsBatch = handle(async (req, res) => {
  const uid = userId(req);
  const raw = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  if (!raw.length) throw new EcourtError(400, 'MISSING_SECTIONS', 'Add at least one act + section');
  if (raw.length > 50) throw new EcourtError(400, 'BATCH_SIZE_EXCEEDED', 'At most 50 sections at once');
  const items = raw.map(actArgs);
  // Field names sent in both common spellings; confirm against the docs and trim if needed.
  const data = { sections: items.map((i) => ({ key: i.key, actKey: i.key, act: i.key, number: i.n, section: i.n })) };
  const { out, ch } = await paid(uid, 'act_section', { qty: items.length, ref: `${items.length} sections` }, async () => (await ecourts('POST', PATHS.sectionsBatch, { data, userId: uid })).data);
  const found = listOf(out).filter((s) => s && !s.notFound && !s.error && s.found !== false).length;
  const missing = Math.max(0, items.length - found);
  if (missing && ch) await wallet.refund(ch, 'sections_not_found', missing * wallet.priceOf('act_section'));
  res.json({ result: out, found, missing, charged: ch && ch.amount > 0 ? wallet.chargeInfo(ch) : null, balance: await balancePayload(uid) });
});

// GET /ecourt/acts/status   (free — corpus status)
exports.getCorpusStatus = handle(async (req, res) => {
  const uid = userId(req);
  res.json(await memoized('acts:status', 3600e3, async () => (await ecourts('GET', PATHS.corpusStatus, { userId: uid })).data));
});

/* ========================================================= 8. My Cases */

const ROLES = ['petitioner', 'respondent', 'other'];
const clip = (v, n) => (v == null || v === '' ? null : String(v).trim().slice(0, n));

// GET /ecourt/my-cases — saved cases with their latest saved details and unseen updates (free)
exports.listMyCases = handle(async (req, res) => {
  const uid = userId(req);
  const rows = await q(
    `SELECT m.id, m.cnr, m.label, m.client_name, m.role, m.notes, m.auto_sync,
            DATE_FORMAT(m.last_synced_at, '%Y-%m-%d %H:%i') AS last_synced_at,
            DATE_FORMAT(m.created_at, '%Y-%m-%d') AS added_on,
            c.title, c.court_name, c.case_status, c.case_type_label, c.order_count,
            DATE_FORMAT(c.next_hearing_date, '%Y-%m-%d') AS next_hearing_date,
            DATE_FORMAT(c.fetched_at, '%Y-%m-%d %H:%i') AS fetched_at,
            (SELECT COUNT(*) FROM ecourt_case_updates u WHERE u.cnr = m.cnr AND u.id > m.last_seen_update) AS new_updates,
            (SELECT JSON_OBJECT('type', u.event_type, 'details', u.details, 'at', DATE_FORMAT(u.created_at, '%Y-%m-%d %H:%i'))
               FROM ecourt_case_updates u WHERE u.cnr = m.cnr ORDER BY u.id DESC LIMIT 1) AS last_update
       FROM ecourt_my_cases m
       LEFT JOIN ecourt_cases c ON c.cnr = m.cnr
      WHERE m.user_id=? AND m.active=1
      ORDER BY c.next_hearing_date IS NULL, c.next_hearing_date, m.id DESC`,
    [uid],
  );
  res.json({
    cases: rows.map((r) => ({
      ...r,
      auto_sync: Boolean(r.auto_sync),
      new_updates: Number(r.new_updates || 0),
      last_update: r.last_update ? (() => { const u = parseJson(r.last_update); return u ? { ...u, details: parseJson(u.details) } : null; })() : null,
    })),
    syncPricePerCase: Math.round((wallet.priceOf('refresh') + wallet.priceOf('case_detail')) * 100) / 100,
    autoSyncOn: process.env.ECOURT_SYNC_ENABLED === 'true',
    balance: await balancePayload(uid),
  });
});

// POST /ecourt/my-cases  { cnr, label?, clientName?, role?, notes?, autoSync? }
// Uses the saved case (free) or fetches it once (Case Detail price).
exports.addMyCase = handle(async (req, res) => {
  const uid = userId(req);
  const b = req.body || {};
  const cnr = assertCnr(b.cnr);
  let ch = null;
  let data;
  const hit = await store.readCachedCase(cnr, 30 * 24 * 3600e3);
  if (hit) data = hit.data;
  else {
    const r = await paid(uid, 'case_detail', { ref: cnr }, async () => store.fetchCase(cnr, uid));
    data = r.out.data;
    ch = r.ch;
  }
  const norm = normalizeCaseDetail(data);
  const ins = await q(
    `INSERT INTO ecourt_my_cases (user_id, cnr, label, client_name, role, notes, auto_sync, last_seen_update)
     VALUES (?,?,?,?,?,?,?, (SELECT COALESCE(MAX(id),0) FROM ecourt_case_updates WHERE cnr=?))
     ON DUPLICATE KEY UPDATE active=1, label=COALESCE(VALUES(label), label), client_name=COALESCE(VALUES(client_name), client_name),
       role=COALESCE(VALUES(role), role), notes=COALESCE(VALUES(notes), notes), auto_sync=VALUES(auto_sync), id=LAST_INSERT_ID(id)`,
    [uid, cnr, clip(b.label, 160), clip(b.clientName, 160), ROLES.includes(b.role) ? b.role : null, clip(b.notes, 4000), b.autoSync === false ? 0 : 1, cnr],
  );
  if (!(await store.readSnapshot(cnr))) await store.writeSnapshot(store.snapshotOf(norm));
  res.status(201).json(await withBilling(uid, { id: ins.insertId, cnr, title: norm.row.title, nextHearingDate: norm.row.next_hearing_date }, ch, Boolean(hit)));
});

// GET /ecourt/my-cases/check/:cnr — is this case in My Cases? (free)
exports.checkMyCase = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = assertCnr(req.params.cnr);
  const rows = await q('SELECT id FROM ecourt_my_cases WHERE user_id=? AND cnr=? AND active=1', [uid, cnr]);
  res.json({ saved: Boolean(rows[0]), id: rows[0] ? rows[0].id : null });
});

// PATCH /ecourt/my-cases/:id  { label?, clientName?, role?, notes?, autoSync? }
exports.updateMyCase = handle(async (req, res) => {
  const uid = userId(req);
  const b = req.body || {};
  const sets = [];
  const vals = [];
  if (b.label !== undefined) { sets.push('label=?'); vals.push(clip(b.label, 160)); }
  if (b.clientName !== undefined) { sets.push('client_name=?'); vals.push(clip(b.clientName, 160)); }
  if (b.role !== undefined) { sets.push('role=?'); vals.push(ROLES.includes(b.role) ? b.role : null); }
  if (b.notes !== undefined) { sets.push('notes=?'); vals.push(clip(b.notes, 4000)); }
  if (typeof b.autoSync === 'boolean') { sets.push('auto_sync=?'); vals.push(b.autoSync ? 1 : 0); }
  if (!sets.length) throw new EcourtError(400, 'NOTHING_TO_UPDATE', 'No changes sent');
  const r = await q(`UPDATE ecourt_my_cases SET ${sets.join(', ')} WHERE id=? AND user_id=? AND active=1`, [...vals, Number(req.params.id), uid]);
  if (!r.affectedRows) throw new EcourtError(404, 'NOT_FOUND', 'Case not in My Cases');
  res.json({ ok: true });
});

// DELETE /ecourt/my-cases/:id
exports.removeMyCase = handle(async (req, res) => {
  const uid = userId(req);
  const r = await q('UPDATE ecourt_my_cases SET active=0 WHERE id=? AND user_id=?', [Number(req.params.id), uid]);
  if (!r.affectedRows) throw new EcourtError(404, 'NOT_FOUND', 'Case not in My Cases');
  res.json({ ok: true });
});

// GET /ecourt/my-cases/updates?cnr= — change feed for this user's cases (free)
exports.listMyCaseUpdates = handle(async (req, res) => {
  const uid = userId(req);
  const cnr = req.query.cnr ? assertCnr(req.query.cnr) : null;
  const rows = await q(
    `SELECT u.id, u.cnr, u.event_type, u.details, DATE_FORMAT(u.created_at, '%Y-%m-%d %H:%i') AS created_at,
            c.title, (u.id > m.last_seen_update) AS is_new
       FROM ecourt_case_updates u
       JOIN ecourt_my_cases m ON m.cnr = u.cnr AND m.user_id=? AND m.active=1
       LEFT JOIN ecourt_cases c ON c.cnr = u.cnr
      WHERE u.created_at >= m.created_at ${cnr ? 'AND u.cnr=?' : ''}
      ORDER BY u.id DESC LIMIT 100`,
    cnr ? [uid, cnr] : [uid],
  );
  res.json({ updates: rows.map((r) => ({ ...r, details: parseJson(r.details), is_new: Boolean(r.is_new) })) });
});

// POST /ecourt/my-cases/seen  { id? } — mark updates as seen (one case, or all)
exports.markMyCasesSeen = handle(async (req, res) => {
  const uid = userId(req);
  const id = req.body && req.body.id ? Number(req.body.id) : null;
  await q(
    `UPDATE ecourt_my_cases m SET last_seen_update = (SELECT COALESCE(MAX(u.id), 0) FROM ecourt_case_updates u WHERE u.cnr = m.cnr)
      WHERE m.user_id=? AND m.active=1 ${id ? 'AND m.id=?' : ''}`,
    id ? [uid, id] : [uid],
  );
  res.json({ ok: true });
});

// POST /ecourt/my-cases/sync  { ids?: [...] } — refresh this user's cases now (Refresh + Case Detail price per case, runs in the background)
exports.syncMyCases = handle(async (req, res) => {
  const uid = userId(req);
  const ids = Array.isArray(req.body && req.body.ids) ? req.body.ids.map(Number).filter(Boolean).slice(0, 200) : null;
  const rows = await q(
    `SELECT cnr FROM ecourt_my_cases WHERE user_id=? AND active=1 ${ids && ids.length ? 'AND id IN (?)' : ''}`,
    ids && ids.length ? [uid, ids] : [uid],
  );
  if (!rows.length) throw new EcourtError(400, 'NO_CASES', 'No cases to sync');
  const perCase = wallet.priceOf('refresh') + wallet.priceOf('case_detail');
  const bal = await wallet.getBalance(uid);
  if (Math.max(bal.credits, bal.wallet) < perCase) {
    throw new EcourtError(402, 'INSUFFICIENT_BALANCE', `Syncing needs ₹${perCase.toFixed(2)} per case. Please recharge.`);
  }
  runEcourtSync({ userId: uid, cnrs: rows.map((r) => r.cnr), manual: true }).catch((e) => console.error('[ecourt-sync]', e));
  res.status(202).json({ status: 'started', cases: rows.length, pricePerCase: Math.round(perCase * 100) / 100 });
});