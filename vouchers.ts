import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { SUBSCRIPTION_PLAN_MAP } from '../data/catalog';
import { db } from './firebase';
import type {
  SellerProfile,
  SubscriptionPlan,
  SubscriptionVoucher,
} from '../types/marketplace';

const VOUCHER_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const VOUCHER_CODE_REGEX = /^KDG-[A-Z0-9]{4}-[A-Z0-9]{4}$/;

export function normalizeVoucherCode(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9\-]/g, '');
}

export function generateVoucherCode(): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => VOUCHER_ALPHABET[b % VOUCHER_ALPHABET.length]).join('');
  return `KDG-${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export async function createVouchersBatch(input: {
  plan: SubscriptionPlan;
  count: number;
  note: string;
}): Promise<SubscriptionVoucher[]> {
  const planMeta = SUBSCRIPTION_PLAN_MAP[input.plan];
  const qty = Math.min(20, Math.max(1, Math.floor(input.count)));
  const cleanNote = input.note.trim().slice(0, 120);
  const batch = writeBatch(db);
  const created: SubscriptionVoucher[] = [];
  const usedCodes = new Set<string>();

  while (usedCodes.size < qty) {
    const code = generateVoucherCode();
    if (usedCodes.has(code)) continue;
    usedCodes.add(code);
    const ref = doc(db, 'vouchers', code);
    const record: SubscriptionVoucher = {
      code,
      plan: planMeta.id,
      amountUgx: planMeta.amountUgx,
      durationDays: planMeta.durationDays,
      note: cleanNote,
      used: false,
      redeemedBy: '',
      redeemedShopName: '',
      redeemedAtMs: 0,
    };
    batch.set(ref, {
      ...record,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    created.push(record);
  }

  await batch.commit();
  return created;
}

export async function listAllVouchers(): Promise<SubscriptionVoucher[]> {
  const snap = await getDocs(queryLimit());
  const list = snap.docs.map((d) => d.data() as SubscriptionVoucher);
  list.sort((a, b) => {
    if (a.used !== b.used) return a.used ? 1 : -1;
    const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    return tb - ta;
  });
  return list;
}

function queryLimit() {
  return query(collection(db, 'vouchers'), limit(200));
}

export async function deleteVoucherByCode(code: string): Promise<void> {
  await deleteDoc(doc(db, 'vouchers', code));
}

export interface RedeemVoucherResult {
  code: string;
  plan: SubscriptionPlan;
  amountUgx: number;
  durationDays: number;
  expiresAtMs: number;
}

/**
 * Atomically redeems a one-time voucher code across:
 *   1. /vouchers/{code} (used: false -> true)
 *   2. /sellers/{uid} (subscriptionStatus: active, extends expiry)
 *   3. /subscriptions/{newId} (active ledger entry)
 */
export async function redeemVoucherAtomic(input: {
  rawCode: string;
  sellerUid: string;
  sellerShopName: string;
}): Promise<RedeemVoucherResult> {
  const code = normalizeVoucherCode(input.rawCode);
  if (!VOUCHER_CODE_REGEX.test(code)) {
    throw new Error('Enter a valid voucher code (format: KDG-XXXX-XXXX).');
  }

  const cleanShopName = input.sellerShopName.trim().slice(0, 80) || 'Kisakye Seller';
  const voucherRef = doc(db, 'vouchers', code);
  const sellerRef = doc(db, 'sellers', input.sellerUid);
  const subRef = doc(collection(db, 'subscriptions'));

  return runTransaction(db, async (tx) => {
    const [vSnap, sSnap] = await Promise.all([tx.get(voucherRef), tx.get(sellerRef)]);

    if (!vSnap.exists()) {
      throw new Error('Voucher code not found. Double-check the spelling and try again.');
    }
    const vData = vSnap.data() as SubscriptionVoucher;
    if (vData.used) {
      throw new Error('This voucher code has already been used.');
    }
    if (!sSnap.exists()) {
      throw new Error('Seller profile not found. Please finish seller registration first.');
    }

    const sData = sSnap.data() as SellerProfile;
    const nowMs = Date.now();
    const baseMs =
      sData.subscriptionStatus === 'active' &&
      typeof sData.subscriptionExpiresAtMs === 'number' &&
      sData.subscriptionExpiresAtMs > nowMs
        ? sData.subscriptionExpiresAtMs
        : nowMs;
    const expiresAtMs = baseMs + vData.durationDays * 86400000;

    tx.update(voucherRef, {
      used: true,
      redeemedBy: input.sellerUid,
      redeemedShopName: cleanShopName,
      redeemedAtMs: nowMs,
      updatedAt: serverTimestamp(),
    });

    tx.update(sellerRef, {
      subscriptionPlan: vData.plan,
      subscriptionStatus: 'active',
      subscriptionExpiresAtMs: expiresAtMs,
      lastVoucherCode: code,
      updatedAt: serverTimestamp(),
    });

    tx.set(subRef, {
      ownerId: input.sellerUid,
      sellerShopName: cleanShopName,
      plan: vData.plan,
      amountUgx: vData.amountUgx,
      durationDays: vData.durationDays,
      paymentMethod: 'airtel_money',
      payerPhone: '',
      paymentRef: code,
      status: 'active',
      reviewNote: `Activated instantly via voucher ${code}`,
      expiresAtMs,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    return {
      code,
      plan: vData.plan,
      amountUgx: vData.amountUgx,
      durationDays: vData.durationDays,
      expiresAtMs,
    };
  });
}
