import React, { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';

export default function MarketplaceTrackOrder({ post, onBack }) {
  const [marketplaceTrackRequirement, setMarketplaceTrackRequirement] = useState(post);
  const [marketplaceTrackDrafts, setMarketplaceTrackDrafts] = useState([]);
  const [marketplaceLocalRefundRequested] = useState(() => localStorage.getItem(`marketplaceRefundRequested:${post.id || 'demo-final-draft'}`) === 'true');

  useEffect(() => {
    if (!Number.isInteger(Number(post.id))) return;
    const headers = { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` };
    Marketplace_Api(`/marketplace/requirements/${post.id}`, { headers }).then(Marketplace_ReadResponse).then((result) => setMarketplaceTrackRequirement(result?.value || result?.data || result)).catch(() => {});
    Marketplace_Api(`/marketplace/requirements/${post.id}/drafts`, { headers }).then(Marketplace_ReadResponse).then((result) => setMarketplaceTrackDrafts(Array.isArray(result) ? result : [])).catch(() => {});
  }, [post.id]);

  const requirement = marketplaceTrackRequirement || post;
  const paymentCompleted = Boolean(requirement.payment_completed);
  const draftUploaded = marketplaceTrackDrafts.length > 0 || ['draft_in_review', 'revision_requested', 'revision_submitted', 'completed'].includes(requirement.status);
  const refundRequested = requirement.status === 'refund_requested' || requirement.refund_status === 'requested' || marketplaceLocalRefundRequested;
  const finalDraftDelivered = requirement.status === 'completed' || refundRequested;
  const formatDate = (value) => value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Not available';
  const milestones = [
    ['Request Published', formatDate(requirement.created_at), 'done'],
    ['Quote Accepted', paymentCompleted ? 'Accepted' : 'Awaiting acceptance', paymentCompleted ? 'done' : 'current'],
    ['Payment Completed', paymentCompleted ? 'Payment held successfully' : 'Awaiting payment', paymentCompleted ? 'done' : ''],
    ['Draft Preparation', draftUploaded ? 'Draft uploaded' : `In progress · required by ${formatDate(requirement.required_by)}`, draftUploaded ? 'done' : paymentCompleted ? 'current' : ''],
    ['Draft Under Review', draftUploaded ? `${marketplaceTrackDrafts.length} revision${marketplaceTrackDrafts.length === 1 ? '' : 's'} submitted` : 'Awaiting first draft', draftUploaded && !finalDraftDelivered ? 'current' : finalDraftDelivered ? 'done' : ''],
    ['Final Draft Delivered', finalDraftDelivered ? 'Completed' : 'Awaiting approval', finalDraftDelivered ? 'done' : ''],
    ['Refund Requested', refundRequested ? 'Under review' : 'Not requested', refundRequested ? 'current' : ''],
  ];
  const completedMilestones = milestones.filter(([, , status]) => status === 'done').length;

  return <div className="marketplace_track_order_page"><button className="marketplace_payment_back" type="button" onClick={onBack}>← My Assignments</button><h1>Track Your Order</h1><p>Follow every milestone of your drafting request.</p><div className="marketplace_track_summary"><span><small>ORDER ID</small><b>{requirement.order_id || post.order_id || `Requirement ${requirement.id || 'Not available'}`}</b></span><span><small>REQUEST</small><b>{requirement.title || 'Legal Draft'}</b></span><span><small>ADVOCATE</small><b>{requirement.advocate_name || post.advocate_name || 'Assigned advocate'}</b></span><span><small>AMOUNT</small><b>{requirement.amount ? `₹${requirement.amount}` : 'Payment held'}</b></span></div><section className="marketplace_track_progress"><h2>Order Progress <small>{Math.round((completedMilestones / milestones.length) * 100)}% complete · {completedMilestones} of {milestones.length} milestones</small></h2><div className="marketplace_track_bar"><span style={{ width: `${(completedMilestones / milestones.length) * 100}%` }} /></div><ol>{milestones.map(([title, detail, status]) => <li className={status === 'current' ? 'current' : status ? 'done' : ''} key={title}><i>{status === 'done' ? '✓' : status === 'current' ? '◦' : ''}</i><div><b>{title}</b>{detail && <small>{detail}</small>}</div></li>)}</ol></section></div>;
}
