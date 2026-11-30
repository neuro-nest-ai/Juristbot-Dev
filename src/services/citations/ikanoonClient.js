const axios = require('axios');
const { q, CiteError } = require('./citeDb');
const { priceOf } = require('./citeWallet');

const baseUrl = () => (process.env.IKANOON_BASE_URL || 'https://api.indiankanoon.org').replace(/\/$/, '');

/** Every real Kanoon call is logged with its price (cite_api_calls) — for checking the bill. */
async function logCall(row) {
  try {
    await q(
      'INSERT INTO cite_api_calls (user_id, endpoint, http_status, cost_paise, duration_ms, error_code) VALUES (?,?,?,?,?,?)',
      [row.userId || null, row.endpoint, row.status || null, row.cost, row.ms, row.error || null],
    );
  } catch (_) {
    /* logging must never break a request */
  }
}

async function ikanoon(endpoint, path, params, userId) {
  const token = process.env.IKANOON_API_TOKEN;
  if (!token) throw new CiteError(500, 'CITATIONS_NOT_CONFIGURED', 'Citations API token is not set on the server');

  const started = Date.now();
  const costPaise = Math.round(priceOf(endpoint) * 100);
  try {
    const res = await axios.request({
      method: process.env.IKANOON_HTTP_METHOD || 'POST',
      url: baseUrl() + path,
      params,
      headers: { Authorization: `Token ${token}`, Accept: 'application/json' },
      timeout: Number(process.env.IKANOON_TIMEOUT_MS || 30000),
    });
    let data = res.data;
    if (typeof data === 'string') {
      try { data = JSON.parse(data); } catch (_) {
        throw new CiteError(502, 'CITATIONS_UPSTREAM_ERROR', 'The citations service returned invalid JSON.');
      }
    }
    if (data && typeof data === 'object' && data.errmsg) {
      const msg = String(data.errmsg);
      // "No such document found with tid: …" — Kanoon has no record for this endpoint (common for Acts / Sections).
      const missing = /no such document|not found|does not exist|not available/i.test(msg);
      await logCall({ userId, endpoint, status: res.status, cost: 0, ms: Date.now() - started, error: missing ? 'IK_NOT_FOUND' : 'IK_ERRMSG' });
      if (missing) {
        const what = {
          origdoc: ['NO_COURT_COPY', 'Indian Kanoon has no court copy for this document.'],
          doc: ['NOT_FOUND', 'This document is not available on Indian Kanoon.'],
          docfragment: ['NOT_FOUND', 'This document is not available on Indian Kanoon.'],
        }[endpoint] || ['NOT_FOUND', 'Indian Kanoon has no details for this document.'];
        throw new CiteError(404, what[0], what[1]);
      }
      throw new CiteError(502, 'CITATIONS_UPSTREAM_ERROR', msg.slice(0, 200));
    }
    await logCall({ userId, endpoint, status: res.status, cost: costPaise, ms: Date.now() - started });
    return data;
  } catch (err) {
    if (err instanceof CiteError) throw err;
    const status = err.response ? err.response.status : null;
    let code = 'CITATIONS_UPSTREAM_ERROR';
    let message = 'The citations service failed. Please try again.';
    if (!err.response) {
      code = err.code === 'ECONNABORTED' ? 'CITATIONS_TIMEOUT' : 'CITATIONS_UNREACHABLE';
      message = code === 'CITATIONS_TIMEOUT' ? 'The citations service is slow right now. Please try again.' : 'The citations service is not reachable right now.';
    } else if (status === 401 || status === 403) {
      // Kanoon's own reason (bad token, balance over, document blocked…) goes to the server log.
      let body = err.response.data;
      if (body && typeof body === 'object') body = body.errmsg || body.detail || body.message || JSON.stringify(body);
      const reason = String(body || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300);
      console.warn(`[citations] Indian Kanoon ${status} on ${endpoint} ${path}: ${reason || '(no message)'}`);
      code = 'CITATIONS_AUTH_FAILED';
      message = 'Indian Kanoon refused this request. Please try again later or contact the admin.';
    } else if (status === 404) {
      code = 'NOT_FOUND';
      message = 'That judgment was not found.';
    } else if (status === 429) {
      code = 'RATE_LIMITED';
      message = 'Too many requests. Please wait a minute.';
    }
    await logCall({ userId, endpoint, status, cost: 0, ms: Date.now() - started, error: code });
    throw new CiteError(status === 404 ? 404 : 502, code, message);
  }
}

module.exports = { ikanoon };