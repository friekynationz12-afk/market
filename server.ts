import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';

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
  monthly: { id: 'monthly', label: 'Monthly Plan', amountUgx: 5000, durationDays: 30 },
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
  const configured = (process.env.SSENTEZO_BASE_URL || 'https://wallet.ssentezo.com/api').trim();
  try {
    const u = new URL(configured);
    if (u.protocol !== 'https:' || !ALLOWED_SSENTEZO_HOSTS.has(u.hostname)) {
      return 'https://wallet.ssentezo.com/api';
    }
    return u.toString().replace(/\/+$/, '');
  } catch {
    return 'https://wallet.ssentezo.com/api';
  }
}

function readSecretEnv(name: string): string {
  const raw = (process.env[name] || '').trim();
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
): string {
  const rawMsg = json.message || json.error || fallback;
  const code = json.errorCode || json.code || json.error_code || '';
  const host = (() => {
    try {
      return new URL(getSsentezoBaseUrl()).hostname;
    } catch {
      return 'wallet.ssentezo.com';
    }
  })();

  if (code === 'ORGANIZATION_SUSPENDED') {
    return `Ssentezo rejected the request (${code}): your Ssentezo organization is currently suspended. Contact Ssentezo support to reactivate it.`;
  }
  if (code === 'INVALID_IP_ADDRESS') {
    return `Ssentezo blocked this server IP (INVALID_IP_ADDRESS on ${host}). If you just published the app, your live server uses a different outbound IP than preview — open Admin Dashboard → Settings → Test Ssentezo Connection to see the exact IP to whitelist at wallet.ssentezo.com.`;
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
    const hintStr = hints.length ? ` Issues noticed: ${hints.join('; ')}.` : '';
    return `${rawMsg} [HTTP ${status}${code ? ` · ${code}` : ''} on ${host} · user len ${userVal.length}, key len ${keyVal.length}].${hintStr}`;
  }
  return code ? `${rawMsg} (${code})` : rawMsg;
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

async function fetchServerOutboundIp(): Promise<string | null> {
  try {
    const resp = await fetch('https://api.ipify.org?format=json', {
      signal: AbortSignal.timeout(4000),
    });
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => ({}))) as { ip?: unknown };
    return typeof json.ip === 'string' && /^[0-9a-fA-F.:]{3,45}$/.test(json.ip)
      ? json.ip
      : null;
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
  app.set('trust proxy', 1);
  const allowedOrigins = new Set(
    (process.env.ALLOWED_ORIGINS || 'https://kisakyemarket.online')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );

  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin.replace(/\/+$/, ''))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization, Content-Type, X-Admin-Unlock',
      );
    }
    if (req.method === 'OPTIONS') {
      if (!origin || !allowedOrigins.has(origin.replace(/\/+$/, ''))) {
        res.sendStatus(403);
        return;
      }
      res.sendStatus(204);
      return;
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
      appUrl.startsWith('https://') && !appUrl.includes('MY_APP_URL')
        ? `${appUrl.replace(/\/+$/, '')}/api/ssentezo/webhook`
        : undefined;

    const depositPayload: Record<string, unknown> = {
      externalReference,
      msisdn,
      amount: plan.amountUgx,
      currency: 'UGX',
      reason: `Kisakye Digital Gadgets ${plan.label} - ${shopLabel}`,
    };
    if (callbackUrl) {
      depositPayload.success_callback = callbackUrl;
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
        res.status(resp.status >= 400 && resp.status < 600 ? resp.status : 502).json({
          error: formatSsentezoError(
            resp.status,
            json,
            'Ssentezo rejected the payment request.',
          ),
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
          res.status(502).json({
            error: msg || 'Could not retrieve transaction status from Ssentezo.',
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

  // Admin-only: One-time first-run passcode setup (only when ADMIN_PASSCODE env is unset and unclaimed)
  app.post('/api/admin/passcode/setup', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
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
    if (passcode.length < 4 || passcode.length > 64) {
      res.status(400).json({ error: 'Passcode must be between 4 and 64 characters.' });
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
      const unlockToken = createAdminUnlockToken(req.auth!.uid);
      res.json({ unlocked: true, unlockToken, source: 'claimed' });
    } catch {
      res.status(500).json({ error: 'Could not save admin passcode.' });
    }
  });

  // Admin-only: Verify secondary admin passcode (rate-limited, timing-safe)
  app.post('/api/admin/passcode/verify', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
    const uid = req.auth!.uid;
    const rate = checkPasscodeRateLimit(uid);
    if (!rate.allowed) {
      const mins = Math.max(1, Math.ceil((rate.retryAfterSec || 60) / 60));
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
      res.status(401).json({ error: 'Incorrect admin passcode. Please try again.' });
      return;
    }

    clearPasscodeFailures(uid);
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
  app.get('/api/ssentezo/balance', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }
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
        res.status(502).json({
          configured: true,
          error: formatSsentezoError(
            resp.status,
            json,
            'Could not fetch Ssentezo balance.',
          ),
        });
        return;
      }
      res.json({ configured: true, data: json.data });
    } catch {
      res.status(502).json({ configured: true, error: 'Failed to contact Ssentezo API.' });
    }
  });

  // Admin-only: Live connection & outbound IP diagnostics for published vs preview debugging
  app.get('/api/ssentezo/diagnostics', requireAuth, async (req: AuthedRequest, res: Response) => {
    if (!isAdminUser(req.auth)) {
      res.status(403).json({ error: 'Admin access required.' });
      return;
    }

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
        res.json({
          configured: true,
          host,
          outboundIp,
          webhookConfigured,
          balanceOk: false,
          balanceMessage: formatSsentezoError(
            resp.status,
            json,
            `Ssentezo returned HTTP ${resp.status}.`,
          ),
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

  // Mount Vite middleware in dev, or serve built dist/ in production
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get(/^(?!\/api\/).*/, (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Kisakye Digital Gadgets server running on http://localhost:${PORT}`);
  });
}

void startServer();
