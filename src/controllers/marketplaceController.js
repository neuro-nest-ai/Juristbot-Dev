const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const nodemailer = require('nodemailer');
const PdfPrinter = require('pdfmake');
const { getPool } = require('../database/db');
const { getRazorpay, getRazorpaySecretKey } = require('../utils/razorpayvalut');

const marketplaceMemory = { nextRequirementId: 1, nextBidId: 1, nextPaymentId: 1, nextMessageId: 1, nextRefundId: 1, nextDraftId: 1, nextRevisionRequestId: 1, nextAdminActionId: 1, nextWithdrawalId: 1, requirements: [], notifications: [], bids: [], payments: [], messages: [], refunds: [], drafts: [], revisionRequests: [], adminActions: [], withdrawals: [], lawyerReviews: [] };
const marketplaceUsesMemory = () => process.env.NODE_ENV === 'Dev' && process.env.MARKETPLACE_MEMORY_MODE === 'true';
const marketplaceUsesTestPayment = () => (process.env.NODE_ENV === 'Dev' || process.env.MARKETPLACE_DB_ONLY === 'true') && process.env.RAZORPAY_LOCAL_TEST_BYPASS === 'true';
if (process.env.NODE_ENV === 'Dev' && process.env.MARKETPLACE_MEMORY_MODE === 'true') {
  marketplaceMemory.requirements.push({ id: 1, user_id: 0, title: 'Commercial Lease Agreement', description: 'Prepare a comprehensive commercial lease agreement for review.', required_by: '2026-12-24', revision_attempts: 2, status: 'published', payment_completed: false, work_started: false, files: [], created_at: new Date().toISOString() });
  marketplaceMemory.nextRequirementId = 2;
  marketplaceMemory.bids.push({ id: 1, requirement_id: 1, advocate_user_id: -1, advocate_name: 'Demo Advocate', amount: 5000, created_at: new Date().toISOString() });
  marketplaceMemory.nextBidId = 2;
}

const marketplaceAllowedExtensions = new Set(['pdf', 'doc', 'docx']);
const marketplaceAllowedTypes = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
const marketplaceMaxUploadBytes = 50 * 1024 * 1024;
const marketplaceAdminNotificationUserId = 0;
const marketplaceReceiptPrinter = new PdfPrinter({
  Roboto: {
    normal: path.join(__dirname, '../invoice/Roboto-Regular.ttf'),
    bold: path.join(__dirname, '../invoice/Roboto-Medium.ttf'),
  },
});
const marketplaceExecFile = promisify(execFile);

function marketplaceRequestedDraftFormats(value) {
  if (!value) return null;
  let formats = value;
  if (typeof formats === 'string') {
    try { formats = JSON.parse(formats); } catch (error) { return null; }
  }
  if (!formats || typeof formats !== 'object') return null;
  const requested = { pdf: Boolean(formats.pdf), docx: Boolean(formats.docx || formats.doc) };
  return requested.pdf || requested.docx ? requested : null;
}

function marketplaceValidateSubmittedFormats(fileNames, formats) {
  const requested = marketplaceRequestedDraftFormats(formats);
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
  const officeCandidates = [
    process.env.LIBREOFFICE_PATH,
    process.platform === 'win32' ? 'C:\\Program Files\\LibreOffice\\program\\soffice.exe' : null,
    process.platform === 'win32' ? 'C:\\Program Files (x86)\\LibreOffice\\program\\soffice.exe' : null,
    'soffice',
  ].filter(Boolean);
  try {
    await fs.promises.writeFile(sourcePath, marketplaceDataUrlBuffer(fileData));
    let converted = false;
    let lastError;
    for (const executable of officeCandidates) {
      try {
        await marketplaceExecFile(executable, ['--headless', '--convert-to', 'pdf', '--outdir', tempDirectory, sourcePath], { windowsHide: true });
        converted = true;
        break;
      } catch (error) {
        lastError = error;
      }
    }
    if (!converted || !(await fs.promises.stat(outputPath).catch(() => null))) {
      console.warn(`LibreOffice conversion is unavailable; continuing without a generated PDF.${lastError ? ` ${lastError.message}` : ''}`);
      return null;
    }
    const pdfData = await fs.promises.readFile(outputPath);
    return {
      file_name: `${path.basename(fileName, extension)}.pdf`,
      file_type: 'application/pdf',
      file_data: `data:application/pdf;base64,${pdfData.toString('base64')}`,
    };
  } finally {
    await fs.promises.rm(tempDirectory, { recursive: true, force: true }).catch(() => {});
  }
}

function marketplaceCreateReceiptPdf(receipt) {
  return new Promise((resolve, reject) => {
    const document = {
      content: [
        { text: 'JuristBot Marketplace', style: 'header' },
        { text: 'Payment Receipt', style: 'title' },
        { text: `Transaction ID: ${receipt.transactionId}` },
        { text: `Requirement ID: ${receipt.requirementId}` },
        { text: `Order ID: ${receipt.orderId}` },
        { text: `Payment Amount: ₹${Number(receipt.amount).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` },
        { text: `Payment Date: ${receipt.paymentDate}` },
        { text: `Payment Status: ${receipt.status}` },
        { text: 'Payer Details', style: 'section' },
        { text: `${receipt.payer.name}${receipt.payer.email ? `\n${receipt.payer.email}` : ''}` },
        { text: 'Recipient Details', style: 'section' },
        { text: `${receipt.recipient.name}${receipt.recipient.email ? `\n${receipt.recipient.email}` : ''}` },
      ],
      styles: {
        header: { fontSize: 16, bold: true, color: '#6e4e00' },
        title: { fontSize: 22, bold: true, margin: [0, 18, 0, 18] },
        section: { fontSize: 13, bold: true, margin: [0, 18, 0, 6] },
      },
      defaultStyle: { font: 'Roboto', fontSize: 11, lineHeight: 1.3 },
    };
    const pdf = marketplaceReceiptPrinter.createPdfKitDocument(document);
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

async function sendMarketplaceCancellationEmail(to, subject, text) {
  if (!to || !process.env.EMAIL_HOST || !process.env.EMAIL_USERNAME) return;
  try {
    const transporter = nodemailer.createTransport({ host: process.env.EMAIL_HOST, port: 587, secure: false, auth: { user: process.env.EMAIL_USERNAME, pass: process.env.EMAIL_USERPASSWORD } });
    await transporter.sendMail({ from: process.env.FROM_EMAIL || process.env.EMAIL_USERNAME, to, subject, text });
  } catch (error) {
    console.error('Marketplace cancellation email error:', error.message);
  }
}

function validateMarketplaceRequirement(body) {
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
    if (!marketplaceAllowedExtensions.has(extension) || (file.type && !marketplaceAllowedTypes.has(file.type))) return 'Only PDF, DOC, or DOCX documents are allowed.';
    const fileKey = `${file.name.trim().toLowerCase()}:${file.size}`;
    if (seenFiles.has(fileKey)) return 'The same document cannot be uploaded more than once.';
    seenFiles.add(fileKey);
    totalBytes += file.size;
  }
  if (fileMetadata.length > 5) return 'You can upload up to 5 documents.';
  if (totalBytes > marketplaceMaxUploadBytes) return 'The total upload size cannot exceed 50 MB.';
  return '';
}

async function ensureMarketplaceTables(db) {
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS wallet (
      user_id INT PRIMARY KEY,
      wallet_amount DECIMAL(12,2) NOT NULL DEFAULT 0
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_withdrawals (
      id INT AUTO_INCREMENT PRIMARY KEY,
      advocate_user_id INT NOT NULL,
      amount DECIMAL(12,2) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'Pending',
      transfer_reference VARCHAR(100) NULL,
      failure_reason VARCHAR(500) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      processed_at TIMESTAMP NULL,
      INDEX idx_marketplace_withdrawals_advocate (advocate_user_id),
      INDEX idx_marketplace_withdrawals_status (status)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_requirements (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      required_by DATE,
      delivery_time VARCHAR(20),
       revision_attempts TINYINT UNSIGNED NOT NULL DEFAULT 2,
       notes TEXT,
       formats JSON,
       files JSON,
       status VARCHAR(30) NOT NULL DEFAULT 'published',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_requirements_user (user_id)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_notifications (
      id INT AUTO_INCREMENT PRIMARY KEY,
      recipient_user_id INT NOT NULL,
      requirement_id INT NOT NULL,
      type VARCHAR(50) NOT NULL DEFAULT 'draft_requirement_posted',
      title VARCHAR(255) NOT NULL,
       message TEXT NOT NULL,
       metadata JSON NULL,
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_notifications_recipient (recipient_user_id),
      INDEX idx_marketplace_notifications_created (created_at)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_revision_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      payment_id INT NOT NULL,
      client_user_id INT NOT NULL,
      advocate_user_id INT NOT NULL,
      revision_number TINYINT UNSIGNED NOT NULL,
      reason VARCHAR(1000) NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending',
      requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      deadline_at TIMESTAMP NOT NULL,
      decided_at TIMESTAMP NULL,
      decision_reason VARCHAR(1000) NULL,
      refund_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      marketplace_fee DECIMAL(12,2) NOT NULL DEFAULT 0,
      refund_status VARCHAR(30) NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      INDEX idx_marketplace_revision_requirement (requirement_id),
      INDEX idx_marketplace_revision_status (status)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_draft_submissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      advocate_user_id INT NOT NULL,
       file_name VARCHAR(255) NOT NULL,
       file_type VARCHAR(120) NULL,
       file_data LONGTEXT NULL,
       pdf_file_name VARCHAR(255) NULL,
       pdf_file_type VARCHAR(120) NULL,
       pdf_file_data LONGTEXT NULL,
       additional_files JSON NULL,
       revision_number TINYINT UNSIGNED NOT NULL DEFAULT 1,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_submissions_requirement (requirement_id)
    )
    `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_bids (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
       advocate_user_id INT NOT NULL,
       amount DECIMAL(12,2) NOT NULL,
       status VARCHAR(20) NOT NULL DEFAULT 'pending',
       created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE KEY uniq_marketplace_bid (requirement_id, advocate_user_id)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_payments (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      bid_id INT NOT NULL,
      client_user_id INT NOT NULL,
      advocate_user_id INT NOT NULL,
      gross_amount DECIMAL(12,2) NOT NULL,
      commission_amount DECIMAL(12,2) NOT NULL,
      advocate_payout_amount DECIMAL(12,2) NOT NULL,
      refund_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      razorpay_order_id VARCHAR(80) NOT NULL UNIQUE,
      razorpay_payment_id VARCHAR(80),
      payment_status VARCHAR(30) NOT NULL DEFAULT 'pending_payment',
       transfer_status VARCHAR(30) NOT NULL DEFAULT 'not_ready',
       razorpay_refund_id VARCHAR(80),
       razorpay_transfer_id VARCHAR(80),
      revision_count TINYINT UNSIGNED NOT NULL DEFAULT 0,
      revision_requested_at TIMESTAMP NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      paid_at TIMESTAMP NULL,
      released_at TIMESTAMP NULL,
      INDEX idx_marketplace_payments_requirement (requirement_id),
      INDEX idx_marketplace_payments_client (client_user_id)
    )
    `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_messages (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      sender_user_id INT NOT NULL,
      message TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'waiting',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_messages_requirement (requirement_id)
    )
    `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_refund_requests (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      requester_user_id INT NOT NULL,
      advocate_user_id INT NULL,
      reason VARCHAR(120) NOT NULL,
      comments TEXT,
      status VARCHAR(30) NOT NULL DEFAULT 'requested',
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_refunds_requirement (requirement_id)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_admin_actions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      payment_id INT NULL,
      admin_user_id INT NOT NULL,
      action VARCHAR(40) NOT NULL,
      amount DECIMAL(12,2) NOT NULL DEFAULT 0,
      provider_reference VARCHAR(120) NULL,
      details JSON NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_admin_actions_requirement (requirement_id)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS lawyer_reviews (
      id INT AUTO_INCREMENT PRIMARY KEY,
      lawyer_id INT NOT NULL,
      requirement_id INT NULL,
      reviewer_name VARCHAR(255) NOT NULL,
      review_text TEXT NOT NULL,
      rating TINYINT UNSIGNED NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_lawyer_reviews_lawyer (lawyer_id),
      INDEX idx_lawyer_reviews_requirement (requirement_id)
    )
  `);
  const [columns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_requirements'
         AND COLUMN_NAME IN ('payment_completed', 'work_started', 'revision_attempts', 'files')`
  );
  const existingColumns = new Set(columns.map((column) => column.COLUMN_NAME));
  if (!existingColumns.has('payment_completed')) {
    await db.promise().query('ALTER TABLE marketplace_requirements ADD COLUMN payment_completed TINYINT(1) NOT NULL DEFAULT 0');
  }
  if (!existingColumns.has('work_started')) {
    await db.promise().query('ALTER TABLE marketplace_requirements ADD COLUMN work_started TINYINT(1) NOT NULL DEFAULT 0');
  }
  if (!existingColumns.has('revision_attempts')) {
    await db.promise().query('ALTER TABLE marketplace_requirements ADD COLUMN revision_attempts TINYINT UNSIGNED NOT NULL DEFAULT 2');
  }
  if (!existingColumns.has('files')) {
    await db.promise().query('ALTER TABLE marketplace_requirements ADD COLUMN files JSON NULL');
  }
  const [reviewColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'lawyer_reviews'
       AND COLUMN_NAME = 'requirement_id'`
  );
  if (!reviewColumns.length) {
    await db.promise().query('ALTER TABLE lawyer_reviews ADD COLUMN requirement_id INT NULL AFTER lawyer_id');
    await db.promise().query('ALTER TABLE lawyer_reviews ADD INDEX idx_lawyer_reviews_requirement (requirement_id)');
  }
  await db.promise().query('UPDATE marketplace_requirements SET revision_attempts = 2 WHERE revision_attempts IS NULL');
  const [bidColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_bids' AND COLUMN_NAME = 'status'`
  );
  if (!bidColumns.length) await db.promise().query("ALTER TABLE marketplace_bids ADD COLUMN status VARCHAR(20) NOT NULL DEFAULT 'pending' AFTER amount");
  await db.promise().query("UPDATE marketplace_bids SET status = 'pending' WHERE status IS NULL OR status = ''");
  const [draftColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_draft_submissions'
         AND COLUMN_NAME IN ('revision_number', 'file_type', 'file_data', 'pdf_file_name', 'pdf_file_type', 'pdf_file_data', 'additional_files')`
  );
  const existingDraftColumns = new Set(draftColumns.map((column) => column.COLUMN_NAME));
  if (!existingDraftColumns.has('revision_number')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN revision_number TINYINT UNSIGNED NOT NULL DEFAULT 1');
  }
  if (!existingDraftColumns.has('file_type')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN file_type VARCHAR(120) NULL');
  }
  if (!existingDraftColumns.has('file_data')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN file_data LONGTEXT NULL');
  }
  if (!existingDraftColumns.has('pdf_file_name')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN pdf_file_name VARCHAR(255) NULL');
  }
  if (!existingDraftColumns.has('pdf_file_type')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN pdf_file_type VARCHAR(120) NULL');
  }
  if (!existingDraftColumns.has('pdf_file_data')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN pdf_file_data LONGTEXT NULL');
  }
  if (!existingDraftColumns.has('additional_files')) {
    await db.promise().query('ALTER TABLE marketplace_draft_submissions ADD COLUMN additional_files JSON NULL');
  }
  const [paymentColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_payments'
        AND COLUMN_NAME IN ('razorpay_refund_id', 'razorpay_transfer_id', 'revision_requested_at')`
  );
  const existingPaymentColumns = new Set(paymentColumns.map((column) => column.COLUMN_NAME));
  if (!existingPaymentColumns.has('razorpay_refund_id')) {
    await db.promise().query('ALTER TABLE marketplace_payments ADD COLUMN razorpay_refund_id VARCHAR(80) NULL');
  }
  if (!existingPaymentColumns.has('razorpay_transfer_id')) {
    await db.promise().query('ALTER TABLE marketplace_payments ADD COLUMN razorpay_transfer_id VARCHAR(80) NULL');
  }
  if (!existingPaymentColumns.has('revision_requested_at')) {
    await db.promise().query('ALTER TABLE marketplace_payments ADD COLUMN revision_requested_at TIMESTAMP NULL');
  }
  const [notificationColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_notifications' AND COLUMN_NAME = 'metadata'`
  );
  if (!notificationColumns.length) await db.promise().query('ALTER TABLE marketplace_notifications ADD COLUMN metadata JSON NULL AFTER message');
  const [refundColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_refund_requests' AND COLUMN_NAME IN ('refund_amount', 'marketplace_fee', 'payment_id', 'refund_status')`
  );
  const existingRefundColumns = new Set(refundColumns.map((column) => column.COLUMN_NAME));
  if (!existingRefundColumns.has('payment_id')) await db.promise().query('ALTER TABLE marketplace_refund_requests ADD COLUMN payment_id INT NULL AFTER requirement_id');
  if (!existingRefundColumns.has('refund_amount')) await db.promise().query('ALTER TABLE marketplace_refund_requests ADD COLUMN refund_amount DECIMAL(12,2) NOT NULL DEFAULT 0');
  if (!existingRefundColumns.has('marketplace_fee')) await db.promise().query('ALTER TABLE marketplace_refund_requests ADD COLUMN marketplace_fee DECIMAL(12,2) NOT NULL DEFAULT 0');
  if (!existingRefundColumns.has('refund_status')) await db.promise().query('ALTER TABLE marketplace_refund_requests ADD COLUMN refund_status VARCHAR(30) NULL');
}

async function createMarketplaceNotifications(db, recipients, requirementId, type, title, message, metadata = null) {
  const uniqueRecipients = [...new Set(recipients.map(Number).filter(Number.isInteger))];
  if (!uniqueRecipients.length) return;
  await db.promise().query(
     `INSERT INTO marketplace_notifications
      (recipient_user_id, requirement_id, type, title, message, metadata)
      VALUES ?`,
    [uniqueRecipients.map((recipientId) => [recipientId, requirementId, type, title, message, metadata ? JSON.stringify(metadata) : null])]
  );
}

function marketplaceRevisionMetadata(request) {
  return { revision_request_id: request.id, reason: request.reason, deadline_at: request.deadline_at, status: request.status };
}

async function expireMarketplaceRevisionRequests(db) {
  const now = new Date();
  if (marketplaceUsesMemory()) {
    marketplaceMemory.revisionRequests.filter((request) => request.status === 'pending' && new Date(request.deadline_at) <= now).forEach((request) => {
      request.status = 'expired';
      request.updated_at = now.toISOString();
      const metadata = marketplaceRevisionMetadata(request);
      const message = `Revision ${request.revision_number} for Order #${request.requirement_id} expired without a decision.`;
      [request.client_user_id, request.advocate_user_id].forEach((recipientId, index) => marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: request.requirement_id, recipient_user_id: recipientId, type: 'revision_expired', title: 'Revision request expired', message, metadata, is_read: 0, created_at: now.toISOString() }));
    });
    return;
  }
  const [expired] = await db.promise().query('SELECT * FROM marketplace_revision_requests WHERE status = \'pending\' AND deadline_at <= NOW()');
  for (const request of expired) {
    const [result] = await db.promise().query("UPDATE marketplace_revision_requests SET status = 'expired', updated_at = NOW() WHERE id = ? AND status = 'pending'", [request.id]);
    if (!result.affectedRows) continue;
    const metadata = marketplaceRevisionMetadata({ ...request, status: 'expired' });
    const message = `Revision ${request.revision_number} for Order #${request.requirement_id} expired without a decision.`;
    await createMarketplaceNotifications(db, [request.client_user_id, request.advocate_user_id], request.requirement_id, 'revision_expired', 'Revision request expired', message, metadata);
  }
}

exports.publishRequirement = async (req, res) => {
  const { title, description, requiredBy, deliveryTime, notes, formats, files } = req.body;
  const userId = Number(req.userId);

  if (!Number.isInteger(userId)) return res.status(400).json({ message: 'An authenticated user is required.' });
  const validationError = validateMarketplaceRequirement(req.body);
  if (validationError) return res.status(400).json({ message: validationError });

  if (marketplaceUsesMemory()) {
    const requirement = { id: marketplaceMemory.nextRequirementId++, user_id: userId, owner_name: req.username || req.email || (userId === -1 ? 'Demo Advocate' : 'Demo User'), title: title.trim(), description: description.trim(), required_by: requiredBy, delivery_time: deliveryTime, revision_attempts: Number(req.body.revisionAttempts), notes, formats, files, status: 'published', payment_completed: false, work_started: false, created_at: new Date().toISOString() };
    marketplaceMemory.requirements.push(requirement);
    marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirement.id, recipient_user_id: userId, type: 'requirement_posted', title: 'Draft Requirement Posted', message: `Your draft requirement, ${requirement.title}, has been posted.`, is_read: 0, created_at: requirement.created_at });
    return res.status(201).json({ id: requirement.id, message: 'Requirement published successfully.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [result] = await db.promise().query(
       `INSERT INTO marketplace_requirements
         (user_id, title, description, required_by, delivery_time, revision_attempts, notes, formats, files)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
         [userId, title.trim(), description || null, requiredBy || null, deliveryTime || null, Number(req.body.revisionAttempts), notes || null, JSON.stringify(formats || {}), JSON.stringify(files || [])]
    );

    await createMarketplaceNotifications(
      db,
      [userId],
      result.insertId,
      'requirement_posted',
      'Draft Requirement Posted',
      `Your draft requirement, ${title.trim()}, has been posted.`
    );

    return res.status(201).json({ id: result.insertId, message: 'Requirement published successfully.' });
  } catch (error) {
    console.error('Marketplace publish error:', error);
    return res.status(500).json({ message: process.env.NODE_ENV === 'Dev' ? error.message : 'Unable to publish the requirement.' });
  }
};

exports.getNotifications = async (req, res) => {
  if (marketplaceUsesMemory()) {
    await expireMarketplaceRevisionRequests(null);
    const userId = Number(req.userId);
    return res.json(marketplaceMemory.notifications
      .filter((notification) => notification.recipient_user_id === userId)
      .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
       .map((notification) => {
         const revisionRequest = notification.type === 'revision_requested'
           ? marketplaceMemory.revisionRequests.filter((request) => request.requirement_id === notification.requirement_id).sort((a, b) => b.id - a.id)[0]
           : null;
          return ({
          ...notification,
           payment_order_id: marketplaceMemory.payments.find((payment) => payment.requirement_id === notification.requirement_id)?.razorpay_order_id,
           payment_amount: marketplaceMemory.payments.find((payment) => payment.requirement_id === notification.requirement_id)?.gross_amount,
           payment_status: marketplaceMemory.payments.find((payment) => payment.requirement_id === notification.requirement_id)?.payment_status,
           commission_amount: marketplaceMemory.payments.find((payment) => payment.requirement_id === notification.requirement_id)?.commission_amount,
           advocate_payout_amount: marketplaceMemory.payments.find((payment) => payment.requirement_id === notification.requirement_id)?.advocate_payout_amount,
           paid_at: marketplaceMemory.payments.find((payment) => payment.requirement_id === notification.requirement_id)?.paid_at,
           payment_method: 'Razorpay',
          requirement_title: marketplaceMemory.requirements.find((requirement) => requirement.id === notification.requirement_id)?.title,
          metadata: notification.metadata || (revisionRequest ? marketplaceRevisionMetadata(revisionRequest) : notification.metadata),
         can_download_receipt: ['payment_completed', 'payment_released'].includes(notification.type)
           && marketplaceMemory.payments.some((payment) => payment.requirement_id === notification.requirement_id && payment.client_user_id === userId),
         });
       }));
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    await expireMarketplaceRevisionRequests(db);
    const [notifications] = await db.promise().query(
       `SELECT id, requirement_id, type, title, message,
               (SELECT razorpay_order_id FROM marketplace_payments p WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payment_order_id,
                (SELECT gross_amount FROM marketplace_payments p WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payment_amount,
                (SELECT payment_status FROM marketplace_payments p WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payment_status,
                (SELECT commission_amount FROM marketplace_payments p WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS commission_amount,
                (SELECT advocate_payout_amount FROM marketplace_payments p WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS advocate_payout_amount,
                (SELECT paid_at FROM marketplace_payments p WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS paid_at,
                (SELECT u.username FROM chatsignup u INNER JOIN marketplace_payments p ON p.client_user_id = u.id WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payer_name,
                (SELECT u.email FROM chatsignup u INNER JOIN marketplace_payments p ON p.client_user_id = u.id WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payer_email,
                (SELECT u.username FROM chatsignup u INNER JOIN marketplace_payments p ON p.advocate_user_id = u.id WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payee_name,
                (SELECT u.email FROM chatsignup u INNER JOIN marketplace_payments p ON p.advocate_user_id = u.id WHERE p.requirement_id = marketplace_notifications.requirement_id AND p.client_user_id = marketplace_notifications.recipient_user_id ORDER BY p.id DESC LIMIT 1) AS payee_email,
                'Razorpay' AS payment_method,
               (SELECT title FROM marketplace_requirements r WHERE r.id = marketplace_notifications.requirement_id) AS requirement_title,
                CASE WHEN type = 'revision_requested' AND metadata IS NULL THEN JSON_OBJECT(
                 'revision_request_id', (SELECT rr.id FROM marketplace_revision_requests rr WHERE rr.requirement_id = marketplace_notifications.requirement_id ORDER BY rr.id DESC LIMIT 1),
                 'reason', (SELECT rr.reason FROM marketplace_revision_requests rr WHERE rr.requirement_id = marketplace_notifications.requirement_id ORDER BY rr.id DESC LIMIT 1),
                 'deadline_at', (SELECT rr.deadline_at FROM marketplace_revision_requests rr WHERE rr.requirement_id = marketplace_notifications.requirement_id ORDER BY rr.id DESC LIMIT 1)
               ) ELSE metadata END AS metadata, is_read, created_at,
              CASE WHEN type IN ('payment_completed', 'payment_released') AND EXISTS (
                SELECT 1 FROM marketplace_payments p
                 WHERE p.requirement_id = marketplace_notifications.requirement_id
                   AND p.client_user_id = marketplace_notifications.recipient_user_id
                   AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded')
              ) THEN 1 ELSE 0 END AS can_download_receipt
       FROM marketplace_notifications
       WHERE recipient_user_id = ?
       ORDER BY created_at DESC`,
      [Number(req.userId)]
    );
    return res.json(notifications);
  } catch (error) {
    console.error('Marketplace notifications error:', error);
    return res.status(500).json({ message: 'Unable to load notifications.' });
  }
};

exports.markNotificationRead = async (req, res) => {
  const notificationId = String(req.params.id);
  const userId = Number(req.userId);
  if (!notificationId || !Number.isInteger(userId)) return res.status(400).json({ message: 'A valid notification is required.' });
  if (marketplaceUsesMemory()) {
    const notification = marketplaceMemory.notifications.find((item) => String(item.id) === notificationId && item.recipient_user_id === userId);
    if (!notification) return res.status(404).json({ message: 'Notification not found.' });
    notification.is_read = 1;
    return res.json({ message: 'Notification marked as read.' });
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [result] = await db.promise().query('UPDATE marketplace_notifications SET is_read = 1 WHERE id = ? AND recipient_user_id = ?', [notificationId, userId]);
    if (!result.affectedRows) return res.status(404).json({ message: 'Notification not found.' });
    return res.json({ message: 'Notification marked as read.' });
  } catch (error) {
    console.error('Marketplace notification read error:', error);
    return res.status(500).json({ message: 'Unable to mark notification as read.' });
  }
};

exports.downloadMarketplaceReceipt = async (req, res) => {
  const notificationId = String(req.params.id || '');
  const userId = Number(req.userId);
  const successfulTypes = new Set(['payment_completed', 'payment_released']);
  if (!notificationId || !Number.isInteger(userId)) return res.status(400).json({ message: 'A valid payment notification is required.' });

  try {
    let receipt;
    if (marketplaceUsesMemory()) {
      const notification = marketplaceMemory.notifications.find((item) => String(item.id) === notificationId && item.recipient_user_id === userId && successfulTypes.has(item.type));
      const payment = notification && marketplaceMemory.payments.slice().reverse().find((item) => item.requirement_id === notification.requirement_id && [item.client_user_id, item.advocate_user_id].includes(userId) && ['paid_held', 'completed', 'partially_refunded'].includes(item.payment_status));
      const requirement = payment && marketplaceMemory.requirements.find((item) => item.id === payment.requirement_id);
      const bid = payment && marketplaceMemory.bids.find((item) => item.id === payment.bid_id);
      if (!notification || !payment || !requirement) return res.status(404).json({ message: 'Receipt not found.' });
      const isPayer = userId === payment.client_user_id;
      receipt = {
        transactionId: payment.razorpay_payment_id || payment.razorpay_order_id,
        requirementId: payment.requirement_id,
        orderId: payment.razorpay_order_id,
        amount: payment.gross_amount,
        paymentDate: payment.paid_at || payment.created_at,
        status: payment.payment_status,
        payer: { name: requirement.owner_name || 'Marketplace requester', email: isPayer ? req.email : null },
        recipient: { name: bid?.advocate_name || 'Marketplace advocate', email: !isPayer ? req.email : null },
      };
    } else {
      const db = getPool();
      await ensureMarketplaceTables(db);
      const [rows] = await db.promise().query(
        `SELECT n.requirement_id, p.razorpay_payment_id, p.razorpay_order_id, p.gross_amount,
                p.payment_status, p.paid_at, p.created_at AS payment_created_at,
                r.user_id AS client_user_id, requester.username AS payer_name, requester.email AS payer_email,
                p.advocate_user_id, advocate.username AS recipient_name, advocate.email AS recipient_email
           FROM marketplace_notifications n
           INNER JOIN marketplace_payments p ON p.requirement_id = n.requirement_id
           INNER JOIN marketplace_requirements r ON r.id = n.requirement_id
           LEFT JOIN chatsignup requester ON requester.id = r.user_id
           LEFT JOIN chatsignup advocate ON advocate.id = p.advocate_user_id
          WHERE n.id = ? AND n.recipient_user_id = ?
            AND n.type IN ('payment_completed', 'payment_released')
            AND (p.client_user_id = ? OR p.advocate_user_id = ?)
            AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded')
          ORDER BY p.id DESC LIMIT 1`,
        [notificationId, userId, userId, userId]
      );
      if (!rows.length) return res.status(404).json({ message: 'Receipt not found.' });
      const row = rows[0];
      receipt = {
        transactionId: row.razorpay_payment_id || row.razorpay_order_id,
        requirementId: row.requirement_id,
        orderId: row.razorpay_order_id,
        amount: row.gross_amount,
        paymentDate: row.paid_at || row.payment_created_at,
        status: row.payment_status,
        payer: { name: row.payer_name || `Marketplace user #${row.client_user_id}`, email: row.payer_email },
        recipient: { name: row.recipient_name || `Marketplace user #${row.advocate_user_id}`, email: row.recipient_email },
      };
    }

    const pdf = await marketplaceCreateReceiptPdf(receipt);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="marketplace-receipt-${receipt.requirementId}.pdf"`);
    return res.send(pdf);
  } catch (error) {
    console.error('Marketplace receipt download error:', error);
    return res.status(500).json({ message: 'Unable to generate the payment receipt.' });
  }
};

exports.getAdvocateWallet = async (req, res) => {
  const userId = Number(req.userId);
  if (!Number.isInteger(userId)) return res.status(401).json({ message: 'An authenticated user is required.' });
  const formatWithdrawal = (payment) => {
    const transferStatus = String(payment.transfer_status || 'not_ready').toLowerCase();
    const status = transferStatus === 'processed' ? 'Completed' : transferStatus === 'failed' ? 'Failed' : 'Pending';
    const dateValue = payment.released_at || payment.created_at;
    return {
      reference: `WD-${String(payment.id).padStart(5, '0')}`,
      amount: Number(payment.advocate_payout_amount || 0),
      date: dateValue,
      status,
      method: 'Bank transfer',
    };
  };
  if (marketplaceUsesMemory()) {
    const withdrawals = marketplaceMemory.withdrawals.filter((item) => item.advocate_user_id === userId).map((item) => ({
      reference: `WD-${String(item.id).padStart(5, '0')}`,
      amount: item.amount,
      date: item.created_at,
      status: item.status,
      method: 'Bank transfer',
    }));
    const balance = marketplaceMemory.payments.filter((payment) => payment.advocate_user_id === userId && payment.payment_status === 'completed' && payment.transfer_status !== 'processed').reduce((total, payment) => total + Number(payment.advocate_payout_amount || 0), 0);
    return res.json({ credit_balance: balance, withdrawn_total: withdrawals.filter((item) => item.status === 'Completed').reduce((total, item) => total + item.amount, 0), withdrawals });
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [walletRows] = await db.promise().query('SELECT wallet_amount FROM wallet WHERE user_id = ?', [userId]);
    const [withdrawalRows] = await db.promise().query(
      `SELECT id, amount, status, created_at
       FROM marketplace_withdrawals
       WHERE advocate_user_id = ?
       ORDER BY created_at DESC`,
      [userId]
    );
    const withdrawals = withdrawalRows.map((withdrawal) => ({ reference: `WD-${String(withdrawal.id).padStart(5, '0')}`, amount: Number(withdrawal.amount || 0), date: withdrawal.created_at, status: withdrawal.status, method: 'Bank transfer' }));
    return res.json({ credit_balance: Number(walletRows[0]?.wallet_amount || 0), withdrawn_total: withdrawals.filter((item) => item.status === 'Completed').reduce((total, item) => total + item.amount, 0), withdrawals });
  } catch (error) {
    console.error('Marketplace wallet error:', error);
    return res.status(500).json({ message: 'Unable to load wallet history.' });
  }
};

exports.withdrawAdvocateWallet = async (req, res) => {
  const userId = Number(req.userId);
  if (!Number.isInteger(userId)) return res.status(401).json({ message: 'An authenticated user is required.' });
  if (marketplaceUsesMemory()) {
    const amount = marketplaceMemory.payments.filter((payment) => payment.advocate_user_id === userId && payment.payment_status === 'completed' && payment.transfer_status !== 'processed').reduce((total, payment) => total + Number(payment.advocate_payout_amount || 0), 0);
    if (amount <= 0) return res.status(409).json({ message: 'There is no available balance to withdraw.' });
    const withdrawal = { id: marketplaceMemory.nextWithdrawalId++, advocate_user_id: userId, amount, status: 'Completed', created_at: new Date().toISOString() };
    marketplaceMemory.payments.filter((payment) => payment.advocate_user_id === userId && payment.payment_status === 'completed' && payment.transfer_status !== 'processed').forEach((payment) => { payment.transfer_status = 'processed'; });
    marketplaceMemory.withdrawals.unshift(withdrawal);
    return res.status(201).json({ message: 'Full wallet balance withdrawn successfully.', amount, status: withdrawal.status, reference: `WD-${String(withdrawal.id).padStart(5, '0')}` });
  }
  const db = getPool();
  await ensureMarketplaceTables(db);
  const connection = await db.promise().getConnection();
  let withdrawalId;
  let amount;
  try {
    await connection.beginTransaction();
    const [walletRows] = await connection.query('SELECT wallet_amount FROM wallet WHERE user_id = ? FOR UPDATE', [userId]);
    amount = Number(walletRows[0]?.wallet_amount || 0);
    if (amount <= 0) {
      await connection.rollback();
      connection.release();
      return res.status(409).json({ message: 'There is no available balance to withdraw.' });
    }
    const [inserted] = await connection.query('INSERT INTO marketplace_withdrawals (advocate_user_id, amount, status) VALUES (?, ?, ?)', [userId, amount, 'Pending']);
    withdrawalId = inserted.insertId;
    await connection.query('UPDATE wallet SET wallet_amount = 0 WHERE user_id = ?', [userId]);
    const [payments] = await connection.query(`SELECT id, advocate_payout_amount, razorpay_payment_id FROM marketplace_payments WHERE advocate_user_id = ? AND payment_status = 'completed' AND transfer_status <> 'processed' ORDER BY released_at ASC FOR UPDATE`, [userId]);
    const transferIds = [];
    if (!marketplaceUsesTestPayment()) {
      const accountId = process.env.RAZORPAY_ROUTE_ACCOUNT_ID;
      if (!accountId) throw new Error('The advocate Razorpay linked account is not configured.');
      const razorpay = await getRazorpay();
      for (const payment of payments) {
        if (!payment.razorpay_payment_id) throw new Error('A verified payment transaction is missing for this withdrawal.');
        const transfer = await razorpay.payments.transfer(payment.razorpay_payment_id, { transfers: [{ account: accountId, amount: Math.round(Number(payment.advocate_payout_amount) * 100), currency: 'INR', notes: { withdrawal_id: String(withdrawalId), advocate_user_id: String(userId) } }] });
        transferIds.push(transfer.items?.[0]?.id || transfer.id);
      }
    } else transferIds.push(`DEV_TRANSFER_${Date.now()}`);
    await connection.query('UPDATE marketplace_payments SET transfer_status = ?, razorpay_transfer_id = COALESCE(razorpay_transfer_id, ?) WHERE advocate_user_id = ? AND payment_status = \'completed\' AND transfer_status <> \'processed\'', ['processed', transferIds[0] || null, userId]);
    await connection.query('UPDATE marketplace_withdrawals SET status = ?, transfer_reference = ?, processed_at = NOW() WHERE id = ?', ['Completed', transferIds.join(','), withdrawalId]);
    await connection.commit();
    connection.release();
    return res.status(201).json({ message: 'Full wallet balance withdrawn successfully.', amount, status: 'Completed', reference: `WD-${String(withdrawalId).padStart(5, '0')}` });
  } catch (error) {
    await connection.rollback().catch(() => {});
    connection.release();
    console.error('Marketplace wallet withdrawal error:', error);
    return res.status(500).json({ message: error.message || 'Unable to process wallet withdrawal.' });
  }
};

exports.getPublishedRequirements = async (req, res) => {
  const userId = Number(req.userId);
  if (!Number.isInteger(userId)) return res.status(401).json({ message: 'An authenticated user is required.' });

  if (marketplaceUsesMemory()) {
    if (req.query.mode === 'working') {
       return res.json(marketplaceMemory.requirements.filter((requirement) => {
        const paymentCompleted = Boolean(requirement.payment_completed);
          const isAdvocateWork = marketplaceMemory.payments.some((payment) => payment.requirement_id === requirement.id && payment.advocate_user_id === userId && ['paid_held', 'completed'].includes(payment.payment_status)) && paymentCompleted;
         return isAdvocateWork && !['awaiting_admin_settlement', 'completed', 'cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested'].includes(String(requirement.status || '').toLowerCase()) && paymentCompleted;
       }).map((requirement) => ({ ...requirement, is_work: true, workspace_role: 'advocate', owner_name: requirement.owner_name || (requirement.user_id === -1 ? 'Demo Advocate' : 'Demo Requester') })));
    }
    if (req.query.mode === 'available') {
      return res.json(marketplaceMemory.requirements.filter((requirement) => {
         const isNewRequest = requirement.status === 'published' && !requirement.payment_completed && requirement.user_id !== userId;
        return isNewRequest;
       }).map((requirement) => ({ ...requirement, bid_amount: marketplaceMemory.bids.find((bid) => bid.requirement_id === requirement.id && bid.advocate_user_id === userId)?.amount || null, owner_name: requirement.owner_name || (requirement.user_id === -1 ? 'Demo Advocate' : 'Demo Requester') })));
    }
    if (req.query.mode !== 'available') {
       return res.json(marketplaceMemory.requirements
           .filter((requirement) => requirement.status === 'published' && !requirement.payment_completed && !marketplaceMemory.bids.some((bid) => bid.requirement_id === requirement.id && bid.status === 'accepted') && (requirement.user_id === userId || process.env.DEMO_AUTH_ENABLED === 'true'))
        .map((requirement) => ({ ...requirement, bids: marketplaceMemory.bids.filter((bid) => bid.requirement_id === requirement.id) }))
        .filter((requirement) => requirement.bids.length));
    }
     return res.json(marketplaceMemory.requirements.filter((requirement) => requirement.status === 'published' && !requirement.payment_completed && requirement.user_id !== userId && !marketplaceMemory.bids.some((bid) => bid.requirement_id === requirement.id && bid.advocate_user_id === userId)));
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    if (req.query.mode === 'working') {
     const [requirements] = await db.promise().query(
         `SELECT DISTINCT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.notes, r.formats, r.files, r.status, r.payment_completed, r.work_started, r.created_at, 1 AS is_work, 'advocate' AS workspace_role
          FROM marketplace_requirements r INNER JOIN marketplace_payments p ON p.requirement_id = r.id AND p.advocate_user_id = ? AND p.payment_status IN ('paid_held', 'completed')
             WHERE r.payment_completed = 1
                AND r.status NOT IN ('awaiting_admin_settlement', 'completed', 'cancelled', 'cancelled_refund_pending', 'cancelled_refunded', 'refund_requested')
          ORDER BY r.created_at DESC`,
        [userId]
      );
      return res.json(requirements);
    }
    const ownerQuery = req.query.mode !== 'available';
    const [requirements] = await db.promise().query(
      ownerQuery
          ? `SELECT DISTINCT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.notes, r.formats, r.files, r.status, r.payment_completed, r.created_at
             FROM marketplace_requirements r INNER JOIN marketplace_bids b ON b.requirement_id = r.id
             WHERE r.status = 'published' AND r.payment_completed = 0 AND r.user_id = ?
               AND NOT EXISTS (SELECT 1 FROM marketplace_bids accepted WHERE accepted.requirement_id = r.id AND accepted.status = 'accepted')
             ORDER BY r.created_at DESC`
         : `SELECT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.notes, r.formats, r.files, r.status, r.created_at
            FROM marketplace_requirements r
             WHERE r.user_id <> ?
               AND ((r.status = 'published' AND r.payment_completed = 0)
               )
            ORDER BY r.created_at DESC`,
          ownerQuery ? [userId] : [userId]
     );
     if (ownerQuery) {
      for (const requirement of requirements) {
         const [bids] = await db.promise().query(
             `SELECT b.id, b.advocate_user_id, b.amount, b.status, b.created_at, NULL AS advocate_name
             FROM marketplace_bids b
             WHERE b.requirement_id = ?`,
           [requirement.id]
         );
        requirement.bids = bids;
      }
    }
    return res.json(requirements);
  } catch (error) {
    console.error('Marketplace published requirements error:', error);
    return res.status(500).json({ message: 'Unable to load published requirements.' });
  }
};

exports.getMyRequirements = async (req, res) => {
  const userId = Number(req.userId);
  if (!Number.isInteger(userId)) return res.status(401).json({ message: 'An authenticated user is required.' });
  if (marketplaceUsesMemory()) {
    const requirements = marketplaceMemory.requirements.filter((requirement) => {
      return requirement.user_id === userId || marketplaceMemory.payments.some((payment) => payment.requirement_id === requirement.id && payment.advocate_user_id === userId && ['paid_held', 'completed', 'partially_refunded'].includes(payment.payment_status));
    });
    return res.json(requirements.map((requirement) => {
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirement.id && (item.client_user_id === userId || item.advocate_user_id === userId));
      const isWork = payment?.advocate_user_id === userId && requirement.user_id !== userId;
      const assignedAdvocate = marketplaceMemory.payments.find((item) => item.requirement_id === requirement.id && ['paid_held', 'completed', 'partially_refunded'].includes(item.payment_status))?.advocate_user_id || null;
       const rating = marketplaceMemory.lawyerReviews.find((review) => Number(review.lawyer_id) === Number(assignedAdvocate) && Number(review.requirement_id) === Number(requirement.id))?.rating;
       return { ...requirement, payment_completed: isWork ? true : requirement.payment_completed, work_started: isWork ? true : requirement.work_started, is_work: isWork, workspace_role: isWork ? 'advocate' : 'client', revision_count: payment?.revision_count || 0, assigned_advocate_user_id: assignedAdvocate, rating: Number.isFinite(Number(rating)) ? Number(rating) : null };
    }));
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query(
       `SELECT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.notes, r.formats, r.status, r.payment_completed, r.work_started, r.created_at,
           (SELECT COUNT(*) FROM marketplace_draft_submissions d WHERE d.requirement_id = r.id) AS draft_count,
           COALESCE((SELECT p.revision_count FROM marketplace_payments p WHERE p.requirement_id = r.id ORDER BY p.id DESC LIMIT 1), 0) AS revision_count,
           CASE WHEN r.user_id = ? THEN 0 ELSE 1 END AS is_work,
            CASE WHEN r.user_id = ? THEN 'client' ELSE 'advocate' END AS workspace_role,
            (SELECT p.advocate_user_id FROM marketplace_payments p WHERE p.requirement_id = r.id AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded') ORDER BY p.id DESC LIMIT 1) AS assigned_advocate_user_id,
             (SELECT lr.rating FROM lawyer_reviews lr WHERE lr.requirement_id = r.id ORDER BY lr.created_at DESC LIMIT 1) AS rating
         FROM marketplace_requirements r
         WHERE r.user_id = ? OR EXISTS (SELECT 1 FROM marketplace_payments p WHERE p.requirement_id = r.id AND p.advocate_user_id = ? AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded'))
         ORDER BY r.created_at DESC`,
       [userId, userId, userId, userId]
    );
    return res.json(requirements);
  } catch (error) {
    console.error('Marketplace own requirements error:', error);
    return res.status(500).json({ message: 'Unable to load your posts.' });
  }
};

exports.submitBid = async (req, res) => {
  const requirementId = Number(req.params.id);
  const advocateUserId = Number(req.userId);
  const amount = Number(req.body?.amount);
  if (!requirementId || !Number.isInteger(advocateUserId) || !Number.isFinite(amount) || amount <= 0) {
    return res.status(400).json({ message: 'A valid bid amount is required.' });
  }

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId && item.status === 'published');
    if (!requirement || requirement.user_id === advocateUserId) return res.status(404).json({ message: 'Requirement not found.' });
    if (requirement.payment_completed || marketplaceMemory.bids.some((bid) => bid.requirement_id === requirementId && bid.status === 'accepted')) return res.status(409).json({ message: 'This requirement already has an accepted bid.' });
    const existingBid = marketplaceMemory.bids.find((bid) => bid.requirement_id === requirementId && bid.advocate_user_id === advocateUserId);
    if (existingBid) { existingBid.amount = amount; existingBid.status = 'pending'; } else marketplaceMemory.bids.push({ id: marketplaceMemory.nextBidId++, requirement_id: requirementId, advocate_user_id: advocateUserId, advocate_name: req.username || (advocateUserId === -1 ? 'Demo Advocate' : 'Advocate'), amount, status: 'pending' });
    marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: requirement.user_id, type: 'bid_received', title: 'New Bid Received', message: `A bid of ₹${amount} was submitted for ${requirement.title}.`, is_read: 0, created_at: new Date().toISOString() });
    return res.status(201).json({ message: 'Bid submitted successfully.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT user_id, title, payment_completed FROM marketplace_requirements WHERE id = ? AND status = \'published\'', [requirementId]);
    if (!requirements.length || requirements[0].user_id === advocateUserId) return res.status(404).json({ message: 'Requirement not found.' });
    if (requirements[0].payment_completed) return res.status(409).json({ message: 'This requirement already has an accepted bid.' });
    await db.promise().query("INSERT INTO marketplace_bids (requirement_id, advocate_user_id, amount, status) VALUES (?, ?, ?, 'pending') ON DUPLICATE KEY UPDATE amount = VALUES(amount), status = IF(status = 'rejected', 'pending', status)", [requirementId, advocateUserId, amount]);
    await createMarketplaceNotifications(db, [requirements[0].user_id], requirementId, 'bid_received', 'New Bid Received', `A bid of ₹${amount} was submitted for ${requirements[0].title}.`);
    return res.status(201).json({ message: 'Bid submitted successfully.' });
  } catch (error) {
    console.error('Marketplace bid error:', error);
    return res.status(500).json({ message: 'Unable to submit the bid.' });
  }
};

exports.createMarketplacePaymentOrder = async (req, res) => {
  const requirementId = Number(req.params.id);
  const bidId = Number(req.body?.bidId);
  const clientUserId = Number(req.userId);
  if (!requirementId || !bidId || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A requirement and bid are required.' });

  try {
    let bid;
    let title;
    if (marketplaceUsesMemory()) {
       const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId && item.user_id === clientUserId && !item.payment_completed);
      bid = marketplaceMemory.bids.find((item) => item.id === bidId && item.requirement_id === requirementId);
      title = requirement?.title;
      if (!requirement || !bid) return res.status(404).json({ message: 'Requirement or bid not found.' });
    } else {
      const db = getPool();
      await ensureMarketplaceTables(db);
      const [rows] = await db.promise().query(
         `SELECT r.title, r.payment_completed, b.id AS bid_id, b.advocate_user_id, b.amount
         FROM marketplace_requirements r INNER JOIN marketplace_bids b ON b.requirement_id = r.id
         WHERE r.id = ? AND r.user_id = ? AND b.id = ?`,
        [requirementId, clientUserId, bidId]
      );
       if (!rows.length) return res.status(404).json({ message: 'Requirement or bid not found.' });
       if (rows[0].payment_completed) return res.status(409).json({ message: 'This requirement already has an accepted bid.' });
      bid = rows[0];
      title = rows[0].title;
    }

    const grossAmount = Math.round(Number(bid.amount) * 100) / 100;
    const commissionAmount = Math.round(grossAmount * 0.2 * 100) / 100;
    const advocatePayoutAmount = Math.round((grossAmount - commissionAmount) * 100) / 100;
    const order = await (async () => {
        if (marketplaceUsesTestPayment()) {
          return { id: `DEV_ORDER_${Date.now()}`, amount: Math.round(grossAmount * 100), currency: 'INR' };
        }
        const razorpay = await getRazorpay();
        return razorpay.orders.create({
          amount: Math.round(grossAmount * 100),
          currency: 'INR',
          receipt: `marketplace_${requirementId}_${bidId}_${Date.now()}`,
          notes: { requirement_id: String(requirementId), bid_id: String(bidId), title },
        });
      })();

    const payment = { id: marketplaceMemory.nextPaymentId++, requirement_id: requirementId, bid_id: bidId, client_user_id: clientUserId, advocate_user_id: Number(bid.advocate_user_id), gross_amount: grossAmount, commission_amount: commissionAmount, advocate_payout_amount: advocatePayoutAmount, refund_amount: 0, razorpay_order_id: order.id, payment_status: 'pending_payment', transfer_status: 'not_ready', razorpay_refund_id: null, razorpay_transfer_id: null, revision_count: 0, revision_requested_at: null, created_at: new Date().toISOString() };
    if (marketplaceUsesMemory()) marketplaceMemory.payments.push(payment);
    else {
      const db = getPool();
      await db.promise().query(
        `INSERT INTO marketplace_payments
         (requirement_id, bid_id, client_user_id, advocate_user_id, gross_amount, commission_amount, advocate_payout_amount, razorpay_order_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [requirementId, bidId, clientUserId, payment.advocate_user_id, grossAmount, commissionAmount, advocatePayoutAmount, order.id]
      );
    }
  const keyId = marketplaceUsesTestPayment() ? null : (await getRazorpay()).key_id;
     return res.status(201).json({ order_id: order.id, amount: order.amount, currency: order.currency, key_id: keyId, commission_amount: commissionAmount, advocate_payout_amount: advocatePayoutAmount });
  } catch (error) {
    console.error('Marketplace payment order error:', error);
    return res.status(500).json({ message: 'Unable to create the marketplace payment order.' });
  }
};

exports.verifyMarketplacePayment = async (req, res) => {
  const requirementId = Number(req.params.id);
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  if (!requirementId || !orderId || !paymentId || !signature) return res.status(400).json({ message: 'Payment verification details are required.' });
  try {
    if (marketplaceUsesTestPayment() && orderId.startsWith('DEV_ORDER_')) {
      const paidAt = new Date().toISOString();
      if (marketplaceUsesMemory()) {
        const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.razorpay_order_id === orderId && item.client_user_id === Number(req.userId));
        if (!payment) return res.status(404).json({ message: 'Marketplace payment order not found.' });
        payment.payment_status = 'paid_held';
        payment.razorpay_payment_id = paymentId;
        payment.paid_at = paidAt;
        const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
        if (requirement) requirement.payment_completed = true;
        marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'bidding_accepted', title: 'Bidding Accepted', message: `Your bid for ${requirement?.title || 'the legal draft'} has been accepted.`, is_read: 0, created_at: paidAt });
        marketplaceMemory.notifications.push({ id: Date.now() + 1, requirement_id: requirementId, recipient_user_id: payment.client_user_id, type: 'payment_completed', title: 'Payment Completed', message: 'Your payment was completed and is held securely until the draft is approved.', is_read: 0, created_at: paidAt });
        marketplaceMemory.notifications.push({ id: Date.now() + 2, requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'payment_completed', title: 'Payment Received', message: 'Payment was received and is held securely for this request.', is_read: 0, created_at: paidAt });
        return res.json({ message: 'Test payment verified and held successfully.', payment_status: 'paid_held', commission_amount: payment.commission_amount, advocate_payout_amount: payment.advocate_payout_amount });
      }
      const db = getPool();
      await ensureMarketplaceTables(db);
      const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND razorpay_order_id = ? AND client_user_id = ?', [requirementId, orderId, Number(req.userId)]);
      if (!payments.length) return res.status(404).json({ message: 'Marketplace payment order not found.' });
       const payment = payments[0];
       if (payment.payment_status !== 'paid_held') {
         const [lockResult] = await db.promise().query('UPDATE marketplace_requirements SET payment_completed = 1 WHERE id = ? AND payment_completed = 0', [requirementId]);
         if (!lockResult.affectedRows) return res.status(409).json({ message: 'Another bid has already been accepted for this requirement.' });
         const [rejectedBids] = await db.promise().query('SELECT advocate_user_id FROM marketplace_bids WHERE requirement_id = ? AND id <> ?', [requirementId, payment.bid_id]);
         await db.promise().query('UPDATE marketplace_payments SET payment_status = \'paid_held\', razorpay_payment_id = ?, paid_at = NOW() WHERE id = ?', [paymentId, payment.id]);
         await db.promise().query("UPDATE marketplace_bids SET status = CASE WHEN id = ? THEN 'accepted' ELSE 'rejected' END WHERE requirement_id = ?", [payment.bid_id, requirementId]);
         const [requirements] = await db.promise().query('SELECT title FROM marketplace_requirements WHERE id = ?', [requirementId]);
         await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'bidding_accepted', 'Bidding Accepted', `Your bid for ${requirements[0]?.title || 'the legal draft'} has been accepted.`);
         for (const rejectedBid of rejectedBids) await createMarketplaceNotifications(db, [rejectedBid.advocate_user_id], requirementId, 'bid_not_accepted', 'Bid Not Accepted', `Your bid for ${requirements[0]?.title || 'the legal draft'} was not accepted by the client.`);
        await createMarketplaceNotifications(db, [payment.client_user_id], requirementId, 'payment_completed', 'Payment Completed', 'Your payment was completed and is held securely until the draft is approved.');
        await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'payment_completed', 'Payment Received', 'Payment was received and is held securely for this request.');
      }
      return res.json({ message: 'Test payment verified and held successfully.', payment_status: 'paid_held', commission_amount: payment.commission_amount, advocate_payout_amount: payment.advocate_payout_amount });
    }
    const secret = await getRazorpaySecretKey();
    const expectedSignature = crypto.createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest('hex');
    if (expectedSignature !== signature) return res.status(400).json({ message: 'Invalid payment signature.' });

    let payment;
    const razorpay = await getRazorpay();
    const capturedPayment = await razorpay.payments.fetch(paymentId);
    if (capturedPayment.order_id !== orderId || Number(capturedPayment.amount) <= 0 || capturedPayment.status !== 'captured') {
      return res.status(400).json({ message: 'The Razorpay payment does not match the marketplace order.' });
    }

    if (marketplaceUsesMemory()) {
      payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.razorpay_order_id === orderId && item.client_user_id === Number(req.userId));
      if (!payment) return res.status(404).json({ message: 'Marketplace payment order not found.' });
      if (Number(capturedPayment.amount) !== Math.round(payment.gross_amount * 100)) return res.status(400).json({ message: 'The captured amount does not match the marketplace order.' });
      if (payment.payment_status !== 'paid_held') {
        const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
        if (requirement?.payment_completed || marketplaceMemory.bids.some((bid) => bid.requirement_id === requirementId && bid.status === 'accepted' && bid.id !== payment.bid_id)) return res.status(409).json({ message: 'Another bid has already been accepted for this requirement.' });
        payment.payment_status = 'paid_held';
        payment.razorpay_payment_id = paymentId;
        payment.paid_at = new Date().toISOString();
        const acceptedBid = marketplaceMemory.bids.find((bid) => bid.id === payment.bid_id && bid.requirement_id === requirementId);
        if (requirement) requirement.payment_completed = true;
        if (acceptedBid) acceptedBid.status = 'accepted';
        marketplaceMemory.bids.filter((bid) => bid.requirement_id === requirementId && bid.id !== payment.bid_id).forEach((bid, index) => {
          bid.status = 'rejected';
          marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: requirementId, recipient_user_id: bid.advocate_user_id, type: 'bid_not_accepted', title: 'Bid Not Accepted', message: `Your bid for ${requirement?.title || 'the legal draft'} was not accepted by the client.`, is_read: 0, created_at: payment.paid_at });
        });
        marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'bidding_accepted', title: 'Bidding Accepted', message: `Your bid for ${requirement?.title || 'the legal draft'} has been accepted.`, is_read: 0, created_at: payment.paid_at });
        marketplaceMemory.notifications.push({ id: Date.now() + 1, requirement_id: requirementId, recipient_user_id: payment.client_user_id, type: 'payment_completed', title: 'Payment Completed', message: 'Your payment was completed and is held securely until the draft is approved.', is_read: 0, created_at: payment.paid_at });
        marketplaceMemory.notifications.push({ id: Date.now() + 2, requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'payment_completed', title: 'Payment Received', message: 'Payment was received and is held securely for this request.', is_read: 0, created_at: payment.paid_at });
      }
    } else {
      const db = getPool();
      await ensureMarketplaceTables(db);
      const [rows] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND razorpay_order_id = ? AND client_user_id = ?', [requirementId, orderId, Number(req.userId)]);
      if (!rows.length) return res.status(404).json({ message: 'Marketplace payment order not found.' });
      payment = rows[0];
      if (Number(capturedPayment.amount) !== Math.round(Number(payment.gross_amount) * 100)) return res.status(400).json({ message: 'The captured amount does not match the marketplace order.' });
      if (payment.payment_status !== 'paid_held') {
        const [lockResult] = await db.promise().query('UPDATE marketplace_requirements SET payment_completed = 1 WHERE id = ? AND payment_completed = 0', [requirementId]);
        if (!lockResult.affectedRows) return res.status(409).json({ message: 'Another bid has already been accepted for this requirement.' });
        const [rejectedBids] = await db.promise().query('SELECT advocate_user_id FROM marketplace_bids WHERE requirement_id = ? AND id <> ?', [requirementId, payment.bid_id]);
        await db.promise().query('UPDATE marketplace_payments SET payment_status = \'paid_held\', razorpay_payment_id = ?, paid_at = NOW() WHERE id = ?', [paymentId, payment.id]);
        await db.promise().query("UPDATE marketplace_bids SET status = CASE WHEN id = ? THEN 'accepted' ELSE 'rejected' END WHERE requirement_id = ?", [payment.bid_id, requirementId]);
        const [requirementRows] = await db.promise().query('SELECT title FROM marketplace_requirements WHERE id = ?', [requirementId]);
        await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'bidding_accepted', 'Bidding Accepted', `Your bid for ${requirementRows[0]?.title || 'the legal draft'} has been accepted.`);
        for (const rejectedBid of rejectedBids) await createMarketplaceNotifications(db, [rejectedBid.advocate_user_id], requirementId, 'bid_not_accepted', 'Bid Not Accepted', `Your bid for ${requirementRows[0]?.title || 'the legal draft'} was not accepted by the client.`);
        await createMarketplaceNotifications(db, [payment.client_user_id], requirementId, 'payment_completed', 'Payment Completed', 'Your payment was completed and is held securely until the draft is approved.');
        await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'payment_completed', 'Payment Received', 'Payment was received and is held securely for this request.');
      }
    }
    return res.json({ message: 'Payment verified and held successfully.', payment_status: 'paid_held', commission_amount: payment.commission_amount, advocate_payout_amount: payment.advocate_payout_amount });
  } catch (error) {
    console.error('Marketplace payment verification error:', error);
    return res.status(500).json({ message: 'Unable to verify the marketplace payment.' });
  }
};

exports.handleMarketplaceWebhook = async (req, res) => {
  const signature = req.get('x-razorpay-signature');
  const rawBody = Buffer.isBuffer(req.body) ? req.body : Buffer.from(JSON.stringify(req.body || {}));
  if (!signature) return res.status(400).json({ message: 'Webhook signature is required.' });
  try {
    const secret = await getRazorpaySecretKey();
    const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
    const valid = signature.length === expected.length && crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected));
    if (!valid) return res.status(400).json({ message: 'Invalid webhook signature.' });

    const event = JSON.parse(rawBody.toString('utf8'));
    const entity = event.payload?.payment?.entity || event.payload?.refund?.entity || event.payload?.transfer?.entity;
    if (!entity) return res.json({ received: true });

    if (marketplaceUsesMemory()) {
      const payment = marketplaceMemory.payments.find((item) => item.razorpay_order_id === entity.order_id || item.razorpay_payment_id === entity.id || item.razorpay_refund_id === entity.id || item.razorpay_transfer_id === entity.id);
      if (payment) {
        if (event.event === 'payment.captured') payment.payment_status = 'paid_held';
        if (event.event === 'payment.failed') payment.payment_status = 'failed';
        if (event.event === 'refund.processed') { payment.payment_status = 'partially_refunded'; payment.razorpay_refund_id = entity.id; }
        if (event.event === 'transfer.processed') { payment.transfer_status = 'processed'; payment.razorpay_transfer_id = entity.id; }
        if (event.event === 'transfer.failed') { payment.transfer_status = 'failed'; payment.razorpay_transfer_id = entity.id; }
      }
      return res.json({ received: true });
    }

    const db = getPool();
    await ensureMarketplaceTables(db);
    if (event.event === 'payment.captured' || event.event === 'payment.failed') {
      await db.promise().query('UPDATE marketplace_payments SET payment_status = ?, razorpay_payment_id = COALESCE(razorpay_payment_id, ?) WHERE razorpay_order_id = ?', [event.event === 'payment.captured' ? 'paid_held' : 'failed', entity.id, entity.order_id]);
    } else if (event.event === 'refund.processed') {
      await db.promise().query('UPDATE marketplace_payments SET payment_status = \'partially_refunded\', razorpay_refund_id = ? WHERE razorpay_payment_id = ?', [entity.id, entity.payment_id]);
    } else if (event.event === 'transfer.processed' || event.event === 'transfer.failed') {
      await db.promise().query('UPDATE marketplace_payments SET transfer_status = ?, razorpay_transfer_id = ? WHERE razorpay_payment_id = ?', [event.event === 'transfer.processed' ? 'processed' : 'failed', entity.id, entity.payment_id]);
    }
    return res.json({ received: true });
  } catch (error) {
    console.error('Marketplace payment webhook error:', error);
    return res.status(500).json({ message: 'Unable to process the marketplace payment webhook.' });
  }
};

exports.getRequirement = async (req, res) => {
  if (marketplaceUsesMemory()) {
    await expireMarketplaceRevisionRequests(null);
    const requirement = marketplaceMemory.requirements.find((item) => item.id === Number(req.params.id));
    const userId = Number(req.userId);
    const assignedAdvocate = marketplaceMemory.payments.find((item) => item.requirement_id === requirement?.id && ['paid_held', 'completed', 'partially_refunded'].includes(item.payment_status))?.advocate_user_id;
    const isAssignedAdvocate = Number(assignedAdvocate) === userId;
    if (!requirement || (requirement.user_id !== userId && !isAssignedAdvocate)) return res.status(404).json({ message: 'Requirement session not found.' });
     const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirement.id && item.client_user_id === Number(req.userId));
    const refund = marketplaceMemory.refunds.slice().reverse().find((item) => item.requirement_id === requirement.id && item.status === 'requested');
     const revisionRequest = marketplaceMemory.revisionRequests.filter((item) => item.requirement_id === requirement.id).sort((a, b) => b.id - a.id)[0] || null;
      return res.json({ ...requirement, assigned_advocate_user_id: assignedAdvocate || null, refund_status: refund?.status || null, bids: marketplaceMemory.bids.filter((bid) => bid.requirement_id === requirement.id), revision_count: payment?.revision_count || 0, revision_requested_at: payment?.revision_requested_at || null, revision_request_id: revisionRequest?.id || null, revision_reason: revisionRequest?.reason || null, revision_deadline_at: revisionRequest?.deadline_at || null, revision_status: revisionRequest?.status || null });
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    await expireMarketplaceRevisionRequests(db);
    const [requirements] = await db.promise().query(
       `SELECT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.notes, r.formats, r.files, r.status, r.created_at,
            COALESCE((SELECT p.revision_count FROM marketplace_payments p WHERE p.requirement_id = r.id ORDER BY p.id DESC LIMIT 1), 0) AS revision_count,
            (SELECT p.revision_requested_at FROM marketplace_payments p WHERE p.requirement_id = r.id ORDER BY p.id DESC LIMIT 1) AS revision_requested_at,
             (SELECT p.advocate_user_id FROM marketplace_payments p WHERE p.requirement_id = r.id AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded') ORDER BY p.id DESC LIMIT 1) AS assigned_advocate_user_id,
             (SELECT rr.id FROM marketplace_revision_requests rr WHERE rr.requirement_id = r.id ORDER BY rr.id DESC LIMIT 1) AS revision_request_id,
             (SELECT rr.reason FROM marketplace_revision_requests rr WHERE rr.requirement_id = r.id ORDER BY rr.id DESC LIMIT 1) AS revision_reason,
             (SELECT rr.deadline_at FROM marketplace_revision_requests rr WHERE rr.requirement_id = r.id ORDER BY rr.id DESC LIMIT 1) AS revision_deadline_at,
             (SELECT rr.status FROM marketplace_revision_requests rr WHERE rr.requirement_id = r.id ORDER BY rr.id DESC LIMIT 1) AS revision_status
       FROM marketplace_requirements r
       WHERE r.id = ?
          AND (r.user_id = ? OR EXISTS (
            SELECT 1 FROM marketplace_payments p
            WHERE p.requirement_id = r.id AND p.advocate_user_id = ? AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded')
          ))`,
       [Number(req.params.id), Number(req.userId), Number(req.userId)]
    );
      if (!requirements.length) return res.status(404).json({ message: 'Requirement session not found.' });
      const [refunds] = await db.promise().query('SELECT status FROM marketplace_refund_requests WHERE requirement_id = ? ORDER BY id DESC LIMIT 1', [Number(req.params.id)]);
      const [bids] = await db.promise().query(
        `SELECT b.id, b.requirement_id, b.advocate_user_id, b.amount, b.status, b.created_at, NULL AS advocate_name
        FROM marketplace_bids b
        WHERE b.requirement_id = ?
        ORDER BY b.created_at DESC`,
       [Number(req.params.id)]
     );
      return res.json({ ...requirements[0], refund_status: refunds[0]?.status || null, bids });
  } catch (error) {
    console.error('Marketplace requirement error:', error);
    return res.status(500).json({ message: 'Unable to load the requirement session.' });
  }
};

exports.getMarketplaceMessages = async (req, res) => {
  const requirementId = Number(req.params.id);
  const userId = Number(req.userId);
  if (!requirementId || !Number.isInteger(userId)) return res.status(400).json({ message: 'A valid requirement is required.' });

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
    if (!requirement) return res.status(404).json({ message: 'Requirement not found.' });
    const assignedAdvocate = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId)?.advocate_user_id || marketplaceMemory.bids.find((item) => item.requirement_id === requirementId)?.advocate_user_id;
     if (Number(requirement.user_id) !== userId && Number(assignedAdvocate) !== userId) return res.status(403).json({ message: 'Only the requester or assigned advocate can access this workspace.' });
     const isRequester = requirement.user_id === userId;
     marketplaceMemory.messages.filter((item) => item.requirement_id === requirementId && item.sender_user_id !== userId && item.status !== 'seen').forEach((item) => { item.status = 'seen'; });
     const messages = marketplaceMemory.messages.filter((item) => item.requirement_id === requirementId);
     marketplaceMemory.revisionRequests.filter((item) => item.requirement_id === requirementId && !messages.some((message) => message.message.includes(`Revision ${item.revision_number}`) && message.message.includes('Reason:'))).forEach((item) => {
       messages.push({ id: `revision-${item.id}`, requirement_id: requirementId, sender_user_id: item.client_user_id, message: `The client requested revision ${item.revision_number} for ${requirement.title}. Reason: ${item.reason}. Please decide by ${item.deadline_at}.`, status: 'seen', created_at: item.requested_at });
     });
     return res.json(messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map((item) => ({ ...item, is_requester: item.sender_user_id === requirement.user_id, status: item.sender_user_id === requirement.user_id && !isRequester ? 'seen' : item.status })));
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
     const [requirements] = await db.promise().query('SELECT id, user_id FROM marketplace_requirements WHERE id = ?', [requirementId]);
     if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
     const [payments] = await db.promise().query('SELECT advocate_user_id FROM marketplace_payments WHERE requirement_id = ? ORDER BY id DESC LIMIT 1', [requirementId]);
     const [bids] = payments.length ? [[]] : await db.promise().query('SELECT advocate_user_id FROM marketplace_bids WHERE requirement_id = ? ORDER BY created_at DESC LIMIT 1', [requirementId]);
     const assignedAdvocate = payments[0]?.advocate_user_id || bids[0]?.advocate_user_id;
     if (Number(requirements[0].user_id) !== userId && Number(assignedAdvocate) !== userId) return res.status(403).json({ message: 'Only the requester or assigned advocate can access this workspace.' });
     if (Number(requirements[0].user_id) !== userId) {
      await db.promise().query("UPDATE marketplace_messages SET status = 'seen' WHERE requirement_id = ? AND sender_user_id <> ? AND status <> 'seen'", [requirementId, userId]);
     }
     const [messages] = await db.promise().query('SELECT id, requirement_id, sender_user_id, message, status, created_at FROM marketplace_messages WHERE requirement_id = ? ORDER BY created_at ASC, id ASC', [requirementId]);
     const [revisionRequests] = await db.promise().query('SELECT id, client_user_id, revision_number, reason, deadline_at, requested_at FROM marketplace_revision_requests WHERE requirement_id = ? ORDER BY id ASC', [requirementId]);
     const [requirementRows] = await db.promise().query('SELECT title FROM marketplace_requirements WHERE id = ?', [requirementId]);
     revisionRequests.forEach((item) => {
       if (!messages.some((message) => message.message.includes(`Revision ${item.revision_number}`) && message.message.includes('Reason:'))) {
         messages.push({ id: `revision-${item.id}`, requirement_id: requirementId, sender_user_id: item.client_user_id, message: `The client requested revision ${item.revision_number} for ${requirementRows[0]?.title || 'the legal draft'}. Reason: ${item.reason}. Please decide by ${item.deadline_at}.`, status: 'seen', created_at: item.requested_at });
       }
     });
     return res.json(messages.sort((a, b) => new Date(a.created_at) - new Date(b.created_at)).map((item) => ({ ...item, is_requester: item.sender_user_id === requirements[0].user_id })));
  } catch (error) {
    console.error('Marketplace messages error:', error);
    return res.status(500).json({ message: 'Unable to load marketplace messages.' });
  }
};

exports.sendMarketplaceMessage = async (req, res) => {
  const requirementId = Number(req.params.id);
  const userId = Number(req.userId);
  const message = String(req.body?.message || '').trim();
  if (!requirementId || !Number.isInteger(userId) || !message) return res.status(400).json({ message: 'A valid message is required.' });

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId && item.user_id === userId);
    if (!requirement) return res.status(403).json({ message: 'Only the requester can send marketplace messages.' });
    const item = { id: marketplaceMemory.nextMessageId++, requirement_id: requirementId, sender_user_id: userId, message, status: 'waiting', created_at: new Date().toISOString() };
    marketplaceMemory.messages.push(item);
    return res.status(201).json({ ...item, is_requester: true });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT id, user_id FROM marketplace_requirements WHERE id = ? AND user_id = ?', [requirementId, userId]);
    if (!requirements.length) return res.status(403).json({ message: 'Only the requester can send marketplace messages.' });
    const [result] = await db.promise().query('INSERT INTO marketplace_messages (requirement_id, sender_user_id, message, status) VALUES (?, ?, ?, \'waiting\')', [requirementId, userId, message]);
    return res.status(201).json({ id: result.insertId, requirement_id: requirementId, sender_user_id: userId, message, status: 'waiting', is_requester: true, created_at: new Date().toISOString() });
  } catch (error) {
    console.error('Marketplace send message error:', error);
    return res.status(500).json({ message: 'Unable to send marketplace message.' });
  }
};

exports.requestMarketplaceRefund = async (req, res) => {
  const rawRequirementId = String(req.params.id || '').trim();
  const requirementId = Number(rawRequirementId);
  const userId = Number(req.userId);
  const reason = String(req.body?.reason || '').trim();
  const comments = String(req.body?.comments || '').trim();
  if (!rawRequirementId || !Number.isInteger(userId) || !reason) return res.status(400).json({ message: 'A requirement and refund reason are required.' });

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId && item.user_id === userId);
    if (requirementId && !requirement && Number.isInteger(requirementId)) return res.status(404).json({ message: 'Requirement not found.' });
    const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === userId && item.advocate_user_id != null && item.payment_status === 'paid_held');
    if (!payment) return res.status(409).json({ message: 'A held payment is required before requesting a refund.' });
    const advocateUserId = payment.advocate_user_id;
    const refund = { id: marketplaceMemory.nextRefundId++, requirement_id: requirementId || rawRequirementId, requester_user_id: userId, advocate_user_id: advocateUserId, reason, comments, status: 'requested', created_at: new Date().toISOString() };
    marketplaceMemory.refunds.push(refund);
    if (requirement) requirement.status = 'refund_requested';
    const title = `Refund requested${requirement?.title ? `: ${requirement.title}` : ''}`;
    const message = `A refund request was created${requirement?.title ? ` for ${requirement.title}` : ''}. Reason: ${reason}`;
    marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: refund.requirement_id, recipient_user_id: marketplaceAdminNotificationUserId, type: 'refund_requested', title, message, is_read: 0, created_at: refund.created_at });
    marketplaceMemory.notifications.push({ id: Date.now() + 1, requirement_id: refund.requirement_id, recipient_user_id: advocateUserId, type: 'refund_requested', title, message, is_read: 0, created_at: refund.created_at });
    return res.status(201).json({ ...refund, message: 'Refund request created successfully.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT id, title, user_id FROM marketplace_requirements WHERE id = ? AND user_id = ?', [requirementId, userId]);
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
    const [payments] = await db.promise().query("SELECT advocate_user_id FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? AND advocate_user_id IS NOT NULL AND payment_status = 'paid_held' ORDER BY id DESC LIMIT 1", [requirementId, userId]);
    if (!payments.length) return res.status(409).json({ message: 'A held payment is required before requesting a refund.' });
    const advocateUserId = payments[0].advocate_user_id;
    const [result] = await db.promise().query('INSERT INTO marketplace_refund_requests (requirement_id, requester_user_id, advocate_user_id, reason, comments) VALUES (?, ?, ?, ?, ?)', [requirementId, userId, advocateUserId, reason, comments || null]);
    await db.promise().query("UPDATE marketplace_requirements SET status = 'refund_requested' WHERE id = ?", [requirementId]);
    const title = `Refund requested: ${requirements[0].title}`;
    const message = `A refund request was created for ${requirements[0].title}. Reason: ${reason}`;
    await createMarketplaceNotifications(db, [marketplaceAdminNotificationUserId, advocateUserId].filter((id) => Number.isInteger(id)), requirementId, 'refund_requested', title, message);
    return res.status(201).json({ id: result.insertId, requirement_id: requirementId, status: 'requested', message: 'Refund request created successfully.' });
  } catch (error) {
    console.error('Marketplace refund request error:', error);
    return res.status(500).json({ message: 'Unable to create the refund request.' });
  }
};

exports.submitDraft = async (req, res) => {
  const requirementId = Number(req.params.id);
  const advocateUserId = Number(req.userId);
  const submittedFiles = Array.isArray(req.body?.files) ? req.body.files : [];
  const primaryFile = submittedFiles[0] || req.body || {};
  const fileName = primaryFile.fileName;
  const fileType = primaryFile.fileType || null;
  const fileData = primaryFile.fileData || null;
  const additionalFiles = submittedFiles.slice(1).map((file) => ({
    file_name: file.fileName,
    file_type: file.fileType || null,
    file_data: file.fileData || null,
  }));

  if (!Number.isInteger(requirementId) || !Number.isInteger(advocateUserId) || !fileName) {
    return res.status(400).json({ message: 'A requirement and draft file are required.' });
  }
  const submittedFileNames = [fileName, ...additionalFiles.map((file) => file.file_name)];
  if (!submittedFileNames.every((name) => /\.(pdf|docx)$/i.test(name || ''))) {
    return res.status(400).json({ message: 'Only PDF and DOCX files are accepted for completed drafts.' });
  }
  let generatedPdf;
  try {
    generatedPdf = /\.docx$/i.test(fileName) ? await marketplaceConvertOfficeToPdf(fileName, fileData) : null;
  } catch (error) {
    console.error('Marketplace office conversion error:', error);
    generatedPdf = null;
  }
  const generatedPdfData = generatedPdf || { file_name: null, file_type: null, file_data: null };

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
    if (!requirement) return res.status(404).json({ message: 'Requirement not found.' });
    const formatError = marketplaceValidateSubmittedFormats(submittedFileNames, requirement.formats);
    if (formatError) return res.status(400).json({ message: formatError });
    const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.advocate_user_id === advocateUserId && item.payment_status === 'paid_held');
    if (!payment) return res.status(409).json({ message: 'A held payment is required before submitting draft files.' });
    const previousDrafts = marketplaceMemory.drafts.filter((item) => item.requirement_id === requirementId && item.advocate_user_id === advocateUserId);
    const revisionNumber = previousDrafts.length + 1;
    const revisionLimit = Number(requirement.revision_attempts) || 1;
    if (revisionNumber > revisionLimit + 1) return res.status(400).json({ message: `The revision limit of ${revisionLimit} has been reached.` });
    const createdAt = new Date().toISOString();
     requirement.status = revisionNumber > revisionLimit ? 'full_draft_completed' : revisionNumber > 1 ? 'revision_submitted' : 'draft_in_review';
      marketplaceMemory.drafts.push({ id: marketplaceMemory.nextDraftId++, requirement_id: requirementId, advocate_user_id: advocateUserId, file_name: fileName, file_type: fileType, file_data: fileData, additional_files: additionalFiles, pdf_file_name: generatedPdfData.file_name, pdf_file_type: generatedPdfData.file_type, pdf_file_data: generatedPdfData.file_data, revision_number: revisionNumber, created_at: createdAt });
      payment.revision_requested_at = null;
    const draftLabel = revisionNumber === 1 ? 'Initial draft completed' : `Revision ${revisionNumber - 1} completed`;
    [requirement.user_id, advocateUserId].forEach((recipientId, index) => marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: requirementId, recipient_user_id: recipientId, type: 'draft_completed', title: draftLabel, message: `${draftLabel} for ${requirement.title}.`, is_read: 0, created_at: createdAt }));
    return res.status(201).json({ message: 'Draft submitted successfully.', revision_number: revisionNumber, revision_limit: revisionLimit, remaining_revisions: revisionLimit - revisionNumber });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query(
      'SELECT user_id, title, revision_attempts, formats FROM marketplace_requirements WHERE id = ?',
      [requirementId]
    );
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
    const formatError = marketplaceValidateSubmittedFormats(submittedFileNames, requirements[0].formats);
    if (formatError) return res.status(400).json({ message: formatError });
    const [payments] = await db.promise().query("SELECT advocate_user_id FROM marketplace_payments WHERE requirement_id = ? AND advocate_user_id = ? AND payment_status = 'paid_held' ORDER BY id DESC LIMIT 1", [requirementId, advocateUserId]);
    if (!payments.length) return res.status(409).json({ message: 'A held payment is required before submitting draft files.' });
    const [draftCountRows] = await db.promise().query('SELECT COUNT(*) AS count FROM marketplace_draft_submissions WHERE requirement_id = ? AND advocate_user_id = ?', [requirementId, advocateUserId]);
    const revisionNumber = Number(draftCountRows[0].count) + 1;
    const revisionLimit = Number(requirements[0].revision_attempts) || 1;
     if (revisionNumber > revisionLimit + 1) return res.status(400).json({ message: `The revision limit of ${revisionLimit} has been reached.` });

      await db.promise().query(
        `INSERT INTO marketplace_draft_submissions (requirement_id, advocate_user_id, file_name, file_type, file_data, pdf_file_name, pdf_file_type, pdf_file_data, additional_files, revision_number)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
         [requirementId, advocateUserId, fileName, fileType, fileData, generatedPdfData.file_name, generatedPdfData.file_type, generatedPdfData.file_data, JSON.stringify(additionalFiles), revisionNumber]
     );
      await db.promise().query('UPDATE marketplace_payments SET revision_requested_at = NULL WHERE requirement_id = ? AND advocate_user_id = ?', [requirementId, advocateUserId]);
     await db.promise().query('UPDATE marketplace_requirements SET status = ? WHERE id = ?', [revisionNumber > revisionLimit ? 'full_draft_completed' : revisionNumber > 1 ? 'revision_submitted' : 'draft_in_review', requirementId]);
     const draftLabel = revisionNumber === 1 ? 'Initial draft completed' : `Revision ${revisionNumber - 1} completed`;
     await createMarketplaceNotifications(
       db,
       [requirements[0].user_id, advocateUserId],
       requirementId,
       'draft_completed',
       draftLabel,
       `${draftLabel} for ${requirements[0].title}.`
     );

    return res.status(201).json({ message: 'Draft submitted successfully.', revision_number: revisionNumber, revision_limit: revisionLimit, remaining_revisions: revisionLimit - revisionNumber });
  } catch (error) {
    console.error('Marketplace draft submission error:', error);
    return res.status(500).json({ message: 'Unable to submit the draft.' });
  }
};

exports.getDraftSubmissions = async (req, res) => {
  const requirementId = Number(req.params.id);
  const userId = Number(req.userId);
  if (!requirementId || !Number.isInteger(userId)) return res.status(400).json({ message: 'A valid requirement is required.' });
  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
    if (!requirement) return res.status(404).json({ message: 'Requirement not found.' });
    const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId);
    const assignedAdvocate = Number(payment?.advocate_user_id);
    const isAssignedAdvocate = assignedAdvocate === userId || marketplaceMemory.drafts.some((item) => item.requirement_id === requirementId && item.advocate_user_id === userId);
     const isCompleted = ['draft_in_review', 'revision_requested', 'revision_submitted', 'full_draft_completed', 'completed', 'awaiting_admin_settlement', 'refund_requested'].includes(requirement.status);
    if (!isAssignedAdvocate && !(Number(requirement.user_id) === userId && isCompleted)) return res.status(403).json({ message: 'Draft files are available only to the assigned advocate while work is in progress.' });
    return res.json(marketplaceMemory.drafts.filter((item) => item.requirement_id === requirementId));
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT user_id, status FROM marketplace_requirements WHERE id = ?', [requirementId]);
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
    const [payments] = await db.promise().query('SELECT advocate_user_id FROM marketplace_payments WHERE requirement_id = ? ORDER BY id DESC LIMIT 1', [requirementId]);
    const isAssignedAdvocate = Number(payments[0]?.advocate_user_id) === userId;
      const isCompleted = ['draft_in_review', 'revision_requested', 'revision_submitted', 'full_draft_completed', 'completed', 'awaiting_admin_settlement', 'refund_requested'].includes(requirements[0].status);
    if (!isAssignedAdvocate && !(Number(requirements[0].user_id) === userId && isCompleted)) return res.status(403).json({ message: 'Draft files are available only to the assigned advocate while work is in progress.' });
     const [drafts] = await db.promise().query('SELECT id, requirement_id, advocate_user_id, file_name, file_type, file_data, pdf_file_name, pdf_file_type, pdf_file_data, additional_files, revision_number, created_at FROM marketplace_draft_submissions WHERE requirement_id = ? ORDER BY revision_number ASC, created_at ASC', [requirementId]);
     drafts.forEach((draft) => { if (typeof draft.additional_files === 'string') { try { draft.additional_files = JSON.parse(draft.additional_files); } catch (error) { draft.additional_files = []; } } });
    return res.json(drafts);
  } catch (error) {
    console.error('Marketplace draft submissions error:', error);
    return res.status(500).json({ message: 'Unable to load draft revisions.' });
  }
};

exports.createWorkflowNotification = async (req, res) => {
  const requirementId = Number(req.params.id);
  const { event, selectedAdvocateId } = req.body || {};
  const selectedAdvocateIds = Array.isArray(req.body?.selectedAdvocateIds)
    ? req.body.selectedAdvocateIds
    : [selectedAdvocateId];
  if (event === 'payment_completed') return res.status(400).json({ message: 'Marketplace payments must be completed through Razorpay verification.' });
  const eventDetails = {
    payment_completed: {
      title: 'Payment Completed',
      message: (name) => `Payment for ${name} has been completed.`,
      recipients: (ownerId) => [ownerId],
    },
    bidding_accepted: {
      title: 'Bidding Accepted',
      message: (name) => `Your bid for ${name} has been accepted.`,
      recipients: (_, advocateIds) => advocateIds,
    },
    started_working: {
      title: 'Work Started',
      message: (name) => `Work has started on your requirement, ${name}.`,
      recipients: (ownerId) => [ownerId],
    },
    draft_in_review: {
      title: 'Draft In Review',
      message: (name) => `The draft for ${name} is now in review.`,
      recipients: (ownerId, advocateIds) => [ownerId, ...advocateIds],
    },
    payment_received: {
      title: 'Payment Received',
      message: (name) => `Payment for ${name} has been received.`,
      recipients: (_, advocateIds) => advocateIds,
    },
  };
  const selectedAdvocates = selectedAdvocateIds.map(Number).filter(Boolean);
  if (!eventDetails[event] || !requirementId) return res.status(400).json({ message: 'A valid workflow event is required.' });
  if (['bidding_accepted', 'payment_received'].includes(event) && !selectedAdvocates.length) return res.status(400).json({ message: 'The selected advocate is required.' });

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
    if (!requirement) return res.status(404).json({ message: 'Requirement not found.' });
    if (event === 'started_working' && !requirement.payment_completed) return res.status(400).json({ message: 'Payment must be completed before work starts.' });
    if (event === 'payment_completed') requirement.payment_completed = true;
    if (event === 'started_working') requirement.work_started = true;
    const details = eventDetails[event];
    details.recipients(requirement.user_id, selectedAdvocates).forEach((recipientId, index) => marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: requirementId, recipient_user_id: recipientId, type: event, title: details.title, message: details.message(requirement.title), is_read: 0, created_at: new Date().toISOString() }));
    return res.status(201).json({ message: 'Workflow notification created.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query(
      'SELECT user_id, title, payment_completed FROM marketplace_requirements WHERE id = ?',
      [requirementId]
    );
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
    if (event === 'started_working' && !requirements[0].payment_completed) return res.status(400).json({ message: 'Payment must be completed before work starts.' });
    if (event === 'payment_completed') await db.promise().query('UPDATE marketplace_requirements SET payment_completed = 1 WHERE id = ?', [requirementId]);
    if (event === 'started_working') await db.promise().query('UPDATE marketplace_requirements SET work_started = 1 WHERE id = ?', [requirementId]);
    const details = eventDetails[event];
    await createMarketplaceNotifications(
      db,
      details.recipients(requirements[0].user_id, selectedAdvocates),
      requirementId,
      event,
      details.title,
      details.message(requirements[0].title)
    );
    return res.status(201).json({ message: 'Workflow notification created.' });
  } catch (error) {
    console.error('Marketplace workflow notification error:', error);
    return res.status(500).json({ message: 'Unable to create the workflow notification.' });
  }
};

exports.requestMarketplaceRevision = async (req, res) => {
  const requirementId = Number(req.params.id);
  const clientUserId = Number(req.userId);
  const reason = String(req.body?.reason || '').trim();
  if (!requirementId || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A valid requirement is required.' });
  if (!reason) return res.status(400).json({ message: 'A reason is required to request a revision.' });
  if (reason.length > 1000) return res.status(400).json({ message: 'The revision reason cannot exceed 1000 characters.' });
  try {
    if (marketplaceUsesMemory()) {
      await expireMarketplaceRevisionRequests(null);
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === clientUserId && item.payment_status === 'paid_held');
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId && item.user_id === clientUserId);
      if (!payment || !requirement) return res.status(404).json({ message: 'Held marketplace payment not found for this client.' });
      const revisionLimit = Number(requirement.revision_attempts) || 1;
      const pending = marketplaceMemory.revisionRequests.find((item) => item.requirement_id === requirementId && item.status === 'pending');
      if (pending) return res.status(409).json({ message: 'A revision request is already awaiting the advocate\'s decision.' });
      if (payment.revision_count >= revisionLimit) return res.status(400).json({ message: `The ${revisionLimit} included revision${revisionLimit === 1 ? '' : 's'} have already been used.` });
      const submittedDraftCount = marketplaceMemory.drafts.filter((item) => item.requirement_id === requirementId && item.advocate_user_id === payment.advocate_user_id).length;
      if (submittedDraftCount <= payment.revision_count) return res.status(409).json({ message: `Revision ${payment.revision_count} must be submitted by the advocate before requesting the next revision.` });
      const requestedAt = new Date();
      const request = { id: marketplaceMemory.nextRevisionRequestId++, requirement_id: requirementId, payment_id: payment.id, client_user_id: clientUserId, advocate_user_id: payment.advocate_user_id, revision_number: payment.revision_count + 1, reason, status: 'pending', requested_at: requestedAt.toISOString(), deadline_at: new Date(requestedAt.getTime() + 86400000).toISOString(), decided_at: null, decision_reason: null, refund_amount: 0, marketplace_fee: 0, refund_status: null, created_at: requestedAt.toISOString(), updated_at: requestedAt.toISOString() };
      marketplaceMemory.revisionRequests.push(request);
      payment.revision_count = request.revision_number;
      payment.revision_requested_at = request.requested_at;
      requirement.status = 'revision_requested';
      const metadata = marketplaceRevisionMetadata(request);
       const message = `The client requested revision ${request.revision_number} for ${requirement.title}. Reason: ${reason}. Please decide by ${request.deadline_at}.`;
       [payment.advocate_user_id, clientUserId].forEach((recipientId, index) => marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: requirementId, recipient_user_id: recipientId, type: 'revision_requested', title: `Revision ${request.revision_number} Requested`, message, metadata, is_read: 0, created_at: request.requested_at }));
       marketplaceMemory.messages.push({ id: marketplaceMemory.nextMessageId++, requirement_id: requirementId, sender_user_id: clientUserId, message, status: 'waiting', created_at: request.requested_at });
      await Promise.all([sendMarketplaceCancellationEmail(process.env.DEMO_ADVOCATE_LOGIN_EMAIL, `Revision ${request.revision_number} requested for Order #${requirementId}`, message), sendMarketplaceCancellationEmail(req.email || process.env.DEMO_LOGIN_EMAIL, `Revision ${request.revision_number} requested for Order #${requirementId}`, message)]);
      return res.status(201).json({ ...request, revision_limit: revisionLimit, remaining_revisions: revisionLimit - request.revision_number });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    await expireMarketplaceRevisionRequests(db);
    const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? AND payment_status = \'paid_held\' ORDER BY id DESC LIMIT 1', [requirementId, clientUserId]);
    if (!payments.length) return res.status(404).json({ message: 'Held marketplace payment not found.' });
    const payment = payments[0];
    const [requirements] = await db.promise().query('SELECT revision_attempts, user_id, title FROM marketplace_requirements WHERE id = ? AND user_id = ?', [requirementId, clientUserId]);
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found for this client.' });
    const revisionLimit = Number(requirements[0]?.revision_attempts) || 1;
    const [pendingRequests] = await db.promise().query("SELECT id FROM marketplace_revision_requests WHERE requirement_id = ? AND status = 'pending' LIMIT 1", [requirementId]);
    if (pendingRequests.length) return res.status(409).json({ message: 'A revision request is already awaiting the advocate\'s decision.' });
    if (payment.revision_count >= revisionLimit) return res.status(400).json({ message: `The ${revisionLimit} included revision${revisionLimit === 1 ? '' : 's'} have already been used.` });
     const [draftCounts] = await db.promise().query('SELECT COUNT(*) AS count FROM marketplace_draft_submissions WHERE requirement_id = ? AND advocate_user_id = ?', [requirementId, payment.advocate_user_id]);
     if (Number(draftCounts[0]?.count || 0) <= Number(payment.revision_count || 0)) return res.status(409).json({ message: `Revision ${Number(payment.revision_count || 0)} must be submitted by the advocate before requesting the next revision.` });
    const nextRevision = payment.revision_count + 1;
    const requestedAt = new Date();
    const deadlineAt = new Date(requestedAt.getTime() + 86400000);
    const [requestResult] = await db.promise().query('INSERT INTO marketplace_revision_requests (requirement_id, payment_id, client_user_id, advocate_user_id, revision_number, reason, requested_at, deadline_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [requirementId, payment.id, clientUserId, payment.advocate_user_id, nextRevision, reason, requestedAt, deadlineAt]);
    const request = { id: requestResult.insertId, requirement_id: requirementId, payment_id: payment.id, client_user_id: clientUserId, advocate_user_id: payment.advocate_user_id, revision_number: nextRevision, reason, status: 'pending', requested_at: requestedAt.toISOString(), deadline_at: deadlineAt.toISOString() };
    await db.promise().query('UPDATE marketplace_payments SET revision_count = ?, revision_requested_at = ? WHERE id = ?', [nextRevision, requestedAt, payment.id]);
    await db.promise().query('UPDATE marketplace_requirements SET status = \'revision_requested\' WHERE id = ?', [requirementId]);
    const metadata = marketplaceRevisionMetadata(request);
     const revisionMessage = `The client requested revision ${nextRevision} for ${requirements[0].title}. Reason: ${reason}. Please decide by ${deadlineAt.toISOString()}.`;
     await createMarketplaceNotifications(db, [payment.advocate_user_id, clientUserId], requirementId, 'revision_requested', `Revision ${nextRevision} Requested`, revisionMessage, metadata);
     await db.promise().query('INSERT INTO marketplace_messages (requirement_id, sender_user_id, message, status) VALUES (?, ?, ?, \'waiting\')', [requirementId, clientUserId, revisionMessage]);
      try {
          const [recipients] = await db.promise().query('SELECT id, email FROM chatsignup WHERE id IN (?, ?)', [payment.advocate_user_id, clientUserId]);
          const emails = new Map(recipients.map((recipient) => [Number(recipient.id), recipient.email]));
          await Promise.all([sendMarketplaceCancellationEmail(emails.get(payment.advocate_user_id) || process.env.DEMO_ADVOCATE_LOGIN_EMAIL, `Revision ${nextRevision} requested for Order #${requirementId}`, revisionMessage), sendMarketplaceCancellationEmail(emails.get(clientUserId) || req.email || process.env.DEMO_LOGIN_EMAIL, `Revision ${nextRevision} requested for Order #${requirementId}`, revisionMessage)]);
      } catch (emailError) {
        console.error('Marketplace revision email error:', emailError.message);
      }
    return res.status(201).json({ ...request, revision_limit: revisionLimit, remaining_revisions: revisionLimit - nextRevision });
  } catch (error) {
    console.error('Marketplace revision error:', error);
    return res.status(500).json({ message: 'Unable to request a revision.' });
  }
};

exports.decideMarketplaceRevision = async (req, res) => {
  const requirementId = Number(req.params.id);
  const requestId = Number(req.params.requestId);
  const advocateUserId = Number(req.userId);
  const decision = String(req.body?.decision || '').trim().toLowerCase();
  const decisionReason = String(req.body?.reason || '').trim();
  if (!requirementId || !requestId || !Number.isInteger(advocateUserId) || !['accepted', 'rejected'].includes(decision)) return res.status(400).json({ message: "Decision must be either 'accepted' or 'rejected'." });
  if (decision === 'rejected' && !decisionReason) return res.status(400).json({ message: 'A reason is required when rejecting a revision request.' });
  if (decisionReason.length > 1000) return res.status(400).json({ message: 'The decision reason cannot exceed 1000 characters.' });
  try {
    if (marketplaceUsesMemory()) {
      await expireMarketplaceRevisionRequests(null);
      const request = marketplaceMemory.revisionRequests.find((item) => item.id === requestId && item.requirement_id === requirementId && item.advocate_user_id === advocateUserId);
      if (!request) return res.status(404).json({ message: 'Revision request not found for this advocate.' });
      if (request.status !== 'pending') return res.status(409).json({ message: `This revision request is already ${request.status}.` });
      if (new Date(request.deadline_at) <= new Date()) return res.status(409).json({ message: 'This revision request has expired.' });
      const payment = marketplaceMemory.payments.find((item) => item.id === request.payment_id);
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
      if (!payment || !requirement || payment.payment_status !== 'paid_held') return res.status(409).json({ message: 'The held payment for this revision is no longer available.' });
      const now = new Date().toISOString();
      request.status = decision;
      request.decided_at = now;
      request.decision_reason = decisionReason || null;
      if (decision === 'accepted') requirement.status = 'revision_accepted';
      const metadata = marketplaceRevisionMetadata(request);
      let clientMessage;
      if (decision === 'rejected') {
        const gross = Number(payment.gross_amount || 0);
        const refundAmount = Math.round(gross * 0.9 * 100) / 100;
        const fee = Math.round(gross * 0.1 * 100) / 100;
        const existing = marketplaceMemory.refunds.find((item) => item.requirement_id === requirementId && ['requested', 'processing', 'processed'].includes(item.status));
        if (existing) return res.status(409).json({ message: 'A refund request already exists for this order.' });
        request.refund_amount = refundAmount; request.marketplace_fee = fee; request.refund_status = 'pending';
        payment.payment_status = 'cancelled_refund_pending'; payment.refund_amount = refundAmount; payment.advocate_payout_amount = 0; requirement.status = 'cancelled_refund_pending';
        marketplaceMemory.refunds.push({ id: marketplaceMemory.nextRefundId++, requirement_id: requirementId, payment_id: payment.id, requester_user_id: request.client_user_id, advocate_user_id: advocateUserId, reason: `Revision request rejected: ${decisionReason}`, status: 'requested', refund_status: 'pending', refund_amount: refundAmount, marketplace_fee: fee, created_at: now });
        clientMessage = `The advocate rejected revision ${request.revision_number}. Your order is cancelled and a 90% refund of ₹${refundAmount.toFixed(2)} is pending.`;
      } else clientMessage = `The advocate accepted revision ${request.revision_number} for ${requirement.title}.`;
      const advocateMessage = decision === 'rejected' ? `You rejected revision ${request.revision_number} for Order #${requirementId}.` : `You accepted revision ${request.revision_number} for Order #${requirementId}. Please submit it within the order workflow.`;
      [request.client_user_id, advocateUserId].forEach((recipientId, index) => marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: requirementId, recipient_user_id: recipientId, type: decision === 'rejected' ? 'revision_rejected' : 'revision_accepted', title: decision === 'rejected' ? 'Revision rejected' : 'Revision accepted', message: recipientId === request.client_user_id ? clientMessage : advocateMessage, metadata, is_read: 0, created_at: now }));
      await Promise.all([sendMarketplaceCancellationEmail(req.email || process.env.DEMO_LOGIN_EMAIL, `Revision ${decision} for Order #${requirementId}`, clientMessage), sendMarketplaceCancellationEmail(process.env.DEMO_ADVOCATE_LOGIN_EMAIL, `Revision ${decision} for Order #${requirementId}`, advocateMessage)]);
      return res.status(201).json({ ...request, refund_amount: request.refund_amount || 0, marketplace_fee: request.marketplace_fee || 0, message: decision === 'rejected' ? 'Revision rejected. The order is cancelled and refund processing is pending.' : 'Revision accepted.' });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    await expireMarketplaceRevisionRequests(db);
     let [requests] = await db.promise().query('SELECT rr.*, p.gross_amount, p.payment_status, p.razorpay_payment_id, r.title FROM marketplace_revision_requests rr INNER JOIN marketplace_payments p ON p.id = rr.payment_id INNER JOIN marketplace_requirements r ON r.id = rr.requirement_id WHERE rr.id = ? AND rr.requirement_id = ? AND rr.advocate_user_id = ? LIMIT 1', [requestId, requirementId, advocateUserId]);
     if (!requests.length) {
       const [fallbackPayments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND advocate_user_id = ? AND payment_status = \'paid_held\' ORDER BY id DESC LIMIT 1', [requirementId, advocateUserId]);
       const [fallbackRequirements] = await db.promise().query('SELECT title, status FROM marketplace_requirements WHERE id = ? LIMIT 1', [requirementId]);
       if (!fallbackPayments.length || !fallbackRequirements.length || fallbackRequirements[0].status !== 'revision_requested') return res.status(404).json({ message: 'Revision request not found for this advocate.' });
       const requestedAt = fallbackPayments[0].revision_requested_at || new Date();
       const deadlineAt = new Date(new Date(requestedAt).getTime() + 86400000);
       const [createdRequest] = await db.promise().query('INSERT INTO marketplace_revision_requests (requirement_id, payment_id, client_user_id, advocate_user_id, revision_number, reason, requested_at, deadline_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)', [requirementId, fallbackPayments[0].id, fallbackPayments[0].client_user_id, advocateUserId, Number(fallbackPayments[0].revision_count || 1), 'Revision requested through marketplace notification.', requestedAt, deadlineAt]);
       [requests] = await db.promise().query('SELECT rr.*, p.gross_amount, p.payment_status, p.razorpay_payment_id, r.title FROM marketplace_revision_requests rr INNER JOIN marketplace_payments p ON p.id = rr.payment_id INNER JOIN marketplace_requirements r ON r.id = rr.requirement_id WHERE rr.id = ? LIMIT 1', [createdRequest.insertId]);
     }
     const request = requests[0];
    if (request.status !== 'pending') return res.status(409).json({ message: `This revision request is already ${request.status}.` });
    if (new Date(request.deadline_at) <= new Date()) return res.status(409).json({ message: 'This revision request has expired.' });
    if (request.payment_status !== 'paid_held') return res.status(409).json({ message: 'The held payment for this revision is no longer available.' });
    const now = new Date();
    const metadata = marketplaceRevisionMetadata({ ...request, status: decision });
    let existingRefunds = [];
    if (decision === 'rejected') {
      [existingRefunds] = await db.promise().query("SELECT id FROM marketplace_refund_requests WHERE requirement_id = ? AND status IN ('requested', 'processing', 'processed') LIMIT 1", [requirementId]);
      if (existingRefunds.length) return res.status(409).json({ message: 'A refund request already exists for this order.' });
    }
    await db.promise().query('UPDATE marketplace_revision_requests SET status = ?, decided_at = ?, decision_reason = ?, refund_status = ? WHERE id = ? AND status = \'pending\'', [decision, now, decisionReason || null, decision === 'rejected' ? 'pending' : null, requestId]);
    if (decision === 'accepted') {
      await db.promise().query("UPDATE marketplace_requirements SET status = 'revision_accepted' WHERE id = ?", [requirementId]);
    } else {
      const gross = Number(request.gross_amount || 0);
      const refundAmount = Math.round(gross * 0.9 * 100) / 100;
      const fee = Math.round(gross * 0.1 * 100) / 100;
      await db.promise().query('UPDATE marketplace_revision_requests SET refund_amount = ?, marketplace_fee = ? WHERE id = ?', [refundAmount, fee, requestId]);
      await db.promise().query('UPDATE marketplace_payments SET payment_status = \'cancelled_refund_pending\', refund_amount = ?, commission_amount = ?, advocate_payout_amount = 0, transfer_status = \'not_ready\' WHERE id = ?', [refundAmount, fee, request.payment_id]);
      await db.promise().query("UPDATE marketplace_requirements SET status = 'cancelled_refund_pending' WHERE id = ?", [requirementId]);
      await db.promise().query('INSERT INTO marketplace_refund_requests (requirement_id, payment_id, requester_user_id, advocate_user_id, reason, comments, status, refund_amount, marketplace_fee, refund_status) VALUES (?, ?, ?, ?, ?, ?, \'requested\', ?, ?, \'pending\')', [requirementId, request.payment_id, request.client_user_id, advocateUserId, `Revision request rejected: ${decisionReason}`, JSON.stringify({ revision_request_id: requestId }), refundAmount, fee]);
    }
    const clientMessage = decision === 'rejected' ? `The advocate rejected revision ${request.revision_number}. Your order is cancelled and a 90% refund is pending.` : `The advocate accepted revision ${request.revision_number} for ${request.title}.`;
    const advocateMessage = decision === 'rejected' ? `You rejected revision ${request.revision_number} for Order #${requirementId}.` : `You accepted revision ${request.revision_number} for Order #${requirementId}.`;
    await createMarketplaceNotifications(db, [request.client_user_id, advocateUserId], requirementId, decision === 'rejected' ? 'revision_rejected' : 'revision_accepted', decision === 'rejected' ? 'Revision rejected' : 'Revision accepted', clientMessage, metadata);
    try {
      const [users] = await db.promise().query('SELECT id, email FROM chatsignup WHERE id IN (?, ?)', [request.client_user_id, advocateUserId]);
      const emails = new Map(users.map((user) => [Number(user.id), user.email]));
      await Promise.all([sendMarketplaceCancellationEmail(emails.get(request.client_user_id), `Revision ${decision} for Order #${requirementId}`, clientMessage), sendMarketplaceCancellationEmail(emails.get(advocateUserId), `Revision ${decision} for Order #${requirementId}`, advocateMessage)]);
    } catch (emailError) { console.error('Marketplace revision decision email error:', emailError.message); }
    return res.status(201).json({ ...request, status: decision, decided_at: now.toISOString(), decision_reason: decisionReason || null, refund_amount: decision === 'rejected' ? Math.round(Number(request.gross_amount) * 0.9 * 100) / 100 : 0, marketplace_fee: decision === 'rejected' ? Math.round(Number(request.gross_amount) * 0.1 * 100) / 100 : 0, message: decision === 'rejected' ? 'Revision rejected. The order is cancelled and refund processing is pending.' : 'Revision accepted.' });
  } catch (error) {
    console.error('Marketplace revision decision error:', error);
    return res.status(500).json({ message: 'Unable to decide the revision request.' });
  }
};

exports.cancelMarketplaceOrder = async (req, res) => {
  const requirementId = Number(req.params.id);
  const clientUserId = Number(req.userId);
  if (!Number.isInteger(requirementId) || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A valid requirement is required.' });
  try {
    if (marketplaceUsesMemory()) {
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === clientUserId);
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
      if (!payment || !requirement) return res.status(404).json({ message: 'Order payment not found.' });
      if (!payment.revision_count || !payment.revision_requested_at || Date.now() - new Date(payment.revision_requested_at).getTime() < 24 * 60 * 60 * 1000) return res.status(409).json({ message: 'Cancellation is available 24 hours after an unanswered revision request.' });
      if (['cancelled_refund_pending', 'cancelled_refunded'].includes(requirement.status)) return res.status(409).json({ message: 'This order has already been cancelled.' });
      const refund = marketplaceMemory.refunds.find((item) => item.requirement_id === requirementId && ['requested', 'processing', 'processed'].includes(item.status));
      if (refund) return res.status(409).json({ message: 'A refund request already exists for this order.' });
      const refundAmount = Number(payment.gross_amount || 0) * 0.9;
      const now = new Date().toISOString();
      payment.payment_status = 'cancelled_refund_pending';
      payment.refund_amount = refundAmount;
      payment.advocate_payout_amount = 0;
      requirement.status = 'cancelled_refund_pending';
      marketplaceMemory.refunds.push({ id: marketplaceMemory.nextRefundId++, requirement_id: requirementId, requester_user_id: clientUserId, advocate_user_id: payment.advocate_user_id, reason: 'Advocate did not respond to revision request within 24 hours.', status: 'requested', refund_amount: refundAmount, marketplace_fee: Number(payment.gross_amount || 0) * 0.1, created_at: now });
      marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: clientUserId, type: 'order_cancelled', title: 'Order cancelled', message: 'Your order has been cancelled successfully. Your refund request has been forwarded to the admin for processing.', is_read: 0, created_at: now });
      marketplaceMemory.notifications.push({ id: Date.now() + 1, requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'order_cancelled', title: 'Order cancelled by client', message: `The client has cancelled Order #${requirementId} because you did not respond to the revision request within 24 hours.`, is_read: 0, created_at: now });
      marketplaceMemory.notifications.push({ id: Date.now() + 2, requirement_id: requirementId, recipient_user_id: marketplaceAdminNotificationUserId, type: 'refund_requested', title: 'Cancellation refund requires processing', message: `Order #${requirementId} was cancelled and requires a 90% client refund.`, is_read: 0, created_at: now });
      await Promise.all([
        sendMarketplaceCancellationEmail(process.env.DEMO_ADVOCATE_LOGIN_EMAIL, `High priority: Order #${requirementId} cancelled`, `The client has cancelled Order #${requirementId} because you did not respond to the revision request within 24 hours.`),
        sendMarketplaceCancellationEmail(process.env.DEMO_LOGIN_EMAIL, `Order #${requirementId} cancelled`, 'Your order has been cancelled successfully. Your refund request has been forwarded to the admin for processing.'),
        sendMarketplaceCancellationEmail(process.env.DEMO_ADMIN_NOTIFICATION_EMAIL, `Refund required for cancelled Order #${requirementId}`, `Order #${requirementId} was cancelled and requires a 90% client refund.`),
      ]);
      return res.status(201).json({ status: requirement.status, refund_amount: refundAmount, message: 'Order cancelled successfully. Refund processing is pending.' });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? ORDER BY id DESC LIMIT 1', [requirementId, clientUserId]);
    if (!payments.length) return res.status(404).json({ message: 'Order payment not found.' });
     const payment = payments[0];
     if (!payment.revision_count || !payment.revision_requested_at || Date.now() - new Date(payment.revision_requested_at).getTime() < 24 * 60 * 60 * 1000) return res.status(409).json({ message: 'Cancellation is available 24 hours after an unanswered revision request.' });
     const [submittedAfterRequest] = await db.promise().query(
       'SELECT id FROM marketplace_draft_submissions WHERE requirement_id = ? AND advocate_user_id = ? AND created_at > ? LIMIT 1',
       [requirementId, payment.advocate_user_id, payment.revision_requested_at]
     );
     if (submittedAfterRequest.length) return res.status(409).json({ message: 'The advocate has submitted the requested revision. Please review it before cancelling.' });
    if (['cancelled_refund_pending', 'cancelled_refunded'].includes(payment.payment_status)) return res.status(409).json({ message: 'This order has already been cancelled.' });
    const [existingRefunds] = await db.promise().query('SELECT id FROM marketplace_refund_requests WHERE requirement_id = ? AND status IN (\'requested\', \'processing\', \'processed\') LIMIT 1', [requirementId]);
    if (existingRefunds.length) return res.status(409).json({ message: 'A refund request already exists for this order.' });
    const grossAmount = Number(payment.gross_amount || 0);
      const refundAmount = grossAmount * 0.9;
      const fee = grossAmount * 0.1;
    await db.promise().query('UPDATE marketplace_payments SET payment_status = ?, refund_amount = ?, advocate_payout_amount = 0, transfer_status = ? WHERE id = ?', ['cancelled_refund_pending', refundAmount, 'not_ready', payment.id]);
    await db.promise().query('UPDATE marketplace_requirements SET status = ? WHERE id = ?', ['cancelled_refund_pending', requirementId]);
    const [refundResult] = await db.promise().query('INSERT INTO marketplace_refund_requests (requirement_id, requester_user_id, advocate_user_id, reason, comments, status) VALUES (?, ?, ?, ?, ?, ?)', [requirementId, clientUserId, payment.advocate_user_id, 'Advocate did not respond to revision request within 24 hours.', JSON.stringify({ refund_amount: refundAmount, marketplace_fee: fee }), 'requested']);
    const clientMessage = 'Your order has been cancelled successfully. Your refund request has been forwarded to the admin for processing.';
    const advocateMessage = `The client has cancelled Order #${requirementId} because you did not respond to the revision request within 24 hours.`;
    await createMarketplaceNotifications(db, [clientUserId], requirementId, 'order_cancelled', 'Order cancelled', clientMessage);
    await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'order_cancelled', 'Order cancelled by client', advocateMessage);
     await createMarketplaceNotifications(db, [marketplaceAdminNotificationUserId], requirementId, 'refund_requested', 'Cancellation refund requires processing', `Order #${requirementId} was cancelled and requires a 90% client refund.`);
    try {
       const emails = new Map([
         [clientUserId, process.env.DEMO_LOGIN_EMAIL || 'steffi.francis98@gmail.com'],
         [Number(payment.advocate_user_id), process.env.DEMO_ADVOCATE_LOGIN_EMAIL || 'demo.advocate@juristbot.local'],
       ]);
       try {
         const [users] = await db.promise().query('SELECT id, email FROM chatsignup WHERE id IN (?, ?)', [clientUserId, payment.advocate_user_id]);
         users.forEach((user) => emails.set(Number(user.id), user.email));
       } catch (userLookupError) {
         console.warn('Marketplace email recipient lookup unavailable; using configured demo recipients:', userLookupError.message);
       }
      await Promise.all([
        sendMarketplaceCancellationEmail(emails.get(payment.advocate_user_id), `High priority: Order #${requirementId} cancelled`, advocateMessage),
        sendMarketplaceCancellationEmail(emails.get(clientUserId), `Order #${requirementId} cancelled`, clientMessage),
      ]);
       let adminEmails = [process.env.DEMO_ADMIN_NOTIFICATION_EMAIL || 'steffi@neuronestai.in'];
       try {
         const [admins] = await db.promise().query('SELECT email FROM Admins WHERE email IS NOT NULL');
         if (admins.length) adminEmails = admins.map((admin) => admin.email);
       } catch (adminLookupError) {
         console.warn('Marketplace admin email lookup unavailable; using configured demo recipient:', adminLookupError.message);
       }
       await Promise.all(adminEmails.map((email) => sendMarketplaceCancellationEmail(email, `Refund required for cancelled Order #${requirementId}`, `Order #${requirementId} was cancelled. Process a 90% refund of ₹${refundAmount.toFixed(2)} through the admin dashboard.`)));
    } catch (emailError) {
      console.error('Marketplace cancellation notification error:', emailError.message);
    }
    return res.status(201).json({ status: 'cancelled_refund_pending', refund_request_id: refundResult.insertId, refund_amount: refundAmount, message: 'Order cancelled successfully. Refund processing is pending.' });
  } catch (error) {
    console.error('Marketplace cancellation error:', error);
    return res.status(500).json({ message: 'Unable to cancel the order.' });
  }
};

exports.recordMarketplaceClientApproval = async (req, res) => {
  const requirementId = Number(req.params.id);
  const clientUserId = Number(req.userId);
  if (!requirementId || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A valid requirement is required.' });
  try {
    if (marketplaceUsesMemory()) {
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === clientUserId && item.payment_status === 'paid_held');
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
       if (!payment || !requirement) return res.status(404).json({ message: 'Held marketplace payment not found.' });
       if (['awaiting_admin_settlement', 'completed'].includes(String(requirement.status || '').toLowerCase())) return res.status(409).json({ message: 'The final draft has already been completed.' });
       requirement.status = 'awaiting_admin_settlement';
       marketplaceMemory.notifications.push({ id: Date.now() + 1, requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'draft_completed', title: 'Final Draft Accepted', message: `The client accepted the final draft for ${requirement.title}.`, is_read: 0, created_at: new Date().toISOString() });
       marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: marketplaceAdminNotificationUserId, type: 'admin_settlement_required', title: 'Final Draft Accepted', message: `Client accepted the final draft for ${requirement.title}. Admin settlement is required.`, is_read: 0, created_at: new Date().toISOString() });
      return res.status(201).json({ status: requirement.status, message: 'Final draft accepted. Admin settlement is pending.' });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT status FROM marketplace_requirements WHERE id = ?', [requirementId]);
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
    if (['awaiting_admin_settlement', 'completed'].includes(String(requirements[0].status || '').toLowerCase())) return res.status(409).json({ message: 'The final draft has already been completed.' });
    const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? AND payment_status = \'paid_held\' ORDER BY id DESC LIMIT 1', [requirementId, clientUserId]);
     if (!payments.length) return res.status(404).json({ message: 'Held marketplace payment not found.' });
     await db.promise().query('UPDATE marketplace_requirements SET status = \'awaiting_admin_settlement\' WHERE id = ?', [requirementId]);
     await createMarketplaceNotifications(db, [payments[0].advocate_user_id], requirementId, 'draft_completed', 'Final Draft Accepted', 'The client accepted the final draft. The full draft is now available.');
     await createMarketplaceNotifications(db, [marketplaceAdminNotificationUserId], requirementId, 'admin_settlement_required', 'Final Draft Accepted', 'The client accepted the final draft. Admin settlement is required.');
    return res.status(201).json({ status: 'awaiting_admin_settlement', message: 'Final draft accepted. Admin settlement is pending.' });
  } catch (error) {
    console.error('Marketplace client approval error:', error);
    return res.status(500).json({ message: 'Unable to record client approval.' });
  }
};

function marketplaceRequireAdmin(req, res) {
  if (String(req.role || '').toLowerCase() !== 'admin') {
    res.status(403).json({ message: 'Admin access is required.' });
    return false;
  }
  return true;
}

exports.getAdminMarketplaceUsers = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  try {
    if (marketplaceUsesMemory()) {
      const users = new Map();
      marketplaceMemory.requirements.forEach((requirement) => users.set(Number(requirement.user_id), { id: Number(requirement.user_id), name: requirement.owner_name || 'Marketplace requester', email: null, role: 'Requester', total_drafts: 0, completed_drafts: 0, pending_drafts: 0 }));
      marketplaceMemory.bids.forEach((bid) => { const id = Number(bid.advocate_user_id); const current = users.get(id) || { id, name: bid.advocate_name || 'Marketplace advocate', email: null, role: 'Advocate', total_drafts: 0, completed_drafts: 0, pending_drafts: 0 }; current.role = 'Advocate'; current.name = bid.advocate_name || current.name; users.set(id, current); });
      return res.json([...users.values()]);
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [rows] = await db.promise().query(`
      SELECT r.user_id AS id, CONCAT('Marketplace user #', r.user_id) AS name, NULL AS email, 'Requester' AS role,
        COUNT(DISTINCT r.id) AS total_drafts,
        SUM(CASE WHEN r.status IN ('completed', 'awaiting_admin_settlement') THEN 1 ELSE 0 END) AS completed_drafts,
        SUM(CASE WHEN r.status NOT IN ('completed', 'awaiting_admin_settlement') THEN 1 ELSE 0 END) AS pending_drafts
      FROM marketplace_requirements r
      GROUP BY r.user_id
      UNION ALL
      SELECT b.advocate_user_id AS id, CONCAT('Marketplace user #', b.advocate_user_id) AS name, NULL AS email, 'Advocate' AS role,
        COUNT(DISTINCT b.requirement_id) AS total_drafts,
        SUM(CASE WHEN r.status IN ('completed', 'awaiting_admin_settlement') THEN 1 ELSE 0 END) AS completed_drafts,
        SUM(CASE WHEN r.status NOT IN ('completed', 'awaiting_admin_settlement') THEN 1 ELSE 0 END) AS pending_drafts
      FROM marketplace_bids b
      INNER JOIN marketplace_requirements r ON r.id = b.requirement_id
      GROUP BY b.advocate_user_id
      ORDER BY name`);
    const users = new Map();
    rows.forEach((user) => {
      const id = Number(user.id);
      const normalized = {
        id,
        name: id === 0 ? 'Demo Requester' : id === -1 ? 'Demo Advocate' : user.name,
        email: id === 0 ? (process.env.DEMO_LOGIN_EMAIL || 'steffi.francis98@gmail.com') : id === -1 ? (process.env.DEMO_ADVOCATE_LOGIN_EMAIL || 'demo.advocate@juristbot.local') : user.email,
        role: id === 0 ? 'Requester' : id === -1 ? 'Advocate' : user.role,
        total_drafts: Number(user.total_drafts || 0),
        completed_drafts: Number(user.completed_drafts || 0),
        pending_drafts: Number(user.pending_drafts || 0),
      };
      const existing = users.get(id);
      if (existing) {
        existing.total_drafts += normalized.total_drafts;
        existing.completed_drafts += normalized.completed_drafts;
        existing.pending_drafts += normalized.pending_drafts;
      } else users.set(id, normalized);
    });
    return res.json([...users.values()].sort((first, second) => first.name.localeCompare(second.name)));
  } catch (error) {
    console.error('Admin Marketplace users error:', error);
    return res.status(500).json({ message: 'Unable to load Marketplace users.' });
  }
};

exports.getAdminMarketplaceRequirements = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  try {
    if (marketplaceUsesMemory()) return res.json(marketplaceMemory.requirements.map((requirement) => ({ ...requirement, requester_name: requirement.owner_name || `Marketplace user #${requirement.user_id}`, bid_count: marketplaceMemory.bids.filter((bid) => bid.requirement_id === requirement.id).length })));
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [rows] = await db.promise().query(`
      SELECT r.id, r.title, r.user_id, r.status, r.required_by, r.delivery_time,
        r.payment_completed, r.work_started, r.created_at,
        (SELECT COUNT(*) FROM marketplace_bids b WHERE b.requirement_id = r.id) AS bid_count,
        (SELECT b.amount FROM marketplace_bids b WHERE b.requirement_id = r.id AND b.status = 'accepted' ORDER BY b.id DESC LIMIT 1) AS accepted_amount,
         (SELECT p.razorpay_payment_id FROM marketplace_payments p WHERE p.requirement_id = r.id ORDER BY p.id DESC LIMIT 1) AS payment_id,
         COALESCE(u.username, CONCAT('Marketplace user #', r.user_id)) AS requester_name
       FROM marketplace_requirements r LEFT JOIN chatsignup u ON u.id = r.user_id ORDER BY r.created_at DESC`);
     return res.json(rows.map((row) => ({ ...row, bid_count: Number(row.bid_count || 0), accepted_amount: row.accepted_amount == null ? null : Number(row.accepted_amount) })));
  } catch (error) {
    console.error('Admin Marketplace requirements error:', error);
    return res.status(500).json({ message: 'Unable to load Marketplace draft posts.' });
  }
};

exports.getAdminMarketplaceWorkers = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  try {
    if (marketplaceUsesMemory()) return res.json(marketplaceMemory.bids.map((bid) => { const requirement = marketplaceMemory.requirements.find((item) => item.id === bid.requirement_id); const payment = marketplaceMemory.payments.find((item) => item.requirement_id === bid.requirement_id && item.advocate_user_id === bid.advocate_user_id); return { id: bid.id, title: requirement?.title || 'Marketplace draft', worker_name: bid.advocate_name || (bid.advocate_user_id === -1 ? 'Demo Advocate' : `Marketplace user #${bid.advocate_user_id}`), worker_id: bid.advocate_user_id, payout_amount: payment?.advocate_payout_amount || bid.amount || 0, payment_id: payment?.razorpay_payment_id || null, status: payment?.payment_status || bid.status || 'pending', created_at: bid.created_at }; }));
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [rows] = await db.promise().query(`
      SELECT b.id, r.title, b.advocate_user_id AS worker_id,
        b.amount AS payout_amount, b.status, b.created_at,
        p.advocate_payout_amount, p.razorpay_payment_id AS payment_id, p.payment_status,
        COALESCE(a.username, CONCAT('Marketplace user #', b.advocate_user_id)) AS worker_name
      FROM marketplace_bids b INNER JOIN marketplace_requirements r ON r.id = b.requirement_id
      LEFT JOIN marketplace_payments p ON p.requirement_id = b.requirement_id AND p.advocate_user_id = b.advocate_user_id
      LEFT JOIN chatsignup a ON a.id = b.advocate_user_id
      ORDER BY b.created_at DESC`);
     return res.json(rows.map((row) => ({ ...row, payout_amount: Number(row.advocate_payout_amount || row.payout_amount || 0), status: row.payment_status || row.status || 'pending' })));
  } catch (error) {
    console.error('Admin Marketplace workers error:', error);
    return res.status(500).json({ message: 'Unable to load Marketplace workers.' });
  }
};

exports.getAdminMarketplaceTransactions = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  try {
      if (marketplaceUsesMemory()) return res.json(marketplaceMemory.payments.map((payment) => { const requirement = marketplaceMemory.requirements.find((item) => item.id === payment.requirement_id); const bid = marketplaceMemory.bids.find((item) => item.id === payment.bid_id); return { id: payment.id, requirement_id: payment.requirement_id, date: payment.created_at, legal_service: requirement?.title || 'Marketplace draft', requester_name: requirement?.owner_name || `Marketplace user #${payment.client_user_id}`, advocate_name: bid?.advocate_name || (payment.advocate_user_id === -1 ? 'Demo Advocate' : `Marketplace user #${payment.advocate_user_id}`), revision: requirement?.revision_attempts || 0, amount: Number(payment.gross_amount || 0), payment_id: payment.razorpay_payment_id || payment.razorpay_order_id, status: payment.payment_status || 'pending', payment_method: 'Marketplace payment' }; }));
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [rows] = await db.promise().query(`
       SELECT p.id, p.requirement_id, p.created_at AS date, r.title AS legal_service,
        r.user_id AS requester_id, p.advocate_user_id, r.revision_attempts AS revision,
       p.gross_amount AS amount, p.razorpay_payment_id AS payment_id,
       p.razorpay_order_id AS order_id, p.payment_status AS status,
       p.transfer_status, p.razorpay_refund_id, p.advocate_payout_amount,
       COALESCE(requester.username, CONCAT('Marketplace user #', r.user_id)) AS requester_name,
       COALESCE(advocate.username, CONCAT('Marketplace user #', p.advocate_user_id)) AS advocate_name
      FROM marketplace_payments p INNER JOIN marketplace_requirements r ON r.id = p.requirement_id
      LEFT JOIN chatsignup requester ON requester.id = r.user_id
      LEFT JOIN chatsignup advocate ON advocate.id = p.advocate_user_id
      ORDER BY p.created_at DESC`);
     return res.json(rows.map((row) => ({ ...row, amount: Number(row.amount || 0), revision: Number(row.revision || 0), status: row.status || 'pending', payment_method: 'Marketplace payment' })));
  } catch (error) {
    console.error('Admin Marketplace transactions error:', error);
    return res.status(500).json({ message: 'Unable to load Marketplace transactions.' });
  }
};

exports.getAdminAdvocateDrafts = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  const advocateId = Number(req.params.advocateId);
  const view = req.query.view === 'posts' ? 'posts' : 'working';
  if (!Number.isInteger(advocateId)) return res.status(400).json({ message: 'A valid advocate is required.' });
  try {
    if (marketplaceUsesMemory()) {
       const requirements = marketplaceMemory.requirements.filter((requirement) => view === 'posts'
         ? Number(requirement.user_id) === advocateId
        : marketplaceMemory.bids.some((bid) => Number(bid.requirement_id) === Number(requirement.id) && Number(bid.advocate_user_id) === advocateId)
          && marketplaceMemory.payments.some((payment) => Number(payment.requirement_id) === Number(requirement.id) && Number(payment.advocate_user_id) === advocateId && ['paid_held', 'completed', 'partially_refunded'].includes(payment.payment_status)));
      return res.json(requirements.map((requirement) => {
        const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirement.id && ['paid_held', 'completed', 'partially_refunded'].includes(item.payment_status));
        const workerBid = marketplaceMemory.bids.find((item) => item.requirement_id === requirement.id && Number(item.advocate_user_id) === Number(payment?.advocate_user_id));
        return { ...requirement, requester_name: requirement.owner_name || `Marketplace user #${requirement.user_id}`, worker_name: workerBid?.advocate_name || (payment?.advocate_user_id ? `Marketplace user #${payment.advocate_user_id}` : null), worker_id: payment?.advocate_user_id || null, advocate_user_id: advocateId, draft_count: marketplaceMemory.drafts.filter((draft) => draft.requirement_id === requirement.id).length, payment_amount: payment?.gross_amount || marketplaceMemory.bids.find((bid) => bid.requirement_id === requirement.id && bid.advocate_user_id === advocateId)?.amount || 0 };
      }));
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    const query = view === 'posts'
       ? `SELECT DISTINCT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.status, r.created_at,
           COALESCE(client.username, CONCAT('Marketplace user #', r.user_id)) AS requester_name,
           p.advocate_user_id AS worker_id, COALESCE(worker.username, CASE WHEN p.advocate_user_id = -1 THEN 'Demo Advocate' ELSE NULL END) AS worker_name,
           NULL AS advocate_user_id, 0 AS payment_amount,
           (SELECT COUNT(*) FROM marketplace_draft_submissions d WHERE d.requirement_id = r.id) AS draft_count
         FROM marketplace_requirements r
         LEFT JOIN chatsignup client ON client.id = r.user_id
         LEFT JOIN marketplace_payments p ON p.requirement_id = r.id AND p.payment_status IN ('paid_held', 'completed', 'partially_refunded')
         LEFT JOIN chatsignup worker ON worker.id = p.advocate_user_id
         WHERE r.user_id = ? ORDER BY r.created_at DESC`
       : `SELECT DISTINCT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.revision_attempts, r.status, r.created_at,
           COALESCE(client.username, CONCAT('Marketplace user #', r.user_id)) AS requester_name,
           b.advocate_user_id, COALESCE(p.gross_amount, b.amount, 0) AS payment_amount,
           (SELECT COUNT(*) FROM marketplace_draft_submissions d WHERE d.requirement_id = r.id) AS draft_count
         FROM marketplace_requirements r LEFT JOIN chatsignup client ON client.id = r.user_id INNER JOIN marketplace_bids b ON b.requirement_id = r.id AND b.advocate_user_id = ?
         LEFT JOIN marketplace_payments p ON p.requirement_id = r.id AND p.advocate_user_id = ?
         WHERE p.payment_status IN ('paid_held', 'completed', 'partially_refunded') ORDER BY r.created_at DESC`;
    const [rows] = await db.promise().query(query, view === 'posts' ? [advocateId] : [advocateId, advocateId]);
    return res.json(rows);
  } catch (error) {
    console.error('Admin advocate drafts error:', error);
    return res.status(500).json({ message: 'Unable to load advocate drafts.' });
  }
};

exports.getAdminMarketplaceSettlements = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  try {
    if (marketplaceUsesMemory()) {
       return res.json(marketplaceMemory.payments.filter((payment) => ['paid_held', 'cancelled_refund_pending'].includes(payment.payment_status)).map((payment) => { const requirement = marketplaceMemory.requirements.find((item) => item.id === payment.requirement_id); const bid = marketplaceMemory.bids.find((item) => item.id === payment.bid_id); return { ...payment, advocate_name: bid?.advocate_name || null, requirement, requirement_status: requirement?.status || null, settlement_ready: ['full_draft_completed', 'awaiting_admin_settlement'].includes(requirement?.status), refund_request: marketplaceMemory.refunds.filter((item) => item.requirement_id === payment.requirement_id && item.status === 'requested').slice(-1)[0] || null }; }));
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
       const [rows] = await db.promise().query(`SELECT p.*, r.title, r.status AS requirement_status,
         COALESCE(a.username, CONCAT('Marketplace user #', p.advocate_user_id)) AS advocate_name,
         CASE WHEN r.status IN ('full_draft_completed', 'awaiting_admin_settlement') THEN 1 ELSE 0 END AS settlement_ready,
         rr.id AS refund_request_id, rr.reason AS refund_reason, rr.comments AS refund_comments, rr.status AS refund_status
         FROM marketplace_payments p INNER JOIN marketplace_requirements r ON r.id = p.requirement_id
         LEFT JOIN chatsignup a ON a.id = p.advocate_user_id
        LEFT JOIN marketplace_refund_requests rr ON rr.id = (SELECT MAX(id) FROM marketplace_refund_requests WHERE requirement_id = p.requirement_id AND status = 'requested')
        WHERE p.payment_status IN ('paid_held', 'cancelled_refund_pending') ORDER BY p.created_at DESC`);
    return res.json(rows);
  } catch (error) {
    console.error('Admin marketplace settlement queue error:', error);
    return res.status(500).json({ message: 'Unable to load settlement queue.' });
  }
};

exports.adminSettleMarketplacePayment = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  const requirementId = Number(req.params.id);
  const action = req.body?.action;
  if (!requirementId || !['release', 'approve_refund', 'reject_refund'].includes(action) || req.body?.confirmed !== true) return res.status(400).json({ message: 'Confirm a valid settlement action.' });
  try {
    const gross = (payment) => Number(payment.gross_amount || 0);
    if (marketplaceUsesMemory()) {
       const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && ['paid_held', 'cancelled_refund_pending'].includes(item.payment_status));
       const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
       if (!payment || !requirement) return res.status(404).json({ message: 'Settlement payment not found.' });
       if (requirement.status === 'cancelled_refund_pending') {
         if (action !== 'approve_refund') return res.status(409).json({ message: 'Cancelled orders only support refund approval.' });
         const refund = marketplaceMemory.refunds.find((item) => item.requirement_id === requirementId && ['requested', 'processing'].includes(item.status));
         if (!refund || payment.payment_status !== 'cancelled_refund_pending') return res.status(409).json({ message: 'This cancellation refund has already been processed.' });
          const refundAmount = gross(payment) * 0.9;
         payment.payment_status = 'cancelled_refunded';
         payment.refund_amount = refundAmount;
          payment.commission_amount = gross(payment) * 0.1;
         payment.advocate_payout_amount = 0;
         payment.released_at = new Date().toISOString();
         refund.status = 'processed';
         refund.refund_amount = refundAmount;
          refund.marketplace_fee = gross(payment) * 0.1;
         requirement.status = 'cancelled_refunded';
         marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.client_user_id, type: 'refund_processed', title: 'Refund completed', message: 'Your cancellation refund has been processed successfully.', is_read: 0, created_at: payment.released_at });
         return res.status(201).json({ payment_status: payment.payment_status, refund_amount: refundAmount, marketplace_fee: refund.marketplace_fee, payout_amount: 0, message: 'Cancellation refund processed.' });
       }
       if (!['full_draft_completed', 'awaiting_admin_settlement'].includes(String(requirement.status || '').toLowerCase())) return res.status(409).json({ message: 'Settlement is available after the final draft is completed.' });
      const refund = marketplaceMemory.refunds.find((item) => item.requirement_id === requirementId && item.status === 'requested');
      if (action === 'approve_refund' && !refund) return res.status(409).json({ message: 'No pending refund request exists.' });
      const payout = action === 'approve_refund' ? gross(payment) * 0.6 : gross(payment) * 0.8;
      payment.payment_status = action === 'approve_refund' ? 'partially_refunded' : 'completed';
      payment.refund_amount = action === 'approve_refund' ? gross(payment) * 0.2 : 0;
      payment.advocate_payout_amount = payout;
       payment.transfer_status = 'not_ready';
       payment.released_at = new Date().toISOString();
       if (refund) refund.status = action === 'approve_refund' ? 'approved' : 'rejected';
       requirement.status = 'completed';
       marketplaceMemory.notifications.push({ id: Date.now() + 1, requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'payment_released', title: action === 'approve_refund' ? 'Refund Processed' : 'Payment Released', message: action === 'approve_refund' ? `A refund was processed for ${requirement.title}. Your payout is ₹${payout.toFixed(2)}.` : `Payment for ${requirement.title} was released. Your payout is ₹${payout.toFixed(2)}.`, is_read: 0, created_at: payment.released_at });
       marketplaceMemory.adminActions.push({ id: marketplaceMemory.nextAdminActionId++, requirement_id: requirementId, payment_id: payment.id, admin_user_id: Number(req.userId), action, amount: payout, created_at: payment.released_at });
      return res.status(201).json({ payment_status: payment.payment_status, payout_amount: payout, refund_amount: payment.refund_amount, message: 'Settlement completed.' });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
      const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND payment_status IN (\'paid_held\', \'cancelled_refund_pending\') ORDER BY id DESC LIMIT 1', [requirementId]);
     if (!payments.length) return res.status(404).json({ message: 'Settlement payment not found.' });
     const payment = payments[0];
     const [requirements] = await db.promise().query('SELECT status FROM marketplace_requirements WHERE id = ?', [requirementId]);
      if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
      if (requirements[0].status === 'cancelled_refund_pending') {
        if (action !== 'approve_refund' || payment.payment_status !== 'cancelled_refund_pending') return res.status(409).json({ message: 'This cancellation refund has already been processed.' });
        const [cancellationRefunds] = await db.promise().query('SELECT * FROM marketplace_refund_requests WHERE requirement_id = ? AND status IN (\'requested\', \'processing\') ORDER BY id DESC LIMIT 1', [requirementId]);
        if (!cancellationRefunds.length) return res.status(409).json({ message: 'No pending cancellation refund exists.' });
        const grossAmount = Number(payment.gross_amount || 0);
         const refundAmount = Number(cancellationRefunds[0].refund_amount || grossAmount * 0.9);
         const marketplaceFee = Number(cancellationRefunds[0].marketplace_fee || grossAmount * 0.1);
        let refundId = null;
        if (marketplaceUsesTestPayment()) refundId = `DEV_REFUND_${Date.now()}`;
        else {
          if (!payment.razorpay_payment_id) return res.status(409).json({ message: 'The verified Razorpay payment transaction is missing.' });
          const razorpay = await getRazorpay();
          refundId = (await razorpay.payments.refund(payment.razorpay_payment_id, { amount: Math.round(refundAmount * 100), notes: { requirement_id: String(requirementId), cancellation: 'true' } })).id;
        }
        await db.promise().query('UPDATE marketplace_payments SET payment_status = ?, refund_amount = ?, commission_amount = ?, advocate_payout_amount = 0, transfer_status = ?, razorpay_refund_id = ?, released_at = NOW() WHERE id = ?', ['cancelled_refunded', refundAmount, marketplaceFee, 'not_ready', refundId, payment.id]);
        await db.promise().query('UPDATE marketplace_requirements SET status = ? WHERE id = ?', ['cancelled_refunded', requirementId]);
        await db.promise().query('UPDATE marketplace_refund_requests SET status = ?, comments = ? WHERE id = ?', ['processed', JSON.stringify({ refund_amount: refundAmount, marketplace_fee: marketplaceFee, razorpay_refund_id: refundId, processed_at: new Date().toISOString() }), cancellationRefunds[0].id]);
        await createMarketplaceNotifications(db, [payment.client_user_id], requirementId, 'refund_processed', 'Refund completed', 'Your cancellation refund has been processed successfully.');
         const clientEmail = Number(payment.client_user_id) === 0 ? process.env.DEMO_LOGIN_EMAIL : null;
         if (clientEmail) await sendMarketplaceCancellationEmail(clientEmail, `Refund completed for Order #${requirementId}`, `Your refund of ₹${refundAmount.toFixed(2)} has been processed successfully. Marketplace fee deducted: ₹${marketplaceFee.toFixed(2)}.`);
        return res.status(201).json({ payment_status: 'cancelled_refunded', refund_amount: refundAmount, marketplace_fee: marketplaceFee, payout_amount: 0, razorpay_refund_id: refundId, message: 'Cancellation refund processed.' });
      }
      if (!['full_draft_completed', 'awaiting_admin_settlement'].includes(String(requirements[0].status || '').toLowerCase())) return res.status(409).json({ message: 'Settlement is available after the final draft is completed.' });
    const [refunds] = await db.promise().query('SELECT * FROM marketplace_refund_requests WHERE requirement_id = ? AND status = \'requested\' ORDER BY id DESC LIMIT 1', [requirementId]);
    if (action === 'approve_refund' && !refunds.length) return res.status(409).json({ message: 'No pending refund request exists.' });
    const payout = action === 'approve_refund' ? Number(payment.gross_amount) * 0.6 : Number(payment.gross_amount) * 0.8;
    if (marketplaceUsesTestPayment()) {
       const paymentStatus = action === 'approve_refund' ? 'partially_refunded' : 'completed';
       const refundAmount = action === 'approve_refund' ? Number(payment.gross_amount) * 0.2 : 0;
       await db.promise().query('UPDATE marketplace_payments SET payment_status = ?, refund_amount = ?, advocate_payout_amount = ?, transfer_status = \'not_ready\', razorpay_refund_id = ?, razorpay_transfer_id = NULL, released_at = NOW() WHERE id = ?', [paymentStatus, refundAmount, payout, action === 'approve_refund' ? `DEV_REFUND_${Date.now()}` : null, payment.id]);
       await db.promise().query('INSERT INTO wallet (user_id, wallet_amount) VALUES (?, ?) ON DUPLICATE KEY UPDATE wallet_amount = wallet_amount + VALUES(wallet_amount)', [payment.advocate_user_id, payout]);
      await db.promise().query('UPDATE marketplace_requirements SET status = \'completed\' WHERE id = ?', [requirementId]);
      if (refunds.length) await db.promise().query('UPDATE marketplace_refund_requests SET status = ? WHERE id = ?', [action === 'approve_refund' ? 'approved' : 'rejected', refunds[0].id]);
       await db.promise().query('INSERT INTO marketplace_admin_actions (requirement_id, payment_id, admin_user_id, action, amount, provider_reference, details) VALUES (?, ?, ?, ?, ?, ?, ?)', [requirementId, payment.id, Number(req.userId), action, payout, null, JSON.stringify({ test_payment: true, refund_amount: refundAmount })]);
      await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'payment_released', action === 'approve_refund' ? 'Refund Processed' : 'Payment Released', action === 'approve_refund' ? `A test refund was processed. Your payout is ₹${payout.toFixed(2)}.` : `Test payment for your Marketplace draft was released. Your payout is ₹${payout.toFixed(2)}.`);
      await createMarketplaceNotifications(db, [payment.client_user_id], requirementId, action === 'approve_refund' ? 'refund_processed' : 'payment_released', action === 'approve_refund' ? 'Refund Processed' : 'Payment Released', action === 'approve_refund' ? 'Your test refund was approved by admin.' : 'Your test payment was accepted and settlement was completed by admin.');
      return res.status(201).json({ payment_status: paymentStatus, payout_amount: payout, refund_amount: refundAmount, message: 'Test settlement completed.' });
    }
     let refundId = null;
     if (action === 'approve_refund') {
       const razorpay = await getRazorpay();
       const refundResult = await razorpay.payments.refund(payment.razorpay_payment_id, { amount: Math.round(Number(payment.gross_amount) * 0.2 * 100), notes: { requirement_id: String(requirementId), admin_user_id: String(req.userId) } });
       refundId = refundResult.id;
     }
     const paymentStatus = action === 'approve_refund' ? 'partially_refunded' : 'completed';
     await db.promise().query('UPDATE marketplace_payments SET payment_status = ?, refund_amount = ?, advocate_payout_amount = ?, transfer_status = \'not_ready\', razorpay_refund_id = ?, razorpay_transfer_id = NULL, released_at = NOW() WHERE id = ?', [paymentStatus, action === 'approve_refund' ? Number(payment.gross_amount) * 0.2 : 0, payout, refundId, payment.id]);
     await db.promise().query('INSERT INTO wallet (user_id, wallet_amount) VALUES (?, ?) ON DUPLICATE KEY UPDATE wallet_amount = wallet_amount + VALUES(wallet_amount)', [payment.advocate_user_id, payout]);
    await db.promise().query('UPDATE marketplace_requirements SET status = \'completed\' WHERE id = ?', [requirementId]);
     if (refunds.length) await db.promise().query('UPDATE marketplace_refund_requests SET status = ? WHERE id = ?', [action === 'approve_refund' ? 'approved' : 'rejected', refunds[0].id]);
      await db.promise().query('INSERT INTO marketplace_admin_actions (requirement_id, payment_id, admin_user_id, action, amount, provider_reference, details) VALUES (?, ?, ?, ?, ?, ?, ?)', [requirementId, payment.id, Number(req.userId), action, payout, null, JSON.stringify({ refund_id: refundId, refund_amount: action === 'approve_refund' ? Number(payment.gross_amount) * 0.2 : 0 })]);
     await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'payment_released', action === 'approve_refund' ? 'Refund Processed' : 'Payment Released', action === 'approve_refund' ? `A refund was processed. Your payout is ₹${payout.toFixed(2)}.` : `Your Marketplace payment was released. Your payout is ₹${payout.toFixed(2)}.`);
     return res.status(201).json({ payment_status: paymentStatus, payout_amount: payout, refund_amount: action === 'approve_refund' ? Number(payment.gross_amount) * 0.2 : 0, message: 'Settlement completed.' });
  } catch (error) {
    console.error('Admin marketplace settlement error:', error);
    return res.status(500).json({ message: 'Settlement failed. No workflow status was changed.' });
  }
};

exports.settleMarketplacePayment = async (req, res) => {
  if (!marketplaceRequireAdmin(req, res)) return;
  const requirementId = Number(req.params.id);
  const decision = req.body?.decision;
  const clientUserId = Number(req.userId);
  if (!requirementId || !['approved', 'dissatisfied'].includes(decision) || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A valid settlement decision is required.' });
  try {
    if (marketplaceUsesMemory()) {
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === clientUserId && item.payment_status === 'paid_held');
      if (!payment) return res.status(404).json({ message: 'Held marketplace payment not found.' });
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
      const revisionLimit = Number(requirement?.revision_attempts) || 1;
      if (decision === 'dissatisfied' && payment.revision_count < revisionLimit) return res.status(400).json({ message: `All ${revisionLimit} revisions must be used before dissatisfaction settlement.` });
      if (decision === 'dissatisfied') {
        const refund = { id: `DEV_REFUND_${Date.now()}` };
        payment.payment_status = 'partially_refunded';
        payment.razorpay_refund_id = refund.id;
        payment.refund_amount = payment.commission_amount;
        payment.advocate_payout_amount = payment.gross_amount * 0.6;
        payment.transfer_status = 'not_ready';
      } else {
        const transfer = { items: [{ id: `DEV_TRANSFER_${Date.now()}` }] };
        payment.payment_status = 'completed';
        payment.razorpay_transfer_id = transfer.items?.[0]?.id || transfer.id;
        payment.refund_amount = 0;
        payment.advocate_payout_amount = payment.gross_amount * 0.8;
        payment.transfer_status = 'processed';
      }
      payment.released_at = new Date().toISOString();
       if (requirement) requirement.status = 'completed';
      marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'payment_released', title: 'Payment Released', message: `Payment for ${requirement?.title || 'the legal draft'} is ready for payout.`, is_read: 0, created_at: payment.released_at });
      return res.status(201).json({ payment_status: payment.payment_status, commission_amount: payment.commission_amount, advocate_payout_amount: payment.advocate_payout_amount, refund_amount: payment.refund_amount, transfer_status: payment.transfer_status });
    }
    const razorpay = await getRazorpay();
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? AND payment_status = \'paid_held\' ORDER BY id DESC LIMIT 1', [requirementId, clientUserId]);
    if (!payments.length) return res.status(404).json({ message: 'Held marketplace payment not found.' });
    const payment = payments[0];
    const [requirements] = await db.promise().query('SELECT revision_attempts FROM marketplace_requirements WHERE id = ?', [requirementId]);
    const revisionLimit = Number(requirements[0]?.revision_attempts) || 1;
    if (decision === 'dissatisfied' && payment.revision_count < revisionLimit) return res.status(400).json({ message: `All ${revisionLimit} revisions must be used before dissatisfaction settlement.` });
    const refundAmount = decision === 'dissatisfied' ? payment.commission_amount : 0;
    const advocatePayout = decision === 'dissatisfied' ? payment.gross_amount * 0.6 : payment.gross_amount * 0.8;
     const paymentStatus = decision === 'dissatisfied' ? 'partially_refunded' : 'completed';
    let refundId = null;
    let transferId = null;
    let transferStatus = 'not_ready';
    if (decision === 'dissatisfied') {
      const refund = await razorpay.payments.refund(payment.razorpay_payment_id, { amount: Math.round(refundAmount * 100), notes: { requirement_id: String(requirementId) } });
      refundId = refund.id;
    } else {
      const accountId = process.env.RAZORPAY_ROUTE_ACCOUNT_ID;
      if (!accountId) return res.status(409).json({ message: 'The advocate Razorpay linked account is not configured.' });
      const transfer = await razorpay.payments.transfer(payment.razorpay_payment_id, { transfers: [{ account: accountId, amount: Math.round(advocatePayout * 100), currency: 'INR', notes: { requirement_id: String(requirementId) } }] });
      transferId = transfer.items?.[0]?.id || transfer.id;
      transferStatus = 'processed';
    }
    await db.promise().query('UPDATE marketplace_payments SET payment_status = ?, refund_amount = ?, advocate_payout_amount = ?, transfer_status = ?, razorpay_refund_id = ?, razorpay_transfer_id = ?, released_at = NOW() WHERE id = ?', [paymentStatus, refundAmount, advocatePayout, transferStatus, refundId, transferId, payment.id]);
    await db.promise().query('UPDATE marketplace_requirements SET status = \'completed\' WHERE id = ?', [requirementId]);
    await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'payment_released', 'Payment Released', 'The marketplace payment is ready for payout.');
    return res.status(201).json({ payment_status: paymentStatus, commission_amount: payment.commission_amount, advocate_payout_amount: advocatePayout, refund_amount: refundAmount, transfer_status: transferStatus, razorpay_refund_id: refundId, razorpay_transfer_id: transferId });
  } catch (error) {
    console.error('Marketplace payment settlement error:', error);
    return res.status(500).json({ message: 'Unable to settle the marketplace payment.' });
  }
};
