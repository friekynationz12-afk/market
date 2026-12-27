import { useMemo, useState } from 'react';
import { Heart, Search, ShoppingCart, Store, User } from 'lucide-react';
import { formatUgx } from '../data/catalog';
import type { AppView, Product, SellerProfile } from '../types/marketplace';

interface HeaderProps {
  view: AppView;
  onNavigate: (view: AppView) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchSubmit: () => void;
  products?: Product[];
  onSelectProduct?: (product: Product) => void;
  cartCount: number;
  wishlistCount: number;
  sellerProfile: SellerProfile | null;
  isAdmin: boolean;
}

export function Header({
  view,
  onNavigate,
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  products = [],
  onSelectProduct,
  cartCount,
  wishlistCount,
  sellerProfile,
  isAdmin,
}: HeaderProps) {
  const showSearchHero = view === 'home';
  const [searchFocused, setSearchFocused] = useState(false);

  const suggestions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return products
      .filter((p) => `${p.title} ${p.sellerShopName} ${p.category}`.toLowerCase().includes(q))
      .slice(0, 5);
  }, [products, searchQuery]);

  return (
    <header className="relative overflow-hidden bg-gradient-to-b from-brand to-brand-light text-white">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        <span className="animate-bubble-slow absolute -left-10 -top-10 h-32 w-32 rounded-full bg-white/[0.07]" />
        <span
          className="animate-bubble-alt absolute right-[18%] -bottom-8 h-24 w-24 rounded-full bg-brand-orange/20"
          style={{ animationDelay: '-3s' }}
        />
        <span
          className="animate-bubble-rise absolute right-[6%] top-2 h-10 w-10 rounded-full bg-white/10 ring-1 ring-white/20"
          style={{ animationDelay: '-1.5s' }}
        />
      </div>
      <div className="relative mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex h-16 items-center justify-between gap-2 sm:gap-4">
          {/* Zone 1: Brand mark */}
          <button
            type="button"
            onClick={() => onNavigate('home')}
            className="flex shrink-0 items-center gap-2 text-left font-display leading-none text-white transition hover:opacity-90"
          >
            <img
              src="/assets/aistudio/file_000000002f0481f58c4b74168f9528ee_d3d1ad30.png"
              alt="KISAKYE DIGITAL GADGETS logo"
              className="h-9 w-9 shrink-0 rounded-full bg-white object-cover p-0.5 shadow-sm ring-2 ring-white/80 sm:h-10 sm:w-10"
            />
            <span className="flex flex-col items-start sm:flex-row sm:items-center sm:gap-1.5">
              <span className="whitespace-nowrap text-base font-extrabold tracking-tight sm:text-xl">
                KISAKYE
              </span>
              <span className="mt-0.5 whitespace-nowrap rounded-md bg-brand-orange px-1.5 py-0.5 text-[9px] font-extrabold tracking-wide text-white sm:mt-0 sm:text-[10px]">
                DIGITAL GADGETS
              </span>
            </span>
          </button>

          {/* Zone 2: Desktop nav links */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-6 text-sm font-medium text-white/90 md:flex"
          >
            <button
              type="button"
              onClick={() => onNavigate('home')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                view === 'home' ? 'border-brand-orange text-white' : 'border-transparent hover:text-white'
              }`}
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => onNavigate('categories')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                view === 'categories' ? 'border-brand-orange text-white' : 'border-transparent hover:text-white'
              }`}
            >
              Categories
            </button>
            <button
              type="button"
              onClick={() => onNavigate('wishlist')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                view === 'wishlist' ? 'border-brand-orange text-white' : 'border-transparent hover:text-white'
              }`}
            >
              Wishlist{wishlistCount > 0 ? ` (${wishlistCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                view === 'cart' ? 'border-brand-orange text-white' : 'border-transparent hover:text-white'
              }`}
            >
              Cart{cartCount > 0 ? ` (${cartCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                view === 'orders' ? 'border-brand-orange text-white' : 'border-transparent hover:text-white'
              }`}
            >
              My Orders
            </button>
            {isAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('admin-dashboard')}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                  view === 'admin-dashboard'
                    ? 'border-brand-orange text-white'
                    : 'border-transparent text-orange-200 hover:text-white'
                }`}
              >
                Admin
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('account')}
                className={`whitespace-nowrap shrink-0 border-b-2 py-1 transition ${
                  view === 'account' ? 'border-brand-orange text-white' : 'border-transparent hover:text-white'
                }`}
              >
                Account
              </button>
            )}
          </nav>

          {/* Zone 3: Single primary action on desktop, compact actions on mobile */}
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate(sellerProfile ? 'seller-hub' : 'seller-register')}
              aria-label={sellerProfile ? 'Open Seller Hub' : 'Sell on Kisakye'}
              className="inline-flex h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl bg-brand-orange px-3 text-xs font-semibold text-white transition hover:bg-brand-orange-dark active:scale-95 sm:px-4 sm:text-sm"
            >
              <Store className="size-4" aria-hidden="true" />
              <span className="hidden min-[380px]:inline">
                {sellerProfile ? 'Seller Hub' : 'Sell on Kisakye'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('wishlist')}
              aria-label="Wishlist"
              className="hidden h-10 w-10 place-items-center rounded-xl bg-white/15 text-white transition hover:bg-white/20 sm:grid md:hidden"
            >
              <Heart className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('cart')}
              aria-label="Cart"
              className="hidden h-10 w-10 place-items-center rounded-xl bg-white/15 text-white transition hover:bg-white/20 sm:grid md:hidden"
            >
              <ShoppingCart className="size-[18px]" />
            </button>
            <button
              type="button"
              onClick={() => onNavigate('account')}
              aria-label="Account"
              className="hidden h-10 w-10 place-items-center rounded-xl bg-white/15 text-white transition hover:bg-white/20 sm:grid md:hidden"
            >
              <User className="size-[18px]" />
            </button>
          </div>
        </div>

        {showSearchHero && (
          <div className="pb-6 pt-1">
            <p className="text-xs font-medium text-white/80">
              Your Marketplace, Your Opportunity · Uganda · UGX
            </p>
            <form
              className="relative mt-3 max-w-2xl"
              role="search"
              onSubmit={(e) => {
                e.preventDefault();
                setSearchFocused(false);
                onSearchSubmit();
              }}
            >
              <div className="flex items-center gap-2 rounded-2xl bg-white p-1.5 pl-3.5 shadow-lg shadow-brand-dark/25">
                <Search className="size-[18px] shrink-0 text-slate-400" aria-hidden="true" />
                <input
                  type="search"
                  value={searchQuery}
                  onFocus={() => setSearchFocused(true)}
                  onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder="Search phones, fashion, maize, sofa…"
                  aria-label="Search products"
                  className="h-10 min-w-0 flex-1 bg-transparent text-sm text-slate-900 outline-none placeholder:text-slate-400"
                />
                <button
                  type="submit"
                  className="h-10 shrink-0 whitespace-nowrap rounded-xl bg-brand-orange px-4 text-sm font-semibold text-white transition hover:bg-brand-orange-dark active:scale-95"
                >
                  Search
                </button>
              </div>
              {searchFocused && suggestions.length > 0 && (
                <div className="absolute left-0 right-0 top-[58px] z-30 overflow-hidden rounded-2xl bg-white text-slate-900 shadow-xl ring-1 ring-slate-200">
                  {suggestions.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onMouseDown={() => {
                        setSearchFocused(false);
                        if (onSelectProduct) onSelectProduct(p);
                      }}
                      className="flex w-full items-center gap-3 border-b border-slate-100 px-3.5 py-2.5 text-left last:border-b-0 hover:bg-slate-50"
                    >
                      <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-slate-100 text-lg">
                        {p.images?.[0] ? (
                          <img src={p.images[0]} alt="" className="h-full w-full object-cover" />
                        ) : (
                          p.emoji
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-slate-900">
                          {p.title}
                        </span>
                        <span className="block truncate text-[11px] text-slate-500">
                          {p.sellerShopName} · {p.district}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs font-bold text-brand tabular-nums">
                        {formatUgx(p.priceUgx)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </form>
          </div>
        )}
      </div>
    </header>
  );
}
