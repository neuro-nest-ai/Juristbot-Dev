import axiosInstance from '../components/config/apiconfig';

const Marketplace_AllowedFileExtensions = new Set(['pdf', 'doc', 'docx']);
const Marketplace_AllowedFileTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export function Marketplace_ApiBaseUrl() {
  return String(axiosInstance.defaults?.baseURL || '').replace(/\/$/, '');
}

export function Marketplace_RequestedDraftFormats(value) {
  let formats = value;
  if (typeof formats === 'string') {
    try { formats = JSON.parse(formats); } catch (error) { formats = {}; }
  }
  return { pdf: Boolean(formats?.pdf), docx: Boolean(formats?.docx || formats?.doc) };
}

export function Marketplace_DraftFormatError(files, formats) {
  const requested = Marketplace_RequestedDraftFormats(formats);
  if (!requested.pdf && !requested.docx) return '';
  const names = files.map((file) => String(file?.name || '').toLowerCase());
  const hasPdf = names.filter((name) => name.endsWith('.pdf')).length;
  const hasDocx = names.filter((name) => name.endsWith('.docx')).length;
  const expectedCount = Number(requested.pdf) + Number(requested.docx);
  if (names.length !== expectedCount || hasPdf !== Number(requested.pdf) || hasDocx !== Number(requested.docx)) {
    return requested.pdf && requested.docx
      ? 'Upload exactly one PDF file and one DOCX file.'
      : requested.pdf
        ? 'Upload exactly one PDF file.'
        : 'Upload exactly one DOCX file.';
  }
  return '';
}

export function Marketplace_DraftUploadError(files, existingFiles, formats) {
  const requested = Marketplace_RequestedDraftFormats(formats);
  const allFiles = [...existingFiles, ...files];
  const extensions = allFiles.map((file) => String(file?.name || '').toLowerCase().split('.').pop());
  if (extensions.some((extension) => !['pdf', 'docx'].includes(extension))) return 'Only PDF and DOCX files are allowed.';
  if (requested.pdf && extensions.filter((extension) => extension === 'pdf').length > 1) return 'Only one PDF file is allowed.';
  if (requested.docx && extensions.filter((extension) => extension === 'docx').length > 1) return 'Only one DOCX file is allowed.';
  const expectedCount = Number(requested.pdf) + Number(requested.docx);
  if (expectedCount && allFiles.length > expectedCount) return requested.pdf && requested.docx ? 'Upload exactly one PDF file and one DOCX file.' : Marketplace_DraftFormatError(allFiles, formats);
  return '';
}

export async function Marketplace_IsValidFile(file) {
  const extension = file.name.split('.').pop().toLowerCase();
  if (!file.size || !Marketplace_AllowedFileExtensions.has(extension)) return false;
  if (file.type && !Marketplace_AllowedFileTypes.has(file.type)) return false;
  const header = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const textHeader = new TextDecoder().decode(header);
  if (extension === 'pdf') return textHeader.startsWith('%PDF-');
  if (extension === 'docx') return header[0] === 0x50 && header[1] === 0x4b;
  return header[0] === 0xd0 && header[1] === 0xcf && header[2] === 0x11 && header[3] === 0xe0;
}

export function Marketplace_IsDocumentPreviewSource(source, fileName = '') {
  const value = String(source || '').trim();
  if (!value || value.startsWith('<')) return false;
  return value.startsWith('data:application/pdf') || value.startsWith('blob:') || /\.pdf($|[?#])/i.test(fileName || value);
}

export function Marketplace_IsDocxSource(source, fileName = '', fileType = '') {
  return /application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document/i.test(String(fileType || source)) || /\.docx($|[?#])/i.test(fileName || source);
}

export function Marketplace_MergeDrafts(...draftSources) {
  const drafts = new Map();
  draftSources.flat().filter(Boolean).forEach((draft) => {
    const normalized = typeof draft === 'string' ? { file_name: draft } : draft;
    const key = normalized.revision_number
      ? `${normalized.requirement_id || ''}:${normalized.revision_number}:${normalized.file_name || normalized.name || ''}`
      : normalized.id || `${normalized.requirement_id || ''}:${normalized.file_name || normalized.name || ''}`;
    drafts.set(String(key), normalized);
  });
  return [...drafts.values()].sort((a, b) => {
    const revisionDifference = Number(a.revision_number || 0) - Number(b.revision_number || 0);
    return revisionDifference || new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
  });
}

export function Marketplace_DraftSource(draft) {
  const source = draft?.dataUrl || draft?.file_data || draft?.fileData || draft?.url || draft?.file_url
    || draft?.file_path || draft?.fileUrl || draft?.path || draft?.documentPath || draft?.storage_path
    || draft?.document_url || draft?.download_url || draft?.document?.url || draft?.document?.file_url || '';
  if (!source || /^data:|^https?:|^blob:/i.test(String(source))) return source;
  const normalizedPath = String(source).replace(/\\/g, '/');
  if (normalizedPath.startsWith('/')) return `${Marketplace_ApiBaseUrl()}${normalizedPath}`;
  if (/^(uploads|documents|files)\//i.test(normalizedPath)) return `${Marketplace_ApiBaseUrl()}/${normalizedPath}`;
  const mimeType = draft?.file_type || draft?.fileType || (/\.pdf$/i.test(draft?.file_name || draft?.name || '') ? 'application/pdf' : 'application/octet-stream');
  return `data:${mimeType};base64,${source}`;
}

export function Marketplace_DraftPdfSource(draft) {
  const source = draft?.pdf_file_data;
  if (!source) return '';
  if (/^data:|^https?:|^blob:/i.test(String(source))) return source;
  return `data:${draft?.pdf_file_type || 'application/pdf'};base64,${source}`;
}

export function Marketplace_DraftAdditionalFiles(draft) {
  if (Array.isArray(draft?.additional_files)) return draft.additional_files;
  if (typeof draft?.additional_files === 'string') {
    try { return JSON.parse(draft.additional_files) || []; } catch (error) { return []; }
  }
  return [];
}

export function Marketplace_DraftFileForFormat(draft, format) {
  const primary = { file_name: draft?.file_name || draft?.fileName, file_type: draft?.file_type || draft?.fileType || draft?.type, file_data: draft?.file_data || draft?.fileData || draft?.dataUrl };
  const files = [primary, ...Marketplace_DraftAdditionalFiles(draft)]
    .map((file) => ({ file_name: file.file_name || file.fileName, file_type: file.file_type || file.fileType, file_data: file.file_data || file.fileData || file.dataUrl }))
    .filter((file) => file.file_name);
  const match = files.find((file) => format === 'pdf' ? /\.pdf$/i.test(file.file_name) : /\.docx$/i.test(file.file_name));
  if (match) return match;
  if (format === 'pdf' && draft?.pdf_file_data) return { file_name: draft.pdf_file_name || 'completed-draft.pdf', file_type: draft.pdf_file_type || 'application/pdf', file_data: draft.pdf_file_data };
  return null;
}
