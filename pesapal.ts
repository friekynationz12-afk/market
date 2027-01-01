import { auth } from './firebase';
import type { SubscriptionPlan } from '../types/marketplace';

export interface PesapalConfig {
  configured: boolean;
  env: 'live' | 'sandbox';
}

export interface PesapalOrderResult {
  orderTrackingId: string;
  merchantReference: string;
  redirectUrl: string;
  plan: SubscriptionPlan;
  amountUgx: number;
  durationDays: number;
  env: 'live' | 'sandbox';
}

export interface PesapalStatusResult {
  status: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  verified: boolean;
  orderTrackingId: string;
  merchantReference: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  confirmationCode: string;
  paymentStatusDescription: string;
}

export interface PesapalDiagnosticsResult {
  configured: boolean;
  env: 'live' | 'sandbox';
  host: string;
  tokenOk: boolean;
  message: string;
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

export async function fetchPesapalConfig(): Promise<PesapalConfig> {
  const resp = await fetch('/api/pesapal/config');
  if (!resp.ok) {
    return { configured: false, env: 'live' };
  }
  const data = (await resp.json()) as { configured?: boolean; env?: string };
  return {
    configured: Boolean(data.configured),
    env: data.env === 'sandbox' ? 'sandbox' : 'live',
  };
}

export async function submitPesapalOrder(input: {
  plan: SubscriptionPlan;
  phone: string;
  sellerShopName: string;
}): Promise<PesapalOrderResult> {
  const headers = await getBearerHeaders();
  const resp = await fetch('/api/pesapal/submit-order', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  const data = (await resp.json().catch(() => ({}))) as PesapalOrderResult & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not start Pesapal checkout.');
  }
  return data;
}

export async function checkPesapalStatus(orderTrackingId: string): Promise<PesapalStatusResult> {
  const headers = await getBearerHeaders();
  const resp = await fetch(`/api/pesapal/status/${encodeURIComponent(orderTrackingId)}`, {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as PesapalStatusResult & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not verify Pesapal payment status.');
  }
  return data;
}

export async function fetchPesapalDiagnostics(
  unlockToken?: string | null,
): Promise<PesapalDiagnosticsResult> {
  const headers = await getBearerHeaders();
  if (unlockToken) headers['X-Admin-Unlock'] = unlockToken;
  const resp = await fetch('/api/pesapal/diagnostics', {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<PesapalDiagnosticsResult> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not test Pesapal connection.');
  }
  return {
    configured: Boolean(data.configured),
    env: data.env === 'sandbox' ? 'sandbox' : 'live',
    host: data.host || 'pay.pesapal.com',
    tokenOk: Boolean(data.tokenOk),
    message: data.message || 'Unknown status',
  };
}
