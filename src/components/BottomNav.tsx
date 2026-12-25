import { Heart, Home, Package, ShoppingCart, User } from 'lucide-react';
import type { AppView } from '../types/marketplace';

interface BottomNavProps {
  view: AppView;
  onNavigate: (view: AppView) => void;
  cartCount: number;
  wishlistCount: number;
  ordersCount?: number;
}

export function BottomNav({
  view,
  onNavigate,
  cartCount,
  wishlistCount,
  ordersCount = 0,
}: BottomNavProps) {
  const items: { id: AppView; label: string; icon: typeof Home; count?: number }[] = [
    { id: 'home', label: 'Home', icon: Home },
    { id: 'wishlist', label: 'Wishlist', icon: Heart, count: wishlistCount },
    { id: 'cart', label: 'Cart', icon: ShoppingCart, count: cartCount },
    { id: 'orders', label: 'My Orders', icon: Package, count: ordersCount },
    { id: 'account', label: 'Account', icon: User },
  ];

  const isActive = (id: AppView) => {
    if (
      id === 'account' &&
      (view === 'seller-register' || view === 'seller-hub' || view === 'admin-dashboard' || view === 'messages')
    ) {
      return true;
    }
    if (id === 'home' && view === 'categories') return true;
    return view === id;
  };

  return (
    <nav
      aria-label="Mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
    >
      <ul className="grid grid-cols-5">
        {items.map((item) => {
          const active = isActive(item.id);
          const Icon = item.icon;
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`relative flex min-h-[58px] w-full flex-col items-center justify-center gap-0.5 py-2 text-[10.5px] transition-colors ${
                  active ? 'font-semibold text-brand' : 'font-medium text-slate-500 hover:text-brand'
                }`}
              >
                <span className="relative grid h-7 w-10 place-items-center">
                  {active && (
                    <span className="absolute inset-0 rounded-full bg-brand/10" aria-hidden="true" />
                  )}
                  <Icon className="relative size-[20px]" strokeWidth={active ? 2.4 : 1.9} />
                  {item.count !== undefined && item.count > 0 && (
                    <span className="absolute -right-0.5 -top-0.5 grid min-h-[16px] min-w-[16px] place-items-center rounded-full bg-brand-orange px-1 text-[10px] font-bold text-white tabular-nums">
                      {item.count > 99 ? '99+' : item.count}
                    </span>
                  )}
                </span>
                <span>{item.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
