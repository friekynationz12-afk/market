import { useEffect, useState } from 'react';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  CreditCard,
  MessageSquare,
  Package,
  Search,
  ShoppingBag,
  ShoppingCart,
  Store,
  Truck,
  X,
} from 'lucide-react';
import { SUBSCRIPTION_PAY_PHONE_DISPLAY } from '../data/catalog';
import type { AppView } from '../types/marketplace';

interface WelcomeTourModalProps {
  open: boolean;
  initialRole?: 'buyer' | 'seller';
  isSeller: boolean;
  onClose: () => void;
  onNavigate: (view: AppView) => void;
}

const BUYER_STEPS = [
  {
    icon: Search,
    title: '1. Browse & compare in UGX',
    body: 'Explore retail and wholesale products across Uganda. Filter by category, deals, or bulk offers, and tap the heart icon to save items for later.',
  },
  {
    icon: MessageSquare,
    title: '2. Ask sellers before you buy',
    body: 'Tap "Ask Seller" or WhatsApp on any product to confirm stock, delivery costs, or wholesale MOQ discounts before placing an order.',
  },
  {
    icon: ShoppingCart,
    title: '3. Checkout easily & safely',
    body: `Add items to your cart, enter your delivery area, and pay via Mobile Money (${SUBSCRIPTION_PAY_PHONE_DISPLAY}) or Cash on Delivery. Free delivery on orders UGX 300,000+.`,
  },
  {
    icon: Truck,
    title: '4. Track orders & email updates',
    body: 'Watch your order move from Pending to Confirmed, Dispatched, and Delivered inside My Orders, download receipts, and get automatic email updates.',
  },
];

const SELLER_STEPS = [
  {
    icon: Store,
    title: '1. Register your verified shop',
    body: 'Sign in with Google and complete the 5-step seller form with your shop name, delivery areas, payout number, and private ID check.',
  },
  {
    icon: CreditCard,
    title: '2. Activate a simple seller plan',
    body: `Choose Daily (UGX 1,000 / 1 day), Weekly (UGX 2,500 / 7 days), or Monthly (UGX 4,500 / 30 days) via Direct MoMo (${SUBSCRIPTION_PAY_PHONE_DISPLAY}), voucher, or checkout.`,
  },
  {
    icon: Package,
    title: '3. List retail & wholesale products',
    body: 'Upload crisp photos, set UGX prices, stock quantities, and optional wholesale MOQ pricing. You get low-stock alerts automatically.',
  },
  {
    icon: Bell,
    title: '4. Fulfill orders & reply fast',
    body: 'Track incoming orders in Seller Hub, chat directly with buyers in Messages, and stay notified with instant order and subscription emails.',
  },
];

export function WelcomeTourModal({
  open,
  initialRole = 'buyer',
  isSeller,
  onClose,
  onNavigate,
}: WelcomeTourModalProps) {
  const [role, setRole] = useState<'buyer' | 'seller'>(initialRole);

  useEffect(() => {
    if (open) setRole(initialRole);
  }, [open, initialRole]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const steps = role === 'buyer' ? BUYER_STEPS : SELLER_STEPS;

  const handlePrimaryAction = () => {
    onClose();
    if (role === 'buyer') {
      onNavigate('categories');
    } else {
      onNavigate(isSeller ? 'seller-hub' : 'seller-register');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/60 p-0 backdrop-blur-[2px] sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="welcome-tour-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        {/* Brand header */}
        <div className="relative bg-gradient-to-br from-brand via-brand-royal to-[#1d63db] p-5 text-white sm:p-7">
          <button
            type="button"
            onClick={onClose}
            aria-label="Close welcome guide"
            className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-xl bg-white/15 text-white transition hover:bg-white/25"
          >
            <X className="size-4" />
          </button>

          <div className="flex items-center gap-3 pr-10">
            <img
              src="/assets/aistudio/file_000000002f0481f58c4b74168f9528ee_d3d1ad30.png"
              alt="Kisakye Market logo"
              className="h-11 w-11 shrink-0 rounded-xl bg-white object-cover p-0.5 shadow-sm"
            />
            <div>
              <p className="text-[11px] font-bold tracking-wider text-orange-300">
                BUY SMART. SELL MORE.
              </p>
              <h2
                id="welcome-tour-title"
                className="font-display text-xl font-extrabold leading-tight sm:text-2xl"
              >
                Welcome to Kisakye Market
              </h2>
            </div>
          </div>

          <p className="mt-3 max-w-xl text-xs leading-relaxed text-white/90 sm:text-sm">
            Uganda&apos;s marketplace connecting everyday shoppers, wholesale buyers, and verified
            sellers. Pick your guide below to see how everything works.
          </p>

          {/* Segmented interactive role switcher */}
          <div
            role="tablist"
            aria-label="Choose guide"
            className="mt-4 inline-flex w-full rounded-xl bg-white/15 p-1 sm:w-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={role === 'buyer'}
              onClick={() => setRole('buyer')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition sm:flex-none ${
                role === 'buyer'
                  ? 'bg-white text-brand shadow-xs'
                  : 'text-white/90 hover:text-white'
              }`}
            >
              <ShoppingBag className="size-3.5" aria-hidden="true" />
              How to Buy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={role === 'seller'}
              onClick={() => setRole('seller')}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-xs font-bold transition sm:flex-none ${
                role === 'seller'
                  ? 'bg-white text-brand shadow-xs'
                  : 'text-white/90 hover:text-white'
              }`}
            >
              <Store className="size-3.5" aria-hidden="true" />
              How to Sell
            </button>
          </div>
        </div>

        {/* Steps */}
        <div className="p-5 sm:p-7">
          <div className="grid gap-3.5 sm:grid-cols-2">
            {steps.map((step) => {
              const Icon = step.icon;
              return (
                <div
                  key={step.title}
                  className="rounded-2xl border border-slate-200/90 bg-slate-50/70 p-4"
                >
                  <div
                    className={`grid h-9 w-9 place-items-center rounded-xl ${
                      role === 'buyer'
                        ? 'bg-brand-royal/10 text-brand-royal'
                        : 'bg-orange-100 text-brand-orange'
                    }`}
                  >
                    <Icon className="size-[18px]" aria-hidden="true" />
                  </div>
                  <h3 className="mt-3 font-display text-sm font-bold text-slate-900">
                    {step.title}
                  </h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-600">{step.body}</p>
                </div>
              );
            })}
          </div>

          <div className="mt-5 flex items-center gap-2 border-t border-slate-100 pt-4 text-xs text-slate-600">
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600" aria-hidden="true" />
            <span>
              Need help anytime? Tap <strong>How It Works</strong> in the top menu or message
              support on WhatsApp at <strong>{SUBSCRIPTION_PAY_PHONE_DISPLAY}</strong>.
            </span>
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 bg-white px-5 text-xs font-bold text-slate-700 transition hover:bg-slate-50"
            >
              Got it, I&apos;ll explore
            </button>
            <button
              type="button"
              onClick={handlePrimaryAction}
              className={`inline-flex h-11 items-center justify-center gap-1.5 rounded-xl px-6 text-xs font-bold text-white transition ${
                role === 'buyer'
                  ? 'bg-brand-royal hover:bg-brand'
                  : 'bg-brand-orange hover:bg-brand-orange-dark'
              }`}
            >
              {role === 'buyer'
                ? 'Start Shopping Now'
                : isSeller
                ? 'Open Seller Hub'
                : 'Start Selling Today'}
              <ArrowRight className="size-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
