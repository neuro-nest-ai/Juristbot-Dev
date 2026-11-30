const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const PdfPrinter = require('pdfmake');

const receiptPrinter = new PdfPrinter({ Roboto: { normal: path.join(__dirname, '../../invoice/Roboto-Regular.ttf'), bold: path.join(__dirname, '../../invoice/Roboto-Medium.ttf') } });
const execOffice = promisify(execFile);

function marketplaceDataUrlBuffer(value) {
  const match = String(value || '').match(/^data:[^;]+;base64,(.+)$/s);
  return Buffer.from(match ? match[1] : String(value || ''), match ? 'base64' : 'base64');
}

async function marketplaceConvertOfficeToPdf(fileName, fileData) {
  const extension = path.extname(fileName || '').toLowerCase();
  if (!['.doc', '.docx'].includes(extension)) return null;
  const tempDirectory = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'juristbot-marketplace-'));
  const sourcePath = path.join(tempDirectory, path.basename(fileName));
  const outputPath = path.join(tempDirectory, `${path.basename(fileName, extension)}.pdf`);
  const officeCandidates = [process.env.LIBREOFFICE_PATH, process.platform === 'win32' ? 'C:\\Program Files\\LibreOffice\\program\\soffice.exe' : null, process.platform === 'win32' ? 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe' : null, 'soffice'].filter(Boolean);
  try {
    await fs.promises.writeFile(sourcePath, marketplaceDataUrlBuffer(fileData));
    let converted = false;
    let lastError;
    for (const executable of officeCandidates) {
      try { await execOffice(executable, ['--headless', '--convert-to', 'pdf', '--outdir', tempDirectory, sourcePath], { windowsHide: true }); converted = true; break; } catch (error) { lastError = error; }
    }
    if (!converted || !(await fs.promises.stat(outputPath).catch(() => null))) { console.warn(`LibreOffice conversion is unavailable; continuing without a generated PDF.${lastError ? ` ${lastError.message}` : ''}`); return null; }
    const pdfData = await fs.promises.readFile(outputPath);
    return { file_name: `${path.basename(fileName, extension)}.pdf`, file_type: 'application/pdf', file_data: `data:application/pdf;base64,${pdfData.toString('base64')}` };
  } finally { await fs.promises.rm(tempDirectory, { recursive: true, force: true }).catch(() => {}); }
}

function marketplaceCreateReceiptPdf(receipt) {
  return new Promise((resolve, reject) => {
    const document = { content: [{ text: 'JuristBot Marketplace', style: 'header' }, { text: 'Payment Receipt', style: 'title' }, { text: `Transaction ID: ${receipt.transactionId}` }, { text: `Requirement ID: ${receipt.requirementId}` }, { text: `Order ID: ${receipt.orderId}` }, { text: `Payment Amount: ₹${Number(receipt.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` }, { text: `Payment Date: ${receipt.paymentDate}` }, { text: `Payment Status: ${receipt.status}` }, { text: 'Payer Details', style: 'section' }, { text: `${receipt.payer.name}${receipt.payer.email ? `\n${receipt.payer.email}` : ''}` }, { text: 'Recipient Details', style: 'section' }, { text: `${receipt.recipient.name}${receipt.recipient.email ? `\n${receipt.recipient.email}` : ''}` }], styles: { header: { fontSize: 16, bold: true, color: '#6e4e00' }, title: { fontSize: 22, bold: true, margin: [0, 18, 0, 18] }, section: { fontSize: 13, bold: true, margin: [0, 18, 0, 6] } }, defaultStyle: { font: 'Roboto', fontSize: 11, lineHeight: 1.3 } };
    const pdf = receiptPrinter.createPdfKitDocument(document);
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

module.exports = { marketplaceDataUrlBuffer, marketplaceConvertOfficeToPdf, marketplaceCreateReceiptPdf };
