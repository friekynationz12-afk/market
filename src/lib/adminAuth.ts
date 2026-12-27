import { auth } from './firebase';
import { apiUrl, readApiResponse } from './api';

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
  const resp = await fetch(apiUrl('/api/admin/passcode/status'), {
    method: 'GET',
    headers,
  });
  const data = await readApiResponse<Partial<AdminPasscodeStatus> & {
    error?: string;
  }>(resp);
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
  const resp = await fetch(apiUrl('/api/admin/passcode/setup'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ passcode }),
  });
  const data = await readApiResponse<Partial<AdminPasscodeUnlockResult> & {
    error?: string;
  }>(resp);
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
  const resp = await fetch(apiUrl('/api/admin/passcode/verify'), {
    method: 'POST',
    headers,
    body: JSON.stringify({ passcode }),
  });
  const data = await readApiResponse<Partial<AdminPasscodeUnlockResult> & {
    error?: string;
  }>(resp);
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
    await fetch(apiUrl('/api/admin/passcode/lock'), {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    });
  } catch {
    // Ignore network errors while clearing local in-memory token
  }
}
