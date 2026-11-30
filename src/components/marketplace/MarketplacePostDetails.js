import React, { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import { MarketplaceTabs } from './MarketplaceDraftShared';
import { Marketplace_DraftFileForFormat, Marketplace_DraftSource } from '../../utils/marketplaceDraftFiles';

function Marketplace_ReadLocalMessages(requirementId) {
  try {
    return JSON.parse(localStorage.getItem(`marketplaceMessages:${sessionStorage.getItem('authToken') || 'guest'}:${requirementId}`) || '[]');
  } catch (error) {
    return [];
  }
}

function Marketplace_SaveLocalMessage(requirementId, message) {
  const messages = Marketplace_ReadLocalMessages(requirementId);
  if (!messages.some((item) => String(item.id) === String(message.id))) {
    localStorage.setItem(`marketplaceMessages:${sessionStorage.getItem('authToken') || 'guest'}:${requirementId}`, JSON.stringify([...messages, message]));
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

export default MarketplacePostDetails;
