import React, { useEffect, useRef, useState } from 'react';
import { MarketplaceTabs } from './MarketplaceDraftShared';

export function MarketplaceOptionTabs({ active, onNeedDraft, onMyPosts, onWorkspace }) {
  const handlers = { draft: onNeedDraft, posts: onMyPosts, workspace: onWorkspace };
  return <MarketplaceTabs className="marketplace_option_tabs" active={active} onChange={(value) => handlers[value]?.()} items={[{ value: 'draft', label: 'Need a Legal Draft' }, { value: 'posts', label: 'My Posts' }, { value: 'workspace', label: 'Workspace' }]} />;
}

export function Marketplace_FormatTimeInput(value) {
  if (!value) return '';
  const match = String(value).match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return value;
  const hour = Number(match[1]);
  const suffix = hour >= 12 ? 'PM' : 'AM';
  return `${hour % 12 || 12}:${match[2]} ${suffix}`;
}

export function Marketplace_ParseTimeInput(value) {
  const match = String(value).trim().match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/i);
  if (!match) return '';
  let hour = Number(match[1]);
  const minute = Number(match[2] || '00');
  const suffix = match[3]?.toUpperCase();
  if (minute > 59 || hour > (suffix ? 12 : 23)) return '';
  if (suffix) hour = (hour % 12) + (suffix === 'PM' ? 12 : 0);
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

export function MarketplaceTimeInput({ value, onChange }) {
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

export function MarketplaceToast({ toast, onClose }) {
  if (!toast) return null;
  const labels = { success: 'Success', error: 'Error', info: 'Information', warning: 'Warning', loading: 'Loading' };
  return <div className={`marketplace_toast marketplace_toast_${toast.type}`} role={toast.type === 'error' ? 'alert' : 'status'} aria-live="polite">
    <span className="marketplace_toast_icon" aria-hidden="true">{toast.type === 'success' ? '✓' : toast.type === 'loading' ? '↻' : toast.type === 'info' ? 'i' : '!'}</span>
    <span className="marketplace_toast_content"><strong>{labels[toast.type] || 'Marketplace'}</strong><span>{toast.message}</span></span>
    <button type="button" className="marketplace_toast_close" onClick={onClose} aria-label="Dismiss notification">×</button>
  </div>;
}
export function MarketplaceSearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M13.5 8.25C13.5 11.1495 11.1495 13.5 8.25 13.5C5.35051 13.5 3 11.1495 3 8.25C3 5.35051 5.35051 3 8.25 3C11.1495 3 13.5 5.35051 13.5 8.25Z" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
      <path d="M15 15L12.375 12.375" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
    </svg>
  );
}

export function MarketplaceBellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M7.5 15.75H10.5M4.5 6C4.5 4.80653 4.97411 3.66193 5.81802 2.81802C6.66193 1.97411 7.80653 1.5 9 1.5C10.1935 1.5 11.3381 1.97411 12.182 2.81802C13.0259 3.66193 13.5 4.80653 13.5 6C13.5 11.25 15.75 12.75 15.75 12.75H2.25C2.25 12.75 4.5 11.25 4.5 6Z" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
    </svg>
  );
}

export function MarketplaceEditIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
      <path d="M8.16667 2.33337L11.6667 5.83337L5.25 12.25H1.75V8.75004L8.16667 2.33337Z" strokeWidth="1.16667" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

export function MarketplaceFilePlusIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#141414" />
      <path d="M25.8334 15.75H18.5C18.0138 15.75 17.5475 15.9432 17.2037 16.287C16.8598 16.6308 16.6667 17.0971 16.6667 17.5833V30.4167C16.6667 30.9029 16.8598 31.3692 17.2037 31.713C17.5475 32.0568 18.0138 32.25 18.5 32.25H29.5C29.9863 32.25 30.4526 32.0568 30.7964 31.713C31.1402 31.3692 31.3334 30.9029 31.3334 30.4167V21.25L25.8334 15.75Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#F5B400" />
      <path d="M25.8333 15.75V21.25H31.3333M24 29.5V26.75M24 26.75V24M24 26.75H21.25M24 26.75H26.75" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#F5B400" />
    </svg>
  );
}

export function MarketplaceEyeIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#FFF6D6" />
      <path d="M14.8334 24C14.8334 24 18.0417 17.5834 24 17.5834C29.9584 17.5834 33.1667 24 33.1667 24C33.1667 24 29.9584 30.4167 24 30.4167C18.0417 30.4167 14.8334 24 14.8334 24Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
      <path d="M26.75 24C26.75 25.5188 25.5188 26.75 24 26.75C22.4812 26.75 21.25 25.5188 21.25 24C21.25 22.4812 22.4812 21.25 24 21.25C25.5188 21.25 26.75 22.4812 26.75 24Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
    </svg>
  );
}

export function MarketplaceVerifiedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8.00002 2L13.3334 4V8C13.3334 11.3333 11 13.3333 8.00002 14C5.00002 13.3333 2.66669 11.3333 2.66669 8V4L8.00002 2Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M6 8.00008L7.33333 9.33341L10 6.66675" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

export function MarketplaceSecureIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.99996 7.33325H12C12.7363 7.33325 13.3333 7.93021 13.3333 8.66659V12.6666C13.3333 13.403 12.7363 13.9999 12 13.9999H3.99996C3.26358 13.9999 2.66663 13.403 2.66663 12.6666V8.66659C2.66663 7.93021 3.26358 7.33325 3.99996 7.33325Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M5.33337 7.33333V4.66667C5.33337 3.95942 5.61433 3.28115 6.11442 2.78105C6.61452 2.28095 7.2928 2 8.00004 2C8.70728 2 9.38556 2.28095 9.88566 2.78105C10.3858 3.28115 10.6667 3.95942 10.6667 4.66667V7.33333" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

export function MarketplaceTrackingIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M14 8C14 11.3137 11.3137 14 8 14C4.68629 14 2 11.3137 2 8C2 4.68629 4.68629 2 8 2C11.3137 2 14 4.68629 14 8Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M8 4.66675V8.00008L10 9.33342" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

export function MarketplaceCloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M12 4L8 8M8 8L4 12M8 8L4 4M8 8L12 12" strokeWidth="1.33333" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

export function MarketplaceUploadIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#FFF6D6" />
      <path d="M24.0001 27.6667V16.6667M28.5834 21.2501L24.0001 16.6667L19.4167 21.2501M16.6667 31.3334H31.3334" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
    </svg>
  );
}

