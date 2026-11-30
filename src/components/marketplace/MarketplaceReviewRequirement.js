import { useState } from 'react';
import { MarketplaceTimeInput, MarketplaceEditIcon } from './MarketplaceSharedUi';
import { Marketplace_FormatFileSize, Marketplace_FormatTime, Marketplace_FutureDate } from './MarketplaceShared';

export function MarketplaceFormSection({ letter, title, hint, children }) {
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

export function MarketplaceReviewRequirement({ formValues, selectedFormats, uploadedFiles, onBack, onEdit, onUpdate, onPublish, onPublished }) {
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
