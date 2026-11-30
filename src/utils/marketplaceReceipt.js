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
    paymentStatus: payment.paymentStatus || payment.payment_status || metadata.payment_status || 'paid_held',
    commissionAmount: payment.commissionAmount ?? payment.commission_amount ?? metadata.commission_amount ?? 0,
    advocatePayoutAmount: payment.advocatePayoutAmount ?? payment.advocate_payout_amount ?? metadata.advocate_payout_amount ?? 0,
    paymentMethod: payment.paymentMethod || payment.payment_method || metadata.payment_method || 'Razorpay',
    paidBy: payment.paidBy || payment.paid_by || payment.payer_name || metadata.payer_name || 'Marketplace customer',
    payerEmail: payment.payerEmail || payment.payer_email || metadata.payer_email || '',
    paidTo: payment.paidTo || payment.paid_to || payment.payee_name || metadata.payee_name || 'JuristBot advocate',
    payeeEmail: payment.payeeEmail || payment.payee_email || metadata.payee_email || '',
    paymentId: payment.paymentId || payment.payment_id || payment.razorpay_payment_id || metadata.payment_id || '',
    date: payment.date || payment.paid_at || payment.created_at || new Date().toISOString(),
  };
}

function marketplacePdfText(value) {
  return String(value ?? '—').replace(/[^\x20-\x7E]/g, '').replace(/([\\()])/g, '\\$1');
}

export function downloadMarketplaceReceipt(payment = {}) {
  const receipt = marketplaceReceiptValue(payment);
  const paidAt = new Date(receipt.date);
  const dateLabel = Number.isNaN(paidAt.getTime()) ? receipt.date : paidAt.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeLabel = Number.isNaN(paidAt.getTime()) ? '' : paidAt.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
  const amountLabel = `INR ${Number(receipt.amount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const feeLabel = `INR ${Number(receipt.commissionAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const payoutLabel = `INR ${Number(receipt.advocatePayoutAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2 })}`;
  const statusLabel = String(receipt.paymentStatus || 'paid_held').replaceAll('_', ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  const text = (value, size, x, y, font = 'F1', color = '0.08 0.08 0.08') => `${color} rg BT\n/${font} ${size} Tf 1 0 0 1 ${x} ${y} Tm (${marketplacePdfText(value)}) Tj\nET\n`;
  const line = (x1, y1, x2, y2, color = '0.90 0.67 0.00') => `${color} RG 1 w ${x1} ${y1} m ${x2} ${y2} l S\n`;
  const fill = (x, y, width, height, color) => `${color} rg ${x} ${y} ${width} ${height} re f\n`;
  let content = '';
  content += fill(0, 742, 612, 50, '0.08 0.08 0.08');
  content += text('JURISTBOT AI', 21, 48, 760, 'F2', '1 1 1');
  content += text('PAYMENT RECEIPT', 10, 440, 762, 'F2', '1 1 1');
  content += text('Payment completed successfully', 18, 48, 688, 'F2');
  content += fill(48, 632, 516, 34, '1.00 0.94 0.72');
  content += text('PAID', 11, 68, 645, 'F2');
  content += text(amountLabel, 18, 410, 643, 'F2');
  content += line(48, 606, 564, 606);
  content += text('PAYMENT DETAILS', 10, 48, 580, 'F2');
  content += text('Paid by', 10, 48, 548, 'F2');
  content += text(receipt.paidBy, 11, 180, 548);
  if (receipt.payerEmail) content += text(receipt.payerEmail, 9, 180, 531);
  content += text('Amount paid', 10, 48, 496, 'F2');
  content += text(amountLabel, 11, 180, 496);
  content += text('Payment status', 10, 48, 464, 'F2');
  content += text(statusLabel, 11, 180, 464);
  content += text('Payment method', 10, 48, 432, 'F2');
  content += text(receipt.paymentMethod, 11, 180, 432);
  content += text('Date and time', 10, 48, 400, 'F2');
  content += text(`${dateLabel}${timeLabel ? ` at ${timeLabel}` : ''}`, 11, 180, 400);
  content += text('Paid to', 10, 48, 368, 'F2');
  content += text(receipt.paidTo, 11, 180, 368);
  if (receipt.payeeEmail) content += text(receipt.payeeEmail, 9, 180, 351);
  content += line(48, 320, 564, 320);
  content += text('SETTLEMENT DETAILS', 10, 48, 294, 'F2');
  content += text('JuristBot fee', 10, 48, 262, 'F2');
  content += text(feeLabel, 11, 180, 262);
  content += text('Net paid to advocate', 10, 48, 230, 'F2');
  content += text(payoutLabel, 11, 180, 230);
  content += line(48, 198, 564, 198);
  content += text('REQUEST DETAILS', 10, 48, 172, 'F2');
  content += text('Request', 10, 48, 140, 'F2');
  content += text(receipt.requestTitle, 11, 180, 140);
  content += text('Order ID', 10, 48, 108, 'F2');
  content += text(receipt.orderId, 11, 180, 108);
  if (receipt.paymentId) {
    content += text('Payment ID', 10, 48, 76, 'F2');
    content += text(receipt.paymentId, 11, 180, 76);
  }
  content += line(48, 48, 564, 48, '0.80 0.80 0.80');
  content += text('Thank you for using JuristBot Legal Marketplace', 10, 48, 28);
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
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
