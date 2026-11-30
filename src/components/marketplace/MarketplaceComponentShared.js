import React from 'react';

export function Marketplace_FormatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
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

export function Marketplace_NormalizeFileList(files) {
  if (typeof files === 'string') { try { return JSON.parse(files); } catch (error) { return []; } }
  return files;
}

export function Marketplace_ReadLocalDrafts(requirementId) {
  try { return JSON.parse(localStorage.getItem(`marketplaceDrafts:${requirementId}`) || '[]'); } catch (error) { return []; }
}

export function Marketplace_SaveLocalDraft(requirementId, draft) {
  localStorage.setItem(`marketplaceDrafts:${requirementId}`, JSON.stringify([...Marketplace_ReadLocalDrafts(requirementId), draft]));
}

export function Marketplace_SaveLocalNotification(notification) {
  const key = `marketplaceNotifications:${sessionStorage.getItem('authToken') || 'guest'}`;
  const notifications = (() => { try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch (error) { return []; } })();
  localStorage.setItem(key, JSON.stringify([notification, ...notifications]));
}

export function Marketplace_IsUploadSessionClosed(status) {
  return ['awaiting_admin_settlement', 'completed', 'cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested'].includes(String(status || '').toLowerCase());
}

export function Marketplace_IsRevisionWorkflowActive(value) {
  const status = String(value?.status || '').toLowerCase();
  const revisionStatus = String(value?.revision_status || '').toLowerCase();
  return Number(value?.revision_count || 0) > 0 || ['revision_requested', 'revision_accepted', 'revision_submitted'].includes(status) || ['pending', 'accepted'].includes(revisionStatus);
}

export function MarketplaceRequirementFiles({ files }) {
  const parsedFiles = Marketplace_NormalizeFileList(files);
  if (!Array.isArray(parsedFiles) || !parsedFiles.length) return <p>No supporting documents listed.</p>;
  return <div className="marketplace_requirement_preview_files">{parsedFiles.map((file, index) => { const name = typeof file === 'string' ? file : file.name; const extension = name?.split('.').pop()?.toUpperCase() || 'FILE'; const size = typeof file === 'object' && file.size ? Marketplace_FormatFileSize(file.size) : 'Uploaded'; return <React.Fragment key={`${name}-${index}`}><b>{extension}</b><strong>{name}<small>{size}</small></strong></React.Fragment>; })}</div>;
}
