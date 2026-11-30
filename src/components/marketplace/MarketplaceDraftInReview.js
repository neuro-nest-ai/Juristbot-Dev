import React, { useEffect, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import {
  Marketplace_DraftFileForFormat,
  Marketplace_DraftPdfSource,
  Marketplace_DraftSource,
  Marketplace_IsDocxSource,
  Marketplace_IsDocumentPreviewSource,
  Marketplace_MergeDrafts,
  Marketplace_RequestedDraftFormats,
} from '../../utils/marketplaceDraftFiles';
import { MarketplaceDocxPreview, MarketplaceDraftDownload } from './MarketplaceDocumentPreview';
import {
  Marketplace_IsDraftAccepted,
  Marketplace_ReadLocalDrafts,
  Marketplace_RevisionData,
  MarketplaceRevisionCountdown,
  MarketplaceTabs,
} from './MarketplaceDraftShared';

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

export default MarketplaceDraftInReview;
