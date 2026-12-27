import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  ChevronRight,
  Flame,
  Heart,
  Megaphone,
  Percent,
  ShieldCheck,
  Sparkles,
  Store,
  Truck,
} from 'lucide-react';
import { AccountView } from './components/AccountView';
import { BottomNav } from './components/BottomNav';
import { CartView } from './components/CartView';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Header } from './components/Header';
import { HomeBackgroundBubbles } from './components/HomeBackgroundBubbles';
import { MessagesView, type ActiveChatTarget } from './components/MessagesView';
import { MyOrdersView } from './components/MyOrdersView';
import { ProductCard } from './components/ProductCard';
import { ProductModal } from './components/ProductModal';
import { SellerHubView } from './components/SellerHubView';
import { SellerRegistrationView } from './components/SellerRegistrationView';
import {
  CATEGORIES,
  getDiscountPercent,
  INITIAL_CATALOG,
  isSellerSubscribed,
  PROMO_BANNERS,
} from './data/catalog';
import {
  ADMIN_EMAIL,
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './lib/firebase';
import type {
  AppView,
  CartItem,
  CategorySlug,
  ChatMessage,
  Order,
  Product,
  SellerProfile,
  SellerSubscription,
  SellerVerification,
  StoreAnnouncement,
} from './types/marketplace';

const WISHLIST_KEY = 'kisakye_wishlist_v1';
const CART_KEY = 'kisakye_cart_v1';
const AdminDashboardView = lazy(() =>
  import('./components/AdminDashboardView').then(({ AdminDashboardView }) => ({
    default: AdminDashboardView,
  })),
);

function MarketplaceApp() {
  const [view, setView] = useState<AppView>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<CategorySlug | 'all'>('all');
  const [filterMode, setFilterMode] = useState<'all' | 'deals' | 'wholesale'>('all');
  const [promoIndex, setPromoIndex] = useState(0);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sellerProfile, setSellerProfile] = useState<SellerProfile | null>(null);
  const [sellerVerification, setSellerVerification] = useState<SellerVerification | null>(null);
  const [editInitialStep, setEditInitialStep] = useState(1);

  const [liveProducts, setLiveProducts] = useState<Product[]>([]);
  const [myProducts, setMyProducts] = useState<Product[]>([]);
  const [mySubscriptions, setMySubscriptions] = useState<SellerSubscription[]>([]);
  const [sellerOrders, setSellerOrders] = useState<Order[]>([]);
  const [buyerOrders, setBuyerOrders] = useState<Order[]>([]);
  const [loadingBuyerOrders, setLoadingBuyerOrders] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [chatTarget, setChatTarget] = useState<ActiveChatTarget | null>(null);
  const [announcement, setAnnouncement] = useState<StoreAnnouncement | null>(null);
  const prevSubscribedRef = useRef<boolean | null>(null);

  const isAdmin = Boolean(user?.emailVerified && user.email === ADMIN_EMAIL);

  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem(WISHLIST_KEY);
      return saved ? (JSON.parse(saved) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_KEY);
      return saved ? (JSON.parse(saved) as CartItem[]) : [];
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlist));
    } catch {
      // Ignore storage error
    }
  }, [wishlist]);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage error
    }
  }, [cart]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setPromoIndex((i) => (i + 1) % PROMO_BANNERS.length);
    }, 6000);
    return () => window.clearInterval(timer);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const loadLiveProducts = useCallback(async () => {
    try {
      const q = query(collection(db, 'products'), where('active', '==', true), limit(40));
      const snap = await getDocs(q);
      const items: Product[] = snap.docs.map((d) => {
        const data = d.data() as Omit<Product, 'id'>;
        return {
          ...data,
          id: d.id,
          isLiveListing: true,
        };
      });
      setLiveProducts(items);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'products');
    }
  }, []);

  const loadAnnouncement = useCallback(async () => {
    try {
      const snap = await getDoc(doc(db, 'settings', 'announcement'));
      if (snap.exists()) {
        setAnnouncement(snap.data() as StoreAnnouncement);
      } else {
        setAnnouncement(null);
      }
    } catch {
      setAnnouncement(null);
    }
  }, []);

  const loadSellerData = useCallback(async (uid: string) => {
    try {
      const sellerSnap = await getDoc(doc(db, 'sellers', uid));
      if (sellerSnap.exists()) {
        setSellerProfile(sellerSnap.data() as SellerProfile);
        const verifySnap = await getDoc(doc(db, 'sellers', uid, 'private', 'verification'));
        if (verifySnap.exists()) {
          setSellerVerification(verifySnap.data() as SellerVerification);
        }
        try {
          const myProdQ = query(
            collection(db, 'products'),
            where('ownerId', '==', uid),
            limit(50),
          );
          const myProdSnap = await getDocs(myProdQ);
          setMyProducts(
            myProdSnap.docs.map((d) => ({
              ...(d.data() as Omit<Product, 'id'>),
              id: d.id,
              isLiveListing: true,
            })),
          );
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'products');
        }
        try {
          const mySubQ = query(
            collection(db, 'subscriptions'),
            where('ownerId', '==', uid),
            limit(30),
          );
          const mySubSnap = await getDocs(mySubQ);
          const subs: SellerSubscription[] = mySubSnap.docs.map((d) => ({
            ...(d.data() as Omit<SellerSubscription, 'id'>),
            id: d.id,
          }));
          subs.sort((a, b) => {
            const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            return tb - ta;
          });
          setMySubscriptions(subs);
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'subscriptions');
        }
        try {
          const orderQ = query(
            collection(db, 'orders'),
            where('sellerIds', 'array-contains', uid),
            limit(50),
          );
          const orderSnap = await getDocs(orderQ);
          const list: Order[] = orderSnap.docs.map((d) => ({
            ...(d.data() as Omit<Order, 'id'>),
            id: d.id,
          }));
          list.sort((a, b) => {
            const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
            return tb - ta;
          });
          setSellerOrders(list);
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, 'orders');
        }
      } else {
        setSellerProfile(null);
        setSellerVerification(null);
        setMyProducts([]);
        setMySubscriptions([]);
        setSellerOrders([]);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `sellers/${uid}`);
    }
  }, []);

  const loadBuyerOrders = useCallback(async (uid: string) => {
    setLoadingBuyerOrders(true);
    try {
      const q = query(collection(db, 'orders'), where('buyerId', '==', uid), limit(50));
      const snap = await getDocs(q);
      const list: Order[] = snap.docs.map((d) => ({
        ...(d.data() as Omit<Order, 'id'>),
        id: d.id,
      }));
      list.sort((a, b) => {
        const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      });
      setBuyerOrders(list);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'orders');
    } finally {
      setLoadingBuyerOrders(false);
    }
  }, []);

  const loadRemoteWishlist = useCallback(async (uid: string) => {
    try {
      const snap = await getDoc(doc(db, 'wishlists', uid));
      if (snap.exists()) {
        const remote = (snap.data() as { productIds?: string[] }).productIds || [];
        setWishlist((prev) => Array.from(new Set([...remote, ...prev])).slice(0, 100));
      }
    } catch {
      // Non-blocking fallback to localStorage
    }
  }, []);

  useEffect(() => {
    void loadLiveProducts();
    void loadAnnouncement();
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void loadSellerData(nextUser.uid);
        void loadBuyerOrders(nextUser.uid);
        void loadRemoteWishlist(nextUser.uid);
      } else {
        setSellerProfile(null);
        setSellerVerification(null);
        setMyProducts([]);
        setMySubscriptions([]);
        setSellerOrders([]);
        setBuyerOrders([]);
        setMessages([]);
        prevSubscribedRef.current = null;
      }
    });
    return unsub;
  }, [loadLiveProducts, loadAnnouncement, loadSellerData, loadBuyerOrders, loadRemoteWishlist]);

  // Real-time listeners so subscription activation updates automatically without refresh
  const activeUid = user?.uid ?? null;
  useEffect(() => {
    if (!activeUid) return;
    prevSubscribedRef.current = null;
    const unsubSeller = onSnapshot(
      doc(db, 'sellers', activeUid),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as SellerProfile;
          const nowSub = isSellerSubscribed(data);
          if (prevSubscribedRef.current === false && nowSub) {
            showToast('Subscription active — you can now add products!');
          }
          prevSubscribedRef.current = nowSub;
          setSellerProfile(data);
        }
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, `sellers/${activeUid}`);
      },
    );

    const subQ = query(
      collection(db, 'subscriptions'),
      where('ownerId', '==', activeUid),
      limit(30),
    );
    const unsubSubs = onSnapshot(
      subQ,
      (snap) => {
        const subs: SellerSubscription[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<SellerSubscription, 'id'>),
          id: d.id,
        }));
        subs.sort((a, b) => {
          const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
          return tb - ta;
        });
        setMySubscriptions(subs);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'subscriptions');
      },
    );

    const msgQ = query(
      collection(db, 'messages'),
      where('participants', 'array-contains', activeUid),
      limit(100),
    );
    const unsubMsgs = onSnapshot(
      msgQ,
      (snap) => {
        const list: ChatMessage[] = snap.docs.map((d) => ({
          ...(d.data() as Omit<ChatMessage, 'id'>),
          id: d.id,
        }));
        setMessages(list);
      },
      () => {
        // Silently ignore transient listener errors
      },
    );

    return () => {
      unsubSeller();
      unsubSubs();
      unsubMsgs();
    };
  }, [activeUid, showToast]);

  const allProducts = useMemo(() => {
    return [...liveProducts, ...INITIAL_CATALOG];
  }, [liveProducts]);

  const dealProducts = useMemo(
    () => allProducts.filter((p) => getDiscountPercent(p.priceUgx, p.compareAtUgx) > 0),
    [allProducts],
  );

  const wholesaleProducts = useMemo(
    () => allProducts.filter((p) => p.wholesale),
    [allProducts],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allProducts.filter((p) => {
      if (activeCategory !== 'all' && p.category !== activeCategory) return false;
      if (filterMode === 'deals' && getDiscountPercent(p.priceUgx, p.compareAtUgx) === 0) return false;
      if (filterMode === 'wholesale' && !p.wholesale) return false;
      if (q) {
        const hay = `${p.title} ${p.description} ${p.sellerShopName} ${p.district} ${p.category}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allProducts, activeCategory, filterMode, searchQuery]);

  const wishlistedProducts = useMemo(
    () => allProducts.filter((p) => wishlist.includes(p.id)),
    [allProducts, wishlist],
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart],
  );

  const unreadMessages = useMemo(() => {
    if (!user) return 0;
    return messages.filter(
      (m) => m.recipientId === user.uid && !m.readBy?.includes(user.uid),
    ).length;
  }, [messages, user]);

  const toggleWishlist = (id: string) => {
    setWishlist((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((item) => item !== id) : [...prev, id];
      showToast(exists ? 'Removed from wishlist' : 'Saved to wishlist');
      if (user) {
        void setDoc(doc(db, 'wishlists', user.uid), {
          productIds: next.slice(0, 100),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
      return next;
    });
  };

  const addToCart = (product: Product, qty = 1) => {
    const existing = cart.find((i) => i.productId === product.id);
    const addQty = Math.max(1, Math.floor(qty));
    const nextQty = existing
      ? existing.quantity + addQty
      : Math.max(addQty, Math.floor(product.minOrderQty || 1));
    if (!product.active || product.stockQty < nextQty) {
      showToast(
        product.stockQty > 0
          ? `Only ${product.stockQty} unit(s) of ${product.title} are available.`
          : `${product.title} is out of stock.`,
      );
      return;
    }
    setCart((prev) => {
      if (existing) {
        return prev.map((i) =>
          i.productId === product.id ? { ...i, quantity: nextQty } : i,
        );
      }
      return [...prev, { productId: product.id, quantity: nextQty }];
    });
    if (product.active && product.stockQty > 0) showToast(`Added ${product.title} to cart`);
  };

  const updateCartQty = (productId: string, qty: number) => {
    if (qty <= 0) {
      setCart((prev) => prev.filter((i) => i.productId !== productId));
      return;
    }
    const product = allProducts.find((item) => item.id === productId);
    if (!product || !product.active) return;
    const normalizedQty = Math.floor(qty);
    if (normalizedQty > product.stockQty) {
      showToast(`Only ${product.stockQty} unit(s) of ${product.title} are available.`);
      return;
    }
    if (normalizedQty < Math.max(1, product.minOrderQty || 1)) {
      showToast(`Minimum order for ${product.title} is ${product.minOrderQty || 1}.`);
      return;
    }
    setCart((prev) =>
      prev.map((i) => (i.productId === productId ? { ...i, quantity: normalizedQty } : i)),
    );
  };

  const navigate = (next: AppView) => {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSignIn = async () => {
    await signInWithPopup(auth, googleProvider);
  };

  const handleSignOut = async () => {
    await signOut(auth);
    showToast('Signed out');
    if (view === 'seller-hub' || view === 'admin-dashboard') {
      navigate('home');
    }
  };

  const promo = PROMO_BANNERS[promoIndex];

  return (
    <div className="min-h-screen bg-slate-50 pb-[72px] md:pb-0">
      <Header
        view={view}
        onNavigate={navigate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSearchSubmit={() => {
          setFilterMode('all');
          navigate('categories');
        }}
        products={allProducts}
        onSelectProduct={setSelectedProduct}
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        sellerProfile={sellerProfile}
        isAdmin={isAdmin}
      />

      <main>
        {view === 'home' && (
          <div className="relative overflow-x-clip bg-gradient-to-b from-slate-50 via-[#f1f6fc] to-[#fff7ed]/60">
            <HomeBackgroundBubbles />
            <div className="relative z-10 mx-auto max-w-6xl px-4 sm:px-6">
              {/* Trust strip */}
              <div className="-mt-3 grid grid-cols-3 divide-x divide-slate-100 rounded-2xl bg-white/95 py-3 shadow-md shadow-slate-900/5 ring-1 ring-slate-100 backdrop-blur-sm">
              <div className="flex flex-col items-center gap-1 px-2 text-center sm:flex-row sm:justify-center sm:gap-2">
                <ShieldCheck className="size-[18px] text-brand-orange" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-slate-700 sm:text-xs">
                  Verified sellers
                </span>
              </div>
              <div className="flex flex-col items-center gap-1 px-2 text-center sm:flex-row sm:justify-center sm:gap-2">
                <Truck className="size-[18px] text-brand-orange" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-slate-700 sm:text-xs">
                  Nationwide delivery
                </span>
              </div>
              <div className="flex flex-col items-center gap-1 px-2 text-center sm:flex-row sm:justify-center sm:gap-2">
                <Store className="size-[18px] text-brand-orange" aria-hidden="true" />
                <span className="text-[11px] font-semibold text-slate-700 sm:text-xs">
                  Wholesale & retail
                </span>
              </div>
            </div>

            {announcement?.enabled && announcement.message.trim() && (
              <div
                role="note"
                className={`mt-4 flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold ring-1 sm:text-[13px] ${
                  announcement.tone === 'orange'
                    ? 'bg-orange-50 text-orange-950 ring-orange-200'
                    : announcement.tone === 'emerald'
                    ? 'bg-emerald-50 text-emerald-950 ring-emerald-200'
                    : 'bg-brand/5 text-brand ring-brand/20'
                }`}
              >
                <Megaphone className="size-4 shrink-0" aria-hidden="true" />
                <p className="min-w-0 flex-1 leading-snug">{announcement.message.trim()}</p>
              </div>
            )}

            {/* Promo Carousel */}
            <section className="pt-5" aria-label="Promotions">
              <button
                type="button"
                onClick={() => {
                  if (promo.target === 'seller-register') {
                    navigate(sellerProfile ? 'seller-hub' : 'seller-register');
                  } else {
                    setActiveCategory('all');
                    setFilterMode(promo.target);
                    navigate('categories');
                  }
                }}
                className={`relative block w-full overflow-hidden rounded-3xl bg-gradient-to-br ${promo.gradient} p-6 text-left text-white shadow-lg shadow-brand/15 transition sm:p-8`}
              >
                <span
                  className="pointer-events-none absolute -right-10 -top-12 h-44 w-44 rounded-full bg-white/10"
                  aria-hidden="true"
                />
                <span
                  className="pointer-events-none absolute -bottom-16 right-16 h-36 w-36 rounded-full bg-white/10"
                  aria-hidden="true"
                />
                <p className="relative text-xs font-bold tracking-wide text-white/90">
                  {promo.kicker}
                </p>
                <h1 className="relative mt-2 max-w-lg font-display text-2xl font-extrabold leading-tight sm:text-3xl">
                  {promo.title}
                </h1>
                <p className="relative mt-1.5 max-w-md text-xs text-white/85 sm:text-sm">
                  {promo.subtitle}
                </p>
                <span className="relative mt-4 inline-flex items-center gap-1 rounded-xl bg-white px-4 py-2 text-xs font-bold text-brand">
                  {promo.cta}
                  <ChevronRight className="size-3.5" />
                </span>
              </button>

              <div className="mt-3 flex justify-center gap-1.5">
                {PROMO_BANNERS.map((b, i) => (
                  <button
                    key={b.id}
                    type="button"
                    aria-label={`Show promotion ${i + 1}`}
                    onClick={() => setPromoIndex(i)}
                    className={`h-1.5 rounded-full transition-all ${
                      promoIndex === i ? 'w-6 bg-brand-orange' : 'w-1.5 bg-slate-300'
                    }`}
                  />
                ))}
              </div>
            </section>

            {/* Categories strip */}
            <section className="mt-7" aria-label="Categories">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-base font-bold text-slate-900 sm:text-lg">
                  Shop by category
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setFilterMode('all');
                    navigate('categories');
                  }}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-orange hover:underline"
                >
                  All categories
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
              <div className="no-scrollbar mt-3.5 flex gap-3 overflow-x-auto pb-1 sm:grid sm:grid-cols-5 lg:grid-cols-10">
                {CATEGORIES.map((cat) => (
                  <button
                    key={cat.slug}
                    type="button"
                    onClick={() => {
                      setActiveCategory(cat.slug);
                      setFilterMode('all');
                      navigate('categories');
                    }}
                    className="flex w-[72px] shrink-0 flex-col items-center gap-1.5 text-center sm:w-auto"
                  >
                    <span className="grid h-[58px] w-[58px] place-items-center rounded-2xl bg-gradient-to-br from-brand-cream to-orange-50 text-[26px] ring-1 ring-orange-100 transition hover:-translate-y-0.5 active:scale-95">
                      {cat.emoji}
                    </span>
                    <span className="text-[11px] font-medium leading-tight text-slate-700">
                      {cat.label}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Recently Added (Live Seller Listings) */}
            {liveProducts.length > 0 && (
              <section className="mt-8" aria-label="Recently added">
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-900 sm:text-lg">
                    <Sparkles className="size-[18px] text-brand" aria-hidden="true" />
                    Recently added
                  </h2>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveCategory('all');
                      setFilterMode('all');
                      navigate('categories');
                    }}
                    className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-orange hover:underline"
                  >
                    See all
                    <ChevronRight className="size-3.5" />
                  </button>
                </div>
                <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
                  {liveProducts.slice(0, 8).map((p) => (
                    <ProductCard
                      key={p.id}
                      product={p}
                      wishlisted={wishlist.includes(p.id)}
                      onToggleWishlist={toggleWishlist}
                      onAddToCart={(prod) => addToCart(prod, 1)}
                      onSelect={setSelectedProduct}
                    />
                  ))}
                </div>
              </section>
            )}

            {/* Special Offers */}
            <section className="mt-8" aria-label="Special offers">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-900 sm:text-lg">
                  <Flame className="size-[18px] fill-brand-orange text-brand-orange" aria-hidden="true" />
                  Special offers
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setFilterMode('deals');
                    navigate('categories');
                  }}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-orange hover:underline"
                >
                  See all
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
                {dealProducts.slice(0, 8).map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    wishlisted={wishlist.includes(p.id)}
                    onToggleWishlist={toggleWishlist}
                    onAddToCart={(prod) => addToCart(prod, 1)}
                    onSelect={setSelectedProduct}
                  />
                ))}
              </div>
            </section>

            {/* Seller CTA banner */}
            <section className="mt-9" aria-label="Become a seller">
              <div className="flex flex-col items-start justify-between gap-4 rounded-3xl bg-gradient-to-r from-brand to-brand-light p-6 text-white sm:flex-row sm:items-center sm:p-7">
                <div>
                  <p className="text-xs font-bold text-orange-300">Open your shop</p>
                  <h2 className="mt-1 font-display text-xl font-extrabold sm:text-2xl">
                    Ready to sell on KISAKYE DIGITAL GADGETS?
                  </h2>
                  <p className="mt-1 max-w-xl text-xs text-white/85 sm:text-sm">
                    Register your shop in minutes, get verified, list retail or wholesale products in UGX, and receive payouts via MTN MoMo, Airtel Money, or bank transfer.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(sellerProfile ? 'seller-hub' : 'seller-register')}
                  className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-brand-orange px-6 text-sm font-bold text-white transition hover:bg-brand-orange-dark"
                >
                  <Store className="size-4" />
                  {sellerProfile ? 'Open Seller Hub' : 'Complete Registration'}
                </button>
              </div>
            </section>

            {/* Wholesale Market */}
            <section className="mt-9" aria-label="Wholesale market">
              <div className="flex items-center justify-between">
                <h2 className="flex items-center gap-1.5 font-display text-base font-bold text-slate-900 sm:text-lg">
                  <Percent className="size-[17px] text-brand-orange" aria-hidden="true" />
                  Wholesale & trending
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setActiveCategory('all');
                    setFilterMode('wholesale');
                    navigate('categories');
                  }}
                  className="inline-flex items-center gap-0.5 text-xs font-semibold text-brand-orange hover:underline"
                >
                  See all
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
                {wholesaleProducts.slice(0, 8).map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    wishlisted={wishlist.includes(p.id)}
                    onToggleWishlist={toggleWishlist}
                    onAddToCart={(prod) => addToCart(prod, 1)}
                    onSelect={setSelectedProduct}
                  />
                ))}
              </div>
            </section>

            <footer className="mt-12 border-t border-slate-200/80 py-8 text-center">
              <img
                src="/assets/aistudio/file_000000002f0481f58c4b74168f9528ee_d3d1ad30.png"
                alt="KISAKYE DIGITAL GADGETS logo"
                className="mx-auto mb-2.5 h-12 w-12 rounded-full bg-white object-cover p-0.5 shadow-sm ring-1 ring-slate-200"
              />
              <p className="font-display text-sm font-extrabold tracking-wide text-brand">
                KISAKYE DIGITAL GADGETS
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Your Marketplace, Your Opportunity · {allProducts.length} products across Uganda
              </p>
            </footer>
            </div>
          </div>
        )}

        {view === 'categories' && (
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-extrabold text-slate-900">
                  Browse marketplace
                </h1>
                <p className="mt-1 text-xs text-slate-500 tabular-nums">
                  {filteredProducts.length} item{filteredProducts.length === 1 ? '' : 's'} available in UGX
                </p>
              </div>

              <div className="flex items-center gap-1 rounded-xl bg-slate-200/70 p-1">
                {(['all', 'deals', 'wholesale'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setFilterMode(m)}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                      filterMode === m ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {m === 'all' ? 'All' : m}
                  </button>
                ))}
              </div>
            </div>

            <div className="no-scrollbar mt-4 flex gap-2 overflow-x-auto pb-1">
              <button
                type="button"
                onClick={() => setActiveCategory('all')}
                className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                  activeCategory === 'all'
                    ? 'border-brand bg-brand text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                }`}
              >
                All categories
              </button>
              {CATEGORIES.map((c) => (
                <button
                  key={c.slug}
                  type="button"
                  onClick={() => setActiveCategory(c.slug)}
                  className={`shrink-0 rounded-xl border px-3.5 py-2 text-xs font-semibold transition ${
                    activeCategory === c.slug
                      ? 'border-brand bg-brand text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                  }`}
                >
                  {c.emoji} {c.label}
                </button>
              ))}
            </div>

            {filteredProducts.length === 0 ? (
              <div className="mt-8 rounded-3xl bg-white p-10 text-center ring-1 ring-slate-200">
                <p className="font-display text-base font-bold text-slate-900">
                  No matching products
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Try clearing your search or picking another category.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setActiveCategory('all');
                    setFilterMode('all');
                  }}
                  className="mt-4 h-10 rounded-xl bg-brand px-4 text-xs font-bold text-white"
                >
                  Reset filters
                </button>
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
                {filteredProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    wishlisted={wishlist.includes(p.id)}
                    onToggleWishlist={toggleWishlist}
                    onAddToCart={(prod) => addToCart(prod, 1)}
                    onSelect={setSelectedProduct}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'wishlist' && (
          <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
            <h1 className="font-display text-2xl font-extrabold text-slate-900">
              Saved wishlist ({wishlistedProducts.length})
            </h1>
            {wishlistedProducts.length === 0 ? (
              <div className="mt-8 rounded-3xl bg-white p-12 text-center ring-1 ring-slate-200">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-rose-50 text-rose-400">
                  <Heart className="size-6" />
                </div>
                <p className="mt-4 font-display text-base font-bold text-slate-900">
                  No saved items yet
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Tap the heart icon on any product to save it here for later.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('home')}
                  className="mt-5 h-10 rounded-xl bg-brand-orange px-5 text-xs font-bold text-white"
                >
                  Explore marketplace
                </button>
              </div>
            ) : (
              <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 sm:gap-4">
                {wishlistedProducts.map((p) => (
                  <ProductCard
                    key={p.id}
                    product={p}
                    wishlisted
                    onToggleWishlist={toggleWishlist}
                    onAddToCart={(prod) => addToCart(prod, 1)}
                    onSelect={setSelectedProduct}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {view === 'cart' && (
          <CartView
            user={user}
            cart={cart}
            products={allProducts}
            onSignIn={handleSignIn}
            onUpdateQty={updateCartQty}
            onRemove={(id) => setCart((prev) => prev.filter((i) => i.productId !== id))}
            onClearCart={() => {
              setCart([]);
              if (user) void loadBuyerOrders(user.uid);
            }}
            onBrowse={() => navigate('home')}
            onViewOrders={() => {
              if (user) void loadBuyerOrders(user.uid);
              navigate('orders');
            }}
          />
        )}

        {view === 'orders' && (
          <MyOrdersView
            user={user}
            orders={buyerOrders}
            loading={loadingBuyerOrders}
            onSignIn={handleSignIn}
            onOrdersChanged={() => {
              if (user) void loadBuyerOrders(user.uid);
              showToast('Order updated');
            }}
            onBrowse={() => navigate('home')}
            onContactSeller={(sellerId, sellerName, refTitle) => {
              setChatTarget({
                recipientId: sellerId,
                recipientName: sellerName,
                productTitle: refTitle,
              });
              navigate('messages');
            }}
          />
        )}

        {view === 'messages' && (
          <MessagesView
            user={user}
            messages={messages}
            initialTarget={chatTarget}
            onSignIn={handleSignIn}
            onBack={() => navigate('account')}
          />
        )}

        {view === 'account' && (
          <AccountView
            user={user}
            authReady={authReady}
            sellerProfile={sellerProfile}
            cartCount={cartCount}
            wishlistCount={wishlist.length}
            ordersCount={buyerOrders.length}
            unreadMessages={unreadMessages}
            onSignIn={handleSignIn}
            onSignOut={handleSignOut}
            onNavigate={(next) => {
              setEditInitialStep(1);
              navigate(next);
            }}
          />
        )}

        {view === 'seller-register' && (
          <SellerRegistrationView
            user={user}
            authReady={authReady}
            onSignIn={handleSignIn}
            existingProfile={sellerProfile}
            existingVerification={sellerVerification}
            initialStep={editInitialStep}
            onBack={() => navigate(sellerProfile ? 'seller-hub' : 'account')}
            onSubmitted={(nextProfile, nextVerification) => {
              setSellerProfile(nextProfile);
              setSellerVerification(nextVerification);
              showToast(
                sellerProfile ? 'Seller profile updated' : 'Seller registration submitted',
              );
              navigate('seller-hub');
            }}
          />
        )}

        {view === 'seller-hub' && sellerProfile && (
          <SellerHubView
            profile={sellerProfile}
            verification={sellerVerification}
            myProducts={myProducts}
            mySubscriptions={mySubscriptions}
            sellerOrders={sellerOrders}
            isAdmin={isAdmin}
            unreadMessages={unreadMessages}
            onOpenMessages={() => {
              setChatTarget(null);
              navigate('messages');
            }}
            onEditProfile={(step) => {
              setEditInitialStep(step);
              navigate('seller-register');
            }}
            onProductsChanged={() => {
              if (user) void loadSellerData(user.uid);
              void loadLiveProducts();
              showToast('Listings updated');
            }}
            onSubscriptionsChanged={() => {
              if (user) void loadSellerData(user.uid);
              showToast('Subscription request updated');
            }}
            onBackToMarket={() => navigate('home')}
          />
        )}

        {view === 'admin-dashboard' && isAdmin && (
          <Suspense
            fallback={
              <div className="mx-auto max-w-xl px-4 py-14 text-center text-sm text-slate-500">
                Loading admin dashboard…
              </div>
            }
          >
            <AdminDashboardView
              adminUid={user?.uid || ''}
              onBack={() => navigate('account')}
              onDataChanged={() => {
                void loadLiveProducts();
                void loadAnnouncement();
                if (user) void loadSellerData(user.uid);
              }}
            />
          </Suspense>
        )}
      </main>

      <BottomNav
        view={view}
        onNavigate={navigate}
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        ordersCount={buyerOrders.filter((o) => o.status !== 'delivered' && o.status !== 'cancelled').length}
      />

      {selectedProduct && (
        <ProductModal
          product={selectedProduct}
          relatedProducts={allProducts.filter(
            (p) => p.category === selectedProduct.category && p.id !== selectedProduct.id,
          )}
          user={user}
          wishlisted={wishlist.includes(selectedProduct.id)}
          onToggleWishlist={toggleWishlist}
          onAddToCart={addToCart}
          onBuyNow={(prod, q) => {
            addToCart(prod, q);
            navigate('cart');
          }}
          onContactSeller={(sellerId, sellerName, productId, productTitle) => {
            setSelectedProduct(null);
            setChatTarget({
              recipientId: sellerId,
              recipientName: sellerName,
              productId,
              productTitle,
            });
            navigate('messages');
          }}
          onSelectRelated={(rp) => setSelectedProduct(rp)}
          onSignIn={handleSignIn}
          onClose={() => setSelectedProduct(null)}
        />
      )}

      {toast && (
        <div
          role="status"
          className="fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg md:bottom-6"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MarketplaceApp />
    </ErrorBoundary>
  );
}
