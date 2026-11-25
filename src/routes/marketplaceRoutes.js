const express = require('express');
const marketplaceController = require('../controllers/marketplaceController');

const router = express.Router();

router.post('/requirements', marketplaceController.publishRequirement);
router.post('/requirements/:id/payment/order', marketplaceController.createMarketplacePaymentOrder);
router.post('/requirements/:id/payment/verify', marketplaceController.verifyMarketplacePayment);
router.post('/requirements/:id/revisions', marketplaceController.requestMarketplaceRevision);
router.post('/requirements/:id/revisions/:requestId/decision', marketplaceController.decideMarketplaceRevision);
router.post('/requirements/:id/cancel', marketplaceController.cancelMarketplaceOrder);
router.post('/requirements/:id/payment/decision', marketplaceController.recordMarketplaceClientApproval);
router.post('/requirements/:id/payment/settle', marketplaceController.settleMarketplacePayment);
router.get('/notifications', marketplaceController.getNotifications);
router.patch('/notifications/:id/read', marketplaceController.markNotificationRead);
router.get('/notifications/:id/receipt', marketplaceController.downloadMarketplaceReceipt);
router.get('/wallet', marketplaceController.getAdvocateWallet);
router.post('/wallet/withdraw', marketplaceController.withdrawAdvocateWallet);
router.get('/requirements/mine', marketplaceController.getMyRequirements);
router.get('/requirements', marketplaceController.getPublishedRequirements);
router.get('/requirements/:id', marketplaceController.getRequirement);
router.get('/requirements/:id/messages', marketplaceController.getMarketplaceMessages);
router.post('/requirements/:id/messages', marketplaceController.sendMarketplaceMessage);
router.post('/requirements/:id/refund', marketplaceController.requestMarketplaceRefund);
router.post('/requirements/:id/bids', marketplaceController.submitBid);
router.post('/requirements/:id/draft', marketplaceController.submitDraft);
router.get('/requirements/:id/drafts', marketplaceController.getDraftSubmissions);
router.post('/requirements/:id/events', marketplaceController.createWorkflowNotification);
router.get('/admin/users', marketplaceController.getAdminMarketplaceUsers);
router.get('/admin/requirements', marketplaceController.getAdminMarketplaceRequirements);
router.get('/admin/workers', marketplaceController.getAdminMarketplaceWorkers);
router.get('/admin/transactions', marketplaceController.getAdminMarketplaceTransactions);
router.get('/admin/settlements', marketplaceController.getAdminMarketplaceSettlements);
router.get('/admin/advocates/:advocateId/drafts', marketplaceController.getAdminAdvocateDrafts);
router.post('/admin/settlements/:id/action', marketplaceController.adminSettleMarketplacePayment);

module.exports = router;
