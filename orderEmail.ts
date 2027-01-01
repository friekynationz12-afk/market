import { auth } from './firebase';
import { PasscodeRequiredError } from './adminAuth';
import type { Order } from '../types/marketplace';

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

export interface OrderEmailExtras {
  event?: OrderEmailEvent;
  productName?: string;
  productImage?: string;
  itemCount?: number;
  sellerNames?: string;
  paymentStatus?: string;
}

export interface SendOrderEmailResult {
  configured: boolean;
  sent: boolean;
  duplicate?: boolean;
  skipped?: boolean;
  message: string;
  emailId?: string;
  providerId?: string;
}

export async function sendOrderConfirmationEmail(
  order: Order,
  unlockToken: string | null,
  statusOverride?: Order['status'],
  extras?: OrderEmailExtras,
): Promise<SendOrderEmailResult> {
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

  const effectiveStatus = statusOverride || order.status;
  const resp = await fetch('/api/orders/send-confirmation', {
    method: 'POST',
    headers,
    body: JSON.stringify({
      to: (order.buyerEmail || '').trim(),
      event: extras?.event,
      buyerName: order.buyerName,
      orderNumber: order.orderNumber,
      productName: extras?.productName || '',
      productImage: extras?.productImage || '',
      itemsSummary: order.itemsSummary,
      itemCount: extras?.itemCount || order.itemCount || 1,
      subtotalUgx: order.subtotalUgx,
      deliveryFeeUgx: order.deliveryFeeUgx,
      totalUgx: order.totalUgx,
      deliveryAddress: order.deliveryAddress,
      paymentMethod: order.paymentMethod,
      paymentStatus: extras?.paymentStatus || '',
      status: effectiveStatus,
      sellerNames: extras?.sellerNames || order.sellerNames || 'Kisakye Market',
      courierName: order.courierName || '',
      trackingRef: order.trackingRef || '',
      adminNote: order.adminNote || '',
    }),
  });

  const data = (await resp.json().catch(() => ({}))) as Partial<SendOrderEmailResult> & {
    error?: string;
    passcodeRequired?: boolean;
  };
  if (resp.status === 403 && data.passcodeRequired) {
    throw new PasscodeRequiredError(data.error);
  }
  if (!resp.ok) {
    throw new Error(data.error || 'Could not send order email.');
  }
  return {
    configured: Boolean(data.configured),
    sent: Boolean(data.sent),
    duplicate: Boolean(data.duplicate),
    skipped: Boolean(data.skipped),
    message: data.message || (data.sent ? 'Order email sent.' : 'Email not sent.'),
    emailId: data.emailId || data.providerId,
    providerId: data.providerId,
  };
}
