import React, { useEffect, useState } from 'react';
import { Marketplace_Api, Marketplace_ReadResponse } from '../../services/marketplaceApi';

export function MarketplaceAdvocateRequestList({ requirements, onSelect, onBack, onNeedDraft, onAssignments, onDraftRequest, onReviewBids, actionLabel = 'Open Workspace' }) {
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
