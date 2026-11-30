const express = require('express');
const router = express.Router();
const citations = require('../controllers/citationscontroller');

const hits = new Map();
function burstLimit(req, res, next) {
  const u = req.user || {};
  const key = String(u.id || u.userId || u._id || (req.query && req.query.user_id) || (req.body && req.body.user_id) || req.ip);
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < 60000);
  if (recent.length >= Number(process.env.CITE_BURST_PER_MIN || 60)) {
    res.set('Retry-After', '30');
    return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a minute.' } });
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 20000) hits.clear();
  return next();
}

router.get('/usage', citations.getUsage);
router.get('/history', citations.getHistory);
router.get('/search', burstLimit, citations.search);
router.post('/verify', burstLimit, citations.verify);
router.get('/docs/:tid', burstLimit, citations.getDoc);
router.get('/docs/:tid/fragments', burstLimit, citations.getFragments);
router.get('/docs/:tid/meta', burstLimit, citations.getMeta);
router.get('/docs/:tid/court-copy', burstLimit, citations.getCourtCopy);
router.get('/docs/:tid/list', burstLimit, citations.getCiteList);

module.exports = router;