import { auth } from './firebase';
import type { SubscriptionPlan } from '../types/marketplace';

export interface MomoMatchResult {
  found: boolean;
  autoSyncConfigured: boolean;
  txId?: string;
  amountUgx?: number;
  provider?: 'airtel_money' | 'mtn_momo';
  senderPhone?: string;
  receivedAt?: number;
  message?: string;
}

export interface MomoReceiptItem {
  txId: string;
  amountUgx: number;
  senderPhone: string;
  provider: 'airtel_money' | 'mtn_momo';
  receivedAt: number;
  claimedByUid: string | null;
  claimedPlan: SubscriptionPlan | null;
}

export interface MomoReceiptsResponse {
  autoSyncConfigured: boolean;
  receipts: MomoReceiptItem[];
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

export async function matchIncomingMomo(input: {
  plan: SubscriptionPlan;
  phone: string;
}): Promise<MomoMatchResult> {
  const headers = await getBearerHeaders();
  const qs = new URLSearchParams({
    plan: input.plan,
    phone: input.phone.trim(),
  });
  const resp = await fetch(`/api/momo/match?${qs.toString()}`, {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as MomoMatchResult & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not check incoming payments right now.');
  }
  return data;
}

export async function fetchMomoReceipts(
  unlockToken?: string | null,
): Promise<MomoReceiptsResponse> {
  const headers = await getBearerHeaders();
  if (unlockToken) headers['X-Admin-Unlock'] = unlockToken;
  const resp = await fetch('/api/momo/receipts', {
    method: 'GET',
    headers,
  });
  const data = (await resp.json().catch(() => ({}))) as Partial<MomoReceiptsResponse> & {
    error?: string;
  };
  if (!resp.ok) {
    throw new Error(data.error || 'Could not load synced Mobile Money receipts.');
  }
  return {
    autoSyncConfigured: Boolean(data.autoSyncConfigured),
    receipts: Array.isArray(data.receipts) ? data.receipts : [],
  };
}
