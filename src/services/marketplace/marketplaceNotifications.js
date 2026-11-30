const nodemailer = require('nodemailer');

async function sendMarketplaceCancellationEmail(to, subject, text) {
  if (!to || !process.env.EMAIL_HOST || !process.env.EMAIL_USERNAME) return;
  try {
    const transporter = nodemailer.createTransport({ host: process.env.EMAIL_HOST, port: 587, secure: false, auth: { user: process.env.EMAIL_USERNAME, pass: process.env.EMAIL_USERPASSWORD } });
    await transporter.sendMail({ from: process.env.FROM_EMAIL || process.env.EMAIL_USERNAME, to, subject, text });
  } catch (error) { console.error('Marketplace cancellation email error:', error.message); }
}

async function createMarketplaceNotifications(db, recipients, requirementId, type, title, message, metadata = null) {
  const uniqueRecipients = [...new Set(recipients.map(Number).filter(Number.isInteger))];
  if (!uniqueRecipients.length) return;
  await db.promise().query(`INSERT INTO marketplace_notifications (recipient_user_id, requirement_id, type, title, message, metadata) VALUES ?`, [uniqueRecipients.map((recipientId) => [recipientId, requirementId, type, title, message, metadata ? JSON.stringify(metadata) : null])]);
}

function marketplaceRevisionMetadata(request) { return { revision_request_id: request.id, reason: request.reason, deadline_at: request.deadline_at, status: request.status }; }

module.exports = { sendMarketplaceCancellationEmail, createMarketplaceNotifications, marketplaceRevisionMetadata };
