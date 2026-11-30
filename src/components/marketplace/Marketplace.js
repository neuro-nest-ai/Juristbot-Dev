import React, { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf';
import { useNavigate, useLocation } from 'react-router-dom';
import '../ecourt/ecourt.css';
import marketplaceRobot from '../../Landingpage/assetes/botlogo.svg';
import './marketplace.css';
import MarketplaceDraftInReview from './MarketplaceDraftInReview';
import MarketplaceFinalDraft from './MarketplaceFinalDraft';
import {
  Marketplace_EmitToast,
  Marketplace_IsDraftAccepted,
  Marketplace_ReadLocalDrafts,
  Marketplace_RevisionData,
} from './MarketplaceDraftShared';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import PaymentSuccess from '../subscribtion/success';
import {
  Marketplace_MergeDrafts,
} from '../../utils/marketplaceDraftFiles';
import MarketplaceTrackOrder from './MarketplaceTrackOrder';
import MarketplaceMyPosts from './MarketplaceMyPosts';
import MarketplaceWallet from './MarketplaceWallet';
import MarketplacePostDetails from './MarketplacePostDetails';
import MarketplaceConfirmPay from './MarketplaceConfirmPay';
import { MarketplaceAdvocateQuotes } from './MarketplaceAdvocateQuotes';
import { MarketplaceAdvocateWorkspace } from './MarketplaceAdvocateWorkspace';
import { MarketplaceOptionTabs, MarketplaceToast, MarketplaceSearchIcon, MarketplaceBellIcon, MarketplaceFilePlusIcon, MarketplaceEyeIcon, MarketplaceVerifiedIcon, MarketplaceSecureIcon, MarketplaceTrackingIcon } from './MarketplaceSharedUi';
import { Marketplace_ReadLocalNotifications, Marketplace_ReadSessionJson, Marketplace_SaveLocalNotification, Marketplace_CurrentUserId } from './MarketplaceShared';
import MarketplaceNotifications from './MarketplaceNotifications';
import MarketplacePostRequirement from './MarketplacePostRequirement';
import MarketplaceAdminSettlementDashboard from './MarketplaceAdminSettlementDashboard';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.js`;

export const Marketplace_MaxUploadBytes = 50 * 1024 * 1024;
export const Marketplace_MaxDescriptionLength = 6000;
export const Marketplace_MinDescriptionLength = 20;
export const Marketplace_MaxTitleLength = 255;

const Marketplace_DemoPosts = [
  { id: 'demo-post-1', title: 'Commercial Lease Agreement', description: 'Prepare a comprehensive commercial lease agreement covering rent, security deposit and termination.', status: 'completed', created_at: '2026-10-24T10:42:00.000Z' },
  { id: 'demo-post-2', title: 'Legal Notice for Property Dispute', description: 'Draft a legal notice to the opposing party regarding a property dispute.', status: 'revision_requested', created_at: '2026-10-24T09:15:00.000Z' },
  { id: 'demo-post-3', title: 'Employment Agreement Review', description: 'Review an existing employment agreement and flag important changes.', payment_completed: true, work_started: true, created_at: '2026-10-24T08:30:00.000Z' },
  { id: 'demo-post-4', title: 'Consumer Complaint Petition', description: 'Prepare a consumer complaint petition before the District Commission.', status: 'completed', created_at: '2026-10-24T08:02:00.000Z' },
  { id: 'demo-post-5', title: 'Commercial Lease Agreement', description: 'Prepare a comprehensive commercial lease agreement tailored to your requirements.', payment_completed: true, work_started: true, created_at: '2026-10-24T07:48:00.000Z' },
];

/**
 * Marketplace page. Mounted in App.js:
 *   <Route path="/marketplace" element={<PrivateRoute><Marketplace /></PrivateRoute>} />
 * Sidebar: Navbar.js → MARKETPLACE_LINKS (/marketplace?view=home | requirement | posts).
 */
export default function Marketplace() {
  const navigate = useNavigate();
  const location = useLocation();
  const [marketplaceToast, setMarketplaceToast] = useState(null);
   const marketplacePath = window.location.pathname.toLowerCase();
    const marketplacePathQuoteId = marketplacePath.match(/\/quotes\/(\d+)/)?.[1] || null;
    const marketplacePathPostId = marketplacePath.match(/\/posts\/(\d+)/)?.[1] || null;
    const marketplacePathDraftReviewId = marketplacePath.match(/\/uploaddraft\/submission\/(\d+)\/review/)?.[1] || null;
    const marketplacePathFinalDraftId = marketplacePath.match(/\/uploaddraft\/submission\/(\d+)\/final/)?.[1] || null;
    const marketplacePathOrderId = marketplacePath.match(/\/orders\/(\d+)/)?.[1] || null;
    const marketplaceInitialView = new URLSearchParams(window.location.search).get('view');
    const marketplaceInitialWorkspace = marketplacePath.includes('/uploaddraft') || marketplacePath.includes('/draftrequest') || marketplacePath.includes('/biddings');
    const marketplacePathView = marketplacePath.includes('/notifications') ? 'notifications' : marketplacePath.includes('/wallet') ? 'wallet' : marketplacePath.includes('/requirement/review') ? 'review' : marketplacePath.includes('/requirement') ? 'requirement' : marketplacePathDraftReviewId ? 'draft-review' : marketplacePathFinalDraftId ? 'final-draft' : marketplacePath.includes('/posts/') && marketplacePath.includes('/final') ? 'final-draft' : marketplacePath.includes('/posts/') && marketplacePath.includes('/review') ? 'draft-review' : marketplacePath.includes('/posts/') ? 'post-details' : marketplacePath.includes('/posts') ? 'posts' : marketplacePath.includes('/orders/') && marketplacePath.includes('/track') ? 'track-order' : marketplacePath.includes('/payment/failure') ? 'payment-failure' : marketplacePath.includes('/quotes/') ? 'quotes' : marketplaceInitialView === 'posts' ? 'posts' : marketplaceInitialView === 'workspace' || marketplaceInitialWorkspace ? 'workspace' : marketplaceInitialView === 'requirement' ? 'requirement' : marketplaceInitialView === 'quotes' ? 'quotes' : 'marketplace';
    const [marketplaceView, setMarketplaceView] = useState(marketplacePathView);
   const [marketplaceSelectedPost, setMarketplaceSelectedPost] = useState(() => marketplacePathPostId || marketplacePathDraftReviewId || marketplacePathFinalDraftId || marketplacePathOrderId ? { id: Number(marketplacePathPostId || marketplacePathDraftReviewId || marketplacePathFinalDraftId || marketplacePathOrderId) } : null);
   useEffect(() => {
     if (!marketplaceSelectedPost?.id || marketplaceSelectedPost.title) return undefined;
     Marketplace_Api(`/marketplace/requirements/${marketplaceSelectedPost.id}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` } })
       .then(Marketplace_ReadResponse)
       .then((result) => {
         const requirement = result?.value || result?.data || result;
          if (requirement?.id) {
            setMarketplaceSelectedPost((current) => ({ ...current, ...requirement }));
            setMarketplaceRemainingRevisions(Math.max(0, Number(requirement.revision_attempts || 2) - Number(requirement.revision_count || 0)));
          }
       })
       .catch(() => {});
     return undefined;
   }, [marketplaceSelectedPost?.id, marketplaceSelectedPost?.title]);
  const [marketplacePostedTitle, setMarketplacePostedTitle] = useState(() => sessionStorage.getItem('marketplacePostedTitle') || '');
  const [marketplacePostedRequirementId, setMarketplacePostedRequirementId] = useState(() => sessionStorage.getItem('marketplacePostedRequirementId') || null);
      const [marketplaceSelectedWorkspaceRequest, setMarketplaceSelectedWorkspaceRequest] = useState(() => marketplacePathQuoteId ? { id: Number(marketplacePathQuoteId) } : null);
    const [marketplaceHasBids, setMarketplaceHasBids] = useState(true);
     const [marketplaceWorkspaceTab, setMarketplaceWorkspaceTab] = useState(marketplacePath.includes('/biddings') ? 'bids' : marketplacePath.includes('/draftrequest') ? 'request' : 'upload');
     useEffect(() => {
      if (marketplaceWorkspaceTab === 'bids' || marketplacePath.includes('/biddings')) sessionStorage.removeItem('marketplaceBiddingSession');
      if (marketplaceView === 'workspace' && !marketplaceSelectedWorkspaceRequest) {
        sessionStorage.removeItem('marketplaceBiddingSession');
      }
    }, [marketplaceView, marketplaceWorkspaceTab, marketplaceSelectedWorkspaceRequest, marketplacePath]);
   const [marketplaceRemainingRevisions, setMarketplaceRemainingRevisions] = useState(2);
    const [marketplacePaymentQuote, setMarketplacePaymentQuote] = useState(() => new URLSearchParams(window.location.search).get('paymentRetry') === '1' ? Marketplace_ReadSessionJson('marketplacePendingPaymentQuote') : null);
    const [marketplacePaymentFailure, setMarketplacePaymentFailure] = useState(null);
    const [marketplaceCompleteDraftConfirmationOpen, setMarketplaceCompleteDraftConfirmationOpen] = useState(false);
     const [marketplaceRevisionConfirmationOpen, setMarketplaceRevisionConfirmationOpen] = useState(false);
   const [marketplaceRevisionReason, setMarketplaceRevisionReason] = useState('');
  const [marketplaceSearchOpen, setMarketplaceSearchOpen] = useState(false);
  const [marketplaceSearchQuery, setMarketplaceSearchQuery] = useState('');
  const [marketplaceHasUnreadNotifications, setMarketplaceHasUnreadNotifications] = useState(false);
   useEffect(() => {
     const handleToast = (event) => {
      const detail = event.detail || {};
      if (!detail.message) return;
      setMarketplaceToast({ type: detail.type || 'info', message: detail.message });
      if (detail.type !== 'loading') window.setTimeout(() => setMarketplaceToast(null), 4500);
    };
    window.addEventListener('marketplace-toast', handleToast);
     return () => window.removeEventListener('marketplace-toast', handleToast);
   }, []);
   // Sidebar links (/marketplace?view=...) — page already open-aa irundhaalum view-a maathum
   useEffect(() => {
     const params = new URLSearchParams(location.search);
     const sidebarView = params.get('view');
     if (!sidebarView) return;
     setMarketplacePaymentFailure(null);
     // Payment retry redirect (?paymentRetry=1) pending quote-a vechukkanum
     if (params.get('paymentRetry') !== '1') setMarketplacePaymentQuote(null);
     setMarketplaceCompleteDraftConfirmationOpen(false);
     setMarketplaceRevisionConfirmationOpen(false);
     setMarketplaceSearchOpen(false);
     if (sidebarView === 'requirement') {
       setMarketplaceView('requirement');
     } else if (sidebarView === 'posts') {
       setMarketplaceSelectedPost(null);
       setMarketplaceView('posts');
     } else if (sidebarView === 'workspace') {
       setMarketplaceSelectedWorkspaceRequest(null);
       setMarketplaceWorkspaceTab('upload');
       setMarketplaceView('workspace');
     } else if (sidebarView === 'quotes') {
       setMarketplaceView('quotes');
     } else {
       setMarketplaceSelectedWorkspaceRequest(null);
       setMarketplaceView('marketplace');
     }
   }, [location.search, location.key]);
   useEffect(() => {
     const openLegalDraftRequirement = () => {
       setMarketplaceSelectedWorkspaceRequest(null);
       setMarketplaceWorkspaceTab('upload');
       setMarketplaceView('marketplace');
     };
     window.addEventListener('marketplace-need-legal-draft', openLegalDraftRequirement);
     return () => window.removeEventListener('marketplace-need-legal-draft', openLegalDraftRequirement);
   }, []);
    useEffect(() => {
      sessionStorage.setItem('marketplaceView', marketplaceView);
      if (marketplacePostedTitle) sessionStorage.setItem('marketplacePostedTitle', marketplacePostedTitle);
      if (marketplacePostedRequirementId) sessionStorage.setItem('marketplacePostedRequirementId', marketplacePostedRequirementId);
       const selectedWorkspaceId = marketplaceSelectedWorkspaceRequest?.id || marketplaceSelectedWorkspaceRequest?.requirement_id;
       const selectedPostId = marketplaceSelectedPost?.id;
      const nextPath = marketplaceView === 'requirement' ? '/marketplace/requirement'
        : marketplaceView === 'review' ? '/marketplace/requirement/review'
        : marketplaceView === 'notifications' ? '/marketplace/notifications'
        : marketplaceView === 'wallet' ? '/marketplace/wallet'
        : marketplaceView === 'posts' ? '/marketplace/posts'
        : marketplaceView === 'post-details' ? `/marketplace/posts/${selectedPostId || ''}`.replace(/\/$/, '')
        : marketplaceView === 'draft-review' ? `/marketplace/uploaddraft/submission/${selectedPostId || ''}/review`.replace('/submission//', '/submission/')
        : marketplaceView === 'final-draft' ? `/marketplace/uploaddraft/submission/${selectedPostId || ''}/final`.replace('/submission//', '/submission/')
        : marketplaceView === 'track-order' ? `/marketplace/orders/${selectedPostId || ''}/track`.replace('/orders//', '/orders/')
        : marketplaceView === 'payment-failure' ? '/marketplace/payment/failure'
        : marketplaceView === 'quotes' ? selectedWorkspaceId ? `/marketplace/quotes/${selectedWorkspaceId}` : '/marketplace/quotes'
         : marketplaceView === 'workspace' ? marketplaceWorkspaceTab === 'bids' ? '/marketplace/biddings' : marketplaceWorkspaceTab === 'request' ? '/marketplace/draftrequest' : '/marketplace/uploaddraft'
        : '/marketplace';
      if (window.location.pathname !== nextPath) navigate(nextPath, { replace: true });
    }, [marketplaceView, marketplaceWorkspaceTab, marketplaceSelectedWorkspaceRequest, marketplaceSelectedPost, marketplacePostedTitle, marketplacePostedRequirementId, navigate]);
  useEffect(() => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);
      textNodes.forEach((node) => {
        if (node.nodeValue.includes('My Assignments')) node.nodeValue = node.nodeValue.replace('My Assignments', 'My Posts');
        if (node.nodeValue.includes('Back to Order Tracking')) node.nodeValue = node.nodeValue.replace('Back to Order Tracking', 'Back to Marketplace');
      });
  }, [marketplaceView, marketplaceWorkspaceTab]);
   useEffect(() => {
     const loadUnreadNotifications = () => {
       const localNotifications = Marketplace_ReadLocalNotifications();
       setMarketplaceHasUnreadNotifications(localNotifications.some((notification) => notification.is_read !== 1 && notification.is_read !== true && notification.read !== true));
       return Marketplace_Api(`/marketplace/notifications`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
       .then(Marketplace_ReadResponse)
       .then((result) => {
         const notifications = Array.isArray(result) ? result : result.value || result.data || [];
         setMarketplaceHasUnreadNotifications(localNotifications.some((notification) => notification.is_read !== 1 && notification.is_read !== true && notification.read !== true) || notifications.some((notification) => notification.is_read !== 1 && notification.is_read !== true && notification.read !== true));
       })
       .catch(() => {});
     };
     loadUnreadNotifications();
     const refreshTimer = window.setInterval(loadUnreadNotifications, 5000);
     window.addEventListener('focus', loadUnreadNotifications);
     return () => {
       window.clearInterval(refreshTimer);
       window.removeEventListener('focus', loadUnreadNotifications);
     };
   }, []);
  const marketplaceIsAdmin = (() => {
    try {
      const token = sessionStorage.getItem('authToken');
      return token ? JSON.parse(atob(token.split('.')[1])).role === 'admin' : false;
    } catch (error) {
      return false;
    }
  })();
  if (marketplaceIsAdmin) return <MarketplaceAdminSettlementDashboard />;
  const marketplaceIsRequirementForm = marketplaceView === 'requirement' || marketplaceView === 'review';
  const marketplacePublishRequirement = (values, requirementId) => {
    setMarketplacePostedTitle(values.title);
    setMarketplacePostedRequirementId(requirementId);
    Marketplace_SaveLocalNotification({
      id: `local-${requirementId || Date.now()}`,
      requirement_id: requirementId,
      type: 'requirement_posted',
      title: 'Draft Requirement Posted',
      message: `Your draft requirement, ${values.title}, has been posted.`,
      is_read: 0,
      created_at: new Date().toISOString(),
    });
    setMarketplaceHasBids(false);
    setMarketplaceWorkspaceTab('bids');
    setMarketplaceView('workspace');
  };
   const marketplaceOpenNotification = async (notification) => {
     const notificationRevisionData = Marketplace_RevisionData(notification);
    const isBiddingAccepted = notification.type === 'bidding_accepted';
    const isDraftCompleted = notification.type === 'draft_completed';
     const isRevisionRequested = notification.type === 'revision_requested';
     const isRevisionAccepted = notification.type === 'revision_accepted';
     const isRevisionRejected = notification.type === 'revision_rejected';
     const isRevisionExpired = notification.type === 'revision_expired';
    const isPaymentCompleted = notification.type === 'payment_completed';
    const isRequirementPosted = notification.type === 'requirement_posted';
    const isRefundNotification = ['refund_requested', 'refund_processed', 'refund_failed'].includes(notification.type);
    const isPaymentReleased = notification.type === 'payment_released';
    const isPaymentFailed = notification.type === 'payment_failed';
    const isBidNotAccepted = notification.type === 'bid_not_accepted';
    if (isPaymentReleased) {
      setMarketplaceView('wallet');
      return;
    }
    if (isRequirementPosted) {
      setMarketplaceView('posts');
      return;
    }
    if (isPaymentFailed) {
      setMarketplaceHasBids(true);
      setMarketplaceView('quotes');
      return;
    }
    if (isBidNotAccepted) {
      Marketplace_EmitToast('info', notification.message || 'Your bid was not accepted by the client.');
      setMarketplaceHasBids(true);
      setMarketplaceView('quotes');
      return;
    }
    let isAssignedAdvocate = false;
    try {
      const response = await Marketplace_Api(`/marketplace/requirements/${notification.requirement_id}`, {
        headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
      });
      const requirementResponse = await Marketplace_ReadResponse(response);
      const requirement = requirementResponse?.value || requirementResponse?.data || requirementResponse;
      if (!response.ok) throw new Error(requirement.message);
       isAssignedAdvocate = Number(requirement.assigned_advocate_user_id) === Marketplace_CurrentUserId();
      setMarketplacePostedTitle(requirement.title);
        setMarketplacePostedRequirementId(requirement.id);
       if (isRevisionAccepted || isRevisionRejected || isRevisionExpired) {
         const message = isRevisionAccepted
           ? `Revision accepted. You have until ${notificationRevisionData.deadline_at ? new Date(notificationRevisionData.deadline_at).toLocaleString() : 'the deadline'} to submit the updated draft.`
           : isRevisionRejected
             ? `Revision request rejected.${notificationRevisionData.decision_reason ? ` Reason: ${notificationRevisionData.decision_reason}` : ''} The client will receive a 90% refund, with 10% retained as the marketplace fee.`
             : 'The revision request expired after 24 hours. The client may cancel the order.';
         Marketplace_EmitToast(isRevisionRejected || isRevisionExpired ? 'info' : 'success', message);
         setMarketplaceSelectedWorkspaceRequest({ ...requirement, ...notificationRevisionData, status: isRevisionRejected ? 'revision_rejected' : isRevisionExpired ? 'revision_expired' : 'revision_requested' });
         setMarketplaceSelectedPost({ ...requirement, ...notificationRevisionData });
         setMarketplaceWorkspaceTab('upload');
         setMarketplaceView(isAssignedAdvocate ? 'workspace' : 'draft-review');
         return;
       }
       if (notification.type === 'bid_received') {
         setMarketplaceSelectedWorkspaceRequest(requirement);
         setMarketplaceHasBids(true);
         setMarketplaceView('quotes');
         return;
       }
       if (isPaymentCompleted) {
          if (isAssignedAdvocate) {
          setMarketplaceSelectedWorkspaceRequest(requirement);
          setMarketplaceWorkspaceTab('upload');
          setMarketplaceView('workspace');
        } else {
          setMarketplaceSelectedPost(requirement);
          setMarketplaceView('track-order');
        }
        return;
      }
      if (isDraftCompleted) {
        let drafts = [];
        try {
          const draftsResponse = await Marketplace_Api(`/marketplace/requirements/${requirement.id}/drafts`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } });
          const draftsResult = await Marketplace_ReadResponse(draftsResponse);
          drafts = Array.isArray(draftsResult) ? draftsResult : [];
        } catch (error) {
          drafts = [];
        }
        const mergedDrafts = Marketplace_MergeDrafts(drafts, Marketplace_ReadLocalDrafts(requirement.id));
        setMarketplaceSelectedPost({ ...requirement, drafts: mergedDrafts });
        setMarketplaceRemainingRevisions(Math.max(0, 2 - Number(requirement.revision_count || 0)));
        setMarketplaceView('draft-review');
        return;
      }
      if (isBiddingAccepted) {
        setMarketplaceSelectedWorkspaceRequest({ ...requirement, status: 'revision_requested' });
        setMarketplaceWorkspaceTab('upload');
        setMarketplaceView('workspace');
        return;
      }
        if (isRevisionRequested) {
         setMarketplaceSelectedWorkspaceRequest({ ...requirement, ...notificationRevisionData, status: 'revision_requested' });
        setMarketplaceWorkspaceTab('upload');
        setMarketplaceView('workspace');
         return;
       }
       if (isRefundNotification) {
         if (isAssignedAdvocate) {
           setMarketplaceSelectedWorkspaceRequest(requirement);
           setMarketplaceWorkspaceTab('upload');
           setMarketplaceView('workspace');
         } else {
           setMarketplaceSelectedPost(requirement);
           setMarketplaceView('post-details');
         }
         return;
       }
    } catch (error) {
      setMarketplacePostedTitle(notification.message.replace(/^Your draft requirement, |, has been posted\.$/g, '') || 'Draft Requirement');
      setMarketplacePostedRequirementId(notification.requirement_id);
      if (notification.type === 'bid_received') {
        setMarketplaceSelectedWorkspaceRequest(null);
        setMarketplaceHasBids(true);
        setMarketplaceView('quotes');
        return;
      }
      if (isBiddingAccepted) {
        setMarketplaceSelectedWorkspaceRequest({ id: notification.requirement_id, title: notification.message.replace(/^Your bid for | has been accepted\.$/g, '') || 'Accepted legal draft' });
        setMarketplaceWorkspaceTab('upload');
        setMarketplaceView('workspace');
        return;
      }
      if (isRevisionRequested) {
         setMarketplaceSelectedWorkspaceRequest({ id: notification.requirement_id, ...notificationRevisionData, status: 'revision_requested', revision_count: 1, title: notification.message.replace(/^The client requested revision \d+ for |\.$/g, '') || 'Revision requested' });
        setMarketplaceWorkspaceTab('upload');
        setMarketplaceView('workspace');
        return;
      }
      if (isDraftCompleted) {
        setMarketplaceSelectedPost({ id: notification.requirement_id, title: notification.message.replace(/^The draft for | has been submitted\.$/g, '') || 'Legal Draft', drafts: Marketplace_MergeDrafts(Marketplace_ReadLocalDrafts(notification.requirement_id)) });
        setMarketplaceRemainingRevisions(2);
        setMarketplaceView('draft-review');
        return;
      }
      if (isPaymentCompleted) {
          if (isAssignedAdvocate) {
          setMarketplaceSelectedWorkspaceRequest({ id: notification.requirement_id, title: 'Accepted legal draft' });
          setMarketplaceWorkspaceTab('upload');
          setMarketplaceView('workspace');
        } else {
          setMarketplaceSelectedPost({ id: notification.requirement_id, title: 'Legal Draft' });
          setMarketplaceView('track-order');
        }
         return;
       }
       if (isRefundNotification) {
         if (isAssignedAdvocate) {
           setMarketplaceSelectedWorkspaceRequest({ id: notification.requirement_id, title: 'Refund request' });
           setMarketplaceWorkspaceTab('upload');
           setMarketplaceView('workspace');
         } else {
           setMarketplaceSelectedPost({ id: notification.requirement_id, title: 'Refund request' });
           setMarketplaceView('post-details');
         }
         return;
       }
    }
    setMarketplaceHasBids(true);
    setMarketplaceView('quotes');
  };
  const marketplaceCompletePayment = async (quote) => {
    const requirementId = quote.requirement?.id || marketplacePostedRequirementId;
    const bidId = quote.bid?.id;
    if (!requirementId || !bidId) {
      Marketplace_EmitToast('error', 'This bid is missing its payment reference. Please refresh the bids and try again.');
      return;
    }
    sessionStorage.setItem('marketplacePendingPaymentQuote', JSON.stringify(quote));
    sessionStorage.setItem('marketplaceBiddingSession', JSON.stringify(quote.requirement || marketplaceSelectedWorkspaceRequest || null));
    try {
      const orderResponse = await Marketplace_Api(`/marketplace/requirements/${requirementId}/payment/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
        body: JSON.stringify({ bidId }),
      });
      const order = await Marketplace_ReadResponse(orderResponse);
      if (!orderResponse.ok) throw new Error(order.message || 'Unable to create the payment order.');
      if (order.order_id?.startsWith('DEV_ORDER_')) {
        const devPayment = { razorpay_order_id: order.order_id, razorpay_payment_id: `DEV_PAYMENT_${Date.now()}`, razorpay_signature: 'DEV_SIGNATURE' };
        const verificationResponse = await Marketplace_Api(`/marketplace/requirements/${requirementId}/payment/verify`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` }, body: JSON.stringify(devPayment) });
        const verification = await Marketplace_ReadResponse(verificationResponse);
             if (!verificationResponse.ok) throw new Error(verification.message || 'Payment verification failed.');
             setMarketplacePostedRequirementId(requirementId);
        setMarketplacePostedTitle(quote.requirement?.title || marketplacePostedTitle);
        setMarketplacePaymentQuote(null);
        navigate('/payment-success', { state: { marketplace: true, orderId: devPayment.razorpay_order_id, requestTitle: quote.requirement?.title || marketplacePostedTitle, advocate: quote.name, amount: Number(order.amount) / 100, paymentMethod: 'Demo payment', expectedDelivery: '3 Business Days' } });
        return;
      }
      if (!window.Razorpay) throw new Error('Razorpay Checkout is unavailable. Please refresh the page.');
      let paymentResolved = false;
      const showPaymentFailure = (reference, paymentMethod = 'Razorpay') => {
        if (paymentResolved) return;
        paymentResolved = true;
        const failedState = { marketplace: true, status: 'failed', orderId: order.order_id, requestTitle: quote.requirement?.title || marketplacePostedTitle, amount: Number(order.amount) / 100, paymentMethod, reference: reference || order.order_id, retryQuote: quote };
        setMarketplacePaymentFailure(failedState);
      };
      const razorpay = new window.Razorpay({
         key: process.env.REACT_APP_RAZORPAY_KEY_ID || order.key_id,
        amount: order.amount,
        currency: order.currency,
        name: 'JuristBot AI',
        description: `Legal draft: ${quote.requirement?.title || marketplacePostedTitle}`,
        order_id: order.order_id,
        theme: { color: '#f5b400' },
        handler: async (paymentResponse) => {
          try {
            const verificationResponse = await Marketplace_Api(`/marketplace/requirements/${requirementId}/payment/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
              body: JSON.stringify(paymentResponse),
            });
             const verification = await Marketplace_ReadResponse(verificationResponse);
             if (!verificationResponse.ok) throw new Error(verification.message || 'Payment verification failed.');
             paymentResolved = true;
             setMarketplacePostedRequirementId(requirementId);
            setMarketplacePostedTitle(quote.requirement?.title || marketplacePostedTitle);
            setMarketplacePaymentQuote(null);
            navigate('/payment-success', { state: { marketplace: true, orderId: paymentResponse.razorpay_order_id, requestTitle: quote.requirement?.title || marketplacePostedTitle, advocate: quote.name, amount: Number(order.amount) / 100, paymentMethod: 'Razorpay', expectedDelivery: '3 Business Days' } });
          } catch (error) {
            showPaymentFailure(error.message);
          }
        },
         modal: { ondismiss: () => showPaymentFailure('Payment cancelled') },
      });
       razorpay.on('payment.failed', (paymentError) => showPaymentFailure(paymentError.error?.metadata?.payment_id || paymentError.error?.code || order.order_id, 'UPI'));
      razorpay.open();
    } catch (error) {
      navigate('/payment-success?marketplace=1&status=failed', { state: { marketplace: true, status: 'failed', requestTitle: quote.requirement?.title || marketplacePostedTitle, amount: Number(quote.fee?.replace(/[^0-9.]/g, '') || 0), paymentMethod: 'Razorpay', reference: error.message } });
    }
  };
   const marketplaceRequestRevision = async () => {
    if (Marketplace_IsDraftAccepted(marketplaceSelectedPost?.status)) return;
    if (marketplaceRemainingRevisions <= 0) return;
      if (!marketplaceRevisionConfirmationOpen) {
       setMarketplaceRevisionConfirmationOpen(true);
       return;
      }
      if (!marketplaceRevisionReason.trim()) {
        Marketplace_EmitToast('error', 'Please provide a reason for requesting a revision.');
        return;
      }
      setMarketplaceRevisionConfirmationOpen(false);
    const requirementId = marketplaceSelectedPost?.id || marketplacePostedRequirementId;
    if (!requirementId) return Marketplace_EmitToast('error', 'The Marketplace requirement is not available.');
    try {
       const response = await Marketplace_Api(`/marketplace/requirements/${requirementId}/revisions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` }, body: JSON.stringify({ reason: marketplaceRevisionReason.trim() }) });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to request a revision.');
      setMarketplaceRemainingRevisions(Math.max(0, Number(result.remaining_revisions) || 0));
       const revisionRequest = result.request || result.revision_request || result;
       const revisionNumber = Number(result.revision_count ?? result.revision_number ?? revisionRequest.revision_number ?? 0);
         setMarketplaceSelectedPost((current) => ({ ...(current || {}), status: 'revision_requested', revision_count: revisionNumber, revision_requested_at: revisionRequest.requested_at || new Date().toISOString(), revision_reason: revisionRequest.reason || marketplaceRevisionReason.trim(), revision_deadline_at: revisionRequest.deadline_at || result.deadline_at, deadline_at: revisionRequest.deadline_at || result.deadline_at, revision_request_id: result.revision_request_id || revisionRequest.id }));
       setMarketplaceRevisionReason('');
       Marketplace_EmitToast('success', `Revision ${revisionNumber} requested. The advocate has been notified.`);
    } catch (error) { Marketplace_EmitToast('error', error.message); }
  };
  const marketplaceCancelOrder = async () => {
    const requirementId = marketplaceSelectedPost?.id || marketplacePostedRequirementId;
    if (!requirementId) return Marketplace_EmitToast('error', 'The Marketplace requirement is not available.');
    try {
      const response = await Marketplace_Api(`/marketplace/requirements/${requirementId}/cancel`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to cancel the order.');
      setMarketplaceSelectedPost((current) => ({ ...(current || {}), status: 'cancelled_refund_pending', refund_status: 'requested' }));
      Marketplace_EmitToast('success', 'Your order has been cancelled successfully. Your refund request has been forwarded to the admin for processing.');
    } catch (error) { Marketplace_EmitToast('error', error.message); }
  };
  const marketplaceAcceptDraft = async () => {
    if (Marketplace_IsDraftAccepted(marketplaceSelectedPost?.status)) {
      setMarketplaceView('final-draft');
      return;
    }
    setMarketplaceCompleteDraftConfirmationOpen(true);
  };
  const marketplaceConfirmCompleteDraft = async () => {
    setMarketplaceCompleteDraftConfirmationOpen(false);
    const requirementId = marketplaceSelectedPost?.id || marketplacePostedRequirementId;
    if (!Number.isInteger(Number(requirementId))) {
      setMarketplaceSelectedPost((current) => ({ ...(current || Marketplace_DemoPosts[0]), status: 'completed' }));
      setMarketplaceView('final-draft');
      return;
    }
    try {
      const response = await Marketplace_Api(`/marketplace/requirements/${requirementId}/payment/decision`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` }, body: JSON.stringify({ decision: 'approved' }) });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to accept the draft.');
       setMarketplaceSelectedPost((current) => ({ ...(current || {}), status: result.status || 'awaiting_admin_settlement' }));
      setMarketplaceView('final-draft');
    } catch (error) { Marketplace_EmitToast('error', error.message); }
  };
  if (marketplacePaymentFailure) {
    const retryQuote = marketplacePaymentFailure.retryQuote || Marketplace_ReadSessionJson('marketplacePendingPaymentQuote');
    return <PaymentSuccess
      paymentOverride={marketplacePaymentFailure}
      onTryAgain={() => { setMarketplacePaymentFailure(null); setMarketplacePaymentQuote(retryQuote); setMarketplaceView('quotes'); }}
      onChangePaymentMethod={() => { setMarketplacePaymentFailure(null); setMarketplaceView('quotes'); window.setTimeout(() => marketplaceCompletePayment(retryQuote), 0); }}
      onBackToQuotes={() => { setMarketplacePaymentFailure(null); setMarketplacePaymentQuote(null); setMarketplaceView('quotes'); }}
     />;
  }
   if (marketplaceCompleteDraftConfirmationOpen) return <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_complete_draft_confirmation" role="dialog" aria-modal="true" aria-labelledby="marketplace_complete_draft_confirmation_title"><h2 id="marketplace_complete_draft_confirmation_title">Complete Full Draft?</h2><p>Are you satisfied with this draft? Completing it will end the revision process and send the payment for admin settlement.</p><div><button type="button" onClick={() => setMarketplaceCompleteDraftConfirmationOpen(false)}>Cancel</button><button type="button" onClick={marketplaceConfirmCompleteDraft}>Confirm &amp; Complete</button></div></div></div>;
    if (marketplaceCompleteDraftConfirmationOpen) return <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_complete_draft_confirmation" role="dialog" aria-modal="true" aria-labelledby="marketplace_complete_draft_confirmation_title"><h2 id="marketplace_complete_draft_confirmation_title">Complete Full Draft?</h2><p>Are you satisfied with this draft? Completing it will end the revision process and send the payment for admin settlement.</p><div><button type="button" onClick={() => setMarketplaceCompleteDraftConfirmationOpen(false)}>Cancel</button><button type="button" onClick={marketplaceConfirmCompleteDraft}>Confirm &amp; Complete</button></div></div></div>;
  return (
    <>
        {marketplaceRevisionConfirmationOpen && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_revision_confirmation" role="dialog" aria-modal="true" aria-labelledby="marketplace_revision_confirmation_title"><button className="marketplace_preview_close" type="button" aria-label="Close confirmation" onClick={() => { setMarketplaceRevisionConfirmationOpen(false); setMarketplaceRevisionReason(''); }}>×</button><h2 id="marketplace_revision_confirmation_title">Request Revision?</h2><p>Tell the advocate what needs to be changed.</p><label className="marketplace_revision_reason_field"><span>Revision reason <b>*</b></span><textarea required autoFocus value={marketplaceRevisionReason} onChange={(event) => setMarketplaceRevisionReason(event.target.value)} placeholder="Describe the changes you need" /></label><div><button type="button" onClick={() => { setMarketplaceRevisionConfirmationOpen(false); setMarketplaceRevisionReason(''); }}>Cancel</button><button type="button" onClick={marketplaceRequestRevision}>Submit Revision Request</button></div></div></div>}
       <MarketplaceToast toast={marketplaceToast} onClose={() => setMarketplaceToast(null)} />
      <div className="ecourt-app marketplace_ecourt_app">
      <div className="ec-page marketplace_page_shell">
        <div className="marketplace_breadcrumb" aria-label="Breadcrumb">
            <div className="marketplace_breadcrumb_label">
              <span>Dashboard</span>
              <span className="marketplace_breadcrumb_separator">/</span>
              {marketplaceView !== 'marketplace' ? (
                <>
                  <span>Legal Marketplace</span>
                  <span className="marketplace_breadcrumb_separator">/</span>
                 <strong>{marketplaceView === 'review' ? 'Review Requirement' : marketplaceView === 'quotes' ? (marketplacePaymentQuote ? 'Confirm & Pay' : 'Advocate Quotes') : marketplaceView === 'posts' ? 'My Posts' : marketplaceView === 'wallet' ? 'Wallet' : marketplaceView === 'post-details' ? 'Post Details' : marketplaceView === 'draft-review' ? 'Draft In Review' : marketplaceView === 'final-draft' ? 'Final Draft' : marketplaceView === 'track-order' ? 'Track Order' : marketplaceView === 'notifications' ? 'Notifications' : marketplaceView === 'workspace' ? 'Advocate Workspace' : 'Post a Legal Draft'}</strong>
                </>
              ) : <strong>Legal Marketplace</strong>}
            </div>
          <div className="marketplace_breadcrumb_actions">
            {marketplaceSearchOpen && <form className="marketplace_top_search" onSubmit={(event) => { event.preventDefault(); setMarketplaceSearchOpen(false); setMarketplaceView('posts'); }}><input autoFocus value={marketplaceSearchQuery} onChange={(event) => setMarketplaceSearchQuery(event.target.value)} placeholder="Search Marketplace" aria-label="Search Marketplace" /></form>}
            <button className="marketplace_icon_button" type="button" aria-label="Search" onClick={() => setMarketplaceSearchOpen((open) => !open)}>
              <MarketplaceSearchIcon />
            </button>
            <button className={`marketplace_icon_button marketplace_notification_trigger${marketplaceHasUnreadNotifications ? ' marketplace_notification_trigger_unread' : ''}`} type="button" aria-label={marketplaceHasUnreadNotifications ? 'Notifications, unread items' : 'Notifications'} onClick={() => setMarketplaceView('notifications')}>
              <MarketplaceBellIcon />
              {marketplaceHasUnreadNotifications && <span className="marketplace_header_unread_badge" aria-label="Unread notifications" />}
            </button>
          </div>
        </div>
        {marketplaceIsRequirementForm ? (
          <MarketplacePostRequirement onBack={() => setMarketplaceView('marketplace')} onReview={() => setMarketplaceView('review')} onPublish={marketplacePublishRequirement} />
        ) : marketplaceView === 'notifications' ? (
          <MarketplaceNotifications onBack={() => setMarketplaceView('marketplace')} onOpen={marketplaceOpenNotification} onUnreadChange={setMarketplaceHasUnreadNotifications} />
        ) : marketplaceView === 'posts' || marketplaceView === 'post-details' ? (
              <><MarketplaceMyPosts initialSearch={marketplaceSearchQuery} onBack={() => setMarketplaceView('marketplace')} onWallet={() => setMarketplaceView('wallet')} onWorkspace={(post) => { if (post?.id) { setMarketplaceSelectedPost(post); setMarketplaceRemainingRevisions(Math.max(0, Number(post.revision_attempts || 2) - Number(post.revision_count || 0))); setMarketplaceView('post-details'); } else { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('upload'); setMarketplaceView('workspace'); } }} />{marketplaceView === 'post-details' && <div className="marketplace_post_details_overlay" role="presentation"><MarketplacePostDetails post={marketplaceSelectedPost || Marketplace_DemoPosts[0]} remainingRevisions={marketplaceRemainingRevisions} onBack={() => setMarketplaceView('posts')} onViewRevision={() => setMarketplaceView('draft-review')} onTrack={() => setMarketplaceView('track-order')} /></div>}</>
        ) : marketplaceView === 'wallet' ? (
          <MarketplaceWallet onBack={() => setMarketplaceView('posts')} />
        ) : marketplaceView === 'draft-review' ? (
                  <MarketplaceDraftInReview post={marketplaceSelectedPost || Marketplace_DemoPosts[0]} initialTab="preview" remainingRevisions={marketplaceRemainingRevisions} isAdvocate={Boolean(marketplaceSelectedPost && Number(marketplaceSelectedPost.assigned_advocate_user_id) === Marketplace_CurrentUserId() && Number(marketplaceSelectedPost.user_id) !== Marketplace_CurrentUserId())} onBack={() => setMarketplaceView('post-details')} onCompleteDraft={marketplaceAcceptDraft} onRequestRevision={marketplaceRequestRevision} onCancelOrder={marketplaceCancelOrder} />
        ) : marketplaceView === 'final-draft' ? (
            <MarketplaceFinalDraft post={marketplaceSelectedPost || Marketplace_DemoPosts[0]} onBack={() => setMarketplaceView('draft-review')} onAsk={() => navigate('/chat', { state: { newChat: true, dpdpPrompt: `Help me review my final draft: ${marketplaceSelectedPost?.title || Marketplace_DemoPosts[0].title}`, ts: Date.now() } })} />
        ) : marketplaceView === 'track-order' ? (
          <MarketplaceTrackOrder post={marketplaceSelectedPost || Marketplace_DemoPosts[0]} onBack={() => setMarketplaceView('post-details')} />
        ) : marketplaceView === 'quotes' ? (
               marketplacePaymentQuote ? <MarketplaceConfirmPay quote={marketplacePaymentQuote} requestTitle={marketplacePostedTitle} onPayment={() => marketplaceCompletePayment(marketplacePaymentQuote)} onBack={() => setMarketplacePaymentQuote(null)} /> : <MarketplaceAdvocateQuotes requestTitle={marketplacePostedTitle} initialRequirement={marketplaceSelectedWorkspaceRequest} hasBids={marketplaceHasBids} activeTopTab="workspace" onConfirmPay={(quote) => { sessionStorage.setItem('marketplacePendingPaymentQuote', JSON.stringify(quote)); sessionStorage.setItem('marketplaceBiddingSession', JSON.stringify(quote.requirement || marketplaceSelectedWorkspaceRequest || null)); setMarketplacePaymentQuote(quote); }} onWorkspace={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('upload'); setMarketplaceView('workspace'); }} onDraftRequest={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('request'); setMarketplaceView('workspace'); }} onNeedDraft={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceView('marketplace'); }} onAssignments={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceView('posts'); }} onBack={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceView('marketplace'); }} />
        ) : marketplaceView === 'workspace' ? (
                  <MarketplaceAdvocateWorkspace requestTitle={marketplacePostedTitle} requirementId={marketplacePostedRequirementId} initialRequest={marketplaceSelectedWorkspaceRequest} initialTab={marketplaceWorkspaceTab} hasBids={marketplaceHasBids} onConfirmPay={(quote) => { setMarketplacePaymentQuote(quote); setMarketplaceView('quotes'); }} onNeedDraft={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('request'); }} onAssignments={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceView('posts'); }} onReviewBids={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('bids'); }} onWorkspace={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('upload'); }} onWorkspaceTabChange={setMarketplaceWorkspaceTab} onSelectRequest={setMarketplaceSelectedWorkspaceRequest} onBack={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceView('marketplace'); }} />
        ) : <>
        <header className="marketplace_page_header">
          <div>
            <h1 className="marketplace_page_title">Legal Marketplace</h1>
            <p className="marketplace_page_subtitle">
              Connect with qualified advocates for legal drafting and professional legal services.
            </p>
          </div>
             <MarketplaceOptionTabs active={marketplaceView === 'posts' ? 'posts' : marketplaceView === 'workspace' ? 'workspace' : 'draft'} onNeedDraft={() => setMarketplaceView('requirement')} onMyPosts={() => setMarketplaceView('posts')} onWorkspace={() => { setMarketplaceSelectedWorkspaceRequest(null); setMarketplaceWorkspaceTab('upload'); setMarketplaceView('workspace'); }} />
        </header>
        <section className="marketplace_hero" aria-labelledby="marketplace_hero_title">
          <div className="marketplace_hero_content">
            <span className="marketplace_hero_badge">✦ VERIFIED ADVOCATE NETWORK</span>
            <h2 className="marketplace_hero_title" id="marketplace_hero_title">
              Get Your Legal Document Drafted
            </h2>
            <p className="marketplace_hero_description">
              Post your drafting requirement, review advocate quotes, and choose the offer that best suits your needs.
            </p>
          </div>
          <img className="marketplace_hero_robot" src={marketplaceRobot} alt="Jurist Bot assistant" />
        </section>
        <section className="marketplace_action_grid" aria-label="Marketplace actions">
          <article className="marketplace_action_card">
            <div className="marketplace_action_icon"><MarketplaceFilePlusIcon /></div>
            <h2 className="marketplace_action_title">Post Your Requirement</h2>
            <p className="marketplace_action_description">
              Tell us what you need drafted and receive quotes from advocates.
            </p>
            <button className="marketplace_action_button marketplace_action_button_primary" type="button" onClick={() => setMarketplaceView('requirement')}>
              Post Now
            </button>
          </article>
          <article className="marketplace_action_card">
            <div className="marketplace_action_icon"><MarketplaceEyeIcon /></div>
            <h2 className="marketplace_action_title">My Post</h2>
            <p className="marketplace_action_description">See the list of draft posted.</p>
             <button className="marketplace_action_button" type="button" onClick={() => setMarketplaceView('posts')}>
              View
            </button>
          </article>
        </section>

        <section className="marketplace_how_it_works" aria-labelledby="marketplace_how_title">
          <h2 className="marketplace_section_title" id="marketplace_how_title">How it works</h2>
          <div className="marketplace_steps_grid">
            <article className="marketplace_step_card">
              <span className="marketplace_step_number">1</span>
              <div><h3 className="marketplace_step_title">Post your requirement</h3><p className="marketplace_step_description">Describe the document, deadline and budget.</p></div>
            </article>
            <article className="marketplace_step_card">
              <span className="marketplace_step_number">2</span>
              <div><h3 className="marketplace_step_title">Compare quotes</h3><p className="marketplace_step_description">Verified advocates respond with scope, timeline and fee.</p></div>
            </article>
            <article className="marketplace_step_card">
              <span className="marketplace_step_number">3</span>
              <div><h3 className="marketplace_step_title">Accept &amp; pay</h3><p className="marketplace_step_description">Pay securely via UPI, card or net banking.</p></div>
            </article>
            <article className="marketplace_step_card">
              <span className="marketplace_step_number">4</span>
              <div><h3 className="marketplace_step_title">Track delivery</h3><p className="marketplace_step_description">Follow every milestone in your workspace.</p></div>
            </article>
          </div>
        </section>

        <footer className="marketplace_trust_row">
          <span><MarketplaceVerifiedIcon /> Bar Council-verified advocates</span>
          <span><MarketplaceSecureIcon /> Secure payments</span>
          <span><MarketplaceTrackingIcon /> Milestone tracking</span>
        </footer>
        </>}
      </div>
      </div>
    </>
  );
 }
