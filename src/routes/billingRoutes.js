const express = require('express');
const router = express.Router();
const billingRoutes = require('../controllers/webhookcontroler');

router.post('/juristbot-webhook', billingRoutes.modelbilling);


module.exports = router;