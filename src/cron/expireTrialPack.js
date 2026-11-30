const cron = require('node-cron');
const { getPool } = require('../database/db');
const nodemailer = require('nodemailer');

// ── DB helper (works with callback pool + .promise() or a promise pool) ──────
async function getDb() {
  const pool = await getPool();
  return typeof pool.promise === 'function' ? pool.promise() : pool;
}

// ── Mailer Setup ─────────────────────────────────────────────────────────────
const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST,
  port: 587,
  secure: false,
  auth: {
    user: process.env.EMAIL_USERNAME,
    pass: process.env.EMAIL_USERPASSWORD,
  },
});

const PLAN_LABELS = {
  standard: 'Standard Plan',
  premium: 'Premium Plan',
  pro: 'Pro Plan',
  trialpack: 'Trial Pack',
};
const planLabel = (name) =>
  PLAN_LABELS[String(name || '').toLowerCase()] || 'JuristBot Plan';

// ── Email Template ───────────────────────────────────────────────────────────
const getReminderTemplate = (user, daysLeft) => {
  const urgencyColor = daysLeft <= 2 ? '#e53935' : '#f57c00';
  const urgencyText = daysLeft <= 2 ? '⚠️ Last Chance!' : '⏳ Reminder';
  const label = planLabel(user.plan_Name);
  const dayWord = `${daysLeft} day${daysLeft > 1 ? 's' : ''}`;
  const expiryDate = new Date(user.access_end).toLocaleDateString('en-IN', {
    day: '2-digit', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata',
  });

  return {
    subject: `${urgencyText} Your JuristBot ${label} expires in ${dayWord}`,
    html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
</head>
<body style="margin:0;padding:0;background:#f4f4f4;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f4;padding:30px 0;">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:10px;overflow:hidden;box-shadow:0 2px 8px rgba(0,0,0,0.08);">

          <!-- Header -->
          <tr>
            <td style="background:${urgencyColor};padding:30px;text-align:center;">
              <h1 style="color:#ffffff;margin:0;font-size:26px;font-weight:700;">JuristBot AI</h1>
              <p style="color:#ffffff;margin:8px 0 0;font-size:14px;opacity:0.9;">Legal Intelligence Platform</p>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding:36px 40px;">
              <h2 style="color:#222;margin:0 0 16px;font-size:22px;">Hello ${user.username || 'there'} 👋</h2>
              <p style="color:#555;font-size:16px;line-height:1.7;margin:0 0 20px;">
                Your <strong>JuristBot ${label}</strong> is expiring in
                <strong style="color:${urgencyColor};">${dayWord}</strong>.
                Don't lose access to your AI legal tools!
              </p>

              <!-- Expiry Box -->
              <table width="100%" cellpadding="0" cellspacing="0" style="background:#fff8f0;border:1px solid ${urgencyColor};border-radius:8px;margin:0 0 24px;">
                <tr>
                  <td style="padding:16px 20px;">
                    <p style="margin:0;color:#888;font-size:13px;">Plan Expiry Date</p>
                    <p style="margin:4px 0 0;color:#222;font-size:18px;font-weight:700;">${expiryDate}</p>
                  </td>
                </tr>
              </table>

              <!-- What you'll lose -->
              <p style="color:#333;font-size:15px;font-weight:700;margin:0 0 12px;">After expiry you will lose access to:</p>
              <table width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 28px;">
                ${[
                  'Legal Research',
                  'AI Drafting',
                  'Citation',
                  'Relevant Judgments',
                  'All AI legal tools',
                  'My Case CRM',
                ].map((item) => `
                <tr>
                  <td style="padding:5px 0;">
                    <span style="color:${urgencyColor};font-size:16px;">✕</span>
                    <span style="color:#555;font-size:14px;margin-left:10px;">${item}</span>
                  </td>
                </tr>`).join('')}
              </table>

              <!-- CTA Button -->
              <table width="100%" cellpadding="0" cellspacing="0">
                <tr>
                  <td align="center">
                    <a href="${process.env.CLIENT_URL}/Subscription"
                       style="display:inline-block;background:${urgencyColor};color:#ffffff;text-decoration:none;padding:14px 40px;border-radius:8px;font-size:16px;font-weight:700;">
                      Renew Now →
                    </a>
                  </td>
                </tr>
              </table>

              <p style="color:#999;font-size:13px;text-align:center;margin:20px 0 0;">
                Click the button above to choose a plan and continue using JuristBot.
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background:#f9f9f9;padding:20px 40px;border-top:1px solid #eee;text-align:center;">
              <p style="color:#aaa;font-size:12px;margin:0;">© ${new Date().getFullYear()} JuristBot AI. All rights reserved.</p>
              <p style="color:#aaa;font-size:12px;margin:6px 0 0;">You received this because you have a JuristBot plan.</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
    `,
  };
};

// ── Send Reminder Email ──────────────────────────────────────────────────────
const sendReminderEmail = async (user, daysLeft) => {
  if (!user.email) return;
  try {
    const { subject, html } = getReminderTemplate(user, daysLeft);
    await transporter.sendMail({
      from: `"JuristBot AI" <${process.env.EMAIL_USERNAME}>`,
      to: user.email,
      subject,
      html,
    });
    console.log(`📧 Reminder sent to ${user.email} (${daysLeft} days left)`);
  } catch (err) {
    console.error(`❌ Email failed for ${user.email}:`, err.message);
  }
};

// Access end date = sub_end, or current_end if sub_end is NULL
const ACCESS_END = 'COALESCE(s.sub_end, s.current_end)';

// ── 1. Reminders: users whose access ends in N days ──────────────────────────
async function getUsersExpiringIn(db, days) {
  const [rows] = await db.query(`
    SELECT
      c.id AS user_id,
      c.sub_id,
      c.email,
      c.username,
      s.plan_Name,
      ${ACCESS_END} AS access_end
    FROM chatsignup c
    INNER JOIN subscriptions s ON s.id = c.sub_id
    WHERE c.sub_id IS NOT NULL
      AND s.status IN ('active', 'completed', 'cancelled')
      AND ${ACCESS_END} IS NOT NULL
      AND DATE(${ACCESS_END}) = DATE_ADD(CURDATE(), INTERVAL ? DAY)
  `, [days]);
  return rows;
}

async function sendReminders() {
  const db = await getDb();
  try {
    for (const days of [3, 2]) {
      const users = await getUsersExpiringIn(db, days);
      console.log(`📋 ${days}-day reminders: ${users.length} user(s)`);
      for (const user of users) {
        await sendReminderEmail(user, days);
      }
    }
  } catch (error) {
    console.error('❌ Reminder cron error:', error);
  }
}

// ── 2. Expiry: access date is over ───────────────────────────────────────────
//  active / completed → subscription 'expired' + remove plan from user
//  cancelled          → subscription stays 'cancelled' + remove plan from user
async function expireSubscriptions() {
  const db = await getDb();
  const conn = await db.getConnection();

  try {
    const [rows] = await conn.query(`
      SELECT
        c.id     AS user_id,
        s.id     AS sub_id,
        s.status AS status,
        ${ACCESS_END} AS access_end
      FROM chatsignup c
      INNER JOIN subscriptions s ON s.id = c.sub_id
      WHERE c.sub_id IS NOT NULL
        AND s.status IN ('active', 'completed', 'cancelled')
        AND ${ACCESS_END} IS NOT NULL
        AND ${ACCESS_END} <= NOW()
    `);

    if (!rows.length) {
      console.log('⏰ Plan expiry cron: nothing to expire');
      return { expired: 0, cancelledEnded: 0 };
    }

    const toExpire = rows.filter((r) => r.status === 'active' || r.status === 'completed');
    const cancelledEnded = rows.filter((r) => r.status === 'cancelled');

    await conn.beginTransaction();

    if (toExpire.length) {
      await conn.query(
        `UPDATE subscriptions SET status = 'expired' WHERE id IN (?)`,
        [toExpire.map((r) => r.sub_id)]
      );
    }

    await conn.query(
      `UPDATE chatsignup
          SET plan_id = NULL, sub_id = NULL, activeplan = 0, membership = 0, list_verify = 0
        WHERE id IN (?)`,
      [rows.map((r) => r.user_id)]
    );

    await conn.commit();

    toExpire.forEach((r) =>
      console.log(`✅ Expired: user ${r.user_id} | sub ${r.sub_id} | ${r.status} → expired | ended ${r.access_end}`)
    );
    cancelledEnded.forEach((r) =>
      console.log(`🛑 Cancelled plan ended: user ${r.user_id} | sub ${r.sub_id} | ended ${r.access_end}`)
    );

    return { expired: toExpire.length, cancelledEnded: cancelledEnded.length };
  } catch (error) {
    try { await conn.rollback(); } catch (_) { /* ignore */ }
    console.error('❌ Plan expiry cron error:', error);
    return { error: error.message };
  } finally {
    conn.release();
  }
}

// ── Schedules (India time) ───────────────────────────────────────────────────
// Reminders: once a day at 10:05 AM → each user gets one email per day, not four
cron.schedule('5 10 * * *', () => { sendReminders(); }, { timezone: 'Asia/Kolkata' });

// Expiry: every hour at minute 5
cron.schedule('5 * * * *', () => { expireSubscriptions(); }, { timezone: 'Asia/Kolkata' });

// Run expiry once when the server starts (DB is already connected by then)
expireSubscriptions();

module.exports = { sendReminders, expireSubscriptions };