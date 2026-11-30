import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import { api, apiErrorMessage } from '../config/api';
import { formatDate, paiseToRupees } from '../utils/format';

function sizeLabel(size) { return size ? `${(Number(size) / 1024 / 1024).toFixed(1)} MB` : '—'; }

const demoPostedFiles = [1, 2, 3].map((id) => ({
  id: `demo-posted-${id}`,
  original_name: 'Property Details.PDF',
  file_size: 2.4 * 1024 * 1024,
  created_at: '2026-10-08',
  demo: true,
}));

export default function DraftUpload() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [postedFiles, setPostedFiles] = useState([]);
  const [completedFiles, setCompletedFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [previewFile, setPreviewFile] = useState(null);
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState('upload');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const orderResponse = await api.get(`/marketplace/orders/${id}`);
      const nextOrder = orderResponse.data.order;
      setOrder(nextOrder);
      setLoading(false);

      const [requestFilesResponse, completedFilesResponse] = await Promise.allSettled([
        api.get(`/marketplace/requests/${nextOrder.request_id}/files`),
        api.get(`/marketplace/orders/${id}/files`),
      ]);
      setPostedFiles(requestFilesResponse.status === 'fulfilled' ? requestFilesResponse.value.data.files || [] : []);
      setCompletedFiles(completedFilesResponse.status === 'fulfilled' ? completedFilesResponse.value.data.files || [] : []);
    } catch (error) {
      toast.error(apiErrorMessage(error));
      setLoading(false);
    }
  }, [id]);

  useEffect(() => { load(); }, [load]);

  const previewRequestFile = async (file) => {
    try {
      const response = await api.get(`/marketplace/requests/${order.request_id}/files/${file.id}`, { responseType: 'blob' });
      const url = URL.createObjectURL(response.data);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch (error) { toast.error(apiErrorMessage(error)); }
  };

  const uploadCompleted = async (event) => {
    const files = Array.from(event.target.files || []);
    if (!files.length) return;
    setUploading(true);
    try {
      const formData = new FormData();
      files.forEach((file) => formData.append('files', file));
      await api.post(`/marketplace/orders/${id}/files`, formData, { headers: { 'Content-Type': 'multipart/form-data' } });
      toast.success('Completed draft uploaded');
      const response = await api.get(`/marketplace/orders/${id}/files`);
      setCompletedFiles(response.data.files || []);
    } catch (error) { toast.error(apiErrorMessage(error)); } finally { setUploading(false); event.target.value = ''; }
  };

  const visiblePostedFiles = postedFiles.length ? postedFiles : demoPostedFiles;
  const previewPostedFile = (file) => file.demo ? setPreviewFile(file) : previewRequestFile(file);
  const switchWorkspaceTab = (tab, selector) => {
    setActiveWorkspaceTab(tab);
    document.querySelector(selector)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  if (loading) return <div className="workspace-empty">Loading Advocate Workspace...</div>;
  if (!order) return <div className="workspace-empty">Order not found.</div>;

  return <div className="upload-page">
   <button className="back-link" onClick={() => navigate(`/marketplace/orders/${id}/track`)}>&larr; Back to Order Tracking</button>
   <div className="post-head"><div><h1 className="marketplace-title">Advocate Workspace</h1><p className="marketplace-subtitle">Collaborate with your advocate on {order.order_number}.</p></div></div>
   <div className="workspace-top-tabs"><button onClick={() => navigate('/marketplace/requests/new')}>Need a Legal Draft</button><button onClick={() => navigate('/marketplace/assignments')}>My Assignments</button><button className="active">Workspace</button></div>
   <section className="advocate-order-head"><div className="advocate-avatar">{(order.advocate_name || 'AD').split(' ').map((word) => word[0]).join('').slice(0, 2)}</div><div><h2>{order.advocate_name || 'Assigned Advocate'} <span className="verified-badge"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M6 1.5L10 3V6C10 8.5 8.25 10 6 10.5C3.75 10 2 8.5 2 6V3L6 1.5Z" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" stroke="#FFD34D"/><path d="M4.5 6L5.5 7L7.5 5" strokeWidth="1.1" strokeLinecap="round" strokeLinejoin="round" stroke="#FFD34D"/></svg>Verified Advocate</span></h2><span>Commercial &amp; Corporate Law</span></div><div className="order-head-right"><small>ORDER</small><strong>{order.title}</strong><b>Draft Status: In Progress</b></div></section>
   <div className="quote-tabs"><button className={`quote-tab ${activeWorkspaceTab === 'upload' ? 'active' : ''}`} onClick={() => switchWorkspaceTab('upload', '.upload-completed')}>Upload a Draft</button><button className={`quote-tab ${activeWorkspaceTab === 'review' ? 'active' : ''}`} onClick={() => switchWorkspaceTab('review', '.client-requirements-card')}>Review Drafts</button><button className={`quote-tab ${activeWorkspaceTab === 'completed' ? 'active' : ''}`} onClick={() => completedFiles.length ? switchWorkspaceTab('completed', '.uploaded-complete-list') : toast.info('No completed draft is available yet.')}>Completed Drafts</button><button className="quote-tab" onClick={() => navigate(`/marketplace/orders/${id}/track`)}>Track Order</button><button className="quote-tab" onClick={() => navigate(`/marketplace/requests/${order.request_id}/quotes`)}>Draft Request</button><button className="quote-tab" onClick={() => navigate(`/marketplace/requests/${order.request_id}/quotes`)}>Review &amp; Accept Bids</button></div>
   <section className="upload-summary-card"><div><small>REQUEST</small><strong>{order.title}</strong></div><div><small>REQUIRED BY</small><strong>{formatDate(order.deadline)}</strong></div><div className="summary-actions"><button className="yellow-btn" onClick={() => navigate(`/marketplace/requests/${order.request_id}`)}><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M2.5 12C2.5 12 6 5.5 12 5.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /><circle cx="12" cy="12" r="2.8" stroke="currentColor" strokeWidth="1.8" /></svg>View</button></div></section>
    <section className="workspace-detail-card client-requirements-card"><div className="workspace-detail-heading"><h2>Client Requirements</h2></div><div className="client-requirements-grid"><div><small>Document Type</small><strong>{order.category || 'Legal Draft'}</strong><small>Client Brief</small><p>{order.description || 'No client brief was provided.'}</p></div><div><small>Jurisdiction</small><strong>{order.jurisdiction || 'Any'}</strong><small>Required By</small><strong>{formatDate(order.deadline)}</strong></div></div></section>
    <section className="workspace-detail-card posted-documents-card"><div className="workspace-detail-heading"><h2>↗ Posted Documents</h2></div><div className="posted-documents-list"><div className="posted-document-header"><span>File Name</span><span>Size</span><span>Uploaded On</span><span>Actions</span></div>{visiblePostedFiles.map((file) => <div className="posted-document-row" key={file.id}><span title={file.original_name}>{file.original_name}</span><span>{sizeLabel(file.file_size)}</span><span>{formatDate(file.created_at)}</span><button className="outline-btn" onClick={() => previewPostedFile(file)}>Preview</button></div>)}</div></section>
    <section className="workspace-detail-card upload-completed"><div className="workspace-detail-heading"><h2>↗ Upload Completed Draft</h2></div><label className="completed-upload-box"><input type="file" hidden multiple accept=".pdf,.doc,.docx" onChange={uploadCompleted} disabled={uploading} /><svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 18H6C3.79086 18 2 16.2091 2 14C2 11.7909 3.79086 10 6 10C6.07031 10 6.13999 10.0018 6.20908 10.0054C6.67009 6.56338 9.63289 4 13.2 4C16.8553 4 19.8748 6.69074 20.387 10.2037C21.3733 10.6815 22 11.6863 22 12.8C22 14.3464 20.7464 15.6 19.2 15.6H17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/><path d="M12 21V12M12 12L8.5 15.5M12 12L15.5 15.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"/></svg><strong>{uploading ? 'Uploading...' : <>Drag Your Completed Draft Here or <em>Browse Files</em></>}</strong><small>Accepted Format DOC,DOCX,PDF <b>|</b> Max File Size : 25 MB</small></label>{completedFiles.length ? <div className="uploaded-complete-list">{completedFiles.map((file) => <span key={file.id}>{file.original_name}</span>)}</div> : null}</section>
    <button className="upload-submit" type="button" onClick={() => completedFiles.length ? toast.success('Draft submitted for review') : toast.info('Upload a completed draft first')} disabled={uploading}>Upload &amp; Submit</button>
    {previewFile && <div className="preview-overlay" role="dialog" aria-modal="true" aria-label="Document preview" onClick={() => setPreviewFile(null)}><div className="preview-dialog" onClick={(event) => event.stopPropagation()}><div className="preview-dialog-header"><strong>{previewFile.original_name}</strong><button type="button" onClick={() => setPreviewFile(null)} aria-label="Close preview">×</button></div><div className="preview-document"><h1>Property Details</h1><p className="preview-document-meta">Commercial Lease Agreement · {formatDate(previewFile.created_at)}</p><hr /><h2>Property Information</h2><p>This demo document contains the property details and supporting information shared for the legal drafting request.</p><div className="preview-lines"><i /><i /><i /><i /><i /><i /></div><h2>Supporting Details</h2><p>Location, parties, premises description and relevant lease terms are included in the source document.</p></div></div></div>}
   </div>;
}
