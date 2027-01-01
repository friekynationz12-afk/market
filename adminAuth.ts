import { auth } from './firebase';

export interface AdminPasscodeStatus {
  configured: boolean;
  source: 'env' | 'claimed' | 'none';
  unlocked: boolean;
}

export interface AdminPasscodeUnlockResult {
  unlocked: boolean;
  unlockToken: string;
  source: 'env' | 'claimed';
}

export interface AdminSecurityOverview {
  adminEmail: string;
  passcodeSource: 'env' | 'claimed' | 'none';
  passcodeTtlMinutes: number;
  activeUnlockSessions: number;
  recentFailedPasscodeAttempts: number;
  ssentezoConfigured: boolean;
  ssentezoWebhookConfigured: boolean;
  pesapalConfigured: boolean;
  momoAutoSyncConfigured: boolean;
  emailConfigured: boolean;
  twaConfigured: boolean;
}

export class PasscodeRequiredError extends Error {
  constructor(message = 'Admin dashboard is locked. Enter your admin passcode to continue.') {
    super(message);
    this.name = 'PasscodeRequiredError';
  }
}

async function getAdminHeaders(unlockToken?: string | null): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google first.');
  }
  const idToken = await user.getIdToken();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${idToken}`,
    'Content-Type': 'application/json',
  };
  if (unlockToken) {
    headers['X-Admin-Unlock'] = unlockToken;
  }
  return headers;
}

export async function fetchAdminPasscodeStatus(
  unlockToken?: string | null,
): Promise<AdminPasscodeStatus> {
  const headers = await getAdminHeaders(unlockToken);
  const resp = await fetch('/api/admin/passcode/status', {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<AdminPasscodeStatus> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not check admin security status.');
  }
  return {
    configured: Boolean(data.configured),
    source: data.source === 'env' || data.source === 'claimed' ? data.source : 'none',
    unlocked: Boolean(data.unlocked),
  };
}

export async function setupAdminPasscode(passcode: string): Promise<AdminPasscodeUnlockResult> {
  const headers = await getAdminHeaders();
  const resp = await fetch('/api/admin/passcode/setup', {
    method: 'POST',
    headers,
    body: JSON.stringify({ passcode }),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<AdminPasscodeUnlockResult> & {
    error?: string;
  };
  if (!resp.ok || !data.unlockToken) {
    throw new Error(data.error || 'Could not set admin passcode.');
  }
  return {
    unlocked: true,
    unlockToken: data.unlockToken,
    source: data.source === 'env' ? 'env' : 'claimed',
  };
}

export async function verifyAdminPasscode(passcode: string): Promise<AdminPasscodeUnlockResult> {
  const headers = await getAdminHeaders();
  const resp = await fetch('/api/admin/passcode/verify', {
    method: 'POST',
    headers,
    body: JSON.stringify({ passcode }),
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<AdminPasscodeUnlockResult> & {
    error?: string;
  };
  if (!resp.ok || !data.unlockToken) {
    throw new Error(data.error || 'Incorrect admin passcode.');
  }
  return {
    unlocked: true,
    unlockToken: data.unlockToken,
    source: data.source === 'env' ? 'env' : 'claimed',
  };
}

export async function lockAdminPasscode(unlockToken?: string | null): Promise<void> {
  if (!unlockToken) return;
  try {
    const headers = await getAdminHeaders(unlockToken);
    await fetch('/api/admin/passcode/lock', {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
  } catch {
    // Ignore network errors while clearing local in-memory token
  }
}

export async function fetchAdminSecurityOverview(
  unlockToken: string | null,
): Promise<AdminSecurityOverview> {
  const headers = await getAdminHeaders(unlockToken);
  const resp = await fetch('/api/admin/security-overview', {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<AdminSecurityOverview> & {
    error?: string;
    passcodeRequired?: boolean;
  };
  if (resp.status === 403 && data.passcodeRequired) {
    throw new PasscodeRequiredError(data.error);
  }
  if (!resp.ok) {
    throw new Error(data.error || 'Could not load admin security status.');
  }
  return {
    adminEmail: data.adminEmail || '',
    passcodeSource:
      data.passcodeSource === 'env' || data.passcodeSource === 'claimed'
        ? data.passcodeSource
        : 'none',
    passcodeTtlMinutes: Number(data.passcodeTtlMinutes || 120),
    activeUnlockSessions: Number(data.activeUnlockSessions || 0),
    recentFailedPasscodeAttempts: Number(data.recentFailedPasscodeAttempts || 0),
    ssentezoConfigured: Boolean(data.ssentezoConfigured),
    ssentezoWebhookConfigured: Boolean(data.ssentezoWebhookConfigured),
    pesapalConfigured: Boolean(data.pesapalConfigured),
    momoAutoSyncConfigured: Boolean(data.momoAutoSyncConfigured),
    emailConfigured: Boolean(data.emailConfigured),
    twaConfigured: Boolean(data.twaConfigured),
  };
}
