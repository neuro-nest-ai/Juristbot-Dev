/* The JSX naming rule is disabled to preserve the required Marketplace_ namespace. */
/* eslint-disable react/jsx-pascal-case */
import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import '../ecourt/ecourt.css';
import marketplaceRobot from '../../Landingpage/assetes/botlogo.svg';
import config from '../config/config';
import './marketplace.css';

const Marketplace_MaxUploadBytes = 50 * 1024 * 1024;
const Marketplace_MaxSingleUploadBytes = 10 * 1024 * 1024;
const Marketplace_MaxDescriptionLength = 6000;
const Marketplace_MinDescriptionLength = 20;
const Marketplace_MaxTitleLength = 255;
const Marketplace_AllowedFileExtensions = new Set(['pdf', 'doc', 'docx']);
const Marketplace_AllowedFileTypes = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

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

function Marketplace_NotificationStorageKey() {
  return `marketplaceNotifications:${localStorage.getItem('authToken') || 'guest'}`;
}

function Marketplace_ReadLocalNotifications() {
  try {
    return JSON.parse(localStorage.getItem(Marketplace_NotificationStorageKey()) || '[]');
  } catch (error) {
    return [];
  }
}

function Marketplace_SaveLocalNotification(notification) {
  const notifications = Marketplace_ReadLocalNotifications();
  localStorage.setItem(Marketplace_NotificationStorageKey(), JSON.stringify([notification, ...notifications]));
}

function Marketplace_SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M13.5 8.25C13.5 11.1495 11.1495 13.5 8.25 13.5C5.35051 13.5 3 11.1495 3 8.25C3 5.35051 5.35051 3 8.25 3C11.1495 3 13.5 5.35051 13.5 8.25Z" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
      <path d="M15 15L12.375 12.375" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
    </svg>
  );
}

function Marketplace_BellIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true">
      <path d="M7.5 15.75H10.5M4.5 6C4.5 4.80653 4.97411 3.66193 5.81802 2.81802C6.66193 1.97411 7.80653 1.5 9 1.5C10.1935 1.5 11.3381 1.97411 12.182 2.81802C13.0259 3.66193 13.5 4.80653 13.5 6C13.5 11.25 15.75 12.75 15.75 12.75H2.25C2.25 12.75 4.5 11.25 4.5 6Z" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" stroke="#3B3A37" />
    </svg>
  );
}

function Marketplace_FilePlusIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#141414" />
      <path d="M25.8334 15.75H18.5C18.0138 15.75 17.5475 15.9432 17.2037 16.287C16.8598 16.6308 16.6667 17.0971 16.6667 17.5833V30.4167C16.6667 30.9029 16.8598 31.3692 17.2037 31.713C17.5475 32.0568 18.0138 32.25 18.5 32.25H29.5C29.9863 32.25 30.4526 32.0568 30.7964 31.713C31.1402 31.3692 31.3334 30.9029 31.3334 30.4167V21.25L25.8334 15.75Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#F5B400" />
      <path d="M25.8333 15.75V21.25H31.3333M24 29.5V26.75M24 26.75V24M24 26.75H21.25M24 26.75H26.75" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#F5B400" />
    </svg>
  );
}

function Marketplace_EyeIcon() {
  return (
    <svg width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
      <rect width="48" height="48" rx="14" fill="#FFF6D6" />
      <path d="M14.8334 24C14.8334 24 18.0417 17.5834 24 17.5834C29.9584 17.5834 33.1667 24 33.1667 24C33.1667 24 29.9584 30.4167 24 30.4167C18.0417 30.4167 14.8334 24 14.8334 24Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
      <path d="M26.75 24C26.75 25.5188 25.5188 26.75 24 26.75C22.4812 26.75 21.25 25.5188 21.25 24C21.25 22.4812 22.4812 21.25 24 21.25C25.5188 21.25 26.75 22.4812 26.75 24Z" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" stroke="#6E4E00" />
    </svg>
  );
}

function Marketplace_VerifiedIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M8.00002 2L13.3334 4V8C13.3334 11.3333 11 13.3333 8.00002 14C5.00002 13.3333 2.66669 11.3333 2.66669 8V4L8.00002 2Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M6 8.00008L7.33333 9.33341L10 6.66675" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function Marketplace_SecureIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M3.99996 7.33325H12C12.7363 7.33325 13.3333 7.93021 13.3333 8.66659V12.6666C13.3333 13.403 12.7363 13.9999 12 13.9999H3.99996C3.26358 13.9999 2.66663 13.403 2.66663 12.6666V8.66659C2.66663 7.93021 3.26358 7.33325 3.99996 7.33325Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M5.33337 7.33333V4.66667C5.33337 3.95942 5.61433 3.28115 6.11442 2.78105C6.61452 2.28095 7.2928 2 8.00004 2C8.70728 2 9.38556 2.28095 9.88566 2.78105C10.3858 3.28115 10.6667 3.95942 10.6667 4.66667V7.33333" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function Marketplace_TrackingIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M14 8C14 11.3137 11.3137 14 8 14C4.68629 14 2 11.3137 2 8C2 4.68629 4.68629 2 8 2C11.3137 2 14 4.68629 14 8Z" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
      <path d="M8 4.66675V8.00008L10 9.33342" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function Marketplace_CloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M12 4L8 8M8 8L4 12M8 8L4 4M8 8L12 12" strokeWidth="1.33333" strokeLinecap="round" strokeLinejoin="round" stroke="#5F5D58" />
    </svg>
  );
}

function Marketplace_UploadIcon() {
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

function Marketplace_FormSection({ letter, title, hint, children }) {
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

function Marketplace_ReviewRequirement({ formValues, selectedFormats, uploadedFiles, onBack, onEdit, onUpdate, onPublish, onPublished }) {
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
  const marketplaceUpdateReviewValue = (field, value) => setMarketplaceEditDraft((current) => ({
    ...current,
    values: { ...current.values, [field]: value },
  }));
  const marketplaceUpdateReviewFormats = (formats) => setMarketplaceEditDraft((current) => ({ ...current, formats }));
  const marketplaceCancelInlineEdit = () => {
    setMarketplaceEditDraft(null);
    setMarketplaceEditingSection('');
  };
  const marketplaceSaveInlineEdit = () => {
    if (!marketplaceEditDraft) return;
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
       {marketplacePublishError && <div className="marketplace_upload_error" role="alert">{marketplacePublishError}</div>}
       <button className="marketplace_form_back" type="button" onClick={onBack}>← Back to form</button>
      <div className="marketplace_review_heading">
        <h1>Review Your Requirement</h1>
        <p>Please verify your requirement before publishing it to the advocate marketplace.</p>
      </div>
       <section className="marketplace_review_card">
         <div className="marketplace_review_card_heading"><span>REQUEST DETAILS</span><button type="button" onClick={() => marketplaceStartInlineEdit('request')}>✎ Edit</button></div>
         {marketplaceEditingSection === 'request' ? <div className="marketplace_review_inline_fields">
           <input value={marketplaceEditDraft.values.title} onChange={(event) => marketplaceUpdateReviewValue('title', event.target.value)} placeholder="Request title" />
           <textarea value={marketplaceEditDraft.values.description} onChange={(event) => marketplaceUpdateReviewValue('description', event.target.value)} placeholder="Requirement description" />
           <div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit}>Save changes</button></div>
         </div> : <><h2>{marketplaceReviewValues.title || 'Untitled requirement'}</h2><p>{marketplaceReviewValues.description || 'No description provided.'}</p></>}
      </section>
      <div className="marketplace_review_columns">
        <section className="marketplace_review_card">
           <div className="marketplace_review_card_heading"><span>DELIVERY</span><button type="button" onClick={() => marketplaceStartInlineEdit('delivery')}>✎ Edit</button></div>
           {marketplaceEditingSection === 'delivery' ? <div className="marketplace_review_inline_fields"><input type="date" value={marketplaceEditDraft.values.requiredBy} onChange={(event) => marketplaceUpdateReviewValue('requiredBy', event.target.value)} /><input type="time" value={marketplaceEditDraft.values.deliveryTime} onChange={(event) => marketplaceUpdateReviewValue('deliveryTime', event.target.value)} /><div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit}>Save changes</button></div></div> : <><div className="marketplace_review_row"><span>Required By</span><b>{marketplaceDate}</b></div><div className="marketplace_review_row"><span>Preferred Delivery</span><b>{Marketplace_FormatTime(marketplaceReviewValues.deliveryTime)}</b></div></>}
        </section>
        <section className="marketplace_review_card">
           <div className="marketplace_review_card_heading"><span>DELIVERABLES &amp; REVISIONS</span><button type="button" onClick={() => marketplaceStartInlineEdit('formats')}>✎ Edit</button></div>
           {marketplaceEditingSection === 'formats' ? <div className="marketplace_review_inline_choices"><label><input type="checkbox" checked={marketplaceEditDraft.formats.doc} onChange={(event) => marketplaceUpdateReviewFormats({ ...marketplaceEditDraft.formats, doc: event.target.checked })} /> DOC</label><label><input type="checkbox" checked={marketplaceEditDraft.formats.pdf} onChange={(event) => marketplaceUpdateReviewFormats({ ...marketplaceEditDraft.formats, pdf: event.target.checked })} /> PDF</label><div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit}>Save changes</button></div></div> : <div className="marketplace_review_row"><span>Formats</span><b>{marketplaceFormats}</b></div>}
        </section>
      </div>
      <section className="marketplace_review_card">
         <div className="marketplace_review_card_heading"><span>ADDITIONAL REQUIREMENTS</span><button type="button" onClick={() => marketplaceStartInlineEdit('notes')}>✎ Edit</button></div>
         {marketplaceEditingSection === 'notes' ? <div className="marketplace_review_inline_fields"><textarea value={marketplaceEditDraft.values.notes} onChange={(event) => marketplaceUpdateReviewValue('notes', event.target.value)} placeholder="Additional requirements" /><div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelInlineEdit}>Cancel</button><button type="button" onClick={marketplaceSaveInlineEdit}>Save changes</button></div></div> : <p>{marketplaceReviewValues.notes || 'No additional requirements provided.'}</p>}
      </section>
      <section className="marketplace_review_card marketplace_review_documents">
         <div className="marketplace_review_card_heading"><span>SUPPORTING DOCUMENTS</span><button type="button" onClick={onEdit}>✎ Edit</button></div>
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

function Marketplace_MyPosts({ onBack, onWorkspace }) {
  const [marketplacePosts, setMarketplacePosts] = useState([]);
  const [marketplacePostsTab, setMarketplacePostsTab] = useState('posts');
  const [marketplacePostFilter, setMarketplacePostFilter] = useState('all');
  const [marketplacePostSearch, setMarketplacePostSearch] = useState('');
  useEffect(() => {
    fetch(`${config.apiBaseUrl}/marketplace/requirements/mine`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => {
        const loadedPosts = Array.isArray(result) ? result : result.value || result.data || [];
        setMarketplacePosts(loadedPosts.length ? loadedPosts : Marketplace_DemoPosts);
      })
      .catch(() => setMarketplacePosts([]));
  }, []);
  const posts = marketplacePosts.map((post) => {
    const isWork = Boolean(post.payment_completed && post.work_started);
    const displayStatus = post.status === 'completed' ? 'Draft completed' : post.status === 'revision_requested' ? 'Revision requested' : isWork ? 'Draft in progress' : 'Requirement posted';
    return { ...post, isWork, displayStatus };
  });
  const searchedPosts = posts.filter((post) => `${post.title} ${post.description || ''}`.toLowerCase().includes(marketplacePostSearch.toLowerCase()));
  const visiblePosts = searchedPosts.filter((post) => marketplacePostsTab === 'work' ? post.isWork : marketplacePostFilter === 'completed' ? post.displayStatus === 'Draft completed' : marketplacePostFilter === 'revision' ? post.displayStatus === 'Revision requested' : true);
  const completedCount = posts.filter((post) => post.displayStatus === 'Draft completed').length;
  const revisionCount = posts.filter((post) => post.displayStatus === 'Revision requested').length;
  return <div className="marketplace_my_posts"><button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to Marketplace</button><div className="marketplace_my_posts_heading"><div><h1>My Posts</h1><p>Track the drafting requests you’ve posted to the Legal Marketplace.</p></div><div className="marketplace_my_posts_actions"><label className="marketplace_my_posts_search"><span>⌕</span><input value={marketplacePostSearch} onChange={(event) => setMarketplacePostSearch(event.target.value)} placeholder="Search posts..." /><kbd>⌘K</kbd></label><div className="marketplace_my_posts_balance">▣ <strong>₹12,500.00</strong></div><button type="button" onClick={() => onWorkspace()}>+ &nbsp; Post a requirement</button></div></div><div className="marketplace_my_posts_stats"><div><span>▣</span><small>Total posts</small><strong>{posts.length}</strong></div><div><span>✓</span><small>Draft completed</small><strong>{completedCount}</strong></div><div><span>◴</span><small>Revision requested</small><strong>{revisionCount}</strong></div></div><div className="marketplace_my_posts_filterbar"><div className="marketplace_my_posts_tabs"><button className={marketplacePostsTab === 'posts' ? 'active' : ''} type="button" onClick={() => setMarketplacePostsTab('posts')}>Posts <b>{posts.length}</b></button><button className={marketplacePostsTab === 'work' ? 'active' : ''} type="button" onClick={() => setMarketplacePostsTab('work')}>Work <b>{posts.filter((post) => post.isWork).length}</b></button></div><div className="marketplace_my_posts_filters"><span>Published</span><label>From <input type="date" /></label><span>→</span><label>To <input type="date" /></label></div></div>{marketplacePostsTab === 'posts' && <div className="marketplace_my_posts_subfilters"><button className={marketplacePostFilter === 'all' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('all')}>All posts <b>{posts.length}</b></button><button className={marketplacePostFilter === 'completed' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('completed')}>Completed <b>{completedCount}</b></button><button className={marketplacePostFilter === 'revision' ? 'active' : ''} type="button" onClick={() => setMarketplacePostFilter('revision')}>Needs revision <b>{revisionCount}</b></button></div>}<div className="marketplace_my_posts_table_head"><span>REQUIREMENT</span><span>DOCUMENT</span><span>PUBLISHED</span><span>STATUS</span><span>ACTION</span></div><div className="marketplace_my_posts_list">{visiblePosts.length ? visiblePosts.map((post) => <article key={post.id}><div className="marketplace_post_requirement"><small>REQUIREMENT</small><h2>{post.title}</h2><p>{post.description || 'No description provided.'}</p></div><div className="marketplace_post_document"><b>▧</b><span>{post.title}<small>PDF</small></span></div><div className="marketplace_post_date"><strong>{new Date(post.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}</strong><small>{new Date(post.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small></div><mark className={post.displayStatus === 'Draft completed' ? 'completed' : post.displayStatus === 'Revision requested' ? 'revision' : 'progress'}><i />{post.displayStatus}</mark><button type="button" onClick={() => onWorkspace(post)}>View status ↗</button></article>) : <div className="marketplace_quotes_empty"><strong>{marketplacePostsTab === 'work' ? 'No active work yet' : 'No posts found'}</strong><p>{marketplacePostsTab === 'work' ? 'Work appears after payment is completed and the advocate starts working.' : 'Publish a draft request to see it here.'}</p></div>}</div><small className="marketplace_my_posts_count">Showing {visiblePosts.length} of {posts.length} posts</small></div>;
}

function Marketplace_PostDetails({ post, onBack }) {
  const [marketplaceDetailsTab, setMarketplaceDetailsTab] = useState('comments');
  const [marketplaceComment, setMarketplaceComment] = useState('');
  const [marketplaceComments, setMarketplaceComments] = useState([
    { id: 'demo-comment', text: 'Hai ,I want to change the second sentence in the draft', status: 'seen', time: 'Sent' },
  ]);

  useEffect(() => {
    if (!Number.isInteger(Number(post.id))) return;
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${post.id}/messages`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMarketplaceComments(Array.isArray(result) ? result.map((item) => ({ ...item, text: item.message, time: item.status === 'seen' ? 'Seen' : 'Waiting' })) : []))
      .catch(() => {});
  }, [post.id]);

  const marketplaceSendComment = () => {
    const text = marketplaceComment.trim();
    if (!text) return;
    const optimisticId = `pending-${Date.now()}`;
    setMarketplaceComments((current) => [...current, { id: optimisticId, text, status: 'sent', time: 'Sent' }]);
    setMarketplaceComment('');
    if (!Number.isInteger(Number(post.id))) return;
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${post.id}/messages`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
      body: JSON.stringify({ message: text }),
    }).then(Marketplace_ReadResponse).then((result) => {
      if (result?.id) setMarketplaceComments((current) => current.map((item) => item.id === optimisticId ? { ...result, text: result.message, time: 'Waiting' } : item));
    }).catch(() => setMarketplaceComments((current) => current.filter((item) => item.id !== optimisticId)));
  };

  return <div className="marketplace_post_details">
    <button className="marketplace_post_details_back" type="button" onClick={onBack}>← <span>Post Details</span></button>
    <main className="marketplace_post_details_content">
      <h1>{post.title}</h1>
      <p>{post.description || 'Prepare a comprehensive legal draft tailored to your requirements.'}</p>
      <button className="marketplace_post_preview" type="button">Preview</button>
      <div className="marketplace_post_details_tabs" role="tablist">
        <button className={marketplaceDetailsTab === 'comments' ? 'active' : ''} type="button" role="tab" onClick={() => setMarketplaceDetailsTab('comments')}>Comments</button>
        <button className={marketplaceDetailsTab === 'revisions' ? 'active' : ''} type="button" role="tab" onClick={() => setMarketplaceDetailsTab('revisions')}>Revisions (1)</button>
      </div>
      {marketplaceDetailsTab === 'comments' ? <>
        <div className="marketplace_post_comments">{marketplaceComments.map((comment) => <div className="marketplace_post_comment" key={comment.id}><span>{comment.text}</span><small className={`marketplace_post_comment_status marketplace_post_comment_status_${comment.status || 'waiting'}`}><b>{comment.status === 'seen' ? '✓✓' : comment.status === 'sent' ? '✓' : '…'}</b>{comment.status === 'seen' ? 'Seen' : comment.status === 'sent' ? 'Sent' : 'Waiting'}</small></div>)}</div>
        <div className="marketplace_post_comment_form"><textarea value={marketplaceComment} onChange={(event) => setMarketplaceComment(event.target.value)} placeholder="Add a Comment.." aria-label="Add a comment" /><button type="button" onClick={marketplaceSendComment}>Send</button></div>
      </> : <div className="marketplace_post_revisions"><p>Your draft is currently under review. Your first<br />revision has been completed.</p><div><button type="button">View Revision</button><button type="button">Track Your Draft</button></div></div>}
    </main>
  </div>;
}

function Marketplace_ConfirmPay({ quote, requestTitle, onBack, onPayment }) {
  const amount = quote.fee || '₹3,000';
  return <div className="marketplace_payment_page"><button className="marketplace_payment_back" type="button" onClick={onBack}>← Back to Quotes</button><h1>Confirm &amp; Pay</h1><p>Review the accepted quote and complete payment to assign your request.</p><div className="marketplace_payment_columns"><section><small>ADVOCATE DETAILS</small><h2><strong>{quote.initials}</strong>{quote.name}</h2><p><span>Practice</span><b>Commercial &amp; Corporate Law</b></p><p><span>Experience</span><b>{quote.experience}</b></p><p><span>Rating</span><b>4.9 ★</b></p><p><span>Delivery</span><b>3 Business Days</b></p><p><span>Revisions</span><b>2 Included</b></p></section><section><small>DRAFT DETAILS</small><p><span>Request</span><b>{quote.requirement?.title || requestTitle || 'Commercial Lease Agreement'}</b></p><p><span>Deliverables</span><b>DOC + PDF</b></p><p><span>Required By</span><b>{quote.requirement?.required_by || '15 Oct 2026'}</b></p><p><span>Expected first draft</span><b>13 Oct 2026</b></p><p className="marketplace_payment_amount"><span>Quote Amount</span><b>{amount}</b></p></section></div><section className="marketplace_payment_summary"><small>ORDER SUMMARY</small><p><span>Advocate fee</span><b>{amount}</b></p><p><span>Payment via</span><b>UPI</b></p><p><span>Total payable</span><strong>{amount}</strong></p><div><button type="button" onClick={onBack}>Back</button><button type="button" onClick={onPayment}>Pay {amount}</button></div></section></div>;
}

function Marketplace_DraftRequestCards({ requirements, bidId, bidAmount, onStartBid, onAmountChange, onBidEnter, onViewDetails }) {
  return <div className="marketplace_quote_list marketplace_draft_request_list">{requirements.map((requirement) => { const ownerName = requirement.owner_name || (requirement.user_id === -1 ? 'Demo Advocate' : 'Demo User'); const initials = ownerName.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase(); return <article className="marketplace_quote_card" key={requirement.id}><div className="marketplace_quote_main"><div className="marketplace_quote_identity"><strong>{initials}</strong><div><h2>{ownerName} <em>✓ Verified User</em></h2><p>Legal Marketplace user · Draft request posted by {ownerName}</p></div></div><p className="marketplace_quote_text">{requirement.description || 'I can prepare a comprehensive legal draft tailored to your requirements.'}</p></div><aside><small>QUOTE</small>{bidId === requirement.id ? <input autoFocus type="number" min="1" value={bidAmount} onChange={(event) => onAmountChange(event.target.value)} onKeyDown={(event) => onBidEnter(event, requirement)} placeholder="Enter amount" aria-label={`Bid amount for ${requirement.title}`} /> : <button type="button" className="marketplace_quote_accept" onClick={() => onStartBid(requirement.id)}>Accept</button>}<button type="button" onClick={() => onViewDetails(requirement)}>View Details</button></aside></article>; })}</div>;
}

function Marketplace_AdvocateMessages({ requirementId }) {
  const [marketplaceMessages, setMarketplaceMessages] = useState([]);

  useEffect(() => {
    if (!requirementId) return;
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirementId}/messages`, { headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` } })
      .then(Marketplace_ReadResponse)
      .then((result) => setMarketplaceMessages(Array.isArray(result) ? result : []))
      .catch(() => setMarketplaceMessages([]));
  }, [requirementId]);

  return <section className="marketplace_workspace_panel marketplace_advocate_messages"><h2>Requester Messages</h2>{marketplaceMessages.length ? marketplaceMessages.map((item) => <div className="marketplace_advocate_message" key={item.id}><p>{item.message}</p><small>{item.status === 'seen' ? 'Seen' : 'Waiting'}</small></div>) : <p className="marketplace_advocate_messages_empty">No requester messages yet.</p>}</section>;
}

function Marketplace_AdvocateQuotes({ requestTitle, onBack, onWorkspace, onDraftRequest, onNeedDraft, onAssignments, onConfirmPay, hasBids }) {
  const [marketplaceBidQuote, setMarketplaceBidQuote] = useState(null);
  const [marketplaceBidAmount, setMarketplaceBidAmount] = useState('');
  const [marketplaceConfirmingBid, setMarketplaceConfirmingBid] = useState(false);
  const [marketplacePreviewQuote, setMarketplacePreviewQuote] = useState(null);
  const [marketplaceRequirements, setMarketplaceRequirements] = useState([]);
  const marketplaceQuotes = [
    { initials: 'PS', name: 'Adv. Priya Sharma', rating: '4.9', reviews: '128', experience: '12 years', fee: '₹5,000', badge: 'Best value', text: 'I can prepare a comprehensive commercial lease agreement tailored to your requirements and deliver the first draft within 3 business days.' },
    { initials: 'RM', name: 'Adv. Rohan Mehta', rating: '4.8', reviews: '96', experience: '9 years', fee: '₹6,000', text: 'I regularly draft leases for office and retail premises. I will add a rent-escalation schedule, lock-in and fit-out clauses, and a short explainer for your team.' },
    { initials: 'KI', name: 'Adv. Kavya Iyer', rating: '4.7', reviews: '64', experience: '7 years', fee: '₹9,000', badge: 'Fastest', text: 'I can turn this around quickly with a dispute-resistant structure, clear default, cure and arbitration provisions, and deliver the first draft in 2 business days.' },
  ];
  useEffect(() => {
    fetch(`${config.apiBaseUrl}/marketplace/requirements`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
    }).then(Marketplace_ReadResponse).then((result) => {
      const requirements = Array.isArray(result) ? result : result.value || result.data || [];
      setMarketplaceRequirements(requirements);
    }).catch(() => setMarketplaceRequirements([]));
  }, []);
  const publishedQuotes = marketplaceRequirements.flatMap((requirement, index) => {
    const bids = requirement.bids?.length ? requirement.bids : [null];
    return bids.map((bid, bidIndex) => ({
      ...marketplaceQuotes[(index + bidIndex) % marketplaceQuotes.length],
      requirement,
      bid,
      fee: bid ? `₹${bid.amount}` : undefined,
      text: requirement.description || marketplaceQuotes[index % marketplaceQuotes.length].text,
    }));
  });

  return (
    <div className="marketplace_quotes_page">
      <div className="marketplace_quotes_topbar"><button type="button" onClick={onBack}>← Back to Marketplace</button><div><button className="marketplace_quotes_tab_active" type="button" onClick={onNeedDraft}>Need a Legal Draft</button><button type="button" onClick={onAssignments}>My Assignments</button><button type="button" onClick={onWorkspace}>Workspace</button></div></div>
      <div className="marketplace_quotes_heading"><h1>Advocate Quotes</h1><p>Review quotes received for your legal drafting requirement.</p></div>
       <div className="marketplace_quotes_tabs"><button type="button" onClick={onWorkspace}>Upload a Draft</button><button type="button" onClick={onDraftRequest}>Draft Request</button><button className="marketplace_quotes_tab_active" type="button">Review &amp; Accept Bids</button></div>
      <div className="marketplace_quotes_summary"><span><small>ORDER ID</small><b>JB-LM-20261008-001</b></span><span><small>REQUEST</small><b>{requestTitle || 'Commercial Lease Agreement'}</b></span><span><small>ADVOCATE</small><b>Adv. Priya Sharma</b></span></div>
       {hasBids && publishedQuotes.length ? <div className="marketplace_quote_list">{publishedQuotes.map((quote, index) => <article className="marketplace_quote_card" key={`${quote.requirement.id}-${index}`}><div className="marketplace_quote_main"><div className="marketplace_quote_identity"><strong>{quote.initials}</strong><div><h2>{quote.name} <em>✓ Verified Advocate</em></h2><p>★ {quote.rating} ({quote.reviews} reviews) · {quote.experience} experience · Contracts &amp; Commercial Law</p></div>{quote.badge && <mark>{quote.badge}</mark>}</div><p className="marketplace_quote_text">{quote.text}</p></div><aside><small>QUOTE</small>{quote.fee ? <><b>{quote.fee}</b><button type="button" onClick={() => onConfirmPay(quote)}>View Details</button></> : <>{marketplaceBidQuote === quote ? <input autoFocus type="number" min="1" value={marketplaceBidAmount} onChange={(event) => setMarketplaceBidAmount(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter' && Number(marketplaceBidAmount) > 0) setMarketplaceConfirmingBid(true); }} placeholder="Enter amount" aria-label="Bid amount" /> : <button type="button" className="marketplace_quote_accept" onClick={() => { setMarketplaceBidQuote(quote); setMarketplaceBidAmount(''); }}>Accept</button>}<button type="button" onClick={() => setMarketplacePreviewQuote(quote)}>View Details</button></>}</aside></article>)}</div> : <div className="marketplace_quotes_empty"><strong>No draft requests yet</strong><p>Published requirements from other users will appear here for you to review and bid on.</p></div>}
       {marketplacePreviewQuote && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplacePreviewQuote(null)}><div className="marketplace_preview_modal marketplace_requirement_preview" role="dialog" aria-modal="true" aria-labelledby="marketplace_preview_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplacePreviewQuote(null)}>×</button><div className="marketplace_review_card_heading"><span>REQUEST DETAILS</span></div><h2 id="marketplace_preview_title">{marketplacePreviewQuote.requirement?.title || requestTitle || 'Commercial Lease Agreement'}</h2><p>{marketplacePreviewQuote.requirement?.description || 'Prepare a comprehensive commercial lease agreement covering rent, security deposit, termination, renewal, maintenance responsibilities, indemnity, dispute resolution, and applicable legal clauses.'}</p><div className="marketplace_requirement_preview_columns"><section><span>DELIVERY</span><p><b>Required By</b><strong>{marketplacePreviewQuote.requirement?.required_by || '15 Oct 2026'}</strong></p><p><b>Preferred Delivery</b><strong>{marketplacePreviewQuote.requirement?.delivery_time || '6:00 PM'}</strong></p></section><section><span>DELIVERABLES &amp; REVISIONS</span><p><b>Formats</b><strong>DOC + PDF</strong></p><p><b>Revision allowance</b><strong>2 Revisions</strong></p></section></div><section><span>ADDITIONAL REQUIREMENTS</span><p>{marketplacePreviewQuote.requirement?.notes || 'Include a 3-year lock-in period, 5% annual rent escalation and a fit-out period of 45 days. Stamp duty to be shared equally.'}</p></section><section><span>SUPPORTING DOCUMENTS</span><div className="marketplace_requirement_preview_files"><b>PDF</b><strong>Property_Title_Deed.pdf<small>1.2 MB</small></strong><b>DOCX</b><strong>Lease_Term_Sheet.docx<small>84 KB</small></strong></div></section></div></div>}
       {marketplaceConfirmingBid && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_bid_confirmation" role="dialog" aria-modal="true"><h2>Confirm your bid</h2><p>₹{marketplaceBidAmount} will be submitted as your bid to the customer for this requirement.</p><div><button type="button" onClick={() => setMarketplaceConfirmingBid(false)}>Cancel</button><button type="button" onClick={() => { setMarketplaceConfirmingBid(false); setMarketplaceBidQuote(null); }}>Confirm Bid</button></div></div></div>}
    </div>
  );
}

function Marketplace_AdvocateWorkspace({ requestTitle, requirementId, initialTab = 'upload', onBack, onNeedDraft, onAssignments, onReviewBids }) {
  const [marketplaceDraftFile, setMarketplaceDraftFile] = useState(null);
  const [marketplaceUploadMessage, setMarketplaceUploadMessage] = useState('');
  const [marketplaceWorkspaceTab, setMarketplaceWorkspaceTab] = useState(initialTab);
  const [marketplaceRequestAvailable, setMarketplaceRequestAvailable] = useState(Boolean(requirementId && requestTitle));
  const [marketplacePublishedRequirements, setMarketplacePublishedRequirements] = useState([]);
  const [marketplaceRequestBidId, setMarketplaceRequestBidId] = useState(null);
  const [marketplaceRequestBidAmount, setMarketplaceRequestBidAmount] = useState('');
  const [marketplaceRequestBidConfirmation, setMarketplaceRequestBidConfirmation] = useState(false);
  const [marketplaceRequestPreview, setMarketplaceRequestPreview] = useState(null);
  const [marketplaceWorkMessage, setMarketplaceWorkMessage] = useState('');
  const marketplaceIsAdvocate = (() => {
    try {
      const token = localStorage.getItem('authToken');
      return token ? JSON.parse(atob(token.split('.')[1])).role === 'advocate' : false;
    } catch (error) {
      return false;
    }
  })();
  const marketplaceDraftInputRef = useRef(null);
  const marketplaceUploadSectionRef = useRef(null);
  const marketplaceRequestSectionRef = useRef(null);

  useEffect(() => {
    if (!requirementId || marketplaceIsAdvocate || marketplaceWorkspaceTab === 'request') {
      setMarketplaceRequestAvailable(false);
      fetch(`${config.apiBaseUrl}/marketplace/requirements?mode=available`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
      }).then(Marketplace_ReadResponse).then((result) => {
        const requirements = Array.isArray(result) ? result : result.value || result.data || [];
        setMarketplacePublishedRequirements(requirements);
      }).catch(() => setMarketplacePublishedRequirements([]));
      return;
    }
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirementId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
    }).then((response) => {
      setMarketplaceRequestAvailable(response.ok || Boolean(requestTitle));
    }).catch(() => setMarketplaceRequestAvailable(Boolean(requestTitle)));
  }, [requirementId, requestTitle, marketplaceIsAdvocate, marketplaceWorkspaceTab]);

  const marketplaceSelectDraft = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.(pdf|doc|docx)$/i.test(file.name)) {
      setMarketplaceUploadMessage('Please select a PDF, DOC or DOCX file.');
      return;
    }
    setMarketplaceDraftFile(file);
    setMarketplaceUploadMessage('');
  };

  const marketplaceSubmitDraft = () => {
    if (!marketplaceDraftFile) {
      setMarketplaceUploadMessage('Select a completed draft before submitting.');
      return;
    }
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirementId}/draft`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('authToken') || ''}`,
      },
      body: JSON.stringify({ fileName: marketplaceDraftFile.name }),
    }).then(async (response) => {
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to submit the draft.');
      setMarketplaceUploadMessage(`${marketplaceDraftFile.name} submitted successfully.`);
    }).catch((error) => setMarketplaceUploadMessage(error.message));
  };

  const marketplaceStartWorking = () => {
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirementId}/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
      body: JSON.stringify({ event: 'started_working' }),
    }).then(async (response) => {
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to start work.');
      setMarketplaceWorkMessage('Work started. This request is now visible in Work.');
    }).catch((error) => setMarketplaceWorkMessage(error.message));
  };

  const marketplaceSubmitRequestBid = () => {
    const requirement = marketplacePublishedRequirements.find((item) => item.id === marketplaceRequestBidId);
    if (!requirement) return;
    fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirement.id}/bids`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('authToken') || ''}`,
      },
      body: JSON.stringify({ amount: Number(marketplaceRequestBidAmount) }),
    }).then(async (response) => {
      const result = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(result.message || 'Unable to submit the bid.');
      setMarketplacePublishedRequirements((current) => current.filter((item) => item.id !== requirement.id));
      setMarketplaceRequestBidConfirmation(false);
      setMarketplaceRequestBidId(null);
      setMarketplaceRequestBidAmount('');
    }).catch((error) => {
      setMarketplaceRequestBidConfirmation(false);
      setMarketplaceUploadMessage(error.message);
    });
  };

  return (
    <div className="marketplace_workspace_page">
      <div className="marketplace_quotes_topbar"><button type="button" onClick={onBack}>← Back to Order Tracking</button><div><button type="button" onClick={onNeedDraft}>Need a Legal Draft</button><button type="button" onClick={onAssignments}>My Assignments</button><button className="marketplace_quotes_tab_active" type="button">Workspace</button></div></div>
      <h1>Advocate Workspace</h1>
      <p className="marketplace_workspace_subtitle">Collaborate with your advocate on JB-LM-20261008-001.</p>
       <div className="marketplace_workspace_advocate"><strong>PS</strong><div><h2>Adv. Priya Sharma <em><span aria-hidden="true">✓</span> Verified Advocate</em></h2><p>Commercial &amp; Corporate Law</p></div><span><small>ORDER</small><b>{requestTitle || 'Commercial Lease Agreement'}</b><mark>Draft Status: In Progress</mark></span></div>
       {marketplaceIsAdvocate && requirementId && <div><button type="button" onClick={marketplaceStartWorking}>Start Working</button>{marketplaceWorkMessage && <small>{marketplaceWorkMessage}</small>}</div>}
      <div className="marketplace_workspace_tabs"><button className={marketplaceWorkspaceTab === 'upload' ? 'marketplace_workspace_tab_active' : ''} type="button" onClick={() => { setMarketplaceWorkspaceTab('upload'); marketplaceUploadSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Upload a Draft</button><button className={marketplaceWorkspaceTab === 'request' ? 'marketplace_workspace_tab_active' : ''} type="button" onClick={() => { setMarketplaceWorkspaceTab('request'); marketplaceRequestSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>Draft Request</button><button type="button" onClick={onReviewBids}>Review &amp; Accept Bids</button></div>
       {marketplaceRequestAvailable || marketplaceWorkspaceTab === 'upload' ? <><div ref={marketplaceRequestSectionRef} className="marketplace_workspace_summary"><span><small>REQUEST</small><b>{requestTitle || 'Commercial Lease Agreement'}</b></span><span><small>REQUIRED BY</small><b>15 Oct 2026</b></span><button type="button"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M21.2571 10.962C21.7311 11.582 21.7311 12.419 21.2571 13.038C19.7641 14.987 16.1821 19 12.0001 19C7.81806 19 4.23606 14.987 2.74306 13.038C2.51211 12.7413 2.38672 12.376 2.74306 10.962C4.23606 9.013 7.81806 5 12.0001 5C16.1821 5 19.7641 9.013 21.2571 10.962Z" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" stroke="white"/><path d="M15 12C15 13.6569 13.6569 15 12 15C10.3431 15 9 13.6569 9 12C9 10.3431 10.3431 9 12 9C12 9 15 10.3431 15 12Z" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" stroke="white"/></svg> View</button></div>
      <section className="marketplace_workspace_panel marketplace_workspace_requirements"><h2>Client Requirements</h2><div><p><b>Document Type</b><br />Commercial Legal Agreement</p><p><b>Client Brief</b><br />Lorem ipsum dolor sit amet, consectetur adipiscing elit. Phasellus ut sapien tincidunt, gravida neque sit amet, mattis sapien. Vivamus tortor arcu, consectetur nec maximus et, imperdiet eu magna.</p><div className="marketplace_workspace_requirement_meta"><p><b>Jurisdiction</b><br />Tamil Nadu ,India</p><p><b>15 Oct 2026</b><br />Required by</p></div></div></section>
       {marketplaceIsAdvocate && requirementId && <Marketplace_AdvocateMessages requirementId={requirementId} />}
       <section className="marketplace_workspace_panel"><h2>↗ Posted Documents</h2><div className="marketplace_workspace_documents"><span>File Name</span><span>Size</span><span>Uploaded On</span><span>Actions</span><span>Property Details.PDF</span><span>2.4 MB</span><span>08 Oct 2026</span><button type="button">Preview</button><span>Property Details.PDF</span><span>2.4 MB</span><span>08 Oct 2026</span><button type="button">Preview</button><span>Property Details.PDF</span><span>2.4 MB</span><span>08 Oct 2026</span><button type="button">Preview</button></div></section>
      <section ref={marketplaceUploadSectionRef} className="marketplace_workspace_panel marketplace_workspace_upload"><h2>⌕ Upload Completed Draft</h2><button type="button" onClick={() => marketplaceDraftInputRef.current?.click()}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8.09839 7.17198C8.0867 7.15704 8.07176 7.14496 8.05471 7.13665C8.03765 7.12834 8.01893 7.12402 7.99996 7.12402C7.98098 7.12402 7.96226 7.12834 7.94521 7.13665C7.92815 7.14496 7.91321 7.15704 7.90152 7.17198L6.15152 9.38605C6.13709 9.40447 6.12814 9.42658 6.13765 9.51764C6.14792 9.53867 6.16389 9.55638 6.18375 9.56875C6.20361 9.58112 6.22656 9.58766 6.24996 9.58761H7.40464V13.3751C7.40464 13.4439 7.46089 13.5001 7.52964 13.5001H8.46714C8.53589 13.5001 8.59214 13.4439 8.59214 13.3751V9.58917H9.74996C9.85464 9.58917 9.91246 9.46886 9.84839 9.38761L8.09839 7.17198Z" fill="#5F5D58"/><path d="M12.6781 5.72969C11.9625 3.84219 10.1391 2.5 8.00313 2.5C5.86719 2.5 4.04375 3.84063 3.32812 5.72813C1.98906 6.07969 1 7.3 1 8.75C1 10.4766 2.39844 11.875 4.12344 11.875H4.75C4.81875 11.875 4.875 11.8188 4.875 11.75V10.8125C4.875 10.7437 4.81875 10.6875 4.75 10.6875H4.12344C3.59687 10.6875 3.10156 10.4781 2.73281 10.0984C2.36562 9.72031 2.17031 9.21094 2.1875 8.68281C2.20156 8.27031 2.34219 7.88281 2.59687 7.55625C2.85781 7.22344 3.22344 6.98125 3.62969 6.87344L4.22188 6.71875L4.43906 6.14687C4.57344 5.79062 4.76094 5.45781 4.99687 5.15625C5.2298 4.85736 5.50571 4.59461 5.81563 4.37656C6.45781 3.925 7.21406 3.68594 8.00313 3.68594C8.79219 3.68594 9.54844 3.925 10.1906 4.37656C10.5016 4.59531 10.7766 4.85781 11.0094 5.15625C11.2453 5.45781 11.4328 5.79219 11.5672 6.14687L11.7828 6.71719L12.3734 6.87344C13.2203 7.10156 13.8125 7.87187 13.8125 8.75C13.8125 9.26719 13.6109 9.75469 13.2453 10.1203C13.066 10.3007 12.8527 10.4437 12.6178 10.541C12.3828 10.6384 12.1309 10.6882 11.8766 10.6875H11.25C11.1812 10.6875 11.125 10.7437 11.125 10.8125V11.75C11.125 11.8188 11.1812 11.875 11.25 11.875H11.8766C13.6016 11.875 15 10.4766 15 8.75C15 7.30156 14.0141 6.08281 12.6781 5.72969Z" fill="#5F5D58"/></svg><span>Drag Your Completed Draft Here or <b>Browse Files</b></span><small>Accepted Format DOC,DOCX,PDF <i>|</i> Max File Size : 25 MB</small></button><input ref={marketplaceDraftInputRef} type="file" accept=".pdf,.doc,.docx" onChange={marketplaceSelectDraft} />{marketplaceDraftFile && <p>{marketplaceDraftFile.name}</p>}{marketplaceUploadMessage && <small className="marketplace_upload_message">{marketplaceUploadMessage}</small>}</section>
        <button className="marketplace_workspace_submit" type="button" onClick={marketplaceSubmitDraft}>Upload &amp; Submit</button></> : marketplacePublishedRequirements.length ? <Marketplace_DraftRequestCards requirements={marketplacePublishedRequirements} bidId={marketplaceRequestBidId} bidAmount={marketplaceRequestBidAmount} onStartBid={(id) => { setMarketplaceRequestBidId(id); setMarketplaceRequestBidAmount(''); }} onAmountChange={setMarketplaceRequestBidAmount} onBidEnter={(event) => { if (event.key === 'Enter' && Number(marketplaceRequestBidAmount) > 0) setMarketplaceRequestBidConfirmation(true); }} onViewDetails={setMarketplaceRequestPreview} /> : <div className="marketplace_workspace_empty"><strong>No draft request selected</strong><p>Published draft requests from other users appear here for you to review and bid on.</p><button type="button" onClick={onReviewBids}>Review Draft Requests</button></div>}
       {marketplaceRequestBidConfirmation && <div className="marketplace_preview_backdrop" role="presentation"><div className="marketplace_preview_modal marketplace_bid_confirmation" role="dialog" aria-modal="true"><h2>Confirm your bid</h2><p>₹{marketplaceRequestBidAmount} will be submitted as your bid to the customer.</p><div><button type="button" onClick={() => setMarketplaceRequestBidConfirmation(false)}>No</button><button type="button" onClick={marketplaceSubmitRequestBid}>Yes</button></div></div></div>}
       {marketplaceRequestPreview && <div className="marketplace_preview_backdrop" role="presentation" onClick={() => setMarketplaceRequestPreview(null)}><div className="marketplace_preview_modal marketplace_requirement_preview" role="dialog" aria-modal="true" aria-labelledby="workspace_requirement_preview_title" onClick={(event) => event.stopPropagation()}><button className="marketplace_preview_close" type="button" onClick={() => setMarketplaceRequestPreview(null)}>×</button><div className="marketplace_review_card_heading"><span>REQUEST DETAILS</span></div><h2 id="workspace_requirement_preview_title">{marketplaceRequestPreview.title}</h2><p>{marketplaceRequestPreview.description || 'No description provided.'}</p><div className="marketplace_requirement_preview_columns"><section><span>DELIVERY</span><p><b>Required By</b><strong>{marketplaceRequestPreview.required_by || 'Not specified'}</strong></p><p><b>Preferred Delivery</b><strong>{marketplaceRequestPreview.delivery_time || 'Not specified'}</strong></p></section><section><span>DELIVERABLES &amp; REVISIONS</span><p><b>Formats</b><strong>DOC + PDF</strong></p><p><b>Revision allowance</b><strong>2 Revisions</strong></p></section></div><section><span>ADDITIONAL REQUIREMENTS</span><p>{marketplaceRequestPreview.notes || 'No additional requirements provided.'}</p></section><section><span>SUPPORTING DOCUMENTS</span><p>No supporting documents listed.</p></section></div></div>}
    </div>
  );
}

function Marketplace_Notifications({ onBack, onOpen }) {
  const [marketplaceNotifications, setMarketplaceNotifications] = useState(Marketplace_ReadLocalNotifications);
  const [marketplaceNotificationError, setMarketplaceNotificationError] = useState('');

  useEffect(() => {
    fetch(`${config.apiBaseUrl}/marketplace/notifications`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
    })
      .then(async (response) => {
        const result = await Marketplace_ReadResponse(response);
        if (!response.ok) throw new Error(result.message || 'Unable to load notifications.');
        const serverNotifications = Array.isArray(result) ? result : result.value || result.data || [];
        const localNotifications = Marketplace_ReadLocalNotifications();
        const mergedNotifications = [...localNotifications, ...serverNotifications].filter((notification, index, all) => all.findIndex((item) => String(item.id) === String(notification.id)) === index);
        setMarketplaceNotifications(mergedNotifications);
      })
      .catch((error) => setMarketplaceNotificationError(error.message));
  }, []);

  const marketplaceFormatNotificationDate = (createdAt) => {
    const date = new Date(createdAt);
    const today = new Date();
    const yesterday = new Date();
    yesterday.setDate(today.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  };

  const marketplaceGroups = marketplaceNotifications.reduce((groups, notification) => {
    const label = marketplaceFormatNotificationDate(notification.created_at);
    if (!groups[label]) groups[label] = [];
    groups[label].push(notification);
    return groups;
  }, {});

  return (
    <div className="marketplace_notifications_page">
      <button className="marketplace_form_back" type="button" onClick={onBack}>← Back to Marketplace</button>
      <h1>Notifications</h1>
      <p className="marketplace_notifications_subtitle">Stay updated with your cases, drafts and important activities.</p>
      {marketplaceNotificationError && <div className="marketplace_upload_error">{marketplaceNotificationError}</div>}
      {!marketplaceNotificationError && !marketplaceNotifications.length && <div className="marketplace_notifications_empty">No notifications yet.</div>}
      {Object.entries(marketplaceGroups).map(([label, notifications]) => <section key={label} className="marketplace_notification_group"><h2>{label}</h2>{notifications.map((notification) => <article className="marketplace_notification_card" key={notification.id} role="button" tabIndex="0" onClick={() => onOpen(notification)} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') onOpen(notification); }}><div className="marketplace_notification_icon">▣</div><div><h3>{notification.title}</h3><p>{notification.message}</p></div><time>{new Date(notification.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time><span className="marketplace_notification_arrow">›</span></article>)}</section>)}
    </div>
  );
}

function Marketplace_PostRequirement({ onBack, onReview, onPublish }) {
  const [marketplaceFormValues, setMarketplaceFormValues] = useState({
    title: '',
    description: '',
    requiredBy: '',
    deliveryTime: '',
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
    const marketplaceOversizedFile = marketplaceNewFiles.find((file) => file.size > Marketplace_MaxSingleUploadBytes);

    if (marketplaceNewFiles.length > marketplaceRemainingSlots) {
      setMarketplaceUploadError('You can upload up to 5 documents.');
    } else if (marketplaceInvalidFile) {
      setMarketplaceUploadError('Only non-empty PDF, DOC, or DOCX files are allowed.');
    } else if (marketplaceOversizedFile) {
      setMarketplaceUploadError('Each document must be 10 MB or smaller.');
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
    const response = await fetch(`${config.apiBaseUrl}/marketplace/requirements`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${localStorage.getItem('authToken') || ''}`,
      },
      body: JSON.stringify({ ...marketplaceFormValues, formats: marketplaceSelectedFormats, files: marketplaceUploadedFiles.map((file) => file.name), fileMetadata: marketplaceUploadedFiles.map((file) => ({ name: file.name, size: file.size, type: file.type })) }),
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
    setMarketplaceWholeEditSnapshot(null);
    setMarketplaceIsReview(true);
  };

  if (marketplaceIsReview) {
    return (
      <Marketplace_ReviewRequirement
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

      {marketplaceFormErrors.length > 0 && <div className="marketplace_form_error" role="alert"><ul>{marketplaceFormErrors.map((error) => <li key={error}>{error}</li>)}</ul></div>}
      <form className="marketplace_requirement_form">
        <Marketplace_FormSection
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
        </Marketplace_FormSection>

        <Marketplace_FormSection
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
            <input type="time" value={marketplaceFormValues.deliveryTime} onChange={(event) => marketplaceUpdateField('deliveryTime', event.target.value)} />
          </label>
        </Marketplace_FormSection>

        <Marketplace_FormSection
          letter="C"
          title="Deliverables"
          hint="File formats you want to receive."
        >
          <div className="marketplace_choice_row">
             <label className="marketplace_choice"><input type="checkbox" checked={marketplaceSelectedFormats.doc} onChange={(event) => { setMarketplaceFormErrors([]); setMarketplaceSelectedFormats((current) => ({ ...current, doc: event.target.checked })); }} /> DOC</label>
             <label className="marketplace_choice"><input type="checkbox" checked={marketplaceSelectedFormats.pdf} onChange={(event) => { setMarketplaceFormErrors([]); setMarketplaceSelectedFormats((current) => ({ ...current, pdf: event.target.checked })); }} /> PDF</label>
          </div>
        </Marketplace_FormSection>

        <Marketplace_FormSection
          letter="F"
          title="Additional Requirements"
          hint="Optional instructions for the advocate."
        >
          <label className="marketplace_field marketplace_field_full">
            <span>Additional notes <em>(optional)</em></span>
            <textarea value={marketplaceFormValues.notes} onChange={(event) => marketplaceUpdateField('notes', event.target.value)} placeholder="Add any additional instructions for the advocate" />
          </label>
        </Marketplace_FormSection>

        <Marketplace_FormSection
          letter="G"
          title="Supporting Documents"
          hint="Title deeds, term sheets or earlier drafts."
        >
          <div className="marketplace_upload_box">
            <Marketplace_UploadIcon />
            <b>Upload supporting documents</b>
            <span>PDF, DOC, DOCX · max 10 MB each · Click to browse</span>
            <input ref={marketplaceFileInputRef} className="marketplace_file_input" id="marketplace_supporting_documents" type="file" accept=".pdf,.doc,.docx,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document" multiple onChange={marketplaceHandleFileUpload} />
          </div>
          {marketplaceUploadError && <small className="marketplace_upload_error">{marketplaceUploadError}</small>}
          {marketplaceUploadedFiles.length > 0 && (
            <div className="marketplace_uploaded_files">
               {marketplaceUploadedFiles.map((file, index) => {
                const marketplaceExtension = file.name.split('.').pop().toUpperCase();
                const marketplaceSize = Marketplace_FormatFileSize(file.size);
                return (
                  <div key={`${file.name}-${index}`}>
                    <b>{marketplaceExtension}</b>
                    <span>{file.name}<small>{marketplaceSize} · Uploaded</small></span>
                    <button type="button" aria-label={`Remove ${file.name}`} onClick={() => marketplaceRemoveFile(file)}><Marketplace_CloseIcon /></button>
                  </div>
                );
              })}
            </div>
          )}
        </Marketplace_FormSection>

      </form>
      <div className="marketplace_requirement_footer">
        <span>Step 1 of 5 · All fields except optional ones are required</span>
        {marketplaceWholeEditSnapshot ? <div className="marketplace_edit_actions"><button type="button" onClick={marketplaceCancelWholeEdit}>Cancel</button><button className="marketplace_review_button" type="button" onClick={marketplaceSaveWholeEdit}>Save changes</button></div> : <button className="marketplace_review_button" type="button" onClick={() => { const errors = marketplaceValidateForm(); if (errors.length) { setMarketplaceFormErrors(errors); return; } setMarketplaceIsReview(true); onReview(); }}>Review Requirement →</button>}
      </div>
    </div>
  );
}

/**
 * Marketplace page. Mounted in App.js:
 *   <Route path="/marketplace" element={<PrivateRoute><Marketplace /></PrivateRoute>} />
 * Sidebar: Navbar.js → EXTRA_MODULES.
 */
export default function Marketplace() {
  const navigate = useNavigate();
  const [marketplaceView, setMarketplaceView] = useState(() => ['workspace', 'quotes', 'posts', 'post-details', 'notifications'].includes(sessionStorage.getItem('marketplaceView')) ? sessionStorage.getItem('marketplaceView') : 'marketplace');
  const [marketplaceSelectedPost, setMarketplaceSelectedPost] = useState(null);
  const [marketplacePostedTitle, setMarketplacePostedTitle] = useState(() => sessionStorage.getItem('marketplacePostedTitle') || '');
  const [marketplacePostedRequirementId, setMarketplacePostedRequirementId] = useState(() => sessionStorage.getItem('marketplacePostedRequirementId') || null);
  const [marketplaceHasBids, setMarketplaceHasBids] = useState(true);
  const [marketplacePaymentQuote, setMarketplacePaymentQuote] = useState(null);
  const [marketplaceWorkspaceTab, setMarketplaceWorkspaceTab] = useState('upload');
  useEffect(() => {
    sessionStorage.setItem('marketplaceView', marketplaceView);
    if (marketplacePostedTitle) sessionStorage.setItem('marketplacePostedTitle', marketplacePostedTitle);
    if (marketplacePostedRequirementId) sessionStorage.setItem('marketplacePostedRequirementId', marketplacePostedRequirementId);
  }, [marketplaceView, marketplacePostedTitle, marketplacePostedRequirementId]);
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
    setMarketplaceView('quotes');
  };
  const marketplaceOpenNotification = async (notification) => {
    try {
      const response = await fetch(`${config.apiBaseUrl}/marketplace/requirements/${notification.requirement_id}`, {
        headers: { Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
      });
      const requirement = await Marketplace_ReadResponse(response);
      if (!response.ok) throw new Error(requirement.message);
      setMarketplacePostedTitle(requirement.title);
      setMarketplacePostedRequirementId(requirement.id);
    } catch (error) {
      setMarketplacePostedTitle(notification.message.replace(/^Your draft requirement, |, has been posted\.$/g, '') || 'Draft Requirement');
      setMarketplacePostedRequirementId(notification.requirement_id);
    }
    setMarketplaceHasBids(false);
    setMarketplaceView('quotes');
  };
  const marketplaceCompletePayment = async (quote) => {
    const requirementId = quote.requirement?.id || marketplacePostedRequirementId;
    const bidId = quote.bid?.id;
    if (!requirementId || !bidId) {
      window.alert('This bid is missing its payment reference. Please refresh the bids and try again.');
      return;
    }
    try {
      const orderResponse = await fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirementId}/payment/order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
        body: JSON.stringify({ bidId }),
      });
      const order = await Marketplace_ReadResponse(orderResponse);
      if (!orderResponse.ok) throw new Error(order.message || 'Unable to create the payment order.');
      if (!window.Razorpay) throw new Error('Razorpay Checkout is unavailable. Please refresh the page.');
      const razorpay = new window.Razorpay({
        key: process.env.REACT_APP_RAZORPAY_KEY_ID,
        amount: order.amount,
        currency: order.currency,
        name: 'JuristBot AI',
        description: `Legal draft: ${quote.requirement?.title || marketplacePostedTitle}`,
        order_id: order.order_id,
        theme: { color: '#f5b400' },
        handler: async (paymentResponse) => {
          try {
            const verificationResponse = await fetch(`${config.apiBaseUrl}/marketplace/requirements/${requirementId}/payment/verify`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('authToken') || ''}` },
              body: JSON.stringify(paymentResponse),
            });
            const verification = await Marketplace_ReadResponse(verificationResponse);
            if (!verificationResponse.ok) throw new Error(verification.message || 'Payment verification failed.');
            setMarketplacePostedRequirementId(requirementId);
            setMarketplacePostedTitle(quote.requirement?.title || marketplacePostedTitle);
            setMarketplacePaymentQuote(null);
            navigate('/payment-success', { state: { marketplace: true, orderId: paymentResponse.razorpay_order_id, requestTitle: quote.requirement?.title || marketplacePostedTitle, advocate: quote.name, amount: Number(order.amount) / 100, paymentMethod: 'Razorpay', expectedDelivery: '3 Business Days' } });
          } catch (error) {
            window.alert(error.message);
          }
        },
        modal: { ondismiss: () => {} },
      });
      razorpay.on('payment.failed', (paymentError) => window.alert(paymentError.error?.description || 'Payment failed.'));
      razorpay.open();
    } catch (error) {
      window.alert(error.message);
    }
  };

  return (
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
                  <strong>{marketplaceView === 'review' ? 'Review Requirement' : marketplaceView === 'quotes' ? (marketplacePaymentQuote ? 'Confirm & Pay' : 'Advocate Quotes') : marketplaceView === 'posts' ? 'My Posts' : marketplaceView === 'post-details' ? 'Post Details' : marketplaceView === 'notifications' ? 'Notifications' : marketplaceView === 'workspace' ? 'Advocate Workspace' : 'Post a Legal Draft'}</strong>
                </>
              ) : <strong>Legal Marketplace</strong>}
            </div>
          <div className="marketplace_breadcrumb_actions">
            <button className="marketplace_icon_button" type="button" aria-label="Search">
              <Marketplace_SearchIcon />
            </button>
            <button className="marketplace_icon_button" type="button" aria-label="Notifications" onClick={() => setMarketplaceView('notifications')}>
              <Marketplace_BellIcon />
            </button>
          </div>
        </div>
        {marketplaceIsRequirementForm ? (
          <Marketplace_PostRequirement onBack={() => setMarketplaceView('marketplace')} onReview={() => setMarketplaceView('review')} onPublish={marketplacePublishRequirement} />
        ) : marketplaceView === 'notifications' ? (
          <Marketplace_Notifications onBack={() => setMarketplaceView('marketplace')} onOpen={marketplaceOpenNotification} />
        ) : marketplaceView === 'posts' ? (
          <Marketplace_MyPosts onBack={() => setMarketplaceView('marketplace')} onWorkspace={(post) => { if (post?.id) { setMarketplaceSelectedPost(post); setMarketplaceView('post-details'); } else { setMarketplaceWorkspaceTab('upload'); setMarketplaceView('requirement'); } }} />
        ) : marketplaceView === 'post-details' ? (
          <Marketplace_PostDetails post={marketplaceSelectedPost || Marketplace_DemoPosts[0]} onBack={() => setMarketplaceView('posts')} />
        ) : marketplaceView === 'quotes' ? (
            marketplacePaymentQuote ? <Marketplace_ConfirmPay quote={marketplacePaymentQuote} requestTitle={marketplacePostedTitle} onPayment={() => marketplaceCompletePayment(marketplacePaymentQuote)} onBack={() => setMarketplacePaymentQuote(null)} /> : <Marketplace_AdvocateQuotes requestTitle={marketplacePostedTitle} hasBids={marketplaceHasBids} onConfirmPay={setMarketplacePaymentQuote} onWorkspace={() => { setMarketplaceWorkspaceTab('upload'); setMarketplaceView('workspace'); }} onDraftRequest={() => { setMarketplaceWorkspaceTab('request'); setMarketplaceView('workspace'); }} onNeedDraft={() => setMarketplaceView('marketplace')} onAssignments={() => setMarketplaceView('posts')} onBack={() => setMarketplaceView('marketplace')} />
        ) : marketplaceView === 'workspace' ? (
          <Marketplace_AdvocateWorkspace requestTitle={marketplacePostedTitle} requirementId={marketplacePostedRequirementId} initialTab={marketplaceWorkspaceTab} onNeedDraft={() => setMarketplaceView('marketplace')} onAssignments={() => setMarketplaceView('quotes')} onReviewBids={() => setMarketplaceView('quotes')} onBack={() => setMarketplaceView('quotes')} />
        ) : <>
        <header className="marketplace_page_header">
          <div>
            <h1 className="marketplace_page_title">Legal Marketplace</h1>
            <p className="marketplace_page_subtitle">
              Connect with qualified advocates for legal drafting and professional legal services.
            </p>
          </div>
          <nav className="marketplace_page_tabs" aria-label="Marketplace sections">
              <button className="marketplace_page_tab marketplace_page_tab_active" type="button" onClick={() => setMarketplaceView('requirement')}>
                Need a Legal Draft
              </button>
              <button className="marketplace_page_tab" type="button" onClick={() => setMarketplaceView('quotes')}>My Assignments</button>
              <button className="marketplace_page_tab" type="button" onClick={() => setMarketplaceView('workspace')}>Workspace</button>
          </nav>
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
            <div className="marketplace_action_icon"><Marketplace_FilePlusIcon /></div>
            <h2 className="marketplace_action_title">Post Your Requirement</h2>
            <p className="marketplace_action_description">
              Tell us what you need drafted and receive quotes from advocates.
            </p>
            <button className="marketplace_action_button marketplace_action_button_primary" type="button" onClick={() => setMarketplaceView('requirement')}>
              Post Now
            </button>
          </article>
          <article className="marketplace_action_card">
            <div className="marketplace_action_icon"><Marketplace_EyeIcon /></div>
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
          <span><Marketplace_VerifiedIcon /> Bar Council-verified advocates</span>
          <span><Marketplace_SecureIcon /> Secure payments</span>
          <span><Marketplace_TrackingIcon /> Milestone tracking</span>
        </footer>
        </>}
      </div>
    </div>
  );
}
