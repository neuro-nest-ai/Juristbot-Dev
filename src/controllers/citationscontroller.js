/**
 * Citations controller — Indian Kanoon behind Jurist Bot's API.
 * Mounted under /citations (src/routes/Citationsroute.js).
 *
 *   GET  /citations/usage                       credits, wallet, prices
 *   GET  /citations/history                     this user's latest actions
 *   GET  /citations/search                      search judgments            (Search price)
 *   POST /citations/verify                      does a citation exist?      (Search price)
 *   GET  /citations/docs/:tid                   judgment + cites + cited by (Document price)
 *   GET  /citations/docs/:tid/fragments?q=      paragraphs that match q     (Document Fragment price)
 *   GET  /citations/docs/:tid/meta              quick look: court, date…    (Document Metainfo price)
 *   GET  /citations/docs/:tid/court-copy        original court copy file    (Original Document price)
 *   GET  /citations/docs/:tid/list?type=citedby|cites&page=0
 *                                               all cases that cite / are cited, 10 per page (Search price)
 *
 * Billing (1 credit = ₹1): the Kanoon price comes out of the user's latest Credits
 * row; when credits are not enough, out of wallet.wallet_amount. Saved results are
 * free. A failed Kanoon call is refunded. Every action is stored in cite_user_history.
 */
const { CiteError } = require('../services/citations/citeDb');
const { ikanoon } = require('../services/citations/ikanoonClient');
const {
  normalizeSearch, normalizeDoc, normalizeFragments, normalizeMeta, parseOrigDoc, sniff, courtCopyText,
} = require('../services/citations/normalize');
const store = require('../services/citations/citeStore');
const wallet = require('../services/citations/citeWallet');
const { textToPdf } = require('../services/citations/textPdf');

/* ------------------------------------------------------------------ helpers */

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (err) {
    const known = err instanceof CiteError;
    const status = known && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) console.error('[citations]', err);
    if (res.headersSent) return;
    res.status(status).json({
      error: { code: known ? err.code : 'INTERNAL', message: known ? err.message : 'Something went wrong' },
    });
  }
};


function userId(req) {
  const u = req.user || {};
  const fromToken = u.id || u.userId || u.user_id || u._id;
  if (fromToken) return String(fromToken);
  const sent = (req.query && req.query.user_id) || (req.body && req.body.user_id);
  const id = sent == null ? '' : String(sent).trim();
  if (id && id !== 'undefined' && id !== 'null' && id.length <= 64) return id;
  throw new CiteError(401, 'UNAUTHENTICATED', 'Please sign in again');
}

const COURTS = {
  all: null,
  supremecourt: 'supremecourt',
  highcourts: 'highcourts',
  tribunals: 'tribunals',
};

function ikDate(v, field) {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v));
  if (!m) throw new CiteError(400, 'INVALID_DATE', `${field} must be a date (YYYY-MM-DD)`);
  return `${Number(m[3])}-${Number(m[2])}-${m[1]}`;
}

function cleanText(v, min, max, field) {
  const s = String(v == null ? '' : v).replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length < min) throw new CiteError(400, 'INVALID_INPUT', `${field} is too short`);
  if (s.length > max) throw new CiteError(400, 'INVALID_INPUT', `${field} is too long (max ${max} characters)`);
  return s;
}

function tidParam(req) {
  const tid = Number(req.params.tid);
  if (!Number.isSafeInteger(tid) || tid <= 0) throw new CiteError(400, 'INVALID_INPUT', 'Invalid judgment id');
  return tid;
}

const PRICED = ['search', 'doc', 'origdoc', 'docfragment', 'docmeta'];

/** { credits, wallet, prices } — sent with every response so the page can update its pill. */
async function balancePayload(uid) {
  const prices = {};
  PRICED.forEach((k) => { prices[k] = wallet.priceOf(k); });
  return { ...(await wallet.getBalance(uid)), prices };
}

async function paidCall(uid, endpoint, fn) {
  const charged = await wallet.charge(uid, endpoint);
  try {
    const out = await fn();
    return { out, charged: { from: charged.from, amount: charged.amount } };
  } catch (e) {
    await wallet.refund(charged);
    throw e;
  }
}

exports.getUsage = handle(async (req, res) => {
  const uid = userId(req);
  res.json(await balancePayload(uid));
});

// GET /citations/history?limit=20
exports.getHistory = handle(async (req, res) => {
  const uid = userId(req);
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
  res.json({ items: await store.listHistory(uid, limit) });
});

// GET /citations/search?q=&court=all|supremecourt|highcourts|tribunals&from=YYYY-MM-DD&to=YYYY-MM-DD&page=0
exports.search = handle(async (req, res) => {
  const uid = userId(req);
  const text = cleanText(req.query.q, 2, 300, 'Search');
  const courtKey = String(req.query.court || 'all');
  if (!Object.prototype.hasOwnProperty.call(COURTS, courtKey)) throw new CiteError(400, 'INVALID_INPUT', 'Unknown court filter');
  const from = ikDate(req.query.from, 'From date');
  const to = ikDate(req.query.to, 'To date');
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 0, 0), 99);

  let formInput = text;
  if (COURTS[courtKey]) formInput += ` doctypes: ${COURTS[courtKey]}`;
  if (from) formInput += ` fromdate: ${from}`;
  if (to) formInput += ` todate: ${to}`;

  const hash = store.searchKey(['search', formInput.toLowerCase(), page]);
  const hit = await store.readSearch(hash);
  if (hit) {
    if (page === 0) await store.addHistory({ userId: uid, action: 'search', queryText: text, court: courtKey, resultCount: hit.results.length, cached: true });
    return res.json({ ...hit, cached: true, charged: null, balance: await balancePayload(uid) });
  }

  const { out: result, charged } = await paidCall(uid, 'search', async () => {
    const raw = await ikanoon('search', '/search/', { formInput, pagenum: page }, uid);
    return normalizeSearch(raw, page);
  });
  await store.writeSearch(hash, formInput, result);
  await store.addHistory({ userId: uid, action: 'search', queryText: text, court: courtKey, resultCount: result.results.length, cached: false, charged });
  res.json({ ...result, cached: false, charged, balance: await balancePayload(uid) });
});

// POST /citations/verify   { "text": "(2017) 10 SCC 1" }  or a case name
exports.verify = handle(async (req, res) => {
  const uid = userId(req);
  const text = cleanText(req.body && req.body.text, 3, 300, 'Citation');
  const phrase = `"${text.replace(/"/g, '')}"`;

  const hash = store.searchKey(['verify', phrase.toLowerCase()]);
  let result = await store.readSearch(hash);
  let cached = true;
  let charged = null;
  if (!result) {
    cached = false;
    const r = await paidCall(uid, 'search', async () => {
      const raw = await ikanoon('search', '/search/', { formInput: phrase, pagenum: 0 }, uid);
      return normalizeSearch(raw, 0);
    });
    result = r.out;
    charged = r.charged;
    await store.writeSearch(hash, phrase, result);
  }
  const matches = result.results.slice(0, 5);
  await store.addHistory({ userId: uid, action: 'verify', queryText: text, resultCount: matches.length, found: matches.length > 0, cached, charged });
  res.json({
    query: text,
    found: matches.length > 0,
    matches,
    cached,
    charged,
    balance: await balancePayload(uid),
  });
});

// GET /citations/docs/:tid
exports.getDoc = handle(async (req, res) => {
  const uid = userId(req);
  const tid = tidParam(req);
  const lists = Math.min(Math.max(Number(process.env.CITE_MAX_LISTS || 20), 5), 50);

  const hit = await store.readDoc(tid, lists);
  if (hit) {
    await store.addHistory({ userId: uid, action: 'doc', tid, title: hit.title, cached: true });
    return res.json({ ...hit, cached: true, charged: null, balance: await balancePayload(uid) });
  }

  const { out: doc, charged } = await paidCall(uid, 'doc', async () => {
    const raw = await ikanoon('doc', `/doc/${tid}/`, { maxcites: lists, maxcitedby: lists }, uid);
    if (process.env.CITE_DEBUG_RAW === 'true') {
      // Debug only — must never break the request.
      try {
        const peek = (v) => {
          if (Array.isArray(v)) return `array(${v.length})${v.length ? ` first=${String(JSON.stringify(v[0])).slice(0, 200)}` : ''}`;
          if (typeof v === 'string') return `string ${JSON.stringify(v.slice(0, 200))}`;
          if (v && typeof v === 'object') return `object keys=${Object.keys(v).slice(0, 10).join(',')}`;
          return `${typeof v} ${String(v)}`;
        };
        console.log('[citations] raw doc keys:', Object.keys(raw || {}).join(', '));
        ['cites', 'citedby', 'citeList', 'citedbyList', 'covers', 'citetid'].forEach((k) => {
          if (raw && raw[k] !== undefined) console.log(`[citations]   ${k}:`, peek(raw[k]));
        });
      } catch (_) { /* ignore */ }
    }
    const d = normalizeDoc(raw, tid);
    if (!d.title && !d.text) throw new CiteError(404, 'NOT_FOUND', 'That judgment was not found.');
    return d;
  });
  await store.writeDoc(doc, lists);
  await store.addHistory({ userId: uid, action: 'doc', tid, title: doc.title, cached: false, charged });
  res.json({ ...doc, cached: false, charged, balance: await balancePayload(uid) });
});

// GET /citations/docs/:tid/fragments?q=right to privacy
exports.getFragments = handle(async (req, res) => {
  const uid = userId(req);
  const tid = tidParam(req);
  const text = cleanText(req.query.q, 2, 300, 'Search words');

  const hash = store.searchKey(['fragment', tid, text.toLowerCase()]);
  let result = await store.readSearch(hash);
  let cached = true;
  let charged = null;
  if (!result) {
    cached = false;
    const r = await paidCall(uid, 'docfragment', async () => {
      const raw = await ikanoon('docfragment', `/docfragment/${tid}/`, { formInput: text }, uid);
      return normalizeFragments(raw, tid);
    });
    result = r.out;
    charged = r.charged;
    await store.writeSearch(hash, `fragment ${tid} ${text}`, result);
  }
  await store.addHistory({ userId: uid, action: 'fragment', queryText: text, tid, title: result.title, resultCount: result.fragments.length, cached, charged });
  res.json({ ...result, query: text, cached, charged, balance: await balancePayload(uid) });
});

// GET /citations/docs/:tid/meta
exports.getMeta = handle(async (req, res) => {
  const uid = userId(req);
  const tid = tidParam(req);

  let meta = await store.readMeta(tid);
  let cached = true;
  let charged = null;
  if (!meta) {
    cached = false;
    const r = await paidCall(uid, 'docmeta', async () => {
      const raw = await ikanoon('docmeta', `/docmeta/${tid}/`, {}, uid);
      const m = normalizeMeta(raw, tid);
      if (!m.title && !m.details.length) throw new CiteError(404, 'NOT_FOUND', 'No details found for this judgment.');
      return m;
    });
    meta = r.out;
    charged = r.charged;
    await store.writeMeta(tid, meta);
  }
  await store.addHistory({ userId: uid, action: 'meta', tid, title: meta.title, cached, charged });
  res.json({ ...meta, cached, charged, balance: await balancePayload(uid) });
});

// GET /citations/docs/:tid/court-copy   → the file itself (PDF usually)
exports.getCourtCopy = handle(async (req, res) => {
  const uid = userId(req);
  const tid = tidParam(req);

  let file = await store.readOrigDoc(tid);
  // A copy saved by an older version may be broken (not a real PDF / image / HTML) — fetch it again.
  if (file && file.contentType !== 'text/plain' && !sniff(file.body)) file = null;
  let cached = true;
  let charged = null;
  if (!file) {
    cached = false;
    const r = await paidCall(uid, 'origdoc', async () => {
      const raw = await ikanoon('origdoc', `/origdoc/${tid}/`, {}, uid);
      const f = parseOrigDoc(raw);
      if (!f) throw new CiteError(404, 'NO_COURT_COPY', 'Indian Kanoon has no court copy for this judgment.');
      return f;
    });
    file = r.out;
    charged = r.charged;
    await store.writeOrigDoc(tid, file);
  }
  const title = await store.knownTitle(tid);
  await store.addHistory({ userId: uid, action: 'courtcopy', tid, title, cached, charged });

  // Court copies that came as old court-website HTML / plain text → always give the user a PDF.
  if (file.contentType === 'text/html' || file.contentType === 'text/plain') {
    const text = courtCopyText(file.body, file.contentType);
    if (text) {
      file = {
        contentType: 'application/pdf',
        ext: 'pdf',
        body: textToPdf(title || `Judgment ${tid}`, text, `Court copy from Indian Kanoon - document ${tid}`),
      };
    }
  }

  res.set({
    // Let the React app (another origin) read the file name and type.
    'Access-Control-Expose-Headers': 'Content-Disposition, Content-Type, X-Cite-Cached, X-Cite-Charged',
    'Content-Type': file.contentType === 'text/html' || file.contentType === 'text/plain' ? `${file.contentType}; charset=utf-8` : file.contentType,
    'Content-Disposition': `attachment; filename="judgment-${tid}-court-copy.${file.ext}"`,
    'Content-Length': String(file.body.length),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'private, no-store',
    'X-Cite-Cached': cached ? '1' : '0',
    'X-Cite-Charged': charged ? `${charged.from}:${charged.amount}` : '',
  });
  res.send(file.body);
});

// GET /citations/docs/:tid/list?type=citedby|cites&page=0
// Full "Cited by" / "Cites" list, 10 per page — the same search Indian Kanoon's own
// "Cited by N" link runs (formInput "citedby: <tid>" / "cites: <tid>").
exports.getCiteList = handle(async (req, res) => {
  const uid = userId(req);
  const tid = tidParam(req);
  const type = req.query.type === 'cites' ? 'cites' : 'citedby';
  const page = Math.min(Math.max(parseInt(req.query.page, 10) || 0, 0), 99);
  const formInput = `${type}: ${tid}`;

  const hash = store.searchKey(['citelist', type, tid, page]);
  let result = await store.readSearch(hash);
  let cached = true;
  let charged = null;
  if (!result) {
    cached = false;
    const r = await paidCall(uid, 'search', async () => {
      const raw = await ikanoon('search', '/search/', { formInput, pagenum: page }, uid);
      return normalizeSearch(raw, page);
    });
    result = r.out;
    charged = r.charged;
    await store.writeSearch(hash, formInput, result);
  }
  await store.addHistory({ userId: uid, action: 'citelist', queryText: formInput, tid, resultCount: result.results.length, cached, charged });
  res.json({ ...result, type, tid, cached, charged, balance: await balancePayload(uid) });
});