
const { q, tx, CiteError } = require('./citeDb');

const T = {
  signup: 'chatsignup', signupUser: 'id', signupSub: 'sub_id',
  credits: 'Credits', creditsUser: 'user_id', creditsSub: 'sub_id', creditsCol: 'credits', creditsOrder: 'id',
  wallet: 'wallet', walletUser: 'user_id', walletCol: 'wallet_amount',
};

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

/** Kanoon price per call in rupees (from .env). */
function priceOf(endpoint) {
  const p = {
    search: process.env.IKANOON_PRICE_SEARCH,
    doc: process.env.IKANOON_PRICE_DOC,
    origdoc: process.env.IKANOON_PRICE_ORIGDOC,
    docfragment: process.env.IKANOON_PRICE_FRAGMENT,
    docmeta: process.env.IKANOON_PRICE_META,
  }[endpoint];
  const defaults = { search: 0.5, doc: 0.2, origdoc: 0.5, docfragment: 0.05, docmeta: 0.02 };
  const n = Number(p);
  return Number.isFinite(n) && n >= 0 ? n : (defaults[endpoint] || 0);
}

/* ------------------------------------------------------------- lookups */

async function subIdOf(conn, userId) {
  const [rows] = await conn.query(
    `SELECT \`${T.signupSub}\` AS sub_id FROM \`${T.signup}\` WHERE \`${T.signupUser}\` = ? LIMIT 1`,
    [userId],
  );
  return rows.length ? rows[0].sub_id : null;
}

/**
 * Latest Credits row for (user_id, sub_id).
 * chatsignup.sub_id is NULL → no credits are used (the wallet pays).
 */
async function latestCreditsRow(conn, userId, subId, lock) {
  if (subId == null) return null;
  const [rows] = await conn.query(
    `SELECT \`${T.creditsOrder}\` AS row_id, \`${T.creditsCol}\` AS credits FROM \`${T.credits}\`
      WHERE \`${T.creditsUser}\` = ? AND \`${T.creditsSub}\` = ?
      ORDER BY \`${T.creditsOrder}\` DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`,
    [userId, subId],
  );
  return rows.length ? rows[0] : null;
}

async function walletRow(conn, userId, lock) {
  const [rows] = await conn.query(
    `SELECT \`${T.walletCol}\` AS amount FROM \`${T.wallet}\` WHERE \`${T.walletUser}\` = ? LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`,
    [userId],
  );
  return rows.length ? rows[0] : null;
}

/* ------------------------------------------------------------- the money */

/** Current balance for the page header: { credits, wallet } */
async function getBalance(userId) {
  return tx(async (conn) => {
    const subId = await subIdOf(conn, userId);
    const c = await latestCreditsRow(conn, userId, subId, false);
    const w = await walletRow(conn, userId, false);
    return {
      credits: c ? Math.max(0, round2(c.credits)) : 0,
      wallet: w ? Math.max(0, round2(w.amount)) : 0,
    };
  });
}

/**
 * Take payment for one Kanoon call. Returns what was taken so it can be refunded.
 * @returns {{ from: 'credits'|'wallet', amount: number, rowId?: any, userId: string }}
 */
async function charge(userId, endpoint) {
  const price = round2(priceOf(endpoint));   // ₹ — and credits, since 1 credit = ₹1
  return tx(async (conn) => {
    const subId = await subIdOf(conn, userId);
    const c = await latestCreditsRow(conn, userId, subId, true);
    if (c && round2(c.credits) >= price) {
      await conn.query(
        `UPDATE \`${T.credits}\` SET \`${T.creditsCol}\` = \`${T.creditsCol}\` - ? WHERE \`${T.creditsOrder}\` = ?`,
        [price, c.row_id],
      );
      return { from: 'credits', amount: price, rowId: c.row_id, userId };
    }
    const w = await walletRow(conn, userId, true);
    if (w && round2(w.amount) >= price) {
      await conn.query(
        `UPDATE \`${T.wallet}\` SET \`${T.walletCol}\` = \`${T.walletCol}\` - ? WHERE \`${T.walletUser}\` = ?`,
        [price, userId],
      );
      return { from: 'wallet', amount: price, userId };
    }
    throw new CiteError(402, 'INSUFFICIENT_BALANCE',
      'Your credits and wallet balance are used up. Please recharge to continue. Saved judgments still open for free.');
  });
}

/** Give back a charge when the Kanoon call failed. Never throws. */
async function refund(ch) {
  if (!ch) return;
  try {
    if (ch.from === 'credits') {
      await q(`UPDATE \`${T.credits}\` SET \`${T.creditsCol}\` = \`${T.creditsCol}\` + ? WHERE \`${T.creditsOrder}\` = ?`, [ch.amount, ch.rowId]);
    } else {
      await q(`UPDATE \`${T.wallet}\` SET \`${T.walletCol}\` = \`${T.walletCol}\` + ? WHERE \`${T.walletUser}\` = ?`, [ch.amount, ch.userId]);
    }
  } catch (e) {
    console.error('[citations] refund failed', ch, e.message);
  }
}

module.exports = { getBalance, charge, refund, priceOf };