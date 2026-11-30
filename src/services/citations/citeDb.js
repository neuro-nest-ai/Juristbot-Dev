const { getPool } = require('../../database/db');

const db = getPool();

async function q(sql, params = []) {
  const [rows] = await db.promise().query(sql, params);
  return rows;
}

/** Prepared statement (binary protocol): big files go as raw bytes, not doubled as hex text. */
async function x(sql, params = []) {
  const [rows] = await db.promise().execute(sql, params);
  return rows;
}

/** Run fn(conn) inside one MySQL transaction. */
async function tx(fn) {
  const conn = await db.promise().getConnection();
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

class CiteError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

module.exports = { db, q, x, tx, parseJson, CiteError };