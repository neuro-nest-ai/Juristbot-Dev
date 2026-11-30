const express = require('express');
const router = express.Router();
const ec = require('../controllers/ecourtcontroller');

const hits = new Map();
function burstLimit(req, res, next) {
  const u = req.user || {};
  const key = String(u.id || u.userId || u._id || (req.query && req.query.user_id) || (req.body && req.body.user_id) || req.ip);
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (recent.length >= Number(process.env.ECOURT_BURST_PER_MIN || 60)) {
    res.set('Retry-After', '30');
    return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many eCourts requests. Please wait a minute.' } });
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 20000) hits.clear();
  return next();
}

/* ---------- Account (free, not counted) ---------- */
router.get('/usage', ec.getUsage);
router.get('/charges', ec.listCharges);

router.use(burstLimit);

/* ---------- Reference (free) ---------- */
router.get('/search/capabilities', ec.getSearchCapabilities);
router.get('/enums', ec.getEnums);

/* ---------- Cases & orders ---------- */
router.get('/search', ec.searchCases);
router.post('/cases/bulk-refresh', ec.bulkRefresh);
router.post('/cases/bulk-refresh-status', ec.bulkRefreshStatus);
router.get('/cases/:cnr', ec.getCaseDetail);
router.post('/cases/:cnr/refresh', ec.refreshCase);
router.get('/cases/:cnr/provisions', ec.getProvisions);
router.get('/cases/:cnr/orders/:file/ai', ec.getOrderAi);
router.get('/cases/:cnr/orders/:file/markdown', ec.getOrderMarkdown);
router.get('/cases/:cnr/orders/:file/pdf', ec.downloadOrderPdf);

/* ---------- Cause list ---------- */
router.get('/causelist/court-structure/states', ec.getStates);
router.get('/causelist/court-structure/states/:state/districts', ec.getDistricts);
router.get('/causelist/court-structure/states/:state/districts/:district/complexes', ec.getComplexes);
router.get('/causelist/court-structure/states/:state/districts/:district/complexes/:complex/courts', ec.getCourts);
router.get('/causelist/available-dates', ec.getAvailableDates);
router.get('/causelist/search', ec.searchCauseList);
router.post('/causelist/cnr-batch', ec.checkCnrBatch);

/* ---------- Electoral (identity check, DPDP consent required) ---------- */
router.get('/electoral/capabilities', ec.getElectoralCapabilities);
router.post('/electoral/epic/verify', ec.verifyEpic);
router.post('/electoral/search', ec.searchElectoral);

/* ---------- LegalCheck ---------- */
router.get('/legal-check/models', ec.getLegalCheckModels);
router.get('/legal-check', ec.listLegalChecks);
router.post('/legal-check', ec.submitLegalCheck);
router.get('/legal-check/:code', ec.getLegalCheckStatus);
router.get('/legal-check/:code/report', ec.getLegalCheckReport);
router.get('/legal-check/:code/log', ec.getLegalCheckLog);

/* ---------- Acts & Sections ---------- */
router.get('/acts/status', ec.getCorpusStatus);
router.get('/acts/section', ec.getActSection);
router.get('/acts/equivalents', ec.getSectionEquivalents);
router.get('/acts/resolve', ec.resolveAct);
router.get('/acts/search', ec.searchSections);
router.post('/acts/sections/batch', ec.getSectionsBatch);

/* ---------- My Cases ---------- */
router.get('/my-cases', ec.listMyCases);
router.post('/my-cases', ec.addMyCase);
router.get('/my-cases/updates', ec.listMyCaseUpdates);
router.post('/my-cases/seen', ec.markMyCasesSeen);
router.post('/my-cases/sync', ec.syncMyCases);
router.get('/my-cases/check/:cnr', ec.checkMyCase);
router.patch('/my-cases/:id', ec.updateMyCase);
router.delete('/my-cases/:id', ec.removeMyCase);

module.exports = router;