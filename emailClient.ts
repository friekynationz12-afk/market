import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db } from './firebase';
import { PasscodeRequiredError } from './adminAuth';
import type { AdminEmailSettings, NotificationPreferences, SubscriptionPlan } from '../types/marketplace';

export interface EmailApiResult {
  configured: boolean;
  sent: boolean;
  duplicate?: boolean;
  skipped?: boolean;
  logId?: string;
  providerId?: string;
  attempts?: number;
  message: string;
  expiresAt?: number;
}

export interface EmailUserStatus {
  configured: boolean;
  email: string;
  googleVerified: boolean;
  customLinkVerified: boolean;
  verified: boolean;
}

export interface EmailDeliveryLogItem {
  id: string;
  eventType: string;
  recipient: string;
  recipientRole: 'buyer' | 'seller' | 'admin';
  subject: string;
  status: 'sent' | 'failed' | 'skipped' | 'unconfigured';
  attempts: number;
  idempotencyKey: string;
  providerId: string;
  error: string;
  createdAt: number;
}

export interface EmailLogsResponse {
  configured: boolean;
  fromAddress: string;
  stats: {
    totalLogged: number;
    sent24h: number;
    failed24h: number;
    skipped24h: number;
    unconfigured24h: number;
  };
  logs: EmailDeliveryLogItem[];
}

export const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  promotionalEmails: true,
  marketingNewsletters: true,
  orderNotifications: true,
  paymentConfirmations: true,
  securityNotifications: true,
};

export const DEFAULT_ADMIN_EMAIL_SETTINGS: AdminEmailSettings = {
  nonEssentialEnabled: true,
  newBuyerAlerts: true,
  newSellerAlerts: true,
  newOrderAlerts: true,
  paymentAlerts: true,
  suspiciousActivityAlerts: true,
  complaintAlerts: true,
};

async function authHeaders(unlockToken?: string | null): Promise<Record<string, string>> {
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

async function handleJsonResponse<T>(resp: Response, fallbackMsg: string): Promise<T> {
  const data = (await resp.json().catch(() => ({}))) as T & {
    error?: string;
    passcodeRequired?: boolean;
  };
  if (resp.status === 403 && data.passcodeRequired) {
    throw new PasscodeRequiredError(data.error);
  }
  if (!resp.ok) {
    throw new Error(data.error || fallbackMsg);
  }
  return data;
}

export async function fetchEmailStatus(): Promise<EmailUserStatus> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/status', { method: 'GET', headers });
  return handleJsonResponse<EmailUserStatus>(resp, 'Could not load email verification status.');
}

export async function sendVerificationEmail(name?: string): Promise<EmailApiResult> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/verification/send', {
    method: 'POST',
    headers,
    body: JSON.stringify({ name: name || '' }),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send verification email.');
}

export async function sendWelcomeEmail(input: {
  role: 'buyer' | 'seller';
  name?: string;
  shopName?: string;
}): Promise<EmailApiResult> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/welcome', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send welcome email.');
}

export async function sendAccountEmailEvent(input: {
  event:
    | 'password_reset'
    | 'password_changed'
    | 'new_login'
    | 'email_changed'
    | 'security_alert'
    | 'account_suspended'
    | 'account_restored';
  name?: string;
  detail?: string;
  dedupeKey?: string;
}): Promise<EmailApiResult> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/account-event', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send account notification.');
}

export async function sendOrderPlacedEmail(input: {
  orderNumber: string;
  buyerName: string;
  productName?: string;
  productImage?: string;
  itemsSummary: string;
  itemCount: number;
  subtotalUgx: number;
  deliveryFeeUgx: number;
  totalUgx: number;
  deliveryAddress: string;
  paymentMethod: 'mobile_money' | 'cash_on_delivery';
  sellerNames: string;
}): Promise<EmailApiResult> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/order-placed', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send order confirmation email.');
}

export async function sendSubscriptionEmailEvent(input: {
  event: 'payment_confirmed' | 'activated' | 'reminder_3d' | 'reminder_1d' | 'expired' | 'renewed';
  shopName: string;
  plan: SubscriptionPlan;
  expiresAtMs?: number;
  paymentRef?: string;
}): Promise<EmailApiResult> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/subscription-event', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send subscription email.');
}

export async function sendSellerAlertEmail(
  input: {
    to?: string;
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
      | 'selling_suspended';
    shopName?: string;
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
  unlockToken?: string | null,
): Promise<EmailApiResult> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/seller-alert', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send seller alert email.');
}

export async function sendSellerStatusEmail(
  input: {
    to: string;
    shopName: string;
    status: 'approved' | 'activated' | 'suspended' | 'rejected' | 'needs_info';
    note?: string;
  },
  unlockToken: string | null,
): Promise<EmailApiResult> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/seller-status', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send seller status email.');
}

export async function sendAdminAlertEmail(input: {
  event: 'refund_requested' | 'customer_complaint' | 'payment_failed' | 'suspicious_activity';
  summary: string;
  reference?: string;
  amountUgx?: number;
  details?: string;
}): Promise<EmailApiResult> {
  const headers = await authHeaders();
  const resp = await fetch('/api/emails/admin-alert', {
    method: 'POST',
    headers,
    body: JSON.stringify(input),
  });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send support alert.');
}

export async function fetchEmailLogs(unlockToken: string | null): Promise<EmailLogsResponse> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/logs', { method: 'GET', headers });
  return handleJsonResponse<EmailLogsResponse>(resp, 'Could not load email delivery logs.');
}

export async function fetchAdminEmailSettings(
  unlockToken: string | null,
): Promise<AdminEmailSettings> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/admin-settings', { method: 'GET', headers });
  return handleJsonResponse<AdminEmailSettings>(resp, 'Could not load admin email settings.');
}

export async function saveAdminEmailSettingsToServer(
  settings: Partial<AdminEmailSettings>,
  unlockToken: string | null,
): Promise<AdminEmailSettings> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/admin-settings', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      nonEssentialEnabled: Boolean(settings.nonEssentialEnabled),
      newBuyerAlerts: Boolean(settings.newBuyerAlerts),
      newSellerAlerts: Boolean(settings.newSellerAlerts),
      newOrderAlerts: Boolean(settings.newOrderAlerts),
      paymentAlerts: Boolean(settings.paymentAlerts),
      suspiciousActivityAlerts: Boolean(settings.suspiciousActivityAlerts),
      complaintAlerts: Boolean(settings.complaintAlerts),
    }),
  });
  return handleJsonResponse<AdminEmailSettings>(resp, 'Could not save admin email settings.');
}

export async function sendTestEmail(unlockToken: string | null): Promise<EmailApiResult> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/test', { method: 'POST', headers });
  return handleJsonResponse<EmailApiResult>(resp, 'Could not send test email.');
}

export async function runRenewalReminders(
  sellers: Array<{ email: string; shopName: string; plan: string; expiresAtMs: number }>,
  unlockToken: string | null,
): Promise<{ configured: boolean; sentCount: number; skippedCount: number }> {
  const headers = await authHeaders(unlockToken);
  const resp = await fetch('/api/emails/renewal-reminders', {
    method: 'POST',
    headers,
    body: JSON.stringify({ sellers }),
  });
  return handleJsonResponse(resp, 'Could not dispatch renewal reminders.');
}

// Firestore persistence helpers (strictly match firestore.rules field sets)
export async function loadUserNotificationPrefs(uid: string): Promise<NotificationPreferences> {
  const snap = await getDoc(doc(db, 'notificationPreferences', uid));
  if (!snap.exists()) {
    return { ...DEFAULT_NOTIFICATION_PREFS };
  }
  const data = snap.data() as Partial<NotificationPreferences>;
  return {
    promotionalEmails: data.promotionalEmails !== false,
    marketingNewsletters: data.marketingNewsletters !== false,
    orderNotifications: true,
    paymentConfirmations: true,
    securityNotifications: true,
    updatedAt: data.updatedAt,
  };
}

export async function saveUserNotificationPrefs(
  uid: string,
  prefs: Pick<NotificationPreferences, 'promotionalEmails' | 'marketingNewsletters'>,
): Promise<void> {
  await setDoc(doc(db, 'notificationPreferences', uid), {
    promotionalEmails: Boolean(prefs.promotionalEmails),
    marketingNewsletters: Boolean(prefs.marketingNewsletters),
    orderNotifications: true,
    paymentConfirmations: true,
    securityNotifications: true,
    updatedAt: serverTimestamp(),
  });
}

export async function loadAdminEmailSettingsDoc(): Promise<AdminEmailSettings | null> {
  const snap = await getDoc(doc(db, 'settings', 'emailNotifications'));
  if (!snap.exists()) return null;
  const data = snap.data() as Partial<AdminEmailSettings>;
  return {
    nonEssentialEnabled: data.nonEssentialEnabled !== false,
    newBuyerAlerts: data.newBuyerAlerts !== false,
    newSellerAlerts: data.newSellerAlerts !== false,
    newOrderAlerts: data.newOrderAlerts !== false,
    paymentAlerts: data.paymentAlerts !== false,
    suspiciousActivityAlerts: data.suspiciousActivityAlerts !== false,
    complaintAlerts: data.complaintAlerts !== false,
    updatedAt: data.updatedAt,
  };
}

export async function saveAdminEmailSettingsDoc(settings: AdminEmailSettings): Promise<void> {
  await setDoc(doc(db, 'settings', 'emailNotifications'), {
    nonEssentialEnabled: Boolean(settings.nonEssentialEnabled),
    newBuyerAlerts: Boolean(settings.newBuyerAlerts),
    newSellerAlerts: Boolean(settings.newSellerAlerts),
    newOrderAlerts: Boolean(settings.newOrderAlerts),
    paymentAlerts: Boolean(settings.paymentAlerts),
    suspiciousActivityAlerts: Boolean(settings.suspiciousActivityAlerts),
    complaintAlerts: Boolean(settings.complaintAlerts),
    updatedAt: serverTimestamp(),
  });
}
