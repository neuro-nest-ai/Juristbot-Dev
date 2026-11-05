const express = require('express');
const marketplaceController = require('../controllers/marketplaceController');

const router = express.Router();

router.post('/', marketplaceController.handleMarketplaceWebhook);

module.exports = router;
