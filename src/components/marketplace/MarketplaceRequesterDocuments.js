import React from 'react';
import { Marketplace_FormatFileSize, Marketplace_NormalizeFileList } from './MarketplaceComponentShared';

export function MarketplaceRequesterDocuments({ files, onPreview }) {
  const parsedFiles = Marketplace_NormalizeFileList(files);
  if (!Array.isArray(parsedFiles) || !parsedFiles.length) return <span className="marketplace_workspace_documents_placeholder">No documents posted by the requester.</span>;
  return <>{parsedFiles.map((file, index) => {
    const document = typeof file === 'string' ? { name: file } : file || {};
    const name = document.name || document.file_name || `Requester document ${index + 1}`;
    const size = document.size ? Marketplace_FormatFileSize(document.size) : 'Uploaded';
    const uploadedOn = document.uploaded_on || document.uploadedAt || document.created_at || document.date;
    const date = uploadedOn ? new Date(uploadedOn).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Uploaded';
    return <React.Fragment key={`${name}-${index}`}><span>{name}</span><span>{size}</span><span>{date}</span><button type="button" onClick={() => onPreview(document)}>Preview</button></React.Fragment>;
  })}</>;
}
