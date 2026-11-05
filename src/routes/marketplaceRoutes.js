const express = require('express');
const marketplaceController = require('../controllers/marketplaceController');

const router = express.Router();

router.post('/requirements', marketplaceController.publishRequirement);
router.post('/requirements/:id/payment/order', marketplaceController.createMarketplacePaymentOrder);
router.post('/requirements/:id/payment/verify', marketplaceController.verifyMarketplacePayment);
router.post('/requirements/:id/revisions', marketplaceController.requestMarketplaceRevision);
router.post('/requirements/:id/payment/settle', marketplaceController.settleMarketplacePayment);
router.get('/notifications', marketplaceController.getNotifications);
router.get('/requirements/mine', marketplaceController.getMyRequirements);
router.get('/requirements', marketplaceController.getPublishedRequirements);
router.get('/requirements/:id', marketplaceController.getRequirement);
router.get('/requirements/:id/messages', marketplaceController.getMarketplaceMessages);
router.post('/requirements/:id/messages', marketplaceController.sendMarketplaceMessage);
router.post('/requirements/:id/bids', marketplaceController.submitBid);
router.post('/requirements/:id/draft', marketplaceController.submitDraft);
router.post('/requirements/:id/events', marketplaceController.createWorkflowNotification);

module.exports = router;
