import React, { useEffect, useRef, useState } from 'react';
import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf';
import { MarketplaceDocxPreview } from './MarketplaceDocumentPreview';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import { Marketplace_CurrentUserName, Marketplace_EmitToast, Marketplace_IsDraftAccepted, Marketplace_RevisionData, MarketplaceRevisionCountdown, MarketplaceTabs } from './MarketplaceDraftShared';
import { Marketplace_DraftFileForFormat, Marketplace_DraftFormatError, Marketplace_DraftSource, Marketplace_DraftUploadError, Marketplace_IsValidFile, Marketplace_MergeDrafts, Marketplace_RequestedDraftFormats } from '../../utils/marketplaceDraftFiles';
import { Marketplace_FormatFileSize, Marketplace_CurrentUserId, Marketplace_NormalizeFileList, Marketplace_IsUploadSessionClosed, Marketplace_IsRevisionWorkflowActive, MarketplaceRequirementFiles, Marketplace_ReadLocalDrafts, Marketplace_SaveLocalDraft, Marketplace_SaveLocalNotification } from './MarketplaceComponentShared';
import { MarketplaceAdvocateQuotes } from './MarketplaceAdvocateQuotes';
import { MarketplaceAdvocateRequestList } from './MarketplaceAdvocateRequestList';
import { MarketplaceDraftRequestCards } from './MarketplaceDraftRequestCards';
import { MarketplaceRequesterDocuments } from './MarketplaceRequesterDocuments';
import { MarketplaceVersionHistory } from './MarketplaceVersionHistory';

export function MarketplaceAdvocateWorkspace({ requestTitle, requirementId, initialTab = 'upload', initialRequest = null, hasBids, onConfirmPay, onBack, onNeedDraft: externalOnNeedDraft, onAssignments, onReviewBids, onWorkspace, onWorkspaceTabChange, onSelectRequest }) {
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
