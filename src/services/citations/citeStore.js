
const crypto = require('crypto');
const { q, x, parseJson } = require('./citeDb');

const DOC_DAYS = () => Number(process.env.CITE_DOC_CACHE_DAYS || 90);
const SEARCH_DAYS = () => Number(process.env.CITE_SEARCH_CACHE_DAYS || 7);

const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');

function searchKey(parts) {
  return sha256(JSON.stringify(parts));
}

/* ---------------------------------------------- searches / verify / fragments */

async function readSearch(hash) {
  const rows = await q(
    'SELECT result_json FROM cite_search_cache WHERE query_hash = ? AND fetched_at > NOW() - INTERVAL ? DAY',
    [hash, SEARCH_DAYS()],
  );
  return rows.length ? parseJson(rows[0].result_json) : null;
}

async function writeSearch(hash, queryText, result) {
  await q(
    `INSERT INTO cite_search_cache (query_hash, query_text, result_json) VALUES (?,?,?)
     ON DUPLICATE KEY UPDATE result_json = VALUES(result_json), query_text = VALUES(query_text), fetched_at = NOW()`,
    [hash, String(queryText).slice(0, 500), JSON.stringify(result)],
  );
}

/* ------------------------------------------------------------------ judgments */

/** Saved judgment, only if it has at least `minLists` cites / cited-by stored. */
async function readDoc(tid, minLists) {
  const rows = await q(
    `SELECT tid, title, court, publish_date, body_text, cites_json, citedby_json, num_cites, num_citedby,
            UNIX_TIMESTAMP(fetched_at) AS ts
       FROM cite_doc_cache
      WHERE tid = ? AND max_lists >= ? AND fetched_at > NOW() - INTERVAL ? DAY`,
    [tid, minLists, DOC_DAYS()],
  );
  if (!rows.length) return null;
  const r = rows[0];
  return {
    tid: Number(r.tid),
    title: r.title,
    court: r.court,
    date: r.publish_date,
    text: r.body_text || '',
    cites: parseJson(r.cites_json) || [],
    citedBy: parseJson(r.citedby_json) || [],
    numCites: r.num_cites,
    numCitedBy: r.num_citedby,
    savedTs: Number(r.ts) || null,
  };
}

async function writeDoc(doc, maxLists) {
  await q(
    `INSERT INTO cite_doc_cache (tid, title, court, publish_date, body_text, cites_json, citedby_json, num_cites, num_citedby, max_lists)
     VALUES (?,?,?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE title=VALUES(title), court=VALUES(court), publish_date=VALUES(publish_date),
       body_text=VALUES(body_text), cites_json=VALUES(cites_json), citedby_json=VALUES(citedby_json),
       num_cites=VALUES(num_cites), num_citedby=VALUES(num_citedby), max_lists=VALUES(max_lists), fetched_at=NOW()`,
    [doc.tid, String(doc.title || '').slice(0, 1000), doc.court, doc.date, doc.text, JSON.stringify(doc.cites), JSON.stringify(doc.citedBy),
      doc.numCites, doc.numCitedBy, maxLists],
  );
}

/** Title of a judgment if we have it saved (for history rows). */
async function knownTitle(tid) {
  const rows = await q(
    `SELECT title FROM cite_doc_cache WHERE tid = ?
     UNION ALL SELECT JSON_UNQUOTE(JSON_EXTRACT(meta_json, '$.title')) FROM cite_meta_cache WHERE tid = ?
     LIMIT 1`,
    [tid, tid],
  );
  return rows.length && rows[0].title && rows[0].title !== 'null' ? rows[0].title : null;
}

/* ------------------------------------------------------------- quick look */

async function readMeta(tid) {
  const rows = await q(
    'SELECT meta_json FROM cite_meta_cache WHERE tid = ? AND fetched_at > NOW() - INTERVAL ? DAY',
    [tid, DOC_DAYS()],
  );
  return rows.length ? parseJson(rows[0].meta_json) : null;
}

async function writeMeta(tid, meta) {
  await q(
    `INSERT INTO cite_meta_cache (tid, meta_json) VALUES (?,?)
     ON DUPLICATE KEY UPDATE meta_json = VALUES(meta_json), fetched_at = NOW()`,
    [tid, JSON.stringify(meta)],
  );
}

/* ------------------------------------------------------------- court copy */

async function readOrigDoc(tid) {
  const rows = await q(
    'SELECT content_type, file_ext, body FROM cite_origdoc_cache WHERE tid = ? AND fetched_at > NOW() - INTERVAL ? DAY',
    [tid, DOC_DAYS()],
  );
  if (!rows.length) return null;
  return { contentType: rows[0].content_type, ext: rows[0].file_ext, body: rows[0].body };
}

// Court copies bigger than this are sent to the user but not saved (MySQL max_allowed_packet).
const ORIGDOC_CACHE_MAX_BYTES = () => Number(process.env.CITE_ORIGDOC_CACHE_MAX_MB || 8) * 1024 * 1024;

async function writeOrigDoc(tid, file) {
  if (file.body.length > ORIGDOC_CACHE_MAX_BYTES()) {
    console.warn(`[citations] court copy ${tid} is ${(file.body.length / 1048576).toFixed(1)} MB — sent, not saved`);
    return;
  }
  await x(
    `INSERT INTO cite_origdoc_cache (tid, content_type, file_ext, body, size_bytes) VALUES (?,?,?,?,?)
     ON DUPLICATE KEY UPDATE content_type = VALUES(content_type), file_ext = VALUES(file_ext),
       body = VALUES(body), size_bytes = VALUES(size_bytes), fetched_at = NOW()`,
    [tid, file.contentType, file.ext, file.body, file.body.length],  // raw bytes: needs max_allowed_packet > file size
  );
}

/* ------------------------------------------------------- per-user history */

/** Save one action in cite_user_history. Never breaks the request. */
async function addHistory(row) {
  try {
    await q(
      `INSERT INTO cite_user_history
         (user_id, action, query_text, court, tid, title, result_count, found, cached, charged_from, charged_amount)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      [
        String(row.userId).slice(0, 64), row.action,
        row.queryText ? String(row.queryText).slice(0, 500) : null,
        row.court || null,
        row.tid || null,
        row.title ? String(row.title).slice(0, 1000) : null,
        row.resultCount == null ? null : row.resultCount,
        row.found == null ? null : (row.found ? 1 : 0),
        row.cached ? 1 : 0,
        row.charged ? row.charged.from : null,
        row.charged ? row.charged.amount : 0,
      ],
    );
  } catch (e) {
    console.error('[citations] history insert failed:', e.message);
  }
}

/** Latest actions for one user (newest first). */
async function listHistory(userId, limit) {
  return q(
    `SELECT id, action, query_text, court, tid, title, result_count, found, cached, charged_from,
            charged_amount, UNIX_TIMESTAMP(created_at) AS ts
       FROM cite_user_history
      WHERE user_id = ?
      ORDER BY id DESC
      LIMIT ?`,
    [userId, limit],
  );
}

/**
 * Saving a copy must never break the user's request (they have already paid for it):
 * if the save fails (too big, DB busy…) we log it and carry on.
 */
const safe = (name, fn) => async (...args) => {
  try {
    return await fn(...args);
  } catch (e) {
    console.warn(`[citations] could not save (${name}): ${e.code || ''} ${String(e.message || e).slice(0, 160)}`);
    return undefined;
  }
};

module.exports = {
  searchKey, readSearch, writeSearch: safe('search', writeSearch),
  readDoc, writeDoc: safe('doc', writeDoc), knownTitle,
  readMeta, writeMeta: safe('meta', writeMeta),
  readOrigDoc, writeOrigDoc: safe('court copy', writeOrigDoc),
  addHistory, listHistory,
};