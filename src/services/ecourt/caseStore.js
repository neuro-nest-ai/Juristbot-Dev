const crypto = require('crypto');
const { q, x, tx, parseJson } = require('./ecourtDb');
const { ecourts, PATHS } = require('./ecourtsClient');
const { normalizeCaseDetail, snapshotOf } = require('./caseNormalize');

const CASE_COLS = [
  'cnr', 'title', 'court_name', 'court_code', 'court_no', 'state', 'district', 'case_type', 'case_type_label',
  'case_status', 'disposal_type', 'contested_status', 'category_path', 'filing_number', 'filing_date',
  'registration_number', 'registration_date', 'first_hearing_date', 'last_hearing_date', 'next_hearing_date',
  'decision_date', 'case_duration_days', 'order_count', 'interim_order_count', 'judgment_count', 'hearing_count',
  'ia_count', 'fir_number', 'fir_police_station', 'fir_year', 'upstream_modified_at',
];

/** Save one Case Detail response (child rows replaced). Returns the normalised object. */
async function upsertCase(data) {
  const norm = normalizeCaseDetail(data);
  const { row, parties, hearings, business, orders } = norm;

  await tx(async (conn) => {
    const cols = [...CASE_COLS, 'raw_json'];
    const updates = cols.filter((c) => c !== 'cnr').map((c) => `${c}=VALUES(${c})`).join(', ');
    await conn.query(
      `INSERT INTO ecourt_cases (${cols.join(', ')}) VALUES (?)
       ON DUPLICATE KEY UPDATE ${updates}, fetched_at=NOW()`,
      [[...CASE_COLS.map((c) => row[c]), JSON.stringify(data)]],
    );

    await conn.query('DELETE FROM ecourt_case_parties WHERE cnr=?', [row.cnr]);
    await conn.query('DELETE FROM ecourt_case_hearings WHERE cnr=?', [row.cnr]);
    await conn.query('DELETE FROM ecourt_case_business WHERE cnr=?', [row.cnr]);

    if (parties.length) {
      await conn.query('INSERT INTO ecourt_case_parties (cnr, side, name) VALUES ?', [parties.map((p) => [row.cnr, p.side, p.name])]);
    }
    if (hearings.length) {
      await conn.query('INSERT INTO ecourt_case_hearings (cnr, business_on, hearing_date, purpose, judge) VALUES ?',
        [hearings.map((h) => [row.cnr, h.business_on, h.hearing_date, h.purpose, h.judge])]);
    }
    if (business.length) {
      await conn.query('INSERT INTO ecourt_case_business (cnr, entry_date, court_of, business, next_purpose, next_hearing_date) VALUES ?',
        [business.map((b) => [row.cnr, b.entry_date, b.court_of, b.business, b.next_purpose, b.next_hearing_date])]);
    }
    if (orders.length) {
      await conn.query(
        `INSERT INTO ecourt_case_orders (cnr, filename, kind, order_date, description) VALUES ?
         ON DUPLICATE KEY UPDATE kind=VALUES(kind), order_date=VALUES(order_date), description=VALUES(description)`,
        [orders.map((o) => [row.cnr, o.filename, o.kind, o.order_date, o.description])],
      );
    }
  });
  return norm;
}

/** Saved Case Detail (free) when younger than maxAgeMs, else null. */
async function readCachedCase(cnr, maxAgeMs = Number(process.env.ECOURT_CASE_CACHE_HOURS || 6) * 3600e3) {
  const rows = await q(
    `SELECT raw_json, DATE_FORMAT(fetched_at, '%Y-%m-%d %H:%i') AS fetched_at,
            TIMESTAMPDIFF(SECOND, fetched_at, NOW()) AS age_s
       FROM ecourt_cases WHERE cnr=?`,
    [cnr],
  );
  if (rows[0] && Number(rows[0].age_s) * 1000 < maxAgeMs) {
    return { data: parseJson(rows[0].raw_json), cached: true, fetchedAt: rows[0].fetched_at };
  }
  return null;
}

/** Case Detail from eCourts (paid — the caller charges), saved for everyone. */
async function fetchCase(cnr, userId) {
  const r = await ecourts('GET', PATHS.caseDetail(cnr), { userId });
  const norm = await upsertCase(r.data);
  return { data: r.data, norm, cached: false, fetchedAt: null, requestId: r.meta && r.meta.request_id };
}

/** Dates are formatted in SQL so a DATE never shifts a day through JS timezones. */
async function readSnapshot(cnr) {
  const rows = await q(
    `SELECT cnr, DATE_FORMAT(next_hearing_date, '%Y-%m-%d') AS next_hearing_date, order_count, ia_count,
            case_status, court_code, last_order_file, DATE_FORMAT(last_order_date, '%Y-%m-%d') AS last_order_date
       FROM ecourt_case_snapshots WHERE cnr=?`,
    [cnr],
  );
  return rows[0] || null;
}

async function writeSnapshot(s) {
  await q(
    `INSERT INTO ecourt_case_snapshots (cnr, next_hearing_date, order_count, ia_count, case_status, court_code, last_order_file, last_order_date)
     VALUES (?,?,?,?,?,?,?,?)
     ON DUPLICATE KEY UPDATE next_hearing_date=VALUES(next_hearing_date), order_count=VALUES(order_count), ia_count=VALUES(ia_count),
       case_status=VALUES(case_status), court_code=VALUES(court_code), last_order_file=VALUES(last_order_file),
       last_order_date=VALUES(last_order_date), snapshot_at=NOW()`,
    [s.cnr, s.next_hearing_date, s.order_count, s.ia_count, s.case_status, s.court_code, s.last_order_file, s.last_order_date],
  );
}

/** Case row for alert messages (dates as YYYY-MM-DD strings). */
async function readCaseRow(cnr) {
  const rows = await q(
    `SELECT cnr, title, court_name, case_status, disposal_type,
            DATE_FORMAT(next_hearing_date, '%Y-%m-%d') AS next_hearing_date
       FROM ecourt_cases WHERE cnr=?`,
    [cnr],
  );
  return rows[0] || null;
}

/* ------------------------------------------------ saved answers (free to reopen) */

const cacheKey = (kind, parts) => crypto.createHash('sha256').update(JSON.stringify([kind, parts])).digest('hex');

/** Saved answer younger than maxAgeHours, else null. */
async function readCache(kind, parts, maxAgeHours) {
  const rows = await q(
    `SELECT data_json, DATE_FORMAT(fetched_at, '%Y-%m-%d %H:%i') AS fetched_at FROM ecourt_cache
      WHERE cache_key=? AND fetched_at > NOW() - INTERVAL ? HOUR`,
    [cacheKey(kind, parts), maxAgeHours],
  );
  return rows[0] ? { data: parseJson(rows[0].data_json), fetchedAt: rows[0].fetched_at } : null;
}

/** Never breaks a request: a failed save is only logged. */
async function writeCache(kind, parts, label, data) {
  try {
    await q(
      `INSERT INTO ecourt_cache (cache_key, kind, label, data_json) VALUES (?,?,?,?)
       ON DUPLICATE KEY UPDATE data_json=VALUES(data_json), label=VALUES(label), fetched_at=NOW()`,
      [cacheKey(kind, parts), kind, label ? String(label).slice(0, 255) : null, JSON.stringify(data == null ? null : data)],
    );
  } catch (e) {
    console.warn(`[ecourt] could not save (${kind}): ${e.code || ''} ${String(e.message).slice(0, 160)}`);
  }
}

/* ------------------------------------------------------------- order PDFs */

async function readOrderFile(cnr, filename, signed) {
  const rows = await q('SELECT body FROM ecourt_order_files WHERE cnr=? AND filename=? AND signed=?', [cnr, filename, signed ? 1 : 0]);
  return rows[0] ? rows[0].body : null;
}

const ORDER_MAX_BYTES = () => Number(process.env.ECOURT_ORDER_CACHE_MAX_MB || 40) * 1048576;

async function writeOrderFile(cnr, filename, signed, body) {
  if (!body || !body.length || body.length > ORDER_MAX_BYTES()) return;
  try {
    await x(
      `INSERT INTO ecourt_order_files (cnr, filename, signed, body, size_bytes) VALUES (?,?,?,?,?)
       ON DUPLICATE KEY UPDATE body=VALUES(body), size_bytes=VALUES(size_bytes), fetched_at=NOW()`,
      [cnr, filename, signed ? 1 : 0, body, body.length],
    );
  } catch (e) {
    console.warn(`[ecourt] could not save order PDF ${cnr}/${filename}: ${e.code || ''} ${String(e.message).slice(0, 160)}`);
  }
}

module.exports = {
  upsertCase, readCachedCase, fetchCase, readSnapshot, writeSnapshot, readCaseRow, snapshotOf,
  readCache, writeCache, readOrderFile, writeOrderFile,
};