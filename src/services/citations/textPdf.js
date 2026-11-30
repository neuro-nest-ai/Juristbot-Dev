/**
 * Tiny text → PDF writer (no npm package needed).
 * Used for court copies that Indian Kanoon sends as old court-website HTML / plain text,
 * so the user always downloads a PDF. A4, Courier 10pt (typed-copy look), page numbers.
 */

const PAGE_W = 595;
const PAGE_H = 842;
const MARGIN_X = 50;
const TOP = 790;
const BOTTOM = 60;
const SIZE = 10;
const LEADING = 13.5;
const CHAR_W = SIZE * 0.6;                       // Courier: every character is 600/1000 em
const COLS = Math.floor((PAGE_W - 2 * MARGIN_X) / CHAR_W);

/** Keep only characters the built-in PDF fonts can show (WinAnsi ≈ Latin-1). */
function toWinAnsi(s) {
  return String(s)
    .replace(/[‘’‚′]/g, "'")
    .replace(/[“”„″]/g, '"')
    .replace(/[–—―−]/g, '-')
    .replace(/…/g, '...')
    .replace(/•/g, '*')
    .replace(/₹/g, 'Rs.')
    .replace(/[  -​]/g, ' ')
    .replace(/\t/g, '    ')
    .replace(/[^\n\x20-\x7E\xA1-\xFF]/g, '');
}

const esc = (s) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

/** Word-wrap one paragraph line to COLS characters. */
function wrap(line, cols) {
  if (line.length <= cols) return [line];
  const out = [];
  let rest = line;
  while (rest.length > cols) {
    let cut = rest.lastIndexOf(' ', cols);
    if (cut < cols * 0.5) cut = cols;            // very long word: hard break
    out.push(rest.slice(0, cut).replace(/\s+$/, ''));
    rest = rest.slice(cut).replace(/^\s+/, '');
  }
  if (rest.length) out.push(rest);
  return out;
}

/**
 * @param {string} title  shown in bold at the top of page 1
 * @param {string} text   the court copy text
 * @param {string} note   small line under the title (source)
 * @returns {Buffer} PDF file
 */
function textToPdf(title, text, note) {
  const titleLines = wrap(toWinAnsi(title || 'Court copy').replace(/\n/g, ' '), Math.floor((PAGE_W - 2 * MARGIN_X) / (12 * 0.6)));
  const body = [];
  toWinAnsi(text).replace(/\r\n?/g, '\n').split('\n').forEach((l) => body.push(...wrap(l.replace(/\s+$/, ''), COLS)));

  // Lay out pages: each page is a list of drawing commands.
  const pages = [];
  let ops = [];
  let y = TOP;
  const newPage = () => { pages.push(ops); ops = []; y = TOP; };

  titleLines.forEach((l) => { ops.push(`BT /F2 12 Tf ${MARGIN_X} ${y.toFixed(1)} Td (${esc(l)}) Tj ET`); y -= 16; });
  if (note) { ops.push(`BT /F1 8 Tf ${MARGIN_X} ${(y - 2).toFixed(1)} Td (${esc(toWinAnsi(note))}) Tj ET`); y -= 14; }
  ops.push(`0.6 G 0.5 w ${MARGIN_X} ${y.toFixed(1)} m ${PAGE_W - MARGIN_X} ${y.toFixed(1)} l S 0 G`);
  y -= 20;

  body.forEach((l) => {
    if (y < BOTTOM) newPage();
    if (l) ops.push(`BT /F1 ${SIZE} Tf ${MARGIN_X} ${y.toFixed(1)} Td (${esc(l)}) Tj ET`);
    y -= LEADING;
  });
  pages.push(ops);

  // Objects: 1 catalog, 2 pages, 3 Courier, 4 Courier-Bold, then (page, content) pairs.
  const objs = [];
  const total = pages.length;
  const kids = pages.map((_, i) => `${5 + i * 2} 0 R`).join(' ');
  objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objs[2] = `<< /Type /Pages /Kids [${kids}] /Count ${total} >>`;
  objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>';
  objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>';
  pages.forEach((pOps, i) => {
    const footer = `BT /F1 8 Tf ${PAGE_W / 2 - 20} 30 Td (Page ${i + 1} of ${total}) Tj ET`;
    const stream = [...pOps, footer].join('\n');
    const pageNo = 5 + i * 2;
    objs[pageNo] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] `
      + `/Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pageNo + 1} 0 R >>`;
    objs[pageNo + 1] = `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`;
  });

  let out = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  for (let n = 1; n < objs.length; n++) {
    offsets[n] = Buffer.byteLength(out, 'latin1');
    out += `${n} 0 obj\n${objs[n]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out, 'latin1');
  out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
  for (let n = 1; n < objs.length; n++) out += `${String(offsets[n]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

module.exports = { textToPdf };