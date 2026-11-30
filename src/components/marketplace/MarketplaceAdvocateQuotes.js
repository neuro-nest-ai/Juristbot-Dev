import React, { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';
import { Marketplace_EmitToast, MarketplaceTabs } from './MarketplaceDraftShared';
import { Marketplace_FormatFileSize, Marketplace_NormalizeFileList, MarketplaceRequirementFiles } from './MarketplaceComponentShared';

export function MarketplaceAdvocateQuotes({ requestTitle, initialRequirement = null, onBack, onWorkspace, onDraftRequest, onNeedDraft, onAssignments, onConfirmPay, onSelectRequirement, embedded = false, activeTopTab = 'assignments' }) {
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
