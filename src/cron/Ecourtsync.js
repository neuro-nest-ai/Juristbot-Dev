const cron = require('node-cron');
const { q } = require('../services/ecourt/ecourtDb');
const { ecourts, PATHS } = require('../services/ecourt/ecourtsClient');
const { upsertCase, readSnapshot, writeSnapshot, snapshotOf } = require('../services/ecourt/caseStore');
const { diffSnapshots } = require('../services/ecourt/caseNormalize');
const wallet = require('../services/ecourt/ecourtWallet');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));
let running = false;

/** owners: Map cnr → [{ userId, refresh, detail }] after charging; owners who cannot pay are left out. */
async function chargeOwners(rows) {
  const owners = new Map();
  const broke = new Set();
  for (const r of rows) {
    if (broke.has(r.user_id)) continue;
    let refresh = null;
    try {
      refresh = await wallet.charge(r.user_id, 'refresh', { ref: r.cnr });
      const detail = await wallet.charge(r.user_id, 'case_detail', { ref: r.cnr });
      if (!owners.has(r.cnr)) owners.set(r.cnr, []);
      owners.get(r.cnr).push({ userId: r.user_id, refresh, detail });
    } catch (e) {
      if (refresh) await wallet.refund(refresh, 'sync_not_paid');
      if (e.code === 'INSUFFICIENT_BALANCE') broke.add(r.user_id);
      else throw e;
    }
  }
  return { owners, skippedUsers: [...broke] };
}

async function refundAll(list, which, reason) {
  for (const o of list || []) await wallet.refund(o[which], reason);
}

async function runEcourtSync({ userId = null, cnrs = null, manual = false, log = console.log } = {}) {
  if (running) return { skipped: true, reason: 'ALREADY_RUNNING' };
  running = true;
  const stats = { cnrs: 0, refreshed: 0, failed: 0, changed: 0, updates: 0, skippedUsers: 0 };
  const pollMs = Number(process.env.ECOURT_SYNC_POLL_MS || 10000);
  try {
    const where = ['active=1'];
    const args = [];
    if (!manual) where.push('auto_sync=1');
    if (userId) { where.push('user_id=?'); args.push(String(userId)); }
    if (cnrs && cnrs.length) { where.push('cnr IN (?)'); args.push(cnrs); }
    const rows = await q(`SELECT user_id, cnr FROM ecourt_my_cases WHERE ${where.join(' AND ')} ORDER BY user_id, id`, args);

    const { owners, skippedUsers } = await chargeOwners(rows);
    stats.skippedUsers = skippedUsers.length;
    const list = [...owners.keys()];
    stats.cnrs = list.length;

    for (const batch of chunk(list, 50)) {
      // 1. queue the refresh (one upstream call per CNR, whoever owns it)
      let ready = [];
      try {
        if (batch.length === 1) await ecourts('POST', PATHS.refresh(batch[0]));
        else ready = ((await ecourts('POST', PATHS.bulkRefresh, { data: { cnrs: batch } })).data || {}).refreshed || [];
      } catch (e) {
        log(`[ecourt-sync] refresh failed: ${e.code || ''} ${e.message}`);
        for (const c of batch) { await refundAll(owners.get(c), 'refresh', 'sync_refresh_failed'); await refundAll(owners.get(c), 'detail', 'sync_refresh_failed'); }
        stats.failed += batch.length;
        continue;
      }
      await q('INSERT INTO ecourt_refresh_requests (cnr, source, status) VALUES ?', [batch.map((c) => [c, 'nightly', ready.includes(c) ? 'COMPLETED' : 'PENDING'])]);

      // 2. poll status (free)
      const done = new Set(ready);
      const failed = new Set();
      let pending = batch.filter((c) => !done.has(c));
      for (let i = 0; i < 30 && pending.length; i++) {
        await sleep(pollMs);
        const s = await ecourts('POST', PATHS.bulkRefreshStatus, { data: { cnrs: pending } });
        const results = (s.data && s.data.results) || [];
        for (const it of results) {
          if (it.status === 'COMPLETED') done.add(it.cnr);
          if (it.status === 'FAILED' || it.status === 'TIMEOUT') failed.add(it.cnr);
          if (it.status !== 'PENDING') {
            await q(
              `UPDATE ecourt_refresh_requests SET status=?, credits=?, refunded=?, failure_reason=?, completed_at=NOW()
                WHERE cnr=? AND source='nightly' AND status='PENDING' ORDER BY id DESC LIMIT 1`,
              [it.status === 'TIMEOUT' ? 'FAILED' : it.status, it.creditsCharged != null ? it.creditsCharged : null, it.refunded ? 1 : 0, it.failureReason || null, it.cnr],
            );
          }
        }
        pending = results.filter((it) => it.status === 'PENDING').map((it) => it.cnr);
      }

      // 3. failed refreshes → refund the refresh, still read the last known data (the detail is paid)
      for (const c of failed) { stats.failed++; await refundAll(owners.get(c), 'refresh', 'sync_refresh_failed'); }

      // 4. fetch, diff, record updates
      for (const cnr of batch) {
        try {
          const r = await ecourts('GET', PATHS.caseDetail(cnr));
          const norm = await upsertCase(r.data);
          stats.refreshed++;
          const next = snapshotOf(norm);
          const prev = await readSnapshot(cnr);
          const events = diffSnapshots(prev, next);
          await writeSnapshot(next);
          await q('UPDATE ecourt_my_cases SET last_synced_at=NOW() WHERE cnr=? AND user_id IN (?)', [cnr, owners.get(cnr).map((o) => o.userId)]);
          if (!events.length) continue;
          stats.changed++;
          for (const ev of events) {
            const { type, ...details } = ev;
            await q('INSERT INTO ecourt_case_updates (cnr, event_type, details) VALUES (?,?,?)', [cnr, type, JSON.stringify(details)]);
            stats.updates++;
          }
        } catch (e) {
          stats.failed++;
          await refundAll(owners.get(cnr), 'detail', 'sync_fetch_failed');
          log(`[ecourt-sync] ${cnr}: ${e.code || ''} ${e.message}`);
        }
      }
    }
    return stats;
  } finally {
    running = false;
    log(`[ecourt-sync] done ${JSON.stringify(stats)}`);
  }
}

function startEcourtCron() {
  if (process.env.ECOURT_SYNC_ENABLED !== 'true') return null;
  const expr = process.env.ECOURT_SYNC_CRON || '0 2 * * *';
  return cron.schedule(expr, () => {
    runEcourtSync().catch((e) => console.error('[ecourt-sync]', e));
  }, { timezone: process.env.ECOURT_SYNC_TZ || 'Asia/Kolkata' });
}

module.exports = { runEcourtSync, startEcourtCron };