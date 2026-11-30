import { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import { Marketplace_EmitToast, Marketplace_RevisionData, MarketplaceRevisionCountdown } from './MarketplaceDraftShared';
import { Marketplace_ReadHiddenNotificationIds, Marketplace_ReadLocalNotifications, Marketplace_HiddenNotificationStorageKey, Marketplace_NotificationStorageKey, Marketplace_RevisionReason } from './MarketplaceShared';
import { downloadMarketplaceReceipt } from '../../utils/marketplaceReceipt';

export function MarketplaceNotifications({ onBack, onOpen, onUnreadChange }) {
   const [marketplaceNotifications, setMarketplaceNotifications] = useState(() => Marketplace_ReadLocalNotifications().filter((notification) => !Marketplace_ReadHiddenNotificationIds().includes(String(notification.id))));
   const [marketplaceNotificationError, setMarketplaceNotificationError] = useState('');
   const [marketplaceNotificationSelectionMode, setMarketplaceNotificationSelectionMode] = useState(false);
   const [marketplaceSelectedNotificationIds, setMarketplaceSelectedNotificationIds] = useState([]);
   const [marketplaceDeleteConfirmation, setMarketplaceDeleteConfirmation] = useState(false);
    const [marketplaceNotificationPreview, setMarketplaceNotificationPreview] = useState(null);
     const [marketplaceRejectNotification, setMarketplaceRejectNotification] = useState(null);
     const [marketplaceRejectReason, setMarketplaceRejectReason] = useState('');
     const [marketplaceRejectReasonError, setMarketplaceRejectReasonError] = useState('');
     const [marketplaceNotificationActionBusy, setMarketplaceNotificationActionBusy] = useState(false);

   useEffect(() => {
     const loadNotifications = () => Marketplace_Api(`/marketplace/notifications`, {
       headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
     })
      .then(async (response) => {
        const result = await Marketplace_ReadResponse(response);
        if (!response.ok) throw new Error(result.message || 'Unable to load notifications.');
         const hiddenNotificationIds = new Set(Marketplace_ReadHiddenNotificationIds());
         const serverNotifications = (Array.isArray(result) ? result : result.value || result.data || []).filter((notification) => !hiddenNotificationIds.has(String(notification.id)) && notification.is_read !== 1 && notification.is_read !== true && notification.read !== true);
         const localNotifications = Marketplace_ReadLocalNotifications().filter((notification) => !hiddenNotificationIds.has(String(notification.id)) && notification.is_read !== 1 && notification.is_read !== true && notification.read !== true);
         const mergedNotifications = [...serverNotifications, ...localNotifications].filter((notification, index, all) => all.findIndex((item) => String(item.id) === String(notification.id) || (item.requirement_id && notification.requirement_id && String(item.requirement_id) === String(notification.requirement_id) && String(item.type || '') === String(notification.type || '') && String(item.title || '') === String(notification.title || '')) || (String(item.type || '') === 'revision_requested' && String(notification.type || '') === 'revision_requested' && String(item.title || '') === String(notification.title || ''))) === index);
        setMarketplaceNotifications(mergedNotifications);
      })
      .catch((error) => setMarketplaceNotificationError(error.message));
     loadNotifications();
     const refreshTimer = window.setInterval(loadNotifications, 5000);
     window.addEventListener('focus', loadNotifications);
     return () => {
       window.clearInterval(refreshTimer);
       window.removeEventListener('focus', loadNotifications);
     };
    }, []);

    useEffect(() => {
      if (!marketplaceNotificationPreview || String(marketplaceNotificationPreview.type || '').toLowerCase() !== 'revision_requested') return undefined;
      if (Marketplace_RevisionReason(marketplaceNotificationPreview) || !marketplaceNotificationPreview.requirement_id) return undefined;
      let cancelled = false;
      Marketplace_Api(`/marketplace/requirements/${marketplaceNotificationPreview.requirement_id}`, {
        headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
      }).then(Marketplace_ReadResponse).then((requirement) => {
        const reason = Marketplace_RevisionReason(requirement);
        if (!cancelled && reason) setMarketplaceNotificationPreview((current) => current ? { ...current, metadata: { ...current.metadata, reason } } : current);
      }).catch(() => undefined);
      return () => { cancelled = true; };
    }, [marketplaceNotificationPreview]);

    const marketplaceNotificationDate = (createdAt) => {
     if (typeof createdAt === 'string' && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(createdAt)) {
       return new Date(`${createdAt.replace(' ', 'T')}Z`);
     }
     return new Date(createdAt);
   };
   const marketplaceFormatNotificationDate = (createdAt) => {
     const date = marketplaceNotificationDate(createdAt);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };

   const marketplaceGroups = [...marketplaceNotifications].sort((first, second) => marketplaceNotificationDate(second.created_at) - marketplaceNotificationDate(first.created_at)).reduce((groups, notification) => {
    const label = marketplaceFormatNotificationDate(notification.created_at);
    if (!groups[label]) groups[label] = [];
    groups[label].push(notification);
    return groups;
  }, {});
    const marketplaceNotificationTone = (notification) => {
    const type = String(notification.type || '').toLowerCase();
    const text = `${notification.title || ''} ${notification.message || ''}`.toLowerCase();
     if (['payment_completed', 'payment_released', 'draft_completed', 'full_draft_completed'].includes(type) || text.includes('payment completed') || text.includes('payment released') || text.includes('full draft completed') || text.includes('draft completed')) return 'green';
     if (['payment_failed', 'refund_requested', 'refund_processed', 'refund_failed', 'revision_rejected', 'revision_expired'].includes(type) || text.includes('payment failed') || text.includes('refund') || text.includes('not accepted')) return 'red';
     return 'yellow';
    };
    const marketplaceRevisionNotificationAction = async (notification, decision, reason = '') => {
      if (marketplaceNotificationActionBusy) return;
      let data = Marketplace_RevisionData(notification);
      setMarketplaceNotificationActionBusy(true);
      try {
        if (!data.revision_request_id) {
          const notificationsResponse = await Marketplace_Api(`/marketplace/notifications`, {
            headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
          });
          const notificationsResult = await Marketplace_ReadResponse(notificationsResponse);
          const notifications = Array.isArray(notificationsResult) ? notificationsResult : notificationsResult.value || notificationsResult.data || [];
          const serverNotification = notifications.find((item) => String(item.type || '') === 'revision_requested' && item.requirement_id && Marketplace_RevisionData(item).revision_request_id);
          if (serverNotification) {
            Object.assign(notification, serverNotification);
            data = Marketplace_RevisionData(serverNotification);
          }
        }
        if (!data.revision_request_id && notification.requirement_id) {
          const requirementResponse = await Marketplace_Api(`/marketplace/requirements/${notification.requirement_id}`, {
            headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
          });
          const requirementResult = await Marketplace_ReadResponse(requirementResponse);
          if (requirementResponse.ok) {
            data = { ...data, ...Marketplace_RevisionData(requirementResult), revision_request_id: requirementResult.revision_request_id || Marketplace_RevisionData(requirementResult).revision_request_id };
          }
        }
        if (!data.revision_request_id && notification.requirement_id) data.revision_request_id = notification.id || notification.requirement_id;
        if (!data.revision_request_id) throw new Error('This notification is missing its revision request details. Refresh notifications and try again.');
        const response = await Marketplace_Api(`/marketplace/requirements/${notification.requirement_id}/revisions/${data.revision_request_id}/decision`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
         body: JSON.stringify({ decision, reason }),
       });
       const result = await Marketplace_ReadResponse(response);
       if (!response.ok) throw new Error(result.message || `Unable to ${decision} the revision.`);
       setMarketplaceRejectNotification(null);
       setMarketplaceRejectReason('');
       Marketplace_EmitToast('success', decision === 'accepted' ? 'Revision accepted. The advocate has been notified.' : 'Revision rejected. The client has been notified.');
       const hiddenNotificationIds = new Set(Marketplace_ReadHiddenNotificationIds());
       hiddenNotificationIds.add(String(notification.id));
       localStorage.setItem(Marketplace_HiddenNotificationStorageKey(), JSON.stringify([...hiddenNotificationIds]));
       setMarketplaceNotifications((current) => current.filter((item) => String(item.id) !== String(notification.id)));
       onUnreadChange(false);
       onOpen({ ...notification, type: decision === 'accepted' ? 'revision_accepted' : 'revision_rejected', metadata: { ...data, decision_reason: reason } });
     } catch (error) { Marketplace_EmitToast('error', error.message); }
     finally { setMarketplaceNotificationActionBusy(false); }
   };
   const marketplaceToggleNotificationSelection = (notificationId) => {
     setMarketplaceSelectedNotificationIds((current) => current.includes(String(notificationId))
       ? current.filter((id) => id !== String(notificationId))
       : [...current, String(notificationId)]);
   };

   const marketplaceSelectNotification = (notificationId) => {
     marketplaceToggleNotificationSelection(notificationId);
   };

    const marketplaceDeleteSelectedNotifications = async () => {
     const selectedIds = new Set(marketplaceSelectedNotificationIds);
     const selectedNotifications = marketplaceNotifications.filter((notification) => selectedIds.has(String(notification.id)));
     const localNotifications = marketplaceNotifications.filter((notification) => !selectedIds.has(String(notification.id)));
     setMarketplaceNotifications(localNotifications);
     localStorage.setItem(Marketplace_NotificationStorageKey(), JSON.stringify(localNotifications));
     const hiddenNotificationIds = new Set(Marketplace_ReadHiddenNotificationIds());
     selectedNotifications.forEach((notification) => hiddenNotificationIds.add(String(notification.id)));
     localStorage.setItem(Marketplace_HiddenNotificationStorageKey(), JSON.stringify([...hiddenNotificationIds]));
     onUnreadChange(localNotifications.some((item) => item.is_read !== 1 && item.is_read !== true && item.read !== true));
     setMarketplaceSelectedNotificationIds([]);
     setMarketplaceNotificationSelectionMode(false);
     setMarketplaceDeleteConfirmation(false);
       setMarketplaceNotificationError('');
     };

    useEffect(() => {
      if (marketplaceNotificationSelectionMode) return undefined;
      const orderedNotifications = Object.values(marketplaceGroups).flat();
      const cards = Array.from(document.querySelectorAll('.marketplace_notification_card'));
      const handlers = [];
      cards.forEach((card, index) => {
        const notification = orderedNotifications[index];
        if (!notification) return;
        const openFromArrow = (event) => {
          if (event.type !== 'click' || event.target.closest('input, button')) return;
          if (event.clientX < card.getBoundingClientRect().right - 52) return;
          event.preventDefault();
          event.stopPropagation();
          onOpen(notification);
        };
        card.addEventListener('click', openFromArrow, true);
        handlers.push([card, openFromArrow]);
      });
      return () => handlers.forEach(([card, handler]) => card.removeEventListener('click', handler, true));
     }, [marketplaceGroups, marketplaceNotificationSelectionMode, onOpen]);

     useEffect(() => {
       const positionReceiptAction = () => {
         const action = document.querySelector('.marketplace_notification_receipt_action');
         const modal = document.querySelector('.marketplace_notification_content_modal');
         if (!modal) return;
         modal.classList.toggle('marketplace_notification_content_modal_receipt', Boolean(action));
         if (!action) return;
         const modalRect = modal.getBoundingClientRect();
         action.style.top = `${modalRect.bottom - action.offsetHeight - 24}px`;
         action.style.left = `${modalRect.left + modalRect.width / 2}px`;
       };

       positionReceiptAction();
       window.addEventListener('resize', positionReceiptAction);
       return () => window.removeEventListener('resize', positionReceiptAction);
     }, [marketplaceNotificationPreview]);

     return (
     <div className="marketplace_notifications_page">
       <button className="marketplace_form_back" type="button" onClick={onBack}>← Back to Marketplace</button>
       <div className="marketplace_notifications_heading"><div><h1>Notifications</h1><p className="marketplace_notifications_subtitle">Stay updated with your cases, drafts and important activities.</p></div><div className="marketplace_notifications_actions">{marketplaceNotificationSelectionMode && <button type="button" className="marketplace_notification_cancel" onClick={() => { setMarketplaceNotificationSelectionMode(false); setMarketplaceSelectedNotificationIds([]); }}>Cancel</button>}<button type="button" className="marketplace_notification_select" onClick={() => { if (marketplaceNotificationSelectionMode) { setMarketplaceNotificationSelectionMode(false); setMarketplaceSelectedNotificationIds([]); } else setMarketplaceNotificationSelectionMode(true); }}><span>Clear</span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3" /></svg></button>{marketplaceSelectedNotificationIds.length > 0 && <button type="button" className="marketplace_notification_delete" onClick={() => setMarketplaceDeleteConfirmation(true)}>Delete ({marketplaceSelectedNotificationIds.length})</button>}</div></div>
       {marketplaceNotificationError && <div className="marketplace_upload_error"><span>{marketplaceNotificationError}</span><button type="button" aria-label="Dismiss notification error" onClick={() => setMarketplaceNotificationError('')}>×</button></div>}
       {!marketplaceNotificationError && !marketplaceNotifications.length && <div className="marketplace_notifications_empty">No notifications yet.</div>}
          {Object.entries(marketplaceGroups).map(([label, notifications]) => <section key={label} className="marketplace_notification_group"><h2>{label}</h2>{notifications.map((notification) => { const unread = notification.is_read !== 1 && notification.is_read !== true && notification.read !== true; const tone = marketplaceNotificationTone(notification); const selected = marketplaceSelectedNotificationIds.includes(String(notification.id)); const type = String(notification.type || '').toLowerCase(); const revisionData = Marketplace_RevisionData(notification); const isRevisionRequest = type === 'revision_requested'; return <article className={`marketplace_notification_card marketplace_notification_card_${tone}${unread ? ' marketplace_notification_card_unread' : ''}${selected ? ' marketplace_notification_card_selected' : ''}`} key={notification.id} role="button" tabIndex="0" onClick={() => marketplaceNotificationSelectionMode ? marketplaceSelectNotification(notification.id) : setMarketplaceNotificationPreview(notification)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); marketplaceNotificationSelectionMode ? marketplaceSelectNotification(notification.id) : setMarketplaceNotificationPreview(notification); } }}><input className={`marketplace_notification_checkbox${marketplaceNotificationSelectionMode ? ' marketplace_notification_checkbox_visible' : ''}`} type="checkbox" aria-label={`Select ${notification.title}`} checked={selected} onChange={() => marketplaceToggleNotificationSelection(notification.id)} onClick={(event) => event.stopPropagation()} /><div className="marketplace_notification_icon">▣</div><div className="marketplace_notification_card_body"><h3>{notification.title}</h3><p>{notification.message}</p>{revisionData.reason && <div className="marketplace_revision_reason"><b>Revision reason</b><span>{revisionData.reason}</span></div>}{revisionData.deadline_at && <MarketplaceRevisionCountdown deadlineAt={revisionData.deadline_at} />}{isRevisionRequest && <div className="marketplace_revision_actions"><button type="button" onClick={(event) => { event.stopPropagation(); marketplaceRevisionNotificationAction(notification, 'accepted'); }} disabled={marketplaceNotificationActionBusy}>Accept</button><button type="button" onClick={(event) => { event.stopPropagation(); setMarketplaceRejectNotification(notification); setMarketplaceRejectReason(''); }} disabled={marketplaceNotificationActionBusy}>Reject</button></div>}</div><time>{marketplaceNotificationDate(notification.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}{unread && <span className="marketplace_notification_unread_dot" aria-label="Unread notification" />}</time><button className="marketplace_notification_arrow" type="button" aria-label={`Open ${notification.title}`} onClick={(event) => { event.stopPropagation(); onOpen(notification); }}>›</button></article>; })}</section>)}
        {marketplaceNotificationPreview && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplaceNotificationPreview(null)}><div className={`marketplace_preview_modal marketplace_notification_content_modal marketplace_notification_card_${marketplaceNotificationTone(marketplaceNotificationPreview)}`} role="dialog" aria-modal="true" aria-labelledby="marketplace_notification_content_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceNotificationPreview(null)} aria-label="Close notification">×</button><h2 id="marketplace_notification_content_title">{marketplaceNotificationPreview.title}</h2><div className="marketplace_notification_content_body">{marketplaceNotificationPreview.message}{Marketplace_RevisionData(marketplaceNotificationPreview).reason && `\n\nRevision reason: ${Marketplace_RevisionData(marketplaceNotificationPreview).reason}`}{Marketplace_RevisionData(marketplaceNotificationPreview).decision_reason && `\n\nDecision reason: ${Marketplace_RevisionData(marketplaceNotificationPreview).decision_reason}`}{Marketplace_RevisionData(marketplaceNotificationPreview).refund_amount != null && `\n\nRefund: 90% (${marketplaceNotificationPreview.metadata?.refund_amount || Marketplace_RevisionData(marketplaceNotificationPreview).refund_amount}); marketplace fee: 10% (${Marketplace_RevisionData(marketplaceNotificationPreview).marketplace_fee_amount || '10%'})`}</div></div></div>}
         {marketplaceNotificationPreview && String(marketplaceNotificationPreview.type || '').toLowerCase() === 'revision_requested' && <div className="marketplace_revision_notification_overlay" role="presentation"><div className="marketplace_preview_modal marketplace_revision_notification_modal" role="dialog" aria-modal="true" aria-labelledby="marketplace_revision_notification_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_revision_notification_close" type="button" aria-label="Close notification" onClick={() => setMarketplaceNotificationPreview(null)}>×</button><div className="marketplace_revision_notification_header"><h2 id="marketplace_revision_notification_title">{marketplaceNotificationPreview.title}</h2><time>{marketplaceNotificationDate(marketplaceNotificationPreview.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time></div><p>{marketplaceNotificationPreview.message}</p><div className="marketplace_revision_notification_reason"><b>Reason for revision</b><span>{Marketplace_RevisionReason(marketplaceNotificationPreview) || 'Loading revision reason...'}</span></div><div className="marketplace_revision_notification_actions"><button type="button" onClick={() => { setMarketplaceNotificationPreview(null); marketplaceRevisionNotificationAction(marketplaceNotificationPreview, 'accepted'); }} disabled={marketplaceNotificationActionBusy}>Accept</button><button type="button" onClick={() => { setMarketplaceNotificationPreview(null); setMarketplaceRejectNotification(marketplaceNotificationPreview); setMarketplaceRejectReason(''); }} disabled={marketplaceNotificationActionBusy}>Reject</button></div></div></div>}
           {[true, 1, '1'].includes(marketplaceNotificationPreview?.can_download_receipt) && <div className="marketplace_notification_receipt_action"><button type="button" className="marketplace_notification_receipt_button" onClick={() => downloadMarketplaceReceipt(marketplaceNotificationPreview)}>Download Payment Receipt</button></div>}
          {marketplaceRejectNotification && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_revision_decision_modal" role="dialog" aria-modal="true" aria-labelledby="marketplace_revision_reject_title"><h2 id="marketplace_revision_reject_title">Reject Revision</h2><p>Please provide a reason for rejecting this revision request.</p><textarea required autoFocus value={marketplaceRejectReason} onChange={(event) => { setMarketplaceRejectReason(event.target.value); if (event.target.value.trim()) setMarketplaceRejectReasonError(''); }} placeholder="Enter rejection reason" aria-invalid={Boolean(marketplaceRejectReasonError)} aria-describedby={marketplaceRejectReasonError ? 'marketplace_reject_reason_error' : undefined} />{marketplaceRejectReasonError && <p className="marketplace_inline_warning" id="marketplace_reject_reason_error" role="alert">{marketplaceRejectReasonError}</p>}<div><button type="button" onClick={() => { setMarketplaceRejectNotification(null); setMarketplaceRejectReasonError(''); }}>Cancel</button><button type="button" disabled={marketplaceNotificationActionBusy} onClick={() => { if (!marketplaceRejectReason.trim()) { setMarketplaceRejectReasonError('Please enter a reason before rejecting this revision.'); return; } marketplaceRevisionNotificationAction(marketplaceRejectNotification, 'rejected', marketplaceRejectReason.trim()); }}>Reject Revision</button></div></div></div>}
       {marketplaceDeleteConfirmation && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplaceDeleteConfirmation(false)}><div className="marketplace_preview_modal marketplace_notification_delete_modal" role="dialog" aria-modal="true" aria-labelledby="marketplace_notification_delete_title" onClick={(event) => event.stopPropagation()}><h2 id="marketplace_notification_delete_title">Delete notification?</h2><p>This notification will be hidden from your notifications on this device.</p><div><button type="button" onClick={() => setMarketplaceDeleteConfirmation(false)}>Cancel</button><button type="button" onClick={marketplaceDeleteSelectedNotifications}>Delete</button></div></div></div>}
     </div>
  );
}
export default MarketplaceNotifications;

