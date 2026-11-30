const express = require('express');
const planController = require('../controllers/planController');
const router = express.Router();

router.get('/subscription_plans', planController.SubscriptionPlan);
module.exports = router;
