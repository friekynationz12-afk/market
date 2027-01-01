import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  buildAccountSecurityEmail,
  buildAdminNotificationEmail,
  buildBuyerWelcomeEmail,
  buildOrderEmail,
  buildSellerAlertEmail,
  buildSellerStatusEmail,
  buildSellerWelcomeEmail,
  buildSubscriptionEmail,
  buildVerificationEmail,
  consumeEmailVerificationToken,
  createEmailVerificationToken,
  escapeHtml,
  getAdminEmailSettings,
  getEmailLogs,
  getEmailStats,
  isCustomEmailVerified,
  isValidEmail,
  readEmailSecret,
  renderBrandedEmail,
  sendKisakyeEmail,
  updateAdminEmailSettings,
  type AdminEmailSettings,
  type OrderEmailEvent,
} from './server/emailSystem.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const ADMIN_EMAIL = 'friekynationz12@gmail.com';
const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const ALLOWED_SSENTEZO_HOSTS = new Set(['wallet.ssentezo.com', 'devwallet.ssentezo.com']);

type PlanId = 'daily' | 'weekly' | 'monthly';

interface PlanSpec {
  id: PlanId;
  label: string;
  amountUgx: number;
  durationDays: number;
}

const PLAN_SPECS: Record<PlanId, PlanSpec> = {
  daily: { id: 'daily', label: 'Daily Plan', amountUgx: 1000, durationDays: 1 },
  weekly: { id: 'weekly', label: 'Weekly Plan', amountUgx: 2500, durationDays: 7 },
  monthly: { id: 'monthly', label: 'Monthly Plan', amountUgx: 4500, durationDays: 30 },
};

interface VerifiedToken {
  uid: string;
  email: string;
  emailVerified: boolean;
}

interface PendingTx {
  externalReference: string;
  uid: string;
  plan: PlanId;
  amountUgx: number;
  durationDays: number;
  msisdn: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  ssentezoWalletReference: string | null;
  financialTransactionId: string | null;
  createdAt: number;
}

// Read Firebase projectId from local config (public identifier, not a secret)
function readFirebaseProjectId(): string {
  try {
    const raw = fs.readFileSync(path.resolve(__dirname, 'firebase-applet-config.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string };
    return parsed.projectId || '';
  } catch {
    return '';
  }
}

const FIREBASE_PROJECT_ID = readFirebaseProjectId();

// Validate Ssentezo base URL against explicit allowlist to prevent SSRF
function getSsentezoBaseUrl(): string {
  const configured = readSecretEnv('SSENTEZO_BASE_URL') || 'https://wallet.ssentezo.com/api';
  try {
    const u = new URL(configured);
    if (u.protocol !== 'https:' || !ALLOWED_SSENTEZO_HOSTS.has(u.hostname)) {
      return 'https://wallet.ssentezo.com/api';
    }
    const cleanPath = u.pathname.replace(/\/+$/, '');
    if (!cleanPath || cleanPath === '') {
      u.pathname = '/api';
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return 'https://wallet.ssentezo.com/api';
  }
}

function readSecretEnv(name: string): string {
  const raw = (process.env[name] || '')
    .replace(/[\u200B-\u200D\uFEFF\r\n\t]/g, '')
    .trim();
  return raw.replace(/^["'](.*)["']$/, '$1').trim();
}

function isSsentezoConfigured(): boolean {
  return Boolean(readSecretEnv('SSENTEZO_API_USER') && readSecretEnv('SSENTEZO_API_KEY'));
}

function getSsentezoHeaders(): Record<string, string> {
  const user = readSecretEnv('SSENTEZO_API_USER');
  const key = readSecretEnv('SSENTEZO_API_KEY');
  const encoded = Buffer.from(`${user}:${key}`).toString('base64');
  return {
    Authorization: `Basic ${encoded}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
}

function extractSsentezoErrorParts(
  json: {
    message?: string;
    error?: string;
    errorCode?: string;
    code?: string;
    error_code?: string;
  },
  fallback: string,
) {
  const rawMsg = json.message || json.error || fallback;
  const code = json.errorCode || json.code || json.error_code || '';
  const host = (() => {
    try {
      return new URL(getSsentezoBaseUrl()).hostname;
    } catch {
      return 'wallet.ssentezo.com';
    }
  })();
  return { rawMsg, code, host };
}

function isInvalidIpError(
  json: {
    message?: string;
    error?: string;
    errorCode?: string;
    code?: string;
    error_code?: string;
  },
  fallback: string,
): boolean {
  const { rawMsg, code } = extractSsentezoErrorParts(json, fallback);
  return /invalid[\s_]*ip|ip[\s_]*not[\s_]*(allowed|whitelisted|authorized)/i.test(
    `${rawMsg} ${code}`,
  );
}

function formatSsentezoError(
  status: number,
  json: {
    message?: string;
    error?: string;
    errorCode?: string;
    code?: string;
    error_code?: string;
  },
  fallback: string,
  outboundIp?: string | null,
): string {
  const { rawMsg, code, host } = extractSsentezoErrorParts(json, fallback);

  if (/ORGANIZATION_SUSPENDED/i.test(`${rawMsg} ${code}`)) {
    return `Ssentezo rejected the request (${code || 'ORGANIZATION_SUSPENDED'}): your Ssentezo organization is currently suspended. Contact Ssentezo support to reactivate it.`;
  }
  if (isInvalidIpError(json, fallback)) {
    const ipPart = outboundIp ? ` (${outboundIp})` : '';
    const actionPart = outboundIp
      ? `Whitelist ${outboundIp} in your Ssentezo dashboard at wallet.ssentezo.com (keep any existing preview IP, or ask Ssentezo support to allow dynamic Cloud Run IPs).`
      : 'Open Admin Dashboard → Settings to view this server’s outbound IP and whitelist it at wallet.ssentezo.com.';
    return `Ssentezo blocked this server’s IP${ipPart} on ${host} (HTTP ${status} INVALID_IP_ADDRESS). Your API credentials are valid — ${actionPart}`;
  }
  if (
    status === 401 ||
    status === 403 ||
    /unauthorized|invalid_user_or_key|missing_user_or_key|no_authorization/i.test(`${rawMsg} ${code}`)
  ) {
    const userVal = readSecretEnv('SSENTEZO_API_USER');
    const keyVal = readSecretEnv('SSENTEZO_API_KEY');
    const hints: string[] = [];
    if (userVal.includes(' ')) hints.push('SSENTEZO_API_USER contains a space');
    if (keyVal.includes(' ')) hints.push('SSENTEZO_API_KEY contains a space');
    if (userVal.includes(':')) hints.push('SSENTEZO_API_USER contains a colon (:)');
    if (/^basic\s/i.test(userVal) || /^basic\s/i.test(keyVal)) {
      hints.push('remove the "Basic " prefix — paste the raw API User and API Key');
    }
    if (/INVALID_USER_OR_KEY/i.test(`${rawMsg} ${code}`)) {
      hints.push(
        `confirm these keys belong to ${host} (not ${
          host === 'wallet.ssentezo.com' ? 'sandbox devwallet.ssentezo.com' : 'live wallet.ssentezo.com'
        }) and were not regenerated`,
      );
    }
    const hintStr = hints.length ? ` ${hints.join('; ')}.` : '';
    return `${rawMsg} [HTTP ${status}${code ? ` · ${code}` : ''} on ${host} · user len ${userVal.length}, key len ${keyVal.length}].${hintStr}`;
  }
  return code ? `${rawMsg} (${code})` : rawMsg;
}

async function formatSsentezoErrorWithIp(
  status: number,
  json: {
    message?: string;
    error?: string;
    errorCode?: string;
    code?: string;
    error_code?: string;
  },
  fallback: string,
): Promise<{ message: string; code?: string; outboundIp?: string | null }> {
  if (isInvalidIpError(json, fallback)) {
    const outboundIp = await fetchServerOutboundIp();
    return {
      message: formatSsentezoError(status, json, fallback, outboundIp),
      code: 'INVALID_IP_ADDRESS',
      outboundIp,
    };
  }
  return {
    message: formatSsentezoError(status, json, fallback),
    code: json.errorCode || json.code || json.error_code,
  };
}

function normalizeSsentezoStatus(raw: unknown): PendingTx['status'] {
  const upper = String(raw || 'PENDING').trim().toUpperCase();
  if (['SUCCEEDED', 'SUCCESS', 'SUCCESSFUL', 'COMPLETED', 'COMPLETE', 'PAID'].includes(upper)) {
    return 'SUCCEEDED';
  }
  if (['FAILED', 'FAIL', 'REJECTED', 'CANCELLED', 'CANCELED', 'EXPIRED', 'TIMEOUT'].includes(upper)) {
    return 'FAILED';
  }
  return 'PENDING';
}

let cachedOutboundIp: { value: string | null; expiresAt: number } | null = null;

async function fetchServerOutboundIp(): Promise<string | null> {
  if (cachedOutboundIp && Date.now() < cachedOutboundIp.expiresAt) {
    return cachedOutboundIp.value;
  }
  try {
    const resp = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => ({}))) as { ip?: unknown };
    const ip =
      typeof json.ip === 'string' && /^[0-9a-fA-F.:]{3,45}$/.test(json.ip)
        ? json.ip
        : null;
    cachedOutboundIp = { value: ip, expiresAt: Date.now() + 60 * 1000 };
    return ip;
  } catch {
    return null;
  }
}

function normalizeUgandaMsisdn(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-()]/g, '');
  if (!/^(\+?256|0)7[0-9]{8}$/.test(cleaned)) {
    return null;
  }
  if (cleaned.startsWith('+256')) return cleaned.slice(1);
  if (cleaned.startsWith('256')) return cleaned;
  return `256${cleaned.slice(1)}`;
}

// --- Cached Google public certificates for Firebase ID token verification ---
let cachedCerts: Record<string, string> = {};
let certsExpiresAt = 0;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiresAt && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const resp = await fetch(FIREBASE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Unable to fetch Firebase public keys');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const match = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = match ? Number(match[1]) : 3600;
  cachedCerts = (await resp.json()) as Record<string, string>;
  certsExpiresAt = Date.now() + Math.max(60, maxAgeSec - 30) * 1000;
  return cachedCerts;
}

function base64UrlDecode(input: string): Buffer {
  const pad = '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64');
}

async function verifyFirebaseIdToken(token: string): Promise<VerifiedToken | null> {
  if (!FIREBASE_PROJECT_ID) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(base64UrlDecode(parts[0]).toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    if (header.alg !== 'RS256' || !header.kid) return null;

    const certs = await getGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) return null;

    const signingInput = `${parts[0]}.${parts[1]}`;
    const signature = base64UrlDecode(parts[2]);
    const valid = crypto.verify(
      'RSA-SHA256',
      Buffer.from(signingInput),
      cert,
      signature,
    );
    if (!valid) return null;

    const payload = JSON.parse(base64UrlDecode(parts[1]).toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
    };

    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== FIREBASE_PROJECT_ID) return null;
    if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

    return {
      uid: payload.sub,
      email: typeof payload.email === 'string' ? payload.email : '',
      emailVerified: payload.email_verified === true,
    };
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  auth?: VerifiedToken;
  rawBody?: string;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = await verifyFirebaseIdToken(token);
  if (!verified) {
    res.status(401).json({ error: 'Invalid or expired sign-in token.' });
    return;
  }
  req.auth = verified;
  next();
}

function isAdminUser(auth: VerifiedToken | undefined): boolean {
  return Boolean(auth && auth.emailVerified && auth.email === ADMIN_EMAIL);
}

// Server-side admin passcode lock (extra layer on top of verified Google Admin Auth).
// A configured process.env.ADMIN_PASSCODE always overrides any first-run claimed fallback hash.
let claimedAdminPasscodeHash: string | null = null;
const ADMIN_UNLOCK_TTL_MS = 2 * 60 * 60 * 1000;
const MAX_ADMIN_UNLOCK_SESSIONS = 50;
const adminUnlockSessions = new Map<string, { uid: string; expiresAt: number }>();

const PASSCODE_WINDOW_MS = 15 * 60 * 1000;
const MAX_PASSCODE_FAILURES = 5;
const adminPasscodeAttempts = new Map<string, { count: number; resetAt: number }>();
const momoWebhookHits = new Map<string, { count: number; resetAt: number }>();
const MOMO_RATE_WINDOW_MS = 60 * 1000;
const MAX_MOMO_HITS_PER_MIN = 60;

function hashPasscode(passcode: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  return new Promise((resolve, reject) => {
    crypto.scrypt(passcode, salt, 64, (err, derived) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(`${salt}:${derived.toString('hex')}`);
    });
  });
}

function verifyPasscodeHash(passcode: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return Promise.resolve(false);
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return Promise.resolve(false);
  return new Promise((resolve) => {
    crypto.scrypt(passcode, salt, 64, (err, derived) => {
      if (err) {
        resolve(false);
        return;
      }
      try {
        const expected = Buffer.from(keyHex, 'hex');
        if (expected.length !== derived.length) {
          resolve(false);
          return;
        }
        resolve(crypto.timingSafeEqual(expected, derived));
      } catch {
        resolve(false);
      }
    });
  });
}

function verifyEnvPasscode(passcode: string, envPasscode: string): boolean {
  const a = crypto.createHash('sha256').update(passcode, 'utf8').digest();
  const b = crypto.createHash('sha256').update(envPasscode, 'utf8').digest();
  return crypto.timingSafeEqual(a, b);
}

function getAdminPasscodeSource(): 'env' | 'claimed' | 'none' {
  if (readSecretEnv('ADMIN_PASSCODE')) return 'env';
  if (claimedAdminPasscodeHash) return 'claimed';
  return 'none';
}

function createAdminUnlockToken(uid: string): string {
  const now = Date.now();
  for (const [k, v] of adminUnlockSessions) {
    if (v.expiresAt <= now) adminUnlockSessions.delete(k);
  }
  if (adminUnlockSessions.size >= MAX_ADMIN_UNLOCK_SESSIONS) {
    const oldest = adminUnlockSessions.keys().next().value;
    if (oldest) adminUnlockSessions.delete(oldest);
  }
  const token = crypto.randomBytes(32).toString('hex');
  adminUnlockSessions.set(token, { uid, expiresAt: now + ADMIN_UNLOCK_TTL_MS });
  return token;
}

function isAdminUnlockTokenValid(uid: string, tokenRaw: unknown): boolean {
  const token = typeof tokenRaw === 'string' ? tokenRaw.trim() : '';
  if (!token) return false;
  const session = adminUnlockSessions.get(token);
  if (!session) return false;
  if (session.expiresAt <= Date.now()) {
    adminUnlockSessions.delete(token);
    return false;
  }
  return session.uid === uid;
}

function checkPasscodeRateLimit(uid: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = adminPasscodeAttempts.get(uid);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }
  if (entry.count >= MAX_PASSCODE_FAILURES) {
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)),
    };
  }
  return { allowed: true };
}

function recordPasscodeFailure(uid: string): void {
  const now = Date.now();
  const entry = adminPasscodeAttempts.get(uid);
  if (!entry || entry.resetAt <= now) {
    adminPasscodeAttempts.set(uid, { count: 1, resetAt: now + PASSCODE_WINDOW_MS });
    return;
  }
  entry.count += 1;
}

function clearPasscodeFailures(uid: string): void {
  adminPasscodeAttempts.delete(uid);
}

function getClientIpKey(req: Request): string {
  const raw = String(req.ip || req.socket.remoteAddress || 'unknown').trim();
  return raw.slice(0, 64) || 'unknown';
}

function checkMomoWebhookRateLimit(req: Request): boolean {
  const now = Date.now();
  const key = getClientIpKey(req);
  const entry = momoWebhookHits.get(key);
  if (!entry || entry.resetAt <= now) {
    if (momoWebhookHits.size >= 500) {
      for (const [k, v] of momoWebhookHits) {
        if (v.resetAt <= now) momoWebhookHits.delete(k);
      }
    }
    momoWebhookHits.set(key, { count: 1, resetAt: now + MOMO_RATE_WINDOW_MS });
    return true;
  }
  if (entry.count >= MAX_MOMO_HITS_PER_MIN) return false;
  entry.count += 1;
  return true;
}

function requireAdminUnlocked(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!isAdminUser(req.auth)) {
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  if (!isAdminUnlockTokenValid(req.auth!.uid, req.headers['x-admin-unlock'])) {
    res.status(403).json({
      error: 'Admin dashboard is locked. Enter your admin passcode to continue.',
      passcodeRequired: true,
    });
    return;
  }
  next();
}

function countActiveAdminSessions(): number {
  const now = Date.now();
  let count = 0;
  for (const [k, v] of adminUnlockSessions) {
    if (v.expiresAt <= now) {
      adminUnlockSessions.delete(k);
    } else {
      count += 1;
    }
  }
  return count;
}

function countRecentPasscodeFailures(): number {
  const now = Date.now();
  let total = 0;
  for (const [k, v] of adminPasscodeAttempts) {
    if (v.resetAt <= now) {
      adminPasscodeAttempts.delete(k);
    } else {
      total += v.count;
    }
  }
  return total;
}

// In-memory transaction tracking map (bounded to prevent unbounded growth)
const txStore = new Map<string, PendingTx>();
const MAX_TX_STORE = 500;

function recordTx(tx: PendingTx) {
  if (txStore.size >= MAX_TX_STORE) {
    const oldestKey = txStore.keys().next().value;
    if (oldestKey) txStore.delete(oldestKey);
  }
  txStore.set(tx.externalReference, tx);
}

// Helper to verify live status from Ssentezo API
async function fetchSsentezoStatus(externalReference: string) {
  const baseUrl = getSsentezoBaseUrl();
  const resp = await fetch(
    `${baseUrl}/get_status/${encodeURIComponent(externalReference)}`,
    {
      method: 'POST',
      headers: getSsentezoHeaders(),
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(15000),
    },
  );
  const json = (await resp.json().catch(() => ({}))) as {
    response?: string;
    message?: string;
    error?: string;
    errorCode?: string;
    code?: string;
    error_code?: string;
    data?: {
      transactionStatus?: string;
      ssentezoWalletReference?: string;
      externalId?: string;
      externalReference?: string;
      financialTransactionId?: string | null;
      amount?: number;
      currency?: string;
      msisdn?: string;
    };
  };
  return { ok: resp.ok, status: resp.status, json };
}

// Bounded set for webhook event-id idempotency
const seenWebhookEvents = new Set<string>();
const MAX_SEEN_EVENTS = 500;

function recordWebhookEventId(eventId: string): boolean {
  if (seenWebhookEvents.has(eventId)) return false;
  if (seenWebhookEvents.size >= MAX_SEEN_EVENTS) {
    const oldest = seenWebhookEvents.values().next().value;
    if (oldest) seenWebhookEvents.delete(oldest);
  }
  seenWebhookEvents.add(eventId);
  return true;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (safe for iframe previews and Firebase signInWithPopup)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Webhook route MUST receive raw body for HMAC-SHA256 verification
  app.post(
    '/api/ssentezo/webhook',
    express.raw({ type: 'application/json', limit: '256kb' }),
    async (req: AuthedRequest, res: Response) => {
      const rawBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.from('');
      const rawStr = rawBuf.toString('utf8');

      const webhookSecret = (process.env.SSENTEZO_WEBHOOK_SECRET || '').trim();
      if (webhookSecret) {
        const sigHeader = String(req.headers['ssentezo-signature'] || '').trim();
        const timestamp = String(req.headers['ssentezo-timestamp'] || '').trim();
        const eventId = String(req.headers['ssentezo-event-id'] || '').trim();
        if (!sigHeader || !timestamp || !eventId) {
          res.status(401).json({ error: 'Missing webhook signature headers.' });
          return;
        }
        const tsNum = Number(timestamp);
        const tsMs = Number.isFinite(tsNum)
          ? tsNum > 1e12
            ? tsNum
            : tsNum * 1000
          : Date.parse(timestamp);
        if (!Number.isFinite(tsMs) || Math.abs(Date.now() - tsMs) > 5 * 60 * 1000) {
          res.status(401).json({ error: 'Webhook timestamp outside 5-minute window.' });
          return;
        }
        const expectedHex = crypto
          .createHmac('sha256', webhookSecret)
          .update(`${timestamp}.${eventId}.${rawStr}`)
          .digest('hex');
        const expected = Buffer.from(`v1=${expectedHex}`, 'utf8');
        const received = Buffer.from(sigHeader, 'utf8');
        if (expected.length !== received.length || !crypto.timingSafeEqual(expected, received)) {
          res.status(401).json({ error: 'Invalid webhook signature.' });
          return;
        }
        if (!recordWebhookEventId(eventId)) {
          res.status(200).json({ received: true, duplicate: true });
          return;
        }
      }

      let payload: { data?: { externalReference?: string; externalId?: string } } = {};
      try {
        payload = JSON.parse(rawStr) as typeof payload;
      } catch {
        res.status(400).json({ error: 'Invalid JSON payload.' });
        return;
      }

      const extRef = String(
        payload.data?.externalReference || payload.data?.externalId || '',
      ).trim();

      if (!/^[A-Za-z0-9_\-]{3,80}$/.test(extRef)) {
        res.status(200).json({ received: true, verified: false });
        return;
      }

      // Never trust the webhook payload alone — verify directly via get_status
      if (isSsentezoConfigured()) {
        try {
          const { ok, json } = await fetchSsentezoStatus(extRef);
          const data = json.data;
          if (ok && data) {
            const existing = txStore.get(extRef);
            const normalizedStatus = normalizeSsentezoStatus(data.transactionStatus);
            if (existing) {
              existing.status = normalizedStatus;
              existing.ssentezoWalletReference = data.ssentezoWalletReference || null;
              existing.financialTransactionId = data.financialTransactionId || null;
            }
          }
        } catch {
          // Return 200 to avoid storm; client polling will also verify directly
        }
      }

      res.status(200).json({ received: true });
    },
  );

  app.use(express.json({ limit: '128kb' }));

  // Unsigned callback endpoint for Ssentezo deposit success_callback / failure_callback
  // (Per Ssentezo docs, deposit callbacks are unsigned single POSTs — never trust payload alone!)
  app.post('/api/ssentezo/callback', async (req: Request, res: Response) => {
    const body = (req.body || {}) as {
      externalReference?: string;
      externalId?: string;
      data?: { externalReference?: string; externalId?: string };
    };
    const extRef = String(
      body.data?.externalReference ||
        body.data?.externalId ||
        body.externalReference ||
        body.externalId ||
        '',
    ).trim();

    if (/^[A-Za-z0-9_\-]{3,80}$/.test(extRef) && isSsentezoConfigured()) {
      try {
        const { ok, json } = await fetchSsentezoStatus(extRef);
        const data = json.data;
        if (ok && data) {
          const existing = txStore.get(extRef);
          if (existing) {
            existing.status = normalizeSsentezoStatus(data.transactionStatus);
            existing.ssentezoWalletReference = data.ssentezoWalletReference || null;
            existing.financialTransactionId = data.financialTransactionId || null;
          }
        }
      } catch {
        // Acknowledge callback cleanly; client polling verifies directly too
      }
    }
    res.status(200).json({ received: true });
  });

  // Check whether Ssentezo keys are configured (boolean only, never leaks secrets)
  app.get('/api/ssentezo/config', (_req: Request, res: Response) => {
    res.json({
      configured: isSsentezoConfigured(),
      provider: 'ssentezo',
      currency: 'UGX',
    });
  });

  // Initiate a Ssentezo Mobile Money subscription collection (C2B prompt)
  app.post('/api/ssentezo/deposit', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isSsentezoConfigured()) {
      res.status(503).json({
        error:
          'Ssentezo API credentials are not configured yet. Add SSENTEZO_API_USER and SSENTEZO_API_KEY in Settings → Secrets.',
        code: 'NOT_CONFIGURED',
      });
      return;
    }

    const body = req.body as {
      plan?: string;
      msisdn?: string;
      sellerShopName?: string;
    };

    const planId = String(body.plan || '') as PlanId;
    const plan = PLAN_SPECS[planId];
    if (!plan) {
      res.status(400).json({ error: 'Select a valid plan (daily, weekly, or monthly).' });
      return;
    }

    const msisdn = normalizeUgandaMsisdn(String(body.msisdn || ''));
    if (!msisdn) {
      res.status(400).json({
        error: 'Enter a valid Ugandan Mobile Money number (e.g. 0755576121 or 256772123456).',
      });
      return;
    }

    const uid = req.auth!.uid;
    const shopLabel = String(body.sellerShopName || 'Kisakye Seller')
      .replace(/[^A-Za-z0-9\s\-_]/g, '')
      .trim()
      .slice(0, 40);
    const randSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const externalReference = `KM-${plan.id.toUpperCase()}-${Date.now().toString().slice(-8)}-${randSuffix}`;

    const appUrl = (process.env.APP_URL || '').trim();
    const callbackUrl =
      appUrl.startsWith('https://') &&
      !appUrl.includes('MY_APP_URL') &&
      !appUrl.includes('localhost') &&
      !appUrl.includes('127.0.0.1')
        ? `${appUrl.replace(/\/+$/, '')}/api/ssentezo/callback`
        : undefined;

    const depositPayload: Record<string, unknown> = {
      externalReference,
      msisdn,
      amount: plan.amountUgx,
      currency: 'UGX',
      reason: `Kisakye Digital Gadgets ${plan.label} - ${shopLabel}`,
      name: shopLabel,
    };
    if (callbackUrl) {
      depositPayload.success_callback = callbackUrl;
      depositPayload.failure_callback = callbackUrl;
    }

    try {
      const baseUrl = getSsentezoBaseUrl();
      const resp = await fetch(`${baseUrl}/deposit`, {
        method: 'POST',
        headers: getSsentezoHeaders(),
        body: JSON.stringify(depositPayload),
        signal: AbortSignal.timeout(20000),
      });

      const json = (await resp.json().catch(() => ({}))) as {
        response?: string;
        message?: string;
        error?: string;
        errorCode?: string;
        code?: string;
        error_code?: string;
        data?: {
          transactionStatus?: string;
          ssentezoWalletReference?: string;
        };
      };

      if (!resp.ok || json.response === 'ERROR') {
        const formatted = await formatSsentezoErrorWithIp(
          resp.status,
          json,
          'Ssentezo rejected the payment request.',
        );
        res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 502).json({
          error: formatted.message,
          ...(formatted.code ? { code: formatted.code } : {}),
          ...(formatted.outboundIp ? { outboundIp: formatted.outboundIp } : {}),
        });
        return;
      }

      const status = normalizeSsentezoStatus(json.data?.transactionStatus);

      recordTx({
        externalReference,
        uid,
        plan: plan.id,
        amountUgx: plan.amountUgx,
        durationDays: plan.durationDays,
        msisdn,
        status,
        ssentezoWalletReference: json.data?.ssentezoWalletReference || null,
        financialTransactionId: null,
        createdAt: Date.now(),
      });

      res.json({
        externalReference,
        plan: plan.id,
        amountUgx: plan.amountUgx,
        durationDays: plan.durationDays,
        msisdn,
        status,
        ssentezoWalletReference: json.data?.ssentezoWalletReference || null,
        message: 'Check your phone and enter your Mobile Money PIN to approve the payment.',
      });
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'Ssentezo took too long to respond. Please check your phone for a Mobile Money prompt before retrying.'
          : 'Unable to reach Ssentezo right now. Please try again in a moment.',
      });
    }
  });

  // Verify transaction status directly against Ssentezo get_status API
  app.post(
    '/api/ssentezo/status/:externalReference',
    requireAuth,
    async (req: AuthedRequest, res: Response) => {
      if (!isSsentezoConfigured()) {
        res.status(503).json({
          error: 'Ssentezo API credentials are not configured yet.',
          code: 'NOT_CONFIGURED',
        });
        return;
      }

      const extRef = String(req.params.externalReference || '').trim();
      if (!/^[A-Za-z0-9_\-\s]{3,80}$/.test(extRef)) {
        res.status(400).json({ error: 'Invalid transaction reference.' });
        return;
      }

      const tracked = txStore.get(extRef);
      if (tracked && tracked.uid !== req.auth!.uid && !isAdminUser(req.auth)) {
        res.status(403).json({ error: 'Forbidden.' });
        return;
      }

      try {
        const { ok, status: httpStatus, json } = await fetchSsentezoStatus(extRef);
        const data = json.data;
        if (!ok || !data) {
          const msg = String(json.message || '');
          const isRecentTx = Boolean(tracked && Date.now() - tracked.createdAt < 2 * 60 * 1000);
          if (isRecentTx && (httpStatus === 404 || /not\s*found|pending|processing/i.test(msg))) {
            res.json({
              status: 'PENDING',
              verified: false,
              pendingPropagation: true,
              externalReference: extRef,
              amount: tracked?.amountUgx || 0,
              currency: 'UGX',
              msisdn: tracked?.msisdn || '',
              ssentezoWalletReference: tracked?.ssentezoWalletReference || null,
              financialTransactionId: null,
            });
            return;
          }
          const formatted = await formatSsentezoErrorWithIp(
            httpStatus,
            json,
            'Could not retrieve transaction status from Ssentezo.',
          );
          res.status(httpStatus >= 400 && httpStatus < 600 ? httpStatus : 502).json({
            error: formatted.message,
            ...(formatted.code ? { code: formatted.code } : {}),
            ...(formatted.outboundIp ? { outboundIp: formatted.outboundIp } : {}),
          });
          return;
        }

        const status = normalizeSsentezoStatus(data.transactionStatus);
        const amount = Number(data.amount || 0);
        const currency = String(data.currency || '').toUpperCase();

        const amountMatches = tracked ? amount === tracked.amountUgx : amount >= 1000;
        const verified = status === 'SUCCEEDED' && currency === 'UGX' && amountMatches;

        if (tracked) {
          tracked.status = status;
          tracked.ssentezoWalletReference = data.ssentezoWalletReference || null;
          tracked.financialTransactionId = data.financialTransactionId || null;
        }

        res.json({
          status,
          verified,
          externalReference: extRef,
          amount,
          currency,
          msisdn: data.msisdn || '',
          ssentezoWalletReference: data.ssentezoWalletReference || null,
          financialTransactionId: data.financialTransactionId || null,
        });
      } catch {
        res.status(502).json({ error: 'Unable to check status with Ssentezo right now.' });
      }
    },
  );

  // Admin-only: Check secondary admin passcode status
  app.get('/api/admin/passcode/status', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const source = getAdminPasscodeSource();
    const unlocked = isAdminUnlockTokenValid(req.auth!.uid, req.headers['x-admin-unlock']);
    res.json({
      configured: source !== 'none',
      source,
      unlocked,
    });
  });

  // Admin-only: Security & system readiness summary (never returns secret values)
  app.get('/api/admin/security-overview', requireAuth, requireAdminUnlocked, (_req: AuthedRequest, res: Response) => {
    const passcodeSource = getAdminPasscodeSource();
    res.json({
      adminEmail: ADMIN_EMAIL,
      passcodeSource,
      passcodeTtlMinutes: Math.round(ADMIN_UNLOCK_TTL_MS / 60000),
      activeUnlockSessions: countActiveAdminSessions(),
      recentFailedPasscodeAttempts: countRecentPasscodeFailures(),
      ssentezoConfigured: isSsentezoConfigured(),
      ssentezoWebhookConfigured: Boolean(readSecretEnv('SSENTEZO_WEBHOOK_SECRET')),
      pesapalConfigured: Boolean(
        readSecretEnv('PESAPAL_CONSUMER_KEY') && readSecretEnv('PESAPAL_CONSUMER_SECRET'),
      ),
      momoAutoSyncConfigured: Boolean(readSecretEnv('MOMO_WEBHOOK_SECRET')),
      emailConfigured: Boolean(readSecretEnv('RESEND_API_KEY')),
      twaConfigured: Boolean(
        readSecretEnv('TWA_PACKAGE_NAME') && readSecretEnv('TWA_SHA256_FINGERPRINTS'),
      ),
    });
  });

  // Admin-only: One-time first-run passcode setup (only when ADMIN_PASSCODE env is unset and unclaimed)
  app.post('/api/admin/passcode/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const ipKey = `setup-ip:${getClientIpKey(req)}`;
    const ipRate = checkPasscodeRateLimit(ipKey);
    if (!ipRate.allowed) {
      res.status(429).json({ error: 'Too many requests. Please try again later.' });
      return;
    }
    if (getAdminPasscodeSource() !== 'none') {
      res.status(409).json({
        error: 'An admin passcode is already configured. Please enter it to unlock.',
      });
      return;
    }
    const body = (req.body || {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (passcode.length < 8 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode must be between 8 and 64 characters.' });
      return;
    }
    try {
      const hashed = await hashPasscode(passcode);
      if (getAdminPasscodeSource() !== 'none') {
        res.status(409).json({ error: 'Admin passcode was already configured.' });
        return;
      }
      claimedAdminPasscodeHash = hashed;
      clearPasscodeFailures(req.auth!.uid);
      clearPasscodeFailures(ipKey);
      const unlockToken = createAdminUnlockToken(req.auth!.uid);
      res.json({ unlocked: true, unlockToken, source: 'claimed' });
    } catch {
      res.status(500).json({ error: 'Could not save admin passcode.' });
    }
  });

  // Admin-only: Verify secondary admin passcode (UID + IP rate-limited, timing-safe)
  app.post('/api/admin/passcode/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const uid = req.auth!.uid;
    const ipKey = `verify-ip:${getClientIpKey(req)}`;
    const uidRate = checkPasscodeRateLimit(uid);
    const ipRate = checkPasscodeRateLimit(ipKey);
    if (!uidRate.allowed || !ipRate.allowed) {
      const retrySec = Math.max(uidRate.retryAfterSec || 0, ipRate.retryAfterSec || 0, 60);
      const mins = Math.max(1, Math.ceil(retrySec / 60));
      res.status(429).json({
        error: `Too many incorrect attempts. Try again in ${mins} minute${mins === 1 ? '' : 's'}.`,
      });
      return;
    }
    const source = getAdminPasscodeSource();
    if (source === 'none') {
      res.status(409).json({ error: 'No admin passcode is set yet. Please set one first.' });
      return;
    }
    const body = (req.body || {}) as { passcode?: unknown };
    const passcode = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (!passcode || passcode.length > 64) {
      res.status(400).json({ error: 'Enter your admin passcode.' });
      return;
    }

    const valid =
      source === 'env'
        ? verifyEnvPasscode(passcode, readSecretEnv('ADMIN_PASSCODE'))
        : claimedAdminPasscodeHash
        ? await verifyPasscodeHash(passcode, claimedAdminPasscodeHash)
        : false;

    if (!valid) {
      recordPasscodeFailure(uid);
      recordPasscodeFailure(ipKey);
      res.status(401).json({ error: 'Incorrect admin passcode. Please try again.' });
      return;
    }

    clearPasscodeFailures(uid);
    clearPasscodeFailures(ipKey);
    const unlockToken = createAdminUnlockToken(uid);
    res.json({ unlocked: true, unlockToken, source });
  });

  // Admin-only: Lock / revoke current unlock session token
  app.post('/api/admin/passcode/lock', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const token = typeof req.headers['x-admin-unlock'] === 'string' ? req.headers['x-admin-unlock'].trim() : '';
    if (token) {
      const existing = adminUnlockSessions.get(token);
      if (existing && existing.uid === req.auth!.uid) {
        adminUnlockSessions.delete(token);
      }
    }
    res.json({ unlocked: false });
  });

  // Admin-only: Read Ssentezo Wallet UGX balance
  app.get('/api/ssentezo/balance', requireAuth, requireAdminUnlocked, async (_req: AuthedRequest, res: Response) => {
    if (!isSsentezoConfigured()) {
      res.json({ configured: false });
      return;
    }

    try {
      const baseUrl = getSsentezoBaseUrl();
      const resp = await fetch(`${baseUrl}/acc_balance`, {
        method: 'POST',
        headers: getSsentezoHeaders(),
        body: JSON.stringify({ currency: 'UGX' }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        response?: string;
        message?: string;
        error?: string;
        errorCode?: string;
        code?: string;
        error_code?: string;
        data?: unknown;
      };
      if (!resp.ok || json.response === 'ERROR') {
        const formatted = await formatSsentezoErrorWithIp(
          resp.status,
          json,
          'Could not fetch Ssentezo balance.',
        );
        res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 502).json({
          configured: true,
          error: formatted.message,
          ...(formatted.code ? { code: formatted.code } : {}),
          ...(formatted.outboundIp ? { outboundIp: formatted.outboundIp } : {}),
        });
        return;
      }
      res.json({ configured: true, data: json.data });
    } catch {
      res.status(502).json({ configured: true, error: 'Failed to contact Ssentezo API.' });
    }
  });

  // Admin-only: Live connection & outbound IP diagnostics for published vs preview debugging
  app.get('/api/ssentezo/diagnostics', requireAuth, requireAdminUnlocked, async (_req: AuthedRequest, res: Response) => {

    const configured = isSsentezoConfigured();
    const webhookConfigured = Boolean(readSecretEnv('SSENTEZO_WEBHOOK_SECRET'));
    const baseUrl = getSsentezoBaseUrl();
    const host = (() => {
      try {
        return new URL(baseUrl).hostname;
      } catch {
        return 'wallet.ssentezo.com';
      }
    })();

    const outboundIp = await fetchServerOutboundIp();

    if (!configured) {
      res.json({
        configured: false,
        host,
        outboundIp,
        webhookConfigured,
        balanceOk: false,
        balanceMessage:
          'SSENTEZO_API_USER and/or SSENTEZO_API_KEY are missing in this environment.',
      });
      return;
    }

    try {
      const resp = await fetch(`${baseUrl}/acc_balance`, {
        method: 'POST',
        headers: getSsentezoHeaders(),
        body: JSON.stringify({ currency: 'UGX' }),
        signal: AbortSignal.timeout(12000),
      });
      const json = (await resp.json().catch(() => ({}))) as {
        response?: string;
        message?: string;
        error?: string;
        errorCode?: string;
        code?: string;
        error_code?: string;
      };
      if (!resp.ok || json.response === 'ERROR') {
        let extraHint = '';
        const errCode = `${json.errorCode || json.code || json.error_code || ''} ${json.message || json.error || ''}`;
        if (/INVALID_USER_OR_KEY/i.test(errCode)) {
          const altBaseUrl =
            host === 'wallet.ssentezo.com'
              ? 'https://devwallet.ssentezo.com/api'
              : 'https://wallet.ssentezo.com/api';
          const altHost = new URL(altBaseUrl).hostname;
          try {
            const altResp = await fetch(`${altBaseUrl}/acc_balance`, {
              method: 'POST',
              headers: getSsentezoHeaders(),
              body: JSON.stringify({ currency: 'UGX' }),
              signal: AbortSignal.timeout(8000),
            });
            const altJson = (await altResp.json().catch(() => ({}))) as { response?: string };
            if (altResp.ok && altJson.response !== 'ERROR') {
              extraHint = ` IMPORTANT: These keys ARE VALID on ${altHost}! Update SSENTEZO_BASE_URL to ${altBaseUrl} (or paste keys from ${host}) in Settings → Secrets.`;
            }
          } catch {
            // Ignore probe failure
          }
        }
        res.json({
          configured: true,
          host,
          outboundIp,
          webhookConfigured,
          balanceOk: false,
          balanceMessage:
            formatSsentezoError(
              resp.status,
              json,
              `Ssentezo returned HTTP ${resp.status}.`,
              outboundIp,
            ) + extraHint,
        });
        return;
      }
      res.json({
        configured: true,
        host,
        outboundIp,
        webhookConfigured,
        balanceOk: true,
        balanceMessage: 'Connected & Live on Ssentezo API.',
      });
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.json({
        configured: true,
        host,
        outboundIp,
        webhookConfigured,
        balanceOk: false,
        balanceMessage: isTimeout
          ? 'Connection to Ssentezo timed out after 12 seconds.'
          : 'Network error while reaching Ssentezo API.',
      });
    }
  });

  // --- Pesapal API 3.0 Integration (MTN MoMo, Airtel Money & Cards — no IP whitelist required) ---
  interface PesapalPendingTx {
    orderTrackingId: string;
    merchantReference: string;
    uid: string;
    plan: PlanId;
    amountUgx: number;
    durationDays: number;
    status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
    confirmationCode: string | null;
    paymentMethod: string | null;
    createdAt: number;
  }

  const pesapalTxStore = new Map<string, PesapalPendingTx>();
  const MAX_PESAPAL_TX_STORE = 500;
  let cachedPesapalToken: { token: string; expiresAt: number; baseUrl: string } | null = null;
  const cachedPesapalIpnIds = new Map<string, string>();

  function getPesapalEnv(): 'live' | 'sandbox' {
    const raw = readSecretEnv('PESAPAL_ENV').toLowerCase();
    return raw === 'sandbox' ? 'sandbox' : 'live';
  }

  function getPesapalBaseUrl(): string {
    return getPesapalEnv() === 'sandbox'
      ? 'https://cybqa.pesapal.com/pesapalv3'
      : 'https://pay.pesapal.com/v3';
  }

  function isPesapalConfigured(): boolean {
    return Boolean(
      readSecretEnv('PESAPAL_CONSUMER_KEY') && readSecretEnv('PESAPAL_CONSUMER_SECRET'),
    );
  }

  function recordPesapalTx(tx: PesapalPendingTx) {
    if (pesapalTxStore.size >= MAX_PESAPAL_TX_STORE) {
      const oldestKey = pesapalTxStore.keys().next().value;
      if (oldestKey) pesapalTxStore.delete(oldestKey);
    }
    pesapalTxStore.set(tx.orderTrackingId, tx);
  }

  function resolvePublicOrigin(req: Request): string {
    const envUrl = (process.env.APP_URL || '').trim();
    if (
      envUrl.startsWith('https://') &&
      !envUrl.includes('MY_APP_URL') &&
      !envUrl.includes('localhost') &&
      !envUrl.includes('127.0.0.1')
    ) {
      return envUrl.replace(/\/+$/, '');
    }
    const host = String(req.get('host') || '').trim();
    const proto = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    return `${proto}://${host}`.replace(/\/+$/, '');
  }

  async function getPesapalToken(): Promise<string> {
    const baseUrl = getPesapalBaseUrl();
    if (
      cachedPesapalToken &&
      cachedPesapalToken.baseUrl === baseUrl &&
      Date.now() < cachedPesapalToken.expiresAt
    ) {
      return cachedPesapalToken.token;
    }
    const resp = await fetch(`${baseUrl}/api/Auth/RequestToken`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        consumer_key: readSecretEnv('PESAPAL_CONSUMER_KEY'),
        consumer_secret: readSecretEnv('PESAPAL_CONSUMER_SECRET'),
      }),
      signal: AbortSignal.timeout(15000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      token?: string;
      expiryDate?: string;
      error?: { message?: string; code?: string };
      message?: string;
    };
    if (!resp.ok || !json.token) {
      const errMsg =
        json.error?.message ||
        json.message ||
        `Pesapal authentication failed (HTTP ${resp.status}). Check PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET.`;
      throw new Error(errMsg);
    }
    const parsedExpiry = json.expiryDate ? Date.parse(json.expiryDate) : NaN;
    const expiresAt = Number.isFinite(parsedExpiry)
      ? Math.max(Date.now() + 30000, parsedExpiry - 60000)
      : Date.now() + 4 * 60 * 1000;
    cachedPesapalToken = { token: json.token, expiresAt, baseUrl };
    return json.token;
  }

  async function ensurePesapalIpnId(origin: string, token: string): Promise<string> {
    const ipnUrl = `${origin}/api/pesapal/ipn`;
    const cached = cachedPesapalIpnIds.get(ipnUrl);
    if (cached) return cached;

    const baseUrl = getPesapalBaseUrl();
    const resp = await fetch(`${baseUrl}/api/URLSetup/RegisterIPN`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        url: ipnUrl,
        ipn_notification_type: 'GET',
      }),
      signal: AbortSignal.timeout(15000),
    });
    const json = (await resp.json().catch(() => ({}))) as {
      ipn_id?: string;
      error?: { message?: string };
      message?: string;
    };
    if (!resp.ok || !json.ipn_id) {
      throw new Error(
        json.error?.message ||
          json.message ||
          `Could not register Pesapal IPN URL (HTTP ${resp.status}).`,
      );
    }
    cachedPesapalIpnIds.set(ipnUrl, json.ipn_id);
    return json.ipn_id;
  }

  function normalizePesapalStatus(statusCode: unknown, description: unknown): PesapalPendingTx['status'] {
    const code = Number(statusCode);
    const desc = String(description || '').trim().toUpperCase();
    if (code === 1 || desc === 'COMPLETED' || desc === 'SUCCESS' || desc === 'SUCCEEDED') {
      return 'SUCCEEDED';
    }
    if (code === 2 || code === 3 || desc === 'FAILED' || desc === 'REVERSED' || desc === 'CANCELLED') {
      return 'FAILED';
    }
    return 'PENDING';
  }

  async function fetchPesapalStatus(orderTrackingId: string) {
    const token = await getPesapalToken();
    const baseUrl = getPesapalBaseUrl();
    const resp = await fetch(
      `${baseUrl}/api/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(orderTrackingId)}`,
      {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: AbortSignal.timeout(15000),
      },
    );
    const json = (await resp.json().catch(() => ({}))) as {
      payment_method?: string;
      amount?: number;
      confirmation_code?: string;
      payment_status_description?: string;
      status_code?: number;
      merchant_reference?: string;
      currency?: string;
      description?: string;
      message?: string;
      error?: { message?: string; code?: string };
    };
    return { ok: resp.ok, status: resp.status, json };
  }

  app.get('/api/pesapal/config', (_req: Request, res: Response) => {
    res.json({
      configured: isPesapalConfigured(),
      env: getPesapalEnv(),
      provider: 'pesapal',
      currency: 'UGX',
    });
  });

  app.post('/api/pesapal/submit-order', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isPesapalConfigured()) {
      res.status(503).json({
        error:
          'Pesapal credentials are not configured yet. Add PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET in Settings → Secrets.',
        code: 'NOT_CONFIGURED',
      });
      return;
    }

    const body = (req.body || {}) as {
      plan?: string;
      phone?: string;
      sellerShopName?: string;
    };

    const planId = String(body.plan || '') as PlanId;
    const plan = PLAN_SPECS[planId];
    if (!plan) {
      res.status(400).json({ error: 'Select a valid plan (daily, weekly, or monthly).' });
      return;
    }

    const phoneCleaned = String(body.phone || '').replace(/[\s\-()]/g, '');
    const shopLabel = String(body.sellerShopName || 'Kisakye Seller')
      .replace(/[^A-Za-z0-9\s\-_]/g, '')
      .trim()
      .slice(0, 40);
    const randSuffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    const merchantReference = `KDG-PP-${plan.id.toUpperCase()}-${Date.now().toString().slice(-8)}-${randSuffix}`;

    const origin = resolvePublicOrigin(req);
    const callbackUrl = `${origin}/?pesapal_callback=1`;

    try {
      const token = await getPesapalToken();
      const ipnId = await ensurePesapalIpnId(origin, token);
      const baseUrl = getPesapalBaseUrl();

      const resp = await fetch(`${baseUrl}/api/Transactions/SubmitOrderRequest`, {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          id: merchantReference,
          currency: 'UGX',
          amount: plan.amountUgx,
          description: `Kisakye Digital Gadgets ${plan.label} - ${shopLabel}`,
          callback_url: callbackUrl,
          notification_id: ipnId,
          billing_address: {
            email_address: req.auth!.email || '',
            phone_number: phoneCleaned,
            country_code: 'UG',
            first_name: shopLabel.split(' ')[0] || 'Seller',
            middle_name: '',
            last_name: shopLabel.split(' ').slice(1).join(' ') || 'Shop',
            line_1: '',
            line_2: '',
            city: 'Kampala',
            state: '',
            postal_code: '',
            zip_code: '',
          },
        }),
        signal: AbortSignal.timeout(20000),
      });

      const json = (await resp.json().catch(() => ({}))) as {
        order_tracking_id?: string;
        merchant_reference?: string;
        redirect_url?: string;
        error?: { message?: string; code?: string };
        message?: string;
      };

      if (!resp.ok || !json.order_tracking_id || !json.redirect_url) {
        res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 502).json({
          error:
            json.error?.message ||
            json.message ||
            `Pesapal rejected the order request (HTTP ${resp.status}).`,
        });
        return;
      }

      recordPesapalTx({
        orderTrackingId: json.order_tracking_id,
        merchantReference: json.merchant_reference || merchantReference,
        uid: req.auth!.uid,
        plan: plan.id,
        amountUgx: plan.amountUgx,
        durationDays: plan.durationDays,
        status: 'PENDING',
        confirmationCode: null,
        paymentMethod: null,
        createdAt: Date.now(),
      });

      res.json({
        orderTrackingId: json.order_tracking_id,
        merchantReference: json.merchant_reference || merchantReference,
        redirectUrl: json.redirect_url,
        plan: plan.id,
        amountUgx: plan.amountUgx,
        durationDays: plan.durationDays,
        env: getPesapalEnv(),
      });
    } catch (err) {
      const isTimeout = err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError');
      res.status(isTimeout ? 504 : 502).json({
        error: isTimeout
          ? 'Pesapal took too long to respond. Please try again in a moment.'
          : err instanceof Error
          ? err.message
          : 'Unable to reach Pesapal right now.',
      });
    }
  });

  app.get('/api/pesapal/status/:orderTrackingId', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isPesapalConfigured()) {
      res.status(503).json({
        error: 'Pesapal credentials are not configured yet.',
        code: 'NOT_CONFIGURED',
      });
      return;
    }

    const orderTrackingId = String(req.params.orderTrackingId || '').trim();
    if (!/^[A-Za-z0-9_\-]{6,100}$/.test(orderTrackingId)) {
      res.status(400).json({ error: 'Invalid Pesapal tracking ID.' });
      return;
    }

    const tracked = pesapalTxStore.get(orderTrackingId);
    if (tracked && tracked.uid !== req.auth!.uid && !isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Forbidden.' });
      return;
    }

    try {
      const { ok, json } = await fetchPesapalStatus(orderTrackingId);
      if (!ok) {
        res.status(502).json({
          error: json.error?.message || json.message || 'Could not retrieve Pesapal payment status.',
        });
        return;
      }

      const status = normalizePesapalStatus(json.status_code, json.payment_status_description);
      const amount = Number(json.amount || 0);
      const currency = String(json.currency || '').toUpperCase();
      const amountMatches = tracked ? amount >= tracked.amountUgx : amount >= 1000;
      const verified = status === 'SUCCEEDED' && currency === 'UGX' && amountMatches;

      if (tracked) {
        tracked.status = status;
        tracked.confirmationCode = json.confirmation_code || null;
        tracked.paymentMethod = json.payment_method || null;
      }

      res.json({
        status,
        verified,
        orderTrackingId,
        merchantReference: json.merchant_reference || tracked?.merchantReference || '',
        amount,
        currency,
        paymentMethod: json.payment_method || '',
        confirmationCode: json.confirmation_code || '',
        paymentStatusDescription: json.payment_status_description || '',
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Unable to verify payment with Pesapal right now.',
      });
    }
  });

  app.get('/api/pesapal/ipn', async (req: Request, res: Response) => {
    const orderTrackingId = String(req.query.OrderTrackingId || '').trim();
    const orderMerchantReference = String(req.query.OrderMerchantReference || '').trim();
    const orderNotificationType = String(req.query.OrderNotificationType || 'IPNCHANGE').trim();

    if (/^[A-Za-z0-9_\-]{6,100}$/.test(orderTrackingId) && isPesapalConfigured()) {
      try {
        const { ok, json } = await fetchPesapalStatus(orderTrackingId);
        if (ok) {
          const tracked = pesapalTxStore.get(orderTrackingId);
          if (tracked) {
            tracked.status = normalizePesapalStatus(json.status_code, json.payment_status_description);
            tracked.confirmationCode = json.confirmation_code || null;
            tracked.paymentMethod = json.payment_method || null;
          }
        }
      } catch {
        // Still acknowledge IPN to prevent retry storm
      }
    }

    res.status(200).json({
      orderNotificationType,
      orderTrackingId,
      orderMerchantReference,
      status: 200,
    });
  });

  app.get('/api/pesapal/diagnostics', requireAuth, requireAdminUnlocked, async (_req: AuthedRequest, res: Response) => {
    const configured = isPesapalConfigured();
    const env = getPesapalEnv();
    const host = new URL(getPesapalBaseUrl()).hostname;
    if (!configured) {
      res.json({
        configured: false,
        env,
        host,
        tokenOk: false,
        message: 'Add PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET in Settings → Secrets.',
      });
      return;
    }
    try {
      await getPesapalToken();
      res.json({
        configured: true,
        env,
        host,
        tokenOk: true,
        message: `Connected & Live on Pesapal (${env}). No IP whitelist required.`,
      });
    } catch (err) {
      res.json({
        configured: true,
        env,
        host,
        tokenOk: false,
        message: err instanceof Error ? err.message : 'Unable to authenticate with Pesapal.',
      });
    }
  });

  // --- Direct Mobile Money (0755 576 121) Incoming SMS Receipt Webhook & Matcher ---
  // Owners can forward real Airtel Money / MTN MoMo SMS alerts from 0755 576 121 to:
  //   POST /api/momo/incoming  (Header: x-momo-secret: <MOMO_WEBHOOK_SECRET>)
  //   Body JSON: { "text": "<raw SMS>", "sender": "<optional>" }
  interface MomoReceipt {
    txId: string;
    amountUgx: number;
    senderPhone: string;
    provider: 'airtel_money' | 'mtn_momo';
    receivedAt: number;
    claimedByUid: string | null;
    claimedPlan: PlanId | null;
  }

  const momoReceipts = new Map<string, MomoReceipt>();
  const MAX_MOMO_RECEIPTS = 500;

  function recordMomoReceipt(receipt: MomoReceipt) {
    if (momoReceipts.size >= MAX_MOMO_RECEIPTS) {
      const oldestKey = momoReceipts.keys().next().value;
      if (oldestKey) momoReceipts.delete(oldestKey);
    }
    momoReceipts.set(receipt.txId, receipt);
  }

  function parseUgandaMomoSms(rawText: string, senderHint = ''): MomoReceipt | null {
    const text = rawText.replace(/\s+/g, ' ').trim();
    if (text.length < 10) return null;

    // Extract Transaction ID from common Airtel Money / MTN MoMo SMS formats
    const tidMatch =
      text.match(/(?:Financial\s+Transaction\s+Id|Transaction\s*ID|Trans\s*ID|Txn\s*ID|TID|ID)\s*[:#\-]?\s*([A-Z0-9.\-]{6,32})/i) ||
      text.match(/Ref(?:erence)?\s*[:#\-]?\s*([A-Z0-9.\-]{6,32})/i);
    if (!tidMatch) return null;
    const rawTxId = tidMatch[1].replace(/[^A-Za-z0-9_\-]/g, '').toUpperCase().slice(0, 40);
    if (rawTxId.length < 6) return null;

    // Extract amount in UGX / Shs
    const amtMatch = text.match(/(?:UGX|USH|USh|Shs\.?)\s*([0-9][0-9,]*)/i) ||
      text.match(/([0-9][0-9,]*)\s*(?:UGX|USH|Shs\.?)/i);
    if (!amtMatch) return null;
    const amountUgx = Number(amtMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(amountUgx) || amountUgx < 500) return null;

    // Extract Ugandan sender phone if present
    const phoneMatch = text.match(/(?:\+?256|0)(7[0-9]{8})/);
    const senderPhone = phoneMatch ? `256${phoneMatch[1]}` : '';

    const combinedLower = `${senderHint} ${text}`.toLowerCase();
    const provider: 'airtel_money' | 'mtn_momo' =
      combinedLower.includes('mtn') || combinedLower.includes('momo')
        ? 'mtn_momo'
        : 'airtel_money';

    return {
      txId: rawTxId,
      amountUgx,
      senderPhone,
      provider,
      receivedAt: Date.now(),
      claimedByUid: null,
      claimedPlan: null,
    };
  }

  function phoneLast9(raw: string): string {
    const digits = raw.replace(/\D/g, '');
    return digits.length >= 9 ? digits.slice(-9) : '';
  }

  function verifyMomoSecret(req: Request): boolean {
    const secret = readSecretEnv('MOMO_WEBHOOK_SECRET');
    if (!secret) return false;
    // Header-only: never accept webhook secrets in URL query strings (prevents log/proxy leakage)
    const supplied = String(req.headers['x-momo-secret'] || '').trim();
    if (!supplied) return false;
    const a = crypto.createHash('sha256').update(supplied, 'utf8').digest();
    const b = crypto.createHash('sha256').update(secret, 'utf8').digest();
    return crypto.timingSafeEqual(a, b);
  }

  app.get('/api/momo/config', (_req: Request, res: Response) => {
    res.json({
      autoSyncConfigured: Boolean(readSecretEnv('MOMO_WEBHOOK_SECRET')),
      payPhone: '0755576121',
    });
  });

  app.post('/api/momo/incoming', (req: Request, res: Response) => {
    if (!checkMomoWebhookRateLimit(req)) {
      res.status(429).json({ error: 'Rate limit exceeded. Try again shortly.' });
      return;
    }
    if (!readSecretEnv('MOMO_WEBHOOK_SECRET')) {
      res.status(503).json({
        error: 'MOMO_WEBHOOK_SECRET is not configured yet in Settings → Secrets.',
      });
      return;
    }
    if (!verifyMomoSecret(req)) {
      res.status(401).json({ error: 'Invalid webhook secret.' });
      return;
    }

    const body = (req.body || {}) as {
      text?: string;
      message?: string;
      sms?: string;
      sender?: string;
      from?: string;
      txId?: string;
      amountUgx?: number;
      phone?: string;
    };

    let receipt: MomoReceipt | null = null;
    if (body.txId && body.amountUgx) {
      const cleanId = String(body.txId).replace(/[^A-Za-z0-9_\-]/g, '').toUpperCase().slice(0, 40);
      const amt = Number(body.amountUgx);
      if (cleanId.length >= 6 && Number.isFinite(amt) && amt >= 500) {
        const pDigits = String(body.phone || '').replace(/\D/g, '');
        receipt = {
          txId: cleanId,
          amountUgx: Math.round(amt),
          senderPhone: pDigits.length >= 9 ? `256${pDigits.slice(-9)}` : '',
          provider: String(body.sender || body.from || '').toLowerCase().includes('mtn')
            ? 'mtn_momo'
            : 'airtel_money',
          receivedAt: Date.now(),
          claimedByUid: null,
          claimedPlan: null,
        };
      }
    } else {
      const smsText = String(body.text || body.message || body.sms || '');
      const senderHint = String(body.sender || body.from || '');
      receipt = parseUgandaMomoSms(smsText, senderHint);
    }

    if (!receipt) {
      res.status(422).json({
        error: 'Could not extract a Transaction ID and UGX amount from the message.',
      });
      return;
    }

    if (!momoReceipts.has(receipt.txId)) {
      recordMomoReceipt(receipt);
    }

    res.status(200).json({
      received: true,
      txId: receipt.txId,
      amountUgx: receipt.amountUgx,
      provider: receipt.provider,
    });
  });

  app.get('/api/momo/match', requireAuth, (req: AuthedRequest, res: Response) => {
    const planId = String(req.query.plan || '') as PlanId;
    const plan = PLAN_SPECS[planId];
    if (!plan) {
      res.status(400).json({ error: 'Select a valid plan.' });
      return;
    }

    const sellerPhone9 = phoneLast9(String(req.query.phone || ''));
    const uid = req.auth!.uid;
    const autoSyncConfigured = Boolean(readSecretEnv('MOMO_WEBHOOK_SECRET'));
    const cutoff = Date.now() - 24 * 60 * 60 * 1000;

    // Look for the newest unclaimed receipt matching the plan amount (and phone if provided)
    const candidates = Array.from(momoReceipts.values())
      .filter((r) => {
        if (r.receivedAt < cutoff) return false;
        if (r.amountUgx !== plan.amountUgx) return false;
        if (r.claimedByUid && r.claimedByUid !== uid) return false;
        if (sellerPhone9 && r.senderPhone && phoneLast9(r.senderPhone) !== sellerPhone9) {
          return false;
        }
        return true;
      })
      .sort((a, b) => b.receivedAt - a.receivedAt);

    const best = candidates[0] || null;
    if (!best) {
      res.json({
        found: false,
        autoSyncConfigured,
        message: autoSyncConfigured
          ? 'No matching payment received on 0755 576 121 yet. Wait a few seconds after sending and tap Refresh again.'
          : 'Auto-receipt sync is not linked to 0755 576 121 yet. Enter the Transaction ID from your Mobile Money SMS below to proceed.',
      });
      return;
    }

    // Reserve for this seller so two sellers can't grab the same receipt
    best.claimedByUid = uid;
    best.claimedPlan = plan.id;

    res.json({
      found: true,
      autoSyncConfigured,
      txId: best.txId,
      amountUgx: best.amountUgx,
      provider: best.provider,
      senderPhone: best.senderPhone,
      receivedAt: best.receivedAt,
    });
  });

  app.get('/api/momo/receipts', requireAuth, requireAdminUnlocked, (_req: AuthedRequest, res: Response) => {
    const list = Array.from(momoReceipts.values())
      .sort((a, b) => b.receivedAt - a.receivedAt)
      .slice(0, 50);
    res.json({
      autoSyncConfigured: Boolean(readSecretEnv('MOMO_WEBHOOK_SECRET')),
      receipts: list,
    });
  });

  // =====================================================================
  // KISAKYE MARKET — AUTOMATED EMAIL NOTIFICATION API ROUTES
  // =====================================================================
  const emailRateMap = new Map<string, { count: number; resetAt: number }>();
  function checkEmailRate(key: string, maxPerMin = 25): boolean {
    const now = Date.now();
    const cur = emailRateMap.get(key);
    if (!cur || cur.resetAt <= now) {
      if (emailRateMap.size >= 1000) {
        for (const [k, v] of emailRateMap) {
          if (v.resetAt <= now) emailRateMap.delete(k);
        }
      }
      emailRateMap.set(key, { count: 1, resetAt: now + 60 * 1000 });
      return true;
    }
    if (cur.count >= maxPerMin) return false;
    cur.count += 1;
    return true;
  }

  function getAppPublicOrigin(req: Request): string {
    const appUrl = (process.env.APP_URL || '').trim().replace(/\/+$/, '');
    if (appUrl.startsWith('https://')) return appUrl;
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (host && /^[a-zA-Z0-9.\-:]+$/.test(host) && !host.startsWith('localhost')) {
      return `https://${host}`;
    }
    return 'https://kisakyemarket.online';
  }

  function shouldSendAdminEvent(event: string): { send: boolean; skipReason?: string } {
    const isCritical =
      event === 'payment_failed' ||
      event === 'refund_requested' ||
      event === 'suspicious_activity' ||
      event === 'customer_complaint';
    if (isCritical) return { send: true };
    const cfg = getAdminEmailSettings();
    if (!cfg.nonEssentialEnabled) {
      return { send: false, skipReason: 'Non-essential admin notifications disabled.' };
    }
    if (event === 'new_buyer' && !cfg.newBuyerAlerts) {
      return { send: false, skipReason: 'New buyer admin alerts disabled.' };
    }
    if (event === 'new_seller' && !cfg.newSellerAlerts) {
      return { send: false, skipReason: 'New seller admin alerts disabled.' };
    }
    if (event === 'new_order' && !cfg.newOrderAlerts) {
      return { send: false, skipReason: 'New order admin alerts disabled.' };
    }
    if ((event === 'payment_succeeded' || event === 'sub_payment') && !cfg.paymentAlerts) {
      return { send: false, skipReason: 'Payment admin alerts disabled.' };
    }
    return { send: true };
  }

  // User email status (verification state + provider readiness)
  app.get('/api/emails/status', requireAuth, (req: AuthedRequest, res: Response) => {
    const { configured } = readEmailSecret();
    const uid = req.auth!.uid;
    const email = req.auth!.email || '';
    res.json({
      configured,
      email,
      googleVerified: req.auth!.emailVerified,
      customLinkVerified: isCustomEmailVerified(uid, email),
      verified: req.auth!.emailVerified || isCustomEmailVerified(uid, email),
    });
  });

  // Send single-use secure email verification link
  app.post('/api/emails/verification/send', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`verify:${req.auth!.uid}`, 5)) {
      res.status(429).json({ error: 'Too many verification requests. Please wait a minute.' });
      return;
    }
    const email = req.auth!.email || '';
    if (!isValidEmail(email)) {
      res.status(400).json({ error: 'No valid email address is attached to this account.' });
      return;
    }
    const tokenRes = createEmailVerificationToken(req.auth!.uid, email);
    if (!tokenRes.ok) {
      res.status(429).json({
        error: `Please wait ${tokenRes.retryAfterSec}s before requesting another verification email.`,
      });
      return;
    }
    const body = (req.body || {}) as { name?: unknown };
    const name = String(body.name || email.split('@')[0] || 'Member').slice(0, 100);
    const verifyUrl = `${getAppPublicOrigin(req)}/api/emails/verification/verify?token=${encodeURIComponent(tokenRes.rawToken)}`;
    const tpl = buildVerificationEmail(name, verifyUrl);
    const result = await sendKisakyeEmail({
      to: email,
      recipientRole: 'buyer',
      eventType: 'email_verification',
      subject: tpl.subject,
      html: tpl.html,
    });
    res.json({ ...result, expiresAt: tokenRes.expiresAt });
  });

  // Public single-use verification link handler
  app.get('/api/emails/verification/verify', (req: Request, res: Response) => {
    const token = String(req.query.token || '');
    const outcome = consumeEmailVerificationToken(token);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.status(outcome.ok ? 200 : 400).send(
      renderBrandedEmail({
        badge: outcome.ok ? 'Verified' : 'Link Invalid',
        heading: outcome.ok ? 'Email address verified!' : 'Could not verify link',
        bodyHtml: outcome.ok
          ? `<p style="margin:0;">Thank you — <strong>${escapeHtml(outcome.email)}</strong> is now verified for Kisakye Market order, payment, and security alerts.</p>`
          : `<p style="margin:0;">${escapeHtml(outcome.reason)}</p>`,
        ctaLabel: 'Return to Kisakye Market',
        ctaUrl: 'https://kisakyemarket.online',
      }),
    );
  });

  // Buyer or Seller welcome email (+ optional admin registration alert)
  app.post('/api/emails/welcome', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`welcome:${req.auth!.uid}`, 6)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const body = (req.body || {}) as { role?: unknown; name?: unknown; shopName?: unknown };
    const role = body.role === 'seller' ? 'seller' : 'buyer';
    const name = String(body.name || req.auth!.email.split('@')[0] || 'Member').slice(0, 120);
    const shopName = String(body.shopName || 'Your Shop').slice(0, 80);
    const to = req.auth!.email || '';

    const tpl = role === 'seller' ? buildSellerWelcomeEmail(name, shopName) : buildBuyerWelcomeEmail(name);
    const result = await sendKisakyeEmail({
      to,
      recipientRole: role,
      eventType: role === 'seller' ? 'seller_welcome' : 'buyer_welcome',
      subject: tpl.subject,
      html: tpl.html,
      idempotencyKey: `welcome:${role}:${req.auth!.uid}:${role === 'seller' ? shopName.toLowerCase() : 'acct'}`,
    });

    // Notify admin respecting non-essential toggle
    const adminEventType = role === 'seller' ? 'new_seller' : 'new_buyer';
    const adminGate = shouldSendAdminEvent(adminEventType);
    const adminTpl = buildAdminNotificationEmail(adminEventType, {
      summary:
        role === 'seller'
          ? `New seller "${shopName}" submitted registration.`
          : `New buyer "${name}" signed up on Kisakye Market.`,
      actor: role === 'seller' ? `${shopName} (${to})` : `${name} (${to})`,
      reference: req.auth!.uid.slice(0, 12),
    });
    void sendKisakyeEmail({
      to: ADMIN_EMAIL,
      recipientRole: 'admin',
      eventType: `admin_${adminEventType}`,
      subject: adminTpl.subject,
      html: adminTpl.html,
      idempotencyKey: `admin:${adminEventType}:${req.auth!.uid}`,
      skipReason: adminGate.send ? undefined : adminGate.skipReason,
    });

    res.json(result);
  });

  // Customer account & security email (sends strictly to the authenticated user's own email)
  app.post('/api/emails/account-event', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`acct:${req.auth!.uid}`, 10)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const body = (req.body || {}) as { event?: unknown; name?: unknown; detail?: unknown; dedupeKey?: unknown };
    const allowed = [
      'password_reset',
      'password_changed',
      'new_login',
      'email_changed',
      'security_alert',
      'account_suspended',
      'account_restored',
    ] as const;
    const event = allowed.find((e) => e === body.event);
    if (!event) {
      res.status(400).json({ error: 'Invalid account event type.' });
      return;
    }
    const to = req.auth!.email || '';
    const name = String(body.name || to.split('@')[0] || 'Member').slice(0, 120);
    const detail = String(body.detail || '').slice(0, 240);
    const tpl = buildAccountSecurityEmail(event, { name, detail });
    const result = await sendKisakyeEmail({
      to,
      recipientRole: 'buyer',
      eventType: `account_${event}`,
      subject: tpl.subject,
      html: tpl.html,
      idempotencyKey: body.dedupeKey ? `acct:${event}:${req.auth!.uid}:${String(body.dedupeKey).slice(0, 60)}` : undefined,
    });
    res.json(result);
  });

  // Admin-only legacy/direct endpoint + full lifecycle order confirmation endpoint
  app.post(
    '/api/orders/send-confirmation',
    requireAuth,
    requireAdminUnlocked,
    async (req: AuthedRequest, res: Response) => {
      if (!checkEmailRate(`order-admin:${getClientIpKey(req)}`, 40)) {
        res.status(429).json({ error: 'Too many email requests. Please wait a minute.' });
        return;
      }
      const body = (req.body || {}) as {
        to?: unknown;
        event?: unknown;
        buyerName?: unknown;
        orderNumber?: unknown;
        productName?: unknown;
        productImage?: unknown;
        itemsSummary?: unknown;
        itemCount?: unknown;
        subtotalUgx?: unknown;
        deliveryFeeUgx?: unknown;
        totalUgx?: unknown;
        deliveryAddress?: unknown;
        paymentMethod?: unknown;
        paymentStatus?: unknown;
        status?: unknown;
        sellerNames?: unknown;
        courierName?: unknown;
        trackingRef?: unknown;
        adminNote?: unknown;
      };
      const toEmail = typeof body.to === 'string' ? body.to.trim() : '';
      if (!isValidEmail(toEmail)) {
        res.status(400).json({ error: 'No valid customer email address on this order.' });
        return;
      }
      const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim().slice(0, 24) : '';
      if (!/^[A-Z0-9\-]{3,24}$/.test(orderNumber)) {
        res.status(400).json({ error: 'Invalid order number.' });
        return;
      }
      const validEvents: OrderEmailEvent[] = [
        'placed', 'payment_verified', 'payment_failed', 'confirmed',
        'seller_accepted', 'preparing', 'dispatched', 'delivered', 'cancelled', 'refunded',
      ];
      const event: OrderEmailEvent =
        validEvents.find((e) => e === body.event) ||
        (body.status === 'dispatched'
          ? 'dispatched'
          : body.status === 'delivered'
          ? 'delivered'
          : body.status === 'cancelled'
          ? 'cancelled'
          : 'confirmed');

      const tpl = buildOrderEmail(event, {
        orderNumber,
        buyerName: String(body.buyerName || 'Valued Customer').slice(0, 120),
        productName: String(body.productName || '').slice(0, 160),
        productImage: String(body.productImage || '').slice(0, 400),
        itemsSummary: String(body.itemsSummary || '').slice(0, 1000),
        itemCount: Math.max(1, Number(body.itemCount || 1)),
        subtotalUgx: Number(body.subtotalUgx || 0),
        deliveryFeeUgx: Number(body.deliveryFeeUgx || 0),
        totalUgx: Number(body.totalUgx || 0),
        paymentMethod: String(body.paymentMethod || 'mobile_money'),
        paymentStatus: String(body.paymentStatus || '').slice(0, 40),
        orderStatus: String(body.status || event).slice(0, 40),
        sellerNames: String(body.sellerNames || 'Kisakye Market').slice(0, 200),
        deliveryAddress: String(body.deliveryAddress || '').slice(0, 200),
        courierName: String(body.courierName || '').slice(0, 80),
        trackingRef: String(body.trackingRef || '').slice(0, 60),
        adminNote: String(body.adminNote || '').slice(0, 400),
      });

      const result = await sendKisakyeEmail({
        to: toEmail,
        recipientRole: 'buyer',
        eventType: `order_${event}`,
        subject: tpl.subject,
        html: tpl.html,
      });
      res.json(result);
    },
  );

  // Authenticated buyer order-placed email + admin new-order alert
  app.post('/api/emails/order-placed', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`order-placed:${req.auth!.uid}`, 10)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const body = (req.body || {}) as {
      orderNumber?: unknown;
      buyerName?: unknown;
      productName?: unknown;
      productImage?: unknown;
      itemsSummary?: unknown;
      itemCount?: unknown;
      subtotalUgx?: unknown;
      deliveryFeeUgx?: unknown;
      totalUgx?: unknown;
      deliveryAddress?: unknown;
      paymentMethod?: unknown;
      sellerNames?: unknown;
    };
    const orderNumber = typeof body.orderNumber === 'string' ? body.orderNumber.trim().slice(0, 24) : '';
    if (!/^[A-Z0-9\-]{3,24}$/.test(orderNumber)) {
      res.status(400).json({ error: 'Invalid order number.' });
      return;
    }
    const buyerEmail = req.auth!.email || '';
    const buyerName = String(body.buyerName || 'Valued Customer').slice(0, 120);
    const totalUgx = Number(body.totalUgx || 0);
    const tpl = buildOrderEmail('placed', {
      orderNumber,
      buyerName,
      productName: String(body.productName || '').slice(0, 160),
      productImage: String(body.productImage || '').slice(0, 400),
      itemsSummary: String(body.itemsSummary || '').slice(0, 1000),
      itemCount: Math.max(1, Number(body.itemCount || 1)),
      subtotalUgx: Number(body.subtotalUgx || 0),
      deliveryFeeUgx: Number(body.deliveryFeeUgx || 0),
      totalUgx,
      paymentMethod: String(body.paymentMethod || 'mobile_money'),
      orderStatus: 'pending',
      sellerNames: String(body.sellerNames || 'Kisakye Market').slice(0, 200),
      deliveryAddress: String(body.deliveryAddress || '').slice(0, 200),
    });

    const buyerRes = await sendKisakyeEmail({
      to: buyerEmail,
      recipientRole: 'buyer',
      eventType: 'order_placed',
      subject: tpl.subject,
      html: tpl.html,
      idempotencyKey: `order_placed:${orderNumber}:${req.auth!.uid}`,
    });

    const adminGate = shouldSendAdminEvent('new_order');
    const adminTpl = buildAdminNotificationEmail('new_order', {
      summary: `${buyerName} placed order ${orderNumber} (${String(body.itemsSummary || '').slice(0, 160)}).`,
      actor: `${buyerName} (${buyerEmail})`,
      reference: orderNumber,
      amountUgx: totalUgx,
      details: String(body.deliveryAddress || '').slice(0, 160),
    });
    void sendKisakyeEmail({
      to: ADMIN_EMAIL,
      recipientRole: 'admin',
      eventType: 'admin_new_order',
      subject: adminTpl.subject,
      html: adminTpl.html,
      idempotencyKey: `admin_new_order:${orderNumber}`,
      skipReason: adminGate.send ? undefined : adminGate.skipReason,
    });

    res.json(buyerRes);
  });

  // Seller subscription confirmation/activation/renewal email (only after backend or voucher verification)
  app.post('/api/emails/subscription-event', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`sub:${req.auth!.uid}`, 10)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const body = (req.body || {}) as {
      event?: unknown;
      shopName?: unknown;
      plan?: unknown;
      expiresAtMs?: unknown;
      paymentRef?: unknown;
    };
    const allowed = ['payment_confirmed', 'activated', 'reminder_3d', 'reminder_1d', 'expired', 'renewed'] as const;
    const event = allowed.find((e) => e === body.event);
    const planSpec = PLAN_SPECS[body.plan as PlanId];
    if (!event || !planSpec) {
      res.status(400).json({ error: 'Invalid subscription email event or plan.' });
      return;
    }
    const expiresMs = Number(body.expiresAtMs || 0);
    const expiresLabel =
      expiresMs > 0
        ? new Date(expiresMs).toLocaleDateString('en-UG', { day: 'numeric', month: 'short', year: 'numeric' })
        : 'Pending';
    const shopName = String(body.shopName || 'Your Shop').slice(0, 80);
    const paymentRef = String(body.paymentRef || '').slice(0, 60);
    const to = req.auth!.email || '';

    const tpl = buildSubscriptionEmail(event, {
      shopName,
      planLabel: planSpec.label,
      amountUgx: planSpec.amountUgx,
      durationDays: planSpec.durationDays,
      expiresLabel,
      paymentRef,
    });
    const result = await sendKisakyeEmail({
      to,
      recipientRole: 'seller',
      eventType: `subscription_${event}`,
      subject: tpl.subject,
      html: tpl.html,
      idempotencyKey: paymentRef ? `sub:${event}:${paymentRef}` : undefined,
    });

    if (event === 'payment_confirmed' || event === 'activated' || event === 'renewed') {
      const adminGate = shouldSendAdminEvent('sub_payment');
      const adminTpl = buildAdminNotificationEmail('sub_payment', {
        summary: `Seller "${shopName}" triggered ${planSpec.label} (${event.replace('_', ' ')}).`,
        actor: `${shopName} (${to})`,
        reference: paymentRef || planSpec.id,
        amountUgx: planSpec.amountUgx,
        details: `Expires: ${expiresLabel}`,
      });
      void sendKisakyeEmail({
        to: ADMIN_EMAIL,
        recipientRole: 'admin',
        eventType: 'admin_sub_payment',
        subject: adminTpl.subject,
        html: adminTpl.html,
        idempotencyKey: paymentRef ? `admin_sub:${paymentRef}` : undefined,
        skipReason: adminGate.send ? undefined : adminGate.skipReason,
      });
    }

    res.json(result);
  });

  // Seller alerts (admin sends to arbitrary seller email; sellers can notify themselves of low stock)
  app.post('/api/emails/seller-alert', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`seller-alert:${req.auth!.uid}`, 20)) {
      res.status(429).json({ error: 'Rate limit exceeded.' });
      return;
    }
    const body = (req.body || {}) as {
      to?: unknown;
      event?: unknown;
      shopName?: unknown;
      orderNumber?: unknown;
      productTitle?: unknown;
      stockQty?: unknown;
      amountUgx?: unknown;
      senderName?: unknown;
      messagePreview?: unknown;
      planLabel?: unknown;
      expiresLabel?: unknown;
      note?: unknown;
    };
    const isAdmin = isAdminUser(req.auth) && isAdminUnlockTokenValid(req.auth!.uid, req.headers['x-admin-unlock']);
    const targetEmail = isAdmin && typeof body.to === 'string' && body.to.trim() ? body.to.trim() : req.auth!.email;
    if (!isValidEmail(targetEmail)) {
      res.status(400).json({ error: 'Valid recipient email required.' });
      return;
    }
    const allowed = [
      'new_order', 'buyer_payment', 'order_cancelled', 'new_message',
      'product_approved', 'product_rejected', 'low_stock',
      'sub_payment_succeeded', 'sub_expiring_soon', 'sub_expired',
      'selling_activated', 'selling_suspended',
    ] as const;
    const event = allowed.find((e) => e === body.event);
    if (!event) {
      res.status(400).json({ error: 'Invalid seller alert type.' });
      return;
    }
    // Non-admins can only send low_stock / self alerts to their own email
    if (!isAdmin && targetEmail.toLowerCase() !== req.auth!.email.toLowerCase()) {
      res.status(403).json({ error: 'Only administrators can send alerts to another account.' });
      return;
    }
    const tpl = buildSellerAlertEmail(event, {
      shopName: String(body.shopName || 'Your Shop').slice(0, 80),
      orderNumber: String(body.orderNumber || '').slice(0, 24),
      productTitle: String(body.productTitle || '').slice(0, 120),
      stockQty: body.stockQty !== undefined ? Number(body.stockQty) : undefined,
      amountUgx: body.amountUgx !== undefined ? Number(body.amountUgx) : undefined,
      senderName: String(body.senderName || '').slice(0, 100),
      messagePreview: String(body.messagePreview || '').slice(0, 180),
      planLabel: String(body.planLabel || '').slice(0, 60),
      expiresLabel: String(body.expiresLabel || '').slice(0, 60),
      note: String(body.note || '').slice(0, 300),
    });
    const result = await sendKisakyeEmail({
      to: targetEmail,
      recipientRole: 'seller',
      eventType: `seller_${event}`,
      subject: tpl.subject,
      html: tpl.html,
      idempotencyKey:
        event === 'low_stock'
          ? `low_stock:${targetEmail}:${String(body.productTitle || '').slice(0, 40)}:${new Date().toISOString().slice(0, 10)}`
          : undefined,
    });
    res.json(result);
  });

  // Seller approval / status update email (admin-unlocked only)
  app.post('/api/emails/seller-status', requireAuth, requireAdminUnlocked, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as { to?: unknown; shopName?: unknown; status?: unknown; note?: unknown };
    const to = typeof body.to === 'string' ? body.to.trim() : '';
    if (!isValidEmail(to)) {
      res.status(400).json({ error: 'Valid seller email required.' });
      return;
    }
    const allowed = ['approved', 'activated', 'suspended', 'rejected', 'needs_info'] as const;
    const status = allowed.find((s) => s === body.status);
    if (!status) {
      res.status(400).json({ error: 'Invalid seller status.' });
      return;
    }
    const tpl = buildSellerStatusEmail(
      String(body.shopName || 'Your Shop').slice(0, 80),
      status,
      String(body.note || '').slice(0, 300),
    );
    const result = await sendKisakyeEmail({
      to,
      recipientRole: 'seller',
      eventType: `seller_status_${status}`,
      subject: tpl.subject,
      html: tpl.html,
    });
    res.json(result);
  });

  // Customer complaint / refund request -> Admin alert
  app.post('/api/emails/admin-alert', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!checkEmailRate(`admin-alert:${req.auth!.uid}`, 5)) {
      res.status(429).json({ error: 'Too many alerts sent. Please wait a minute.' });
      return;
    }
    const body = (req.body || {}) as {
      event?: unknown;
      summary?: unknown;
      reference?: unknown;
      amountUgx?: unknown;
      details?: unknown;
    };
    const allowed = ['refund_requested', 'customer_complaint', 'payment_failed', 'suspicious_activity'] as const;
    const event = allowed.find((e) => e === body.event);
    if (!event) {
      res.status(400).json({ error: 'Invalid admin alert type.' });
      return;
    }
    const gate = shouldSendAdminEvent(event);
    const tpl = buildAdminNotificationEmail(event, {
      summary: String(body.summary || 'New marketplace alert').slice(0, 300),
      actor: req.auth!.email,
      reference: String(body.reference || '').slice(0, 40),
      amountUgx: body.amountUgx ? Number(body.amountUgx) : undefined,
      details: String(body.details || '').slice(0, 400),
    });
    const result = await sendKisakyeEmail({
      to: ADMIN_EMAIL,
      recipientRole: 'admin',
      eventType: `admin_${event}`,
      subject: tpl.subject,
      html: tpl.html,
      skipReason: gate.send ? undefined : gate.skipReason,
    });
    res.json(result);
  });

  // Admin: Delivery logs & stats
  app.get('/api/emails/logs', requireAuth, requireAdminUnlocked, (_req: AuthedRequest, res: Response) => {
    const { configured, fromAddress } = readEmailSecret();
    res.json({
      configured,
      fromAddress,
      stats: getEmailStats(),
      logs: getEmailLogs(150),
    });
  });

  // Admin: Notification toggle settings
  app.get('/api/emails/admin-settings', requireAuth, requireAdminUnlocked, (_req: AuthedRequest, res: Response) => {
    res.json(getAdminEmailSettings());
  });

  app.post('/api/emails/admin-settings', requireAuth, requireAdminUnlocked, (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as Partial<AdminEmailSettings>;
    res.json(updateAdminEmailSettings(body));
  });

  // Admin: Send live branded test email to ADMIN_EMAIL
  app.post('/api/emails/test', requireAuth, requireAdminUnlocked, async (_req: AuthedRequest, res: Response) => {
    const tpl = buildAdminNotificationEmail('new_order', {
      summary: 'This is a live test email confirming your Kisakye Market automated email system is connected and branded properly.',
      actor: ADMIN_EMAIL,
      reference: 'TEST-CHECK',
      details: 'Primary blue #073B74 · Orange #FF7900 · BUY SMART. SELL MORE.',
    });
    const result = await sendKisakyeEmail({
      to: ADMIN_EMAIL,
      recipientRole: 'admin',
      eventType: 'admin_test_email',
      subject: 'Live Email Test — Kisakye Market',
      html: tpl.html,
    });
    res.json(result);
  });

  // Admin: Dispatch renewal reminders (3 days, 1 day, expired) for sellers with emails
  app.post('/api/emails/renewal-reminders', requireAuth, requireAdminUnlocked, async (req: AuthedRequest, res: Response) => {
    const body = (req.body || {}) as {
      sellers?: Array<{ email?: string; shopName?: string; plan?: string; expiresAtMs?: number }>;
    };
    const list = Array.isArray(body.sellers) ? body.sellers.slice(0, 100) : [];
    const now = Date.now();
    const dayMs = 24 * 60 * 60 * 1000;
    const todayTag = new Date().toISOString().slice(0, 10);
    let sentCount = 0;
    let skippedCount = 0;

    for (const s of list) {
      const email = String(s.email || '').trim();
      const exp = Number(s.expiresAtMs || 0);
      if (!isValidEmail(email) || exp <= 0) continue;
      const planSpec = PLAN_SPECS[(s.plan as PlanId) || 'monthly'] || PLAN_SPECS.monthly;
      const diff = exp - now;
      let event: 'reminder_3d' | 'reminder_1d' | 'expired' | null = null;
      if (diff <= 0 && diff >= -7 * dayMs) event = 'expired';
      else if (diff > 0 && diff <= dayMs) event = 'reminder_1d';
      else if (diff > dayMs && diff <= 3 * dayMs) event = 'reminder_3d';
      if (!event) continue;

      const tpl = buildSubscriptionEmail(event, {
        shopName: String(s.shopName || 'Your Shop').slice(0, 80),
        planLabel: planSpec.label,
        amountUgx: planSpec.amountUgx,
        durationDays: planSpec.durationDays,
        expiresLabel: new Date(exp).toLocaleDateString('en-UG', { day: 'numeric', month: 'short', year: 'numeric' }),
      });
      const r = await sendKisakyeEmail({
        to: email,
        recipientRole: 'seller',
        eventType: `subscription_${event}`,
        subject: tpl.subject,
        html: tpl.html,
        idempotencyKey: `sub_rem:${event}:${email}:${todayTag}`,
      });
      if (r.sent) sentCount += 1;
      else skippedCount += 1;
    }

    res.json({ configured: readEmailSecret().configured, sentCount, skippedCount });
  });

  // Google Play Store Trusted Web Activity (TWA) Digital Asset Links verification.
  // Set TWA_PACKAGE_NAME and comma-separated TWA_SHA256_FINGERPRINTS in Settings -> Secrets
  // once you generate your signed Android App Bundle (.aab) via PWABuilder or Bubblewrap.
  app.get('/.well-known/assetlinks.json', (_req: Request, res: Response) => {
    const packageName = readSecretEnv('TWA_PACKAGE_NAME');
    const fingerprints = readSecretEnv('TWA_SHA256_FINGERPRINTS')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'public, max-age=300');
    if (!packageName || fingerprints.length === 0) {
      res.json([]);
      return;
    }

    res.json([
      {
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
          namespace: 'android_app',
          package_name: packageName,
          sha256_cert_fingerprints: fingerprints,
        },
      },
    ]);
  });

  // Mount Vite middleware in dev, or serve built dist/ in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/|\/\.well-known\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kisakye Digital Gadgets server running on http://localhost:${PORT}`);
  });
}

void startServer();
