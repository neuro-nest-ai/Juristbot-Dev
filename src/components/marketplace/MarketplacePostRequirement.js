import { useRef, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import { MarketplaceFormSection, MarketplaceReviewRequirement } from './MarketplaceReviewRequirement';
import { MarketplaceTimeInput, MarketplaceCloseIcon, MarketplaceUploadIcon } from './MarketplaceSharedUi';
import { Marketplace_FutureDate, Marketplace_FormatFileSize, Marketplace_ReadFileAsDataUrl } from './MarketplaceShared';
import { Marketplace_IsValidFile } from '../../utils/marketplaceDraftFiles';
import { Marketplace_MaxUploadBytes, Marketplace_MaxDescriptionLength, Marketplace_MinDescriptionLength, Marketplace_MaxTitleLength } from './Marketplace';

export function MarketplacePostRequirement({ onBack, onReview, onPublish }) {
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
export default MarketplacePostRequirement;

