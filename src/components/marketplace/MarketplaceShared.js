import { Marketplace_ReadLocalDrafts, Marketplace_RevisionData } from './MarketplaceDraftShared';

export function Marketplace_NotificationStorageKey() {
  return `marketplaceNotifications:${sessionStorage.getItem('authToken') || 'guest'}`;
}

export function Marketplace_HiddenNotificationStorageKey() {
  return `marketplaceHiddenNotifications:${sessionStorage.getItem('authToken') || 'guest'}`;
}

export function Marketplace_ReadHiddenNotificationIds() {
  try {
    return JSON.parse(localStorage.getItem(Marketplace_HiddenNotificationStorageKey()) || '[]').map(String);
  } catch (error) {
    return [];
  }
}

export function Marketplace_ReadLocalNotifications() {
  try {
    return JSON.parse(localStorage.getItem(Marketplace_NotificationStorageKey()) || '[]');
  } catch (error) {
    return [];
  }
}

export function Marketplace_ReadSessionJson(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch (error) {
    return null;
  }
}

export function Marketplace_SaveLocalNotification(notification) {
  const notifications = Marketplace_ReadLocalNotifications();
  localStorage.setItem(Marketplace_NotificationStorageKey(), JSON.stringify([notification, ...notifications]));
}

export function Marketplace_ReadFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Unable to read the uploaded file.'));
    reader.readAsDataURL(file);
  });
}

export function Marketplace_SaveLocalDraft(requirementId, draft) {
  localStorage.setItem(`marketplaceDrafts:${requirementId}`, JSON.stringify([...Marketplace_ReadLocalDrafts(requirementId), draft]));
}

export function Marketplace_IsUploadSessionClosed(status) {
  return ['awaiting_admin_settlement', 'completed', 'cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested'].includes(String(status || '').toLowerCase());
}

export function Marketplace_IsRevisionWorkflowActive(value) {
  const status = String(value?.status || '').toLowerCase();
  const revisionStatus = String(value?.revision_status || '').toLowerCase();
  return Number(value?.revision_count || 0) > 0
    || ['revision_requested', 'revision_accepted', 'revision_submitted'].includes(status)
    || ['pending', 'accepted'].includes(revisionStatus);
}

export function Marketplace_FutureDate() {
  const marketplaceDate = new Date();
  marketplaceDate.setDate(marketplaceDate.getDate() + 1);
  const marketplaceYear = marketplaceDate.getFullYear();
  const marketplaceMonth = String(marketplaceDate.getMonth() + 1).padStart(2, '0');
  const marketplaceDay = String(marketplaceDate.getDate()).padStart(2, '0');
  return `${marketplaceYear}-${marketplaceMonth}-${marketplaceDay}`;
}

export function Marketplace_FormatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function Marketplace_FormatTime(value) {
  if (!value) return 'Not specified';
  const [hours, minutes] = value.split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  return `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
}
export function Marketplace_CurrentUserId() {
  try {
    const token = sessionStorage.getItem('authToken') || localStorage.getItem('authToken');
    const payload = token ? JSON.parse(atob(token.split('.')[1])) : null;
    return payload?.id ?? payload?.userId ?? payload?.user_id ?? null;
  } catch (error) {
    return null;
  }
}
export function Marketplace_RevisionReason(value) {
  const data = Marketplace_RevisionData(value);
  if (data.reason) return data.reason;
  const message = String(value?.message || '');
  const match = message.match(/Reason:\s*(.*?)\.\s*Please decide by/i);
  return match?.[1]?.trim() || '';
}

