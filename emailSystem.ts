import crypto from 'node:crypto';

export type EmailStatus = 'sent' | 'failed' | 'skipped' | 'unconfigured';

export interface EmailDeliveryLog {
  id: string;
  eventType: string;
  recipient: string;
  recipientRole: 'buyer' | 'seller' | 'admin';
  subject: string;
  status: EmailStatus;
  attempts: number;
  idempotencyKey: string;
  providerId: string;
  error: string;
  createdAt: number;
}

export interface AdminEmailSettings {
  nonEssentialEnabled: boolean;
  newBuyerAlerts: boolean;
  newSellerAlerts: boolean;
  newOrderAlerts: boolean;
  paymentAlerts: boolean;
  suspiciousActivityAlerts: boolean;
  complaintAlerts: boolean;
}

export interface SendEmailResult {
  configured: boolean;
  sent: boolean;
  duplicate?: boolean;
  skipped?: boolean;
  logId: string;
  providerId?: string;
  attempts: number;
  message: string;
}

const BRAND_BLUE = '#073B74';
const BRAND_ORANGE = '#FF7900';
const SITE_URL = 'https://kisakyemarket.online';
const LOGO_URL = `${SITE_URL}/pwa-192x192.png`;
const SUPPORT_EMAIL = 'friekynationz12@gmail.com';
const SUPPORT_PHONE = '0755 576 121';
const PRIVACY_URL = `${SITE_URL}/privacy-policy.html`;
const TERMS_URL = `${SITE_URL}/terms.html`;
const SLOGAN = 'BUY SMART. SELL MORE.';

const MAX_EMAIL_LOGS = 500;
const MAX_IDEMPOTENCY_KEYS = 2000;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const VERIFICATION_TTL_MS = 24 * 60 * 60 * 1000;
const VERIFICATION_COOLDOWN_MS = 60 * 1000;

const emailLogs: EmailDeliveryLog[] = [];
const idempotencyStore = new Map<string, number>();

interface VerificationTokenRecord {
  uid: string;
  email: string;
  expiresAt: number;
  used: boolean;
}

const verificationTokens = new Map<string, VerificationTokenRecord>();
const verifiedEmails = new Map<string, number>();
const verificationLastSent = new Map<string, number>();

export let adminEmailSettings: AdminEmailSettings = {
  nonEssentialEnabled: true,
  newBuyerAlerts: true,
  newSellerAlerts: true,
  newOrderAlerts: true,
  paymentAlerts: true,
  suspiciousActivityAlerts: true,
  complaintAlerts: true,
};

export function updateAdminEmailSettings(partial: Partial<AdminEmailSettings>): AdminEmailSettings {
  adminEmailSettings = {
    nonEssentialEnabled:
      typeof partial.nonEssentialEnabled === 'boolean'
        ? partial.nonEssentialEnabled
        : adminEmailSettings.nonEssentialEnabled,
    newBuyerAlerts:
      typeof partial.newBuyerAlerts === 'boolean'
        ? partial.newBuyerAlerts
        : adminEmailSettings.newBuyerAlerts,
    newSellerAlerts:
      typeof partial.newSellerAlerts === 'boolean'
        ? partial.newSellerAlerts
        : adminEmailSettings.newSellerAlerts,
    newOrderAlerts:
      typeof partial.newOrderAlerts === 'boolean'
        ? partial.newOrderAlerts
        : adminEmailSettings.newOrderAlerts,
    paymentAlerts:
      typeof partial.paymentAlerts === 'boolean'
        ? partial.paymentAlerts
        : adminEmailSettings.paymentAlerts,
    suspiciousActivityAlerts:
      typeof partial.suspiciousActivityAlerts === 'boolean'
        ? partial.suspiciousActivityAlerts
        : adminEmailSettings.suspiciousActivityAlerts,
    complaintAlerts:
      typeof partial.complaintAlerts === 'boolean'
        ? partial.complaintAlerts
        : adminEmailSettings.complaintAlerts,
  };
  return adminEmailSettings;
}

export function getAdminEmailSettings(): AdminEmailSettings {
  return { ...adminEmailSettings };
}

export function readEmailSecret(): { apiKey: string; fromAddress: string; configured: boolean } {
  const apiKey = (process.env.RESEND_API_KEY || '').replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim();
  const fromAddress =
    (process.env.EMAIL_FROM || '').replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '').trim() ||
    'Kisakye Market <orders@kisakyemarket.online>';
  return { apiKey, fromAddress, configured: Boolean(apiKey) };
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function safeHttpsUrl(raw: unknown, fallback = SITE_URL): string {
  const str = String(raw ?? '').trim();
  if (!str) return fallback;
  try {
    const parsed = new URL(str);
    if (parsed.protocol === 'https:') return parsed.toString();
    return fallback;
  } catch {
    return fallback;
  }
}

export function formatUgx(value: unknown): string {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return 'UGX 0';
  return `UGX ${Math.round(n).toLocaleString('en-UG')}`;
}

export function isValidEmail(email: string): boolean {
  return email.length >= 5 && email.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function recordLog(entry: EmailDeliveryLog) {
  emailLogs.unshift(entry);
  if (emailLogs.length > MAX_EMAIL_LOGS) {
    emailLogs.length = MAX_EMAIL_LOGS;
  }
}

export function getEmailLogs(limitCount = 100): EmailDeliveryLog[] {
  return emailLogs.slice(0, Math.min(MAX_EMAIL_LOGS, Math.max(1, limitCount)));
}

export function getEmailStats() {
  const last24h = Date.now() - 24 * 60 * 60 * 1000;
  let sent = 0;
  let failed = 0;
  let skipped = 0;
  let unconfigured = 0;
  for (const log of emailLogs) {
    if (log.createdAt < last24h) continue;
    if (log.status === 'sent') sent += 1;
    else if (log.status === 'failed') failed += 1;
    else if (log.status === 'skipped') skipped += 1;
    else if (log.status === 'unconfigured') unconfigured += 1;
  }
  return {
    totalLogged: emailLogs.length,
    sent24h: sent,
    failed24h: failed,
    skipped24h: skipped,
    unconfigured24h: unconfigured,
  };
}

function pruneIdempotencyStore() {
  const now = Date.now();
  for (const [k, exp] of idempotencyStore) {
    if (exp <= now) idempotencyStore.delete(k);
  }
  while (idempotencyStore.size >= MAX_IDEMPOTENCY_KEYS) {
    const oldest = idempotencyStore.keys().next().value;
    if (!oldest) break;
    idempotencyStore.delete(oldest);
  }
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function createEmailVerificationToken(
  uid: string,
  email: string,
): { ok: true; rawToken: string; expiresAt: number } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const last = verificationLastSent.get(uid) || 0;
  if (now - last < VERIFICATION_COOLDOWN_MS) {
    return { ok: false, retryAfterSec: Math.ceil((VERIFICATION_COOLDOWN_MS - (now - last)) / 1000) };
  }

  // Invalidate any prior unused tokens for this UID to prevent duplicate live links
  for (const [h, rec] of verificationTokens) {
    if (rec.expiresAt <= now || (rec.uid === uid && !rec.used)) {
      verificationTokens.delete(h);
    }
  }

  const rawToken = crypto.randomBytes(32).toString('base64url');
  const hashed = hashToken(rawToken);
  const expiresAt = now + VERIFICATION_TTL_MS;
  verificationTokens.set(hashed, { uid, email: email.toLowerCase(), expiresAt, used: false });
  verificationLastSent.set(uid, now);
  return { ok: true, rawToken, expiresAt };
}

export function consumeEmailVerificationToken(
  rawToken: string,
): { ok: true; uid: string; email: string } | { ok: false; reason: string } {
  const clean = String(rawToken || '').trim();
  if (!clean || clean.length < 16 || clean.length > 128) {
    return { ok: false, reason: 'This verification link is invalid.' };
  }
  const hashed = hashToken(clean);
  const rec = verificationTokens.get(hashed);
  if (!rec) {
    return { ok: false, reason: 'This verification link is invalid or has already been replaced.' };
  }
  if (rec.used) {
    return { ok: false, reason: 'This verification link has already been used.' };
  }
  if (rec.expiresAt <= Date.now()) {
    verificationTokens.delete(hashed);
    return { ok: false, reason: 'This verification link has expired. Request a new one in your Account page.' };
  }
  rec.used = true;
  verifiedEmails.set(`${rec.uid}:${rec.email}`, Date.now());
  return { ok: true, uid: rec.uid, email: rec.email };
}

export function isCustomEmailVerified(uid: string, email: string): boolean {
  return verifiedEmails.has(`${uid}:${email.toLowerCase()}`);
}

/**
 * Reusable branded HTML email shell for Kisakye Market.
 * Primary blue #073B74 | Orange #FF7900 | White card | Slogan: BUY SMART. SELL MORE.
 */
export function renderBrandedEmail(options: {
  preheader?: string;
  badge?: string;
  heading: string;
  greeting?: string;
  bodyHtml: string;
  ctaLabel?: string;
  ctaUrl?: string;
  footnote?: string;
}): string {
  const badgeHtml = options.badge
    ? `<span style="display:inline-block;background:${BRAND_ORANGE};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;padding:4px 10px;border-radius:999px;margin-bottom:10px;">${escapeHtml(options.badge)}</span>`
    : '';
  const ctaHtml =
    options.ctaLabel && options.ctaUrl
      ? `<div style="margin:24px 0 8px;text-align:center;">
          <a href="${escapeHtml(safeHttpsUrl(options.ctaUrl))}" style="display:inline-block;background:${BRAND_ORANGE};color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;padding:12px 28px;border-radius:10px;">${escapeHtml(options.ctaLabel)}</a>
        </div>`
      : '';
  const footnoteHtml = options.footnote
    ? `<p style="margin:18px 0 0;font-size:12px;color:#64748b;line-height:1.5;">${escapeHtml(options.footnote)}</p>`
    : '';

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1.0" />
  <title>${escapeHtml(options.heading)}</title>
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${escapeHtml(options.preheader || options.heading)}</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f1f5f9;padding:24px 12px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:${BRAND_BLUE};padding:24px 28px;text-align:center;">
              <img src="${LOGO_URL}" alt="Kisakye Market" width="52" height="52" style="display:block;margin:0 auto 10px;border-radius:12px;background:#ffffff;padding:3px;" />
              <div style="color:#ffffff;font-size:20px;font-weight:800;letter-spacing:0.02em;">KISAKYE MARKET</div>
              <div style="color:${BRAND_ORANGE};font-size:11px;font-weight:700;letter-spacing:0.1em;margin-top:4px;">${SLOGAN}</div>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 28px 24px;">
              ${badgeHtml}
              <h1 style="margin:0 0 14px;font-size:22px;line-height:1.3;color:${BRAND_BLUE};font-weight:800;">${escapeHtml(options.heading)}</h1>
              ${options.greeting ? `<p style="margin:0 0 14px;font-size:15px;color:#0f172a;">${escapeHtml(options.greeting)}</p>` : ''}
              <div style="font-size:14px;line-height:1.65;color:#334155;">
                ${options.bodyHtml}
              </div>
              ${ctaHtml}
              ${footnoteHtml}
            </td>
          </tr>
          <tr>
            <td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:20px 28px;text-align:center;font-size:12px;color:#64748b;line-height:1.6;">
              <strong style="color:${BRAND_BLUE};">Kisakye Market</strong> &middot; ${SLOGAN}<br />
              Need help? Call/WhatsApp <strong>${SUPPORT_PHONE}</strong> or email <a href="mailto:${SUPPORT_EMAIL}" style="color:${BRAND_BLUE};text-decoration:none;">${SUPPORT_EMAIL}</a><br />
              <div style="margin-top:8px;">
                <a href="${SITE_URL}" style="color:${BRAND_BLUE};text-decoration:none;">kisakyemarket.online</a>
                &nbsp;&middot;&nbsp;
                <a href="${PRIVACY_URL}" style="color:${BRAND_BLUE};text-decoration:none;">Privacy Policy</a>
                &nbsp;&middot;&nbsp;
                <a href="${TERMS_URL}" style="color:${BRAND_BLUE};text-decoration:none;">Terms &amp; Conditions</a>
              </div>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function renderKeyValueRows(rows: Array<[string, string | undefined | null, boolean?]>): string {
  const filtered = rows.filter(([, val]) => val !== undefined && val !== null && String(val).trim() !== '');
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;margin:16px 0;border-collapse:separate;border-spacing:0;">
    ${filtered
      .map(([label, value, highlight], idx) => {
        const borderTop = idx === 0 ? '' : 'border-top:1px solid #e2e8f0;';
        const valueStyle = highlight
          ? `color:${BRAND_BLUE};font-weight:800;font-size:14px;`
          : 'color:#0f172a;font-weight:600;font-size:13px;';
        return `<tr>
          <td style="padding:10px 14px;${borderTop}color:#64748b;font-size:12px;width:38%;vertical-align:top;">${escapeHtml(label)}</td>
          <td style="padding:10px 14px;${borderTop}${valueStyle}vertical-align:top;">${escapeHtml(value)}</td>
        </tr>`;
      })
      .join('')}
  </table>`;
}

/**
 * Send email via Resend with exponential-backoff retry (up to 3 attempts),
 * duplicate prevention (idempotency keys), and delivery logging.
 */
export async function sendKisakyeEmail(params: {
  to: string;
  recipientRole: 'buyer' | 'seller' | 'admin';
  eventType: string;
  subject: string;
  html: string;
  idempotencyKey?: string;
  skipReason?: string;
}): Promise<SendEmailResult> {
  const logId = crypto.randomBytes(8).toString('hex');
  const toEmail = params.to.trim().toLowerCase();
  const idemKey = (params.idempotencyKey || `${params.eventType}:${toEmail}:${Date.now()}`).slice(0, 160);

  if (params.skipReason) {
    recordLog({
      id: logId,
      eventType: params.eventType,
      recipient: toEmail,
      recipientRole: params.recipientRole,
      subject: params.subject,
      status: 'skipped',
      attempts: 0,
      idempotencyKey: idemKey,
      providerId: '',
      error: params.skipReason,
      createdAt: Date.now(),
    });
    return { configured: readEmailSecret().configured, sent: false, skipped: true, logId, attempts: 0, message: params.skipReason };
  }

  if (!isValidEmail(toEmail)) {
    recordLog({
      id: logId,
      eventType: params.eventType,
      recipient: toEmail,
      recipientRole: params.recipientRole,
      subject: params.subject,
      status: 'failed',
      attempts: 0,
      idempotencyKey: idemKey,
      providerId: '',
      error: 'Invalid recipient email address.',
      createdAt: Date.now(),
    });
    return {
      configured: readEmailSecret().configured,
      sent: false,
      logId,
      attempts: 0,
      message: 'No valid recipient email address provided.',
    };
  }

  pruneIdempotencyStore();
  if (params.idempotencyKey && idempotencyStore.has(idemKey)) {
    recordLog({
      id: logId,
      eventType: params.eventType,
      recipient: toEmail,
      recipientRole: params.recipientRole,
      subject: params.subject,
      status: 'skipped',
      attempts: 0,
      idempotencyKey: idemKey,
      providerId: '',
      error: 'Duplicate notification prevented.',
      createdAt: Date.now(),
    });
    return {
      configured: readEmailSecret().configured,
      sent: false,
      duplicate: true,
      skipped: true,
      logId,
      attempts: 0,
      message: 'Duplicate email prevented.',
    };
  }

  const { apiKey, fromAddress, configured } = readEmailSecret();
  if (!configured) {
    recordLog({
      id: logId,
      eventType: params.eventType,
      recipient: toEmail,
      recipientRole: params.recipientRole,
      subject: params.subject,
      status: 'unconfigured',
      attempts: 0,
      idempotencyKey: idemKey,
      providerId: '',
      error: 'RESEND_API_KEY not configured in Settings → Secrets.',
      createdAt: Date.now(),
    });
    return {
      configured: false,
      sent: false,
      logId,
      attempts: 0,
      message: 'Add RESEND_API_KEY (and optional EMAIL_FROM) in Settings → Secrets to send live emails.',
    };
  }

  const maxAttempts = 3;
  let lastError = 'Unknown delivery error';
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idemKey,
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [toEmail],
          subject: params.subject,
          html: params.html,
        }),
        signal: AbortSignal.timeout(12000),
      });
      const data = (await resp.json().catch(() => ({}))) as { id?: string; message?: string };
      if (resp.ok) {
        if (params.idempotencyKey) {
          idempotencyStore.set(idemKey, Date.now() + IDEMPOTENCY_TTL_MS);
        }
        recordLog({
          id: logId,
          eventType: params.eventType,
          recipient: toEmail,
          recipientRole: params.recipientRole,
          subject: params.subject,
          status: 'sent',
          attempts: attempt,
          idempotencyKey: idemKey,
          providerId: data.id || '',
          error: '',
          createdAt: Date.now(),
        });
        return {
          configured: true,
          sent: true,
          logId,
          providerId: data.id || '',
          attempts: attempt,
          message: `Email sent to ${toEmail}.`,
        };
      }

      lastError = data.message || `Email provider returned HTTP ${resp.status}`;
      // Retry only on transient rate-limit / server errors
      if (resp.status !== 429 && resp.status < 500) break;
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'Network error reaching email provider.';
    }

    if (attempt < maxAttempts) {
      await new Promise((r) => setTimeout(r, attempt * 600));
    }
  }

  recordLog({
    id: logId,
    eventType: params.eventType,
    recipient: toEmail,
    recipientRole: params.recipientRole,
    subject: params.subject,
    status: 'failed',
    attempts: maxAttempts,
    idempotencyKey: idemKey,
    providerId: '',
    error: lastError,
    createdAt: Date.now(),
  });
  return {
    configured: true,
    sent: false,
    logId,
    attempts: maxAttempts,
    message: lastError,
  };
}

// =========================================================================
// TEMPLATE BUILDERS — BUYERS, SELLERS, SUBSCRIPTIONS, ACCOUNT, ADMIN
// =========================================================================

export function buildBuyerWelcomeEmail(name: string) {
  const safeName = name || 'Valued Shopper';
  return {
    subject: 'Welcome to Kisakye Market — Start Shopping in Uganda!',
    html: renderBrandedEmail({
      preheader: `Welcome ${safeName}! Your Kisakye Market buyer account is ready.`,
      badge: 'Welcome',
      heading: 'Your account is ready!',
      greeting: `Hello ${safeName},`,
      bodyHtml: `
        <p style="margin:0 0 12px;">Thank you for joining <strong>Kisakye Market</strong>, Uganda's trusted marketplace for electronics, fashion, vehicles, agriculture, furniture, and wholesale goods in UGX.</p>
        <p style="margin:0 0 8px;font-weight:700;color:${BRAND_BLUE};">How to get started:</p>
        <ol style="margin:0;padding-left:20px;">
          <li style="margin-bottom:6px;">Browse verified shops and search products across Uganda.</li>
          <li style="margin-bottom:6px;">Add items to your cart and enter your delivery area &amp; phone.</li>
          <li style="margin-bottom:6px;">Pay via Mobile Money or choose Cash on Delivery, then track your order live.</li>
        </ol>`,
      ctaLabel: 'Log In & Browse Products',
      ctaUrl: SITE_URL,
      footnote: 'Questions anytime? Reach our support team on 0755 576 121.',
    }),
  };
}

export function buildSellerWelcomeEmail(name: string, shopName: string) {
  return {
    subject: `Welcome Seller: ${shopName} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: `${shopName} is registered on Kisakye Market.`,
      badge: 'Seller Onboarding',
      heading: 'Welcome to Kisakye Market Sellers!',
      greeting: `Hello ${name || shopName},`,
      bodyHtml: `
        <p style="margin:0 0 12px;">Your seller registration for <strong>${escapeHtml(shopName)}</strong> has been received successfully.</p>
        <p style="margin:0 0 12px;"><strong>Accessing your Seller Dashboard:</strong> Sign in at <a href="${SITE_URL}" style="color:${BRAND_BLUE};">kisakyemarket.online</a> and open <strong>Seller Hub</strong> from your top bar or Account page.</p>
        <p style="margin:0 0 8px;font-weight:700;color:${BRAND_BLUE};">Seller subscription plans (required to publish listings):</p>
        ${renderKeyValueRows([
          ['Daily Plan', 'UGX 1,000 for 1 day'],
          ['Weekly Plan', 'UGX 2,500 for 7 days'],
          ['Monthly Plan', 'UGX 4,500 for 30 days'],
        ])}
        <p style="margin:0;">We will email you as soon as your seller account is approved or activated.</p>`,
      ctaLabel: 'Open Seller Dashboard',
      ctaUrl: SITE_URL,
    }),
  };
}

export function buildSellerStatusEmail(shopName: string, status: 'approved' | 'activated' | 'suspended' | 'rejected' | 'needs_info', note?: string) {
  const labels: Record<typeof status, { badge: string; heading: string; copy: string }> = {
    approved: {
      badge: 'Approved',
      heading: `${shopName} is approved!`,
      copy: 'Congratulations — your seller profile has been approved. Activate a Daily, Weekly, or Monthly subscription plan to start publishing live listings.',
    },
    activated: {
      badge: 'Activated',
      heading: `Selling access activated for ${shopName}`,
      copy: 'Your selling access is active. Customers across Uganda can now browse and order products from your shop.',
    },
    suspended: {
      badge: 'Action Required',
      heading: `Selling access suspended for ${shopName}`,
      copy: 'Your shop selling access has been temporarily suspended. Contact our team to resolve this and restore access.',
    },
    rejected: {
      badge: 'Update',
      heading: `Update on your ${shopName} registration`,
      copy: 'We were unable to approve your seller application right now. Review the note below or reach out to support.',
    },
    needs_info: {
      badge: 'More Info Needed',
      heading: `Please update details for ${shopName}`,
      copy: 'Our team needs a bit more information before approving your storefront. Open Seller Hub to update and resubmit.',
    },
  };
  const meta = labels[status];
  return {
    subject: `${meta.heading} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: meta.heading,
      badge: meta.badge,
      heading: meta.heading,
      bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(meta.copy)}</p>${
        note ? `<div style="margin:12px 0;padding:12px 14px;background:#fff7ed;border-left:3px solid ${BRAND_ORANGE};border-radius:6px;color:#7c2d12;font-size:13px;"><strong>Admin note:</strong> ${escapeHtml(note)}</div>` : ''
      }`,
      ctaLabel: 'Open Seller Hub',
      ctaUrl: SITE_URL,
    }),
  };
}

export function buildVerificationEmail(name: string, verifyUrl: string) {
  return {
    subject: 'Verify your email address — Kisakye Market',
    html: renderBrandedEmail({
      preheader: 'Confirm your email address for Kisakye Market.',
      badge: 'Email Verification',
      heading: 'Verify your email address',
      greeting: `Hello ${name || 'there'},`,
      bodyHtml: `
        <p style="margin:0 0 12px;">Please verify your email address to keep your Kisakye Market account secure and ensure you receive order and payment alerts.</p>
        <p style="margin:0;">This single-use link expires in <strong>24 hours</strong>.</p>`,
      ctaLabel: 'Verify Email Address',
      ctaUrl: verifyUrl,
      footnote: 'If you did not request this email, you can safely ignore it.',
    }),
  };
}

export type OrderEmailEvent =
  | 'placed'
  | 'payment_verified'
  | 'payment_failed'
  | 'confirmed'
  | 'seller_accepted'
  | 'preparing'
  | 'dispatched'
  | 'delivered'
  | 'cancelled'
  | 'refunded';

export interface OrderEmailPayload {
  orderNumber: string;
  buyerName: string;
  productName?: string;
  productImage?: string;
  itemsSummary: string;
  itemCount: number;
  subtotalUgx: number;
  deliveryFeeUgx: number;
  totalUgx: number;
  paymentMethod: string;
  paymentStatus?: string;
  orderStatus: string;
  sellerNames: string;
  deliveryAddress: string;
  courierName?: string;
  trackingRef?: string;
  adminNote?: string;
}

export function buildOrderEmail(event: OrderEmailEvent, p: OrderEmailPayload) {
  const copyMap: Record<OrderEmailEvent, { badge: string; title: string; message: string; payStatus: string }> = {
    placed: {
      badge: 'Order Placed',
      title: `We received order ${p.orderNumber}`,
      message: 'Thank you for shopping with Kisakye Market! We are reviewing your order and will update you shortly.',
      payStatus: p.paymentMethod === 'cash_on_delivery' ? 'Pay on Delivery' : 'Pending Verification',
    },
    payment_verified: {
      badge: 'Payment Verified',
      title: `Payment received for ${p.orderNumber}`,
      message: 'Your payment has been verified successfully. Your order is moving forward for fulfillment.',
      payStatus: 'Paid & Verified',
    },
    payment_failed: {
      badge: 'Payment Issue',
      title: `Payment failed for ${p.orderNumber}`,
      message: 'We could not confirm payment for your order. Please retry payment or contact support for assistance.',
      payStatus: 'Failed',
    },
    confirmed: {
      badge: 'Confirmed',
      title: `Order ${p.orderNumber} is confirmed!`,
      message: 'Great news — your order has been confirmed and scheduled with the seller.',
      payStatus: p.paymentStatus || (p.paymentMethod === 'cash_on_delivery' ? 'Cash on Delivery' : 'Verified'),
    },
    seller_accepted: {
      badge: 'Seller Accepted',
      title: `Seller accepted order ${p.orderNumber}`,
      message: `Your seller (${p.sellerNames}) has accepted your order and is getting it ready.`,
      payStatus: p.paymentStatus || 'Verified',
    },
    preparing: {
      badge: 'Preparing',
      title: `Order ${p.orderNumber} is being prepared`,
      message: 'Your items are currently being packed carefully for dispatch.',
      payStatus: p.paymentStatus || 'Verified',
    },
    dispatched: {
      badge: 'Dispatched',
      title: `Order ${p.orderNumber} is on the way!`,
      message: 'Your order has been handed to the courier and is heading to your delivery address.',
      payStatus: p.paymentStatus || 'Verified',
    },
    delivered: {
      badge: 'Delivered',
      title: `Order ${p.orderNumber} delivered`,
      message: 'Your order has been marked delivered. Thank you for buying smart on Kisakye Market!',
      payStatus: 'Completed',
    },
    cancelled: {
      badge: 'Cancelled',
      title: `Order ${p.orderNumber} was cancelled`,
      message: 'Your order has been cancelled. If you already paid, please reach out so our team can assist with a refund.',
      payStatus: p.paymentStatus || 'Cancelled',
    },
    refunded: {
      badge: 'Refund Processed',
      title: `Refund processed for ${p.orderNumber}`,
      message: 'Your refund for this order has been processed. Depending on your provider, funds reflect shortly.',
      payStatus: 'Refunded',
    },
  };
  const meta = copyMap[event];
  const imgUrl = p.productImage ? safeHttpsUrl(p.productImage, '') : '';
  const imageHtml = imgUrl
    ? `<div style="margin:12px 0;text-align:center;"><img src="${escapeHtml(imgUrl)}" alt="${escapeHtml(p.productName || 'Ordered item')}" width="140" style="border-radius:10px;border:1px solid #e2e8f0;max-width:100%;height:auto;" /></div>`
    : '';
  const payMethodLabel =
    p.paymentMethod === 'cash_on_delivery' ? 'Cash on Delivery' : 'Mobile Money';

  return {
    subject: `${meta.title} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: meta.title,
      badge: meta.badge,
      heading: meta.title,
      greeting: `Hello ${p.buyerName || 'Valued Customer'},`,
      bodyHtml: `
        <p style="margin:0 0 12px;">${escapeHtml(meta.message)}</p>
        ${imageHtml}
        ${renderKeyValueRows([
          ['Order Number', p.orderNumber, true],
          ['Products', p.productName || p.itemsSummary],
          ['Quantity', `${p.itemCount} item${p.itemCount === 1 ? '' : 's'}`],
          ['Items Subtotal', formatUgx(p.subtotalUgx)],
          ['Delivery Fee', formatUgx(p.deliveryFeeUgx)],
          ['Total Amount', formatUgx(p.totalUgx), true],
          ['Payment Method', payMethodLabel],
          ['Payment Status', meta.payStatus],
          ['Order Status', p.orderStatus],
          ['Seller', p.sellerNames],
          ['Delivery Address', p.deliveryAddress],
          ['Courier', p.courierName],
          ['Tracking Ref', p.trackingRef],
        ])}
        ${
          p.adminNote
            ? `<div style="margin:12px 0;padding:12px 14px;background:#fff7ed;border-left:3px solid ${BRAND_ORANGE};border-radius:6px;color:#7c2d12;font-size:13px;"><strong>Note:</strong> ${escapeHtml(p.adminNote)}</div>`
            : ''
        }`,
      ctaLabel: 'Track / View Order',
      ctaUrl: `${SITE_URL}/?view=orders`,
    }),
  };
}

export function buildSellerAlertEmail(
  event:
    | 'new_order'
    | 'buyer_payment'
    | 'order_cancelled'
    | 'new_message'
    | 'product_approved'
    | 'product_rejected'
    | 'low_stock'
    | 'sub_payment_succeeded'
    | 'sub_expiring_soon'
    | 'sub_expired'
    | 'selling_activated'
    | 'selling_suspended',
  data: {
    shopName: string;
    orderNumber?: string;
    productTitle?: string;
    stockQty?: number;
    amountUgx?: number;
    senderName?: string;
    messagePreview?: string;
    planLabel?: string;
    expiresLabel?: string;
    note?: string;
  },
) {
  const details: Array<[string, string | undefined]> = [['Shop', data.shopName]];
  let badge = 'Seller Alert';
  let title = `Update for ${data.shopName}`;
  let copy = 'There is a new update in your Kisakye Market Seller Hub.';

  switch (event) {
    case 'new_order':
      badge = 'New Order';
      title = `New order ${data.orderNumber || ''} received!`;
      copy = 'A customer just placed an order from your shop. Review and prepare it promptly.';
      details.push(['Order #', data.orderNumber], ['Amount', data.amountUgx ? formatUgx(data.amountUgx) : undefined]);
      break;
    case 'buyer_payment':
      badge = 'Payment Received';
      title = `Payment received for ${data.orderNumber || 'an order'}`;
      copy = 'A buyer payment has been verified for your order.';
      details.push(['Order #', data.orderNumber], ['Amount', data.amountUgx ? formatUgx(data.amountUgx) : undefined]);
      break;
    case 'order_cancelled':
      badge = 'Cancelled';
      title = `Order ${data.orderNumber || ''} was cancelled`;
      copy = 'An order involving your shop has been cancelled.';
      details.push(['Order #', data.orderNumber]);
      break;
    case 'new_message':
      badge = 'New Message';
      title = `New message from ${data.senderName || 'a buyer'}`;
      copy = data.messagePreview ? `"${data.messagePreview}"` : 'You have a new message waiting in your inbox.';
      details.push(['Product', data.productTitle]);
      break;
    case 'product_approved':
      badge = 'Listing Approved';
      title = `Product approved: ${data.productTitle || 'your listing'}`;
      copy = 'Your product listing is now live on Kisakye Market.';
      break;
    case 'product_rejected':
      badge = 'Listing Update';
      title = `Product needs attention: ${data.productTitle || 'your listing'}`;
      copy = data.note || 'Your product listing was hidden or rejected. Update it in Seller Hub.';
      break;
    case 'low_stock':
      badge = 'Low Stock';
      title = `Low stock alert: ${data.productTitle || 'Product'}`;
      copy = `Your product has only ${data.stockQty ?? 0} unit(s) left. Restock soon to avoid missing sales.`;
      break;
    case 'sub_payment_succeeded':
      badge = 'Subscription Paid';
      title = `Subscription payment received (${data.planLabel || 'Seller Plan'})`;
      copy = 'We have verified your seller subscription payment.';
      details.push(['Plan', data.planLabel], ['Amount', data.amountUgx ? formatUgx(data.amountUgx) : undefined], ['Valid until', data.expiresLabel]);
      break;
    case 'sub_expiring_soon':
      badge = 'Renewal Reminder';
      title = `Your ${data.planLabel || 'seller'} subscription expires soon`;
      copy = `Renew before ${data.expiresLabel || 'expiry'} to keep all your listings visible on Kisakye Market.`;
      details.push(['Plan', data.planLabel], ['Expires', data.expiresLabel]);
      break;
    case 'sub_expired':
      badge = 'Subscription Expired';
      title = 'Your seller subscription has expired';
      copy = 'Renew your Daily (UGX 1,000), Weekly (UGX 2,500), or Monthly (UGX 4,500) plan to keep selling.';
      break;
    case 'selling_activated':
      badge = 'Selling Active';
      title = `Selling access activated for ${data.shopName}`;
      copy = 'Your storefront is live and ready to receive orders.';
      break;
    case 'selling_suspended':
      badge = 'Suspended';
      title = `Selling access suspended for ${data.shopName}`;
      copy = data.note || 'Your selling access is temporarily paused. Contact support for help.';
      break;
  }

  return {
    subject: `${title} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: title,
      badge,
      heading: title,
      bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(copy)}</p>${renderKeyValueRows(details)}`,
      ctaLabel: 'Open Seller Hub',
      ctaUrl: SITE_URL,
    }),
  };
}

export function buildSubscriptionEmail(
  event: 'payment_confirmed' | 'activated' | 'reminder_3d' | 'reminder_1d' | 'expired' | 'renewed',
  data: { shopName: string; planLabel: string; amountUgx: number; durationDays: number; expiresLabel: string; paymentRef?: string },
) {
  const map: Record<typeof event, { badge: string; title: string; copy: string }> = {
    payment_confirmed: {
      badge: 'Payment Confirmed',
      title: `Subscription payment confirmed (${data.planLabel})`,
      copy: 'Your payment has been verified securely by Kisakye Market.',
    },
    activated: {
      badge: 'Active',
      title: `${data.planLabel} activated for ${data.shopName}`,
      copy: 'Your seller subscription is now active and you can publish live products.',
    },
    reminder_3d: {
      badge: '3 Days Left',
      title: `Renewal reminder: 3 days left on ${data.planLabel}`,
      copy: 'Renew early to keep your shop listings live without interruption.',
    },
    reminder_1d: {
      badge: '1 Day Left',
      title: `Urgent: ${data.planLabel} expires tomorrow`,
      copy: 'Renew today so buyers can continue viewing and ordering your products.',
    },
    expired: {
      badge: 'Expired',
      title: `Your ${data.planLabel} has expired`,
      copy: 'Your subscription period ended. Renew any time: Daily UGX 1,000, Weekly UGX 2,500, or Monthly UGX 4,500.',
    },
    renewed: {
      badge: 'Renewed',
      title: `${data.planLabel} renewed for ${data.shopName}`,
      copy: 'Thank you for renewing! Your seller access has been extended.',
    },
  };
  const m = map[event];
  return {
    subject: `${m.title} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: m.title,
      badge: m.badge,
      heading: m.title,
      bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(m.copy)}</p>${renderKeyValueRows([
        ['Shop', data.shopName],
        ['Plan', data.planLabel],
        ['Amount', formatUgx(data.amountUgx), true],
        ['Duration', `${data.durationDays} day${data.durationDays === 1 ? '' : 's'}`],
        ['Reference', data.paymentRef],
        ['Expires', data.expiresLabel],
      ])}`,
      ctaLabel: 'Manage Subscription',
      ctaUrl: SITE_URL,
    }),
  };
}

export function buildAccountSecurityEmail(
  event:
    | 'password_reset'
    | 'password_changed'
    | 'new_login'
    | 'email_changed'
    | 'security_alert'
    | 'account_suspended'
    | 'account_restored',
  data: { name: string; detail?: string },
) {
  const map: Record<typeof event, { badge: string; title: string; copy: string }> = {
    password_reset: {
      badge: 'Password Reset',
      title: 'Password reset requested',
      copy: 'A password reset was requested for your Kisakye Market account. Note: Google Sign-In accounts manage passwords directly in Google Account Security.',
    },
    password_changed: {
      badge: 'Security Update',
      title: 'Your password was changed',
      copy: 'This confirms a password change notice on your account. If this was not you, contact support immediately.',
    },
    new_login: {
      badge: 'New Sign-In',
      title: 'New sign-in to your Kisakye Market account',
      copy: 'We noticed a new sign-in to your account. If this was you, no action is needed.',
    },
    email_changed: {
      badge: 'Email Updated',
      title: 'Your email address was updated',
      copy: 'Your account contact email has been updated.',
    },
    security_alert: {
      badge: 'Security Alert',
      title: 'Account security notice',
      copy: 'There was an important security event on your Kisakye Market account.',
    },
    account_suspended: {
      badge: 'Suspended',
      title: 'Your account has been suspended',
      copy: 'Your account access has been paused. Contact support to review your account.',
    },
    account_restored: {
      badge: 'Restored',
      title: 'Your account has been restored',
      copy: 'Good news — your Kisakye Market account access has been restored.',
    },
  };
  const m = map[event];
  return {
    subject: `${m.title} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: m.title,
      badge: m.badge,
      heading: m.title,
      greeting: `Hello ${data.name || 'Member'},`,
      bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(m.copy)}</p>${
        data.detail ? `<p style="margin:0;color:#475569;font-size:13px;">${escapeHtml(data.detail)}</p>` : ''
      }`,
      ctaLabel: 'Review Account Security',
      ctaUrl: SITE_URL,
      footnote: 'If you did not recognize this activity, call 0755 576 121 or email friekynationz12@gmail.com immediately.',
    }),
  };
}

export function buildAdminNotificationEmail(
  event:
    | 'new_buyer'
    | 'new_seller'
    | 'new_order'
    | 'payment_succeeded'
    | 'payment_failed'
    | 'refund_requested'
    | 'sub_payment'
    | 'suspicious_activity'
    | 'customer_complaint',
  data: { summary: string; actor?: string; reference?: string; amountUgx?: number; details?: string },
) {
  const isCritical =
    event === 'payment_failed' || event === 'refund_requested' || event === 'suspicious_activity' || event === 'customer_complaint';
  const titleMap: Record<typeof event, string> = {
    new_buyer: 'New buyer registered',
    new_seller: 'New seller registration submitted',
    new_order: 'New customer order placed',
    payment_succeeded: 'Payment succeeded',
    payment_failed: 'Payment failed',
    refund_requested: 'Refund requested',
    sub_payment: 'Seller subscription payment',
    suspicious_activity: 'Suspicious activity detected',
    customer_complaint: 'Customer complaint submitted',
  };
  const title = titleMap[event];
  return {
    isCritical,
    subject: `[Admin] ${title}${data.reference ? ` (${data.reference})` : ''} — Kisakye Market`,
    html: renderBrandedEmail({
      preheader: title,
      badge: isCritical ? 'Priority Alert' : 'Admin Notice',
      heading: title,
      bodyHtml: `<p style="margin:0 0 12px;">${escapeHtml(data.summary)}</p>${renderKeyValueRows([
        ['Reference', data.reference],
        ['User / Shop', data.actor],
        ['Amount', data.amountUgx ? formatUgx(data.amountUgx) : undefined],
        ['Details', data.details],
      ])}`,
      ctaLabel: 'Open Admin Dashboard',
      ctaUrl: SITE_URL,
    }),
  };
}
