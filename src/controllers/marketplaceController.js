const crypto = require('crypto');
const { getPool } = require('../database/db');
const { getRazorpay, getRazorpaySecretKey } = require('../utils/razorpayvalut');

const marketplaceMemory = { nextRequirementId: 1, nextBidId: 1, nextPaymentId: 1, nextMessageId: 1, requirements: [], notifications: [], bids: [], payments: [], messages: [] };
const marketplaceUsesMemory = () => process.env.NODE_ENV === 'Dev' && process.env.MARKETPLACE_MEMORY_MODE === 'true';
const marketplaceAllowedExtensions = new Set(['pdf', 'doc', 'docx']);
const marketplaceAllowedTypes = new Set(['application/pdf', 'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
const marketplaceMaxUploadBytes = 50 * 1024 * 1024;
const marketplaceMaxSingleUploadBytes = 10 * 1024 * 1024;

function validateMarketplaceRequirement(body) {
  const { title, description, requiredBy, formats, fileMetadata } = body;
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
  if (!Array.isArray(fileMetadata)) return 'File metadata is required when documents are uploaded.';

  const seenFiles = new Set();
  let totalBytes = 0;
  for (const file of fileMetadata) {
    if (!file || typeof file.name !== 'string' || !Number.isInteger(file.size) || file.size <= 0) return 'Uploaded documents must be non-empty files.';
    if (file.size > marketplaceMaxSingleUploadBytes) return 'Each document must be 10 MB or smaller.';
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
    CREATE TABLE IF NOT EXISTS marketplace_requirements (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT NOT NULL,
      title VARCHAR(255) NOT NULL,
      description TEXT,
      required_by DATE,
      delivery_time VARCHAR(20),
      notes TEXT,
      formats JSON,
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
      is_read TINYINT(1) NOT NULL DEFAULT 0,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      INDEX idx_marketplace_notifications_recipient (recipient_user_id),
      INDEX idx_marketplace_notifications_created (created_at)
    )
  `);
  await db.promise().query(`
    CREATE TABLE IF NOT EXISTS marketplace_draft_submissions (
      id INT AUTO_INCREMENT PRIMARY KEY,
      requirement_id INT NOT NULL,
      advocate_user_id INT NOT NULL,
      file_name VARCHAR(255) NOT NULL,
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
  const [columns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_requirements'
        AND COLUMN_NAME IN ('payment_completed', 'work_started')`
  );
  const existingColumns = new Set(columns.map((column) => column.COLUMN_NAME));
  if (!existingColumns.has('payment_completed')) {
    await db.promise().query('ALTER TABLE marketplace_requirements ADD COLUMN payment_completed TINYINT(1) NOT NULL DEFAULT 0');
  }
  if (!existingColumns.has('work_started')) {
    await db.promise().query('ALTER TABLE marketplace_requirements ADD COLUMN work_started TINYINT(1) NOT NULL DEFAULT 0');
  }
  const [paymentColumns] = await db.promise().query(
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
     WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'marketplace_payments'
       AND COLUMN_NAME IN ('razorpay_refund_id', 'razorpay_transfer_id')`
  );
  const existingPaymentColumns = new Set(paymentColumns.map((column) => column.COLUMN_NAME));
  if (!existingPaymentColumns.has('razorpay_refund_id')) {
    await db.promise().query('ALTER TABLE marketplace_payments ADD COLUMN razorpay_refund_id VARCHAR(80) NULL');
  }
  if (!existingPaymentColumns.has('razorpay_transfer_id')) {
    await db.promise().query('ALTER TABLE marketplace_payments ADD COLUMN razorpay_transfer_id VARCHAR(80) NULL');
  }
}

async function createMarketplaceNotifications(db, recipients, requirementId, type, title, message) {
  const uniqueRecipients = [...new Set(recipients.map(Number).filter(Number.isInteger))];
  if (!uniqueRecipients.length) return;
  await db.promise().query(
    `INSERT INTO marketplace_notifications
     (recipient_user_id, requirement_id, type, title, message)
     VALUES ?`,
    [uniqueRecipients.map((recipientId) => [recipientId, requirementId, type, title, message])]
  );
}

exports.publishRequirement = async (req, res) => {
  const { title, description, requiredBy, deliveryTime, notes, formats } = req.body;
  const userId = Number(req.userId);

  if (!Number.isInteger(userId)) return res.status(400).json({ message: 'An authenticated user is required.' });
  const validationError = validateMarketplaceRequirement(req.body);
  if (validationError) return res.status(400).json({ message: validationError });

  if (marketplaceUsesMemory()) {
    const requirement = { id: marketplaceMemory.nextRequirementId++, user_id: userId, owner_name: req.username || req.email || (userId === -1 ? 'Demo Advocate' : 'Demo User'), title: title.trim(), description: description.trim(), required_by: requiredBy, delivery_time: deliveryTime, notes, formats, files, status: 'published', payment_completed: false, work_started: false, created_at: new Date().toISOString() };
    marketplaceMemory.requirements.push(requirement);
    marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirement.id, recipient_user_id: userId, type: 'requirement_posted', title: 'Draft Requirement Posted', message: `Your draft requirement, ${requirement.title}, has been posted.`, is_read: 0, created_at: requirement.created_at });
    return res.status(201).json({ id: requirement.id, message: 'Requirement published successfully.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [result] = await db.promise().query(
      `INSERT INTO marketplace_requirements
       (user_id, title, description, required_by, delivery_time, notes, formats)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [userId, title.trim(), description || null, requiredBy || null, deliveryTime || null, notes || null, JSON.stringify(formats || {})]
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
  if (marketplaceUsesMemory()) return res.json(marketplaceMemory.notifications.filter((notification) => notification.recipient_user_id === Number(req.userId)).sort((a, b) => new Date(b.created_at) - new Date(a.created_at)));
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [notifications] = await db.promise().query(
      `SELECT id, requirement_id, type, title, message, is_read, created_at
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

exports.getPublishedRequirements = async (req, res) => {
  const userId = Number(req.userId);
  if (!Number.isInteger(userId)) return res.status(401).json({ message: 'An authenticated user is required.' });

  if (marketplaceUsesMemory()) {
    if (req.query.mode === 'available') {
      return res.json(marketplaceMemory.requirements.filter((requirement) => requirement.status === 'published' && requirement.user_id !== userId && !marketplaceMemory.bids.some((bid) => bid.requirement_id === requirement.id && bid.advocate_user_id === userId)).map((requirement) => ({ ...requirement, owner_name: requirement.owner_name || (requirement.user_id === -1 ? 'Demo Advocate' : 'Demo User') })));
    }
    if (req.query.mode !== 'available') {
      return res.json(marketplaceMemory.requirements
        .filter((requirement) => requirement.status === 'published' && requirement.user_id === userId)
        .map((requirement) => ({ ...requirement, bids: marketplaceMemory.bids.filter((bid) => bid.requirement_id === requirement.id) }))
        .filter((requirement) => requirement.bids.length));
    }
    return res.json(marketplaceMemory.requirements.filter((requirement) => requirement.status === 'published' && requirement.user_id !== userId && !marketplaceMemory.bids.some((bid) => bid.requirement_id === requirement.id && bid.advocate_user_id === userId)));
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const ownerQuery = req.query.mode !== 'available';
    const [requirements] = await db.promise().query(
      ownerQuery
        ? `SELECT DISTINCT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.notes, r.formats, r.status, r.created_at
           FROM marketplace_requirements r INNER JOIN marketplace_bids b ON b.requirement_id = r.id
           WHERE r.status = 'published' AND r.user_id = ? ORDER BY r.created_at DESC`
        : `SELECT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.notes, r.formats, r.status, r.created_at
           FROM marketplace_requirements r
           WHERE r.status = 'published' AND r.user_id <> ?
             AND NOT EXISTS (SELECT 1 FROM marketplace_bids b WHERE b.requirement_id = r.id AND b.advocate_user_id = ?)
           ORDER BY r.created_at DESC`,
      ownerQuery ? [userId] : [userId, userId]
    );
    if (ownerQuery) {
      for (const requirement of requirements) {
        const [bids] = await db.promise().query('SELECT advocate_user_id, amount, created_at FROM marketplace_bids WHERE requirement_id = ?', [requirement.id]);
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
  if (marketplaceUsesMemory()) return res.json(marketplaceMemory.requirements.filter((requirement) => requirement.user_id === userId));
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query(
      `SELECT id, title, description, required_by, delivery_time, notes, formats, status, payment_completed, work_started, created_at
       FROM marketplace_requirements WHERE user_id = ? ORDER BY created_at DESC`,
      [userId]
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
    marketplaceMemory.bids.push({ id: marketplaceMemory.nextBidId++, requirement_id: requirementId, advocate_user_id: advocateUserId, amount });
    marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: requirement.user_id, type: 'bid_received', title: 'New Bid Received', message: `A bid of ₹${amount} was submitted for ${requirement.title}.`, is_read: 0, created_at: new Date().toISOString() });
    return res.status(201).json({ message: 'Bid submitted successfully.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT user_id, title FROM marketplace_requirements WHERE id = ? AND status = \'published\'', [requirementId]);
    if (!requirements.length || requirements[0].user_id === advocateUserId) return res.status(404).json({ message: 'Requirement not found.' });
    await db.promise().query('INSERT INTO marketplace_bids (requirement_id, advocate_user_id, amount) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE amount = VALUES(amount)', [requirementId, advocateUserId, amount]);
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
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId && item.user_id === clientUserId);
      bid = marketplaceMemory.bids.find((item) => item.id === bidId && item.requirement_id === requirementId);
      title = requirement?.title;
      if (!requirement || !bid) return res.status(404).json({ message: 'Requirement or bid not found.' });
    } else {
      const db = getPool();
      await ensureMarketplaceTables(db);
      const [rows] = await db.promise().query(
        `SELECT r.title, b.id AS bid_id, b.advocate_user_id, b.amount
         FROM marketplace_requirements r INNER JOIN marketplace_bids b ON b.requirement_id = r.id
         WHERE r.id = ? AND r.user_id = ? AND b.id = ?`,
        [requirementId, clientUserId, bidId]
      );
      if (!rows.length) return res.status(404).json({ message: 'Requirement or bid not found.' });
      bid = rows[0];
      title = rows[0].title;
    }

    const grossAmount = Math.round(Number(bid.amount) * 100) / 100;
    const commissionAmount = Math.round(grossAmount * 0.2 * 100) / 100;
    const advocatePayoutAmount = Math.round((grossAmount - commissionAmount) * 100) / 100;
    const razorpay = await getRazorpay();
    const order = await razorpay.orders.create({
      amount: Math.round(grossAmount * 100),
      currency: 'INR',
      receipt: `marketplace_${requirementId}_${bidId}_${Date.now()}`,
      notes: { requirement_id: String(requirementId), bid_id: String(bidId), title },
    });

    const payment = { id: marketplaceMemory.nextPaymentId++, requirement_id: requirementId, bid_id: bidId, client_user_id: clientUserId, advocate_user_id: Number(bid.advocate_user_id), gross_amount: grossAmount, commission_amount: commissionAmount, advocate_payout_amount: advocatePayoutAmount, refund_amount: 0, razorpay_order_id: order.id, payment_status: 'pending_payment', transfer_status: 'not_ready', razorpay_refund_id: null, razorpay_transfer_id: null, revision_count: 0, created_at: new Date().toISOString() };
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
    return res.status(201).json({ order_id: order.id, amount: order.amount, currency: order.currency, commission_amount: commissionAmount, advocate_payout_amount: advocatePayoutAmount });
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
        payment.payment_status = 'paid_held';
        payment.razorpay_payment_id = paymentId;
        payment.paid_at = new Date().toISOString();
        const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
        if (requirement) requirement.payment_completed = true;
        marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'bidding_accepted', title: 'Bidding Accepted', message: `Your bid for ${requirement?.title || 'the legal draft'} has been accepted.`, is_read: 0, created_at: payment.paid_at });
      }
    } else {
      const db = getPool();
      await ensureMarketplaceTables(db);
      const [rows] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND razorpay_order_id = ? AND client_user_id = ?', [requirementId, orderId, Number(req.userId)]);
      if (!rows.length) return res.status(404).json({ message: 'Marketplace payment order not found.' });
      payment = rows[0];
      if (Number(capturedPayment.amount) !== Math.round(Number(payment.gross_amount) * 100)) return res.status(400).json({ message: 'The captured amount does not match the marketplace order.' });
      if (payment.payment_status !== 'paid_held') {
        await db.promise().query('UPDATE marketplace_payments SET payment_status = \'paid_held\', razorpay_payment_id = ?, paid_at = NOW() WHERE id = ?', [paymentId, payment.id]);
        await db.promise().query('UPDATE marketplace_requirements SET payment_completed = 1 WHERE id = ?', [requirementId]);
        const [requirementRows] = await db.promise().query('SELECT title FROM marketplace_requirements WHERE id = ?', [requirementId]);
        await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'bidding_accepted', 'Bidding Accepted', `Your bid for ${requirementRows[0]?.title || 'the legal draft'} has been accepted.`);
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
    const requirement = marketplaceMemory.requirements.find((item) => item.id === Number(req.params.id));
    if (!requirement || requirement.user_id !== Number(req.userId)) return res.status(404).json({ message: 'Requirement session not found.' });
    return res.json(requirement);
  }
  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query(
      `SELECT r.id, r.user_id, r.title, r.description, r.required_by, r.delivery_time, r.notes, r.formats, r.status, r.created_at
       FROM marketplace_requirements r
       WHERE r.id = ?
         AND (r.user_id = ? OR EXISTS (
           SELECT 1 FROM marketplace_notifications n
           WHERE n.requirement_id = r.id AND n.recipient_user_id = ?
         ))`,
      [Number(req.params.id), Number(req.userId), Number(req.userId)]
    );
    if (!requirements.length) return res.status(404).json({ message: 'Requirement session not found.' });
    return res.json(requirements[0]);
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
    const isRequester = requirement.user_id === userId;
    marketplaceMemory.messages.filter((item) => item.requirement_id === requirementId && item.sender_user_id !== userId && item.status !== 'seen').forEach((item) => { item.status = 'seen'; });
    return res.json(marketplaceMemory.messages.filter((item) => item.requirement_id === requirementId).map((item) => ({ ...item, is_requester: item.sender_user_id === requirement.user_id, status: item.sender_user_id === requirement.user_id && !isRequester ? 'seen' : item.status })));
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query('SELECT id, user_id FROM marketplace_requirements WHERE id = ?', [requirementId]);
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });
    if (requirements[0].user_id !== userId) {
      await db.promise().query("UPDATE marketplace_messages SET status = 'seen' WHERE requirement_id = ? AND sender_user_id <> ? AND status <> 'seen'", [requirementId, userId]);
    }
    const [messages] = await db.promise().query('SELECT id, requirement_id, sender_user_id, message, status, created_at FROM marketplace_messages WHERE requirement_id = ? ORDER BY created_at ASC, id ASC', [requirementId]);
    return res.json(messages.map((item) => ({ ...item, is_requester: item.sender_user_id === requirements[0].user_id })));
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

exports.submitDraft = async (req, res) => {
  const requirementId = Number(req.params.id);
  const advocateUserId = Number(req.userId);
  const fileName = req.body?.fileName;

  if (!requirementId || !advocateUserId || !fileName) {
    return res.status(400).json({ message: 'A requirement and draft file are required.' });
  }

  if (marketplaceUsesMemory()) {
    const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
    if (!requirement) return res.status(404).json({ message: 'Requirement not found.' });
    const createdAt = new Date().toISOString();
    [requirement.user_id, advocateUserId].forEach((recipientId, index) => marketplaceMemory.notifications.push({ id: Date.now() + index, requirement_id: requirementId, recipient_user_id: recipientId, type: 'draft_completed', title: 'Draft Completed', message: `The draft for ${requirement.title} has been submitted.`, is_read: 0, created_at: createdAt }));
    return res.status(201).json({ message: 'Draft submitted successfully.' });
  }

  try {
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [requirements] = await db.promise().query(
      'SELECT user_id, title FROM marketplace_requirements WHERE id = ?',
      [requirementId]
    );
    if (!requirements.length) return res.status(404).json({ message: 'Requirement not found.' });

    await db.promise().query(
      `INSERT INTO marketplace_draft_submissions (requirement_id, advocate_user_id, file_name)
       VALUES (?, ?, ?)`,
      [requirementId, advocateUserId, fileName]
    );
    await createMarketplaceNotifications(
      db,
      [requirements[0].user_id, advocateUserId],
      requirementId,
      'draft_completed',
      'Draft Completed',
      `The draft for ${requirements[0].title} has been submitted.`
    );

    return res.status(201).json({ message: 'Draft submitted successfully.' });
  } catch (error) {
    console.error('Marketplace draft submission error:', error);
    return res.status(500).json({ message: 'Unable to submit the draft.' });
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
  if (!requirementId || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A valid requirement is required.' });
  try {
    if (marketplaceUsesMemory()) {
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === clientUserId && item.payment_status === 'paid_held');
      if (!payment) return res.status(404).json({ message: 'Held marketplace payment not found.' });
      if (payment.revision_count >= 2) return res.status(400).json({ message: 'The two included revisions have already been used.' });
      payment.revision_count += 1;
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
      if (requirement) requirement.status = 'revision_requested';
      marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'revision_requested', title: `Revision ${payment.revision_count} Requested`, message: `The client requested revision ${payment.revision_count} for ${requirement?.title || 'the legal draft'}.`, is_read: 0, created_at: new Date().toISOString() });
      return res.status(201).json({ revision_count: payment.revision_count, remaining_revisions: 2 - payment.revision_count });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? AND payment_status = \'paid_held\' ORDER BY id DESC LIMIT 1', [requirementId, clientUserId]);
    if (!payments.length) return res.status(404).json({ message: 'Held marketplace payment not found.' });
    const payment = payments[0];
    if (payment.revision_count >= 2) return res.status(400).json({ message: 'The two included revisions have already been used.' });
    const nextRevision = payment.revision_count + 1;
    await db.promise().query('UPDATE marketplace_payments SET revision_count = ? WHERE id = ?', [nextRevision, payment.id]);
    await db.promise().query('UPDATE marketplace_requirements SET status = \'revision_requested\' WHERE id = ?', [requirementId]);
    await createMarketplaceNotifications(db, [payment.advocate_user_id], requirementId, 'revision_requested', `Revision ${nextRevision} Requested`, `The client requested revision ${nextRevision} for the legal draft.`);
    return res.status(201).json({ revision_count: nextRevision, remaining_revisions: 2 - nextRevision });
  } catch (error) {
    console.error('Marketplace revision error:', error);
    return res.status(500).json({ message: 'Unable to request a revision.' });
  }
};

exports.settleMarketplacePayment = async (req, res) => {
  const requirementId = Number(req.params.id);
  const decision = req.body?.decision;
  const clientUserId = Number(req.userId);
  if (!requirementId || !['approved', 'dissatisfied'].includes(decision) || !Number.isInteger(clientUserId)) return res.status(400).json({ message: 'A valid settlement decision is required.' });
  try {
    const razorpay = await getRazorpay();
    if (marketplaceUsesMemory()) {
      const payment = marketplaceMemory.payments.find((item) => item.requirement_id === requirementId && item.client_user_id === clientUserId && item.payment_status === 'paid_held');
      if (!payment) return res.status(404).json({ message: 'Held marketplace payment not found.' });
      if (decision === 'dissatisfied' && payment.revision_count < 2) return res.status(400).json({ message: 'Two revisions must be used before dissatisfaction settlement.' });
      if (decision === 'dissatisfied') {
        const refund = await razorpay.payments.refund(payment.razorpay_payment_id, { amount: Math.round(payment.commission_amount * 100), notes: { requirement_id: String(requirementId) } });
        payment.payment_status = 'partially_refunded';
        payment.razorpay_refund_id = refund.id;
        payment.refund_amount = payment.commission_amount;
        payment.advocate_payout_amount = payment.gross_amount * 0.6;
        payment.transfer_status = 'not_ready';
      } else {
        const accountId = process.env.RAZORPAY_ROUTE_ACCOUNT_ID;
        if (!accountId) return res.status(409).json({ message: 'The advocate Razorpay linked account is not configured.' });
        const transfer = await razorpay.payments.transfer(payment.razorpay_payment_id, { transfers: [{ account: accountId, amount: Math.round(payment.gross_amount * 0.8 * 100), currency: 'INR', notes: { requirement_id: String(requirementId) } }] });
        payment.payment_status = 'released';
        payment.razorpay_transfer_id = transfer.items?.[0]?.id || transfer.id;
        payment.refund_amount = 0;
        payment.advocate_payout_amount = payment.gross_amount * 0.8;
        payment.transfer_status = 'processed';
      }
      payment.released_at = new Date().toISOString();
      const requirement = marketplaceMemory.requirements.find((item) => item.id === requirementId);
      if (requirement) requirement.status = 'completed';
      marketplaceMemory.notifications.push({ id: Date.now(), requirement_id: requirementId, recipient_user_id: payment.advocate_user_id, type: 'payment_released', title: 'Payment Released', message: `Payment for ${requirement?.title || 'the legal draft'} is ready for payout.`, is_read: 0, created_at: payment.released_at });
      return res.status(201).json({ payment_status: payment.payment_status, commission_amount: payment.commission_amount, advocate_payout_amount: payment.advocate_payout_amount, refund_amount: payment.refund_amount, transfer_status: payment.transfer_status });
    }
    const db = getPool();
    await ensureMarketplaceTables(db);
    const [payments] = await db.promise().query('SELECT * FROM marketplace_payments WHERE requirement_id = ? AND client_user_id = ? AND payment_status = \'paid_held\' ORDER BY id DESC LIMIT 1', [requirementId, clientUserId]);
    if (!payments.length) return res.status(404).json({ message: 'Held marketplace payment not found.' });
    const payment = payments[0];
    if (decision === 'dissatisfied' && payment.revision_count < 2) return res.status(400).json({ message: 'Two revisions must be used before dissatisfaction settlement.' });
    const refundAmount = decision === 'dissatisfied' ? payment.commission_amount : 0;
    const advocatePayout = decision === 'dissatisfied' ? payment.gross_amount * 0.6 : payment.gross_amount * 0.8;
    const paymentStatus = decision === 'dissatisfied' ? 'partially_refunded' : 'released';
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
