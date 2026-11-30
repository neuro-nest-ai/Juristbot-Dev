import { useEffect, useLayoutEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import {
  Marketplace_CurrentUserName,
  Marketplace_EmitToast,
  Marketplace_IsDraftAccepted,
} from './MarketplaceDraftShared';
import {
  Marketplace_DraftFileForFormat,
  Marketplace_DraftSource,
  Marketplace_RequestedDraftFormats,
} from '../../utils/marketplaceDraftFiles';

export default function MarketplaceFinalDraft({ post, onBack, onAsk, onDownload }) {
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
