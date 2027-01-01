import { useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import {
  CheckCircle2,
  Clock,
  Download,
  MessageSquare,
  PackageCheck,
  ShoppingBag,
  Truck,
  XCircle,
} from 'lucide-react';
import { formatUgx, SUBSCRIPTION_PAY_PHONE_DISPLAY } from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { Order, OrderStatus } from '../types/marketplace';
import { PageGuideBanner } from './PageGuideBanner';

interface MyOrdersViewProps {
  user: User | null;
  orders: Order[];
  loading: boolean;
  onSignIn: () => Promise<void>;
  onOrdersChanged: () => void;
  onBrowse: () => void;
  onContactSeller: (sellerId: string, sellerName: string, productTitle?: string) => void;
}

const STATUS_META: Record<OrderStatus, { label: string; badge: string; step: number }> = {
  pending: { label: 'Pending', badge: 'bg-amber-50 text-amber-800 ring-amber-200', step: 1 },
  confirmed: { label: 'Confirmed', badge: 'bg-sky-50 text-sky-800 ring-sky-200', step: 2 },
  dispatched: { label: 'Dispatched', badge: 'bg-indigo-50 text-indigo-800 ring-indigo-200', step: 3 },
  delivered: { label: 'Delivered', badge: 'bg-emerald-50 text-emerald-800 ring-emerald-200', step: 4 },
  cancelled: { label: 'Cancelled', badge: 'bg-rose-50 text-rose-800 ring-rose-200', step: 0 },
};

function formatOrderDate(value: unknown): string {
  const ms = (value as { toMillis?: () => number } | undefined)?.toMillis?.();
  if (!ms) return 'Just now';
  return new Date(ms).toLocaleDateString('en-UG', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

function downloadOrderReceipt(order: Order): void {
  const lines = [
    'KISAKYE DIGITAL GADGETS — ORDER RECEIPT',
    '================================',
    `Order Ref:      ${order.orderNumber}`,
    `Date:           ${formatOrderDate(order.createdAt)}`,
    `Status:         ${STATUS_META[order.status].label}`,
    '',
    `Buyer:          ${order.buyerName}`,
    `Phone:          ${order.buyerPhone}`,
    `Delivery Area:  ${order.deliveryAddress}`,
    order.courierName ? `Courier:        ${order.courierName}` : '',
    order.trackingRef ? `Tracking Ref:   ${order.trackingRef}` : '',
    '',
    `Sellers:        ${order.sellerNames}`,
    `Items:          ${order.itemsSummary}`,
    '',
    `Subtotal:       ${formatUgx(order.subtotalUgx)}`,
    `Delivery Fee:   ${order.deliveryFeeUgx === 0 ? 'Free' : formatUgx(order.deliveryFeeUgx)}`,
    `Total Amount:   ${formatUgx(order.totalUgx)}`,
    `Payment Method: ${order.paymentMethod === 'mobile_money' ? `Mobile Money (${SUBSCRIPTION_PAY_PHONE_DISPLAY})` : 'Cash on Delivery'}`,
    order.adminNote ? `Note:           ${order.adminNote}` : '',
  ]
    .filter((l) => l !== '')
    .join('\r\n');

  const blob = new Blob([lines], { type: 'text/plain;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `kisakye-receipt-${order.orderNumber}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function MyOrdersView({
  user,
  orders,
  loading,
  onSignIn,
  onOrdersChanged,
  onBrowse,
  onContactSeller,
}: MyOrdersViewProps) {
  const [filter, setFilter] = useState<'all' | OrderStatus>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    if (filter === 'all') return orders;
    return orders.filter((o) => o.status === filter);
  }, [orders, filter]);

  const handleCancelOrder = async (order: Order) => {
    if (confirmCancelId !== order.id) {
      setConfirmCancelId(order.id);
      window.setTimeout(() => setConfirmCancelId((curr) => (curr === order.id ? null : curr)), 3500);
      return;
    }
    setConfirmCancelId(null);
    setBusyId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'cancelled',
        updatedAt: serverTimestamp(),
      });
      onOrdersChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelivery = async (order: Order) => {
    setBusyId(order.id);
    try {
      await updateDoc(doc(db, 'orders', order.id), {
        status: 'delivered',
        updatedAt: serverTimestamp(),
      });
      onOrdersChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand/10 text-brand">
          <ShoppingBag className="size-7" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">My Orders</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Sign in with Google to track deliveries, download receipts, and contact sellers.
        </p>
        <button
          type="button"
          onClick={() => void onSignIn()}
          className="mt-6 h-11 rounded-xl bg-brand px-6 text-sm font-bold text-white transition hover:bg-brand-light"
        >
          Sign in with Google
        </button>
        <PageGuideBanner
          id="orders-guest"
          className="mt-8 text-left"
          tone="blue"
          title="How order tracking works"
          description="Every order you place is saved here so you always know where your package is."
          steps={[
            'Follow live stages: Pending → Confirmed → Dispatched → Delivered.',
            'Download your UGX receipt anytime with one tap.',
            'Message the seller directly if you have questions about delivery.',
          ]}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">My Orders</h1>
          <p className="mt-0.5 text-xs text-slate-500 tabular-nums">
            {orders.length} order{orders.length === 1 ? '' : 's'} placed on KISAKYE DIGITAL GADGETS
          </p>
        </div>
        <div className="no-scrollbar flex gap-1 overflow-x-auto rounded-xl bg-slate-200/70 p-1">
          {(['all', 'pending', 'confirmed', 'dispatched', 'delivered', 'cancelled'] as const).map(
            (st) => (
              <button
                key={st}
                type="button"
                onClick={() => setFilter(st)}
                className={`shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                  filter === st ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                }`}
              >
                {st}
              </button>
            ),
          )}
        </div>
      </div>

      <PageGuideBanner
        id="orders"
        className="mt-4"
        tone="blue"
        title="How to track & manage your orders"
        description="See live updates from sellers and confirm delivery as soon as your package arrives."
        steps={[
          'Status flow: Pending → Confirmed → Dispatched → Delivered.',
          'Tap Download Receipt to save your UGX order summary anytime.',
          'Use Contact seller if you have questions about delivery timing.',
        ]}
      />

      {loading ? (
        <div className="mt-6 rounded-2xl bg-white p-10 text-center text-sm text-slate-500 ring-1 ring-slate-200">
          Loading your orders…
        </div>
      ) : filtered.length === 0 ? (
        <div className="mt-6 rounded-3xl bg-white p-12 text-center ring-1 ring-slate-200">
          <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-400">
            <ShoppingBag className="size-6" />
          </div>
          <p className="mt-4 font-display text-base font-bold text-slate-900">
            {filter === 'all' ? 'No orders yet' : `No ${filter} orders`}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {filter === 'all'
              ? 'Orders you place at checkout will show live tracking right here.'
              : 'Try switching status filters to view your other orders.'}
          </p>
          <button
            type="button"
            onClick={onBrowse}
            className="mt-5 h-10 rounded-xl bg-brand-orange px-5 text-xs font-bold text-white"
          >
            Browse products
          </button>
        </div>
      ) : (
        <div className="mt-6 space-y-4">
          {filtered.map((order) => {
            const meta = STATUS_META[order.status] || STATUS_META.pending;
            const firstSellerId = order.sellerIds?.[0];
            return (
              <div
                key={order.id}
                className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-display text-base font-bold text-slate-900">
                      Order {order.orderNumber}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {formatOrderDate(order.createdAt)} · {order.sellerNames}
                    </p>
                  </div>
                  <span className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ring-1 ${meta.badge}`}>
                    {meta.label}
                  </span>
                </div>

                {/* Order tracking timeline */}
                {order.status !== 'cancelled' && (
                  <div className="mt-4 grid grid-cols-4 gap-2 text-center">
                    {[
                      { step: 1, label: 'Pending', Icon: Clock },
                      { step: 2, label: 'Confirmed', Icon: CheckCircle2 },
                      { step: 3, label: 'Dispatched', Icon: Truck },
                      { step: 4, label: 'Delivered', Icon: PackageCheck },
                    ].map(({ step, label, Icon }) => {
                      const done = meta.step >= step;
                      return (
                        <div key={step} className="flex flex-col items-center gap-1">
                          <span
                            className={`grid h-7 w-7 place-items-center rounded-full ${
                              done
                                ? 'bg-emerald-600 text-white'
                                : 'bg-slate-100 text-slate-400'
                            }`}
                          >
                            <Icon className="size-3.5" />
                          </span>
                          <span
                            className={`text-[10.5px] font-semibold ${
                              done ? 'text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {label}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="mt-4 space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700">
                  <p>{order.itemsSummary}</p>
                  <p className="text-slate-500">
                    <strong>Delivery to:</strong> {order.deliveryAddress} · {order.buyerPhone}
                  </p>
                  {(order.courierName || order.trackingRef) && (
                    <p className="font-semibold text-brand">
                      {order.courierName ? `Courier: ${order.courierName}` : ''}
                      {order.courierName && order.trackingRef ? ' · ' : ''}
                      {order.trackingRef ? `Ref: ${order.trackingRef}` : ''}
                    </p>
                  )}
                  {order.adminNote && (
                    <p className="rounded-lg bg-amber-50 px-2.5 py-1 font-medium text-amber-900">
                      Update: {order.adminNote}
                    </p>
                  )}
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3">
                  <div className="text-xs">
                    <span className="font-extrabold text-brand tabular-nums">
                      {formatUgx(order.totalUgx)}
                    </span>
                    <span className="ml-2 text-slate-500">
                      {order.paymentMethod === 'mobile_money' ? 'Mobile Money' : 'Cash on Delivery'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => downloadOrderReceipt(order)}
                      className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                    >
                      <Download className="size-3.5" /> Receipt
                    </button>

                    {firstSellerId && (
                      <button
                        type="button"
                        onClick={() =>
                          onContactSeller(firstSellerId, order.sellerNames, order.orderNumber)
                        }
                        className="inline-flex h-9 items-center gap-1 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-brand transition hover:bg-brand/5"
                      >
                        <MessageSquare className="size-3.5" /> Message seller
                      </button>
                    )}

                    {order.status === 'pending' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleCancelOrder(order)}
                        className={`inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-bold transition disabled:opacity-60 ${
                          confirmCancelId === order.id
                            ? 'bg-rose-600 text-white'
                            : 'border border-rose-200 text-rose-700 hover:bg-rose-50'
                        }`}
                      >
                        <XCircle className="size-3.5" />
                        {confirmCancelId === order.id ? 'Confirm cancel?' : 'Cancel'}
                      </button>
                    )}

                    {order.status === 'dispatched' && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleConfirmDelivery(order)}
                        className="inline-flex h-9 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                      >
                        <CheckCircle2 className="size-3.5" /> Confirm delivered
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
