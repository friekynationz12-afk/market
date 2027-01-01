import { auth } from './firebase';
import type { SubscriptionPlan } from '../types/marketplace';

export interface SsentezoDepositResult {
  externalReference: string;
  plan: SubscriptionPlan;
  amountUgx: number;
  durationDays: number;
  msisdn: string;
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  ssentezoWalletReference: string | null;
  message: string;
}

export interface SsentezoStatusResult {
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  verified: boolean;
  externalReference: string;
  amount: number;
  currency: string;
  msisdn: string;
  ssentezoWalletReference: string | null;
  financialTransactionId: string | null;
}

export interface SsentezoBalanceResult {
  configured: boolean;
  data?: {
    available?: number;
    amount?: number;
    held?: number;
    formatted?: string;
    availableBalance?: number;
    balance?: number;
    currency?: string;
    heldBalance?: number;
    [key: string]: unknown;
  };
  error?: string;
}

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in with Google first.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchSsentezoConfig(): Promise<{ configured: boolean }> {
  const resp = await fetch('/api/ssentezo/config');
  if (!resp.ok) {
    return { configured: false };
  }
  const data = (await resp.json()) as { configured?: boolean };
  return { configured: Boolean(data.configured) };
}

export async function initiateSsentezoDeposit(input: {
  plan: SubscriptionPlan;
  msisdn: string;
  sellerShopName: string;
}): Promise<SsentezoDepositResult> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/ssentezo/deposit', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await resp.json().catch(() => ({}))) as SsentezoDepositResult & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not start Ssentezo payment prompt.');
  }
  return data;
}

export async function checkSsentezoStatus(
  externalReference: string,
): Promise<SsentezoStatusResult> {
  const headers = await getBearerHeaders();
  const resp = await fetch(
    `/api/ssentezo/status/${encodeURIComponent(externalReference)}`,
    {
      method: 'POST',
      headers,
      body: JSON.stringify({}),
    },
  );
  const data = (await resp.json().catch(() => ({}))) as SsentezoStatusResult & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not check Ssentezo transaction status.');
  }
  return data;
}

export async function fetchSsentezoBalance(
  unlockToken?: string | null,
): Promise<SsentezoBalanceResult> {
  const headers = await getBearerHeaders();
  if (unlockToken) headers['X-Admin-Unlock'] = unlockToken;
  const resp = await fetch('/api/ssentezo/balance', {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as SsentezoBalanceResult & {
    passcodeRequired?: boolean;
  };
  if (resp.status === 403 && data.passcodeRequired) {
    return { configured: true, error: data.error || 'Admin passcode required.' };
  }
  if (!resp.ok) {
    return { configured: true, error: data.error || 'Unable to load wallet balance.' };
  }
  return data;
}

export interface SsentezoDiagnosticsResult {
  configured: boolean;
  host: string;
  outboundIp: string | null;
  webhookConfigured: boolean;
  balanceOk: boolean;
  balanceMessage: string;
}

export async function fetchSsentezoDiagnostics(
  unlockToken?: string | null,
): Promise<SsentezoDiagnosticsResult> {
  const headers = await getBearerHeaders();
  if (unlockToken) headers['X-Admin-Unlock'] = unlockToken;
  const resp = await fetch('/api/ssentezo/diagnostics', {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<SsentezoDiagnosticsResult> & {
    error?: string;
    passcodeRequired?: boolean;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not run Ssentezo diagnostics.');
  }
  return {
    configured: Boolean(data.configured),
    host: data.host || 'wallet.ssentezo.com',
    outboundIp: data.outboundIp ?? null,
    webhookConfigured: Boolean(data.webhookConfigured),
    balanceOk: Boolean(data.balanceOk),
    balanceMessage: data.balanceMessage || 'Unknown status',
  };
}

