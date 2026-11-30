/**
 * Turn Indian Kanoon responses into small, safe JSON for React.
 * Judgment HTML is converted to plain text here, so the browser never renders
 * third-party HTML (no XSS risk, no extra sanitiser package needed).
 */

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", ndash: '–', mdash: '—', hellip: '…', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function decodeEntities(s) {
  return String(s).replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (m, e) => {
    const k = e.toLowerCase();
    if (k[0] === '#') {
      const n = k[1] === 'x' ? parseInt(k.slice(2), 16) : parseInt(k.slice(1), 10);
      return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    return Object.prototype.hasOwnProperty.call(ENTITIES, k) ? ENTITIES[k] : m;
  });
}

/** Inline HTML (titles, headlines) → plain text on one line. */
function stripTags(html) {
  if (html == null) return '';
  return decodeEntities(String(html).replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

/** Judgment HTML → plain text with paragraph breaks. */
function htmlToText(html) {
  if (!html) return '';
  let s = String(html);
  s = s.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, '');
  s = s.replace(/<br\s*\/?>/gi, '\n');
  s = s.replace(/<\/(p|div|blockquote|pre|h[1-6]|li|tr|table)>/gi, '\n\n');
  s = s.replace(/<li[^>]*>/gi, '• ');
  s = s.replace(/<[^>]*>/g, '');
  s = decodeEntities(s);
  s = s.replace(/[ \t\f\v\r]+/g, ' ');
  s = s.replace(/ *\n */g, '\n').replace(/\n{3,}/g, '\n\n');
  return s.trim();
}

const toInt = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.trunc(n) : null;
};

const listItem = (x) => {
  if (x == null) return { tid: null, title: '' };
  if (typeof x !== 'object') return { tid: toInt(x), title: '' };
  return {
    tid: toInt(x.tid ?? x.docid ?? x.doc_id ?? x.id),
    title: stripTags(x.title || x.name || x.doctitle || ''),
    court: stripTags(x.docsource || x.court || '') || null,
    date: x.publishdate || null,
  };
};
const asList = (v) => {
  let arr = v;
  if (typeof arr === 'string') { try { arr = JSON.parse(arr); } catch (_) { arr = []; } }
  if (arr && !Array.isArray(arr) && typeof arr === 'object') arr = arr.docs || arr.list || Object.values(arr);
  return Array.isArray(arr) ? arr.map(listItem).filter((x) => x.tid) : [];
};
/** First list found under any of these keys. */
const pickList = (raw, keys) => {
  for (const k of keys) {
    const l = asList(raw && raw[k]);
    if (l.length) return l;
  }
  return [];
};

function normalizeSearch(raw, page) {
  const docs = Array.isArray(raw && raw.docs) ? raw.docs : [];
  return {
    found: stripTags(raw && raw.found) || null,                 // e.g. "1 - 10 of 2345"
    page,
    results: docs.map((d) => ({
      tid: toInt(d.tid),
      title: stripTags(d.title),
      court: stripTags(d.docsource) || null,
      date: d.publishdate || null,
      snippet: stripTags(d.headline).slice(0, 600),
      numCites: toInt(d.numcites),
      numCitedBy: toInt(d.numcitedby),
    })).filter((d) => d.tid),
  };
}

function normalizeDoc(raw, tid) {
  return {
    tid,
    title: stripTags(raw && raw.title),
    court: stripTags(raw && raw.docsource) || null,
    date: (raw && raw.publishdate) || null,
    text: htmlToText(raw && raw.doc),
    cites: pickList(raw, ['citeList', 'citelist', 'cites', 'citeslist']),
    citedBy: pickList(raw, ['citedbyList', 'citedbylist', 'citedby', 'citedByList']),
    numCites: toInt(raw && raw.numcites),
    numCitedBy: toInt(raw && raw.numcitedby),
  };
}

/** Document Fragment → the paragraphs where the search words appear. */
function normalizeFragments(raw, tid) {
  let parts = raw && (raw.headline ?? raw.fragments ?? raw.docs);
  if (!Array.isArray(parts)) parts = parts == null ? [] : [parts];
  const fragments = parts
    .map((p) => (p && typeof p === 'object' ? (p.headline || p.text || p.fragment || '') : p))
    .map((p) => htmlToText(String(p || '')).replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .slice(0, 10)
    .map((t) => t.slice(0, 1200));
  return { tid, title: stripTags(raw && raw.title) || null, fragments };
}

const META_LABELS = {
  docsource: 'Court', publishdate: 'Date', author: 'Author', bench: 'Bench',
  numcites: 'Cites', numcitedby: 'Cited by', citation: 'Citation', citetext: 'Citation',
  doctype: 'Type', category: 'Category', courtcopy: 'Court copy',
};

/** Document Metainfo → small, known fields for the "Quick look" card. */
function normalizeMeta(raw, tid) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const details = [];
  Object.entries(META_LABELS).forEach(([key, label]) => {
    const v = r[key];
    if (v == null || v === '' || typeof v === 'object') return;
    const text = stripTags(String(v)).slice(0, 300);
    if (text && !details.some((d) => d.label === label)) details.push({ label, value: text });
  });
  return {
    tid,
    title: stripTags(r.title) || null,
    court: stripTags(r.docsource) || null,
    date: r.publishdate || null,
    numCites: toInt(r.numcites),
    numCitedBy: toInt(r.numcitedby),
    details,
  };
}

const EXT = { 'application/pdf': 'pdf', 'text/html': 'html', 'text/plain': 'txt', 'application/msword': 'doc', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/tiff': 'tif' };

/** What the bytes really are (the Content-Type Kanoon sends is not always right). */
function sniff(buf) {
  if (!buf || buf.length < 4) return null;
  const head = buf.subarray(0, 1024).toString('latin1');
  if (head.indexOf('%PDF-') !== -1) return 'application/pdf';
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if ((buf[0] === 0x49 && buf[1] === 0x49) || (buf[0] === 0x4d && buf[1] === 0x4d)) return 'image/tiff';
  if (buf[0] === 0xd0 && buf[1] === 0xcf) return 'application/msword';
  if (/^\s*</.test(head) && /<(html|body|div|p|pre|table|!doctype)/i.test(head)) return 'text/html';
  return null;
}

/**
 * Original Document (court copy). Indian Kanoon sends { doc: <base64>, "Content-Type": "application/pdf" }.
 * Returns { contentType, ext, body: Buffer } or null when there is no usable court copy
 * (so a broken file is never saved or charged).
 */
function parseOrigDoc(raw) {
  if (!raw || typeof raw !== 'object' || !raw.doc) return null;
  const claimed = String(raw['Content-Type'] || raw.contentType || raw.content_type || '').split(';')[0].trim().toLowerCase();
  const text = String(raw.doc);

  const candidates = [];
  const b64 = text.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (/^[A-Za-z0-9+/_-]+={0,2}$/.test(b64)) candidates.push(Buffer.from(b64, /[-_]/.test(b64) ? 'base64url' : 'base64'));
  candidates.push(Buffer.from(text, 'latin1'));   // some copies come as plain text / HTML, not base64

  for (const body of candidates) {
    const real = sniff(body);
    if (real) return { contentType: real, ext: EXT[real], body };
  }
  // Plain text court copy (no markup) — only when Kanoon says it is text.
  if (claimed === 'text/plain' && text.trim()) {
    const body = Buffer.from(text, 'utf8');
    return { contentType: 'text/plain', ext: 'txt', body };
  }
  return null;
}

/**
 * Text of a court copy that came as old court-website HTML (judgment inside a <textarea>, form junk around it)
 * or as plain text. The controller turns this text into a PDF.
 */
function courtCopyText(buf, contentType) {
  const raw = buf.toString('utf8');
  let text;
  if (contentType === 'text/html') {
    const area = /<textarea[^>]*>([\s\S]*?)<\/textarea>/i.exec(raw);
    text = area
      ? decodeEntities(area[1].replace(/<[^>]*>/g, ''))
      : htmlToText((/<body[^>]*>([\s\S]*?)<\/body>/i.exec(raw) || [null, raw])[1]);
  } else {
    text = raw;
  }
  return text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim();
}

module.exports = {
  stripTags, htmlToText, normalizeSearch, normalizeDoc, normalizeFragments, normalizeMeta, parseOrigDoc, sniff, courtCopyText,
};