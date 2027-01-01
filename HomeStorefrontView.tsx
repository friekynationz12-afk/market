import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Baby,
  Bell,
  BookOpen,
  ChevronRight,
  CreditCard,
  Flame,
  Grid3X3,
  HeartHandshake,
  HelpCircle,
  X,
  Home,
  MessageCircle,
  MessageSquare,
  Package,
  ShieldCheck,
  Shirt,
  ShoppingBag,
  ShoppingCart,
  Smartphone,
  Sparkles,
  Sprout,
  Star,
  Store,
  Tag,
  Trophy,
  Truck,
  Tv,
  Users,
} from 'lucide-react';
import heroTechBanner from '../assets/images/kisakye_hero_tech_1798574953442.jpg';
import { CATEGORIES, getDiscountPercent } from '../data/catalog';
import type {
  AppView,
  CategorySlug,
  Product,
  ProductReview,
  SellerProfile,
} from '../types/marketplace';
import { ProductCard } from './ProductCard';
import { PWAInstallButton } from './PWAInstallButton';

interface HomeStorefrontViewProps {
  allProducts: Product[];
  liveProducts: Product[];
  approvedSellers: SellerProfile[];
  reviews: ProductReview[];
  wishlist: string[];
  sellerProfile: SellerProfile | null;
  isAdmin: boolean;
  onToggleWishlist: (id: string) => void;
  onAddToCart: (product: Product, qty?: number) => void;
  onBuyNow: (product: Product, qty?: number) => void;
  onSelectProduct: (product: Product) => void;
  onContactSeller: (product: Product) => void;
  onNavigate: (view: AppView) => void;
  onOpenCategory: (slug: CategorySlug | 'all', mode?: 'all' | 'deals' | 'wholesale') => void;
  onOpenGuide?: (role?: 'buyer' | 'seller') => void;
}

const CATEGORY_ICONS: Record<CategorySlug, typeof Tv> = {
  electronics: Tv,
  phones: Smartphone,
  fashion: Shirt,
  home: Home,
  vehicles: Truck,
  agriculture: Sprout,
  beauty: Sparkles,
  supermarket: ShoppingBag,
  kids: Baby,
  sports: Trophy,
};

export function HomeStorefrontView({
  allProducts,
  liveProducts,
  approvedSellers,
  reviews,
  wishlist,
  sellerProfile,
  isAdmin,
  onToggleWishlist,
  onAddToCart,
  onBuyNow,
  onSelectProduct,
  onContactSeller,
  onNavigate,
  onOpenCategory,
  onOpenGuide,
}: HomeStorefrontViewProps) {
  const [exploreTab, setExploreTab] = useState<'featured' | 'new' | 'deals' | 'all'>('featured');
  const [welcomeHidden, setWelcomeHidden] = useState<boolean>(() => {
    try {
      return localStorage.getItem('kisakye_home_welcome_dismissed_v1') === '1';
    } catch {
      return false;
    }
  });

  const categoryCounts = useMemo(() => {
    const map = new Map<CategorySlug, number>();
    for (const p of allProducts) {
      map.set(p.category, (map.get(p.category) || 0) + 1);
    }
    return map;
  }, [allProducts]);

  const flashSales = useMemo(
    () =>
      allProducts
        .filter((p) => getDiscountPercent(p.priceUgx, p.compareAtUgx) > 0)
        .sort(
          (a, b) =>
            getDiscountPercent(b.priceUgx, b.compareAtUgx) -
            getDiscountPercent(a.priceUgx, a.compareAtUgx),
        )
        .slice(0, 4),
    [allProducts],
  );

  const wholesaleItems = useMemo(
    () => allProducts.filter((p) => p.wholesale).slice(0, 4),
    [allProducts],
  );

  const specialOffers = useMemo(() => {
    const discounted = allProducts.filter((p) => getDiscountPercent(p.priceUgx, p.compareAtUgx) > 0);
    const nonFlash = discounted.slice(4, 8);
    return (nonFlash.length >= 4 ? nonFlash : discounted.slice(0, 4));
  }, [allProducts]);

  const exploreItems = useMemo(() => {
    if (exploreTab === 'new') {
      return (liveProducts.length > 0 ? [...liveProducts, ...allProducts] : allProducts)
        .filter((p, idx, arr) => arr.findIndex((x) => x.id === p.id) === idx)
        .slice(0, 8);
    }
    if (exploreTab === 'deals') {
      return allProducts
        .filter((p) => getDiscountPercent(p.priceUgx, p.compareAtUgx) > 0)
        .slice(0, 8);
    }
    if (exploreTab === 'all') {
      return allProducts.slice(0, 8);
    }
    return [...allProducts]
      .sort((a, b) => (b.rating || 0) - (a.rating || 0))
      .slice(0, 8);
  }, [exploreTab, allProducts, liveProducts]);

  // Real active shops (from approved Firestore sellers or active catalog listings)
  const displaySellers = useMemo(() => {
    if (approvedSellers.length > 0) {
      return approvedSellers.slice(0, 4).map((s) => ({
        id: s.ownerId,
        name: s.shopName,
        location: `${s.district}, ${s.region}`,
        count: allProducts.filter((p) => p.ownerId === s.ownerId || p.sellerShopName === s.shopName)
          .length,
        verified: true,
      }));
    }
    const grouped = new Map<string, { id: string; name: string; location: string; count: number; verified: boolean }>();
    for (const p of allProducts) {
      const existing = grouped.get(p.sellerShopName);
      if (existing) {
        existing.count += 1;
      } else {
        grouped.set(p.sellerShopName, {
          id: p.sellerShopName,
          name: p.sellerShopName,
          location: p.district,
          count: 1,
          verified: true,
        });
      }
    }
    return Array.from(grouped.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 4);
  }, [approvedSellers, allProducts]);

  const activeShopCount = useMemo(() => {
    if (approvedSellers.length > 0) return approvedSellers.length;
    return new Set(allProducts.map((p) => p.sellerShopName)).size;
  }, [approvedSellers, allProducts]);

  const whatsappSupportUrl = 'https://wa.me/256755576121?text=Hello%20Kisakye%20Market%20Support';

  return (
    <div className="bg-[#f4f7fb]">
      <div className="mx-auto max-w-7xl space-y-5 px-4 pt-4 pb-10 sm:px-6 sm:pt-5">
        {/* 3-Column Hero Section (Departments | Main Campaign | Sell CTA + Services) */}
        <section
          aria-label="Marketplace hero"
          className="grid gap-4 lg:grid-cols-[235px_1fr_255px] lg:items-stretch"
        >
          {/* Left: Shop Departments */}
          <aside className="hidden flex-col rounded-2xl border border-slate-200/90 bg-white p-3.5 lg:flex">
            <h2 className="px-2 pb-2 text-xs font-bold text-slate-900">Shop Departments</h2>
            <ul className="flex-1 divide-y divide-slate-100">
              {CATEGORIES.slice(0, 9).map((cat) => {
                const Icon = CATEGORY_ICONS[cat.slug] || ShoppingBag;
                return (
                  <li key={cat.slug}>
                    <button
                      type="button"
                      onClick={() => onOpenCategory(cat.slug, 'all')}
                      className="flex w-full items-center justify-between gap-2 px-2 py-2 text-left text-[12px] font-medium text-slate-700 transition hover:rounded-lg hover:bg-slate-50 hover:text-brand-royal"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Icon className="size-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                        <span className="truncate">{cat.label}</span>
                      </span>
                      <ChevronRight className="size-3 shrink-0 text-slate-300" aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
            <button
              type="button"
              onClick={() => onOpenCategory('all', 'all')}
              className="mt-2 inline-flex items-center gap-1 px-2 pt-2 text-[11.5px] font-bold text-brand-orange hover:underline"
            >
              View all {CATEGORIES.length} categories
              <ChevronRight className="size-3" aria-hidden="true" />
            </button>
          </aside>

          {/* Center: Main Royal-Blue Hero Campaign Card */}
          <div className="relative min-h-[300px] overflow-hidden rounded-2xl bg-brand text-white shadow-sm sm:min-h-[360px]">
            <img
              src={heroTechBanner}
              alt="Modern smartphones, laptops, headphones, and electronics on royal blue backdrop"
              referrerPolicy="no-referrer"
              className="absolute inset-0 h-full w-full object-cover object-right"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-[#073b74]/95 via-[#0e52cc]/80 to-[#0e52cc]/20"
            />
            <div className="relative z-10 flex h-full max-w-lg flex-col justify-center p-6 sm:p-8 lg:p-10">
              <p className="text-[11px] font-bold tracking-wider text-orange-300">
                BUY SMART. SELL MORE. · UGANDA
              </p>
              <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight tracking-tight text-white [text-wrap:balance] sm:text-3xl lg:text-[34px]">
                Modern tech &amp; everyday essentials across Uganda.
              </h1>
              <p className="mt-2.5 text-xs leading-relaxed text-white/90 sm:text-sm">
                Shop verified electronics, fashion, home &amp; wholesale items priced in UGX with
                MTN MoMo, Airtel Money, and Cash on Delivery.
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onOpenCategory('all', 'all')}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark sm:text-sm"
                >
                  Shop Collection
                  <ArrowRight className="size-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCategory('all', 'wholesale')}
                  className="inline-flex h-10 items-center rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white transition hover:bg-emerald-700"
                >
                  Buy Wholesale
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCategory('all', 'deals')}
                  className="inline-flex h-10 items-center rounded-lg bg-white px-4 text-xs font-bold text-brand transition hover:bg-slate-100"
                >
                  Special Offers
                </button>
              </div>
            </div>
          </div>

          {/* Right: Sell CTA + Buyer Services */}
          <div className="flex flex-col gap-3">
            <div className="rounded-2xl bg-gradient-to-br from-[#ea580c] via-[#f97316] to-[#fb923c] p-5 text-white shadow-sm">
              <p className="text-[11px] font-semibold text-orange-100">Multi-Vendor Marketplace</p>
              <h2 className="mt-1 font-display text-lg font-extrabold leading-snug">
                Sell Your Products Across Uganda
              </h2>
              <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/95">
                Register your shop and list with Daily (UGX 1,000), Weekly (UGX 2,500), or
                Monthly (UGX 4,500) plans.
              </p>
              <button
                type="button"
                onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
                className="mt-3.5 inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-white px-3 text-xs font-bold text-brand-orange-dark transition hover:bg-orange-50"
              >
                <Store className="size-3.5" aria-hidden="true" />
                {sellerProfile ? 'Open Seller Hub' : 'Start Selling Today'}
              </button>
            </div>

            <div className="flex flex-1 flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-4">
              <div>
                <h3 className="text-xs font-bold text-slate-900">Buyer Services</h3>
                <ul className="mt-2 divide-y divide-slate-100 text-[12px]">
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="flex w-full items-center justify-between py-2 text-slate-700 transition hover:text-brand-royal"
                    >
                      <span className="flex items-center gap-2">
                        <Truck className="size-3.5 text-brand-orange" aria-hidden="true" />
                        Track Your Order
                      </span>
                      <ChevronRight className="size-3 text-slate-300" aria-hidden="true" />
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
                      className="flex w-full items-center justify-between py-2 text-slate-700 transition hover:text-brand-royal"
                    >
                      <span className="flex items-center gap-2">
                        <CreditCard className="size-3.5 text-brand-royal" aria-hidden="true" />
                        Seller Plans
                      </span>
                      <ChevronRight className="size-3 text-slate-300" aria-hidden="true" />
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('messages')}
                      className="flex w-full items-center justify-between py-2 text-slate-700 transition hover:text-brand-royal"
                    >
                      <span className="flex items-center gap-2">
                        <MessageSquare className="size-3.5 text-indigo-600" aria-hidden="true" />
                        Messages Inbox
                      </span>
                      <ChevronRight className="size-3 text-slate-300" aria-hidden="true" />
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => onNavigate('email-preferences')}
                      className="flex w-full items-center justify-between py-2 text-slate-700 transition hover:text-brand-royal"
                    >
                      <span className="flex items-center gap-2">
                        <Bell className="size-3.5 text-brand-orange" aria-hidden="true" />
                        Email Alerts &amp; Help
                      </span>
                      <ChevronRight className="size-3 text-slate-300" aria-hidden="true" />
                    </button>
                  </li>
                  {onOpenGuide && (
                    <li>
                      <button
                        type="button"
                        onClick={() => onOpenGuide('buyer')}
                        className="flex w-full items-center justify-between py-2 text-slate-700 transition hover:text-brand-royal"
                      >
                        <span className="flex items-center gap-2">
                          <BookOpen className="size-3.5 text-brand-royal" aria-hidden="true" />
                          How It Works
                        </span>
                        <ChevronRight className="size-3 text-slate-300" aria-hidden="true" />
                      </button>
                    </li>
                  )}
                  <li>
                    <a
                      href={whatsappSupportUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex w-full items-center justify-between py-2 text-emerald-700 transition hover:text-emerald-800"
                    >
                      <span className="flex items-center gap-2">
                        <MessageCircle className="size-3.5" aria-hidden="true" />
                        WhatsApp Support
                      </span>
                      <ChevronRight className="size-3 text-emerald-300" aria-hidden="true" />
                    </a>
                  </li>
                </ul>
              </div>
              <p className="mt-2 border-t border-slate-100 pt-2 text-center text-[10.5px] font-medium text-slate-500">
                MTN &amp; Airtel Money · 0755 576 121
              </p>
            </div>
          </div>
        </section>

        {/* 4-Column Trust Strip */}
        <section
          aria-label="Storefront guarantees"
          className="grid grid-cols-2 divide-y divide-slate-100 rounded-xl border border-slate-200/90 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0"
        >
          {[
            { icon: ShieldCheck, title: 'Verified Payments', sub: 'MTN MoMo & Airtel Money' },
            { icon: Truck, title: 'Uganda Delivery', sub: 'Free above UGX 300,000' },
            { icon: Store, title: 'Verified Sellers', sub: `${activeShopCount} active partner shops` },
            { icon: CreditCard, title: 'UGX Pricing', sub: 'No hidden conversion fees' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div key={item.title} className="flex items-center gap-3 px-4 py-3.5">
                <Icon className="size-5 shrink-0 text-brand-orange" aria-hidden="true" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-bold text-slate-900">{item.title}</p>
                  <p className="truncate text-[11px] text-slate-500">{item.sub}</p>
                </div>
              </div>
            );
          })}
        </section>

        {/* Quick Action Strip */}
        <section aria-label="Quick actions" className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
          <button
            type="button"
            onClick={() => onOpenCategory('all', 'all')}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark"
          >
            <ShoppingCart className="size-3.5" aria-hidden="true" />
            Shop Now
          </button>
          <button
            type="button"
            onClick={() => onOpenCategory('all', 'wholesale')}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-4 text-xs font-bold text-white transition hover:bg-emerald-800"
          >
            <Store className="size-3.5" aria-hidden="true" />
            Buy Wholesale
          </button>
          <button
            type="button"
            onClick={() => onOpenCategory('all', 'all')}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-orange-200 bg-orange-50 px-4 text-xs font-bold text-brand-orange-dark transition hover:bg-orange-100"
          >
            <Tag className="size-3.5" aria-hidden="true" />
            Buy Retail
          </button>
          <button
            type="button"
            onClick={() => onNavigate('messages')}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-emerald-200 bg-emerald-50 px-4 text-xs font-bold text-emerald-800 transition hover:bg-emerald-100"
          >
            <MessageSquare className="size-3.5" aria-hidden="true" />
            Messages Inbox
          </button>
          <button
            type="button"
            onClick={() => onNavigate('email-preferences')}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-brand-royal px-4 text-xs font-bold text-white transition hover:bg-brand"
          >
            <HelpCircle className="size-3.5" aria-hidden="true" />
            Support &amp; Alerts
          </button>
          <button
            type="button"
            onClick={() => {
              document.getElementById('verified-sellers')?.scrollIntoView({ behavior: 'smooth' });
            }}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            <Users className="size-3.5 text-brand-royal" aria-hidden="true" />
            View Verified Sellers
          </button>
          <button
            type="button"
            onClick={() => onOpenCategory('all', 'deals')}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-200 bg-amber-50 px-4 text-xs font-bold text-amber-800 transition hover:bg-amber-100"
          >
            <Flame className="size-3.5" aria-hidden="true" />
            View Special Offers
          </button>
          {onOpenGuide && (
            <button
              type="button"
              onClick={() => onOpenGuide('buyer')}
              className="inline-flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-[#cfe0f8] bg-[#f3f8ff] px-4 text-xs font-bold text-brand-royal transition hover:bg-[#e7f1ff]"
            >
              <BookOpen className="size-3.5" aria-hidden="true" />
              New Here? Guide
            </button>
          )}
        </section>

        {/* Dismissible Welcome & How Kisakye Market Works Strip */}
        {!welcomeHidden && (
          <section
            aria-label="Welcome guide for buyers and sellers"
            className="rounded-2xl border border-[#cfe0f8] bg-white p-4 sm:p-5"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-extrabold text-brand sm:text-lg">
                  Welcome to Kisakye Market — how it works
                </h2>
                <p className="mt-0.5 text-xs text-slate-600 sm:text-[13px]">
                  Whether you are visiting to shop or opening a shop across Uganda, here is your quick start.
                </p>
              </div>
              <button
                type="button"
                aria-label="Hide welcome guide"
                onClick={() => {
                  setWelcomeHidden(true);
                  try {
                    localStorage.setItem('kisakye_home_welcome_dismissed_v1', '1');
                  } catch {
                    // Ignore storage error
                  }
                }}
                className="grid h-8 w-8 shrink-0 place-items-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mt-4 grid gap-4 border-t border-slate-100 pt-4 md:grid-cols-2">
              <div className="flex flex-col justify-between gap-3">
                <div>
                  <h3 className="flex items-center gap-2 text-xs font-bold text-brand-royal sm:text-sm">
                    <ShoppingBag className="size-4 shrink-0" aria-hidden="true" />
                    For New Buyers
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    1. Browse retail or wholesale items in UGX · 2. Tap <strong>Ask Seller</strong> or
                    WhatsApp to confirm stock · 3. Checkout with Mobile Money (0755 576 121) or Cash on
                    Delivery · 4. Track deliveries &amp; email updates in <strong>My Orders</strong>.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenCategory('all', 'all')}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-brand-royal px-3.5 text-xs font-bold text-white transition hover:bg-brand"
                  >
                    Start Shopping
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                  {onOpenGuide && (
                    <button
                      type="button"
                      onClick={() => onOpenGuide('buyer')}
                      className="inline-flex h-9 items-center rounded-lg px-2 text-xs font-bold text-brand-royal hover:underline"
                    >
                      Buyer guide
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-between gap-3 border-t border-slate-100 pt-4 md:border-l md:border-t-0 md:pl-5 md:pt-0">
                <div>
                  <h3 className="flex items-center gap-2 text-xs font-bold text-brand-orange sm:text-sm">
                    <Store className="size-4 shrink-0" aria-hidden="true" />
                    For Sellers
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    1. Complete the 5-step shop registration · 2. Activate a plan (Daily UGX 1,000,
                    Weekly UGX 2,500, Monthly UGX 4,500) · 3. Upload photos &amp; UGX prices · 4. Receive
                    orders, chat with buyers &amp; get instant email alerts.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
                    className="inline-flex h-9 items-center gap-1 rounded-lg bg-brand-orange px-3.5 text-xs font-bold text-white transition hover:bg-brand-orange-dark"
                  >
                    {sellerProfile ? 'Open Seller Hub' : 'Start Selling'}
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </button>
                  {onOpenGuide && (
                    <button
                      type="button"
                      onClick={() => onOpenGuide('seller')}
                      className="inline-flex h-9 items-center rounded-lg px-2 text-xs font-bold text-brand-orange hover:underline"
                    >
                      Seller guide
                    </button>
                  )}
                </div>
              </div>
            </div>
          </section>
        )}

        {/* Browse Categories Grid */}
        <section
          aria-label="Browse categories"
          className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-extrabold text-slate-900 sm:text-lg">
              Browse Categories
            </h2>
            <button
              type="button"
              onClick={() => onOpenCategory('all', 'all')}
              className="inline-flex items-center gap-0.5 text-xs font-bold text-brand-orange hover:underline"
            >
              See all
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 md:grid-cols-5">
            {CATEGORIES.map((cat) => {
              const Icon = CATEGORY_ICONS[cat.slug] || Grid3X3;
              const count = categoryCounts.get(cat.slug) || 0;
              return (
                <button
                  key={cat.slug}
                  type="button"
                  onClick={() => onOpenCategory(cat.slug, 'all')}
                  className="flex flex-col items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white px-2.5 py-3.5 text-center transition hover:border-brand-orange/50 hover:bg-orange-50/30"
                >
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-50 text-brand-orange">
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <span className="text-xs font-bold leading-tight text-slate-800">{cat.label}</span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {count} {count === 1 ? 'item' : 'items'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Flash Sales (Royal Blue Header Bar) */}
        {flashSales.length > 0 && (
          <section
            aria-label="Flash sales"
            className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white"
          >
            <div className="flex items-center justify-between bg-brand-royal px-4 py-3 text-white sm:px-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-extrabold sm:text-base">
                <Flame className="size-4 fill-brand-orange text-brand-orange" aria-hidden="true" />
                Flash Sales
              </h2>
              <button
                type="button"
                onClick={() => onOpenCategory('all', 'deals')}
                className="inline-flex items-center gap-1 text-xs font-bold text-orange-200 hover:text-white"
              >
                Shop Flash Deals
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
              {flashSales.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  wishlisted={wishlist.includes(p.id)}
                  onToggleWishlist={onToggleWishlist}
                  onAddToCart={(prod) => onAddToCart(prod, 1)}
                  onBuyNow={(prod) => onBuyNow(prod, 1)}
                  onSelect={onSelectProduct}
                  onContactSeller={onContactSeller}
                />
              ))}
            </div>
          </section>
        )}

        {/* Wholesale Bulk Marketplace (Emerald Green Header Bar) */}
        {wholesaleItems.length > 0 && (
          <section
            aria-label="Wholesale bulk marketplace"
            className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white"
          >
            <div className="flex items-center justify-between bg-emerald-700 px-4 py-3 text-white sm:px-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-extrabold sm:text-base">
                <Store className="size-4" aria-hidden="true" />
                Wholesale Bulk Marketplace (MOQ Pricing)
              </h2>
              <button
                type="button"
                onClick={() => onOpenCategory('all', 'wholesale')}
                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-100 hover:text-white"
              >
                Browse Bulk
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
              {wholesaleItems.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  wishlisted={wishlist.includes(p.id)}
                  onToggleWishlist={onToggleWishlist}
                  onAddToCart={(prod) => onAddToCart(prod, 1)}
                  onBuyNow={(prod) => onBuyNow(prod, 1)}
                  onSelect={onSelectProduct}
                  onContactSeller={onContactSeller}
                />
              ))}
            </div>
          </section>
        )}

        {/* Special Offers & Deals (Royal Blue Header Bar) */}
        {specialOffers.length > 0 && (
          <section
            aria-label="Special offers and deals"
            className="overflow-hidden rounded-2xl border border-slate-200/90 bg-white"
          >
            <div className="flex items-center justify-between bg-brand px-4 py-3 text-white sm:px-5">
              <h2 className="flex items-center gap-2 font-display text-sm font-extrabold sm:text-base">
                <Tag className="size-4 text-orange-300" aria-hidden="true" />
                Special Offers &amp; Deals
              </h2>
              <button
                type="button"
                onClick={() => onOpenCategory('all', 'deals')}
                className="inline-flex items-center gap-1 text-xs font-bold text-orange-200 hover:text-white"
              >
                See All
                <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-1 gap-3.5 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
              {specialOffers.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  wishlisted={wishlist.includes(p.id)}
                  onToggleWishlist={onToggleWishlist}
                  onAddToCart={(prod) => onAddToCart(prod, 1)}
                  onBuyNow={(prod) => onBuyNow(prod, 1)}
                  onSelect={onSelectProduct}
                  onContactSeller={onContactSeller}
                />
              ))}
            </div>
          </section>
        )}

        {/* Explore the Marketplace */}
        <section
          aria-label="Explore the marketplace"
          className="rounded-2xl border border-slate-200/90 bg-white p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-extrabold text-slate-900 sm:text-lg">
                Explore the Marketplace
              </h2>
              <p className="text-xs text-slate-500">
                Direct stock from verified Kisakye Market sellers across Uganda.
              </p>
            </div>
            <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
              {(
                [
                  { id: 'featured', label: 'Featured' },
                  { id: 'new', label: 'New Arrivals' },
                  { id: 'deals', label: 'Deals' },
                  { id: 'all', label: 'All Items' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setExploreTab(t.id)}
                  className={`whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                    exploreTab === t.id
                      ? 'bg-white text-brand-royal shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
            {exploreItems.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                wishlisted={wishlist.includes(p.id)}
                onToggleWishlist={onToggleWishlist}
                onAddToCart={(prod) => onAddToCart(prod, 1)}
                onBuyNow={(prod) => onBuyNow(prod, 1)}
                onSelect={onSelectProduct}
                onContactSeller={onContactSeller}
              />
            ))}
          </div>

          <div className="mt-5 flex justify-center">
            <button
              type="button"
              onClick={() => onOpenCategory('all', 'all')}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-brand-orange px-6 text-xs font-bold text-white transition hover:bg-brand-orange-dark tabular-nums"
            >
              Explore Products ({allProducts.length})
              <ArrowRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </section>

        {/* Verified Sellers + Shopper Reviews (real Firestore data) */}
        <section
          id="verified-sellers"
          aria-label="Verified sellers and shopper reviews"
          className="grid gap-4 lg:grid-cols-[0.85fr_1.15fr]"
        >
          {/* Verified Sellers */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-extrabold text-slate-900">
                Verified Sellers
              </h2>
              <button
                type="button"
                onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
                className="text-xs font-bold text-brand-orange hover:underline"
              >
                Become a Seller
              </button>
            </div>
            <ul className="mt-3 divide-y divide-slate-100">
              {displaySellers.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => onOpenCategory('all', 'all')}
                    className="flex w-full items-center justify-between gap-3 py-3 text-left transition hover:bg-slate-50"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-orange-50 text-brand-orange">
                        <Store className="size-4" aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-xs font-bold text-slate-900">
                          {s.name}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">
                          {s.location} · {s.count} {s.count === 1 ? 'listing' : 'listings'}
                        </span>
                      </span>
                    </span>
                    <ChevronRight className="size-4 shrink-0 text-slate-300" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {/* Shopper Reviews (strictly real Firestore reviews — honest empty state) */}
          <div className="rounded-2xl border border-slate-200/90 bg-white p-5">
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Shopper Reviews
            </h2>
            {reviews.length === 0 ? (
              <div className="mt-4 flex flex-col items-center justify-center rounded-xl bg-slate-50 px-4 py-10 text-center">
                <HeartHandshake className="size-8 text-slate-300" aria-hidden="true" />
                <p className="mt-2 text-xs font-bold text-slate-700">
                  No verified customer reviews yet
                </p>
                <p className="mt-1 max-w-xs text-[11px] text-slate-500">
                  Open any product to leave the first rating and review for other shoppers in Uganda.
                </p>
              </div>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {reviews.slice(0, 4).map((rev) => (
                  <article
                    key={rev.id}
                    className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5"
                  >
                    <div className="flex items-center gap-0.5 text-amber-400">
                      {Array.from({ length: 5 }).map((_, idx) => (
                        <Star
                          key={idx}
                          className={`size-3.5 ${
                            idx < rev.rating ? 'fill-amber-400 text-amber-400' : 'text-slate-200'
                          }`}
                          aria-hidden="true"
                        />
                      ))}
                    </div>
                    <p className="mt-2 line-clamp-3 text-xs leading-relaxed text-slate-700">
                      “{rev.comment}”
                    </p>
                    <p className="mt-2.5 text-[11px] font-bold text-slate-900">{rev.buyerName}</p>
                    <p className="truncate text-[10.5px] text-slate-500">{rev.productTitle}</p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Bottom CTA Banner */}
        <section
          aria-label="Trade across Uganda"
          className="flex flex-col items-start justify-between gap-4 rounded-2xl bg-gradient-to-r from-[#073b74] via-[#0e52cc] to-[#f97316] p-6 text-white sm:flex-row sm:items-center sm:px-8"
        >
          <div>
            <h2 className="font-display text-lg font-extrabold sm:text-xl">
              Trade Retail or Wholesale Across Uganda
            </h2>
            <p className="mt-1 text-xs text-white/90 sm:text-sm">
              Instant MTN &amp; Airtel Mobile Money support, verified shops, and nationwide delivery.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onOpenCategory('all', 'all')}
              className="h-10 rounded-lg bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark"
            >
              Buy Retail
            </button>
            <button
              type="button"
              onClick={() => onOpenCategory('all', 'wholesale')}
              className="h-10 rounded-lg bg-emerald-600 px-4 text-xs font-bold text-white transition hover:bg-emerald-700"
            >
              Buy Wholesale
            </button>
            <button
              type="button"
              onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
              className="h-10 rounded-lg bg-white px-4 text-xs font-bold text-brand transition hover:bg-slate-100"
            >
              {sellerProfile ? 'Seller Hub' : 'Become a Seller'}
            </button>
            <a
              href={whatsappSupportUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-emerald-500 px-4 text-xs font-bold text-white transition hover:bg-emerald-600"
            >
              <MessageCircle className="size-3.5" aria-hidden="true" />
              WhatsApp Support
            </a>
          </div>
        </section>
      </div>

      {/* Deep Royal Blue 4-Column Footer */}
      <footer className="bg-gradient-to-b from-brand-royal to-brand-dark text-white">
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
          <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
            {/* Brand info */}
            <div>
              <p className="font-display text-lg font-extrabold tracking-tight">
                Kisakye <span className="text-orange-300">Marketplace</span>
              </p>
              <p className="mt-1 text-xs font-bold tracking-wide text-orange-300">
                BUY SMART. SELL MORE.
              </p>
              <p className="mt-3 text-xs leading-relaxed text-white/80">
                Kampala, Uganda
                <br />
                Phone / WhatsApp: 0755 576 121
                <br />
                Email: friekynationz12@gmail.com
              </p>
              <div className="mt-4">
                <PWAInstallButton variant="footer" />
              </div>
            </div>

            {/* Marketplace links */}
            <div>
              <h3 className="text-xs font-bold text-white">Marketplace</h3>
              <ul className="mt-3 space-y-2 text-xs text-white/80">
                <li>
                  <button type="button" onClick={() => onOpenCategory('all', 'all')} className="hover:text-white">
                    Shop Retail
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onOpenCategory('all', 'wholesale')} className="hover:text-white">
                    Wholesale &amp; B2B
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    onClick={() => document.getElementById('verified-sellers')?.scrollIntoView({ behavior: 'smooth' })}
                    className="hover:text-white"
                  >
                    Verified Sellers
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onOpenCategory('all', 'deals')} className="hover:text-white">
                    Special Offers &amp; Deals
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')} className="hover:text-white">
                    Subscription Plans
                  </button>
                </li>
              </ul>
            </div>

            {/* Account & Selling */}
            <div>
              <h3 className="text-xs font-bold text-white">Account &amp; Selling</h3>
              <ul className="mt-3 space-y-2 text-xs text-white/80">
                <li>
                  <button type="button" onClick={() => onNavigate('account')} className="hover:text-white">
                    Customer Account
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigate('messages')} className="hover:text-white">
                    Messages &amp; Alerts
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigate('orders')} className="hover:text-white">
                    Track Your Order
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigate('email-preferences')} className="hover:text-white">
                    Email Notifications
                  </button>
                </li>
                <li>
                  <button type="button" onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')} className="hover:text-white">
                    {sellerProfile ? 'Seller Dashboard' : 'Become a Seller'}
                  </button>
                </li>
                {isAdmin && (
                  <li>
                    <button type="button" onClick={() => onNavigate('admin-dashboard')} className="text-orange-200 hover:text-white">
                      Admin Console
                    </button>
                  </li>
                )}
              </ul>
            </div>

            {/* Support & Policies */}
            <div>
              <h3 className="text-xs font-bold text-white">Support &amp; Policies</h3>
              <ul className="mt-3 space-y-2 text-xs text-white/80">
                <li>
                  <button type="button" onClick={() => onNavigate('email-preferences')} className="hover:text-white">
                    Help &amp; Refund Requests
                  </button>
                </li>
                <li>
                  <a href="/privacy-policy.html" className="hover:text-white">
                    Privacy Policy
                  </a>
                </li>
                <li>
                  <a href="/terms.html" className="hover:text-white">
                    Terms &amp; Conditions
                  </a>
                </li>
                <li>
                  <a href="/delete-account.html" className="hover:text-white">
                    Delete Account
                  </a>
                </li>
                <li>
                  <a
                    href={whatsappSupportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200"
                  >
                    <Package className="size-3" aria-hidden="true" />
                    WhatsApp Support
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="mt-8 flex flex-col items-center justify-between gap-2 border-t border-white/15 pt-5 text-[11px] text-white/75 sm:flex-row">
            <p>© 2026 Kisakye Market · https://kisakyemarket.online</p>
            <p>Currency: UGX · MTN Mobile Money &amp; Airtel Money</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
