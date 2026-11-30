import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { useNavigate, useLocation } from 'react-router-dom';
import '../ecourt/ecourt.css';
import marketplaceRobot from '../../Landingpage/assetes/botlogo.svg';
import axiosInstance from '../config/apiconfig';
import './marketplace.css';
import PaymentSuccess from '../subscribtion/success';
import { downloadMarketplaceReceipt } from '../../utils/marketplaceReceipt';

pdfjsLib.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjsLib.version}/build/pdf.worker.min.js`;

// Ella Marketplace API call-um axiosInstance vazhiya pogum (baseURL + token interceptor angeye).
// fetch() maadhiri { ok, status, text(), json() } return pannum — so Marketplace_ReadResponse
// and `response.ok` checks maaraama apdiye work aagum. HTTP error-ku throw pannaadhu (fetch maadhiri).
async function Marketplace_Api(path, options = {}) {
  const { method = 'GET', body, headers = {} } = options;
  const requestHeaders = { ...headers };
  // Empty "Bearer " header-a anuppa vendaam — axiosInstance interceptor token-a podattum
  const auth = requestHeaders.Authorization || requestHeaders.authorization;
  if (!auth || !String(auth).replace(/^Bearer\s*/i, '').trim()) {
    delete requestHeaders.Authorization;
    delete requestHeaders.authorization;
  }
  let data = body;
  if (typeof body === 'string') {
    try { data = JSON.parse(body); } catch (error) { data = body; }
  }
  const response = await axiosInstance.request({
    url: path,
    method,
    data,
    headers: requestHeaders,
    responseType: 'text',
    transformResponse: [(raw) => raw],
    validateStatus: () => true,
  });
  const rawText = typeof response.data === 'string' ? response.data : response.data == null ? '' : JSON.stringify(response.data);
  return {
    ok: response.status >= 200 && response.status < 300,
    status: response.status,
    text: async () => rawText,
    json: async () => JSON.parse(rawText || 'null'),
  };
}

function Marketplace_ApiBaseUrl() {
  return String(axiosInstance.defaults?.baseURL || '').replace(/\/$/, '');
}

const Marketplace_MaxUploadBytes = 50 * 1024 * 1024;
const Marketplace_MaxDescriptionLength = 6000;
const Marketplace_MinDescriptionLength = 20;
const Marketplace_MaxTitleLength = 255;
const Marketplace_AllowedFileExtensions = new Set(['pdf', 'doc', 'docx']);
const Marketplace_AllowedFileTypes = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

function Marketplace_RequestedDraftFormats(value) {
  let formats = value;
  if (typeof formats === 'string') {
    try { formats = JSON.parse(formats); } catch (error) { formats = {}; }
  }
  return { pdf: Boolean(formats?.pdf), docx: Boolean(formats?.docx || formats?.doc) };
}

function Marketplace_DraftFormatError(files, formats) {
  const requested = Marketplace_RequestedDraftFormats(formats);
  if (!requested.pdf && !requested.docx) return '';
  const names = files.map((file) => String(file?.name || '').toLowerCase());
  const hasPdf = names.filter((name) => name.endsWith('.pdf')).length;
  const hasDocx = names.filter((name) => name.endsWith('.docx')).length;
  const expectedCount = Number(requested.pdf) + Number(requested.docx);
  if (names.length !== expectedCount || hasPdf !== Number(requested.pdf) || hasDocx !== Number(requested.docx)) {
    return requested.pdf && requested.docx
      ? 'Upload exactly one PDF file and one DOCX file.'
      : requested.pdf
        ? 'Upload exactly one PDF file.'
        : 'Upload exactly one DOCX file.';
  }
  return '';
}

function Marketplace_DraftUploadError(files, existingFiles, formats) {
  const requested = Marketplace_RequestedDraftFormats(formats);
  const allFiles = [...existingFiles, ...files];
  const extensions = allFiles.map((file) => String(file?.name || '').toLowerCase().split('.').pop());
  if (extensions.some((extension) => !['pdf', 'docx'].includes(extension))) return 'Only PDF and DOCX files are allowed.';
  if (requested.pdf && extensions.filter((extension) => extension === 'pdf').length > 1) return 'Only one PDF file is allowed.';
  if (requested.docx && extensions.filter((extension) => extension === 'docx').length > 1) return 'Only one DOCX file is allowed.';
  const expectedCount = Number(requested.pdf) + Number(requested.docx);
  if (expectedCount && allFiles.length > expectedCount) return requested.pdf && requested.docx ? 'Upload exactly one PDF file and one DOCX file.' : Marketplace_DraftFormatError(allFiles, formats);
  return '';
}

async function Marketplace_IsValidFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  if (!file.size || !Marketplace_AllowedFileExtensions.has(extension)) return false;
  if (file.type && !Marketplace_AllowedFileTypes.has(file.type)) return false;
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const textHeader = new TextDecoder().decode(header);
  if (extension === 'pdf') return textHeader.startsWith('%PDF-');
  if (extension === 'docx') return header[0] === 0x50 && header[1] === 0x4b;
  return header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 && header[3] === 0xe0;
}

async function Marketplace_ReadResponse(response) {
  const responseText = await response.text();
  if (!responseText) {
    if (response.status === 401 || response.status === 403) return { message: 'Your session has expired. Please log in again and retry.' };
    return { message: `Marketplace API returned ${response.status} without a response.` };
  }
  try {
    const parsedResponse = JSON.parse(responseText);
    if (Array.isArray(parsedResponse)) return parsedResponse;
    return { ...parsedResponse, message: parsedResponse.message || parsedResponse.msg || `Marketplace API returned ${response.status}.` };
  } catch (error) {
    return { message: `Marketplace API returned ${response.status} instead of JSON.` };
  }
}

function Marketplace_EmitToast(type, message) {
  window.dispatchEvent(new CustomEvent('marketplace-toast', { detail: { type, message } }));
}

function Marketplace_FormatTimeInput(value) {
  if (!value) return '';
  const match = String(value).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return value;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${match[2]} ${suffix}`;
}

function Marketplace_ParseTimeInput(value) {
  const match = String(value).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2] || '00');
  const suffix = match[3]?.toUpperCase();
  if (minute > 59 || hour > (suffix ? 12 : 23)) return '';
  if (suffix) hour = (hour % 12) + (suffix === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function MarketplaceTimeInput({ value, onChange }) {
  const parsedValue = Marketplace_ParseTimeInput(value) || '18:00';
  const pickerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draftValue, setDraftValue] = useState(parsedValue);
  useEffect(() => setDraftValue(parsedValue), [parsedValue]);
  useEffect(() => {
    if (!isOpen) return undefined;
    const handleOutsideClick = (event) => {
      if (!pickerRef.current?.contains(event.target)) setIsOpen(false);
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [isOpen]);
  const [hour, minute] = draftValue.split(':').map(Number);
  const period = hour >= 12 ? 'PM' : 'AM';
  const displayHour = hour % 12 || 12;
  const applyValue = (nextHour, nextMinute, nextPeriod) => {
    let next24Hour = nextHour % 12;
    if (nextPeriod === 'PM') next24Hour += 12;
    const nextValue = `${String(next24Hour).padStart(2, '0')}:${String(nextMinute).padStart(2, '0')}`;
    setDraftValue(nextValue);
    onChange(nextValue);
  };
  return <div className="marketplace_time_picker" ref={pickerRef}>
    <input type="text" readOnly aria-label="Preferred delivery time" value={Marketplace_FormatTimeInput(draftValue)} onClick={() => setIsOpen((open) => !open)} />
    <button type="button" className="marketplace_time_picker_icon" aria-label="Open time picker" onClick={() => setIsOpen((open) => !open)}><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></svg></button>
    {isOpen && <div className="marketplace_time_picker_menu">
      <select aria-label="Hour" value={displayHour} onChange={(event) => applyValue(Number(event.target.value), minute, period)}>{Array.from({ length: 12 }, (_, index) => index + 1).map((option) => <option key={option} value={option}>{String(option).padStart(2, '0')}</option>)}</select>
      <select aria-label="Minute" value={minute} onChange={(event) => applyValue(displayHour, Number(event.target.value), period)}>{Array.from({ length: 60 }, (_, index) => index).map((option) => <option key={option} value={option}>{String(option).padStart(2, '0')}</option>)}</select>
      <select aria-label="AM or PM" value={period} onChange={(event) => applyValue(displayHour, minute, event.target.value)}><option>AM</option><option>PM</option></select>
    </div>}
  </div>;
}

function MarketplaceToast({ toast, onClose }) {
  if (!toast) return null;
  const labels = { success: 'Success', error: 'Error', info: 'Information', warning: 'Warning', loading: 'Loading' };
  return <div className={`marketplace_toast marketplace_toast_${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'} aria-live="polite">
    <span className="marketplace_toast_icon" aria-hidden="true">{toast.type === 'success' ? '✓' : toast.type === 'loading' ? '↻' : toast.type === 'info' ? 'i' : '!'}</span>
    <span className="marketplace_toast_content"><strong>{labels[toast.type] || 'Marketplace'}</strong><span>{toast.message}</span></span>
    <button type="button" className="marketplace_toast_close" onClick={onClose} aria-label="Dismiss notification">×</button>
  </div>;
}

function Marketplace_IsDocumentPreviewSource(source, fileName = '') {
  const value = String(source || '').trim();
  if (!value || value.startsWith('<')) return false;
  return value.startsWith('data:application/pdf') || value.startsWith('blob:') || /\.pdf($|[?#])/i.test(fileName || value);
}

function Marketplace_IsDocxSource(source, fileName = '', fileType = '') {
  return /application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document/i.test(String(fileType || source)) || /\.docx($|[?#])/i.test(fileName || source);
}

function Marketplace_IsDraftAccepted(status) {
  return ['awaiting_admin_settlement', 'completed'].includes(String(status || '').toLowerCase());
}

function Marketplace_IsUploadSessionClosed(status) {
  return ['awaiting_admin_settlement', 'completed', 'cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested'].includes(String(status || '').toLowerCase());
}

function Marketplace_NotificationMetadata(notification) {
  const metadata = notification?.metadata;
  if (!metadata) return {};
  if (typeof metadata === 'object') return metadata;
  try { return JSON.parse(metadata) || {}; } catch (error) { return {}; }
}

function Marketplace_RevisionData(value) {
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

function Marketplace_IsRevisionWorkflowActive(value) {
  const status = String(value?.status || '').toLowerCase();
  const revisionStatus = String(value?.revision_status || '').toLowerCase();
  return Number(value?.revision_count || 0) > 0
    || ['revision_requested', 'revision_accepted', 'revision_submitted'].includes(status)
    || ['pending', 'accepted'].includes(revisionStatus);
}

function Marketplace_RevisionReason(value) {
  const data = Marketplace_RevisionData(value);
  if (data.reason) return data.reason;
  const message = String(value?.message || '');
  const match = message.match(/Reason:\s*(.*?)\.\s*Please decide by/i);
  return match?.[1]?.trim() || '';
}

function MarketplaceRevisionCountdown({ deadlineAt }) {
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

function Marketplace_NotificationStorageKey() {
  return `marketplaceNotifications:${sessionStorage.getItem('authToken') || 'guest'}`;
}

function Marketplace_HiddenNotificationStorageKey() {
  return `marketplaceHiddenNotifications:${sessionStorage.getItem('authToken') || 'guest'}`;
}

function Marketplace_ReadHiddenNotificationIds() {
  try {
    return JSON.parse(localStorage.getItem(Marketplace_HiddenNotificationStorageKey()) || '[]').map(String);
  } catch (error) {
    return [];
  }
}

function Marketplace_ReadLocalNotifications() {
  try {
    return JSON.parse(localStorage.getItem(Marketplace_NotificationStorageKey()) || '[]');
  } catch (error) {
    return [];
  }
}

function Marketplace_ReadSessionJson(key) {
  try {
    return JSON.parse(sessionStorage.getItem(key) || 'null');
  } catch (error) {
    return null;
  }
}

function Marketplace_SaveLocalNotification(notification) {
  const notifications = Marketplace_ReadLocalNotifications();
  localStorage.setItem(Marketplace_NotificationStorageKey(), JSON.stringify([notification, ...notifications]));
}

function Marketplace_ReadLocalDrafts(requirementId) {
  try {
    return JSON.parse(localStorage.getItem(`marketplaceDrafts:${requirementId}`) || '[]');
  } catch (error) {
    return [];
  }
}

function Marketplace_MergeDrafts(...draftSources) {
  const drafts = new Map();
  draftSources.flat().filter(Boolean).forEach((draft) => {
    const normalized = typeof draft === 'string' ? { file_name: draft } : draft;
    const key = normalized.revision_number
      ? `${normalized.requirement_id || ''}:${normalized.revision_number}:${normalized.file_name || normalized.name || ''}`
      : normalized.id || `${normalized.requirement_id || ''}:${normalized.file_name || normalized.name || ''}`;
    drafts.set(String(key), normalized);
  });
  return [...drafts.values()].sort((a, b) => {
    const revisionDifference = Number(a.revision_number || 0) - Number(b.revision_number || 0);
    return revisionDifference || new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
  });
}

function Marketplace_DraftSource(draft) {
  const source = draft?.dataUrl
    || draft?.file_data
    || draft?.fileData
    || draft?.url
    || draft?.file_url
    || draft?.file_path
    || draft?.fileUrl
    || draft?.path
    || draft?.documentPath
    || draft?.storage_path
    || draft?.document_url
    || draft?.download_url
    || draft?.document?.url
    || draft?.document?.file_url
    || '';
  if (!source || /^data:|^https?:|^blob:/i.test(String(source))) return source;
  const normalizedPath = String(source).replace(/\\/g, '/');
  if (normalizedPath.startsWith('/')) return `${Marketplace_ApiBaseUrl()}${normalizedPath}`;
  if (/^(uploads|documents|files)\//i.test(normalizedPath)) return `${Marketplace_ApiBaseUrl()}/${normalizedPath}`;
  const mimeType = draft?.file_type || draft?.fileType || (/\.pdf$/i.test(draft?.file_name || draft?.name || '') ? 'application/pdf' : 'application/octet-stream');
  return `data:${mimeType};base64,${source}`;
}

function Marketplace_DraftPdfSource(draft) {
  const source = draft?.pdf_file_data;
  if (!source) return '';
  if (/^data:|^https?:|^blob:/i.test(String(source))) return source;
  return `data:${draft?.pdf_file_type || 'application/pdf'};base64,${source}`;
}

function Marketplace_DraftAdditionalFiles(draft) {
  if (Array.isArray(draft?.additional_files)) return draft.additional_files;
  if (typeof draft?.additional_files === 'string') {
    try { return JSON.parse(draft.additional_files) || []; } catch (error) { return []; }
  }
  return [];
}

function Marketplace_DraftFileForFormat(draft, format) {
  const primary = { file_name: draft?.file_name || draft?.fileName, file_type: draft?.file_type || draft?.fileType || draft?.type, file_data: draft?.file_data || draft?.fileData || draft?.dataUrl };
  const files = [
    primary,
    ...Marketplace_DraftAdditionalFiles(draft),
  ].map((file) => ({ file_name: file.file_name || file.fileName, file_type: file.file_type || file.fileType, file_data: file.file_data || file.fileData || file.dataUrl })).filter((file) => file.file_name);
  const match = files.find((file) => format === 'pdf' ? /\.pdf$/i.test(file.file_name) : /\.docx$/i.test(file.file_name));
  if (match) return match;
  if (format === 'pdf' && draft?.pdf_file_data) return { file_name: draft.pdf_file_name || 'completed-draft.pdf', file_type: draft.pdf_file_type || 'application/pdf', file_data: draft.pdf_file_data };
  return null;
}

function MarketplaceDraftDownload({ draft, format, label }) {
  const file = Marketplace_DraftFileForFormat(draft, format);
  if (!file || !Marketplace_DraftSource(file)) return null;
  return <button className="marketplace_draft_download_button" type="button" onClick={() => { const link = document.createElement('a'); link.href = Marketplace_DraftSource(file); link.download = file.file_name; document.body.appendChild(link); link.click(); link.remove(); }}>Download {label}</button>;
}

function MarketplaceDocxPreview({ source, name, className = '', revealRatio = 0 }) {
  const containerRef = useRef(null);
  const [documentHeight, setDocumentHeight] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    if (!containerRef.current || !source) return undefined;
    containerRef.current.replaceChildren();
    const measureDocument = () => {
      if (!cancelled && revealRatio > 0 && containerRef.current) {
        const container = containerRef.current;
        const containerTop = container.getBoundingClientRect().top;
        const renderedHeight = Array.from(container.querySelectorAll('*')).reduce((height, element) => {
          const rect = element.getBoundingClientRect();
          return Math.max(height, rect.bottom - containerTop);
        }, container.scrollHeight);
        setDocumentHeight(Math.ceil(renderedHeight));
      }
    };
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureDocument) : null;
    resizeObserver?.observe(containerRef.current);
    fetch(source)
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load this document.');
        return response.blob();
      })
      .then((blob) => renderDocxAsync(blob, containerRef.current, null, { inWrapper: true, breakPages: true }))
      .then(() => {
        window.requestAnimationFrame(() => {
          measureDocument();
          containerRef.current?.parentElement?.scrollTo({ top: 0, left: 0 });
        });
      })
      .catch((loadError) => {
        if (!cancelled) setError(loadError.message || 'Unable to preview this DOCX file.');
      });
    return () => { cancelled = true; resizeObserver?.disconnect(); };
  }, [source, revealRatio]);

  const revealHeight = documentHeight ? documentHeight * revealRatio : 0;
  return <div className={`marketplace_docx_preview ${className}`.trim()}><div className="marketplace_docx_canvas" style={documentHeight ? { height: documentHeight } : undefined}><div ref={containerRef} aria-label={`${name || 'DOCX document'} preview`} />{revealHeight > 0 && <div className="marketplace_docx_blur_overlay" style={{ top: revealHeight, height: Math.max(0, documentHeight - revealHeight) }} aria-hidden="true" />}</div>{error && <p className="marketplace_document_preview_error">{error}</p>}</div>;
}

function Marketplace_ReadFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Unable to read the uploaded file.'));
    reader.readAsDataURL(file);
  });
}

function Marketplace_SaveLocalDraft(requirementId, draft) {
  localStorage.setItem(`marketplaceDrafts:${requirementId}`, JSON.stringify([...Marketplace_ReadLocalDrafts(requirementId), draft]));
}

function Marketplace_MessageStorageKey(requirementId) {
  return `marketplaceMessages:${sessionStorage.getItem('authToken') || 'guest'}:${requirementId}`;
}

function Marketplace_ReadLocalMessages(requirementId) {
  try {
    return JSON.parse(localStorage.getItem(Marketplace_MessageStorageKey(requirementId)) || '[]');
  } catch (error) {
    return [];
  }
}

function Marketplace_SaveLocalMessage(requirementId, message) {
  const messages = Marketplace_ReadLocalMessages(requirementId);
  if (!messages.some((item) => String(item.id) === String(message.id))) {
    localStorage.setItem(Marketplace_MessageStorageKey(requirementId), JSON.stringify([...messages, message]));
  }
}

function MarketplaceSearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M13.5 8.25C13.5 11.1495 11.1495 13.5 8.25 13.5C5.35051 13.5 3 11.1495 3 8.25C3 5.35051 5.35051 3 8.25 3C11.1495 3 13.5 5.35051 13.5 8.25Z" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
      <path d="M15 15L12.375 12.375" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
    </svg>
  );
}

function MarketplaceBellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M7.5 15.75H10.5M4.5 6C4.5 4.80653 4.97411 3.66193 5.81802 2.81802C6.66193 1.97411 7.80653 1.5 9 1.5C10.1935 1.5 11.3381 1.97411 12.182 2.81802C13.0259 3.66193 13.5 4.80653 13.5 6C13.5 11.25 15.75 12.75 15.75 12.75H2.25C2.25 12.75 4.5 11.25 4.5 6Z" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
    </svg>
  );
}

function MarketplaceEditIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M8.16667 2.33337L11.6667 5.83337L5.25 12.25H1.75V8.75004L8.16667 2.33337Z" strokeWidth="1.16667" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function MarketplaceFilePlusIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#141414" />
      <path d="M25.8334 15.75H18.5C18.0138 15.75 17.5475 15.9432 17.2037 16.287C16.8598 16.6308 16.6667 17.0971 16.6667 17.5833V30.4167C16.6667 30.9029 16.8598 31.3692 17.2037 31.713C17.5475 32.0568 18.0138 32.25 18.5 32.25H29.5C29.9863 32.25 30.4526 32.0568 30.7964 31.713C31.1402 31.3692 31.3334 30.9029 31.3334 30.4167V21.25L25.8334 15.75Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#F5B400" />
      <path d="M25.8333 15.75V21.25H31.3333M24 29.5V26.75M24 26.75V24M24 26.75H21.25M24 26.75H26.75" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#F5B400" />
    </svg>
  );
}

function MarketplaceEyeIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#FFF6D6" />
      <path d="M14.8334 24C14.8334 24 18.0417 17.5834 24 17.5834C29.9584 17.5834 33.1667 24 33.1667 24C33.1667 24 29.9584 30.4167 24 30.4167C18.0417 30.4167 14.8334 24 14.8334 24Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
      <path d="M26.75 24C26.75 25.5188 25.5188 26.75 24 26.75C22.4812 26.75 21.25 25.5188 21.25 24C21.25 22.4812 22.4812 21.25 24 21.25C25.5188 21.25 26.75 22.4812 26.75 24Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
    </svg>
  );
}

function MarketplaceVerifiedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8.00002 2L13.3334 4V8C13.3334 11.3333 11 13.3333 8.00002 14C5.00002 13.3333 2.66669 11.3333 2.66669 8V4L8.00002 2Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M6 8.00008L7.33333 9.33341L10 6.66675" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function MarketplaceSecureIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.99996 7.33325H12C12.7363 7.33325 13.3333 7.93021 13.3333 8.66659V12.6666C13.3333 13.403 12.7363 13.9999 12 13.9999H3.99996C3.26358 13.9999 2.66663 13.403 2.66663 12.6666V8.66659C2.66663 7.93021 3.26358 7.33325 3.99996 7.33325Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M5.33337 7.33333V4.66667C5.33337 3.95942 5.61433 3.28115 6.11442 2.78105C6.61452 2.28095 7.2928 2 8.00004 2C8.70728 2 9.38556 2.28095 9.88566 2.78105C10.3858 3.28115 10.6667 3.95942 10.6667 4.66667V7.33333" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function MarketplaceTrackingIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M14 8C14 11.3137 11.3137 14 8 14C4.68629 14 2 11.3137 2 8C2 4.68629 4.68629 2 8 2C11.3137 2 14 4.68629 14 8Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M8 4.66675V8.00008L10 9.33342" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function MarketplaceCloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M12 4L8 8M8 8L4 12M8 8L4 4M8 8L12 12" strokeWidth="1.33333" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function MarketplaceUploadIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#FFF6D6" />
      <path d="M24.0001 27.6667V16.6667M28.5834 21.2501L24.0001 16.6667L19.4167 21.2501M16.6667 31.3334H31.3334" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
    </svg>
  );
}

function Marketplace_FutureDate() {
  const marketplaceDate = new Date();
  marketplaceDate.setDate(marketplaceDate.getDate() + 1);
  const marketplaceYear = marketplaceDate.getFullYear();
  const marketplaceMonth = String(marketplaceDate.getMonth() + 1).padStart(2, '0');
  const marketplaceDay = String(marketplaceDate.getDate()).padStart(2, '0');
  return `${marketplaceYear}-${marketplaceMonth}-${marketplaceDay}`;
}

function Marketplace_FormatFileSize(bytes) {
  if (!bytes) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function Marketplace_FormatTime(value) {
  if (!value) return 'Not specified';
  const [hours, minutes] = value.split(':').map(Number);
  const suffix = hours >= 12 ? 'PM' : 'AM';
  const displayHours = hours % 12 || 12;
  return `${String(displayHours).padStart(2, '0')}:${String(minutes).padStart(2, '0')} ${suffix}`;
}

function Marketplace_CurrentUserName() {
  try {
    const token = sessionStorage.getItem('authToken');
    return token ? JSON.parse(atob(token.split('.')[1])).username || 'Advocate' : 'Advocate';
  } catch (error) {
    return 'Advocate';
  }
}

function Marketplace_CurrentUserId() {
  try {
    const token = sessionStorage.getItem('authToken') || localStorage.getItem('authToken');
    const payload = token ? JSON.parse(atob(token.split('.')[1])) : null;
    return payload?.id ?? payload?.userId ?? payload?.user_id ?? null;
  } catch (error) {
    return null;
  }
}

function Marketplace_CurrentUserRole() {
  try {
    const token = sessionStorage.getItem('authToken') || localStorage.getItem('authToken');
    return token ? String(JSON.parse(atob(token.split('.')[1])).role || '').toLowerCase() : '';
  } catch (error) {
    return '';
  }
}

function MarketplaceTabs({ items, active, onChange, className = '' }) {
  return <div className={`marketplace_shared_tabs ${className}`.trim()} role="tablist">{items.map((item) => <button key={item.value} type="button" role="tab" aria-selected={active === item.value} className={active === item.value ? 'active' : ''} onClick={() => onChange(item.value)}>{item.label}</button>)}</div>;
}

function MarketplaceOptionTabs({ active, onNeedDraft, onMyPosts, onWorkspace }) {
  const handlers = { draft: onNeedDraft, posts: onMyPosts, workspace: onWorkspace };
  return <MarketplaceTabs className="marketplace_option_tabs" active={active} onChange={(value) => handlers[value]?.()} items={[{ value: 'draft', label: 'Need a Legal Draft' }, { value: 'posts', label: 'My Posts' }, { value: 'workspace', label: 'Workspace' }]} />;
}

function MarketplaceFormSection({ letter, title, hint, children }) {
  return (
    <section className={`marketplace_form_section marketplace_form_section_${letter.toLowerCase()}`}>
      <div className="marketplace_form_section_label">
        <span className="marketplace_form_letter">{letter}</span>
        <div className="marketplace_form_label_text">
          <h3>{title}</h3>
          <p>{hint}</p>
        </div>
      </div>
      <div className="marketplace_form_section_content">{children}</div>
    </section>
  );
}

function MarketplaceReviewRequirement({ formValues, selectedFormats, uploadedFiles, onBack, onEdit, onUpdate, onPublish, onPublished }) {
  const [marketplaceReviewValues, setMarketplaceReviewValues] = useState(formValues);
  const [marketplaceReviewFormats, setMarketplaceReviewFormats] = useState(selectedFormats);
  const [marketplaceEditingSection, setMarketplaceEditingSection] = useState('');
  const [marketplaceEditDraft, setMarketplaceEditDraft] = useState(null);
  const [marketplacePublishConfirmation, setMarketplacePublishConfirmation] = useState(false);
  const [marketplacePublishError, setMarketplacePublishError] = useState('');
  const [marketplaceIsPublishing, setMarketplaceIsPublishing] = useState(false);
  const marketplaceDate = marketplaceReviewValues.requiredBy
    ? new Date(`${marketplaceReviewValues.requiredBy}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : 'Not specified';
  const marketplaceFormats = [marketplaceReviewFormats.doc && 'DOC', marketplaceReviewFormats.pdf && 'PDF'].filter(Boolean).join(' + ') || 'None selected';
  const marketplaceStartInlineEdit = (section) => {
    setMarketplaceEditDraft({ values: marketplaceReviewValues, formats: marketplaceReviewFormats });
    setMarketplaceEditingSection(section);
  };
  const marketplaceUpdateReviewValue = (field, value) => {
    setMarketplacePublishError('');
    setMarketplaceEditDraft((current) => ({ ...current, values: { ...current.values, [field]: value } }));
  };
  const marketplaceUpdateReviewFormats = (formats) => {
    setMarketplacePublishError('');
    setMarketplaceEditDraft((current) => ({ ...current, formats }));
  };
  const marketplaceCancelInlineEdit = () => {
    setMarketplacePublishError('');
    setMarketplaceEditDraft(null);
    setMarketplaceEditingSection('');
  };
  const marketplaceValidateInlineEdit = () => {
    if (!marketplaceEditDraft) return [];
    const errors = [];
    const values = marketplaceEditDraft.values;
    if (marketplaceEditingSection === 'request') {
      if (!values.title.trim()) errors.push('Request title is required.');
      if (!values.description.trim()) errors.push('Scope / Description is required.');
      else if (values.description.trim().length < 20) errors.push('Scope / Description must be at least 20 characters.');
    }
    if (marketplaceEditingSection === 'delivery') {
      if (!values.requiredBy) errors.push('Required By is required.');
      else if (values.requiredBy < Marketplace_FutureDate()) errors.push('Required By must be a future date.');
    }
    if (marketplaceEditingSection === 'formats' && !marketplaceEditDraft.formats.doc && !marketplaceEditDraft.formats.pdf) {
      errors.push('Select at least one delivery format.');
    }
    if (marketplaceEditingSection === 'formats' && Number(values.revisionAttempts) > 2) {
      errors.push('Maximum revisions allowed is 2.');
    }
    return errors;
  };
  const marketplaceSaveInlineEdit = () => {
    if (!marketplaceEditDraft) return;
    const errors = marketplaceValidateInlineEdit();
    if (errors.length) {
      setMarketplacePublishError(errors.join(' '));
      return;
    }
    setMarketplacePublishError('');
    setMarketplaceReviewValues(marketplaceEditDraft.values);
    setMarketplaceReviewFormats(marketplaceEditDraft.formats);
    onUpdate(marketplaceEditDraft.values, marketplaceEditDraft.formats);
    marketplaceCancelInlineEdit();
  };
  const marketplaceConfirmPublish = async () => {
    setMarketplaceIsPublishing(true);
    setMarketplacePublishError('');
    try {
      const publishedRequirement = await onPublish();
      setMarketplacePublishConfirmation(true);
      window.setTimeout(() => onPublished(publishedRequirement?.id), 1400);
    } catch (error) {
      setMarketplacePublishError(error.message || 'Unable to publish the requirement.');
    } finally {
      setMarketplaceIsPublishing(false);
    }
  };

  return (
     <div className="marketplace_review_page">
       {marketplacePublishConfirmation && <div className="marketplace_publish_confirmation" role="status">✓ Requirement published successfully. Redirecting to Advocate Quotes...</div>}
        {marketplacePublishError && <div className="marketplace_form_error" role="alert"><span>{marketplacePublishError}</span><button type="button" aria-label="Dismiss warning" onClick={() => setMarketplacePublishError('')}>×</button></div>}
       <button className="marketplace_form_back" type="button" onClick={onBack}>← Back to form</button>
      <div className="marketplace_review_heading">
        <h1>Review Your Requirement</h1>
        <p>Please verify your requirement before publishing it to the advocate marketplace.</p>
      </div>
       <section className="marketplace_review_card">
         <div className="marketplace_review_card_heading"><span>REQUEST DETAILS</span><button type="button" onClick={() => marketplaceStartInlineEdit('request')}><MarketplaceEditIcon /> Edit</button></div>
         {marketplaceEditingSection === 'request' ? <div className="marketplace_review_inline_fields">
           <input value={marketplaceEditDraft.values.title} onChange={(event) => marketplaceUpdateReviewValue('title', event.target.value)} placeholder="Request title" />
           <textarea value={marketplaceEditDraft.values.description} onChange={(event) => marketplaceUpdateReviewValue('description', event.target.value)} placeholder="Requirement description" />
            <div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit} disabled={Boolean(marketplacePublishError)}>Save changes</button></div>
         </div> : <><h2>{marketplaceReviewValues.title || 'Untitled requirement'}</h2><p>{marketplaceReviewValues.description || 'No description provided.'}</p></>}
      </section>
      <div className="marketplace_review_columns">
        <section className="marketplace_review_card">
            <div className="marketplace_review_card_heading"><span>DELIVERY</span><button type="button" onClick={() => marketplaceStartInlineEdit('delivery')}><MarketplaceEditIcon /> Edit</button></div>
            {marketplaceEditingSection === 'delivery' ? <div className="marketplace_review_inline_fields"><input type="date" value={marketplaceEditDraft.values.requiredBy} onChange={(event) => marketplaceUpdateReviewValue('requiredBy', event.target.value)} /><MarketplaceTimeInput value={marketplaceEditDraft.values.deliveryTime} onChange={(value) => marketplaceUpdateReviewValue('deliveryTime', value)} /><div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit} disabled={Boolean(marketplacePublishError)}>Save changes</button></div></div> : <><div className="marketplace_review_row"><span>Required By</span><b>{marketplaceDate}</b></div><div className="marketplace_review_row"><span>Preferred Delivery</span><b>{Marketplace_FormatTime(marketplaceReviewValues.deliveryTime)}</b></div></>}
        </section>
        <section className="marketplace_review_card">
            <div className="marketplace_review_card_heading"><span>DELIVERABLES &amp; REVISIONS</span><button type="button" onClick={() => marketplaceStartInlineEdit('formats')}><MarketplaceEditIcon /> Edit</button></div>
              {marketplaceEditingSection === 'formats' ? <div className="marketplace_review_inline_choices"><label><input type="checkbox" checked={marketplaceEditDraft.formats.doc} onChange={(event) => marketplaceUpdateReviewFormats({ ...marketplaceEditDraft.formats, doc: event.target.checked })} /> DOC</label><label><input type="checkbox" checked={marketplaceEditDraft.formats.pdf} onChange={(event) => marketplaceUpdateReviewFormats({ ...marketplaceEditDraft.formats, pdf: event.target.checked })} /> PDF</label><label className="marketplace_revision_inline_field"><span>Revision allowance</span><div className="marketplace_number_control"><input type="number" min="1" value={marketplaceEditDraft.values.revisionAttempts} onChange={(event) => marketplaceUpdateReviewValue('revisionAttempts', Math.max(1, Number(event.target.value) || 1))} /><button type="button" aria-label="Increase revision allowance" onClick={() => marketplaceUpdateReviewValue('revisionAttempts', Number(marketplaceEditDraft.values.revisionAttempts) + 1)}>+</button></div></label><div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit} disabled={Boolean(marketplacePublishError)}>Save changes</button></div></div> : <><div className="marketplace_review_row"><span>Formats</span><b>{marketplaceFormats}</b></div><div className="marketplace_review_row"><span>Revision allowance</span><b>{marketplaceReviewValues.revisionAttempts || 1} {Number(marketplaceReviewValues.revisionAttempts || 1) === 1 ? 'Revision' : 'Revisions'}</b></div></>}
        </section>
      </div>
      <section className="marketplace_review_card">
          <div className="marketplace_review_card_heading"><span>ADDITIONAL REQUIREMENTS</span><button type="button" onClick={() => marketplaceStartInlineEdit('notes')}><MarketplaceEditIcon /> Edit</button></div>
          {marketplaceEditingSection === 'notes' ? <div className="marketplace_review_inline_fields"><textarea value={marketplaceEditDraft.values.notes} onChange={(event) => marketplaceUpdateReviewValue('notes', event.target.value)} placeholder="Additional requirements" /><div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit} disabled={Boolean(marketplacePublishError)}>Save changes</button></div></div> : <p>{marketplaceReviewValues.notes || 'No additional requirements provided.'}</p>}
      </section>
      <section className="marketplace_review_card marketplace_review_documents">
          <div className="marketplace_review_card_heading"><span>SUPPORTING DOCUMENTS</span><button type="button" onClick={onEdit}><MarketplaceEditIcon /> Edit</button></div>
        <div className="marketplace_review_file_grid">
          {uploadedFiles.length ? uploadedFiles.map((file, index) => (
            <div key={`${file.name}-${index}`}><b>{file.name.split('.').pop().toUpperCase()}</b><span><strong>{file.name}</strong><small>{Marketplace_FormatFileSize(file.size)}</small></span></div>
          )) : <p>No supporting documents uploaded.</p>}
        </div>
      </section>
      <div className="marketplace_review_notice">ⓘ <span>Once published, your requirement will be visible to eligible advocates who can submit their quotes.</span></div>
       <div className="marketplace_review_footer"><span>Step 2 of 5 · You can edit anything before publishing.</span><div><button type="button" onClick={onEdit} disabled={marketplacePublishConfirmation || marketplaceIsPublishing}>Edit</button><button className="marketplace_review_publish_button" type="button" onClick={marketplaceConfirmPublish} disabled={marketplacePublishConfirmation || marketplaceIsPublishing}>{marketplacePublishConfirmation ? 'Published' : marketplaceIsPublishing ? 'Publishing...' : 'Publish Request'}</button></div></div>
      </div>
    );
}

const Marketplace_DemoPosts = [
  { id: 'demo-post-1', title: 'Commercial Lease Agreement', description: 'Prepare a comprehensive commercial lease agreement covering rent, security deposit and termination.', status: 'completed', created_at: '2026-10-24T10:42:00.000Z' },
  { id: 'demo-post-2', title: 'Legal Notice for Property Dispute', description: 'Draft a legal notice to the opposing party regarding a property dispute.', status: 'revision_requested', created_at: '2026-10-24T09:15:00.000Z' },
  { id: 'demo-post-3', title: 'Employment Agreement Review', description: 'Review an existing employment agreement and flag important changes.', payment_completed: true, work_started: true, created_at: '2026-10-24T08:30:00.000Z' },
  { id: 'demo-post-4', title: 'Consumer Complaint Petition', description: 'Prepare a consumer complaint petition before the District Commission.', status: 'completed', created_at: '2026-10-24T08:02:00.000Z' },
  { id: 'demo-post-5', title: 'Commercial Lease Agreement', description: 'Prepare a comprehensive commercial lease agreement tailored to your requirements.', payment_completed: true, work_started: true, created_at: '2026-10-24T07:48:00.000Z' },
];

const Marketplace_PostRating = (post) => post.rating ?? post.client_rating ?? null;
const Marketplace_FormatMoney = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

function MarketplaceMyPosts({ onBack, onWorkspace, onWallet, initialSearch = '' }) {
  const [marketplacePosts, setMarketplacePosts] = useState([]);
  const [marketplacePostsTab, setMarketplacePostsTab] = useState('posts');
  const [marketplacePostFilter, setMarketplacePostFilter] = useState('all');
  const [marketplacePostSearch, setMarketplacePostSearch] = useState(initialSearch);
  const [marketplaceFromDate, setMarketplaceFromDate] = useState('');
  const [marketplaceToDate, setMarketplaceToDate] = useState('');
  const [marketplaceWalletBalance, setMarketplaceWalletBalance] = useState(0);
  useEffect(() => {
    setMarketplacePostSearch(initialSearch);
  }, [initialSearch]);
  useEffect(() => {
    const tabs = document.querySelectorAll('.marketplace_my_posts_tabs button');
    ['My Posts', 'My Work'].forEach((label, index) => {
      const tab = tabs[index];
      if (!tab) return;
      tab.setAttribute('aria-label', label);
      const count = tab.querySelector('b');
      if (count) tab.firstChild.textContent = `${label} `;
    });
   }, []);
   useEffect(() => {
     Marketplace_Api(`/marketplace/requirements/mine`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => {
        const loadedPosts = Array.isArray(result) ? result : result.value || result.data || [];
         setMarketplacePosts(loadedPosts);
      })
     .catch(() => setMarketplacePosts([]));
     }, []);
   useEffect(() => {
     Marketplace_Api(`/marketplace/wallet`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
       .then(Marketplace_ReadResponse)
       .then((result) => setMarketplaceWalletBalance(Number(result?.credit_balance || 0)))
       .catch(() => setMarketplaceWalletBalance(0));
   }, []);
   useEffect(() => {
     const amount = document.querySelector('.marketplace_my_posts_balance strong');
     if (amount) amount.textContent = Marketplace_FormatMoney(marketplaceWalletBalance);
   }, [marketplaceWalletBalance]);
   useEffect(() => {
    const balance = document.querySelector('.marketplace_my_posts_balance');
    if (!balance) return undefined;
    const handleBalanceKeyDown = (event) => { if (event.key === 'Enter' || event.key === ' ') onWallet(); };
    balance.setAttribute('role', 'button');
    balance.setAttribute('tabindex', '0');
    balance.addEventListener('click', onWallet);
    balance.addEventListener('keydown', handleBalanceKeyDown);
    return () => { balance.removeEventListener('click', onWallet); balance.removeEventListener('keydown', handleBalanceKeyDown); };
  }, [onWallet]);
  useEffect(() => {
    const focusSearch = (event) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        document.querySelector('.marketplace_my_posts_search input')?.focus();
      }
    };
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);
  useEffect(() => {
    const dateInputs = document.querySelectorAll('.marketplace_my_posts_filters input[type="date"]');
    const fromInput = dateInputs[0];
    const toInput = dateInputs[1];
    if (!fromInput || !toInput) return undefined;
    fromInput.value = marketplaceFromDate;
    toInput.value = marketplaceToDate;
    toInput.min = marketplaceFromDate;
    const handleFromChange = (event) => {
      const nextDate = event.target.value;
      setMarketplaceFromDate(nextDate);
      if (marketplaceToDate && marketplaceToDate < nextDate) setMarketplaceToDate('');
    };
    const handleToChange = (event) => setMarketplaceToDate(event.target.value);
    fromInput.addEventListener('change', handleFromChange);
    toInput.addEventListener('change', handleToChange);
    return () => {
      fromInput.removeEventListener('change', handleFromChange);
      toInput.removeEventListener('change', handleToChange);
    };
  }, [marketplaceFromDate, marketplaceToDate]);
   const posts = marketplacePosts.map((post) => {
     const isWork = Boolean(post.is_work || (post.payment_completed && post.work_started));
      const isCancelled = ['cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested'].includes(String(post.status || '').toLowerCase());
      const displayStatus = isCancelled ? 'Cancelled' : post.status === 'completed' || post.status === 'draft_in_review' || post.status === 'revision_submitted' || Number(post.draft_count) > 0 ? 'Draft completed' : post.status === 'revision_requested' ? 'Revision requested' : isWork ? 'Draft in progress' : 'Requirement posted';
     return { ...post, isWork, isCancelled, displayStatus };
  });
  const searchedPosts = posts.filter((post) => `${post.title} ${post.description || ''} ${post.displayStatus}`.toLowerCase().includes(marketplacePostSearch.trim().toLowerCase()));
    const visiblePosts = searchedPosts.filter((post) => {
    const postDate = new Date(post.created_at);
    const postDateKey = Number.isNaN(postDate.getTime()) ? '' : [postDate.getFullYear(), String(postDate.getMonth() + 1).padStart(2, '0'), String(postDate.getDate()).padStart(2, '0')].join('-');
    const matchesDate = (!marketplaceFromDate || postDateKey >= marketplaceFromDate) && (!marketplaceToDate || postDateKey <= marketplaceToDate);
     const matchesStatus = marketplacePostsTab === 'work' ? post.isWork : marketplacePostFilter === 'completed' ? post.displayStatus === 'Draft completed' : marketplacePostFilter === 'revision' ? post.displayStatus === 'Revision requested' : marketplacePostFilter === 'cancelled' ? post.isCancelled : true;
     return matchesDate && matchesStatus;
   });
   useEffect(() => {
     const tableHead = document.querySelector('.marketplace_my_posts_table_head');
     const list = document.querySelector('.marketplace_my_posts_list');
     if (!tableHead || !list) return undefined;
     if (!tableHead.querySelector('[data-marketplace-rating-column]')) {
       const ratingHead = document.createElement('span');
       ratingHead.className = 'marketplace_post_rating_heading';
       ratingHead.dataset.marketplaceRatingColumn = 'true';
       ratingHead.textContent = 'RATING';
       tableHead.appendChild(ratingHead);
     }
     list.querySelectorAll('article').forEach((article, index) => {
       const post = visiblePosts[index];
       let ratingCell = article.querySelector('[data-marketplace-rating-cell]');
       if (!ratingCell) {
         ratingCell = document.createElement('div');
         ratingCell.className = 'marketplace_post_rating';
         ratingCell.dataset.marketplaceRatingCell = 'true';
         article.appendChild(ratingCell);
       }
       ratingCell.replaceChildren();
       const rating = Number(Marketplace_PostRating(post));
       if (Number.isFinite(rating) && rating > 0) {
         const value = document.createElement('span');
         value.className = 'marketplace_post_rating_value';
          const stars = document.createElement('span');
          stars.className = 'marketplace_post_rating_stars';
          const filledStars = Math.round(Math.min(5, Math.max(0, rating)));
          stars.setAttribute('aria-label', `${rating.toFixed(1)} out of 5 stars`);
          for (let starIndex = 0; starIndex < 5; starIndex += 1) {
            const star = document.createElement('span');
            star.className = `marketplace_post_rating_star${starIndex < filledStars ? ' is-filled' : ''}`;
            star.textContent = starIndex < filledStars ? '★' : '☆';
            stars.appendChild(star);
          }
          value.append(stars, document.createTextNode(` ${rating.toFixed(1)}`));
         ratingCell.appendChild(value);
       } else {
         const empty = document.createElement('span');
         empty.className = 'marketplace_post_rating_empty';
         empty.textContent = 'Not rated';
         ratingCell.appendChild(empty);
       }
     });
     return undefined;
   }, [visiblePosts, marketplacePostsTab]);
   const completedCount = posts.filter((post) => post.displayStatus === 'Draft completed').length;
   const revisionCount = posts.filter((post) => post.displayStatus === 'Revision requested').length;
  return <div className="marketplace_my_posts"><button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to Marketplace</button><div className="marketplace_my_posts_heading"><div><h1>My Posts</h1><p>Track the drafting requests you’ve posted to the Legal Marketplace.</p></div><div className="marketplace_my_posts_actions"><label className="marketplace_my_posts_search"><span>⌕</span><input value={marketplacePostSearch} onChange={(event) => setMarketplacePostSearch(event.target.value)} placeholder="Search posts..." /><kbd>⌘K</kbd></label><div className="marketplace_my_posts_balance">▣ <strong>₹12,500.00</strong></div><button type="button" onClick={() => onWorkspace()}>+ &nbsp; Post a requirement</button></div></div><div className="marketplace_my_posts_stats"><div><span>▣</span><small>Total posts</small><strong>{posts.length}</strong></div><div><span>✓</span><small>Draft completed</small><strong>{completedCount}</strong></div><div><span>◴</span><small>Revision requested</small><strong>{revisionCount}</strong></div></div><div className="marketplace_my_posts_filterbar"><div className="marketplace_my_posts_tabs"><button className={marketplacePostsTab === 'posts' ? 'active' : ''} type="button" onClick={() => setMarketplacePostsTab('posts')}>Posts <b>{posts.length}</b></button><button className={marketplacePostsTab === 'work' ? 'active' : ''} type="button" onClick={() => setMarketplacePostsTab('work')}>Work <b>{posts.filter((post) => post.isWork).length}</b></button></div><div className="marketplace_my_posts_filters"><span>Published</span><label>From <input type="date" /></label><span>→</span><label>To <input type="date" /></label></div></div>{marketplacePostsTab === 'posts' && <div className="marketplace_my_posts_subfilters"><button className={marketplacePostFilter === 'all' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('all')}>All posts <b>{posts.length}</b></button><button className={marketplacePostFilter === 'completed' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('completed')}>Completed <b>{completedCount}</b></button><button className={marketplacePostFilter === 'revision' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('revision')}>Needs revision <b>{revisionCount}</b></button></div>}<div className="marketplace_my_posts_table_head"><span>REQUIREMENT</span><span>DOCUMENT</span><span>PUBLISHED</span><span>STATUS</span><span>ACTION</span></div><div className="marketplace_my_posts_list">{visiblePosts.length ? visiblePosts.map((post) => <article key={post.id}><div className="marketplace_post_requirement"><small>REQUIREMENT</small><h2>{post.title}</h2><p>{post.description || 'No description provided.'}</p></div><div className="marketplace_post_document"><b>▧</b><span>{post.title}<small>PDF</small></span></div><div className="marketplace_post_date"><strong>{new Date(post.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</strong><small>{new Date(post.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div><mark className={post.displayStatus === 'Draft completed' ? 'completed' : post.displayStatus === 'Revision requested' ? 'revision' : 'progress'}><i />{post.displayStatus}</mark><button type="button" onClick={() => onWorkspace(post)}>View status ↗</button></article>) : <div className="marketplace_quotes_empty"><strong>{marketplacePostsTab === 'work' ? 'No active work yet' : 'No posts found'}</strong><p>{marketplacePostsTab === 'work' ? 'Work appears after payment is completed and the advocate starts working.' : 'Publish a draft request to see it here.'}</p></div>}</div><small className="marketplace_my_posts_count">Showing {visiblePosts.length} of {posts.length} posts</small></div>;
}

function MarketplaceWallet({ onBack }) {
  const [marketplaceWallet, setMarketplaceWallet] = useState({ credit_balance: 0, withdrawn_total: 0, withdrawals: [] });
  const [marketplaceWalletError, setMarketplaceWalletError] = useState('');
  const [marketplaceWithdrawalPending, setMarketplaceWithdrawalPending] = useState(false);
  const [marketplaceWithdrawalConfirming, setMarketplaceWithdrawalConfirming] = useState(false);
  const [marketplaceWithdrawalError, setMarketplaceWithdrawalError] = useState('');
  const loadMarketplaceWallet = () => {
    Marketplace_Api(`/marketplace/wallet`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(async (response) => {
        const result = await Marketplace_ReadResponse(response);
        if (!response.ok) throw new Error(result.message || 'Unable to load wallet history.');
        setMarketplaceWallet(result);
      })
      .catch((error) => setMarketplaceWalletError(error.message));
  };
  useEffect(() => {
    loadMarketplaceWallet();
  }, []);
  const withdrawMarketplaceWallet = async () => {
    setMarketplaceWithdrawalPending(true);
    setMarketplaceWithdrawalError('');
    try {
      const response = await Marketplace_Api(`/marketplace/wallet/withdraw`, { method: 'POST', headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true }) });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to withdraw wallet balance.');
      setMarketplaceWithdrawalConfirming(false);
      loadMarketplaceWallet();
    } catch (error) {
      setMarketplaceWithdrawalError(error.message);
    } finally {
      setMarketplaceWithdrawalPending(false);
    }
  };
  const marketplaceFormatMoney = (amount) => `₹${Number(amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const marketplaceFormatDate = (value) => {
    const date = new Date(value);
    return { date: date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }), time: date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) };
  };
  return <div className="marketplace_wallet_page">
    <button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to My Posts</button>
    <h1>Wallet</h1>
    <p className="marketplace_wallet_subtitle">Your wallet credit and the withdrawals you've made.</p>
     {marketplaceWalletError && <div className="marketplace_upload_error" role="alert">{marketplaceWalletError}</div>}
     {marketplaceWithdrawalError && <div className="marketplace_upload_error" role="alert">{marketplaceWithdrawalError}</div>}
     <div className="marketplace_wallet_summary"><article><span>Credit balance</span><strong>{marketplaceFormatMoney(marketplaceWallet.credit_balance)}</strong><small>Available marketplace credit</small><button type="button" disabled={marketplaceWithdrawalPending || Number(marketplaceWallet.credit_balance) <= 0} onClick={() => setMarketplaceWithdrawalConfirming(true)}>{marketplaceWithdrawalPending ? 'Processing...' : 'Withdraw full balance'}</button></article><article><span>Withdrawn amount</span><strong>{marketplaceFormatMoney(marketplaceWallet.withdrawn_total)}</strong><small>Total across completed withdrawals</small></article></div>
     {marketplaceWithdrawalConfirming && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_wallet_withdrawal_confirm" role="dialog" aria-modal="true" aria-labelledby="marketplace_wallet_withdrawal_title"><h2 id="marketplace_wallet_withdrawal_title">Withdraw full balance?</h2><p>₹{Number(marketplaceWallet.credit_balance || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} will be transferred to your configured advocate account.</p><div><button type="button" onClick={() => setMarketplaceWithdrawalConfirming(false)} disabled={marketplaceWithdrawalPending}>Cancel</button><button type="button" onClick={withdrawMarketplaceWallet} disabled={marketplaceWithdrawalPending}>{marketplaceWithdrawalPending ? 'Processing...' : 'Confirm withdrawal'}</button></div></div></div>}
     <h2>Withdrawal history</h2>
    <div className="marketplace_wallet_table"><div className="marketplace_wallet_table_head"><span>REFERENCE</span><span>AMOUNT</span><span>DATE</span><span>STATUS</span></div>{marketplaceWallet.withdrawals.length ? marketplaceWallet.withdrawals.map((withdrawal) => { const formattedDate = marketplaceFormatDate(withdrawal.date); return <div className="marketplace_wallet_row" key={withdrawal.reference}><div><b>{withdrawal.reference}</b><small>{withdrawal.method}</small></div><strong>{marketplaceFormatMoney(withdrawal.amount)}</strong><div><b>{formattedDate.date}</b><small>{formattedDate.time}</small></div><span className={`marketplace_wallet_status marketplace_wallet_status_${withdrawal.status.toLowerCase()}`}>{withdrawal.status}</span></div>; }) : <div className="marketplace_wallet_empty">No withdrawal history is available yet.</div>}</div>
  </div>;
}

function MarketplacePostDetails({ post, onBack, onViewRevision, onTrack, remainingRevisions = 0 }) {
  const [marketplaceDetailsTab, setMarketplaceDetailsTab] = useState('comments');
  const [marketplaceComment, setMarketplaceComment] = useState('');
  const [marketplacePreviewDocument, setMarketplacePreviewDocument] = useState(null);
  const [marketplaceSubmittedDrafts, setMarketplaceSubmittedDrafts] = useState(() => post.drafts || []);
  const [marketplaceComments, setMarketplaceComments] = useState(() => Marketplace_ReadLocalMessages(post.id));
  const marketplaceCanSendComment = Marketplace_CurrentUserRole() !== 'advocate';
  const hasSubmittedDraft = marketplaceSubmittedDrafts.length > 0;
  const marketplaceOpenDocumentPreview = () => {
    const latestDraft = marketplaceSubmittedDrafts[marketplaceSubmittedDrafts.length - 1];
    const draftFile = latestDraft && (Marketplace_DraftFileForFormat(latestDraft, 'pdf') || Marketplace_DraftFileForFormat(latestDraft, 'docx') || latestDraft);
    if (draftFile) {
      setMarketplacePreviewDocument({ ...draftFile, name: draftFile.file_name || draftFile.name || `${post.title || 'Legal Draft'}.pdf`, url: Marketplace_DraftSource(draftFile) });
    }
  };

  useEffect(() => {
    if (!Number.isInteger(Number(post.id))) return;
    Marketplace_Api(`/marketplace/requirements/${post.id}/messages`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => {
        const serverMessages = Array.isArray(result) ? result.map((item) => ({ ...item, text: item.message, time: item.status === 'seen' ? 'Seen' : 'Waiting' })) : [];
        const localMessages = Marketplace_ReadLocalMessages(post.id);
        const mergedMessages = [...serverMessages, ...localMessages].filter((item, index, all) => all.findIndex((candidate) => String(candidate.id) === String(item.id)) === index);
        setMarketplaceComments(mergedMessages);
      })
      .catch(() => {});
  }, [post.id]);
  useEffect(() => {
    if (!Number.isInteger(Number(post.id))) return;
    Marketplace_Api(`/marketplace/requirements/${post.id}/drafts`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMarketplaceSubmittedDrafts(Array.isArray(result) ? result : []))
      .catch(() => setMarketplaceSubmittedDrafts([]));
  }, [post.id]);

  const marketplaceSendComment = () => {
    if (!marketplaceCanSendComment) return;
    const text = marketplaceComment.trim();
    if (!text) return;
    const optimisticId = `pending-${Date.now()}`;
    const localMessage = { id: optimisticId, text, message: text, status: 'sent', time: 'Sent', created_at: new Date().toISOString() };
    setMarketplaceComments((current) => [...current, localMessage]);
    const isDemoPost = !Number.isInteger(Number(post.id));
    if (isDemoPost) Marketplace_SaveLocalMessage(post.id, localMessage);
    setMarketplaceComment('');
    if (!Number.isInteger(Number(post.id))) return;
    Marketplace_Api(`/marketplace/requirements/${post.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
      body: JSON.stringify({ message: text }),
    }).then(Marketplace_ReadResponse).then((result) => {
      if (result?.id) {
        const savedMessage = { ...result, text: result.message, time: 'Waiting' };
        setMarketplaceComments((current) => current.map((item) => item.id === optimisticId ? savedMessage : item));
      }
    }).catch(() => { if (!isDemoPost) setMarketplaceComments((current) => current.filter((item) => item.id !== optimisticId)); });
  };

  return <div className="marketplace_post_details">
    <button className="marketplace_post_details_back" type="button" onClick={onBack}>← <span>Post Details</span></button>
    <main className="marketplace_post_details_content">
      <h1>{post.title}</h1>
      <p>{post.description || 'Prepare a comprehensive legal draft tailored to your requirements.'}</p>
       <button className="marketplace_post_preview" type="button" onClick={marketplaceOpenDocumentPreview} disabled={!hasSubmittedDraft} title={hasSubmittedDraft ? 'Preview completed draft' : 'No completed draft is available'}>Preview</button>
       <MarketplaceTabs className="marketplace_post_details_tabs" active={marketplaceDetailsTab} onChange={setMarketplaceDetailsTab} items={[{ value: 'comments', label: 'Comments' }, { value: 'revisions', label: `Revisions (${remainingRevisions})` }]} />
       {marketplaceDetailsTab === 'comments' ? <>
        <div className="marketplace_post_comments">{marketplaceComments.map((comment) => <div className="marketplace_post_comment" key={comment.id}><span>{comment.text}</span><small className={`marketplace_post_comment_status marketplace_post_comment_status_${comment.status || 'waiting'}`}><b>{comment.status === 'seen' ? '✓✓' : comment.status === 'sent' ? '✓' : '…'}</b>{comment.status === 'seen' ? 'Seen' : comment.status === 'sent' ? 'Sent' : 'Waiting'}</small></div>)}</div>
         {marketplaceCanSendComment && <div className="marketplace_post_comment_form"><textarea value={marketplaceComment} onChange={(event) => setMarketplaceComment(event.target.value)} placeholder="Add a Comment.." aria-label="Add a comment" /><button type="button" onClick={marketplaceSendComment}>Send</button></div>}
        </> : <div className="marketplace_post_revisions"><p>{hasSubmittedDraft ? <>Your draft is currently under review. Your first<br />revision has been completed.</> : 'No draft has been submitted yet.'}</p><div><button type="button" onClick={onViewRevision} disabled={!hasSubmittedDraft}>View Revision</button><button type="button" onClick={onTrack}>Track Your Draft</button></div></div>}
     </main>
     {marketplacePreviewDocument && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplacePreviewDocument(null)}><div className="marketplace_preview_modal marketplace_document_preview" role="dialog" aria-modal="true" aria-labelledby="marketplace_post_document_preview_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplacePreviewDocument(null)}>×</button><h2 id="marketplace_post_document_preview_title">{marketplacePreviewDocument.name || 'Document preview'}</h2>{(marketplacePreviewDocument.url || marketplacePreviewDocument.dataUrl) ? <iframe title={marketplacePreviewDocument.name || 'Document preview'} src={marketplacePreviewDocument.url || marketplacePreviewDocument.dataUrl} /> : <div className="marketplace_document_preview_fallback"><p>Preview is ready for this document, but the document content is not available in the current session.</p><strong>{marketplacePreviewDocument.name || 'Uploaded document'}</strong></div>}</div></div>}
   </div>;
}

function MarketplaceDraftInReview({ post, onBack, onCompleteDraft, onRequestRevision, onCancelOrder, remainingRevisions = 2, initialTab = 'preview', isAdvocate = false }) {
  const files = (post.files || post.fileMetadata || []).map((file) => typeof file === 'string' ? { name: file } : file);
  const isDraftAccepted = Marketplace_IsDraftAccepted(post.status);
  const [marketplaceReviewDrafts, setMarketplaceReviewDrafts] = useState(() => Marketplace_MergeDrafts(post.drafts || [], Marketplace_ReadLocalDrafts(post.id)));
   const completedDraft = marketplaceReviewDrafts.slice(-1)[0] || null;
   const completedDraftRevealRatio = Number(completedDraft?.revision_number || 1) > 1 ? 0.75 : 0.5;
   const revisionData = Marketplace_RevisionData(post);
    const marketplaceRevisionTimerActive = !completedDraft && !['revision_submitted', 'full_draft_completed', 'completed'].includes(String(post.status || '').toLowerCase());
  const [marketplaceReviewTab, setMarketplaceReviewTab] = useState('preview');
  const [marketplaceDocumentPreview, setMarketplaceDocumentPreview] = useState(null);
  const [marketplaceCancelConfirmationOpen, setMarketplaceCancelConfirmationOpen] = useState(false);
  const [, setMarketplaceClock] = useState(Date.now());
  useEffect(() => {
    if (!post.revision_requested_at) return undefined;
    const timer = window.setInterval(() => setMarketplaceClock(Date.now()), 60000);
    return () => window.clearInterval(timer);
  }, [post.revision_requested_at]);
  const revisionRequestedAt = post.revision_requested_at ? new Date(post.revision_requested_at).getTime() : 0;
  const latestSubmittedAt = marketplaceReviewDrafts.length ? new Date(marketplaceReviewDrafts[marketplaceReviewDrafts.length - 1].created_at || 0).getTime() : 0;
  const marketplaceCancelEligible = !isAdvocate && Number(post.revision_count) > 0 && revisionRequestedAt > 0 && latestSubmittedAt <= revisionRequestedAt && Date.now() - revisionRequestedAt >= 24 * 60 * 60 * 1000;
   const latestSubmittedRevision = marketplaceReviewDrafts.reduce((latest, draft, index) => Math.max(latest, Number(draft.revision_number) || index + 1), 0);
   const marketplaceRevisionPending = Number(post.revision_count || 0) > 0 && latestSubmittedRevision <= Number(post.revision_count || 0);
   const marketplaceRemainingRevisionCount = Number.isFinite(Number(post.revision_attempts))
     ? Math.max(0, Number(post.revision_attempts) - Number(post.revision_count || 0))
     : remainingRevisions;
  useEffect(() => {
    if (!Number.isInteger(Number(post.id))) return undefined;
     Marketplace_Api(`/marketplace/requirements/${post.id}/drafts`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMarketplaceReviewDrafts(Marketplace_MergeDrafts(Array.isArray(result) ? result : [], Marketplace_ReadLocalDrafts(post.id))))
      .catch(() => {});
    return undefined;
  }, [post.id, post.revision_count, post.drafts]);
  const marketplaceOpenDocumentPreview = (file) => {
    const documentFile = typeof file === 'string' ? { name: file } : file;
     const source = Marketplace_DraftSource(documentFile);
     setMarketplaceDocumentPreview({ ...documentFile, name: documentFile.name || documentFile.file_name, dataUrl: source });
  };
   const completedDraftPdfSource = Marketplace_DraftPdfSource(completedDraft);
     const requestedDraftFormats = Marketplace_RequestedDraftFormats(post.formats || post.requirement?.formats);
     const completedDraftPreviewFile = Marketplace_DraftFileForFormat(completedDraft, requestedDraftFormats.pdf ? 'pdf' : 'docx') || completedDraft;
     const completedDraftSource = Marketplace_DraftSource(completedDraftPreviewFile) || completedDraftPdfSource;
     const completedDraftName = completedDraftPreviewFile?.file_name || completedDraftPreviewFile?.name || 'Completed advocate draft';
      const completedDraftIsDocx = Marketplace_IsDocxSource(completedDraftSource, completedDraftName, completedDraftPreviewFile?.file_type || completedDraftPreviewFile?.fileType);
      const completedDraftIsPdf = !completedDraftIsDocx && (Boolean(completedDraftSource) || Marketplace_IsDocumentPreviewSource(completedDraftSource, completedDraftName));
    useEffect(() => {
      if (!completedDraftIsPdf || !completedDraftSource) return undefined;
      let cancelled = false;
      const renderPdfPreview = async () => {
        await new Promise((resolve) => window.requestAnimationFrame(resolve));
        const frame = document.querySelector('.marketplace_limited_draft_preview iframe.marketplace_staged_draft_document');
        const preview = frame?.parentElement;
        if (!frame || !preview) return;
        try {
          const response = await fetch(completedDraftSource);
          const bytes = new Uint8Array(await response.arrayBuffer());
          const pdf = await pdfjsLib.getDocument({ data: bytes, disableWorker: true, useWorkerFetch: false, isEvalSupported: false }).promise;
          if (cancelled) return;
          const documentNode = document.createElement('div');
          documentNode.className = 'marketplace_rendered_pdf_document';
          const width = Math.max(320, preview.clientWidth - 22);
          for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
            const page = await pdf.getPage(pageNumber);
            const baseViewport = page.getViewport({ scale: 1 });
            const viewport = page.getViewport({ scale: width / baseViewport.width });
            const pageCanvas = document.createElement('canvas');
            pageCanvas.width = viewport.width;
            pageCanvas.height = viewport.height;
            pageCanvas.className = 'marketplace_rendered_pdf_page';
            documentNode.appendChild(pageCanvas);
            await page.render({ canvasContext: pageCanvas.getContext('2d'), viewport }).promise;
          }
           const documentHeight = Array.from(documentNode.children).reduce((height, pageCanvas) => height + pageCanvas.height, 0);
           const blurOverlay = document.createElement('div');
           blurOverlay.className = 'marketplace_rendered_pdf_blur';
           blurOverlay.style.top = `${documentHeight * completedDraftRevealRatio}px`;
           blurOverlay.style.height = `${Math.max(0, documentHeight * (1 - completedDraftRevealRatio))}px`;
           documentNode.appendChild(blurOverlay);
           if (!cancelled) frame.replaceWith(documentNode);
        } catch (error) {
          if (!cancelled) return;
        }
      };
      renderPdfPreview();
      return () => { cancelled = true; };
      }, [completedDraftIsPdf, completedDraftSource, completedDraftRevealRatio, marketplaceReviewTab]);
    return <div className="marketplace_draft_review_page">
    <button className="marketplace_payment_back" type="button" onClick={onBack}>← Back</button>
    <div className="marketplace_draft_review_layout">
      <main>
        <h1>Draft In Review</h1>
        <small className="marketplace_draft_review_meta">◷ Under Review · 2 days ago</small>
           <p className="marketplace_draft_review_intro">Your advocate has completed and submitted this draft. Review the preview below, inspect the uploaded document, and accept it or request a revision.</p><div className="marketplace_draft_completed_notice" role="status"><strong>Advocate completed draft</strong><span>The completed draft is ready for your review.</span></div>{revisionData.reason && <div className="marketplace_revision_reason marketplace_active_revision"><b>Active revision reason</b><span>{revisionData.reason}</span>{marketplaceRevisionTimerActive && revisionData.deadline_at && <MarketplaceRevisionCountdown deadlineAt={revisionData.deadline_at} />}</div>}
        <MarketplaceTabs className="marketplace_draft_review_tabs" active={marketplaceReviewTab} onChange={setMarketplaceReviewTab} items={[{ value: 'preview', label: '▧ Draft Preview' }, { value: 'documents', label: '↗ Uploaded Documents' }]} />
             {marketplaceReviewTab === 'preview' ? <section className="marketplace_draft_preview_card"><h2>{completedDraftSource ? 'Advocate Completed Draft' : 'Preview Sample'}</h2>{completedDraftSource ? <article className="marketplace_submitted_draft_preview">{completedDraftIsPdf || completedDraftIsDocx ? <div className="marketplace_limited_draft_preview">
                 {completedDraftIsPdf ? <iframe className="marketplace_staged_draft_document" title={`${completedDraftName} preview`} src={`${completedDraftSource}#toolbar=0&navpanes=0&scrollbar=0`} /> : <MarketplaceDocxPreview className="marketplace_staged_draft_document" source={completedDraftSource} name={`${completedDraftName} preview`} revealRatio={completedDraftRevealRatio} />}
            </div> : <><p>{completedDraftName} was completed by the advocate.</p></>}<div className="marketplace_draft_downloads">{requestedDraftFormats.pdf && <MarketplaceDraftDownload draft={completedDraft} format="pdf" label="PDF" />}{requestedDraftFormats.docx && <MarketplaceDraftDownload draft={completedDraft} format="docx" label="DOCX" />}</div></article> : <article><h3>IN THE HON’BLE HIGH COURT OF MADRAS</h3><h4>BAIL APPLICATION</h4><p>Crl. M.P. No. ____ of 2026<br />In the matter of:<br />Mr. A. Kumar<br />... Petitioner / Accused<br />Versus<br />The State represented by the Inspector of Police, Chennai<br />... Respondent / Prosecution<br /><b>BAIL APPLICATION</b><br />The Petitioner respectfully submits as follows:<br />1. The Petitioner is the accused in Crime No. ____ of 2026, registered at the ______ Police Station, for the alleged offences under Sections ______ of the applicable law.<br />2. The Petitioner submits that he is innocent and has been falsely implic...</p><small>(This is a sample preview. Full Draft will be available after completion)</small></article>}</section> : <section className="marketplace_uploaded_documents marketplace_uploaded_documents_tab"><h2>Uploaded Documents</h2>{(marketplaceReviewDrafts.length ? marketplaceReviewDrafts : files).map((file, index) => <div key={`${typeof file === 'string' ? file : file.file_name || file.name}-${index}`}><b>{String(typeof file === 'string' ? file : file.file_name || file.name).toUpperCase().endsWith('.PDF') ? 'PDF' : 'DOCX'}</b><span><strong>{typeof file === 'string' ? file : file.file_name || file.name}</strong><small>{file.size ? `${Math.round(file.size / 1024)} KB` : 'Uploaded'} · Uploaded</small></span><button type="button" onClick={() => marketplaceOpenDocumentPreview(typeof file === 'string' ? file : file)}>Preview</button>{typeof file !== 'string' && <>{requestedDraftFormats.pdf && <MarketplaceDraftDownload draft={file} format="pdf" label="PDF" />}{requestedDraftFormats.docx && <MarketplaceDraftDownload draft={file} format="docx" label="DOCX" />}</>}</div>)}</section>}
             <div className="marketplace_draft_review_actions"><button className="marketplace_draft_complete_button" type="button" onClick={onCompleteDraft} disabled={isAdvocate}>{isDraftAccepted ? 'View Full Draft' : 'Complete Full Draft'}</button><button className="marketplace_draft_revision_button" type="button" onClick={onRequestRevision} disabled={isAdvocate || isDraftAccepted || !completedDraft || marketplaceRemainingRevisionCount <= 0 || marketplaceRevisionPending}>Request Revision ({marketplaceRemainingRevisionCount})</button>{marketplaceCancelEligible && <button className="marketplace_draft_cancel_button" type="button" onClick={() => setMarketplaceCancelConfirmationOpen(true)}>Cancel Order</button>}</div>
      </main>
      <aside className="marketplace_draft_request_card"><h2>▣ &nbsp; Draft Request Details</h2><small>Commercial &amp; Corporate Law</small><div><span>Case Title<b>{post.title || 'Bail Application'}</b></span><span>Requester<b>Rohan</b></span><span>Document Type<b>Legal Draft</b></span><span>Posted On<b>12 May 2026</b></span><span>Estimated Delivery<b>2 Days</b></span></div></aside>
    </div>
        {marketplaceDocumentPreview && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplaceDocumentPreview(null)}><div className="marketplace_preview_modal marketplace_document_preview" role="dialog" aria-modal="true" aria-labelledby="marketplace_review_document_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceDocumentPreview(null)}>×</button><h2 id="marketplace_review_document_title">{marketplaceDocumentPreview.name || 'Document preview'}</h2>{(marketplaceDocumentPreview.url || marketplaceDocumentPreview.dataUrl) ? Marketplace_IsDocxSource(marketplaceDocumentPreview.url || marketplaceDocumentPreview.dataUrl, marketplaceDocumentPreview.name, marketplaceDocumentPreview.file_type || marketplaceDocumentPreview.fileType) ? <MarketplaceDocxPreview source={marketplaceDocumentPreview.url || marketplaceDocumentPreview.dataUrl} name={marketplaceDocumentPreview.name} revealRatio={0.5} /> : <div className="marketplace_document_preview_limited"><iframe className="marketplace_blurred_draft_frame" title={`${marketplaceDocumentPreview.name || 'Document preview'} blurred preview`} src={`${marketplaceDocumentPreview.url || marketplaceDocumentPreview.dataUrl}#toolbar=0&navpanes=0&scrollbar=0`} /><iframe className="marketplace_readable_draft_slice" title={`${marketplaceDocumentPreview.name || 'Document preview'} readable preview`} src={`${marketplaceDocumentPreview.url || marketplaceDocumentPreview.dataUrl}#toolbar=0&navpanes=0&scrollbar=0`} /></div> : <div className="marketplace_document_preview_fallback"><p>Preview is ready for this document, but its file content is not available in the current session.</p><strong>{marketplaceDocumentPreview.name || 'Uploaded document'}</strong></div>}</div></div>}
       {marketplaceCancelConfirmationOpen && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_cancel_confirmation" role="dialog" aria-modal="true" aria-labelledby="marketplace_cancel_order_title"><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceCancelConfirmationOpen(false)}>×</button><h2 id="marketplace_cancel_order_title">Cancel Order?</h2><p>Are you sure you want to cancel this order? The advocate has not responded to your revision request within 24 hours. Once cancelled, this action cannot be undone.</p><div><button type="button" onClick={() => setMarketplaceCancelConfirmationOpen(false)}>Keep Order</button><button type="button" onClick={() => { setMarketplaceCancelConfirmationOpen(false); onCancelOrder(); }}>Confirm Cancellation</button></div></div></div>}
  </div>;
}

function MarketplaceFinalDraft({ post, onBack, onAsk, onDownload }) {
  const [marketplaceCompletedDraft, setMarketplaceCompletedDraft] = useState(() => (post.drafts || []).slice(-1)[0] || null);
  const [marketplaceRefundOpen, setMarketplaceRefundOpen] = useState(false);
   const [marketplaceRefundReason, setMarketplaceRefundReason] = useState('');
   const [marketplaceRefundComments, setMarketplaceRefundComments] = useState('');
    const [marketplaceRefundConfirmed, setMarketplaceRefundConfirmed] = useState(false);
    const [marketplaceRefundSubmitted, setMarketplaceRefundSubmitted] = useState(() => localStorage.getItem(`marketplaceRefundRequested:${post.id || 'demo-final-draft'}`) === 'true');
     const [marketplaceDownloadConfirmationOpen, setMarketplaceDownloadConfirmationOpen] = useState(false);
     const [marketplacePendingDownloadFormat, setMarketplacePendingDownloadFormat] = useState(null);
    const [marketplaceDownloadAccepted, setMarketplaceDownloadAccepted] = useState(() => localStorage.getItem(`marketplaceDownloadAccepted:${post.id || 'demo-final-draft'}`) === 'true');
   const [marketplaceFinalDraftPreviewOpen, setMarketplaceFinalDraftPreviewOpen] = useState(false);
  const [marketplaceRatingOpen, setMarketplaceRatingOpen] = useState(false);
   const [marketplaceRating, setMarketplaceRating] = useState(0);
   const [marketplaceRatingComment, setMarketplaceRatingComment] = useState('');
   const marketplaceAdvocateId = post.assigned_advocate_user_id || post.advocate_user_id || post.advocate_id;
   const marketplaceAdvocateName = post.advocate_name || post.advocateName || 'Assigned advocate';
   const requestedDraftFormats = Marketplace_RequestedDraftFormats(post.formats || post.requirement?.formats);
  useEffect(() => {
    if (!Number.isInteger(Number(post.id))) return undefined;
    Marketplace_Api(`/marketplace/requirements/${post.id}/drafts`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => {
        const drafts = Array.isArray(result) ? result : [];
        if (drafts.length) setMarketplaceCompletedDraft(drafts[drafts.length - 1]);
      })
      .catch(() => {});
    return undefined;
  }, [post.id]);
   const marketplaceDownloadCompletedDraft = (format = null) => {
     const draft = marketplaceCompletedDraft || {};
     const requestedFiles = (format ? [format] : ['pdf', 'docx'].filter((item) => requestedDraftFormats[item])).map((item) => Marketplace_DraftFileForFormat(draft, item)).filter(Boolean);
     if (requestedFiles.length) {
       requestedFiles.forEach((file) => {
         const source = Marketplace_DraftSource(file);
         if (!source) return;
         const link = document.createElement('a');
         link.href = source;
         link.download = file.file_name;
         document.body.appendChild(link);
         link.click();
         link.remove();
       });
       return;
     }
     if (onDownload) { onDownload(); return; }
    const safeTitle = (post.title || 'Completed Legal Draft').replace(/[<>:"/\\|?*]+/g, '').trim() || 'Completed Legal Draft';
    const html = `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title></head><body><h1>${safeTitle}</h1><p>Completed draft submitted by the advocate.</p><p>This download contains the completed draft record. Open the Uploaded Documents tab for the original file when available.</p></body></html>`;
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    link.download = `${safeTitle}.html`;
    document.body.appendChild(link);
    link.click();
    link.remove();
     URL.revokeObjectURL(link.href);
   };
   const marketplaceDownloadFileAndRate = (format = null) => {
      marketplaceDownloadCompletedDraft(format);
     setMarketplaceRatingOpen(true);
   };
     const marketplaceDownloadAndRate = (format = null) => {
       if (marketplaceDownloadAccepted) {
         marketplaceDownloadFileAndRate(format);
         return;
       }
       setMarketplacePendingDownloadFormat(format);
       setMarketplaceDownloadConfirmationOpen(true);
    };
    const marketplaceConfirmDownload = async () => {
      if (Number.isInteger(Number(post.id)) && !Marketplace_IsDraftAccepted(post.status)) {
        try {
          const response = await Marketplace_Api(`/marketplace/requirements/${post.id}/payment/decision`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` },
            body: JSON.stringify({ decision: 'approved' }),
          });
          const result = await Marketplace_ReadResponse(response);
          if (!response.ok) throw new Error(result.message || 'Unable to confirm the final draft.');
        } catch (error) {
          Marketplace_EmitToast('error', error.message);
          return;
        }
      }
      setMarketplaceDownloadAccepted(true);
      localStorage.setItem(`marketplaceDownloadAccepted:${post.id || 'demo-final-draft'}`, 'true');
       setMarketplaceDownloadConfirmationOpen(false);
       const format = marketplacePendingDownloadFormat;
       setMarketplacePendingDownloadFormat(null);
       marketplaceDownloadFileAndRate(format);
    };
   const marketplaceSubmitRating = async () => {
     if (!marketplaceRating) return;
     if (!Number.isInteger(Number(marketplaceAdvocateId))) {
       Marketplace_EmitToast('error', 'The assigned advocate is not available for rating.');
       return;
     }
     try {
       const response = await Marketplace_Api(`/auth/submit-review`, {
         method: 'POST',
         headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` },
          body: JSON.stringify({
            lawyer_id: Number(marketplaceAdvocateId),
            requirement_id: Number.isInteger(Number(post.id)) ? Number(post.id) : null,
            reviewer_name: Marketplace_CurrentUserName(),
           review_text: marketplaceRatingComment.trim() || 'Rated completed draft.',
           rating: marketplaceRating,
         }),
       });
       const result = await Marketplace_ReadResponse(response);
       if (!response.ok) throw new Error(result.error || result.message || 'Unable to submit the rating.');
       setMarketplaceRatingOpen(false);
       Marketplace_EmitToast('success', 'Your rating was submitted to the assigned advocate.');
     } catch (error) {
       Marketplace_EmitToast('error', error.message);
     }
   };
  useEffect(() => {
    if (!marketplaceRefundOpen || marketplaceRefundSubmitted) return undefined;
    const handleRefundSubmit = async (event) => {
      const submitButton = event.target.closest('.marketplace_refund_submit');
      if (!submitButton || submitButton.disabled) return;
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      try {
        const response = await Marketplace_Api(`/marketplace/requirements/${post.id || 'demo-final-draft'}/refund`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` },
          body: JSON.stringify({ reason: marketplaceRefundReason, comments: marketplaceRefundComments }),
        });
        const result = await Marketplace_ReadResponse(response);
        if (!response.ok) throw new Error(result.message || 'Unable to create the refund request.');
         setMarketplaceRefundSubmitted(true);
        localStorage.setItem(`marketplaceRefundRequested:${post.id || 'demo-final-draft'}`, 'true');
        const note = document.querySelector('.marketplace_refund_modal > small');
        if (note) note.textContent = 'Refund request created successfully. Admin and advocate have been notified.';
            } catch (error) {
              setMarketplaceRefundSubmitted(false);
              const note = document.querySelector('.marketplace_refund_modal > small');
              if (note) note.textContent = error.message || 'Unable to create the refund request.';
            }
    };
    document.addEventListener('click', handleRefundSubmit, true);
    return () => document.removeEventListener('click', handleRefundSubmit, true);
     }, [marketplaceRefundOpen, marketplaceRefundSubmitted, marketplaceRefundReason, marketplaceRefundComments, post.id]);
   useLayoutEffect(() => {
     const refundButton = document.querySelector('.marketplace_final_draft_actions button:first-child');
     if (refundButton) {
        refundButton.disabled = marketplaceDownloadAccepted || marketplaceRefundSubmitted;
       refundButton.textContent = marketplaceRefundSubmitted ? '✓ Refund Requested' : '↩ Request Refund';
     }
     const refundSubmitButton = document.querySelector('.marketplace_refund_submit');
     if (refundSubmitButton) {
       refundSubmitButton.disabled = marketplaceRefundSubmitted || !marketplaceRefundReason;
       refundSubmitButton.textContent = marketplaceRefundSubmitted ? 'Refund Requested' : 'Request Refund';
     }
      }, [marketplaceDownloadAccepted, marketplaceRefundSubmitted, marketplaceRefundOpen, marketplaceRefundReason]);
    // This effect binds the legacy final-draft markup after it is rendered.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    useLayoutEffect(() => {
      const buttons = document.querySelectorAll('.marketplace_final_draft_file button');
      if (buttons[0]) buttons[0].onclick = () => setMarketplaceFinalDraftPreviewOpen(true);
      if (buttons[1]) buttons[1].onclick = () => marketplaceDownloadAndRate();
      return () => buttons.forEach((button) => { button.onclick = null; });
    // marketplaceDownloadAndRate is intentionally rebound with the current draft state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [marketplaceCompletedDraft, marketplaceDownloadAccepted, marketplaceFinalDraftPreviewOpen]);
    useLayoutEffect(() => {
      if (!marketplaceFinalDraftPreviewOpen) return undefined;
      const toolbar = document.querySelector('.marketplace_final_draft_preview_toolbar');
      const downloadButton = toolbar?.querySelector('button');
      if (!toolbar || !downloadButton) return undefined;
      downloadButton.style.display = 'none';
      const actions = document.createElement('div');
      actions.className = 'marketplace_final_draft_download_actions';
      ['pdf', 'docx'].filter((format) => requestedDraftFormats[format]).forEach((format) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = `Download ${format.toUpperCase()}`;
        button.onclick = () => marketplaceDownloadAndRate(format);
        actions.appendChild(button);
      });
      toolbar.appendChild(actions);
      return () => actions.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [marketplaceFinalDraftPreviewOpen, requestedDraftFormats.pdf, requestedDraftFormats.docx]);
    if (marketplaceDownloadConfirmationOpen) return <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_download_confirmation" role="dialog" aria-modal="true" aria-labelledby="marketplace_download_confirmation_title"><h2 id="marketplace_download_confirmation_title">Confirm Final Draft</h2><p>Are you happy with this draft? Once you download it, no further refund request can be initiated.</p><div><button type="button" onClick={() => setMarketplaceDownloadConfirmationOpen(false)}>Cancel</button><button type="button" onClick={marketplaceConfirmDownload}>Confirm &amp; Download</button></div></div></div>;
     if (marketplaceFinalDraftPreviewOpen) {
       const previewDraft = marketplaceCompletedDraft || {};
       const previewFile = Marketplace_DraftFileForFormat(previewDraft, requestedDraftFormats.pdf ? 'pdf' : 'docx') || previewDraft;
       const previewSource = Marketplace_DraftSource(previewFile);
       const previewName = previewFile.file_name || previewFile.name || `${post.title || 'Completed_Legal_Draft'}.${requestedDraftFormats.pdf ? 'pdf' : 'docx'}`;
      const isPdf = /\.pdf($|\?)/i.test(previewName) || String(previewSource || '').startsWith('data:application/pdf');
      return <div className="marketplace_final_draft_preview_screen"><header><button className="marketplace_payment_back" type="button" onClick={() => setMarketplaceFinalDraftPreviewOpen(false)}>← Back to Final Draft</button><h1>Preview Final Draft</h1><p>Review your completed document before downloading.</p></header><main className="marketplace_final_draft_preview_viewer"><div className="marketplace_final_draft_preview_toolbar"><strong>{previewName}</strong><button type="button" onClick={marketplaceDownloadAndRate}>↧ Download</button></div>{previewSource && isPdf ? <iframe title={`Preview of ${previewName}`} src={`${previewSource}#toolbar=0&navpanes=0&scrollbar=0`} /> : <div className="marketplace_final_draft_preview_empty"><strong>Preview unavailable</strong><p>{previewSource ? 'This file type cannot be previewed in the browser.' : 'The completed document content is not available in this session.'}</p><button type="button" onClick={marketplaceDownloadAndRate}>↧ Download Document</button></div>}</main></div>;
    }
    if (marketplaceRatingOpen) return <div className="marketplace_rating_overlay"><div className="marketplace_rating_modal" role="dialog" aria-modal="true" aria-labelledby="marketplace_rating_title"><header className="marketplace_rating_header"><span>★</span><strong>Rate your Consultation</strong><button type="button" aria-label="Close rating" onClick={() => setMarketplaceRatingOpen(false)}>×</button></header><div className="marketplace_rating_completion"><div className="marketplace_rating_document_icon" aria-hidden="true">▤</div><strong>Draft Successfully Completed !</strong><b>{marketplaceAdvocateName}</b><small>Assigned advocate</small></div><div className="marketplace_rating_card"><strong>Rate your experience with<br />{marketplaceAdvocateName}</strong><div className="marketplace_rating_stars" role="group" aria-label="Advocate rating">{[1, 2, 3, 4, 5].map((value) => <button key={value} type="button" className={value <= marketplaceRating ? 'active' : ''} aria-label={`${value} star${value === 1 ? '' : 's'}`} onClick={() => setMarketplaceRating(value)}>★</button>)}</div></div><label className="marketplace_rating_label"><span>Share feedback</span><textarea value={marketplaceRatingComment} onChange={(event) => setMarketplaceRatingComment(event.target.value)} placeholder="Tell us about your experience (optional)" /></label><button className="marketplace_rating_submit" type="button" disabled={!marketplaceRating} onClick={marketplaceSubmitRating}>SUBMIT</button></div></div>;
  return <div className="marketplace_final_draft_page"><button className="marketplace_payment_back" type="button" onClick={onBack}>← Back</button><h1>Final Draft</h1><p>Your Draft is ready. Review the document and download it when satisfied.</p><section className="marketplace_final_draft_summary"><strong>⚖</strong><div><h2>{post.title || 'Bail Application Draft'}</h2><small>Criminal Miscellaneous Application (DC)</small></div><span><b>Required By</b><small>3 Jul 2026</small></span><span><b>Revision</b><small>2</small></span></section><section className="marketplace_final_draft_file"><strong>▣</strong><div><h2>{post.title || 'Bail_Application_Draft'}</h2><small>PDF · 245 KB</small></div><button type="button">Preview</button><button type="button">↧ Download</button></section><div className="marketplace_final_draft_preview">PDF PREVIEW</div><div className="marketplace_final_draft_actions"><button type="button" onClick={() => setMarketplaceRefundOpen(true)}>↩ Request Refund</button><button type="button" onClick={onAsk}>⚖ Ask JuristBot</button></div>{marketplaceRefundOpen && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_refund_modal" role="dialog" aria-modal="true" aria-labelledby="marketplace_final_refund_title"><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceRefundOpen(false)}>×</button><h2 id="marketplace_final_refund_title">▣ &nbsp; Request Refund</h2><p>Your draft has reached the revision limit.</p><h3>Refund eligibility</h3><div className="marketplace_refund_requirement"><span>Requirement<strong>{post.title || 'Bail Application Draft'}</strong><small>Revision limit reached · Refund eligible</small></span><b>✓ Eligible</b></div><label>Reason for refund<select value={marketplaceRefundReason} onChange={(event) => setMarketplaceRefundReason(event.target.value)}><option value="">Select a reason</option><option>Not satisfied with the draft</option><option>Requested changes not addressed</option><option>Other</option></select></label><label>Additional comments (optional)<textarea value={marketplaceRefundComments} onChange={(event) => setMarketplaceRefundComments(event.target.value)} placeholder="Tell us why you are requesting a refund..." /></label><label className="marketplace_refund_check"><input type="checkbox" checked={marketplaceRefundConfirmed} onChange={(event) => setMarketplaceRefundConfirmed(event.target.checked)} /> I confirm that I have used both revisions and am not satisfied with the draft.</label><button className="marketplace_refund_submit" type="button" disabled={!marketplaceRefundReason || !marketplaceRefundConfirmed} onClick={() => setMarketplaceRefundSubmitted(true)}>{marketplaceRefundSubmitted ? 'Refund Request Submitted' : 'Submit Refund Request'}</button><small>Your request will be reviewed according to the marketplace refund policy.</small></div></div>}</div>;
}

function MarketplaceTrackOrder({ post, onBack }) {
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

// eslint-disable-next-line no-unused-vars
function Marketplace_ConfirmPayLegacy({ quote, requestTitle, onBack, onPayment }) {
  const amount = quote.fee || '₹3,000';
  return <div className="marketplace_payment_page"><button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to Quotes</button><h1>Confirm &amp; Pay</h1><p>Review the accepted quote and complete payment to assign your request.</p><div className="marketplace_payment_columns"><section><small>ADVOCATE DETAILS</small><h2><strong>{quote.initials}</strong>{quote.name}</h2><p><span>Practice</span><b>Commercial &amp; Corporate Law</b></p><p><span>Experience</span><b>{quote.experience}</b></p><p><span>Rating</span><b>4.9 ★</b></p><p><span>Delivery</span><b>3 Business Days</b></p><p><span>Revisions</span><b>2 Included</b></p></section><section><small>DRAFT DETAILS</small><p><span>Request</span><b>{quote.requirement?.title || requestTitle || 'Commercial Lease Agreement'}</b></p><p><span>Deliverables</span><b>DOC + PDF</b></p><p><span>Required By</span><b>{quote.requirement?.required_by || '15 Oct 2026'}</b></p><p><span>Expected first draft</span><b>13 Oct 2026</b></p><p className="marketplace_payment_amount"><span>Quote Amount</span><b>{amount}</b></p></section></div><section className="marketplace_payment_summary"><small>ORDER SUMMARY</small><p><span>Advocate fee</span><b>{amount}</b></p><p><span>Payment via</span><b>UPI</b></p><p><span>Total payable</span><strong>{amount}</strong></p><div><button type="button" onClick={onBack}>Back</button><button type="button" onClick={onPayment}>Pay {amount}</button></div></section></div>;
}

function MarketplaceConfirmPay({ quote, requestTitle, onBack, onPayment }) {
  const amount = quote.fee || '₹3,000';
  const advocateName = quote.name || 'Demo Advocate';
  const initials = quote.initials || advocateName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase();
  return (
    <div className="marketplace_payment_page marketplace_payment_reference">
      <button className="marketplace_payment_back" type="button" onClick={onBack}>← &nbsp; Back to Quotes</button>
      <h1>Confirm &amp; Pay</h1>
      <p>Review the accepted quote and complete payment to assign your request.</p>
      <div className="marketplace_payment_columns">
        <section className="marketplace_payment_card">
          <small>ADVOCATE DETAILS</small>
          <div className="marketplace_advocate_identity">
            <strong>{initials}</strong>
            <div><h2>{advocateName}</h2><mark>◉ &nbsp; Verified Advocate</mark></div>
          </div>
          <p><span>Practice</span><b>Commercial &amp; Corporate Law</b></p>
          <p><span>Experience</span><b>{quote.experience || '12 Years'}</b></p>
          <p><span>Rating</span><b>4.9 ★</b></p>
          <p><span>Delivery</span><b>3 Business Days</b></p>
          <p><span>Revisions</span><b>2 Included</b></p>
        </section>
        <section className="marketplace_payment_card">
          <small>DRAFT DETAILS</small>
          <p><span>Request</span><b>{quote.requirement?.title || requestTitle || 'Commercial Lease Agreement'}</b></p>
          <p><span>Deliverables</span><b>DOC + PDF</b></p>
          <p><span>Required By</span><b>{quote.requirement?.required_by || '15 Oct 2026'}</b></p>
          <p><span>Expected first draft</span><b>13 Oct 2026</b></p>
          <p className="marketplace_payment_amount"><span>Quote Amount</span><b>{amount}</b></p>
        </section>
      </div>
      <section className="marketplace_payment_summary">
        <small>ORDER SUMMARY</small>
        <p><span>Advocate fee</span><b>{amount}</b></p>
        <p><span>Payment via</span><b>UPI</b></p>
        <p className="marketplace_payment_total"><span>Total payable</span><strong>{amount}</strong></p>
        <div><button type="button" onClick={onBack}>Back</button><button type="button" onClick={onPayment}>Pay {amount}</button></div>
      </section>
    </div>
  );
}

function MarketplaceDraftRequestCards({ requirements, bidId, bidAmount, sharedBidIds = JSON.parse(localStorage.getItem('marketplaceSharedBidIds') || '[]'), sharedBidAmounts = JSON.parse(localStorage.getItem('marketplaceSharedBidAmounts') || '{}'), onStartBid, onAmountChange, onBidEnter, onViewDetails, onConfirmBid = (id) => onBidEnter({ key: 'Enter' }, requirements.find((item) => item.id === id)) }) {
  const [localSharedBidIds, setLocalSharedBidIds] = useState(sharedBidIds);
  const [localSharedBidAmounts, setLocalSharedBidAmounts] = useState(sharedBidAmounts);
  useEffect(() => {
    const refreshSharedBids = () => {
      setLocalSharedBidIds(JSON.parse(localStorage.getItem('marketplaceSharedBidIds') || '[]'));
      setLocalSharedBidAmounts(JSON.parse(localStorage.getItem('marketplaceSharedBidAmounts') || '{}'));
    };
    window.addEventListener('marketplace-bid-shared', refreshSharedBids);
    return () => window.removeEventListener('marketplace-bid-shared', refreshSharedBids);
  }, []);
   return <div className="marketplace_quote_list marketplace_draft_request_list">{requirements.map((requirement) => { const ownerName = requirement.owner_name || (requirement.user_id === -1 ? 'Demo Advocate' : 'Demo User'); const initials = ownerName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(); const bidShared = localSharedBidIds.some((id) => String(id) === String(requirement.id)); const sharedAmount = localSharedBidAmounts[requirement.id] || requirement.bid_amount; return <article className="marketplace_quote_card" key={requirement.id}><div className="marketplace_quote_main"><div className="marketplace_quote_identity"><strong>{initials}</strong><div><h2>{ownerName} <em>✓ Verified User</em></h2><p>Legal Marketplace user · Draft request posted by {ownerName}</p></div></div><p className="marketplace_quote_text">{requirement.description || 'I can prepare a comprehensive legal draft tailored to your requirements.'}</p></div><aside><small>QUOTE</small>{bidShared ? <><span className="marketplace_bid_shared_pill">Bid Shared</span><b className="marketplace_bid_shared_amount">₹{Number(sharedAmount || 0).toLocaleString('en-IN')}</b></> : String(bidId) === String(requirement.id) ? <><label className="marketplace_amount_input"><span aria-hidden="true">₹</span><input autoFocus type="number" min="1" value={bidAmount} onChange={(event) => onAmountChange(event.target.value)} onKeyDown={(event) => onBidEnter(event, requirement)} placeholder="Enter amount" aria-label={`Bid amount for ${requirement.title}`} /></label><button type="button" className="marketplace_quote_accept" onClick={() => onConfirmBid(requirement.id)}>Accept</button></> : <button type="button" className="marketplace_quote_accept" onClick={() => onStartBid(requirement.id)}>Accept</button>}<button type="button" onClick={() => onViewDetails(requirement)}>View Details</button></aside></article>; })}</div>;
}

function MarketplaceAdvocateRequestList({ requirements, onSelect, onBack, onNeedDraft, onAssignments, onDraftRequest, onReviewBids, actionLabel = 'Open Workspace' }) {
  const [tab] = useState('drafts');
  const [myRequests, setMyRequests] = useState([]);
  useEffect(() => {
    Marketplace_Api(`/marketplace/requirements/mine`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMyRequests(Array.isArray(result) ? result : []))
      .catch(() => setMyRequests([]));
  }, []);
  const requests = requirements;
  const ownedRequests = myRequests.length ? myRequests : [{ id: 'demo-owned-1', title: 'Commercial Lease Agreement', description: 'Your posted request and client requirements.', category: 'my-requests' }];
  const works = ownedRequests.filter((request) => request.payment_completed && request.work_started);
  const visibleRequests = tab === 'drafts' ? requests : tab === 'my-requests' ? ownedRequests : tab === 'my-works' ? (works.length ? works : [{ id: 'demo-work-1', title: 'Employment Agreement Review', description: 'Work currently assigned to you.', category: 'my-works' }]) : [...requests, ...ownedRequests];
  return <div className="marketplace_workspace_page marketplace_workspace_request_browser"><div className="marketplace_quotes_topbar"><button type="button" onClick={onBack}>← Back to Marketplace</button><div><button type="button" onClick={onNeedDraft}>Need a Legal Draft</button><button type="button" onClick={onAssignments}>My Assignments</button><button className="marketplace_quotes_tab_active" type="button">Workspace</button></div></div><h1>Advocate Workspace</h1><p className="marketplace_workspace_subtitle">Collaborate with your advocate on JB-LM-20261008-001.</p><div className="marketplace_workspace_advocate"><strong>DA</strong><div><h2>Demo Advocate <em><span aria-hidden="true">✓</span> Verified Advocate</em></h2><p>Commercial &amp; Corporate Law</p></div><span><small>ORDER</small><b>1</b><mark>Draft Status: In Progress</mark></span></div><div className="marketplace_workspace_tabs"><button className="marketplace_workspace_tab_active" type="button">Upload a Draft</button><button type="button" onClick={onDraftRequest}>Draft Request</button><button type="button" onClick={onReviewBids}>Review &amp; Accept Bids</button></div><div className="marketplace_workspace_request_list">{visibleRequests.length ? visibleRequests.map((request, index) => <article key={`${request.id}-${index}`}><div className="marketplace_workspace_request_content"><span className="marketplace_workspace_request_icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M6 2.5H11.5L15 6V17.5H6V2.5Z" stroke="#806000" strokeWidth="1.3" strokeLinejoin="round"/><path d="M11.5 2.5V6H15M8.5 9H12.5M8.5 12H12.5" stroke="#806000" strokeWidth="1.3" strokeLinecap="round"/></svg></span><div><small>ACTIVE PROJECT</small><h2>{request.title}</h2><p>{request.description || 'Continue work on this assigned legal draft.'}</p></div></div><aside><button type="button" onClick={() => onSelect(request)}>{actionLabel}</button></aside></article>) : <div className="marketplace_workspace_empty"><strong>No active projects</strong><p>Projects assigned to you or currently in progress will appear here.</p></div>}</div></div>;
}

function Marketplace_NormalizeFileList(files) {
  if (typeof files === 'string') {
    try {
      return JSON.parse(files);
    } catch (error) {
      return [];
    }
  }
  return files;
}

function MarketplaceRequirementFiles({ files }) {
  const parsedFiles = Marketplace_NormalizeFileList(files);
  if (!Array.isArray(parsedFiles) || !parsedFiles.length) return <p>No supporting documents listed.</p>;
  return <div className="marketplace_requirement_preview_files">{parsedFiles.map((file, index) => { const name = typeof file === 'string' ? file : file.name; const extension = name?.split('.').pop()?.toUpperCase() || 'FILE'; const size = typeof file === 'object' && file.size ? Marketplace_FormatFileSize(file.size) : 'Uploaded'; return <React.Fragment key={`${name}-${index}`}><b>{extension}</b><strong>{name}<small>{size}</small></strong></React.Fragment>; })}</div>;
}

function MarketplaceRequesterDocuments({ files, onPreview }) {
  const parsedFiles = Marketplace_NormalizeFileList(files);
  if (!Array.isArray(parsedFiles) || !parsedFiles.length) return <span className="marketplace_workspace_documents_placeholder">No documents posted by the requester.</span>;
  return <>{parsedFiles.map((file, index) => {
    const document = typeof file === 'string' ? { name: file } : file || {};
    const name = document.name || document.file_name || `Requester document ${index + 1}`;
    const size = document.size ? Marketplace_FormatFileSize(document.size) : 'Uploaded';
    const uploadedOn = document.uploaded_on || document.uploadedAt || document.created_at || document.date;
    const date = uploadedOn ? new Date(uploadedOn).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Uploaded';
    return <React.Fragment key={`${name}-${index}`}><span>{name}</span><span>{size}</span><span>{date}</span><button type="button" onClick={() => onPreview(document)}>Preview</button></React.Fragment>;
  })}</>;
}

function MarketplaceAdvocateQuotes({ requestTitle, initialRequirement = null, onBack, onWorkspace, onDraftRequest, onNeedDraft, onAssignments, onConfirmPay, onSelectRequirement, embedded = false, activeTopTab = 'assignments' }) {
    const [marketplaceSelectedRequirement, setMarketplaceSelectedRequirement] = useState(initialRequirement);
  const [marketplaceBidQuote, setMarketplaceBidQuote] = useState(null);
  const [marketplaceBidAmount, setMarketplaceBidAmount] = useState('');
  const [marketplaceConfirmingBid, setMarketplaceConfirmingBid] = useState(false);
  const [marketplaceBidSuccess, setMarketplaceBidSuccess] = useState(false);
   const [marketplacePreviewQuote, setMarketplacePreviewQuote] = useState(null);
    const [marketplaceRequirements, setMarketplaceRequirements] = useState([]);
    const [marketplaceRequirementsLoading, setMarketplaceRequirementsLoading] = useState(true);
    const [marketplaceSelectedRequirementLoading, setMarketplaceSelectedRequirementLoading] = useState(Boolean(initialRequirement?.id && !initialRequirement?.bids?.length));
   const marketplaceDemoAdvocateProfile = { initials: 'DA', name: 'Demo Advocate', rating: '4.9', reviews: 'Demo', experience: '12 years', badge: 'Best value', text: 'I can prepare a comprehensive legal draft tailored to your requirements and deliver the first draft within 3 business days.' };
   useEffect(() => {
       setMarketplaceSelectedRequirement(initialRequirement || null);
       setMarketplaceSelectedRequirementLoading(Boolean(initialRequirement?.id && !initialRequirement?.bids?.length));
   }, [embedded, initialRequirement]);
    useEffect(() => {
      const headers = { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` };
      Promise.allSettled([
        Marketplace_Api(`/marketplace/requirements`, { headers }).then(Marketplace_ReadResponse),
        Marketplace_Api(`/marketplace/requirements/mine`, { headers }).then(Marketplace_ReadResponse),
      ]).then((results) => {
        const requirements = results.filter((result) => result.status === 'fulfilled').flatMap((result) => {
          const value = result.value;
          return Array.isArray(value) ? value : value.value || value.data || [];
        });
        const uniqueRequirements = requirements.filter((requirement, index, all) => all.findIndex((item) => String(item.id) === String(requirement.id)) === index);
        return Promise.all(uniqueRequirements.map(async (requirement) => {
          if (Array.isArray(requirement.bids) && requirement.bids.length) return requirement;
          try {
            const detail = await Marketplace_Api(`/marketplace/requirements/${requirement.id}`, { headers }).then(Marketplace_ReadResponse);
            return { ...requirement, ...detail };
          } catch (error) {
            return requirement;
          }
        }));
      }).then((requirements) => {
         setMarketplaceRequirements(requirements.filter((requirement) => !requirement.payment_completed && !(requirement.bids || []).some((bid) => bid.status === 'accepted') && Array.isArray(requirement.bids) && requirement.bids.length));
       }).catch(() => setMarketplaceRequirements([])).finally(() => setMarketplaceRequirementsLoading(false));
    }, []);
  useEffect(() => {
    if (!marketplacePreviewQuote) return undefined;
    const documentRows = Array.from(document.querySelectorAll('.marketplace_requirement_preview_files strong'));
    const files = marketplacePreviewQuote.requirement?.files || [];
    const openDocument = (index) => {
      const file = files[index];
      const source = typeof file === 'object' ? (file.url || file.dataUrl) : '';
      if (source) window.open(source, '_blank', 'noopener,noreferrer');
      else Marketplace_EmitToast('info', 'This demo document is listed, but its file content is not available in the current session.');
    };
    documentRows.forEach((row, index) => {
      row.setAttribute('role', 'button');
      row.setAttribute('tabindex', '0');
      row.onclick = () => openDocument(index);
      row.onkeydown = (event) => { if (event.key === 'Enter' || event.key === ' ') openDocument(index); };
    });
    return () => documentRows.forEach((row) => { row.onclick = null; row.onkeydown = null; });
  }, [marketplacePreviewQuote]);
  const allPublishedQuotes = marketplaceRequirements.flatMap((requirement) => {
    return (requirement.bids || []).map((bid) => {
      const quoteTemplate = marketplaceDemoAdvocateProfile;
       const isDemoAdvocate = Number(bid?.advocate_user_id) === -1;
       const advocateName = bid?.advocate_name || (isDemoAdvocate ? 'Demo Advocate' : 'Advocate');
      return {
        ...quoteTemplate,
        name: advocateName,
        initials: advocateName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(),
        requirement,
        bid,
        fee: bid ? `₹${bid.amount}` : undefined,
        text: requirement.description || quoteTemplate.text,
      };
    });
  });
  const publishedQuotes = marketplaceSelectedRequirement ? allPublishedQuotes.filter((quote) => String(quote.requirement.id) === String(marketplaceSelectedRequirement.id)) : [];
  const hasBids = Boolean(marketplaceSelectedRequirement?.bids?.length);
  const marketplaceOpenRequirementBids = async (requirement) => {
    setMarketplaceSelectedRequirement(requirement);
    onSelectRequirement?.(requirement);
    setMarketplaceSelectedRequirementLoading(!(Array.isArray(requirement.bids) && requirement.bids.length));
    if (Array.isArray(requirement.bids) && requirement.bids.length) return;
    try {
      const detailResponse = await Marketplace_Api(`/marketplace/requirements/${requirement.id}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` } });
      const detailResult = await Marketplace_ReadResponse(detailResponse);
      const detail = detailResult?.value || detailResult?.data || detailResult;
      if (Array.isArray(detail.bids)) setMarketplaceSelectedRequirement((current) => current && String(current.id) === String(requirement.id) ? { ...current, ...detail, bids: detail.bids } : current);
    } catch (error) {
      // The selected project remains visible even if its bid details cannot be loaded.
    }
  };
  useEffect(() => {
    if (!marketplaceSelectedRequirement?.id || marketplaceSelectedRequirement.bids?.length) return undefined;
    Marketplace_Api(`/marketplace/requirements/${marketplaceSelectedRequirement.id}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => { const detail = result?.value || result?.data || result; if (Array.isArray(detail.bids)) setMarketplaceSelectedRequirement((current) => current && String(current.id) === String(detail.id || marketplaceSelectedRequirement.id) ? { ...current, ...detail, bids: detail.bids } : current); })
      .catch(() => {})
      .finally(() => setMarketplaceSelectedRequirementLoading(false));
    return undefined;
  }, [marketplaceSelectedRequirement]);
  return (
       <div className={`marketplace_quotes_page${embedded ? ' marketplace_workspace_bids' : ''}`}>{embedded && <button className="marketplace_workspace_back" type="button" onClick={onBack}>← Back to Marketplace</button>}
         {marketplaceSelectedRequirement && marketplaceSelectedRequirementLoading && <div className="marketplace_workspace_empty"><strong>Loading bids...</strong><p>Fetching bids for the selected project.</p></div>}
        {embedded && <div className="marketplace_workspace_tabs"><button type="button" onClick={onWorkspace}>Upload a Draft</button><button type="button" onClick={onDraftRequest}>Draft Request</button><button className="marketplace_workspace_tab_active" type="button">Review &amp; Accept Bids</button></div>}
        {!embedded && <div className="marketplace_quotes_topbar"><button type="button" onClick={onBack}>← Back to Marketplace</button><div><button className={activeTopTab === 'draft' ? 'marketplace_quotes_tab_active' : ''} type="button" onClick={onNeedDraft}>Needs a Legal Draft</button><button className={activeTopTab === 'assignments' ? 'marketplace_quotes_tab_active' : ''} type="button" onClick={onAssignments}>My Posts</button><button className={activeTopTab === 'workspace' ? 'marketplace_quotes_tab_active' : ''} type="button" onClick={onWorkspace}>Workspace</button></div></div>}
       {marketplaceBidSuccess && <div className="marketplace_publish_confirmation marketplace_bid_success" role="status"><span>✓ Bid submitted successfully.</span><button type="button" aria-label="Dismiss bid success message" onClick={() => setMarketplaceBidSuccess(false)}>×</button></div>}
       <div className="marketplace_quotes_heading"><h1>Advocate Quotes</h1><p>Review quotes received for your legal drafting requirement.</p></div>
       {!embedded && <MarketplaceTabs className="marketplace_quotes_tabs" active="review" onChange={(value) => { if (value === 'upload') onWorkspace(); if (value === 'request') onDraftRequest(); }} items={[{ value: 'upload', label: 'Upload a Draft' }, { value: 'request', label: 'Draft Request' }, { value: 'review', label: 'Review & Accept Bids' }]} />}
         <div className="marketplace_quotes_summary"><span><small>ORDER ID</small><b>{marketplaceSelectedRequirement?.order_id || 'JB-LM-20261008-001'}</b></span><span><small>REQUEST</small><b>{marketplaceSelectedRequirement?.title || requestTitle || 'Commercial Lease Agreement'}</b></span><span><small>ADVOCATE</small><b>{marketplaceSelectedRequirement?.bids?.[0]?.advocate_name || marketplaceSelectedRequirement?.advocate_name || 'Advocate'}</b></span></div>
           {!marketplaceSelectedRequirement && <section className="marketplace_project_selector"><div><h2>Select a project</h2><p>Choose a project to review its bids and open the individual bid details.</p></div><div className="marketplace_project_selector_list">{marketplaceRequirementsLoading ? <div className="marketplace_quotes_empty"><strong>Loading projects...</strong><p>Fetching available projects and bids.</p></div> : marketplaceRequirements.length ? marketplaceRequirements.map((requirement) => <article key={requirement.id}><div className="marketplace_project_card_content"><span className="marketplace_project_card_icon" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none"><path d="M6 2.5H11.5L15 6V17.5H6V2.5Z" stroke="#806000" strokeWidth="1.3" strokeLinejoin="round"/><path d="M11.5 2.5V6H15M8.5 9H12.5M8.5 12H12.5" stroke="#806000" strokeWidth="1.3" strokeLinecap="round"/></svg></span><div><h3>{requirement.title || 'Untitled project'}</h3><p>{requirement.description || 'Review the client requirements and submitted advocate bids.'}</p><div className="marketplace_project_card_meta"><span>{typeof requirement.files?.[0] === 'string' ? requirement.files[0] : requirement.files?.[0]?.name || 'Supporting document'}</span><span>▣ Published {requirement.created_at ? new Date(requirement.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'recently'}</span></div></div></div><button type="button" onClick={() => marketplaceOpenRequirementBids(requirement)}>Check Biddings</button></article>) : <div className="marketplace_quotes_empty"><strong>No projects available</strong><p>Published projects with bids will appear here.</p></div>}</div></section>}
        {hasBids ? (publishedQuotes.length ? <div className="marketplace_quote_list">{publishedQuotes.map((quote, index) => <article className="marketplace_quote_card" key={`${quote.requirement.id}-${index}`}><div className="marketplace_quote_main"><div className="marketplace_quote_identity"><strong>{quote.initials}</strong><div><h2>{quote.name} <em>✓ Verified Advocate</em></h2><p>★ {quote.rating} ({quote.reviews} reviews) · {quote.experience} experience · Contracts &amp; Commercial Law</p></div>{quote.badge && <mark>{quote.badge}</mark>}</div><p className="marketplace_quote_text">{quote.text}</p></div><aside><small>QUOTE</small>{quote.fee ? <><b>{quote.fee}</b><button type="button" className="marketplace_quote_withdraw" onClick={() => Marketplace_EmitToast('info', 'This quote cannot be withdrawn after it has been submitted.')}>Withdraw</button><button type="button" onClick={() => onConfirmPay(quote)}>View Details</button></> : <>{marketplaceBidQuote === quote ? <label className="marketplace_amount_input"><span aria-hidden="true">₹</span><input autoFocus type="number" min="1" value={marketplaceBidAmount} onChange={(event) => setMarketplaceBidAmount(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && Number(marketplaceBidAmount) > 0) setMarketplaceConfirmingBid(true); }} placeholder="Enter amount" aria-label="Bid amount" /></label> : <button type="button" className="marketplace_quote_accept" onClick={() => { setMarketplaceBidQuote(quote); setMarketplaceBidAmount(''); }}>Accept</button>}<button type="button" onClick={() => setMarketplacePreviewQuote(quote)}>View Details</button></>}</aside></article>)}</div> : <div className="marketplace_quotes_empty"><strong>No bids yet</strong><p>This project does not have any advocate bids yet.</p></div>) : <div className="marketplace_quotes_empty"><strong>No bids yet</strong><p>Published requirements with advocate bids will appear here.</p></div>}
       {marketplacePreviewQuote && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplacePreviewQuote(null)}><div className="marketplace_preview_modal marketplace_requirement_preview" role="dialog" aria-modal="true" aria-labelledby="marketplace_preview_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplacePreviewQuote(null)}>×</button><div className="marketplace_review_card_heading"><span>REQUEST DETAILS</span></div><h2 id="marketplace_preview_title">{marketplacePreviewQuote.requirement?.title || requestTitle || 'Commercial Lease Agreement'}</h2><p>{marketplacePreviewQuote.requirement?.description || 'Prepare a comprehensive commercial lease agreement covering rent, security deposit, termination, renewal, maintenance responsibilities, indemnity, dispute resolution, and applicable legal clauses.'}</p><div className="marketplace_requirement_preview_columns"><section><span>DELIVERY</span><p><b>Required By</b><strong>{marketplacePreviewQuote.requirement?.required_by || '15 Oct 2026'}</strong></p><p><b>Preferred Delivery</b><strong>{marketplacePreviewQuote.requirement?.delivery_time || '6:00 PM'}</strong></p></section><section><span>DELIVERABLES &amp; REVISIONS</span><p><b>Formats</b><strong>DOC + PDF</strong></p><p><b>Revision allowance</b><strong>2 Revisions</strong></p></section></div><section><span>ADDITIONAL REQUIREMENTS</span><p>{marketplacePreviewQuote.requirement?.notes || 'Include a 3-year lock-in period, 5% annual rent escalation and a fit-out period of 45 days. Stamp duty to be shared equally.'}</p></section><section><span>SUPPORTING DOCUMENTS</span><MarketplaceRequirementFiles files={marketplacePreviewQuote.requirement?.files} /></section></div></div>}
        {marketplaceConfirmingBid && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_bid_confirmation" role="dialog" aria-modal="true"><h2>Confirm your bid</h2><p>₹{marketplaceBidAmount} will be submitted as your bid to the customer for this requirement.</p><div><button type="button" onClick={() => setMarketplaceConfirmingBid(false)}>Cancel</button><button type="button" onClick={() => { setMarketplaceConfirmingBid(false); setMarketplaceBidQuote(null); setMarketplaceBidSuccess(true); }}>Confirm Bid</button></div></div></div>}
    </div>
  );
}

function MarketplaceVersionHistory({ revisions, revisionLimit, requested, pendingRevision, onUpload, onView, onEdit }) {
  if (!requested) return null;
   const orderedRevisions = revisions.filter((revision) => Number(revision.revision_number || 0) > 1).sort((a, b) => Number(a.revision_number || 0) - Number(b.revision_number || 0));
   const highestRevision = revisions.reduce((highest, revision, index) => Math.max(highest, Number(revision.revision_number) || index + 1), 0);
  const nextRevision = highestRevision + 1;
  return <section className="marketplace_workspace_revision_history">
    <div><h2>Draft Versions</h2><p>{orderedRevisions.length} submitted · {Math.max(0, revisionLimit + 1 - orderedRevisions.length)} upload remaining</p></div>
    {pendingRevision && <article className="marketplace_workspace_revision_pending">
      <div className="marketplace_revision_version"><span>Version {nextRevision} · Revision {nextRevision - 1}</span><small>Awaiting upload</small></div>
       <div className="marketplace_revision_actions"><button type="button" disabled><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.8 12s3.2-6 9.2-6 9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8"/></svg>View</button><button type="button" onClick={onEdit}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/></svg>Edit</button></div>
    </article>}
    {orderedRevisions.map((revision, index) => <article key={revision.id || `${revision.revision_number}-${revision.file_name}`}>
       <div className="marketplace_revision_version"><span>Version {revision.revision_number}{revision.revision_number > 1 ? ` · Revision ${revision.revision_number - 1}` : ''}{index === orderedRevisions.length - 1 ? ' · Latest' : ''}</span><small>{revision.created_at ? new Date(revision.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Submitted draft'}</small></div>
       <div className="marketplace_revision_actions"><button type="button" onClick={() => onView(revision)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.8 12s3.2-6 9.2-6 9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8"/></svg>View</button><button type="button" onClick={onEdit}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/></svg>Edit</button></div>
    </article>)}
  </section>;
}

function MarketplaceAdvocateWorkspace({ requestTitle, requirementId, initialTab = 'upload', initialRequest = null, hasBids, onConfirmPay, onBack, onNeedDraft: externalOnNeedDraft, onAssignments, onReviewBids, onWorkspace, onWorkspaceTabChange, onSelectRequest }) {
  const onNeedDraft = () => {
    window.dispatchEvent(new Event('marketplace-need-legal-draft'));
    externalOnNeedDraft?.();
  };
  const marketplaceUserName = Marketplace_CurrentUserName();
  const marketplaceStripUserPrefix = (value) => {
    const text = String(value || '');
    const username = marketplaceUserName.split(/[@\s]/)[0];
    return username && text.toLowerCase().startsWith(username.toLowerCase()) ? text.slice(username.length) : text;
  };
  const marketplaceDisplayRequestTitle = marketplaceStripUserPrefix(requestTitle || 'Commercial Lease Agreement') || 'Commercial Lease Agreement';
  const [marketplaceDraftFile, setMarketplaceDraftFile] = useState(null);
  const [marketplaceAdditionalDraftFiles, setMarketplaceAdditionalDraftFiles] = useState([]);
  const [marketplaceSubmittedDraft, setMarketplaceSubmittedDraft] = useState(null);
   const [marketplaceDraftPreviewUrl, setMarketplaceDraftPreviewUrl] = useState('');
   const [marketplaceInlineRevisionPreview, setMarketplaceInlineRevisionPreview] = useState(null);
  const [marketplaceDraftRevisions, setMarketplaceDraftRevisions] = useState([]);
   const [marketplaceRevisionLimit, setMarketplaceRevisionLimit] = useState(2);
    const [marketplaceRevisionRequested, setMarketplaceRevisionRequested] = useState(Marketplace_IsRevisionWorkflowActive(initialRequest));
   const [marketplacePendingRevision, setMarketplacePendingRevision] = useState(null);
  const [marketplaceSubmitConfirmation, setMarketplaceSubmitConfirmation] = useState(false);
  const [marketplaceUploadMessage, setMarketplaceUploadMessage] = useState('');
   const [marketplaceWorkspaceTab, setMarketplaceWorkspaceTab] = useState(initialTab);
   const marketplaceWorkspaceTabRef = useRef(initialTab);
   useEffect(() => {
     if (initialTab && initialTab !== marketplaceWorkspaceTab) setMarketplaceWorkspaceTab(initialTab);
   }, [initialTab, marketplaceWorkspaceTab]);
    const [marketplaceRequestAvailable, setMarketplaceRequestAvailable] = useState(false);
     const [marketplacePublishedRequirements, setMarketplacePublishedRequirements] = useState([]);
     const [marketplacePublishedRequirementsLoading, setMarketplacePublishedRequirementsLoading] = useState(true);
    const [marketplaceRequesterFiles, setMarketplaceRequesterFiles] = useState(() => Marketplace_NormalizeFileList(initialRequest?.files || initialRequest?.fileMetadata || []));
   const [marketplaceRequestBidId, setMarketplaceRequestBidId] = useState(null);
    const [marketplaceRequestBidAmount, setMarketplaceRequestBidAmount] = useState('');
    const [marketplaceRequestBidConfirmation, setMarketplaceRequestBidConfirmation] = useState(false);
    const [marketplaceRequestPreview, setMarketplaceRequestPreview] = useState(null);
     const [marketplaceRevisionDocumentPreview, setMarketplaceRevisionDocumentPreview] = useState(null);
    const [marketplaceSelectedRequest, setMarketplaceSelectedRequest] = useState(initialRequest || null);
     const [marketplaceShowProjectList, setMarketplaceShowProjectList] = useState(!initialRequest);
    useEffect(() => {
      marketplaceWorkspaceTabRef.current = marketplaceWorkspaceTab;
      onWorkspaceTabChange?.(marketplaceWorkspaceTab);
   }, [marketplaceWorkspaceTab, onWorkspaceTabChange]);
   useEffect(() => {
     const workspaceTopbar = document.querySelector('.marketplace_workspace_page .marketplace_quotes_topbar');
     const backButton = workspaceTopbar?.querySelector(':scope > button');
     if (backButton) backButton.textContent = '← Back to Marketplace';
     workspaceTopbar?.querySelectorAll('button').forEach((button) => {
       if (button.textContent.trim() === 'My Assignments') button.textContent = 'My Posts';
     });
   }, [marketplaceWorkspaceTab]);
   useEffect(() => {
        if (initialRequest) {
         setMarketplaceSelectedRequest({ ...initialRequest, title: marketplaceStripUserPrefix(initialRequest.title), description: marketplaceStripUserPrefix(initialRequest.description) });
           setMarketplaceRevisionRequested(Marketplace_IsRevisionWorkflowActive(initialRequest));
        setMarketplacePendingRevision(null);
     }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [initialRequest, initialTab]);
    useEffect(() => {
      setMarketplaceShowProjectList(marketplaceWorkspaceTab === 'upload' && !initialRequest);
    }, [marketplaceWorkspaceTab, initialRequest]);
     requestTitle = marketplaceStripUserPrefix(marketplaceSelectedRequest?.title || requestTitle);
      requirementId = marketplaceSelectedRequest?.id || marketplaceSelectedRequest?.requirement_id || requirementId;
     const marketplaceSelectedRequestId = marketplaceSelectedRequest?.id || marketplaceSelectedRequest?.requirement_id || null;
     const marketplaceRequiredFormats = Marketplace_RequestedDraftFormats(marketplaceSelectedRequest?.formats);
     const marketplaceCurrentUserId = Marketplace_CurrentUserId();
    const marketplaceIsAdvocate = Boolean(marketplaceSelectedRequest && Number(marketplaceSelectedRequest.user_id) !== marketplaceCurrentUserId && (Number(marketplaceSelectedRequest.assigned_advocate_user_id) === marketplaceCurrentUserId || marketplaceSelectedRequest.is_work || marketplaceSelectedRequest.workspace_role === 'advocate'));
   const marketplaceDraftInputRef = useRef(null);
  const marketplaceUploadSectionRef = useRef(null);
  const marketplaceRequestSectionRef = useRef(null);
  const marketplaceAdvocateName = Marketplace_CurrentUserName();
       const marketplaceUploadedPreviewFile = marketplaceRequiredFormats.pdf
         ? [marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].find((file) => /\.pdf$/i.test(file?.name || ''))
         : marketplaceDraftFile;
       const marketplacePreviewDraft = marketplaceInlineRevisionPreview || marketplaceSubmittedDraft || marketplaceUploadedPreviewFile;
       const marketplaceOpenRevisionPreview = (revision) => {
         const requestedPreviewFile = Marketplace_DraftFileForFormat(revision, marketplaceRequiredFormats.pdf ? 'pdf' : 'docx') || revision;
         const source = Marketplace_DraftSource(requestedPreviewFile);
         if (!source) {
          setMarketplaceUploadMessage('This submitted draft has no saved file content. Please upload the draft again to view it.');
          return;
        }
        setMarketplaceInlineRevisionPreview({ name: requestedPreviewFile.file_name || requestedPreviewFile.name || 'Submitted draft', size: revision.size, type: requestedPreviewFile.file_type || requestedPreviewFile.fileType || 'application/pdf' });
       setMarketplaceDraftPreviewUrl(source);
       setMarketplaceRevisionDocumentPreview(null);
     };

  useEffect(() => {
     const advocateCard = document.querySelector('.marketplace_workspace_advocate');
     if (!advocateCard) return undefined;
     advocateCard.style.setProperty('--marketplace-advocate-name', marketplaceAdvocateName);
     advocateCard.style.setProperty('--marketplace-advocate-initials', marketplaceAdvocateName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase());
     advocateCard.style.setProperty('padding', '12px 24px', 'important');
     advocateCard.style.setProperty('margin-bottom', '20px', 'important');
     const orderTitle = advocateCard.querySelector(':scope > span > b');
     if (orderTitle) orderTitle.setAttribute('data-tooltip', orderTitle.textContent.trim());
     return () => {
       advocateCard.style.removeProperty('--marketplace-advocate-name');
       advocateCard.style.removeProperty('--marketplace-advocate-initials');
       advocateCard.style.removeProperty('padding');
       advocateCard.style.removeProperty('margin-bottom');
       if (orderTitle) orderTitle.removeAttribute('data-tooltip');
     };
  }, [marketplaceAdvocateName]);

     useEffect(() => {
       if (marketplaceWorkspaceTab === 'request') {
         setMarketplaceRequestAvailable(false);
         setMarketplacePublishedRequirements([]);
         setMarketplacePublishedRequirementsLoading(true);
       }
     }, [marketplaceWorkspaceTab]);
     useEffect(() => {
        if (!marketplacePublishedRequirements.length) setMarketplacePublishedRequirementsLoading(true);
      const shouldShowProjectList = marketplaceWorkspaceTab === 'upload' && !marketplaceSelectedRequestId;
    if (shouldShowProjectList || !requirementId || marketplaceIsAdvocate || marketplaceWorkspaceTab === 'request') {
      setMarketplaceRequestAvailable(false);
       const requirementsUrls = shouldShowProjectList
         ? [`/marketplace/requirements?mode=working`]
        : [marketplaceIsAdvocate || marketplaceWorkspaceTab === 'request'
          ? `/marketplace/requirements?mode=available`
          : `/marketplace/requirements/mine`];
      Promise.allSettled(requirementsUrls.map((requirementsUrl) => Marketplace_Api(requirementsUrl, {
         headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` },
       }).then(Marketplace_ReadResponse)))
        .then((results) => {
          const requirements = results.filter((result) => result.status === 'fulfilled').flatMap((result) => {
            const value = result.value;
            return Array.isArray(value) ? value : value.value || value.data || [];
          });
          const uniqueRequirements = requirements.filter((requirement, index, all) => all.findIndex((item) => String(item.id) === String(requirement.id)) === index);
           setMarketplacePublishedRequirements(uniqueRequirements.filter((requirement) => !Marketplace_IsUploadSessionClosed(requirement.status)));
         })
         .catch(() => setMarketplacePublishedRequirements([]))
         .finally(() => setMarketplacePublishedRequirementsLoading(false));
       return;
     }
     setMarketplacePublishedRequirementsLoading(false);
    Marketplace_Api(`/marketplace/requirements/${requirementId}`, {
      headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` },
    }).then((response) => {
       if (marketplaceWorkspaceTabRef.current === 'upload') setMarketplaceRequestAvailable(response.ok || Boolean(requestTitle));
    }).catch(() => setMarketplaceRequestAvailable(Boolean(requestTitle)));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requirementId, requestTitle, marketplaceIsAdvocate, marketplaceWorkspaceTab, marketplaceSelectedRequestId]);

   useEffect(() => {
       if (marketplaceWorkspaceTab === 'request' || ((marketplaceWorkspaceTab === 'upload' || marketplaceWorkspaceTab === 'bids') && !marketplaceSelectedRequestId)) return undefined;
      if (!Number.isInteger(Number(requirementId)) || Number(requirementId) <= 0) return;
     Marketplace_Api(`/marketplace/requirements/${requirementId}/drafts`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
       .then((result) => {
         const revisions = Marketplace_MergeDrafts(Array.isArray(result) ? result : [], Marketplace_ReadLocalDrafts(requirementId));
         setMarketplaceDraftRevisions(revisions);
         if (marketplaceIsAdvocate && revisions.length) setMarketplacePendingRevision({});
       })
      .catch(() => setMarketplaceDraftRevisions([]));
     Marketplace_Api(`/marketplace/requirements/${requirementId}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
         .then((result) => {
            if (Marketplace_IsUploadSessionClosed(result.status)) {
             setMarketplaceSelectedRequest(null);
             setMarketplaceRequestAvailable(false);
             setMarketplacePendingRevision(null);
             setMarketplaceWorkspaceTab('upload');
             return;
           }
             setMarketplaceSelectedRequest((current) => ({ ...(current || {}), ...result }));
             setMarketplaceRequesterFiles(Marketplace_NormalizeFileList(result.files || result.fileMetadata || []));
          setMarketplaceRevisionLimit(Number(result.revision_attempts) || 2);
           setMarketplaceRevisionRequested(Marketplace_IsRevisionWorkflowActive(result));
        })
       .catch(() => {});
     const refreshRequirementStatus = window.setInterval(() => {
       Marketplace_Api(`/marketplace/requirements/${requirementId}`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
         .then(Marketplace_ReadResponse)
         .then((result) => {
           if (!Marketplace_IsUploadSessionClosed(result.status)) return;
           setMarketplaceSelectedRequest(null);
           setMarketplaceRequestAvailable(false);
           setMarketplacePendingRevision(null);
           setMarketplaceWorkspaceTab('upload');
         })
         .catch(() => {});
     }, 10000);
     return () => window.clearInterval(refreshRequirementStatus);
     // eslint-disable-next-line react-hooks/exhaustive-deps
     }, [requirementId, marketplaceWorkspaceTab, marketplaceSelectedRequestId]);
   useEffect(() => {
     if (initialTab !== 'upload' || !marketplaceRevisionRequested) return undefined;
     const timer = window.setTimeout(() => marketplaceUploadSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
     return () => window.clearTimeout(timer);
   }, [initialTab, marketplaceRevisionRequested]);

      const hasSubmittedDraft = marketplaceDraftRevisions.length > 0 || Boolean(marketplaceSubmittedDraft);
      const marketplaceInitialDraftAvailable = hasSubmittedDraft || Number(marketplaceSelectedRequest?.draft_count || 0) > 0;
       const marketplaceHistoryDrafts = marketplaceDraftRevisions.length ? marketplaceDraftRevisions : marketplaceInitialDraftAvailable ? [{ id: 'initial-draft', revision_number: 1, file_name: marketplaceSubmittedDraft?.name || 'Initial draft', created_at: marketplaceSubmittedDraft?.lastModified ? new Date(marketplaceSubmittedDraft.lastModified).toISOString() : new Date().toISOString() }] : [];
       const marketplaceHighestSubmittedRevision = marketplaceHistoryDrafts.reduce((highest, revision, index) => Math.max(highest, Number(revision.revision_number) || index + 1), 0);
       const marketplaceRequestedRevision = Number(marketplaceSelectedRequest?.revision_count);
       const marketplacePendingRevisionTarget = Number.isFinite(marketplaceRequestedRevision) ? Math.max(1, marketplaceRequestedRevision) : 1;
        const marketplacePendingRevisionCard = marketplaceRevisionRequested && marketplaceHighestSubmittedRevision <= marketplacePendingRevisionTarget ? {} : null;
      const marketplaceCanSubmitDraft = !hasSubmittedDraft || Boolean(marketplacePendingRevisionCard);
      const marketplaceSelectedDraftFiles = [marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].filter(Boolean);
      const marketplaceFilesReady = marketplaceSelectedDraftFiles.length > 0 && !Marketplace_DraftFormatError(marketplaceSelectedDraftFiles, marketplaceRequiredFormats);
     const marketplaceBlockedUploadMessage = marketplaceRevisionRequested
       ? `Cannot submit now. Revision ${marketplacePendingRevisionTarget} has already been submitted.`
       : 'Cannot submit now. The first draft has already been submitted.';
     // eslint-disable-next-line react-hooks/exhaustive-deps
     const marketplaceOpenUploadEditor = () => {
       if (!marketplaceCanSubmitDraft) {
         setMarketplaceUploadMessage(marketplaceBlockedUploadMessage);
         return;
       }
       marketplaceDraftInputRef.current?.click();
     };
     useEffect(() => {
       const uploadSection = document.querySelector('.marketplace_workspace_upload');
       if (!uploadSection) return undefined;
       const uploadButton = uploadSection.querySelector(':scope > button');
        const submitButton = uploadSection.querySelector('.marketplace_workspace_submit');
        uploadSection.classList.toggle('marketplace_upload_locked', !marketplaceCanSubmitDraft);
        const guardUpload = (event) => {
          if (marketplaceCanSubmitDraft && (event.currentTarget !== submitButton || marketplaceFilesReady)) return;
          event.preventDefault();
          event.stopImmediatePropagation();
          setMarketplaceUploadMessage(marketplaceCanSubmitDraft ? 'Upload all requested document formats before submitting.' : marketplaceBlockedUploadMessage);
        };
        [uploadButton, submitButton].filter(Boolean).forEach((button) => {
          button.disabled = button === submitButton ? !marketplaceCanSubmitDraft || !marketplaceFilesReady : false;
          button.setAttribute('aria-disabled', String(button.disabled));
         button.addEventListener('click', guardUpload, true);
       });
       return () => {
         [uploadButton, submitButton].filter(Boolean).forEach((button) => button.removeEventListener('click', guardUpload, true));
         uploadSection.classList.remove('marketplace_upload_locked');
       };
      }, [marketplaceCanSubmitDraft, marketplaceBlockedUploadMessage, marketplaceFilesReady]);
        useEffect(() => {
          const input = document.createElement('input');
          input.type = 'file';
           input.accept = '.pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';
           input.multiple = true;
           input.style.display = 'none';
           input.onchange = async (event) => {
             const files = Array.from(event.target.files || []);
             if (!files.length) return;
             const formatError = Marketplace_DraftUploadError(files, [marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].filter(Boolean), marketplaceRequiredFormats);
             if (formatError) {
               setMarketplaceUploadMessage(formatError);
               return;
             }
             if (!(await Promise.all(files.map((file) => Marketplace_IsValidFile(file)))).every(Boolean)) {
               setMarketplaceUploadMessage('One or more files are invalid. Upload a valid PDF or DOCX file.');
               return;
             }
             const selectedUploadFiles = [[marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].filter(Boolean), ...files].flat();
             setMarketplaceUploadMessage(Marketplace_DraftFormatError(selectedUploadFiles, marketplaceRequiredFormats));
            if (marketplaceDraftRevisions.length >= marketplaceRevisionLimit + 1) {
              setMarketplaceUploadMessage(`Revision limit reached. No more than ${marketplaceRevisionLimit} submission${marketplaceRevisionLimit === 1 ? '' : 's'} allowed.`);
              return;
            }
             setMarketplaceDraftFile(selectedUploadFiles[0]);
             setMarketplaceAdditionalDraftFiles(selectedUploadFiles.slice(1));
            setMarketplaceUploadMessage('');
            event.target.value = '';
          };
          document.body.appendChild(input);
          marketplaceDraftInputRef.current = input;
          return () => {
            input.remove();
            marketplaceDraftInputRef.current = null;
          };
         // eslint-disable-next-line react-hooks/exhaustive-deps
         }, [marketplaceDraftRevisions.length, marketplaceRevisionLimit, marketplaceRequiredFormats.pdf, marketplaceRequiredFormats.docx, marketplaceDraftFile, marketplaceAdditionalDraftFiles]);
        useEffect(() => {
           const summary = document.querySelector('.marketplace_workspace_summary');
           if (!summary || summary.querySelector('.marketplace_workspace_summary_edit')) return undefined;
           summary.style.setProperty('position', 'relative', 'important');
           const button = document.createElement('button');
           button.type = 'button';
           button.className = 'marketplace_workspace_summary_edit';
            button.style.setProperty('display', 'none', 'important');
            button.style.setProperty('position', 'absolute', 'important');
            button.style.setProperty('right', '30px', 'important');
            button.style.setProperty('top', '17px', 'important');
            button.style.setProperty('width', '108px', 'important');
            button.style.setProperty('height', '44px', 'important');
            button.style.setProperty('z-index', '5', 'important');
          button.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/></svg>Edit';
           button.onclick = marketplaceOpenUploadEditor;
          summary.appendChild(button);
          return () => button.remove();
         // eslint-disable-next-line react-hooks/exhaustive-deps
         }, [marketplaceDraftInputRef, marketplaceRequestAvailable, marketplaceWorkspaceTab]);
         useEffect(() => {
           const summary = document.querySelector('.marketplace_workspace_summary');
           if (!summary) return undefined;
           const ensureSummaryEdit = () => {
             let button = summary.querySelector('.marketplace_workspace_summary_edit');
             if (!button) {
               button = document.createElement('button');
               button.type = 'button';
               button.className = 'marketplace_workspace_summary_edit';
               button.textContent = 'Edit';
               summary.appendChild(button);
             }
             button.onclick = marketplaceOpenUploadEditor;
              button.style.setProperty('display', 'none', 'important');
             button.style.setProperty('position', 'absolute', 'important');
             button.style.setProperty('right', '30px', 'important');
             button.style.setProperty('top', '17px', 'important');
             button.style.setProperty('z-index', '5', 'important');
           };
           ensureSummaryEdit();
           const observer = new MutationObserver(ensureSummaryEdit);
           observer.observe(summary, { childList: true });
           return () => observer.disconnect();
         }, [marketplaceOpenUploadEditor, marketplaceRequestAvailable, marketplaceWorkspaceTab]);
          useEffect(() => {
            const summaryView = document.querySelector('.marketplace_workspace_summary button');
      const allPostedDocumentButtons = Array.from(document.querySelectorAll('.marketplace_workspace_documents button'));
        document.querySelectorAll('.marketplace_workspace_panel h2').forEach((heading) => {
         if (!heading.classList.contains('marketplace_workspace_heading_safe')) return;
        if (heading.querySelector('.marketplace_workspace_heading_icon')) return;
       const label = heading.textContent || '';
       if (!/^[↗⌕]/.test(label)) return;
       heading.textContent = label.replace(/^[↗⌕]\s*/, '');
       const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
       icon.setAttribute('class', 'marketplace_workspace_heading_icon');
       icon.setAttribute('width', '15');
       icon.setAttribute('height', '15');
       icon.setAttribute('viewBox', '0 0 15 15');
       icon.setAttribute('fill', 'none');
       [['M8.46494 6.53501C7.95284 6.02359 7.25869 5.73633 6.53494 5.73633C5.8112 5.73633 5.11705 6.02359 4.60494 6.53501L2.67432 8.46501C2.16237 8.97696 1.87476 9.67131 1.87476 10.3953C1.87476 11.1193 2.16237 11.8137 2.67432 12.3256C3.18627 12.8376 3.88062 13.1252 4.60463 13.1252C5.32864 13.1252 6.02299 12.8376 6.53494 12.3256L7.49994 11.3606', 'black'], ['M6.53491 8.46519C7.04702 8.97661 7.74117 9.26387 8.46491 9.26387C9.18865 9.26387 9.88281 8.97661 10.3949 8.46519L12.3255 6.53519C12.8375 6.02324 13.1251 5.32888 13.1251 4.60487C13.1251 3.88087 12.8375 3.18651 12.3255 2.67456C11.8136 2.16261 11.1192 1.875 10.3952 1.875C9.67122 1.875 8.97686 2.16261 8.46491 2.67456L7.49991 3.63956', 'black']].forEach(([d, stroke]) => { const path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round'); path.setAttribute('stroke', stroke); icon.appendChild(path); });
        heading.prepend(icon);
      });
       const uploadSection = document.querySelector('.marketplace_workspace_upload');
       const selectedFilesLabel = uploadSection?.querySelector('.marketplace_selected_draft_files') || (uploadSection ? document.createElement('div') : null);
       if (selectedFilesLabel && uploadSection && !selectedFilesLabel.parentElement) {
         selectedFilesLabel.className = 'marketplace_selected_draft_files';
         selectedFilesLabel.setAttribute('aria-label', 'Selected draft files');
         uploadSection.appendChild(selectedFilesLabel);
       }
       if (selectedFilesLabel) {
         selectedFilesLabel.replaceChildren(...[marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].filter(Boolean).map((file) => { const item = document.createElement('span'); item.textContent = file.name; return item; }));
         selectedFilesLabel.style.display = marketplaceDraftFile ? 'flex' : 'none';
       }
       const uploadedDraftLabel = document.querySelector('.marketplace_workspace_upload .marketplace_upload_message, .marketplace_workspace_upload > p');
      let uploadedDraftCloseButton = null;
      if (uploadedDraftLabel && marketplaceUploadMessage && !marketplaceDraftFile) uploadedDraftLabel.classList.add('marketplace_upload_warning');
      if (uploadedDraftLabel && marketplaceSubmittedDraft) uploadedDraftLabel.classList.add('marketplace_upload_submitted');
      if (uploadedDraftLabel && marketplaceSubmittedDraft) uploadedDraftLabel.querySelector('.marketplace_uploaded_draft_close')?.remove();
      const handleUploadedDraftClose = (event) => {
        const closeButton = event.target.closest('.marketplace_uploaded_draft_close');
        const messageRow = event.target.closest('.marketplace_workspace_upload .marketplace_upload_message, .marketplace_workspace_upload > p');
        const clickedCloseArea = messageRow && event.clientX >= messageRow.getBoundingClientRect().right - 56;
       if (!closeButton && !clickedCloseArea) return;
         if (marketplaceSubmittedDraft) return;
         event.preventDefault();
        event.stopPropagation();
        marketplaceClearDraftFile();
      };
      uploadSection?.addEventListener('click', handleUploadedDraftClose, true);
      if (uploadedDraftLabel && !marketplaceSubmittedDraft && !uploadedDraftLabel.querySelector('.marketplace_uploaded_draft_close')) {
        uploadedDraftCloseButton = document.createElement('button');
        uploadedDraftCloseButton.type = 'button';
        uploadedDraftCloseButton.className = 'marketplace_uploaded_draft_close';
        uploadedDraftCloseButton.setAttribute('aria-label', 'Remove uploaded draft');
        uploadedDraftCloseButton.textContent = '×';
        uploadedDraftCloseButton.onclick = (event) => {
          event.preventDefault();
          event.stopPropagation();
          marketplaceClearDraftFile();
        };
        uploadedDraftLabel.appendChild(uploadedDraftCloseButton);
      }
       // Keep React-owned revision cards in their rendered position.
       const workspaceSummary = document.querySelector('.marketplace_workspace_summary');
       workspaceSummary?.style.setProperty('position', 'relative', 'important');
       document.querySelectorAll('.marketplace_workspace_revision_history article').forEach((article) => {
       const versionLabel = article.querySelector(':scope > span');
       if (versionLabel && !versionLabel.querySelector('.marketplace_revision_history_icon')) {
         const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
         icon.setAttribute('class', 'marketplace_revision_history_icon');
         icon.setAttribute('width', '27');
         icon.setAttribute('height', '27');
         icon.setAttribute('viewBox', '0 0 27 27');
         icon.innerHTML = '<rect width="27" height="27" rx="4" fill="#F5B400" fill-opacity="0.13"/><path d="M4.79925 18.0675C5.75086 19.992 7.29458 21.5606 9.20362 22.5428C11.0987 23.5164 13.2597 23.845 15.3585 23.4788C17.4637 23.1083 19.3924 22.0664 20.8564 20.5088C22.3335 18.9361 23.274 16.9357 23.5429 14.7949C23.8154 12.6493 23.4044 10.4723 22.3684 8.57367C21.3418 6.68951 19.7371 5.18498 17.7908 4.2818C15.8577 3.38649 13.6852 3.14633 11.6033 3.5978C9.522 4.04892 7.8165 5.07492 6.40575 6.69717C6.23587 6.87717 5.57888 7.60393 5.03325 8.7008M8.4375 9.00005L4.37738 9.81005L3.375 5.62505M13.5 10.1251V14.625L16.875 16.875" stroke="#9A750E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>';
         versionLabel.prepend(icon);
       }
       const viewButton = article.querySelector('.marketplace_revision_actions button:first-child');
        if (viewButton && !viewButton.querySelector('svg')) {
         const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
         icon.setAttribute('class', 'marketplace_view_button_icon');
         icon.setAttribute('width', '20');
         icon.setAttribute('height', '20');
         icon.setAttribute('viewBox', '0 0 24 24');
         icon.setAttribute('fill', 'none');
         icon.innerHTML = '<path d="M2.4 12C4.45 7.78 7.62 5.67 12 5.67S19.55 7.78 21.6 12C19.55 16.22 16.38 18.33 12 18.33S4.45 16.22 2.4 12Z" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="3" stroke="white" stroke-width="2"/>';
         viewButton.prepend(icon);
       }
       const editButton = article.querySelector('.marketplace_revision_actions .marketplace_revision_edit_button');
       if (editButton && !editButton.querySelector('.marketplace_edit_button_icon')) {
         const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
         icon.setAttribute('class', 'marketplace_edit_button_icon');
         icon.setAttribute('width', '20');
         icon.setAttribute('height', '20');
         icon.setAttribute('viewBox', '0 0 24 24');
         icon.setAttribute('fill', 'none');
          icon.innerHTML = '<path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/>';
          editButton.prepend(icon);
        }
        if (editButton) editButton.onclick = () => marketplaceDraftInputRef.current?.click();
      });
     const postedDocumentsTable = document.querySelector('.marketplace_workspace_documents');
      if (postedDocumentsTable?.dataset.marketplaceDomManaged === 'true') {
       let requesterFiles = marketplaceRequesterFiles;
       if (typeof requesterFiles === 'string') {
         try { requesterFiles = JSON.parse(requesterFiles); } catch (error) { requesterFiles = []; }
       }
       requesterFiles = Array.isArray(requesterFiles) ? requesterFiles : [];
       const rows = [];
        requesterFiles.forEach((file) => rows.push({ name: typeof file === 'string' ? file : file.name || file.file_name, size: typeof file === 'object' ? file.size : 0, date: 'Requester document', source: file }));
       postedDocumentsTable.replaceChildren();
       ['File Name', 'Size', 'Uploaded On', 'Actions'].forEach((label) => { const cell = document.createElement('span'); cell.textContent = label; postedDocumentsTable.appendChild(cell); });
       if (!rows.length) {
         const placeholder = document.createElement('span');
         placeholder.className = 'marketplace_workspace_documents_placeholder';
         placeholder.textContent = 'No documents posted by the requester.';
         placeholder.style.gridColumn = '1 / -1';
         postedDocumentsTable.appendChild(placeholder);
       } else rows.forEach((file) => {
         [file.name || 'Requester document', file.size ? Marketplace_FormatFileSize(file.size) : 'Uploaded', file.date].forEach((value) => { const cell = document.createElement('span'); cell.textContent = value; postedDocumentsTable.appendChild(cell); });
         const actionCell = document.createElement('span');
         const button = document.createElement('button');
         button.type = 'button';
          const source = Marketplace_DraftSource(file.source);
          button.textContent = source ? 'Preview' : 'Preview';
           button.onclick = () => {
             setMarketplaceRevisionDocumentPreview({ ...(file.source || {}), name: file.name || 'Requester document', source });
           };
         actionCell.appendChild(button);
         postedDocumentsTable.appendChild(actionCell);
       });
     }
    const thumbnailPanel = document.querySelector('.marketplace_workspace_draft_preview_body > aside');
    const warnUnavailable = () => Marketplace_EmitToast('info', 'This preview is a sample document. The uploaded file content is not available in the current session.');
    if (summaryView) {
        summaryView.disabled = false;
       summaryView.onclick = () => {
         if (marketplaceSubmittedDraft || marketplaceDraftFile) marketplaceOpenDraftPreview();
         else if (marketplaceDraftRevisions.length) marketplaceOpenRevisionPreview(marketplaceDraftRevisions[marketplaceDraftRevisions.length - 1]);
         else warnUnavailable();
       };
         const summary = summaryView.parentElement;
         summary?.style.setProperty('position', 'relative', 'important');
        summary?.querySelectorAll('.marketplace_workspace_summary_edit').forEach((button) => button.remove());
        if (summary) {
          const summaryEdit = document.createElement('button');
            summaryEdit.type = 'button';
            summaryEdit.className = 'marketplace_workspace_summary_edit';
             summaryEdit.style.setProperty('display', 'none', 'important');
            summaryEdit.style.setProperty('position', 'absolute', 'important');
            summaryEdit.style.setProperty('right', '30px', 'important');
            summaryEdit.style.setProperty('top', '17px', 'important');
            summaryEdit.style.setProperty('width', '108px', 'important');
            summaryEdit.style.setProperty('height', '44px', 'important');
            summaryEdit.style.setProperty('z-index', '5', 'important');
           summaryEdit.innerHTML = '<svg class="marketplace_edit_button_icon" width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/></svg>Edit';
           summaryEdit.onclick = marketplaceOpenUploadEditor;
          summaryEdit.disabled = false;
          summaryEdit.style.opacity = '1';
          summaryEdit.style.cursor = 'pointer';
          summary.appendChild(summaryEdit);
        }
      }
    let cancelled = false;
    const renderPdfThumbnails = async () => {
       if (!thumbnailPanel || thumbnailPanel.dataset.marketplaceDomManaged !== 'true' || !marketplacePreviewDraft || !/\.pdf$/i.test(marketplacePreviewDraft.name)) return;
      try {
        thumbnailPanel.replaceChildren();
        const loadingLabel = document.createElement('small');
        loadingLabel.textContent = 'Loading pages...';
        thumbnailPanel.appendChild(loadingLabel);
        const bytes = new Uint8Array(await marketplacePreviewDraft.arrayBuffer());
        const pdf = await pdfjsLib.getDocument({ data: bytes, disableWorker: true, useWorkerFetch: false, isEvalSupported: false }).promise;
        if (cancelled) return;
        thumbnailPanel.replaceChildren();
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
          const page = await pdf.getPage(pageNumber);
          if (cancelled) return;
          const baseViewport = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: 54 / baseViewport.width });
          const thumb = document.createElement('div');
          thumb.className = 'marketplace_workspace_page_thumb';
          const canvas = document.createElement('canvas');
          canvas.width = viewport.width;
          canvas.height = viewport.height;
          thumb.appendChild(canvas);
          const label = document.createElement('small');
          label.textContent = `Page ${pageNumber}`;
          thumbnailPanel.append(thumb, label);
          await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
        }
        pdf.destroy();
      } catch (error) {
        if (thumbnailPanel) {
          thumbnailPanel.replaceChildren();
          const errorLabel = document.createElement('small');
          errorLabel.textContent = 'Pages unavailable';
          thumbnailPanel.appendChild(errorLabel);
        }
      }
    };
    renderPdfThumbnails();
    return () => {
      cancelled = true;
       if (summaryView) summaryView.onclick = null;
       summaryView?.parentElement?.querySelectorAll('.marketplace_workspace_summary_edit').forEach((button) => button.remove());
       allPostedDocumentButtons.forEach((button) => { button.onclick = null; });
       if (uploadedDraftCloseButton) uploadedDraftCloseButton.onclick = null;
       uploadedDraftLabel?.classList.remove('marketplace_upload_warning');
       uploadedDraftLabel?.classList.remove('marketplace_upload_submitted');
       uploadSection?.removeEventListener('click', handleUploadedDraftClose, true);
     };
  // The preview callback is declared below with the upload handlers.
  // eslint-disable-next-line react-hooks/exhaustive-deps
      }, [marketplaceWorkspaceTab, marketplaceSubmittedDraft, marketplaceDraftFile, marketplaceAdditionalDraftFiles, marketplaceDraftPreviewUrl, marketplacePreviewDraft, marketplaceDraftRevisions, marketplaceIsAdvocate, hasSubmittedDraft, marketplaceRequesterFiles, marketplaceDisplayRequestTitle]);

    useEffect(() => {
      const editButtons = document.querySelectorAll('.marketplace_workspace_revision_history .marketplace_revision_edit_button');
      editButtons.forEach((button) => { button.onclick = () => marketplaceDraftInputRef.current?.click(); });
      document.querySelectorAll('.marketplace_workspace_revision_pending .marketplace_revision_actions button:nth-child(2)').forEach((button) => button.remove());
      return () => editButtons.forEach((button) => { button.onclick = null; });
    }, [marketplaceDraftRevisions, marketplaceRevisionRequested, marketplacePendingRevision]);

    useEffect(() => {
      const viewButton = document.querySelector('.marketplace_workspace_summary > button:not(.marketplace_workspace_summary_edit)');
     if (!viewButton) return undefined;
     const openPreview = () => {
       if (marketplaceSubmittedDraft || marketplaceDraftFile) marketplaceOpenDraftPreview();
       else if (marketplaceDraftRevisions.length) marketplaceOpenRevisionPreview(marketplaceDraftRevisions[marketplaceDraftRevisions.length - 1]);
        else Marketplace_EmitToast('info', 'No submitted draft is available to preview yet.');
     };
     viewButton.addEventListener('click', openPreview);
     return () => viewButton.removeEventListener('click', openPreview);
   // eslint-disable-next-line react-hooks/exhaustive-deps
   }, [marketplaceSubmittedDraft, marketplaceDraftFile, marketplaceDraftRevisions]);

    if (!marketplaceSelectedRequest && marketplaceWorkspaceTab === 'upload') {
    const marketplaceWorkingRequirements = marketplacePublishedRequirements.filter((request) => request.user_id == null || String(request.user_id) !== String(marketplaceCurrentUserId));
     return <MarketplaceAdvocateRequestList requirements={marketplaceWorkingRequirements} onSelect={(request) => { setMarketplaceSelectedRequest(request); onSelectRequest?.(request); }} onBack={onBack} onNeedDraft={onNeedDraft} onAssignments={onAssignments} onDraftRequest={() => { setMarketplaceWorkspaceTab('request'); onWorkspaceTabChange?.('request'); }} onReviewBids={() => { setMarketplaceWorkspaceTab('bids'); onWorkspaceTabChange?.('bids'); }} actionLabel="Upload Draft" />;
  }

     const marketplaceSelectDraft = async (event) => {
      if (!marketplaceCanSubmitDraft) return;
      if (marketplaceDraftRevisions.length >= marketplaceRevisionLimit + 1) {
      setMarketplaceUploadMessage(`Revision limit reached. No more than ${marketplaceRevisionLimit} submission${marketplaceRevisionLimit === 1 ? '' : 's'} allowed.`);
      return;
    }
     const files = Array.from(event.target.files || []);
     if (!files.length) return;
     const formatError = Marketplace_DraftUploadError(files, [marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].filter(Boolean), marketplaceRequiredFormats);
     if (formatError) {
       setMarketplaceUploadMessage(formatError);
       return;
     }
     if (!(await Promise.all(files.map((file) => Marketplace_IsValidFile(file)))).every(Boolean)) {
       setMarketplaceUploadMessage('One or more files are invalid. Upload a valid PDF or DOCX file.');
       return;
     }
     const selectedUploadFiles = [[marketplaceDraftFile, ...marketplaceAdditionalDraftFiles].filter(Boolean), ...files].flat();
     setMarketplaceUploadMessage(Marketplace_DraftFormatError(selectedUploadFiles, marketplaceRequiredFormats));
       setMarketplaceDraftFile(selectedUploadFiles[0]);
       setMarketplaceAdditionalDraftFiles(selectedUploadFiles.slice(1));
       setMarketplaceInlineRevisionPreview(null);
       setMarketplaceDraftPreviewUrl('');
      setMarketplaceUploadMessage('');
      event.target.value = '';
    };
   const marketplaceClearDraftFile = () => {
      setMarketplaceDraftFile(null);
      setMarketplaceAdditionalDraftFiles([]);
     setMarketplaceSubmittedDraft(null);
     setMarketplaceInlineRevisionPreview(null);
     setMarketplaceDraftPreviewUrl('');
     setMarketplaceUploadMessage('');
     if (marketplaceDraftInputRef.current) marketplaceDraftInputRef.current.value = '';
   };

    const marketplaceSubmitDraft = async () => {
      if (!marketplaceCanSubmitDraft) return;
      const submitRequirementId = marketplaceSelectedRequest?.requirement_id
       || marketplaceSelectedRequest?.requirement?.requirement_id
       || marketplaceSelectedRequest?.requirement?.id
       || marketplaceSelectedRequest?.id
       || requirementId;
     if (!submitRequirementId) {
       setMarketplaceUploadMessage('Select a project before submitting the draft.');
       setMarketplaceSubmitConfirmation(false);
       return;
     }
     if (marketplaceDraftRevisions.length >= marketplaceRevisionLimit + 1) {
      setMarketplaceUploadMessage(`The revision limit of ${marketplaceRevisionLimit} has been reached.`);
      setMarketplaceSubmitConfirmation(false);
      return;
    }
     if (!marketplaceDraftFile) {
        return;
      }
      const selectedFiles = [marketplaceDraftFile, ...marketplaceAdditionalDraftFiles];
      const formatError = Marketplace_DraftFormatError(selectedFiles, marketplaceRequiredFormats);
      if (formatError) {
        setMarketplaceUploadMessage(formatError);
        setMarketplaceSubmitConfirmation(false);
        return;
      }
    if (!marketplaceSubmitConfirmation) {
      setMarketplaceSubmitConfirmation(true);
      return;
    }
    setMarketplaceSubmitConfirmation(false);
     const fileDataList = await Promise.all(selectedFiles.map((file) => new Promise((resolve, reject) => {
       const reader = new FileReader();
       reader.onload = () => resolve(reader.result);
       reader.onerror = reject;
       reader.readAsDataURL(file);
     })));
     const fileData = fileDataList[0];
     const submittedFiles = selectedFiles.map((file, index) => ({ fileName: file.name, fileType: file.type || 'application/octet-stream', fileData: fileDataList[index] }));
    const submitRevision = (result) => {
      const revisionNumber = Number(result.revision_number) || marketplaceDraftRevisions.length + 1;
        setMarketplaceDraftRevisions((current) => [...current, { id: `local-${Date.now()}`, file_name: marketplaceDraftFile.name, file_type: marketplaceDraftFile.type, file_data: fileData, additional_files: submittedFiles.slice(1), dataUrl: fileData, revision_number: revisionNumber, created_at: new Date().toISOString() }]);
        const previewFile = submittedFiles.find((file) => marketplaceRequiredFormats.pdf ? /\.pdf$/i.test(file.fileName) : /\.docx$/i.test(file.fileName)) || submittedFiles[0];
        setMarketplaceSubmittedDraft({ name: previewFile.fileName, type: previewFile.fileType, file_data: previewFile.fileData, dataUrl: previewFile.fileData });
       setMarketplaceUploadMessage('');
       Marketplace_EmitToast('success', 'You have successfully submitted the file.');
    };
     if (!Number.isInteger(Number(submitRequirementId)) || Number(submitRequirementId) <= 0) {
       const localRevisionNumber = marketplaceDraftRevisions.length + 1;
        const localRevision = { id: `local-${Date.now()}`, requirement_id: submitRequirementId, file_name: marketplaceDraftFile.name, file_type: marketplaceDraftFile.type, file_data: fileData, additional_files: submittedFiles.slice(1), dataUrl: fileData, revision_number: localRevisionNumber, created_at: new Date().toISOString() };
       Marketplace_SaveLocalDraft(submitRequirementId, localRevision);
       submitRevision(localRevision);
       Marketplace_SaveLocalNotification({
         id: `local-draft-${submitRequirementId}-${Date.now()}`,
         requirement_id: submitRequirementId,
        type: 'draft_completed',
         title: localRevisionNumber === 1 ? 'Initial draft completed' : `Revision ${localRevisionNumber - 1} completed`,
         message: `${localRevisionNumber === 1 ? 'Initial draft completed' : `Revision ${localRevisionNumber - 1} completed`} for ${requestTitle || 'the legal draft'}.`,
        is_read: 0,
        created_at: new Date().toISOString(),
      });
      return;
    }
      Marketplace_Api(`/marketplace/requirements/${submitRequirementId}/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
         Authorization: `Bearer ${sessionStorage.getItem('authToken') || localStorage.getItem('authToken') || ''}`,
      },
          body: JSON.stringify({ ...submittedFiles[0], files: submittedFiles }),
    }).then(async (response) => {
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to submit the draft.');
      submitRevision(result);
    }).catch((error) => setMarketplaceUploadMessage(error.message));
  };

   const marketplaceOpenDraftPreview = () => {
     setMarketplaceInlineRevisionPreview(null);
     const previewableDraft = marketplaceSubmittedDraft || marketplaceDraftFile;
     if (!previewableDraft) {
       setMarketplaceUploadMessage('This draft file is not available for preview in the current session.');
       return;
     }
     try {
       const source = typeof previewableDraft.arrayBuffer === 'function'
         ? window.URL.createObjectURL(previewableDraft)
         : Marketplace_DraftSource(previewableDraft);
       if (!source) throw new Error('Missing draft source');
       setMarketplaceDraftPreviewUrl(`${source}#toolbar=0&navpanes=0&scrollbar=0&view=FitH`);
    } catch (error) {
      setMarketplaceUploadMessage('Unable to open this draft preview. Please upload the file again.');
    }
  };

  const marketplaceCloseDraftPreview = () => {
    if (marketplaceDraftPreviewUrl) window.URL.revokeObjectURL(marketplaceDraftPreviewUrl.split('#')[0]);
    setMarketplaceDraftPreviewUrl('');
  };
  const marketplaceSubmitRequestBid = () => {
     const requirement = marketplacePublishedRequirements.find((item) => String(item.id) === String(marketplaceRequestBidId));
    if (!requirement) return;
    Marketplace_Api(`/marketplace/requirements/${requirement.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}`,
      },
      body: JSON.stringify({ amount: Number(marketplaceRequestBidAmount) }),
    }).then(async (response) => {
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to submit the bid.');
        const sharedBidIds = JSON.parse(localStorage.getItem('marketplaceSharedBidIds') || '[]');
        if (!sharedBidIds.includes(requirement.id)) localStorage.setItem('marketplaceSharedBidIds', JSON.stringify([...sharedBidIds, requirement.id]));
         const sharedBidAmounts = { ...JSON.parse(localStorage.getItem('marketplaceSharedBidAmounts') || '{}'), [requirement.id]: Number(marketplaceRequestBidAmount) };
         localStorage.setItem('marketplaceSharedBidAmounts', JSON.stringify(sharedBidAmounts));
         window.dispatchEvent(new Event('marketplace-bid-shared'));
      setMarketplaceRequestBidConfirmation(false);
      setMarketplaceRequestBidId(null);
      setMarketplaceRequestBidAmount('');
    }).catch((error) => {
      setMarketplaceRequestBidConfirmation(false);
      setMarketplaceUploadMessage(error.message);
    });
  };
  const marketplaceIsPdfPreview = Boolean(marketplacePreviewDraft?.name?.toLowerCase().endsWith('.pdf'));
  if (marketplaceWorkspaceTab === 'bids') {
       return <MarketplaceAdvocateQuotes requestTitle={requestTitle} initialRequirement={marketplaceSelectedRequest} hasBids={hasBids} onConfirmPay={onConfirmPay} onSelectRequirement={onSelectRequest} onWorkspace={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); setMarketplaceShowProjectList(true); setMarketplaceWorkspaceTab('upload'); onWorkspace?.(); }} onDraftRequest={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); setMarketplaceShowProjectList(true); setMarketplaceWorkspaceTab('request'); onWorkspaceTabChange?.('request'); }} onNeedDraft={onNeedDraft} onAssignments={onAssignments} onBack={onBack} embedded activeTopTab="workspace" />;
  }
   if (marketplaceWorkspaceTab === 'upload' && (marketplaceShowProjectList || !marketplaceSelectedRequest)) {
     return <MarketplaceAdvocateRequestList
      requirements={marketplacePublishedRequirements}
       onSelect={(request) => { setMarketplaceShowProjectList(false); setMarketplaceSelectedRequest({ ...request, is_work: true, workspace_role: 'advocate' }); window.history.replaceState({}, '', '/marketplace/uploaddraft'); setMarketplaceRequestAvailable(true); }}
      onBack={onBack}
      onNeedDraft={onNeedDraft}
      onAssignments={onAssignments}
       onDraftRequest={() => { setMarketplaceWorkspaceTab('request'); onWorkspaceTabChange?.('request'); }}
       onReviewBids={() => { setMarketplaceWorkspaceTab('bids'); onWorkspaceTabChange?.('bids'); }}
      actionLabel="Open Upload Draft"
    />;
  }
   return (
      <div className={`marketplace_workspace_page${marketplaceWorkspaceTab === 'bids' ? ' marketplace_workspace_page_bids' : ''}${marketplaceIsAdvocate ? '' : ' marketplace_workspace_requester'}`}>
           {marketplaceWorkspaceTab === 'request' && marketplacePublishedRequirementsLoading && <div className="marketplace_workspace_empty marketplace_workspace_loading"><strong>Loading draft requests...</strong><p>Fetching available draft requests.</p></div>}
      {marketplaceUploadMessage && <div className="marketplace_form_error marketplace_workspace_upload_message" role="alert"><span>{marketplaceUploadMessage}</span><button type="button" aria-label="Close warning" onClick={() => setMarketplaceUploadMessage('')}>×</button></div>}
      {marketplaceSubmitConfirmation && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_submit_confirmation" role="dialog" aria-modal="true" aria-labelledby="marketplace_submit_confirmation_title"><h2 id="marketplace_submit_confirmation_title">Confirm draft submission</h2><p>This draft will be submitted to the customer. Please verify the document before continuing.</p><div><button type="button" onClick={() => setMarketplaceSubmitConfirmation(false)}>Cancel</button><button type="button" onClick={marketplaceSubmitDraft}>Confirm &amp; Submit</button></div></div></div>}
       <div className="marketplace_quotes_topbar"><button type="button" onClick={onBack}>← Back to Marketplace</button><div><button type="button" onClick={onNeedDraft}>Need a Legal Draft</button><button type="button" onClick={onAssignments}>My Posts</button><button className="marketplace_quotes_tab_active" type="button">Workspace</button></div></div>
             {marketplaceWorkspaceTab === 'upload' && <><h1>Advocate Workspace</h1><p className="marketplace_workspace_subtitle">Collaborate with your advocate on JB-LM-20261008-001.</p><div className="marketplace_workspace_advocate"><strong>DA</strong><div><h2>Demo Advocate <em><span aria-hidden="true">✓</span> Verified Advocate</em></h2><p>Commercial &amp; Corporate Law</p></div><span><small>ORDER</small><b>{marketplaceDisplayRequestTitle}</b><mark>Draft Status: In Progress</mark></span></div>{marketplaceRevisionRequested && <div className="marketplace_revision_reason marketplace_workspace_revision_notice"><b>Revision requested</b><span>{Marketplace_RevisionData(marketplaceSelectedRequest).reason || 'The client requested changes to the submitted draft.'}</span>{!['revision_submitted', 'full_draft_completed', 'completed'].includes(String(marketplaceSelectedRequest?.status || '').toLowerCase()) && Marketplace_RevisionData(marketplaceSelectedRequest).deadline_at && <MarketplaceRevisionCountdown deadlineAt={Marketplace_RevisionData(marketplaceSelectedRequest).deadline_at} />}</div>}</>}
           {marketplaceWorkspaceTab === 'bids' && <MarketplaceAdvocateQuotes requestTitle={requestTitle} initialRequirement={marketplaceSelectedRequest} hasBids={hasBids} onConfirmPay={onConfirmPay} onSelectRequirement={onSelectRequest} onWorkspace={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); setMarketplaceWorkspaceTab('upload'); onWorkspaceTabChange?.('upload'); }} onDraftRequest={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); setMarketplaceWorkspaceTab('request'); onWorkspaceTabChange?.('request'); }} onNeedDraft={onNeedDraft} onAssignments={() => { setMarketplaceWorkspaceTab('bids'); onWorkspaceTabChange?.('bids'); }} onBack={onBack} embedded />}
         <div className="marketplace_workspace_tabs"><button className={marketplaceWorkspaceTab === 'upload' ? 'marketplace_workspace_tab_active' : ''} type="button" onClick={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); window.history.replaceState({}, '', '/marketplace/uploaddraft'); setMarketplaceWorkspaceTab('upload'); onWorkspaceTabChange?.('upload'); marketplaceUploadSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Upload a Draft</button><button className={marketplaceWorkspaceTab === 'request' ? 'marketplace_workspace_tab_active' : ''} type="button" onClick={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); window.history.replaceState({}, '', '/marketplace/draftrequest'); setMarketplaceWorkspaceTab('request'); onWorkspaceTabChange?.('request'); marketplaceRequestSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Draft Request</button><button className={marketplaceWorkspaceTab === 'bids' ? 'marketplace_workspace_tab_active' : ''} type="button" onClick={() => { setMarketplaceSelectedRequest(null); onSelectRequest?.(null); window.history.replaceState({}, '', '/marketplace/biddings'); setMarketplaceWorkspaceTab('bids'); onWorkspaceTabChange?.('bids'); }}>Review &amp; Accept Bids</button></div>
        {marketplaceRequestAvailable || marketplaceWorkspaceTab === 'upload' ? <><div ref={marketplaceRequestSectionRef} className="marketplace_workspace_summary"><span><small>REQUEST</small><b>{requestTitle || 'Commercial Lease Agreement'}</b></span><span><small>REQUIRED BY</small><b>15 Oct 2026</b></span><button type="button"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21.2571 10.962C21.7311 11.582 21.7311 12.419 21.2571 13.038C19.7641 14.987 16.1821 19 12.0001 19C7.81806 19 4.23606 14.987 2.74306 13.038C2.51211 12.7413 2.38672 12.376 2.74306 10.962C4.23606 9.013 7.81806 5 12.0001 5C16.1821 5 19.7641 9.013 21.2571 10.962Z" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" stroke="white"/><path d="M15 12C15 13.6569 13.6569 15 12 15C10.3431 15 9 13.6569 9 12C9 10.3431 10.3431 10 12 10C12 10.3431 15 12 15 12Z" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" stroke="white"/></svg> View</button></div>
             {(marketplaceRevisionRequested && (marketplaceHistoryDrafts.length > 0 || marketplacePendingRevisionCard)) && <MarketplaceVersionHistory revisions={marketplaceHistoryDrafts} revisionLimit={marketplaceRevisionLimit} requested={true} pendingRevision={marketplacePendingRevisionCard} onUpload={() => marketplaceDraftInputRef.current?.click()} onView={(revision) => revision.id === 'initial-draft' && marketplaceSubmittedDraft ? marketplaceOpenDraftPreview() : marketplaceOpenRevisionPreview(revision)} onEdit={() => marketplaceOpenUploadEditor()} />}
        <section className="marketplace_workspace_panel marketplace_workspace_requirements"><h2>Client Requirements</h2><div><p><b>Document Type</b><br />{marketplaceDisplayRequestTitle || 'Legal Draft'}</p><p><b>Client Brief</b><br />{marketplaceSelectedRequest?.description || 'No client brief was provided for this project.'}</p><div className="marketplace_workspace_requirement_meta"><p><b>Jurisdiction</b><br />{marketplaceSelectedRequest?.jurisdiction || 'Not specified'}</p><p><b>{marketplaceSelectedRequest?.required_by || 'Required by'}</b><br />Required by</p></div></div></section>
        {marketplaceDraftPreviewUrl && marketplacePreviewDraft && <section className="marketplace_workspace_draft_preview"><header><span>▧</span><div><strong>{marketplacePreviewDraft.name}</strong><small>{Marketplace_FormatFileSize(marketplacePreviewDraft.size)} · Uploaded just now</small></div></header><div className="marketplace_workspace_draft_preview_body"><aside><div className="marketplace_workspace_page_thumb"><i /><i /><i /><i /><i /></div><small>Page 1</small><div className="marketplace_workspace_page_thumb"><i /><i /><i /><i /><i /></div><small>Page 2</small><div className="marketplace_workspace_page_thumb"><i /><i /><i /><i /><i /></div><small>Page 3</small></aside><div className="marketplace_workspace_draft_document">{marketplaceIsPdfPreview ? <iframe title={marketplacePreviewDraft.name} src={marketplaceDraftPreviewUrl} /> : <MarketplaceDocxPreview source={marketplaceDraftPreviewUrl} name={marketplacePreviewDraft.name} />}</div></div></section>}
         <section className="marketplace_workspace_panel"><h2><svg className="marketplace_workspace_heading_icon" width="15" height="15" viewBox="0 0 15 15" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M8.46494 6.53501C7.95284 6.02359 7.25869 5.73633 6.53494 5.73633C5.8112 5.73633 5.11705 6.02359 4.60494 6.53501L2.67432 8.46501C2.16237 8.97696 1.87476 9.67131 1.87476 10.3953C1.87476 11.1193 2.16237 11.8137 2.67432 12.3256C3.18627 12.8376 3.88062 13.1252 4.60463 13.1252C5.32864 13.1252 6.02299 12.8376 6.53494 12.3256L7.49994 11.3606" stroke-linecap="round" stroke-linejoin="round" stroke="black"/><path d="M6.53491 8.46519C7.04702 8.97661 7.74117 9.26387 8.46491 9.26387C9.18865 9.26387 9.88281 8.97661 10.3949 8.46519L12.3255 6.53519C12.8375 6.02324 13.1251 5.32888 13.1251 4.60487C13.1251 3.88087 12.8375 3.18651 12.3255 2.67456C11.8136 2.16261 11.1192 1.875 10.3952 1.875C9.67122 1.875 8.97686 2.16261 8.46491 2.67456L7.49991 3.63956" stroke-linecap="round" stroke-linejoin="round" stroke="black"/></svg> Posted Documents</h2><div className="marketplace_workspace_documents"><span>File Name</span><span>Size</span><span>Uploaded On</span><span>Actions</span><MarketplaceRequesterDocuments files={marketplaceRequesterFiles} onPreview={(file) => setMarketplaceRevisionDocumentPreview({ ...file, name: file.name || file.file_name || 'Requester document', source: Marketplace_DraftSource(file) })} /></div></section>
      <section ref={marketplaceUploadSectionRef} className="marketplace_workspace_panel marketplace_workspace_upload"><h2>⌕ Upload Completed Draft</h2><button type="button" onClick={() => marketplaceDraftInputRef.current?.click()}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8.09839 7.17198C8.0867 7.15704 8.07176 7.14496 8.05471 7.13665C8.03765 7.12834 8.01893 7.12402 7.99996 7.12402C7.98098 7.12402 7.96226 7.12834 7.94521 7.13665C7.92815 7.14496 7.91321 7.15704 7.90152 7.17198L6.15152 9.38605C6.13709 9.40447 6.12814 9.42658 6.13765 9.51764C6.14792 9.53867 6.16389 9.55638 6.18375 9.56875C6.20361 9.58112 6.22656 9.58766 6.24996 9.58761H7.40464V13.3751C7.40464 13.4439 7.46089 13.5001 7.52964 13.5001H8.46714C8.53589 13.5001 8.59214 13.4439 8.59214 13.3751V9.58917H9.74996C9.85464 9.58917 9.91246 9.46886 9.84839 9.38761L8.09839 7.17198Z" fill="#5F5D58"/><path d="M12.6781 5.72969C11.9625 3.84219 10.1391 2.5 8.00313 2.5C5.86719 2.5 4.04375 3.84063 3.32812 5.72813C1.98906 6.07969 1 7.3 1 8.75C1 10.4766 2.39844 11.875 4.12344 11.875H4.75C4.81875 11.875 4.875 11.8188 4.875 11.75V10.8125C4.875 10.7437 4.81875 10.6875 4.75 10.6875H4.12344C3.59687 10.6875 3.10156 10.4781 2.73281 10.0984C2.36562 9.72031 2.17031 9.21094 2.1875 8.68281C2.20156 8.27031 2.34219 7.88281 2.59687 7.55625C2.85781 7.22344 3.22344 6.98125 3.62969 6.87344L4.22188 6.71875L4.43906 6.14687C4.57344 5.79062 4.76094 5.45781 4.99687 5.15625C5.2298 4.85736 5.50571 4.59461 5.81563 4.37656C6.45781 3.925 7.21406 3.68594 8.00313 3.68594C8.79219 3.68594 9.54844 3.925 10.1906 4.37656C10.5016 4.59531 10.7766 4.85781 11.0094 5.15625C11.2453 5.45781 11.4328 5.79219 11.5672 6.14687L11.7828 6.71719L12.3734 6.87344C13.2203 7.10156 13.8125 7.87187 13.8125 8.75C13.8125 9.26719 13.6109 9.75469 13.2453 10.1203C13.066 10.3007 12.8527 10.4437 12.6178 10.541C12.3828 10.6384 12.1309 10.6882 11.8766 10.6875H11.25C11.1812 10.6875 11.125 10.7437 11.125 10.8125V11.75C11.125 11.8188 11.1812 11.875 11.25 11.875H11.8766C13.6016 11.875 15 10.4766 15 8.75C15 7.30156 14.0141 6.08281 12.6781 5.72969Z" fill="#5F5D58"/></svg><span>Drag Your Completed Draft Here or <b>Browse Files</b></span><small>Accepted Format DOCX <i>|</i> Max File Size : 25 MB</small></button><input ref={marketplaceDraftInputRef} type="file" accept=".pdf,.doc,.docx" onChange={marketplaceSelectDraft} />{marketplaceDraftFile && <p>{marketplaceDraftFile.name}</p>}{marketplaceUploadMessage && <small className="marketplace_upload_message">{marketplaceUploadMessage}</small>}</section>
         <button className="marketplace_workspace_submit" type="button" onClick={marketplaceSubmitDraft} disabled={!marketplaceCanSubmitDraft}>Upload &amp; Submit</button></> : marketplacePublishedRequirements.length ? <MarketplaceDraftRequestCards requirements={marketplacePublishedRequirements} bidId={marketplaceRequestBidId} bidAmount={marketplaceRequestBidAmount} onStartBid={(id) => { setMarketplaceRequestBidId(id); setMarketplaceRequestBidAmount(''); }} onAmountChange={setMarketplaceRequestBidAmount} onBidEnter={(event) => { if (event.key === 'Enter' && Number(marketplaceRequestBidAmount) > 0) setMarketplaceRequestBidConfirmation(true); }} onViewDetails={setMarketplaceRequestPreview} /> : <div className="marketplace_workspace_empty"><strong>No draft request selected</strong><p>Published draft requests from other users appear here for you to review and bid on.</p><button type="button" onClick={onReviewBids}>Review Draft Requests</button></div>}
        {marketplaceRequestBidConfirmation && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_bid_confirmation" role="dialog" aria-modal="true"><h2>Confirm your bid</h2><p>₹{marketplaceRequestBidAmount} will be submitted as your bid to the customer.</p><div><button type="button" onClick={() => setMarketplaceRequestBidConfirmation(false)}>No</button><button type="button" onClick={marketplaceSubmitRequestBid}>Yes</button></div></div></div>}
        {marketplaceRequestPreview && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplaceRequestPreview(null)}><div className="marketplace_preview_modal marketplace_requirement_preview" role="dialog" aria-modal="true" aria-labelledby="workspace_requirement_preview_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceRequestPreview(null)}>×</button><div className="marketplace_review_card_heading"><span>REQUEST DETAILS</span></div><h2 id="workspace_requirement_preview_title">{marketplaceRequestPreview.title}</h2><p>{marketplaceRequestPreview.description || 'No description provided.'}</p><div className="marketplace_requirement_preview_columns"><section><span>DELIVERY</span><p><b>Required By</b><strong>{marketplaceRequestPreview.required_by || 'Not specified'}</strong></p><p><b>Preferred Delivery</b><strong>{marketplaceRequestPreview.delivery_time || 'Not specified'}</strong></p></section><section><span>DELIVERABLES &amp; REVISIONS</span><p><b>Formats</b><strong>DOC + PDF</strong></p><p><b>Revision allowance</b><strong>2 Revisions</strong></p></section></div><section><span>ADDITIONAL REQUIREMENTS</span><p>{marketplaceRequestPreview.notes || 'No additional requirements provided.'}</p></section><section><span>SUPPORTING DOCUMENTS</span><MarketplaceRequirementFiles files={marketplaceRequestPreview.files} /></section></div></div>}
        {marketplaceRevisionDocumentPreview && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplaceRevisionDocumentPreview(null)}><div className="marketplace_preview_modal marketplace_document_preview" role="dialog" aria-modal="true" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceRevisionDocumentPreview(null)}>×</button><h2>{marketplaceRevisionDocumentPreview.name}</h2>{marketplaceRevisionDocumentPreview.source ? (/\.pdf($|\?)/i.test(marketplaceRevisionDocumentPreview.name) || String(marketplaceRevisionDocumentPreview.source).startsWith('data:application/pdf') ? <iframe title={marketplaceRevisionDocumentPreview.name} src={marketplaceRevisionDocumentPreview.source} /> : /\.docx$/i.test(marketplaceRevisionDocumentPreview.name) ? <MarketplaceDocxPreview source={marketplaceRevisionDocumentPreview.source} name={marketplaceRevisionDocumentPreview.name} /> : <div className="marketplace_document_preview_fallback"><p>Preview is unavailable for this file type.</p><a href={marketplaceRevisionDocumentPreview.source} download={marketplaceRevisionDocumentPreview.name}>Download document</a></div>) : <div className="marketplace_document_preview_fallback"><p>The document content is not available in this session.</p><strong>{marketplaceRevisionDocumentPreview.name}</strong></div>}</div></div>}
        {marketplaceDraftPreviewUrl && marketplacePreviewDraft && <div className="marketplace_preview_backdrop" role="presentation" onClick={marketplaceCloseDraftPreview}><div className="marketplace_preview_modal marketplace_document_preview" role="dialog" aria-modal="true" aria-labelledby="marketplace_document_preview_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={marketplaceCloseDraftPreview}>×</button><h2 id="marketplace_document_preview_title">{marketplacePreviewDraft.name}</h2>{marketplaceIsPdfPreview ? <iframe title={marketplacePreviewDraft.name} src={marketplaceDraftPreviewUrl} /> : <MarketplaceDocxPreview source={marketplaceDraftPreviewUrl} name={marketplacePreviewDraft.name} />}</div></div>}
      </div>
    );
  }

function MarketplaceNotifications({ onBack, onOpen, onUnreadChange }) {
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

function MarketplacePostRequirement({ onBack, onReview, onPublish }) {
  const [marketplaceFormValues, setMarketplaceFormValues] = useState({
    title: '',
    description: '',
    requiredBy: '',
    deliveryTime: '',
     revisionAttempts: 2,
    notes: '',
  });
  const [marketplaceSelectedFormats, setMarketplaceSelectedFormats] = useState({ doc: false, pdf: false });
  const [marketplaceUploadedFiles, setMarketplaceUploadedFiles] = useState([]);
  const [marketplaceUploadError, setMarketplaceUploadError] = useState('');
  const [marketplaceFormErrors, setMarketplaceFormErrors] = useState([]);
  const marketplaceFileInputRef = useRef(null);
  const [marketplaceIsReview, setMarketplaceIsReview] = useState(false);
  const [marketplaceWholeEditSnapshot, setMarketplaceWholeEditSnapshot] = useState(null);

  const marketplaceUpdateField = (field, value) => {
    if (field === 'title' && value.length > Marketplace_MaxTitleLength) return;
    if (field === 'description' && value.length > Marketplace_MaxDescriptionLength) return;
    setMarketplaceFormErrors([]);
    setMarketplaceFormValues((current) => ({ ...current, [field]: value }));
  };

  const marketplaceFillSampleRequirement = () => {
    setMarketplaceFormErrors([]);
    setMarketplaceFormValues({
      title: 'Commercial Lease Agreement',
      description: 'Prepare a comprehensive commercial lease agreement covering rent, security deposit, termination, renewal, maintenance responsibilities, indemnity, dispute resolution, and applicable legal clauses.',
      requiredBy: Marketplace_FutureDate(),
      deliveryTime: '18:00',
              revisionAttempts: 2,
      notes: 'Include a 3-year lock-in period, 5% annual rent escalation and a fit-out period of 45 days. Stamp duty to be shared equally.',
    });
    setMarketplaceSelectedFormats({ doc: true, pdf: true });
  };

  const marketplaceHandleFileUpload = async (event) => {
    const marketplaceNewFiles = Array.from(event.target.files || []);
    event.target.value = '';
    const marketplaceRemainingSlots = 5 - marketplaceUploadedFiles.length;
    const marketplaceCurrentBytes = marketplaceUploadedFiles.reduce((total, file) => total + file.size, 0);
    const marketplaceIncomingBytes = marketplaceNewFiles.reduce((total, file) => total + file.size, 0);
    const marketplaceFileValidity = await Promise.all(marketplaceNewFiles.map(Marketplace_IsValidFile));
    const marketplaceInvalidFile = marketplaceNewFiles.find((_, index) => !marketplaceFileValidity[index]);
    const marketplaceFileKey = (file) => `${file.name.trim().toLowerCase()}:${file.size}`;
    const marketplaceDuplicateFile = marketplaceNewFiles.find((file) => marketplaceUploadedFiles.some((existingFile) => marketplaceFileKey(existingFile) === marketplaceFileKey(file)));
    const marketplaceIncomingKeys = marketplaceNewFiles.map(marketplaceFileKey);
    const marketplaceHasIncomingDuplicate = new Set(marketplaceIncomingKeys).size !== marketplaceIncomingKeys.length;

    if (marketplaceNewFiles.length > marketplaceRemainingSlots) {
      setMarketplaceUploadError('You can upload up to 5 documents.');
    } else if (marketplaceInvalidFile) {
      setMarketplaceUploadError('Only non-empty PDF, DOC, or DOCX files are allowed.');
    } else if (marketplaceDuplicateFile || marketplaceHasIncomingDuplicate) {
      setMarketplaceUploadError('The same document cannot be uploaded more than once.');
    } else if (marketplaceCurrentBytes + marketplaceIncomingBytes > Marketplace_MaxUploadBytes) {
      setMarketplaceUploadError('The total upload size cannot exceed 50 MB.');
    } else {
      setMarketplaceUploadError('');
      setMarketplaceUploadedFiles((current) => [...current, ...marketplaceNewFiles]);
    }
  };

  const marketplaceRemoveFile = (fileToRemove) => {
    setMarketplaceUploadedFiles((current) => current.filter((file) => file !== fileToRemove));
    setMarketplaceUploadError('');
  };

  const marketplaceValidateForm = () => {
    const title = marketplaceFormValues.title.trim();
    const description = marketplaceFormValues.description.trim();
    const minimumDate = Marketplace_FutureDate();
    const errors = [];
    if (!title) errors.push('Request title is required.');
    if (!description) errors.push('Scope / Description is required.');
    else if (description.length < Marketplace_MinDescriptionLength) errors.push(`Scope / Description must be at least ${Marketplace_MinDescriptionLength} characters.`);
    if (!marketplaceFormValues.requiredBy) errors.push('Required By is required.');
    else if (marketplaceFormValues.requiredBy < minimumDate) errors.push('Required By must be a future date.');
    if (!marketplaceSelectedFormats.doc && !marketplaceSelectedFormats.pdf) errors.push('Select at least one delivery format.');
    return errors;
  };

  const marketplacePublish = async () => {
    const validationErrors = marketplaceValidateForm();
    if (validationErrors.length) throw new Error(validationErrors.join(' '));
    const fileMetadata = await Promise.all(marketplaceUploadedFiles.map(async (file) => ({
      name: file.name,
      size: file.size,
      type: file.type,
      dataUrl: await Marketplace_ReadFileAsDataUrl(file),
    })));
    const response = await Marketplace_Api(`/marketplace/requirements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}`,
      },
       body: JSON.stringify({ ...marketplaceFormValues, formats: marketplaceSelectedFormats, files: fileMetadata, fileMetadata }),
    });
    const result = await Marketplace_ReadResponse(response);
    if (!response.ok) throw new Error(result.message || 'Unable to publish the requirement.');
    return result;
  };

  const marketplaceStartWholeEdit = () => {
    setMarketplaceWholeEditSnapshot({
      values: marketplaceFormValues,
      formats: marketplaceSelectedFormats,
      files: marketplaceUploadedFiles,
    });
    setMarketplaceIsReview(false);
  };

  const marketplaceCancelWholeEdit = () => {
    if (marketplaceWholeEditSnapshot) {
      setMarketplaceFormValues(marketplaceWholeEditSnapshot.values);
      setMarketplaceSelectedFormats(marketplaceWholeEditSnapshot.formats);
      setMarketplaceUploadedFiles(marketplaceWholeEditSnapshot.files);
    }
    setMarketplaceWholeEditSnapshot(null);
    setMarketplaceIsReview(true);
  };

  const marketplaceSaveWholeEdit = () => {
    const validationErrors = marketplaceValidateForm();
    if (validationErrors.length) {
      setMarketplaceFormErrors(validationErrors);
      return;
    }
    setMarketplaceFormErrors([]);
    setMarketplaceWholeEditSnapshot(null);
    setMarketplaceIsReview(true);
  };

  if (marketplaceIsReview) {
    return (
      <MarketplaceReviewRequirement
        formValues={marketplaceFormValues}
        selectedFormats={marketplaceSelectedFormats}
        uploadedFiles={marketplaceUploadedFiles}
        onBack={() => setMarketplaceIsReview(false)}
        onEdit={marketplaceStartWholeEdit}
        onPublish={marketplacePublish}
        onPublished={(requirementId) => onPublish(marketplaceFormValues, requirementId)}
        onUpdate={(values, formats) => {
          if (values) setMarketplaceFormValues((current) => ({ ...current, ...values }));
          if (formats) setMarketplaceSelectedFormats(formats);
        }}
      />
    );
  }

  return (
    <div className="marketplace_requirement_page">
      <button className="marketplace_form_back" type="button" onClick={onBack}>
        ← Back to Marketplace
      </button>
      <div className="marketplace_requirement_heading">
        <div>
          <h1>Post your Requirement</h1>
          <p>Provide the details below so advocates can understand your requirement and submit accurate quotes.</p>
        </div>
        <button className="marketplace_sample_link" type="button" onClick={marketplaceFillSampleRequirement}>Fill with sample requirement</button>
      </div>

      {marketplaceFormErrors.length > 0 && <div className="marketplace_form_error" role="alert"><ul>{marketplaceFormErrors.map((error) => <li key={error}>{error}</li>)}</ul><button type="button" aria-label="Dismiss warnings" onClick={() => setMarketplaceFormErrors([])}>×</button></div>}
      <form className="marketplace_requirement_form">
        <MarketplaceFormSection
          letter="A"
          title="Request Details"
          hint="A clear title and scope help advocates quote accurately."
        >
          <label className="marketplace_field marketplace_field_full">
            <span>Request Title</span>
            <input type="text" value={marketplaceFormValues.title} onChange={(event) => marketplaceUpdateField('title', event.target.value)} placeholder="Enter request title" />
          </label>
          <label className="marketplace_field marketplace_field_full">
            <span>Scope / Description</span>
            <textarea value={marketplaceFormValues.description} onChange={(event) => marketplaceUpdateField('description', event.target.value)} placeholder="Describe the document, scope, parties and required clauses" />
            <small>{marketplaceFormValues.description.length} / {Marketplace_MaxDescriptionLength} characters · be specific about clauses, parties and jurisdiction</small>
          </label>
        </MarketplaceFormSection>

        <MarketplaceFormSection
          letter="B"
          title="Delivery Requirements"
          hint="When do you need the final draft?"
        >
          <label className="marketplace_field">
            <span>Required By</span>
            <input type="date" min={Marketplace_FutureDate()} value={marketplaceFormValues.requiredBy} onChange={(event) => marketplaceUpdateField('requiredBy', event.target.value)} required />
          </label>
          <label className="marketplace_field">
            <span>Preferred Delivery Time <em>(optional)</em></span>
            <MarketplaceTimeInput value={marketplaceFormValues.deliveryTime} onChange={(value) => marketplaceUpdateField('deliveryTime', value)} />
          </label>
        </MarketplaceFormSection>

        <MarketplaceFormSection
          letter="C"
          title="Revision Attempts"
          hint="Keep track of your draft revision progress."
        >
           <label className="marketplace_field">
             <span>Revision Attempts</span>
               <input type="number" min="2" max="2" value={marketplaceFormValues.revisionAttempts} onChange={() => marketplaceUpdateField('revisionAttempts', 2)} />
              <small>Each draft includes exactly 2 revision attempts for requested changes.</small>
           </label>
        </MarketplaceFormSection>

        <MarketplaceFormSection
          letter="D"
          title="Deliverables"
          hint="File formats you want to receive."
        >
          <div className="marketplace_choice_row">
             <label className="marketplace_choice"><input type="checkbox" checked={marketplaceSelectedFormats.doc} onChange={(event) => { setMarketplaceFormErrors([]); setMarketplaceSelectedFormats((current) => ({ ...current, doc: event.target.checked })); }} /> DOC</label>
             <label className="marketplace_choice"><input type="checkbox" checked={marketplaceSelectedFormats.pdf} onChange={(event) => { setMarketplaceFormErrors([]); setMarketplaceSelectedFormats((current) => ({ ...current, pdf: event.target.checked })); }} /> PDF</label>
          </div>
        </MarketplaceFormSection>

        <MarketplaceFormSection
          letter="E"
          title="Additional Requirements"
          hint="Optional instructions for the advocate."
        >
          <label className="marketplace_field marketplace_field_full">
            <span>Additional notes <em>(optional)</em></span>
            <textarea value={marketplaceFormValues.notes} onChange={(event) => marketplaceUpdateField('notes', event.target.value)} placeholder="Add any additional instructions for the advocate" />
          </label>
        </MarketplaceFormSection>

        <MarketplaceFormSection
          letter="F"
          title="Supporting Documents"
          hint="Title deeds, term sheets or earlier drafts."
        >
          <div className="marketplace_upload_box">
            <MarketplaceUploadIcon />
            <b>Upload supporting documents</b>
            <span>PDF, DOC, DOCX · max 50 MB total · up to 5 documents</span>
            <input ref={marketplaceFileInputRef} className="marketplace_file_input" id="marketplace_supporting_documents" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple onChange={marketplaceHandleFileUpload} />
          </div>
          {marketplaceUploadError && <small className="marketplace_upload_error"><span>{marketplaceUploadError}</span><button type="button" aria-label="Dismiss upload error" onClick={() => setMarketplaceUploadError('')}>×</button></small>}
          {marketplaceUploadedFiles.length > 0 && (
            <div className="marketplace_uploaded_files">
               {marketplaceUploadedFiles.map((file, index) => {
                const marketplaceExtension = file.name.split('.').pop().toUpperCase();
                const marketplaceSize = Marketplace_FormatFileSize(file.size);
                return (
                  <div key={`${file.name}-${index}`}>
                    <b>{marketplaceExtension}</b>
                    <span>{file.name}<small>{marketplaceSize} · Uploaded</small></span>
                    <button type="button" aria-label={`Remove ${file.name}`} onClick={() => marketplaceRemoveFile(file)}><MarketplaceCloseIcon /></button>
                  </div>
                );
              })}
            </div>
          )}
        </MarketplaceFormSection>

      </form>
      <div className="marketplace_requirement_footer">
        <span>Step 1 of 5 · All fields except optional ones are required</span>
         {marketplaceWholeEditSnapshot ? <div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelWholeEdit}>Cancel</button><button className="marketplace_review_button" type="button" onClick={marketplaceSaveWholeEdit} disabled={marketplaceFormErrors.length > 0}>Save changes</button></div> : <button className="marketplace_review_button" type="button" onClick={() => { const errors = marketplaceValidateForm(); if (errors.length) { setMarketplaceFormErrors(errors); return; } setMarketplaceIsReview(true); onReview(); }} disabled={marketplaceFormErrors.length > 0}>Review Requirement →</button>}
      </div>
    </div>
  );
}

function MarketplaceAdminSettlementDashboard() {
  const [marketplaceSettlementQueue, setMarketplaceSettlementQueue] = useState([]);
  const [marketplaceSettlementMessage, setMarketplaceSettlementMessage] = useState('');
  const [marketplaceSettlementLoading, setMarketplaceSettlementLoading] = useState(true);
  const marketplaceLoadSettlements = () => {
    setMarketplaceSettlementLoading(true);
    Marketplace_Api(`/marketplace/admin/settlements`, { headers: { Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMarketplaceSettlementQueue(Array.isArray(result) ? result : []))
      .catch((error) => setMarketplaceSettlementMessage(error.message || 'Unable to load settlements.'))
      .finally(() => setMarketplaceSettlementLoading(false));
  };
  useEffect(() => { marketplaceLoadSettlements(); }, []);
  const marketplaceSettle = async (item, action) => {
    const label = action === 'release' ? 'release payment' : action === 'approve_refund' ? 'approve the refund' : 'reject the refund';
    if (!window.confirm(`Confirm ${label} for ${item.title || item.requirement?.title || 'this draft'}?`)) return;
    try {
      const response = await Marketplace_Api(`/marketplace/admin/settlements/${item.requirement_id}/action`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${sessionStorage.getItem('authToken') || ''}` }, body: JSON.stringify({ action, confirmed: true }) });
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Settlement failed.');
      setMarketplaceSettlementMessage(result.message);
      marketplaceLoadSettlements();
    } catch (error) { setMarketplaceSettlementMessage(error.message); }
  };
  return <div className="marketplace_admin_settlement_page"><header><h1>Marketplace Settlement</h1><p>Review completed drafts and manually release payments or process refunds.</p><button type="button" onClick={marketplaceLoadSettlements}>Refresh</button></header>{marketplaceSettlementMessage && <div className="marketplace_publish_confirmation" role="status">{marketplaceSettlementMessage}</div>}{marketplaceSettlementLoading ? <p>Loading settlement queue...</p> : marketplaceSettlementQueue.length ? <div className="marketplace_admin_settlement_list">{marketplaceSettlementQueue.map((item) => { const title = item.title || item.requirement?.title || 'Legal Draft'; const refundPending = Boolean(item.refund_request_id || item.refund_request); return <article key={item.id}><div><small>{item.requirement_status || item.requirement?.status || 'Awaiting settlement'}</small><h2>{title}</h2><p>Gross: ₹{Number(item.gross_amount || 0).toFixed(2)} · Advocate: ₹{Number(item.gross_amount || 0) * (refundPending ? 0.6 : 0.8).toFixed(2)} · {refundPending ? 'Refund requested' : 'Client accepted'}</p></div><div>{refundPending ? <><button type="button" onClick={() => marketplaceSettle(item, 'approve_refund')}>Approve Refund</button><button type="button" onClick={() => marketplaceSettle(item, 'reject_refund')}>Reject Refund</button></> : <button type="button" onClick={() => marketplaceSettle(item, 'release')}>Release Payment</button>}</div></article>; })}</div> : <div className="marketplace_workspace_empty"><strong>No drafts awaiting settlement</strong><p>Completed drafts and refund requests will appear here.</p></div>}</div>;
}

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
