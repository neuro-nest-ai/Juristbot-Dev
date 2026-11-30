const { getPool } = require('../database/db');
const axios = require('axios');
const crypto = require('crypto');

const db = getPool();


const env = process.env;

function num(key, fallback) {
  const raw = env[key];
  if (raw === undefined || raw === '') {
    if (fallback !== undefined) return fallback;
    throw new Error(`[modelbilling] Missing env: ${key}`);
  }
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) throw new Error(`[modelbilling] Invalid number in env ${key}=${raw}`);
  return n;
}

const MARGIN = num('BILLING_MARGIN', 1);         

function loadModelRates() {
  const rates = {};
  for (let i = 1; env[`BILLING_MODEL_${i}_NAME`]; i++) {
    const p = `BILLING_MODEL_${i}_`;
    const rate = {
      input: num(p + 'INPUT_PAISA'),    // paisa per input token
      output: num(p + 'OUTPUT_PAISA'),  // paisa per output token
    };

    // Optional higher price when one request's prompt is over N tokens (Haiku 5.5: 100k)
    if (env[p + 'LONG_PROMPT_TOKENS']) {
      rate.longPrompt = {
        overTokens: num(p + 'LONG_PROMPT_TOKENS'),
        input: num(p + 'LONG_INPUT_PAISA'),
        output: num(p + 'LONG_OUTPUT_PAISA'),
      };
    }
    rates[env[p + 'NAME'].trim()] = rate;
  }

  if (!Object.keys(rates).length) throw new Error('[modelbilling] No BILLING_MODEL_1_NAME in env');
  return rates;
}

const MODEL_RATES = loadModelRates();

const DEFAULT_MODEL = env.BILLING_DEFAULT_MODEL;
const DEFAULT_RATE = MODEL_RATES[DEFAULT_MODEL];
if (!DEFAULT_RATE) {
  throw new Error(`[modelbilling] BILLING_DEFAULT_MODEL "${DEFAULT_MODEL}" is not one of the BILLING_MODEL_n_NAME values`);
}

console.log('💲 Billing rates loaded (paisa/token):', MODEL_RATES, '| margin ×' + MARGIN);

// Pick the rate for one API call (uses the long-prompt rate when the prompt is too big)
function rateFor(model, promptTokens) {
  const rate = MODEL_RATES[model] ?? DEFAULT_RATE;
  if (rate.longPrompt && promptTokens > rate.longPrompt.overTokens) return rate.longPrompt;
  return rate;
}

const SIGNATURE = env.JURISTBOT_SIGNATURE;      // shared HMAC secret (same key on Python side)

// Python backend base URL for the ack call (trailing slash removed)
const ACK_BASE_URL = (env.PYTHONBACKENDURL || '').replace(/\/+$/, '');
if (!ACK_BASE_URL) console.warn('⚠️ PYTHONBACKENDURL not set - usage acks will NOT be sent');

// Internal key the Python backend checks on the ack call (same value as Python's BILLING_INTERNAL_KEY)
const INTERNAL_KEY = (env.BILLING_INTERNAL_KEY || '').trim();
if (!INTERNAL_KEY) console.warn('⚠️ BILLING_INTERNAL_KEY not set - Python will reject acks (401)');


function getConnection() {
  return new Promise((resolve, reject) => {
    db.getConnection((err, conn) => (err ? reject(err) : resolve(conn)));
  });
}

// Run a query on a connection (or on the pool itself - same signature)
function query(conn, sql, params = []) {
  return new Promise((resolve, reject) => {
    conn.query(sql, params, (err, rows) => (err ? reject(err) : resolve(rows)));
  });
}

function begin(conn)    { return new Promise((ok, fail) => conn.beginTransaction((e) => (e ? fail(e) : ok()))); }
function commit(conn)   { return new Promise((ok, fail) => conn.commit((e) => (e ? fail(e) : ok()))); }
function rollback(conn) { return new Promise((ok) => conn.rollback(() => ok())); }

// ======================================================
// MONEY HELPERS  (work in whole paisa to avoid decimal bugs)
// ======================================================

const rupeesToPaisa = (rupees) => Math.round(Number(rupees || 0) * 100);
const paisaToRupees = (paisa) => (paisa / 100).toFixed(2);
const paisaToNumber = (paisa) => Number(paisaToRupees(paisa)); // 1547 -> 15.47

// ======================================================
// STEP 1: Check signature (HMAC-SHA256 of the raw body)
// ======================================================

function sign(bodyBuffer) {
  return 'sha256=' + crypto.createHmac('sha256', SIGNATURE.trim()).update(bodyBuffer).digest('hex');
}

function isValidSignature(req) {
  const received = (req.headers['x-juristbot-signature'] || '').trim();
  if (!received || !SIGNATURE || !req.rawBody) return false;

  const a = Buffer.from(received);
  const b = Buffer.from(sign(req.rawBody));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ======================================================
// STEP 2: Calculate cost model-wise
// ======================================================

function calculateCost(usage) {
  // Price each API call separately (the 100k prompt tier is per call),
  // then group the result by model. Falls back to usage.models if calls are missing.
  const calls = usage?.calls?.length ? usage.calls : usage?.models || [];
  const byModel = {};

  for (const c of calls) {
    const inputTokens = Number(c.input_tokens || 0);
    const outputTokens = Number(c.output_tokens || 0);
    const promptTokens =
      inputTokens + Number(c.cache_read_tokens || 0) + Number(c.cache_creation_tokens || 0);

    const rate = rateFor(c.model, promptTokens);
    const actualPaisa = inputTokens * rate.input + outputTokens * rate.output;

    const row = (byModel[c.model] ||= {
      model: c.model,
      provider: c.provider,
      input_tokens: 0,
      output_tokens: 0,
      actual_paisa: 0,
    });
    row.input_tokens += inputTokens;
    row.output_tokens += outputTokens;
    row.actual_paisa += actualPaisa;
  }

  const breakdown = Object.values(byModel).map((r) => ({
    ...r,
    actual_paisa: +r.actual_paisa.toFixed(4),
    charged_paisa: +(r.actual_paisa * MARGIN).toFixed(4),
  }));

  const totalTokens = breakdown.reduce((s, b) => s + b.input_tokens + b.output_tokens, 0);
  const actualPaisa = breakdown.reduce((s, b) => s + b.actual_paisa, 0);
  const totalPaisa = Math.ceil(actualPaisa * MARGIN); // what the user pays, rounded up

  return { breakdown, totalTokens, totalPaisa };
}

// ======================================================
// STEP 3: Deduct from Credits (latest row of the user)
// ======================================================

async function deductFromCredits(conn, userId, amountPaisa) {
  const rows = await query(
    conn,
    'SELECT id, credits FROM Credits WHERE user_id = ? ORDER BY id DESC LIMIT 1 FOR UPDATE',
    [userId]
  );
  if (!rows.length) return { deducted: 0, rowId: null };

  const row = rows[0];
  const balance = Math.max(0, rupeesToPaisa(row.credits));
  const deducted = Math.min(balance, amountPaisa);

  if (deducted > 0) {
    await query(conn, 'UPDATE Credits SET credits = credits - ? WHERE id = ?', [
      paisaToRupees(deducted),
      row.id,
    ]);
  }
  return { deducted, rowId: row.id };
}

// ======================================================
// STEP 4: Deduct remaining from wallet (latest row of the user)
// ======================================================

async function deductFromWallet(conn, userId, amountPaisa) {
  const rows = await query(
    conn,
    'SELECT id, wallet_amount FROM wallet WHERE user_id = ? ORDER BY id DESC LIMIT 1 FOR UPDATE',
    [userId]
  );
  if (!rows.length) return { deducted: 0, rowId: null };

  const row = rows[0];
  const balance = Math.max(0, rupeesToPaisa(row.wallet_amount));
  const deducted = Math.min(balance, amountPaisa);

  if (deducted > 0) {
    await query(conn, 'UPDATE wallet SET wallet_amount = wallet_amount - ? WHERE id = ?', [
      paisaToRupees(deducted),
      row.id,
    ]);
  }
  return { deducted, rowId: row.id };
}

// ======================================================
// STEP 5: Read balances (for balance_after in the ack)
// ======================================================

async function getBalances(conn, userId) {
  const [c] = await query(conn, 'SELECT credits FROM Credits WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]);
  const [w] = await query(conn, 'SELECT wallet_amount FROM wallet WHERE user_id = ? ORDER BY id DESC LIMIT 1', [userId]);
  return {
    credits: Number(c?.credits ?? 0),
    wallet: Number(w?.wallet_amount ?? 0),
  };
}


const ACK_MAX_TRIES = 3;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function sendAck(ackPath, body) {
  if (!ACK_BASE_URL || !ackPath) return;

  const url = ACK_BASE_URL + ackPath;
  const raw = JSON.stringify(body);
  const headers = {
    'Content-Type': 'application/json',
    'X-Internal-Key': INTERNAL_KEY,                   // Python checks this
    'x-juristbot-signature': sign(Buffer.from(raw)),  // Python can verify with the same key
    'ngrok-skip-browser-warning': 'true',             // needed while Python is behind ngrok
  };

  for (let attempt = 1; attempt <= ACK_MAX_TRIES; attempt++) {
    try {
      const resp = await axios.post(url, raw, { timeout: 10000, headers });
      console.log('✅ Ack sent:', resp.status, resp.data);
      return;
    } catch (e) {
      const code = e.response?.status;
      const data = e.response?.data;

      if (code === 409) {
        console.log('ℹ️ Ack 409 ALREADY_SETTLED (ignored):', ackPath);
        return;
      }
      if (code && code >= 400 && code < 500) {
        // 401 / 404 / 422 - retrying won't help
        console.error(`⚠️ Ack rejected ${code}:`, url, data);
        return;
      }

      // network error, timeout or 5xx -> retry
      console.error(`⚠️ Ack attempt ${attempt}/${ACK_MAX_TRIES} failed:`, code || e.message);
      if (attempt < ACK_MAX_TRIES) await sleep(attempt * 2000); // 2s, 4s
    }
  }
  console.error('❌ Ack gave up after retries:', url);
}


exports.modelbilling = async (req, res) => {
  const payload = req.body;
  console.log('📬 Webhook received:', payload?.event, payload?.turn_id);
  // console.log('📬 Webhook payload:', JSON.stringify(payload, null, 2));

  // --- Validate request ---
  if (!isValidSignature(req)) {
    return res.status(401).json({ ok: false, error: 'invalid_signature' });
  }
  if (payload.event !== 'turn.usage') {
    return res.status(200).json({ ok: true, ignored: true });
  }

  const userId = Number(payload.user_id);
  const turnId = payload.turn_id;
  const idemKey = payload.idempotency_key || `turn:${turnId}`;

  if (!userId || !turnId) {
    return res.status(400).json({ ok: false, error: 'user_id and turn_id required' });
  }

  // --- Calculate cost ---
  const { breakdown, totalTokens, totalPaisa } = calculateCost(payload.usage);

  let conn;
  try {
    conn = await getConnection();
    await begin(conn);

    // --- Stop double billing (same turn sent again) ---
    let billingRowId;
    try {
      const ins = await query(
        conn,
        `INSERT INTO model_usage_billing
          (idempotency_key, turn_id, user_id, session_id, message_id, source,
           billing_mode, total_tokens, cost_paisa, breakdown, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'processing')`,
        [idemKey, turnId, userId, payload.session_id, payload.message_id, payload.source,
         payload.billing_mode, totalTokens, totalPaisa, JSON.stringify(breakdown)]
      );
      billingRowId = ins.insertId;
    } catch (err) {
  if (err.code === 'ER_DUP_ENTRY') {
    await rollback(conn);

    // Munnadi bill pannadha DB la irundhu edu
    const [prev] = await query(
      db,
      `SELECT id, status, cost_paisa, from_credits, from_wallet, shortfall, created_at
         FROM model_usage_billing WHERE idempotency_key = ?`,
      [idemKey]
    );

    console.log('🔁 Already billed for this turn, skipping:', {
      user_id: userId,
      turn_id: turnId,
      billed_row: prev ? `txn_${prev.id}` : null,
      status: prev?.status,
      cost: prev ? paisaToRupees(prev.cost_paisa) : null,
      from_credits: prev?.from_credits,
      from_wallet: prev?.from_wallet,
      billed_at: prev?.created_at,
    });

    // Python retry pannaama irukka, pazhaya result vechu ack anuppu
    if (prev && prev.status !== 'processing') {
      const taken = rupeesToPaisa(prev.from_credits) + rupeesToPaisa(prev.from_wallet);
      const ack = {
        status: prev.status === 'insufficient' ? 'failed' : (taken === 0 ? 'waived' : 'deducted'),
        credits: paisaToNumber(taken),
        reference: `txn_${prev.id}`,
        balance_after: await getBalances(db, userId),
      };
      if (ack.status === 'failed') ack.reason = `insufficient_balance: short by ${prev.shortfall}`;

      res.status(200).json({ ok: true, duplicate: true, ...ack });
      sendAck(payload.ack_url, ack);
      return;
    }

    return res.status(200).json({ ok: true, duplicate: true });
  }
  throw err;
}

    // --- Deduct: Credits first, then wallet ---
    const credits = await deductFromCredits(conn, userId, totalPaisa);
    let remaining = totalPaisa - credits.deducted;

    let wallet = { deducted: 0, rowId: null };
    if (remaining > 0) {
      wallet = await deductFromWallet(conn, userId, remaining);
      remaining -= wallet.deducted;
    }

    const status = remaining > 0 ? 'insufficient' : 'charged';

    // --- Save result in log ---
    await query(
      conn,
      `UPDATE model_usage_billing
          SET from_credits = ?, from_wallet = ?, shortfall = ?,
              credits_row_id = ?, wallet_row_id = ?, status = ?
        WHERE idempotency_key = ?`,
      [paisaToRupees(credits.deducted), paisaToRupees(wallet.deducted), paisaToRupees(remaining),
       credits.rowId, wallet.rowId, status, idemKey]
    );

    const balanceAfter = await getBalances(conn, userId);

    await commit(conn);

    const deductedPaisa = credits.deducted + wallet.deducted;

    // --- Ack body for Python ---
    let ackStatus = 'deducted';
    if (totalPaisa === 0) ackStatus = 'waived';
    else if (status === 'insufficient') ackStatus = 'failed';

    const ack = {
      status: ackStatus,
      credits: paisaToNumber(deductedPaisa),        // amount actually taken (credits + wallet)
      reference: `txn_${billingRowId}`,
      balance_after: balanceAfter,
    };
    if (ackStatus === 'failed') {
      ack.reason = `insufficient_balance: short by ${paisaToRupees(remaining)}`;
    }

    console.log('💰 Billed:', {
      user_id: userId,
      turn_id: turnId,
      cost: paisaToRupees(totalPaisa),
      from_credits: paisaToRupees(credits.deducted),
      from_wallet: paisaToRupees(wallet.deducted),
      shortfall: paisaToRupees(remaining),
      status,
    });

    // Respond to the webhook first, then ack (billing is already saved)
    res.status(200).json({ ok: true, ...ack });
    sendAck(payload.ack_url, ack);
  } catch (err) {
    if (conn) await rollback(conn);
    console.error('❌ modelbilling error:', err);
    res.status(500).json({ ok: false, error: 'billing_failed' });

    // Tell Python the billing failed (nothing was deducted - transaction rolled back)
    let balanceAfter = null;
    try { balanceAfter = await getBalances(db, userId); } catch (_) {}
    sendAck(payload.ack_url, {
      status: 'failed',
      credits: 0,
      reference: null,
      reason: 'billing_failed',
      balance_after: balanceAfter,
    });
  } finally {
    if (conn) conn.release();
  }
};