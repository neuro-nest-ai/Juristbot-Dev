import React, { useEffect, useRef, useState } from 'react';
import { renderAsync as renderDocxAsync } from 'docx-preview';
import { Marketplace_DraftFileForFormat, Marketplace_DraftSource } from '../../utils/marketplaceDraftFiles';

export function MarketplaceDraftDownload({ draft, format, label }) {
  const file = Marketplace_DraftFileForFormat(draft, format);
  if (!file || !Marketplace_DraftSource(file)) return null;
  return <button className="marketplace_draft_download_button" type="button" onClick={() => {
    const link = document.createElement('a');
    link.href = Marketplace_DraftSource(file);
    link.download = file.file_name;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }}>Download {label}</button>;
}

export function MarketplaceDocxPreview({ source, name, className = '', revealRatio = 0 }) {
  const containerRef = useRef(null);
  const [documentHeight, setDocumentHeight] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setError('');
    if (!containerRef.current || !source) return undefined;
    containerRef.current.replaceChildren();
    const measureDocument = () => {
      if (!cancelled && revealRatio > 0 && containerRef.current) {
        const container = containerRef.current;
        const containerTop = container.getBoundingClientRect().top;
        const renderedHeight = Array.from(container.querySelectorAll('*')).reduce((height, element) => {
          const rect = element.getBoundingClientRect();
          return Math.max(height, rect.bottom - containerTop);
        }, container.scrollHeight);
        setDocumentHeight(Math.ceil(renderedHeight));
      }
    };
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measureDocument) : null;
    resizeObserver?.observe(containerRef.current);
    fetch(source)
      .then((response) => {
        if (!response.ok) throw new Error('Unable to load this document.');
        return response.blob();
      })
      .then((blob) => renderDocxAsync(blob, containerRef.current, null, { inWrapper: true, breakPages: true }))
      .then(() => window.requestAnimationFrame(() => {
        measureDocument();
        containerRef.current?.parentElement?.scrollTo({ top: 0, left: 0 });
      }))
      .catch((loadError) => {
        if (!cancelled) setError(loadError.message || 'Unable to preview this DOCX file.');
      });
    return () => { cancelled = true; resizeObserver?.disconnect(); };
  }, [source, revealRatio]);

  const revealHeight = documentHeight ? documentHeight * revealRatio : 0;
  return <div className={`marketplace_docx_preview ${className}`.trim()}><div className="marketplace_docx_canvas" style={documentHeight ? { height: documentHeight } : undefined}><div ref={containerRef} aria-label={`${name || 'DOCX document'} preview`} />{revealHeight > 0 && <div className="marketplace_docx_blur_overlay" style={{ top: revealHeight, height: Math.max(0, documentHeight - revealHeight) }} aria-hidden="true" />}</div>{error && <p className="marketplace_document_preview_error">{error}</p>}</div>;
}
