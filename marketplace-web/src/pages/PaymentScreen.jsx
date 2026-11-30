import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { api, apiErrorMessage } from '../config/api';
import { formatDate, paiseToRupees } from '../utils/format';

function expectedDraftDate(deadline) {
  if (!deadline) return '—';
  const date = new Date(deadline);
  if (Number.isNaN(date.getTime())) return '—';
  date.setDate(date.getDate() - 2);
  return formatDate(date.toISOString().slice(0, 10));
}

export default function PaymentScreen() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await api.get(`/marketplace/orders/${id}`);
      setOrder(response.data.order);
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const pay = async () => {
    setPaying(true);
    await new Promise((resolve) => setTimeout(resolve, 500));
    toast.success('Payment successful. Order tracking is now active.');
    navigate(`/marketplace/orders/${id}/track`);
  };

  if (loading) return <div className="workspace-empty">Loading payment...</div>;
  if (!order) return <div className="workspace-empty">Order not found.</div>;

  return <div className="payment-page">
    <button className="back-link" onClick={() => navigate(`/marketplace/requests/${order.request_id}/quotes`, { state: { activeWorkflowTab: 'review-bids' } })}>&larr; Back to Quotes</button>
    <div className="post-head"><div><h1 className="marketplace-title">Confirm &amp; Pay</h1><p className="marketplace-subtitle">Review the accepted quote and complete payment to assign your request.</p></div></div>
    <div className="payment-detail-grid">
      <section className="payment-detail-card advocate-details-card"><small className="payment-section-label">ADVOCATE DETAILS</small><div className="payment-advocate"><div className="payment-avatar">{(order.advocate_name || 'AD').split(' ').map((word) => word[0]).join('').slice(0, 2)}</div><div><h2>{order.advocate_name || 'Assigned Advocate'}</h2><span className="verified-badge"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 1.5L10 3V6C10 8.5 8.25 10 6 10.5C3.75 10 2 8.5 2 6V3L6 1.5Z" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" stroke="#FFD34D"/><path d="M4.5 6L5.5 7L7.5 5" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" stroke="#FFD34D"/></svg>Verified Advocate</span></div></div><div className="payment-detail-row"><span>Practice</span><strong>Commercial &amp; Corporate Law</strong></div><div className="payment-detail-row"><span>Experience</span><strong>12 Years</strong></div><div className="payment-detail-row"><span>Rating</span><strong>4.9 ★</strong></div><div className="payment-detail-row"><span>Delivery</span><strong>3 Business Days</strong></div><div className="payment-detail-row"><span>Revisions</span><strong>2 Included</strong></div></section>
      <section className="payment-detail-card draft-details-card"><small className="payment-section-label">DRAFT DETAILS</small><div className="payment-detail-row"><span>Request</span><strong>{order.title}</strong></div><div className="payment-detail-row"><span>Deliverables</span><strong>DOC + PDF</strong></div><div className="payment-detail-row"><span>Required By</span><strong>{formatDate(order.deadline)}</strong></div><div className="payment-detail-row"><span>Expected first draft</span><strong>{expectedDraftDate(order.deadline)}</strong></div><div className="payment-quote-row"><span>Quote Amount</span><strong>{paiseToRupees(order.amount)}</strong></div></section>
    </div>
    <section className="payment-detail-card payment-order-summary"><small className="payment-section-label">ORDER SUMMARY</small><div className="payment-detail-row"><span>Advocate fee</span><strong>{paiseToRupees(order.amount)}</strong></div><div className="payment-detail-row"><span>Payment via</span><strong>UPI</strong></div><div className="payment-total-row"><span>Total payable</span><strong>{paiseToRupees(order.amount)}</strong></div><div className="payment-actions"><button className="outline-btn" onClick={() => navigate(`/marketplace/requests/${order.request_id}/quotes`, { state: { activeWorkflowTab: 'review-bids' } })}>Back</button><button className="review-btn" disabled={paying} onClick={pay}>{paying ? 'Processing...' : `Pay ${paiseToRupees(order.amount)}`}</button></div></section>
  </div>;
}
