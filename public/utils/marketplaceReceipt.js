function marketplaceReceiptValue(payment = {}) {
  let metadata = payment.metadata;
  if (typeof metadata === 'string') {
    try { metadata = JSON.parse(metadata); } catch (error) { metadata = {}; }
  }
  metadata = metadata && typeof metadata === 'object' ? metadata : {};
  return {
    orderId: payment.orderId || payment.order_id || payment.payment_order_id || metadata.order_id || metadata.razorpay_order_id || 'marketplace',
    requestTitle: payment.requestTitle || payment.request_title || payment.requirement_title || metadata.request_title || metadata.requirement_title || payment.title || 'Legal drafting request',
    amount: payment.amount ?? payment.payment_amount ?? payment.gross_amount ?? metadata.amount ?? metadata.gross_amount ?? 0,
    paymentMethod: payment.paymentMethod || payment.payment_method || metadata.payment_method || 'Razorpay',
    date: payment.date || payment.created_at || new Date().toLocaleString('en-IN'),
  };
}

function marketplacePdfText(value) {
  return String(value ?? '—').replace(/[^\x20-\x7E]/g, '').replace(/([\\()])/g, '\\$1');
}

export function downloadMarketplaceReceipt(payment = {}) {
  const receipt = marketplaceReceiptValue(payment);
  const lines = [
    ['Payment Receipt', 18],
    [`Order ID: ${receipt.orderId}`, 11],
    [`Request: ${receipt.requestTitle}`, 11],
    [`Amount Paid: INR ${Number(receipt.amount || 0).toLocaleString('en-IN')}`, 11],
    [`Payment Method: ${receipt.paymentMethod}`, 11],
    ['Status: Payment Completed', 11],
    [`Date: ${receipt.date}`, 11],
  ];
  let content = 'BT\n';
  lines.forEach(([line, size], index) => {
    content += `/F1 ${size} Tf 1 0 0 1 72 ${index === 0 ? 740 : 700 - ((index - 1) * 32)} Tm (${marketplacePdfText(line)}) Tj\n`;
  });
  content += 'ET';
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets[index + 1] = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.slice(1).forEach((offset) => { pdf += `${String(offset).padStart(10, '0')} 00000 n \n`; });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;
  const objectUrl = URL.createObjectURL(new Blob([pdf], { type: 'application/pdf' }));
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = `payment-receipt-${receipt.orderId}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}
