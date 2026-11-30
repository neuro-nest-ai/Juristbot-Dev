import React from 'react';

export function MarketplaceVersionHistory({ revisions, revisionLimit, requested, pendingRevision, onUpload, onView, onEdit }) {
  if (!requested) return null;
   const orderedRevisions = revisions.filter((revision) => Number(revision.revision_number || 0) > 1).sort((a, b) => Number(a.revision_number || 0) - Number(b.revision_number || 0));
   const highestRevision = revisions.reduce((highest, revision, index) => Math.max(highest, Number(revision.revision_number) || index + 1), 0);
  const nextRevision = highestRevision + 1;
  return <section className="marketplace_workspace_revision_history">
    <div><h2>Draft Versions</h2><p>{orderedRevisions.length} submitted · {Math.max(0, revisionLimit + 1 - orderedRevisions.length)} upload remaining</p></div>
    {pendingRevision && <article className="marketplace_workspace_revision_pending">
      <div className="marketplace_revision_version"><span>Version {nextRevision} · Revision {nextRevision - 1}</span><small>Awaiting upload</small></div>
       <div className="marketplace_revision_actions"><button type="button" disabled><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.8 12s3.2-6 9.2-6 9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8"/></svg>View</button><button type="button" onClick={onEdit}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/></svg>Edit</button></div>
    </article>}
    {orderedRevisions.map((revision, index) => <article key={revision.id || `${revision.revision_number}-${revision.file_name}`}>
       <div className="marketplace_revision_version"><span>Version {revision.revision_number}{revision.revision_number > 1 ? ` · Revision ${revision.revision_number - 1}` : ''}{index === orderedRevisions.length - 1 ? ' · Latest' : ''}</span><small>{revision.created_at ? new Date(revision.created_at).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Submitted draft'}</small></div>
       <div className="marketplace_revision_actions"><button type="button" onClick={() => onView(revision)}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.8 12s3.2-6 9.2-6 9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6Z" stroke="currentColor" strokeWidth="1.8"/><circle cx="12" cy="12" r="2.6" stroke="currentColor" strokeWidth="1.8"/></svg>View</button><button type="button" onClick={onEdit}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><path d="M4.5 17.2069V18.9998C4.5 19.1325 4.55268 19.2596 4.64645 19.3534C4.74021 19.4472 4.86739 19.4998 5 19.4998H6.793C6.92535 19.4998 7.05229 19.4473 7.146 19.3538L15.646 10.8538L13.146 8.35385L4.646 16.8538C4.55253 16.9476 4.50003 17.0745 4.5 17.2069ZM15.09 6.40985L17.59 8.90985L18.793 7.70685C18.9805 7.51932 19.0858 7.26501 19.0858 6.99985C19.0858 6.73468 18.9805 6.48038 18.793 6.29285L17.707 5.20685C17.5195 5.01938 17.2652 4.91406 17 4.91406C16.7348 4.91406 16.4805 5.01938 16.293 5.20685L15.09 6.40985Z" stroke="#F5B400"/></svg>Edit</button></div>
    </article>)}
  </section>;
}
