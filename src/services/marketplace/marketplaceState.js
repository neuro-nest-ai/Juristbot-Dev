const marketplaceMemory = { nextRequirementId: 1, nextBidId: 1, nextPaymentId: 1, nextMessageId: 1, nextRefundId: 1, nextDraftId: 1, nextRevisionRequestId: 1, nextAdminActionId: 1, nextWithdrawalId: 1, requirements: [], notifications: [], bids: [], payments: [], messages: [], refunds: [], drafts: [], revisionRequests: [], adminActions: [], withdrawals: [], lawyerReviews: [] };

const marketplaceUsesMemory = () => process.env.NODE_ENV === 'Dev' && process.env.MARKETPLACE_MEMORY_MODE === 'true';
const marketplaceUsesTestPayment = () => (process.env.NODE_ENV === 'Dev' || process.env.MARKETPLACE_DB_ONLY === 'true') && process.env.RAZORPAY_LOCAL_TEST_BYPASS === 'true';

if (marketplaceUsesMemory()) {
  marketplaceMemory.requirements.push({ id: 1, user_id: 0, title: 'Commercial Lease Agreement', description: 'Prepare a comprehensive commercial lease agreement for review.', required_by: '2026-12-24', revision_attempts: 2, status: 'published', payment_completed: false, work_started: false, files: [], created_at: new Date().toISOString() });
  marketplaceMemory.nextRequirementId = 2;
  marketplaceMemory.bids.push({ id: 1, requirement_id: 1, advocate_user_id: -1, advocate_name: 'Demo Advocate', amount: 5000, created_at: new Date().toISOString() });
  marketplaceMemory.nextBidId = 2;
}

module.exports = { marketplaceMemory, marketplaceUsesMemory, marketplaceUsesTestPayment };
