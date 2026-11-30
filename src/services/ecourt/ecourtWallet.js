const { q, tx } = require('./ecourtDb');
const { EcourtError } = require('./validate');

const T = {
  signup: 'chatsignup', signupUser: 'id', signupSub: 'sub_id',
  credits: 'Credits', creditsUser: 'user_id', creditsSub: 'sub_id', creditsCol: 'credits', creditsOrder: 'id',
  wallet: 'wallet', walletUser: 'user_id', walletCol: 'wallet_amount',
};

/**
 * key → [env name, default ₹, per item?]   Defaults = eCourtsIndia PAYG prices.
 * "per item" prices are multiplied by N (cases in a batch, sections returned).
 */
const PRICES = {
  search: ['ECOURT_PRICE_SEARCH', 0.60],
  case_detail: ['ECOURT_PRICE_CASE_DETAIL', 1.50],
  refresh: ['ECOURT_PRICE_REFRESH', 0.15, true],
  causelist_search: ['ECOURT_PRICE_CAUSELIST_SEARCH', 3.00],
  cnr_check: ['ECOURT_PRICE_CNR_CHECK', 0.30, true],
  order_pdf: ['ECOURT_PRICE_ORDER_PDF', 3.75],
  order_ai: ['ECOURT_PRICE_ORDER_AI', 7.50],
  order_md: ['ECOURT_PRICE_ORDER_MD', 5.25],
  legal_check: ['ECOURT_PRICE_LEGAL_CHECK', 99],
  provisions: ['ECOURT_PRICE_PROVISIONS', 0.15, true],
  act_section: ['ECOURT_PRICE_ACT_SECTION', 0.15, true],
  section_equivalents: ['ECOURT_PRICE_SECTION_EQUIVALENTS', 0.15],
  resolve_act: ['ECOURT_PRICE_RESOLVE_ACT', 0.15],
  search_sections: ['ECOURT_PRICE_SEARCH_SECTIONS', 0.15],
  electoral: ['ECOURT_PRICE_ELECTORAL', 1.00],
};

const round2 = (n) => Math.round(Number(n || 0) * 100) / 100;

function priceOf(key) {
  const p = PRICES[key];
  if (!p) return 0;
  const n = Number(process.env[p[0]]);
  return Number.isFinite(n) && n >= 0 ? n : p[1];
}

/** { search: 0.6, … , perItem: ['refresh', …] } — sent to the React app for price tags. */
function priceList() {
  const out = {};
  Object.keys(PRICES).forEach((k) => { out[k] = priceOf(k); });
  out.perItem = Object.keys(PRICES).filter((k) => PRICES[k][2]);
  return out;
}

/* ------------------------------------------------------------- lookups */

async function subIdOf(conn, userId) {
  const [rows] = await conn.query(`SELECT \`${T.signupSub}\` AS sub_id FROM \`${T.signup}\` WHERE \`${T.signupUser}\` = ? LIMIT 1`, [userId]);
  return rows.length ? rows[0].sub_id : null;
}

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

async function getBalance(userId) {
  return tx(async (conn) => {
    const subId = await subIdOf(conn, userId);
    const c = await latestCreditsRow(conn, userId, subId, false);
    const w = await walletRow(conn, userId, false);
    return { credits: c ? Math.max(0, round2(c.credits)) : 0, wallet: w ? Math.max(0, round2(w.amount)) : 0 };
  });
}


async function charge(userId, key, { qty = 1, ref = null } = {}) {
  const unit = priceOf(key);
  const amount = round2(unit * (PRICES[key] && PRICES[key][2] ? Math.max(1, qty) : 1));
  if (amount <= 0) return null;
  return tx(async (conn) => {
    const subId = await subIdOf(conn, userId);
    const c = await latestCreditsRow(conn, userId, subId, true);
    let from = null;
    let rowId = null;
    if (c && round2(c.credits) >= amount) {
      await conn.query(`UPDATE \`${T.credits}\` SET \`${T.creditsCol}\` = \`${T.creditsCol}\` - ? WHERE \`${T.creditsOrder}\` = ?`, [amount, c.row_id]);
      from = 'credits';
      rowId = c.row_id;
    } else {
      const w = await walletRow(conn, userId, true);
      if (w && round2(w.amount) >= amount) {
        await conn.query(`UPDATE \`${T.wallet}\` SET \`${T.walletCol}\` = \`${T.walletCol}\` - ? WHERE \`${T.walletUser}\` = ?`, [amount, userId]);
        from = 'wallet';
      }
    }
    if (!from) {
      throw new EcourtError(402, 'INSUFFICIENT_BALANCE',
        `This needs ₹${amount.toFixed(2)}. Your credits and wallet balance are not enough — please recharge. Saved cases still open for free.`);
    }
    const [ins] = await conn.query(
      'INSERT INTO ecourt_charges (user_id, action, ref, qty, amount, charged_from, credits_row_id) VALUES (?,?,?,?,?,?,?)',
      [String(userId), key, ref ? String(ref).slice(0, 255) : null, Math.max(1, qty), amount, from, rowId],
    );
    return { id: ins.insertId, from, amount, rowId, userId: String(userId) };
  });
}

/**
 * Give money back. `amount` (optional) refunds only part of the charge (e.g. sections not found).
 * Never throws — a failed refund is logged.
 */
async function refund(ch, reason = 'upstream_failed', amount = null) {
  if (!ch) return;
  const back = round2(amount == null ? ch.amount : Math.min(amount, ch.amount));
  if (back <= 0) return;
  try {
    await tx(async (conn) => {
      if (ch.from === 'credits') {
        await conn.query(`UPDATE \`${T.credits}\` SET \`${T.creditsCol}\` = \`${T.creditsCol}\` + ? WHERE \`${T.creditsOrder}\` = ?`, [back, ch.rowId]);
      } else {
        await conn.query(`UPDATE \`${T.wallet}\` SET \`${T.walletCol}\` = \`${T.walletCol}\` + ? WHERE \`${T.walletUser}\` = ?`, [back, ch.userId]);
      }
      if (back >= ch.amount) {
        await conn.query("UPDATE ecourt_charges SET status='refunded', refund_reason=?, refunded_at=NOW() WHERE id=?", [reason, ch.id]);
      } else {
        await conn.query('UPDATE ecourt_charges SET amount = amount - ?, refund_reason=? WHERE id=?', [back, reason, ch.id]);
      }
    });
    ch.amount = round2(ch.amount - back);
  } catch (e) {
    console.error('[ecourt] refund failed', ch, e.message);
  }
}

/** Refund a stored charge by its ecourt_charges id (used by refresh status / legal check failure). Once only. */
async function refundById(chargeId, reason) {
  const rows = await q("SELECT id, user_id, amount, charged_from, credits_row_id FROM ecourt_charges WHERE id=? AND status='charged'", [chargeId]);
  if (!rows[0]) return false;
  const r = rows[0];
  await refund({ id: r.id, from: r.charged_from, amount: Number(r.amount), rowId: r.credits_row_id, userId: r.user_id }, reason);
  return true;
}

/** Public shape of a charge for API responses. */
const chargeInfo = (ch) => (ch ? { from: ch.from, amount: ch.amount } : null);

module.exports = { priceOf, priceList, getBalance, charge, refund, refundById, chargeInfo, PRICES };