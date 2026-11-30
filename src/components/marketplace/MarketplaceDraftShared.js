import React, { useEffect, useState } from 'react';

export function Marketplace_EmitToast(type, message) {
  window.dispatchEvent(new CustomEvent('marketplace-toast', { detail: { type, message } }));
}

export function Marketplace_CurrentUserName() {
  try {
    const token = sessionStorage.getItem('authToken');
    return token ? JSON.parse(atob(token.split('.')[1])).username || 'Advocate' : 'Advocate';
  } catch (error) {
    return 'Advocate';
  }
}

export function Marketplace_IsDraftAccepted(status) {
  return ['awaiting_admin_settlement', 'completed'].includes(String(status || '').toLowerCase());
}

function Marketplace_NotificationMetadata(notification) {
  const metadata = notification?.metadata;
  if (!metadata) return {};
  if (typeof metadata === 'object') return metadata;
  try { return JSON.parse(metadata) || {}; } catch (error) { return {}; }
}

export function Marketplace_RevisionData(value) {
  const metadata = Marketplace_NotificationMetadata(value);
  return {
    ...metadata,
    revision_request_id: metadata.revision_request_id || value?.revision_request_id,
    reason: metadata.reason || value?.revision_reason || value?.reason || String(value?.message || '').match(/Reason:\s*(.*?)\.\s*Please decide by/i)?.[1]?.trim(),
    deadline_at: metadata.deadline_at || value?.deadline_at || value?.revision_deadline_at,
    decision_reason: metadata.decision_reason || value?.decision_reason,
    refund_amount: metadata.refund_amount ?? value?.refund_amount,
    marketplace_fee_amount: metadata.marketplace_fee_amount ?? value?.marketplace_fee_amount,
  };
}

export function MarketplaceRevisionCountdown({ deadlineAt }) {
  const [, setClock] = useState(Date.now());
  useEffect(() => {
    if (!deadlineAt) return undefined;
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [deadlineAt]);
  if (!deadlineAt) return null;
  const remaining = Math.max(0, new Date(deadlineAt).getTime() - Date.now());
  const hours = Math.floor(remaining / 3600000);
  const minutes = Math.floor((remaining % 3600000) / 60000);
  const seconds = Math.floor((remaining % 60000) / 1000);
  return <span className="marketplace_revision_timer" role="timer"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5v5l3 1.75" /></svg><span>{remaining ? `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')} remaining` : 'Deadline expired'}</span></span>;
}

export function Marketplace_ReadLocalDrafts(requirementId) {
  try {
    return JSON.parse(localStorage.getItem(`marketplaceDrafts:${requirementId}`) || '[]');
  } catch (error) {
    return [];
  }
}

export function MarketplaceTabs({ items, active, onChange, className = '' }) {
  return <div className={`marketplace_shared_tabs ${className}`.trim()} role="tablist">{items.map((item) => <button key={item.value} type="button" role="tab" aria-selected={active === item.value} className={active === item.value ? 'active' : ''} onClick={() => onChange(item.value)}>{item.label}</button>)}</div>;
}
