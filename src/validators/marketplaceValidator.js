const allowedExtensions = new Set(['pdf', 'doc', 'docx']);
const allowedTypes = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);
const maxUploadBytes = 50 * 1024 * 1024;

function requestedDraftFormats(value) {
  if (!value) return null;
  let formats = value;
  if (typeof formats === 'string') {
    try { formats = JSON.parse(formats); } catch (error) { return null; }
  }
  if (!formats || typeof formats !== 'object') return null;
  const requested = { pdf: Boolean(formats.pdf), docx: Boolean(formats.docx || formats.doc) };
  return requested.pdf || requested.docx ? requested : null;
}

function validateSubmittedFormats(fileNames, formats) {
  const requested = requestedDraftFormats(formats);
  if (!requested) return null;
  const names = fileNames.map((name) => String(name || '').toLowerCase());
  const hasPdf = names.filter((name) => /\.pdf$/.test(name)).length;
  const hasDocx = names.filter((name) => /\.docx$/.test(name)).length;
  const expectedCount = Number(requested.pdf) + Number(requested.docx);
  if (names.length !== expectedCount || hasPdf !== Number(requested.pdf) || hasDocx !== Number(requested.docx)) {
    return requested.pdf && requested.docx
      ? 'This request requires exactly one PDF file and one DOCX file.'
      : requested.pdf
        ? 'This request requires exactly one PDF file.'
        : 'This request requires exactly one DOCX file.';
  }
  return null;
}

function validateRequirement(body) {
  const { title, description, requiredBy, formats, fileMetadata } = body;
  const revisionAttempts = Number(body.revisionAttempts);
  if (typeof title !== 'string' || !title.trim()) return 'A request title is required.';
  if (title.trim().length > 255) return 'The request title cannot exceed 255 characters.';
  if (typeof description !== 'string' || !description.trim()) return 'A request description is required.';
  if (description.trim().length < 20) return 'The request description must be at least 20 characters.';
  if (description.trim().length > 6000) return 'The request description cannot exceed 6000 characters.';
  if (typeof requiredBy !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(requiredBy)) return 'A required-by date is required.';
  const requiredDate = new Date(`${requiredBy}T00:00:00Z`);
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (Number.isNaN(requiredDate.getTime()) || requiredDate <= today) return 'Required By must be a future date.';
  if (!formats || (!formats.doc && !formats.pdf)) return 'Select at least one delivery format.';
  if (![1, 2].includes(revisionAttempts)) return 'Revision allowance must be 1 or 2.';
  if (!Array.isArray(fileMetadata)) return 'File metadata is required when documents are uploaded.';

  const seenFiles = new Set();
  let totalBytes = 0;
  for (const file of fileMetadata) {
    if (!file || typeof file.name !== 'string' || !Number.isInteger(file.size) || file.size <= 0) return 'Uploaded documents must be non-empty files.';
    const extension = file.name.split('.').pop().toLowerCase();
    if (!allowedExtensions.has(extension) || (file.type && !allowedTypes.has(file.type))) return 'Only PDF, DOC, or DOCX documents are allowed.';
    const fileKey = `${file.name.trim().toLowerCase()}:${file.size}`;
    if (seenFiles.has(fileKey)) return 'The same document cannot be uploaded more than once.';
    seenFiles.add(fileKey);
    totalBytes += file.size;
  }
  if (fileMetadata.length > 5) return 'You can upload up to 5 documents.';
  if (totalBytes > maxUploadBytes) return 'The total upload size cannot exceed 50 MB.';
  return '';
}

module.exports = { requestedDraftFormats, validateSubmittedFormats, validateRequirement };
