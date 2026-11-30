const { getPool } = require('../../database/db');

async function q(sql, params = []) {
  const [rows] = await getPool().promise().query(sql, params);
  return rows;
}

/** Prepared statement (binary protocol): big files go as raw bytes, not doubled as hex text. */
async function x(sql, params = []) {
  const [rows] = await getPool().promise().execute(sql, params);
  return rows;
}

async function tx(fn) {
  const conn = await getPool().promise().getConnection();
  try {
    await conn.beginTransaction();
    const out = await fn(conn);
    await conn.commit();
    return out;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

const parseJson = (v) => {
  if (v == null) return null;
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch (_) { return null; }
};

module.exports = { q, x, tx, parseJson };