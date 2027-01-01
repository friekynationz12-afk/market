import type { User } from 'firebase/auth';
import {
  Bell,
  ChevronRight,
  Heart,
  HelpCircle,
  LogOut,
  MessageSquare,
  Package,
  ShieldCheck,
  ShoppingCart,
  Store,
  User as UserIcon,
} from 'lucide-react';
import { ADMIN_EMAIL } from '../lib/firebase';
import type { AppView, SellerProfile } from '../types/marketplace';
import { PageGuideBanner } from './PageGuideBanner';

interface AccountViewProps {
  user: User | null;
  authReady: boolean;
  sellerProfile: SellerProfile | null;
  cartCount: number;
  wishlistCount: number;
  ordersCount?: number;
  unreadMessages?: number;
  onSignIn: () => Promise<void>;
  onSignOut: () => Promise<void>;
  onNavigate: (view: AppView) => void;
  onOpenGuide?: (role?: 'buyer' | 'seller') => void;
}

export function AccountView({
  user,
  authReady,
  sellerProfile,
  cartCount,
  wishlistCount,
  ordersCount = 0,
  unreadMessages = 0,
  onSignIn,
  onSignOut,
  onNavigate,
  onOpenGuide,
}: AccountViewProps) {
  const isAdmin = Boolean(user?.emailVerified && user.email === ADMIN_EMAIL);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      <h1 className="font-display text-2xl font-extrabold text-slate-900">Account</h1>

      <PageGuideBanner
        id="account"
        className="mt-4"
        tone="blue"
        title="Welcome to your Kisakye Market account"
        description="Manage orders, messages, saved items, email notifications, and your seller shop from one place."
        steps={[
          'Track every order and download UGX receipts in My Orders.',
          'Control marketing vs. essential order & security alerts in Email Notifications.',
          'Ready to earn? Open Seller Hub to register your shop and list products.',
        ]}
        onOpenFullGuide={onOpenGuide ? () => onOpenGuide(sellerProfile ? 'seller' : 'buyer') : undefined}
      />

      {/* Profile card */}
      <div className="mt-5 rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
        {!authReady ? (
          <p className="text-sm text-slate-500">Checking sign-in status…</p>
        ) : user ? (
          <div className="flex items-center justify-between gap-4">
            <div className="flex min-w-0 items-center gap-3.5">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="h-12 w-12 shrink-0 rounded-full object-cover ring-2 ring-slate-100"
                />
              ) : (
                <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand/10 text-brand">
                  <UserIcon className="size-6" />
                </div>
              )}
              <div className="min-w-0">
                <p className="truncate font-display text-base font-bold text-slate-900">
                  {user.displayName || 'Kisakye Member'}
                </p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onSignOut()}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
            >
              <LogOut className="size-3.5" />
              Sign out
            </button>
          </div>
        ) : (
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
            <div className="flex items-center gap-3.5">
              <img
                src="/assets/aistudio/file_000000002f0481f58c4b74168f9528ee_d3d1ad30.png"
                alt="KISAKYE DIGITAL GADGETS logo"
                className="h-12 w-12 shrink-0 rounded-full bg-white object-cover p-0.5 shadow-sm ring-1 ring-slate-200"
              />
              <div>
                <p className="font-display text-base font-bold text-slate-900">
                  Welcome to KISAKYE DIGITAL GADGETS
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Sign in with Google to register as a seller, manage your shop, and verify payouts.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void onSignIn()}
              className="h-11 shrink-0 rounded-xl bg-brand px-5 text-sm font-bold text-white transition hover:bg-brand-light"
            >
              Sign in with Google
            </button>
          </div>
        )}
      </div>

      {/* Highlighted Seller Registration / Hub card */}
      <div className="mt-5 rounded-3xl bg-gradient-to-br from-brand to-brand-light p-5 text-white shadow-sm sm:p-6">
        <div className="flex items-start gap-3.5">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-orange text-white">
            <Store className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-extrabold">
              {sellerProfile ? sellerProfile.shopName : 'Sell on KISAKYE DIGITAL GADGETS'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-white/85">
              {sellerProfile
                ? `Status: ${sellerProfile.status.replace('_', ' ')} · Manage listings, update shop details, or check your verification progress.`
                : 'Complete seller registration in 5 quick steps to list retail or wholesale items in UGX and get paid via MTN MoMo, Airtel Money, or bank transfer.'}
            </p>
            <button
              type="button"
              onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
              className="mt-4 inline-flex h-10 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-brand transition hover:bg-orange-50"
            >
              {sellerProfile ? 'Open Seller Hub' : 'Complete Seller Registration'}
              <ChevronRight className="size-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Admin Dashboard (visible strictly to verified admin) */}
      {isAdmin && (
        <button
          type="button"
          onClick={() => onNavigate('admin-dashboard')}
          className="mt-4 flex w-full items-center justify-between rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200 transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-700">
              <ShieldCheck className="size-5" />
            </span>
            <span>
              <span className="block text-sm font-bold text-slate-900">
                Admin Dashboard
              </span>
              <span className="block text-xs text-slate-500">
                Control sellers, subscriptions, revenue, and all products
              </span>
            </span>
          </span>
          <ChevronRight className="size-4 text-slate-400" />
        </button>
      )}

      {/* Quick links */}
      <div className="mt-4 divide-y divide-slate-100 rounded-2xl bg-white ring-1 ring-slate-200">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            <Package className="size-4 text-brand" />
            My Orders
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 tabular-nums">
            {ordersCount}
            <ChevronRight className="size-4" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('messages')}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            <MessageSquare className="size-4 text-indigo-600" />
            Messages
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 tabular-nums">
            {unreadMessages > 0 && (
              <span className="rounded-full bg-brand-orange px-1.5 py-0.5 text-[10px] font-bold text-white">
                {unreadMessages}
              </span>
            )}
            <ChevronRight className="size-4" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('wishlist')}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            <Heart className="size-4 text-rose-500" />
            Saved wishlist
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 tabular-nums">
            {wishlistCount}
            <ChevronRight className="size-4" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('cart')}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            <ShoppingCart className="size-4 text-brand-orange" />
            Shopping cart
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500 tabular-nums">
            {cartCount}
            <ChevronRight className="size-4" />
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('email-preferences')}
          className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-50"
        >
          <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
            <Bell className="size-4 text-brand" />
            Email Notifications
          </span>
          <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
            Preferences
            <ChevronRight className="size-4" />
          </span>
        </button>
        {onOpenGuide && (
          <button
            type="button"
            onClick={() => onOpenGuide(sellerProfile ? 'seller' : 'buyer')}
            className="flex w-full items-center justify-between px-4 py-3.5 text-left transition hover:bg-slate-50"
          >
            <span className="flex items-center gap-3 text-sm font-semibold text-slate-800">
              <HelpCircle className="size-4 text-brand-royal" />
              How Kisakye Market Works
            </span>
            <span className="flex items-center gap-1 text-xs font-semibold text-slate-500">
              Buyer &amp; Seller Guide
              <ChevronRight className="size-4" />
            </span>
          </button>
        )}
      </div>
    </div>
  );
}
