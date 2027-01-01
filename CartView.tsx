import { useState } from 'react';
import type { User } from 'firebase/auth';
import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import { CheckCircle2, Minus, Plus, ShoppingBag, Trash2 } from 'lucide-react';
import { formatUgx, SUBSCRIPTION_PAY_PHONE_DISPLAY, TONE_CLASSES } from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sendOrderPlacedEmail } from '../lib/emailClient';
import { LIMITS, normalizeUgPhone, VALIDATION_PATTERNS } from '../lib/validation';
import type { CartItem, OrderPaymentMethod, Product } from '../types/marketplace';
import { PageGuideBanner } from './PageGuideBanner';

interface CartViewProps {
  user: User | null;
  cart: CartItem[];
  products: Product[];
  onSignIn: () => Promise<void>;
  onUpdateQty: (productId: string, qty: number) => void;
  onRemove: (productId: string) => void;
  onClearCart: () => void;
  onBrowse: () => void;
  onViewOrders?: () => void;
}

export function CartView({
  user,
  cart,
  products,
  onSignIn,
  onUpdateQty,
  onRemove,
  onClearCart,
  onBrowse,
  onViewOrders,
}: CartViewProps) {
  const [placedOrder, setPlacedOrder] = useState<{
    orderNumber: string;
    totalUgx: number;
    paymentMethod: OrderPaymentMethod;
  } | null>(null);
  const [buyerName, setBuyerName] = useState(user?.displayName || '');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerEmail, setBuyerEmail] = useState(user?.email || '');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<OrderPaymentMethod>('mobile_money');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const lineItems = cart
    .map((item) => {
      const product = products.find((p) => p.id === item.productId);
      return product ? { ...item, product } : null;
    })
    .filter((x): x is { productId: string; quantity: number; product: Product } => x !== null);

  const subtotal = lineItems.reduce((sum, li) => sum + li.product.priceUgx * li.quantity, 0);
  const deliveryFee = subtotal >= 300000 || subtotal === 0 ? 0 : 10000;
  const total = subtotal + deliveryFee;

  if (placedOrder) {
    return (
      <div className="mx-auto max-w-xl px-4 py-12 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="size-8" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">
          Order {placedOrder.orderNumber} placed
        </h1>
        <p className="mt-2 text-sm text-slate-600 tabular-nums">
          Total: <strong>{formatUgx(placedOrder.totalUgx)}</strong>.{' '}
          {placedOrder.paymentMethod === 'mobile_money'
            ? `Send Mobile Money payment to ${SUBSCRIPTION_PAY_PHONE_DISPLAY} and our team will confirm and dispatch your order.`
            : 'Our team will confirm delivery details shortly for Cash on Delivery.'}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {onViewOrders && (
            <button
              type="button"
              onClick={() => {
                setPlacedOrder(null);
                onViewOrders();
              }}
              className="h-11 rounded-xl bg-brand-orange px-6 text-sm font-bold text-white transition hover:bg-brand-orange-dark"
            >
              Track my order
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPlacedOrder(null);
              onBrowse();
            }}
            className="h-11 rounded-xl bg-brand px-6 text-sm font-bold text-white transition hover:bg-brand-light"
          >
            Continue shopping
          </button>
        </div>
      </div>
    );
  }

  if (lineItems.length === 0) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-slate-100 text-slate-400">
          <ShoppingBag className="size-7" />
        </div>
        <h1 className="mt-4 font-display text-xl font-bold text-slate-900">Your cart is empty</h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Add electronics, fashion, groceries, or wholesale items in UGX to get started.
        </p>
        <button
          type="button"
          onClick={onBrowse}
          className="mt-5 h-11 rounded-xl bg-brand-orange px-6 text-sm font-bold text-white transition hover:bg-brand-orange-dark"
        >
          Browse products
        </button>
      </div>
    );
  }

  const handleCheckout = async () => {
    if (!user) {
      await onSignIn();
      return;
    }

    const nameTrim = buyerName.trim();
    const phoneNorm = normalizeUgPhone(buyerPhone);
    const emailTrim = (buyerEmail || user?.email || '').trim().slice(0, 160);
    const addrTrim = deliveryAddress.trim();

    if (nameTrim.length < LIMITS.buyerName.min || nameTrim.length > LIMITS.buyerName.max) {
      setError('Enter your full name (at least 2 characters).');
      return;
    }
    if (!VALIDATION_PATTERNS.ugPhone.test(phoneNorm)) {
      setError('Enter a valid Ugandan phone number (e.g. 0772123456 or +256772123456).');
      return;
    }
    if (emailTrim && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim)) {
      setError('Enter a valid email address for order confirmation, or leave it blank.');
      return;
    }
    if (addrTrim.length < LIMITS.deliveryAddress.min || addrTrim.length > LIMITS.deliveryAddress.max) {
      setError('Enter your delivery area, street, or district.');
      return;
    }
    const overStock = lineItems.find((li) => li.product.stockQty >= 0 && li.quantity > li.product.stockQty);
    if (overStock) {
      setError(`Only ${overStock.product.stockQty} unit(s) of ${overStock.product.title} available in stock.`);
      return;
    }

    setError('');
    setSubmitting(true);

    const orderNumber = `KM-${Math.floor(100000 + Math.random() * 900000)}`;
    const itemCount = Math.min(
      1000,
      lineItems.reduce((sum, li) => sum + li.quantity, 0),
    );
    const itemsSummary = lineItems
      .map((li) => `${li.product.title} x${li.quantity} (${formatUgx(li.product.priceUgx * li.quantity)})`)
      .join(', ')
      .slice(0, LIMITS.itemsSummary.max);
    const sellerNames = Array.from(new Set(lineItems.map((li) => li.product.sellerShopName)))
      .join(', ')
      .slice(0, LIMITS.sellerNames.max);
    const sellerIds = Array.from(
      new Set(
        lineItems
          .map((li) => li.product.ownerId)
          .filter((id): id is string => Boolean(id && /^[a-zA-Z0-9_\-]+$/.test(id))),
      ),
    ).slice(0, 20);

    try {
      await addDoc(collection(db, 'orders'), {
        orderNumber,
        buyerId: user.uid,
        buyerName: nameTrim,
        buyerPhone: phoneNorm,
        buyerEmail: emailTrim,
        deliveryAddress: addrTrim,
        paymentMethod,
        itemsSummary,
        itemCount,
        sellerNames: sellerNames || 'Kisakye Digital Gadgets',
        sellerIds,
        subtotalUgx: Math.round(subtotal),
        deliveryFeeUgx: Math.round(deliveryFee),
        totalUgx: Math.round(total),
        status: 'pending',
        adminNote: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const firstProd = lineItems[0]?.product;
      const firstImg = firstProd?.images?.find((u) => u.startsWith('https://')) || '';
      void sendOrderPlacedEmail({
        orderNumber,
        buyerName: nameTrim,
        productName: firstProd?.title || '',
        productImage: firstImg,
        itemsSummary,
        itemCount,
        subtotalUgx: Math.round(subtotal),
        deliveryFeeUgx: Math.round(deliveryFee),
        totalUgx: Math.round(total),
        deliveryAddress: addrTrim,
        paymentMethod,
        sellerNames: sellerNames || 'Kisakye Digital Gadgets',
      }).catch(() => {});
      setPlacedOrder({ orderNumber, totalUgx: total, paymentMethod });
      onClearCart();
    } catch (err) {
      setError('Could not place your order right now. Please try again.');
      handleFirestoreError(err, OperationType.CREATE, 'orders');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="font-display text-2xl font-extrabold text-slate-900">
        Shopping cart ({lineItems.reduce((n, l) => n + l.quantity, 0)})
      </h1>

      <PageGuideBanner
        id="cart"
        className="mt-4"
        tone="emerald"
        title="How checkout & delivery work"
        description="Complete your order in under a minute — we confirm every step by email and in My Orders."
        steps={[
          'Check your quantities and enjoy free delivery on orders of UGX 300,000 or more (UGX 10,000 below that).',
          `Pay via Mobile Money (${SUBSCRIPTION_PAY_PHONE_DISPLAY}) or pick Cash on Delivery at checkout.`,
          'Enter your Ugandan phone number, email & delivery area so the seller can dispatch quickly.',
        ]}
      />

      <div className="mt-6 grid gap-6 lg:grid-cols-[1.3fr_0.9fr]">
        <div className="space-y-3">
          {lineItems.map(({ product, quantity }) => (
            <div
              key={product.id}
              className="flex items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-200"
            >
              <div
                className={`grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br ${
                  TONE_CLASSES[product.tone] || TONE_CLASSES.sky
                } text-3xl`}
              >
                {product.images && product.images[0] ? (
                  <img
                    src={product.images[0]}
                    alt={product.title}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  product.emoji
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-slate-900">{product.title}</p>
                <p className="text-xs text-slate-500">{product.sellerShopName}</p>
                <p className="mt-1 text-sm font-extrabold text-brand tabular-nums">
                  {formatUgx(product.priceUgx)}
                </p>
              </div>
              <div className="flex flex-col items-end gap-2">
                <button
                  type="button"
                  onClick={() => onRemove(product.id)}
                  aria-label={`Remove ${product.title}`}
                  className="text-slate-400 transition hover:text-rose-600"
                >
                  <Trash2 className="size-4" />
                </button>
                <div className="flex items-center gap-1.5 rounded-lg bg-slate-100 p-0.5">
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => onUpdateQty(product.id, quantity - 1)}
                    className="grid h-7 w-7 place-items-center rounded-md bg-white text-slate-700"
                  >
                    <Minus className="size-3.5" />
                  </button>
                  <span className="min-w-[1.5rem] text-center text-xs font-bold tabular-nums">
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    disabled={product.stockQty > 0 && quantity >= product.stockQty}
                    onClick={() => onUpdateQty(product.id, quantity + 1)}
                    className="grid h-7 w-7 place-items-center rounded-md bg-white text-slate-700 disabled:opacity-40"
                  >
                    <Plus className="size-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>

        <div className="h-fit rounded-3xl bg-white p-5 ring-1 ring-slate-200">
          <h2 className="font-display text-base font-bold text-slate-900">Delivery summary</h2>
          <div className="mt-3 space-y-2 border-b border-slate-100 pb-3 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Subtotal</span>
              <span className="font-semibold text-slate-900 tabular-nums">{formatUgx(subtotal)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>Delivery</span>
              <span className="font-semibold text-slate-900 tabular-nums">
                {deliveryFee === 0 ? 'Free' : formatUgx(deliveryFee)}
              </span>
            </div>
            <div className="flex justify-between pt-2 text-base font-extrabold text-brand">
              <span>Total</span>
              <span className="tabular-nums">{formatUgx(total)}</span>
            </div>
          </div>

          <div className="mt-4 space-y-2.5">
            <input
              type="text"
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Your full name"
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
            />
            <input
              type="tel"
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="Phone (e.g. 0772123456)"
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
            />
            <input
              type="email"
              value={buyerEmail}
              onChange={(e) => setBuyerEmail(e.target.value)}
              placeholder="Email for order confirmation"
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
            />
            <input
              type="text"
              value={deliveryAddress}
              onChange={(e) => setDeliveryAddress(e.target.value)}
              placeholder="Delivery area / district"
              className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
            />

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPaymentMethod('mobile_money')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  paymentMethod === 'mobile_money'
                    ? 'border-brand bg-brand/5 text-brand'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Mobile Money
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('cash_on_delivery')}
                className={`rounded-xl border px-3 py-2 text-xs font-semibold transition ${
                  paymentMethod === 'cash_on_delivery'
                    ? 'border-brand bg-brand/5 text-brand'
                    : 'border-slate-200 text-slate-600'
                }`}
              >
                Cash on Delivery
              </button>
            </div>
            {paymentMethod === 'mobile_money' && (
              <p className="rounded-xl bg-slate-50 px-3 py-2 text-[11px] text-slate-600 tabular-nums">
                Mobile Money number: <strong>{SUBSCRIPTION_PAY_PHONE_DISPLAY}</strong>
              </p>
            )}

            {error && <p className="text-xs text-rose-600">{error}</p>}
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleCheckout()}
            className="mt-4 h-12 w-full rounded-xl bg-brand-orange text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
          >
            {!user
              ? 'Sign in with Google to place order'
              : submitting
              ? 'Placing order…'
              : `Place order · ${formatUgx(total)}`}
          </button>
          <p className="mt-2 text-center text-[11px] text-slate-400">
            Free delivery on orders above UGX 300,000
          </p>
        </div>
      </div>
    </div>
  );
}
