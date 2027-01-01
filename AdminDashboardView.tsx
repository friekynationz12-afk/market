import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Download,
  Edit3,
  Eye,
  EyeOff,
  LayoutDashboard,
  Lock,
  Mail,
  Megaphone,
  Package,
  Plus,
  RefreshCw,
  Search,
  Settings,
  ShieldCheck,
  ShoppingBag,
  Star,
  Store,
  Ticket,
  Trash2,
  Truck,
  X,
  XCircle,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_MAP,
  EMOJI_CHOICES,
  formatDateShort,
  formatUgx,
  isSellerSubscribed,
  SUBSCRIPTION_PAY_PHONE_DISPLAY,
  SUBSCRIPTION_PLAN_MAP,
  SUBSCRIPTION_PLANS,
  TONE_CLASSES,
  TONE_OPTIONS,
} from '../data/catalog';
import {
  fetchAdminPasscodeStatus,
  fetchAdminSecurityOverview,
  lockAdminPasscode,
  PasscodeRequiredError,
  setupAdminPasscode,
  verifyAdminPasscode,
  type AdminSecurityOverview,
} from '../lib/adminAuth';
import { downloadCsv } from '../lib/csv';
import { ADMIN_EMAIL, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  fetchMomoReceipts,
  type MomoReceiptsResponse,
} from '../lib/momoSync';
import {
  DEFAULT_ADMIN_EMAIL_SETTINGS,
  fetchEmailLogs,
  loadAdminEmailSettingsDoc,
  runRenewalReminders,
  saveAdminEmailSettingsDoc,
  saveAdminEmailSettingsToServer,
  sendSellerAlertEmail,
  sendSellerStatusEmail,
  sendTestEmail,
  type EmailLogsResponse,
} from '../lib/emailClient';
import { sendOrderConfirmationEmail, type OrderEmailEvent } from '../lib/orderEmail';
import {
  fetchPesapalDiagnostics,
  type PesapalDiagnosticsResult,
} from '../lib/pesapal';
import {
  checkSsentezoStatus,
  fetchSsentezoBalance,
  fetchSsentezoDiagnostics,
  type SsentezoBalanceResult,
  type SsentezoDiagnosticsResult,
} from '../lib/ssentezo';
import { validateProductForm } from '../lib/validation';
import {
  createVouchersBatch,
  deleteVoucherByCode,
  listAllVouchers,
} from '../lib/vouchers';
import { PhotoUploader } from './PhotoUploader';
import type {
  AdminEmailSettings,
  CardTone,
  CategorySlug,
  Order,
  OrderStatus,
  Product,
  ProductReview,
  SellerProfile,
  SellerStatus,
  SellerSubscription,
  SellerVerification,
  SellingMode,
  StoreAnnouncement,
  SubscriptionPlan,
  SubscriptionVoucher,
} from '../types/marketplace';

interface AdminDashboardViewProps {
  adminUid: string;
  onBack: () => void;
  onDataChanged: () => void;
}

type AdminTab = 'overview' | 'sellers' | 'subscriptions' | 'products' | 'orders' | 'reviews' | 'emails' | 'settings';

const ORDER_STATUS_META: Record<OrderStatus, { label: string; color: string }> = {
  pending: { label: 'Pending', color: 'text-amber-700' },
  confirmed: { label: 'Confirmed', color: 'text-sky-700' },
  dispatched: { label: 'Dispatched', color: 'text-indigo-700' },
  delivered: { label: 'Delivered', color: 'text-emerald-700' },
  cancelled: { label: 'Cancelled', color: 'text-rose-700' },
};

export function AdminDashboardView({ adminUid, onBack, onDataChanged }: AdminDashboardViewProps) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  // Secondary admin passcode gate state (token kept strictly in React memory)
  const [lockState, setLockState] = useState<'checking' | 'setup' | 'locked' | 'unlocked'>('checking');
  const [unlockToken, setUnlockToken] = useState<string | null>(null);
  const [passcodeInput, setPasscodeInput] = useState('');
  const [passcodeConfirm, setPasscodeConfirm] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [lockBusy, setLockBusy] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);

  const [sellers, setSellers] = useState<SellerProfile[]>([]);
  const [subscriptions, setSubscriptions] = useState<SellerSubscription[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [reviews, setReviews] = useState<ProductReview[]>([]);
  const [walletBalance, setWalletBalance] = useState<SsentezoBalanceResult | null>(null);
  const [diagResult, setDiagResult] = useState<SsentezoDiagnosticsResult | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [pesapalDiag, setPesapalDiag] = useState<PesapalDiagnosticsResult | null>(null);
  const [pesapalDiagLoading, setPesapalDiagLoading] = useState(false);
  const [momoReceiptsData, setMomoReceiptsData] = useState<MomoReceiptsResponse | null>(null);
  const [momoReceiptsLoading, setMomoReceiptsLoading] = useState(false);
  const [securityOverview, setSecurityOverview] = useState<AdminSecurityOverview | null>(null);
  const [securityLoading, setSecurityLoading] = useState(false);
  const [copiedIp, setCopiedIp] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [vouchers, setVouchers] = useState<SubscriptionVoucher[]>([]);
  const [voucherPlan, setVoucherPlan] = useState<SubscriptionPlan>('weekly');
  const [voucherQty, setVoucherQty] = useState<number>(1);
  const [voucherNote, setVoucherNote] = useState('');
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherFilter, setVoucherFilter] = useState<'all' | 'unused' | 'used'>('all');
  const [copiedVoucherKey, setCopiedVoucherKey] = useState<string | null>(null);

  // Storefront announcement settings
  const [annEnabled, setAnnEnabled] = useState(false);
  const [annMessage, setAnnMessage] = useState('');
  const [annTone, setAnnTone] = useState<StoreAnnouncement['tone']>('brand');
  const [savingSettings, setSavingSettings] = useState(false);

  // Automated Email system state
  const [emailLogsData, setEmailLogsData] = useState<EmailLogsResponse | null>(null);
  const [emailLogsLoading, setEmailLogsLoading] = useState(false);
  const [emailStatusFilter, setEmailStatusFilter] = useState<'all' | 'sent' | 'failed' | 'skipped' | 'unconfigured'>('all');
  const [adminEmailSettings, setAdminEmailSettings] = useState<AdminEmailSettings>(DEFAULT_ADMIN_EMAIL_SETTINGS);
  const [savingEmailSettings, setSavingEmailSettings] = useState(false);
  const [sendingTestEmail, setSendingTestEmail] = useState(false);
  const [runningReminders, setRunningReminders] = useState(false);
  const [emailActionMsg, setEmailActionMsg] = useState<string | null>(null);

  // Filters & search
  const [sellerFilter, setSellerFilter] = useState<'all' | SellerStatus>('all');
  const [sellerQuery, setSellerQuery] = useState('');
  const [subFilter, setSubFilter] = useState<'all' | 'pending' | 'active' | 'rejected' | 'expired'>('all');
  const [subQuery, setSubQuery] = useState('');
  const [prodFilter, setProdFilter] = useState<'all' | 'active' | 'hidden' | 'low_stock'>('all');
  const [prodQuery, setProdQuery] = useState('');
  const [orderFilter, setOrderFilter] = useState<'all' | OrderStatus>('all');
  const [orderQuery, setOrderQuery] = useState('');

  // Seller detail panel state
  const [selectedSeller, setSelectedSeller] = useState<SellerProfile | null>(null);
  const [selectedKyc, setSelectedKyc] = useState<SellerVerification | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [grantPlan, setGrantPlan] = useState<SubscriptionPlan>('monthly');
  const [editingSellerInfo, setEditingSellerInfo] = useState(false);
  const [editShopName, setEditShopName] = useState('');
  const [editDistrict, setEditDistrict] = useState('');
  const [editTown, setEditTown] = useState('');
  const [editSellingMode, setEditSellingMode] = useState<SellingMode>('both');
  const [editPrimaryCat, setEditPrimaryCat] = useState<CategorySlug>('electronics');

  // Order detail panel state
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [orderAdminNote, setOrderAdminNote] = useState('');
  const [orderTrackingRef, setOrderTrackingRef] = useState('');
  const [orderCourierName, setOrderCourierName] = useState('');

  // Product modal state (admin create / edit)
  const [showProdModal, setShowProdModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [pTitle, setPTitle] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pShopName, setPShopName] = useState('Kisakye Official');
  const [pDistrict, setPDistrict] = useState('Kampala');
  const [pCat, setPCat] = useState<CategorySlug>('electronics');
  const [pPrice, setPPrice] = useState('');
  const [pCompare, setPCompare] = useState('');
  const [pStock, setPStock] = useState('10');
  const [pMoq, setPMoq] = useState('1');
  const [pWholesale, setPWholesale] = useState(false);
  const [pEmoji, setPEmoji] = useState('📦');
  const [pTone, setPTone] = useState<CardTone>('sky');
  const [pImages, setPImages] = useState<string[]>([]);
  const [pActive, setPActive] = useState(true);
  const [pErrors, setPErrors] = useState<Record<string, string>>({});

  const notify = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => {
      setFeedback((curr) => (curr === msg ? null : curr));
    }, 3200);
  };

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sSnap, subSnap, pSnap, oSnap, rSnap, annSnap, voucherList] = await Promise.all([
        getDocs(query(collection(db, 'sellers'), limit(100))),
        getDocs(query(collection(db, 'subscriptions'), limit(100))),
        getDocs(query(collection(db, 'products'), limit(100))),
        getDocs(query(collection(db, 'orders'), limit(100))),
        getDocs(query(collection(db, 'reviews'), limit(100))).catch(() => null),
        getDoc(doc(db, 'settings', 'announcement')).catch(() => null),
        listAllVouchers().catch(() => [] as SubscriptionVoucher[]),
      ]);
      setVouchers(voucherList);

      if (rSnap) {
        setReviews(
          rSnap.docs.map((d) => ({
            ...(d.data() as Omit<ProductReview, 'id'>),
            id: d.id,
          })),
        );
      }

      if (annSnap && annSnap.exists()) {
        const ann = annSnap.data() as StoreAnnouncement;
        setAnnEnabled(Boolean(ann.enabled));
        setAnnMessage(ann.message || '');
        setAnnTone(ann.tone === 'orange' || ann.tone === 'emerald' ? ann.tone : 'brand');
      }

      setSellers(sSnap.docs.map((d) => d.data() as SellerProfile));

      const subList: SellerSubscription[] = subSnap.docs.map((d) => ({
        ...(d.data() as Omit<SellerSubscription, 'id'>),
        id: d.id,
      }));
      subList.sort((a, b) => {
        const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      });
      setSubscriptions(subList);

      setProducts(
        pSnap.docs.map((d) => ({
          ...(d.data() as Omit<Product, 'id'>),
          id: d.id,
          isLiveListing: true,
        })),
      );

      const orderList: Order[] = oSnap.docs.map((d) => ({
        ...(d.data() as Omit<Order, 'id'>),
        id: d.id,
      }));
      orderList.sort((a, b) => {
        const ta = (a.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        const tb = (b.createdAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
        return tb - ta;
      });
      setOrders(orderList);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'admin-dashboard');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setLockState('checking');
    fetchAdminPasscodeStatus()
      .then((status) => {
        if (!active) return;
        if (status.unlocked) {
          setLockState('unlocked');
        } else if (!status.configured || status.source === 'none') {
          setLockState('setup');
        } else {
          setLockState('locked');
        }
      })
      .catch((err) => {
        if (!active) return;
        setLockError(err instanceof Error ? err.message : 'Unable to verify admin lock status.');
        setLockState('locked');
      });
    return () => {
      active = false;
    };
  }, []);

  const runDiagnostics = () => {
    setDiagLoading(true);
    void fetchSsentezoDiagnostics(unlockToken)
      .then(setDiagResult)
      .catch((err) => {
        setDiagResult({
          configured: false,
          host: 'wallet.ssentezo.com',
          outboundIp: null,
          webhookConfigured: false,
          balanceOk: false,
          balanceMessage: err instanceof Error ? err.message : 'Diagnostics failed.',
        });
      })
      .finally(() => setDiagLoading(false));
  };

  const runPesapalDiagnostics = () => {
    setPesapalDiagLoading(true);
    void fetchPesapalDiagnostics(unlockToken)
      .then(setPesapalDiag)
      .catch((err) => {
        setPesapalDiag({
          configured: false,
          env: 'live',
          host: 'pay.pesapal.com',
          tokenOk: false,
          message: err instanceof Error ? err.message : 'Pesapal diagnostics failed.',
        });
      })
      .finally(() => setPesapalDiagLoading(false));
  };

  const loadMomoReceipts = () => {
    setMomoReceiptsLoading(true);
    void fetchMomoReceipts(unlockToken)
      .then(setMomoReceiptsData)
      .catch(() => setMomoReceiptsData(null))
      .finally(() => setMomoReceiptsLoading(false));
  };

  const loadSecurityOverview = () => {
    setSecurityLoading(true);
    void fetchAdminSecurityOverview(unlockToken)
      .then(setSecurityOverview)
      .catch((err) => {
        if (err instanceof PasscodeRequiredError) {
          setUnlockToken(null);
          setLockError('Session locked — please re-enter your admin passcode.');
          setLockState('locked');
          return;
        }
        setSecurityOverview(null);
      })
      .finally(() => setSecurityLoading(false));
  };

  const loadEmailLogs = () => {
    setEmailLogsLoading(true);
    void fetchEmailLogs(unlockToken)
      .then(setEmailLogsData)
      .catch((err) => {
        if (err instanceof PasscodeRequiredError) {
          setUnlockToken(null);
          setLockError('Session locked — please re-enter your admin passcode.');
          setLockState('locked');
          return;
        }
        setEmailLogsData(null);
      })
      .finally(() => setEmailLogsLoading(false));
  };

  useEffect(() => {
    if (lockState !== 'unlocked') return;
    void loadAll();
    void fetchSsentezoBalance(unlockToken)
      .then(setWalletBalance)
      .catch(() => setWalletBalance(null));
    loadMomoReceipts();
    loadSecurityOverview();
    loadEmailLogs();
    void loadAdminEmailSettingsDoc()
      .then((docCfg) => {
        if (docCfg) {
          setAdminEmailSettings(docCfg);
          void saveAdminEmailSettingsToServer(docCfg, unlockToken).catch(() => {});
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockState, unlockToken]);

  useEffect(() => {
    if (lockState !== 'unlocked') return;
    if (tab === 'settings') {
      if (!diagResult && !diagLoading) runDiagnostics();
      if (!pesapalDiag && !pesapalDiagLoading) runPesapalDiagnostics();
      loadSecurityOverview();
    } else if (tab === 'emails') {
      loadEmailLogs();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lockState, tab]);

  // Auto-lock admin dashboard after 15 minutes of inactivity
  useEffect(() => {
    if (lockState !== 'unlocked') return;
    const IDLE_LOCK_MS = 15 * 60 * 1000;
    let timer = window.setTimeout(() => {
      const token = unlockToken;
      setUnlockToken(null);
      setLockError('Dashboard auto-locked after 15 minutes of inactivity.');
      setLockState('locked');
      void lockAdminPasscode(token);
    }, IDLE_LOCK_MS);

    const resetTimer = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        const token = unlockToken;
        setUnlockToken(null);
        setLockError('Dashboard auto-locked after 15 minutes of inactivity.');
        setLockState('locked');
        void lockAdminPasscode(token);
      }, IDLE_LOCK_MS);
    };

    const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((evt) => window.addEventListener(evt, resetTimer, { passive: true }));
    return () => {
      window.clearTimeout(timer);
      events.forEach((evt) => window.removeEventListener(evt, resetTimer));
    };
  }, [lockState, unlockToken]);

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLockError(null);
    const trimmed = passcodeInput.trim();
    const minLen = lockState === 'setup' ? 8 : 1;
    if (trimmed.length < minLen || trimmed.length > 64) {
      setLockError(
        lockState === 'setup'
          ? 'Passcode must be between 8 and 64 characters.'
          : 'Enter your admin passcode.',
      );
      return;
    }
    if (lockState === 'setup' && trimmed !== passcodeConfirm.trim()) {
      setLockError('Passcodes do not match. Please re-enter.');
      return;
    }
    setLockBusy(true);
    try {
      const result =
        lockState === 'setup'
          ? await setupAdminPasscode(trimmed)
          : await verifyAdminPasscode(trimmed);
      setUnlockToken(result.unlockToken);
      setPasscodeInput('');
      setPasscodeConfirm('');
      setShowPasscode(false);
      setLockState('unlocked');
    } catch (err) {
      setLockError(err instanceof Error ? err.message : 'Could not unlock Admin Dashboard.');
    } finally {
      setLockBusy(false);
    }
  };

  const handleLockPanel = async () => {
    const token = unlockToken;
    setUnlockToken(null);
    setPasscodeInput('');
    setPasscodeConfirm('');
    setLockError(null);
    setLockState('locked');
    await lockAdminPasscode(token);
  };

  const verifyViaSsentezo = async (sub: SellerSubscription) => {
    setBusyId(sub.id);
    try {
      const res = await checkSsentezoStatus(sub.paymentRef);
      if (res.verified) {
        await handleSubscriptionDecision(sub, 'approve');
      } else if (res.status === 'PENDING') {
        notify(`Ssentezo status for ${sub.paymentRef}: still PENDING approval.`);
      } else {
        notify(`Ssentezo status for ${sub.paymentRef}: ${res.status}.`);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Unable to verify via Ssentezo.');
    } finally {
      setBusyId(null);
    }
  };

  const kpis = useMemo(() => {
    const pendingSellers = sellers.filter((s) => s.status === 'pending').length;
    const activeSubs = sellers.filter((s) => isSellerSubscribed(s)).length;
    const pendingPayments = subscriptions.filter((s) => s.status === 'pending').length;
    const liveProds = products.filter((p) => p.active).length;
    const lowStockProds = products.filter((p) => (p.stockQty ?? 0) <= 5).length;
    const pendingOrders = orders.filter((o) => o.status === 'pending').length;
    const revenueUgx = subscriptions
      .filter((s) => s.status === 'active' || s.status === 'expired')
      .reduce((sum, s) => sum + (s.amountUgx || 0), 0);
    const ordersGmvUgx = orders
      .filter((o) => o.status !== 'cancelled')
      .reduce((sum, o) => sum + (o.totalUgx || 0), 0);
    return {
      totalSellers: sellers.length,
      pendingSellers,
      activeSubs,
      pendingPayments,
      totalProds: products.length,
      liveProds,
      lowStockProds,
      totalOrders: orders.length,
      pendingOrders,
      revenueUgx,
      ordersGmvUgx,
    };
  }, [sellers, subscriptions, products, orders]);

  const analytics = useMemo(() => {
    const revByPlan: Record<'daily' | 'weekly' | 'monthly', { amount: number; count: number }> = {
      daily: { amount: 0, count: 0 },
      weekly: { amount: 0, count: 0 },
      monthly: { amount: 0, count: 0 },
    };
    subscriptions
      .filter((s) => s.status === 'active' || s.status === 'expired')
      .forEach((s) => {
        if (s.plan === 'daily' || s.plan === 'weekly' || s.plan === 'monthly') {
          revByPlan[s.plan].amount += s.amountUgx || 0;
          revByPlan[s.plan].count += 1;
        }
      });
    const maxPlanRev = Math.max(
      1,
      revByPlan.daily.amount,
      revByPlan.weekly.amount,
      revByPlan.monthly.amount,
    );

    const catCounts = new Map<CategorySlug, number>();
    products.forEach((p) => {
      catCounts.set(p.category, (catCounts.get(p.category) || 0) + 1);
    });
    const topCategories = Array.from(catCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([slug, count]) => ({
        slug,
        label: CATEGORY_MAP[slug]?.label || slug,
        count,
      }));
    const maxCatCount = Math.max(1, ...topCategories.map((c) => c.count));

    const orderPipeline: Record<OrderStatus, number> = {
      pending: 0,
      confirmed: 0,
      dispatched: 0,
      delivered: 0,
      cancelled: 0,
    };
    orders.forEach((o) => {
      if (orderPipeline[o.status] !== undefined) orderPipeline[o.status] += 1;
    });

    return { revByPlan, maxPlanRev, topCategories, maxCatCount, orderPipeline };
  }, [subscriptions, products, orders]);

  const requireConfirmDelete = (key: string): boolean => {
    if (confirmDeleteId !== key) {
      setConfirmDeleteId(key);
      window.setTimeout(() => {
        setConfirmDeleteId((curr) => (curr === key ? null : curr));
      }, 3500);
      return false;
    }
    setConfirmDeleteId(null);
    return true;
  };

  const filteredSellers = useMemo(() => {
    const q = sellerQuery.trim().toLowerCase();
    return sellers.filter((s) => {
      if (sellerFilter !== 'all' && s.status !== sellerFilter) return false;
      if (
        q &&
        !`${s.shopName} ${s.shopSlug} ${s.district} ${s.town} ${s.primaryCategory}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [sellers, sellerFilter, sellerQuery]);

  const filteredSubscriptions = useMemo(() => {
    const q = subQuery.trim().toLowerCase();
    return subscriptions.filter((s) => {
      if (subFilter !== 'all' && s.status !== subFilter) return false;
      if (
        q &&
        !`${s.sellerShopName} ${s.paymentRef} ${s.payerPhone} ${s.plan}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [subscriptions, subFilter, subQuery]);

  const filteredProducts = useMemo(() => {
    const q = prodQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (prodFilter === 'active' && !p.active) return false;
      if (prodFilter === 'hidden' && p.active) return false;
      if (prodFilter === 'low_stock' && (p.stockQty ?? 0) > 5) return false;
      if (
        q &&
        !`${p.title} ${p.sellerShopName} ${p.district} ${p.category}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [products, prodFilter, prodQuery]);

  const filteredOrders = useMemo(() => {
    const q = orderQuery.trim().toLowerCase();
    return orders.filter((o) => {
      if (orderFilter !== 'all' && o.status !== orderFilter) return false;
      if (
        q &&
        !`${o.orderNumber} ${o.buyerName} ${o.buyerPhone} ${o.deliveryAddress} ${o.sellerNames} ${o.itemsSummary}`
          .toLowerCase()
          .includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [orders, orderFilter, orderQuery]);

  // --- Seller actions ---
  const inspectSeller = async (seller: SellerProfile) => {
    setSelectedSeller(seller);
    setReviewNote(seller.reviewNote || '');
    setEditShopName(seller.shopName);
    setEditDistrict(seller.district);
    setEditTown(seller.town);
    setEditSellingMode(seller.sellingMode);
    setEditPrimaryCat(seller.primaryCategory);
    setEditingSellerInfo(false);
    setSelectedKyc(null);
    try {
      const snap = await getDoc(doc(db, 'sellers', seller.ownerId, 'private', 'verification'));
      if (snap.exists()) {
        setSelectedKyc(snap.data() as SellerVerification);
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, `sellers/${seller.ownerId}/private/verification`);
    }
  };

  const updateSellerStatus = async (status: SellerStatus) => {
    if (!selectedSeller) return;
    setBusyId(selectedSeller.ownerId);
    try {
      await updateDoc(doc(db, 'sellers', selectedSeller.ownerId), {
        status,
        reviewNote: reviewNote.trim().slice(0, 400),
        updatedAt: serverTimestamp(),
      });
      let emailSuffix = '';
      if (selectedKyc?.email && (status === 'approved' || status === 'needs_info' || status === 'rejected')) {
        try {
          const emailRes = await sendSellerStatusEmail(
            {
              to: selectedKyc.email,
              shopName: selectedSeller.shopName,
              status,
              note: reviewNote.trim().slice(0, 300),
            },
            unlockToken,
          );
          if (emailRes.sent) emailSuffix = ' · email sent';
          else if (!emailRes.configured) emailSuffix = ' · email not configured yet';
        } catch {
          emailSuffix = ' · email failed';
        }
      }
      notify(`${selectedSeller.shopName} marked as ${status.replace('_', ' ')}${emailSuffix}`);
      setSelectedSeller((prev) =>
        prev ? { ...prev, status, reviewNote: reviewNote.trim() } : null,
      );
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `sellers/${selectedSeller.ownerId}`);
    } finally {
      setBusyId(null);
    }
  };

  const saveSellerDetails = async () => {
    if (!selectedSeller) return;
    const shopName = editShopName.trim();
    const district = editDistrict.trim();
    const town = editTown.trim();
    if (shopName.length < 2 || district.length < 2 || town.length < 2) {
      notify('Shop name, district, and town must be at least 2 characters.');
      return;
    }
    setBusyId(selectedSeller.ownerId);
    try {
      await updateDoc(doc(db, 'sellers', selectedSeller.ownerId), {
        shopName,
        district,
        town,
        sellingMode: editSellingMode,
        primaryCategory: editPrimaryCat,
        updatedAt: serverTimestamp(),
      });
      setSelectedSeller((prev) =>
        prev
          ? {
              ...prev,
              shopName,
              district,
              town,
              sellingMode: editSellingMode,
              primaryCategory: editPrimaryCat,
            }
          : null,
      );
      setEditingSellerInfo(false);
      notify(`Updated details for ${shopName}`);
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `sellers/${selectedSeller.ownerId}`);
    } finally {
      setBusyId(null);
    }
  };

  const grantSubscriptionToSeller = async (seller: SellerProfile, plan: SubscriptionPlan) => {
    setBusyId(seller.ownerId);
    const meta = SUBSCRIPTION_PLAN_MAP[plan];
    const baseMs = Math.max(Date.now(), seller.subscriptionExpiresAtMs || 0);
    const expiresAtMs = baseMs + meta.durationDays * 86400000;

    try {
      const batch = writeBatch(db);
      const subRef = doc(collection(db, 'subscriptions'));
      batch.set(subRef, {
        ownerId: seller.ownerId,
        sellerShopName: seller.shopName,
        plan: meta.id,
        amountUgx: meta.amountUgx,
        durationDays: meta.durationDays,
        paymentMethod: 'airtel_money',
        payerPhone: '',
        paymentRef: `ADMIN-${Date.now().toString().slice(-6)}`,
        status: 'active',
        reviewNote: 'Activated by admin',
        expiresAtMs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'sellers', seller.ownerId), {
        subscriptionPlan: meta.id,
        subscriptionStatus: 'active',
        subscriptionExpiresAtMs: expiresAtMs,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      if (selectedKyc && selectedKyc.ownerId === seller.ownerId && selectedKyc.email) {
        void sendSellerAlertEmail(
          {
            to: selectedKyc.email,
            event: 'selling_activated',
            shopName: seller.shopName,
            planLabel: meta.label,
            expiresLabel: formatDateShort(expiresAtMs),
          },
          unlockToken,
        ).catch(() => {});
      }
      notify(`Activated ${meta.label} for ${seller.shopName}`);
      setSelectedSeller((prev) =>
        prev
          ? {
              ...prev,
              subscriptionPlan: meta.id,
              subscriptionStatus: 'active',
              subscriptionExpiresAtMs: expiresAtMs,
            }
          : null,
      );
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `sellers/${seller.ownerId}`);
    } finally {
      setBusyId(null);
    }
  };

  const expireSellerSubscription = async (seller: SellerProfile) => {
    setBusyId(seller.ownerId);
    try {
      await updateDoc(doc(db, 'sellers', seller.ownerId), {
        subscriptionStatus: 'expired',
        subscriptionExpiresAtMs: Date.now(),
        updatedAt: serverTimestamp(),
      });
      if (selectedKyc && selectedKyc.ownerId === seller.ownerId && selectedKyc.email) {
        void sendSellerAlertEmail(
          {
            to: selectedKyc.email,
            event: 'sub_expired',
            shopName: seller.shopName,
            planLabel: seller.subscriptionPlan || 'subscription',
          },
          unlockToken,
        ).catch(() => {});
      }
      notify(`Expired subscription for ${seller.shopName}`);
      setSelectedSeller((prev) =>
        prev
          ? { ...prev, subscriptionStatus: 'expired', subscriptionExpiresAtMs: Date.now() }
          : null,
      );
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `sellers/${seller.ownerId}`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteSeller = async (seller: SellerProfile) => {
    if (!requireConfirmDelete(`seller:${seller.ownerId}`)) return;
    setBusyId(seller.ownerId);
    try {
      const batch = writeBatch(db);
      batch.delete(doc(db, 'sellers', seller.ownerId, 'private', 'verification'));
      batch.delete(doc(db, 'sellers', seller.ownerId));
      await batch.commit();
      notify(`Deleted seller ${seller.shopName}`);
      setSelectedSeller(null);
      setSelectedKyc(null);
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `sellers/${seller.ownerId}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Subscription actions ---
  const handleSubscriptionDecision = async (
    sub: SellerSubscription,
    action: 'approve' | 'reject' | 'expire' | 'extend',
  ) => {
    setBusyId(sub.id);
    try {
      const batch = writeBatch(db);
      const subRef = doc(db, 'subscriptions', sub.id);
      const sellerRef = doc(db, 'sellers', sub.ownerId);

      if (action === 'approve' || action === 'extend') {
        const parentSeller = sellers.find((s) => s.ownerId === sub.ownerId);
        const baseMs = Math.max(Date.now(), parentSeller?.subscriptionExpiresAtMs || 0);
        const expiresAtMs = baseMs + sub.durationDays * 86400000;
        batch.update(subRef, {
          status: 'active',
          expiresAtMs,
          reviewNote:
            action === 'extend'
              ? `Extended +${sub.durationDays}d by admin`
              : `Confirmed on ${SUBSCRIPTION_PAY_PHONE_DISPLAY}`,
          updatedAt: serverTimestamp(),
        });
        batch.update(sellerRef, {
          subscriptionPlan: sub.plan,
          subscriptionStatus: 'active',
          subscriptionExpiresAtMs: expiresAtMs,
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        notify(
          action === 'extend'
            ? `Extended ${sub.sellerShopName} by ${sub.durationDays} days`
            : `Payment confirmed — ${sub.sellerShopName} is now active live`,
        );
      } else if (action === 'reject') {
        batch.update(subRef, {
          status: 'rejected',
          reviewNote: 'Payment reference could not be confirmed',
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        notify(`Rejected payment for ${sub.sellerShopName}`);
      } else {
        batch.update(subRef, {
          status: 'expired',
          expiresAtMs: Date.now(),
          reviewNote: 'Ended by admin',
          updatedAt: serverTimestamp(),
        });
        batch.update(sellerRef, {
          subscriptionStatus: 'expired',
          subscriptionExpiresAtMs: Date.now(),
          updatedAt: serverTimestamp(),
        });
        await batch.commit();
        notify(`Ended subscription for ${sub.sellerShopName}`);
      }
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `subscriptions/${sub.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteSubscription = async (sub: SellerSubscription) => {
    if (!requireConfirmDelete(`sub:${sub.id}`)) return;
    setBusyId(sub.id);
    try {
      await deleteDoc(doc(db, 'subscriptions', sub.id));
      notify(`Deleted subscription record for ${sub.sellerShopName}`);
      await loadAll();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `subscriptions/${sub.id}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Product actions ---
  const openNewProduct = () => {
    setEditingProduct(null);
    setPTitle('');
    setPDesc('');
    setPShopName('Kisakye Official');
    setPDistrict('Kampala');
    setPCat('electronics');
    setPPrice('');
    setPCompare('');
    setPStock('10');
    setPMoq('1');
    setPWholesale(false);
    setPEmoji('📦');
    setPTone('sky');
    setPImages([]);
    setPActive(true);
    setPErrors({});
    setShowProdModal(true);
  };

  const openEditProduct = (p: Product) => {
    setEditingProduct(p);
    setPTitle(p.title);
    setPDesc(p.description);
    setPShopName(p.sellerShopName);
    setPDistrict(p.district);
    setPCat(p.category);
    setPPrice(String(p.priceUgx));
    setPCompare(p.compareAtUgx > 0 ? String(p.compareAtUgx) : '');
    setPStock(String(p.stockQty));
    setPMoq(String(p.minOrderQty || 1));
    setPWholesale(p.wholesale);
    setPEmoji(p.emoji);
    setPTone(p.tone);
    setPImages(p.images || []);
    setPActive(p.active);
    setPErrors({});
    setShowProdModal(true);
  };

  const saveProduct = async (e: FormEvent) => {
    e.preventDefault();
    const errs = validateProductForm({
      title: pTitle,
      description: pDesc,
      priceUgx: pPrice,
      compareAtUgx: pCompare,
      minOrderQty: pMoq,
      stockQty: pStock,
    });
    if (Object.keys(errs).length > 0) {
      setPErrors(errs);
      return;
    }

    setBusyId(editingProduct?.id || 'new-prod');
    const payload = {
      sellerShopName: pShopName.trim().slice(0, 80) || 'Kisakye Official',
      title: pTitle.trim(),
      description: pDesc.trim(),
      category: pCat,
      priceUgx: Math.round(Number(pPrice)),
      compareAtUgx: Math.round(Number(pCompare || 0)),
      wholesale: pWholesale,
      minOrderQty: Math.round(Number(pMoq || 1)),
      stockQty: Math.round(Number(pStock || 0)),
      emoji: pEmoji,
      tone: pTone,
      images: pImages.slice(0, 3),
      district: pDistrict.trim().slice(0, 60) || 'Kampala',
      active: pActive,
    };

    try {
      if (editingProduct) {
        await updateDoc(doc(db, 'products', editingProduct.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
        notify(`Updated ${payload.title}`);
      } else {
        await addDoc(collection(db, 'products'), {
          ...payload,
          ownerId: adminUid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        notify(`Added ${payload.title}`);
      }
      setShowProdModal(false);
      await loadAll();
      onDataChanged();
    } catch (error) {
      setPErrors({ submit: 'Could not save product. Please verify fields and retry.' });
      handleFirestoreError(
        error,
        editingProduct ? OperationType.UPDATE : OperationType.CREATE,
        editingProduct ? `products/${editingProduct.id}` : 'products',
      );
    } finally {
      setBusyId(null);
    }
  };

  const toggleProductActive = async (p: Product) => {
    setBusyId(p.id);
    try {
      await updateDoc(doc(db, 'products', p.id), {
        active: !p.active,
        updatedAt: serverTimestamp(),
      });
      notify(p.active ? `Hid ${p.title}` : `Published ${p.title}`);
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${p.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteProduct = async (p: Product) => {
    if (!requireConfirmDelete(`prod:${p.id}`)) return;
    setBusyId(p.id);
    try {
      await deleteDoc(doc(db, 'products', p.id));
      notify(`Deleted ${p.title}`);
      await loadAll();
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${p.id}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Order actions ---
  const triggerOrderEmail = async (order: Order, status: OrderStatus, eventOverride?: OrderEmailEvent) => {
    if (!order.buyerEmail) {
      return `Order ${order.orderNumber} marked ${status} (no customer email saved on this order).`;
    }
    const label = eventOverride ? eventOverride.replace('_', ' ') : status;
    try {
      const emailRes = await sendOrderConfirmationEmail(
        order,
        unlockToken,
        status,
        eventOverride ? { event: eventOverride } : undefined,
      );
      if (emailRes.sent) {
        return `Order ${order.orderNumber} (${label}) — email sent to ${order.buyerEmail}.`;
      }
      return `Order ${order.orderNumber} (${label}) — ${emailRes.message}`;
    } catch (err) {
      if (err instanceof PasscodeRequiredError) {
        setUnlockToken(null);
        setLockError('Session locked — please re-enter your admin passcode.');
        setLockState('locked');
        return `Order ${order.orderNumber} marked ${status}.`;
      }
      return `Order ${order.orderNumber} (${label}), but email failed: ${
        err instanceof Error ? err.message : 'unknown error'
      }`;
    }
  };

  const updateOrderStatus = async (order: Order, status: OrderStatus) => {
    setBusyId(order.id);
    try {
      const tracking = orderTrackingRef.trim().slice(0, 60);
      const courier = orderCourierName.trim().slice(0, 80);
      const note = orderAdminNote.trim().slice(0, 400);
      await updateDoc(doc(db, 'orders', order.id), {
        status,
        adminNote: note,
        trackingRef: tracking,
        courierName: courier,
        updatedAt: serverTimestamp(),
      });
      const updatedOrder: Order = {
        ...order,
        status,
        adminNote: note,
        trackingRef: tracking,
        courierName: courier,
      };
      setSelectedOrder(updatedOrder);
      if (
        status === 'confirmed' ||
        status === 'dispatched' ||
        status === 'delivered' ||
        status === 'cancelled'
      ) {
        const msg = await triggerOrderEmail(updatedOrder, status, status);
        notify(msg);
      } else {
        notify(`Order ${order.orderNumber} marked ${status}`);
      }
      await loadAll();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const sendSpecificOrderEmail = async (order: Order, event: OrderEmailEvent) => {
    setBusyId(`email:${order.id}:${event}`);
    try {
      const msg = await triggerOrderEmail(order, order.status, event);
      notify(msg);
      if (tab === 'emails') loadEmailLogs();
    } finally {
      setBusyId(null);
    }
  };

  const resendConfirmationEmail = async (order: Order) => {
    setBusyId(`email:${order.id}`);
    try {
      const msg = await triggerOrderEmail(order, order.status);
      notify(msg);
    } finally {
      setBusyId(null);
    }
  };

  const deleteReview = async (review: ProductReview) => {
    if (!requireConfirmDelete(`rev:${review.id}`)) return;
    setBusyId(review.id);
    try {
      await deleteDoc(doc(db, 'reviews', review.id));
      notify(`Removed review by ${review.buyerName}`);
      await loadAll();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `reviews/${review.id}`);
    } finally {
      setBusyId(null);
    }
  };

  const deleteOrder = async (order: Order) => {
    if (!requireConfirmDelete(`order:${order.id}`)) return;
    setBusyId(order.id);
    try {
      await deleteDoc(doc(db, 'orders', order.id));
      notify(`Deleted order ${order.orderNumber}`);
      setSelectedOrder(null);
      await loadAll();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `orders/${order.id}`);
    } finally {
      setBusyId(null);
    }
  };

  // --- Settings actions ---
  const saveAnnouncement = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = annMessage.trim().slice(0, 200);
    if (annEnabled && cleaned.length < 3) {
      notify('Enter an announcement message (at least 3 characters) before enabling.');
      return;
    }
    setSavingSettings(true);
    try {
      await setDoc(doc(db, 'settings', 'announcement'), {
        enabled: annEnabled,
        message: cleaned,
        tone: annTone,
        updatedAt: serverTimestamp(),
      });
      setAnnMessage(cleaned);
      notify(annEnabled ? 'Storefront announcement published live' : 'Announcement banner hidden');
      onDataChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/announcement');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSaveAdminEmailSettings = async () => {
    setSavingEmailSettings(true);
    setEmailActionMsg(null);
    try {
      await saveAdminEmailSettingsDoc(adminEmailSettings);
      await saveAdminEmailSettingsToServer(adminEmailSettings, unlockToken);
      setEmailActionMsg('Admin email notification settings saved.');
      notify('Admin email notification settings updated');
    } catch (err) {
      if (err instanceof PasscodeRequiredError) {
        setUnlockToken(null);
        setLockError('Session locked — please re-enter your admin passcode.');
        setLockState('locked');
        return;
      }
      setEmailActionMsg(err instanceof Error ? err.message : 'Could not save email settings.');
    } finally {
      setSavingEmailSettings(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    setEmailActionMsg(null);
    try {
      const res = await sendTestEmail(unlockToken);
      setEmailActionMsg(
        res.sent
          ? `Test email sent to ${ADMIN_EMAIL}. Check your inbox.`
          : res.message,
      );
      loadEmailLogs();
    } catch (err) {
      if (err instanceof PasscodeRequiredError) {
        setUnlockToken(null);
        setLockError('Session locked — please re-enter your admin passcode.');
        setLockState('locked');
        return;
      }
      setEmailActionMsg(err instanceof Error ? err.message : 'Test email failed.');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleRunRenewalReminders = async () => {
    setRunningReminders(true);
    setEmailActionMsg(null);
    try {
      const now = Date.now();
      const dayMs = 86400000;
      const dueSellers = sellers.filter((s) => {
        const exp = s.subscriptionExpiresAtMs || 0;
        if (exp <= 0) return false;
        const diff = exp - now;
        return diff <= 3 * dayMs && diff >= -7 * dayMs;
      });
      const payload: Array<{ email: string; shopName: string; plan: string; expiresAtMs: number }> = [];
      for (const s of dueSellers) {
        try {
          const snap = await getDoc(doc(db, 'sellers', s.ownerId, 'private', 'verification'));
          const email = (snap.data() as SellerVerification | undefined)?.email || '';
          if (email) {
            payload.push({
              email,
              shopName: s.shopName,
              plan: s.subscriptionPlan && s.subscriptionPlan !== 'none' ? s.subscriptionPlan : 'monthly',
              expiresAtMs: s.subscriptionExpiresAtMs || 0,
            });
          }
        } catch {
          // Skip unreadable KYC doc
        }
      }
      if (payload.length === 0) {
        setEmailActionMsg('No sellers with email addresses are due for 3-day, 1-day, or expiry reminders right now.');
        return;
      }
      const res = await runRenewalReminders(payload, unlockToken);
      setEmailActionMsg(
        res.configured
          ? `Processed ${payload.length} due seller(s): ${res.sentCount} sent, ${res.skippedCount} skipped/duplicate.`
          : 'RESEND_API_KEY is not configured yet — no reminder emails were sent.',
      );
      loadEmailLogs();
    } catch (err) {
      if (err instanceof PasscodeRequiredError) {
        setUnlockToken(null);
        setLockError('Session locked — please re-enter your admin passcode.');
        setLockState('locked');
        return;
      }
      setEmailActionMsg(err instanceof Error ? err.message : 'Failed to run renewal reminders.');
    } finally {
      setRunningReminders(false);
    }
  };

  // --- CSV Export helpers ---
  const exportSellersCsv = () => {
    downloadCsv(
      'kisakye-sellers',
      ['Shop Name', 'Slug', 'Status', 'Type', 'Mode', 'Category', 'District', 'Town', 'Region', 'Plan', 'Expires'],
      filteredSellers.map((s) => [
        s.shopName,
        s.shopSlug,
        s.status,
        s.sellerType,
        s.sellingMode,
        s.primaryCategory,
        s.district,
        s.town,
        s.region,
        isSellerSubscribed(s) ? s.subscriptionPlan : 'none',
        isSellerSubscribed(s) ? formatDateShort(s.subscriptionExpiresAtMs) : '',
      ]),
    );
    notify(`Exported ${filteredSellers.length} sellers to CSV`);
  };

  const exportSubscriptionsCsv = () => {
    downloadCsv(
      'kisakye-subscriptions',
      ['Shop Name', 'Plan', 'Amount UGX', 'Duration Days', 'Method', 'Phone', 'Payment Ref', 'Status', 'Expires', 'Note'],
      filteredSubscriptions.map((s) => [
        s.sellerShopName,
        s.plan,
        s.amountUgx,
        s.durationDays,
        s.paymentMethod,
        s.payerPhone,
        s.paymentRef,
        s.status,
        s.expiresAtMs > 0 ? formatDateShort(s.expiresAtMs) : '',
        s.reviewNote,
      ]),
    );
    notify(`Exported ${filteredSubscriptions.length} subscriptions to CSV`);
  };

  const exportProductsCsv = () => {
    downloadCsv(
      'kisakye-products',
      ['Title', 'Shop Name', 'Category', 'District', 'Price UGX', 'Compare At UGX', 'Stock Qty', 'Wholesale', 'Min Qty', 'Status'],
      filteredProducts.map((p) => [
        p.title,
        p.sellerShopName,
        p.category,
        p.district,
        p.priceUgx,
        p.compareAtUgx,
        p.stockQty,
        p.wholesale ? 'Yes' : 'No',
        p.minOrderQty,
        p.active ? 'Live' : 'Hidden',
      ]),
    );
    notify(`Exported ${filteredProducts.length} products to CSV`);
  };

  const exportOrdersCsv = () => {
    downloadCsv(
      'kisakye-orders',
      ['Order #', 'Buyer Name', 'Buyer Phone', 'Delivery Address', 'Sellers', 'Items', 'Item Count', 'Subtotal UGX', 'Delivery UGX', 'Total UGX', 'Payment', 'Status', 'Admin Note'],
      filteredOrders.map((o) => [
        o.orderNumber,
        o.buyerName,
        o.buyerPhone,
        o.deliveryAddress,
        o.sellerNames,
        o.itemsSummary,
        o.itemCount,
        o.subtotalUgx,
        o.deliveryFeeUgx,
        o.totalUgx,
        o.paymentMethod,
        o.status,
        o.adminNote,
      ]),
    );
    notify(`Exported ${filteredOrders.length} orders to CSV`);
  };

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard; count?: number }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'sellers', label: 'Sellers', icon: Store, count: kpis.pendingSellers || undefined },
    {
      id: 'subscriptions',
      label: 'Subscriptions',
      icon: CreditCard,
      count: kpis.pendingPayments || undefined,
    },
    { id: 'products', label: 'Products', icon: Package },
    { id: 'orders', label: 'Orders', icon: ShoppingBag, count: kpis.pendingOrders || undefined },
    { id: 'reviews', label: 'Reviews', icon: Star, count: reviews.length || undefined },
    { id: 'emails', label: 'Emails', icon: Mail },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  if (lockState !== 'unlocked') {
    const isSetup = lockState === 'setup';
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md items-center px-4 py-10">
        <div className="w-full rounded-3xl bg-white p-6 shadow-lg shadow-brand/5 ring-1 ring-slate-200 sm:p-8">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand"
          >
            <ArrowLeft className="size-3.5" />
            Back to Account
          </button>

          <div className="mt-5 flex items-center gap-3">
            <div className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
              <Lock className="size-6" />
            </div>
            <div>
              <h1 className="font-display text-xl font-extrabold text-slate-900">
                {lockState === 'checking'
                  ? 'Checking Admin Security'
                  : isSetup
                  ? 'Set Admin Passcode'
                  : 'Admin Dashboard Locked'}
              </h1>
              <p className="text-xs text-slate-500">
                Verified Google admin account required + passcode
              </p>
            </div>
          </div>

          {lockState === 'checking' ? (
            <div className="mt-6 flex items-center justify-center gap-2 py-6 text-sm text-slate-500">
              <RefreshCw className="size-4 animate-spin text-brand" />
              Verifying security status…
            </div>
          ) : (
            <form onSubmit={(e) => void handlePasscodeSubmit(e)} className="mt-6 space-y-4">
              {isSetup && (
                <div className="rounded-xl bg-amber-50 px-3.5 py-2.5 text-xs leading-relaxed text-amber-900 ring-1 ring-amber-200">
                  No admin passcode is set yet. Choose your passcode below to lock the Admin Dashboard (you can also set <strong>ADMIN_PASSCODE</strong> permanently in Settings → Secrets).
                </div>
              )}

              <div>
                <label
                  htmlFor="admin-passcode-input"
                  className="block text-xs font-semibold text-slate-700"
                >
                  {isSetup ? 'New admin passcode' : 'Enter admin passcode'}
                </label>
                <div className="relative mt-1.5">
                  <input
                    id="admin-passcode-input"
                    type={showPasscode ? 'text' : 'password'}
                    inputMode="text"
                    autoComplete={isSetup ? 'new-password' : 'current-password'}
                    autoFocus
                    value={passcodeInput}
                    onChange={(e) => setPasscodeInput(e.target.value)}
                    placeholder={isSetup ? 'At least 8 characters' : 'Enter passcode'}
                    className="h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 pr-11 text-sm font-semibold tracking-wider text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasscode((v) => !v)}
                    aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:text-slate-700"
                  >
                    {showPasscode ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                  </button>
                </div>
              </div>

              {isSetup && (
                <div>
                  <label
                    htmlFor="admin-passcode-confirm"
                    className="block text-xs font-semibold text-slate-700"
                  >
                    Confirm passcode
                  </label>
                  <input
                    id="admin-passcode-confirm"
                    type={showPasscode ? 'text' : 'password'}
                    inputMode="text"
                    autoComplete="new-password"
                    value={passcodeConfirm}
                    onChange={(e) => setPasscodeConfirm(e.target.value)}
                    placeholder="Re-enter passcode"
                    className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm font-semibold tracking-wider text-slate-900 outline-none transition focus:border-brand focus:bg-white focus:ring-2 focus:ring-brand/15"
                  />
                </div>
              )}

              {lockError && (
                <p
                  role="alert"
                  className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700 ring-1 ring-rose-200"
                >
                  {lockError}
                </p>
              )}

              <button
                type="submit"
                disabled={lockBusy || passcodeInput.trim().length === 0}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
              >
                <Lock className="size-4" />
                {lockBusy
                  ? 'Verifying…'
                  : isSetup
                  ? 'Save & Unlock Dashboard'
                  : 'Unlock Dashboard'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand"
          >
            <ArrowLeft className="size-3.5" />
            Back to Account
          </button>
          <h1 className="mt-1 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
            Admin Dashboard
          </h1>
          <p className="mt-0.5 text-xs text-slate-500">
            Control sellers, subscriptions (fee number: <strong className="tabular-nums">{SUBSCRIPTION_PAY_PHONE_DISPLAY}</strong>), products, and orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden items-center gap-1.5 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 sm:inline-flex">
            <ShieldCheck className="size-3.5" />
            Protected · Auto-locks 15m idle
          </span>
          <button
            type="button"
            onClick={() => void handleLockPanel()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700"
          >
            <Lock className="size-3.5" />
            Lock
          </button>
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh data
          </button>
        </div>
      </div>

      {feedback && (
        <div
          role="status"
          className="mt-4 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800 ring-1 ring-emerald-200"
        >
          {feedback}
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[220px_1fr]">
        {/* Sidebar nav */}
        <aside>
          <nav className="no-scrollbar flex gap-1.5 overflow-x-auto rounded-2xl bg-white p-2 ring-1 ring-slate-200 lg:flex-col">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex shrink-0 items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition lg:w-full ${
                    active ? 'bg-brand text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="size-4" />
                    {item.label}
                  </span>
                  {item.count !== undefined && (
                    <span
                      className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                        active ? 'bg-brand-orange text-white' : 'bg-orange-100 text-brand-orange-dark'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main panel */}
        <div className="min-w-0">
          {loading ? (
            <div className="rounded-2xl bg-white p-10 text-center text-sm text-slate-500 ring-1 ring-slate-200">
              Loading marketplace data…
            </div>
          ) : tab === 'overview' ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <KpiCard
                  label="Total sellers"
                  value={String(kpis.totalSellers)}
                  sub={`${kpis.pendingSellers} pending review`}
                />
                <KpiCard
                  label="Active subscriptions"
                  value={String(kpis.activeSubs)}
                  sub={`${kpis.pendingPayments} awaiting confirmation`}
                />
                <KpiCard
                  label="Seller products"
                  value={String(kpis.totalProds)}
                  sub={`${kpis.liveProds} live on store`}
                />
                <KpiCard
                  label="Customer orders"
                  value={String(kpis.totalOrders)}
                  sub={`${kpis.pendingOrders} pending`}
                />
                <KpiCard
                  label="Subscription revenue"
                  value={formatUgx(kpis.revenueUgx)}
                  sub={`Sent to ${SUBSCRIPTION_PAY_PHONE_DISPLAY}`}
                />
                <KpiCard
                  label="Orders GMV"
                  value={formatUgx(kpis.ordersGmvUgx)}
                  sub="Non-cancelled orders"
                />
              </div>

              {/* Analytics Breakdown */}
              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Revenue by plan
                  </h2>
                  <div className="mt-3 space-y-3 text-xs">
                    {(['monthly', 'weekly', 'daily'] as const).map((planKey) => {
                      const entry = analytics.revByPlan[planKey];
                      const pct = entry.amount > 0 ? Math.max(6, Math.round((entry.amount / analytics.maxPlanRev) * 100)) : 0;
                      return (
                        <div key={planKey}>
                          <div className="flex items-center justify-between font-medium">
                            <span className="capitalize text-slate-700">
                              {planKey} <span className="text-slate-400">({entry.count})</span>
                            </span>
                            <span className="font-bold text-brand tabular-nums">
                              {formatUgx(entry.amount)}
                            </span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                            <div
                              className={`h-full rounded-full transition-all ${
                                planKey === 'monthly'
                                  ? 'bg-brand'
                                  : planKey === 'weekly'
                                  ? 'bg-brand-orange'
                                  : 'bg-emerald-500'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Top categories
                  </h2>
                  {analytics.topCategories.length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">No seller listings yet.</p>
                  ) : (
                    <div className="mt-3 space-y-2.5 text-xs">
                      {analytics.topCategories.map((c) => {
                        const pct = Math.max(8, Math.round((c.count / analytics.maxCatCount) * 100));
                        return (
                          <div key={c.slug}>
                            <div className="flex items-center justify-between font-medium">
                              <span className="truncate text-slate-700">{c.label}</span>
                              <span className="shrink-0 font-bold text-slate-900 tabular-nums">
                                {c.count}
                              </span>
                            </div>
                            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                              <div
                                className="h-full rounded-full bg-brand-orange transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <h2 className="font-display text-sm font-bold text-slate-900">
                    Order pipeline
                  </h2>
                  <div className="mt-3 space-y-2 text-xs">
                    {(['pending', 'confirmed', 'dispatched', 'delivered', 'cancelled'] as const).map(
                      (st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => {
                            setOrderFilter(st);
                            setTab('orders');
                          }}
                          className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 transition hover:bg-slate-50"
                        >
                          <span className={`font-semibold capitalize ${ORDER_STATUS_META[st].color}`}>
                            {ORDER_STATUS_META[st].label}
                          </span>
                          <span className="font-bold text-slate-900 tabular-nums">
                            {analytics.orderPipeline[st]}
                          </span>
                        </button>
                      ),
                    )}
                  </div>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Pending sellers
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setSellerFilter('pending');
                        setTab('sellers');
                      }}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                  {sellers.filter((s) => s.status === 'pending').length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">All applications reviewed.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-100">
                      {sellers
                        .filter((s) => s.status === 'pending')
                        .slice(0, 4)
                        .map((s) => (
                          <button
                            key={s.ownerId}
                            type="button"
                            onClick={() => {
                              setTab('sellers');
                              void inspectSeller(s);
                            }}
                            className="flex w-full items-center justify-between py-2.5 text-left text-xs hover:text-brand"
                          >
                            <span className="truncate font-semibold text-slate-800">
                              {s.shopName}
                            </span>
                            <span className="shrink-0 text-slate-500">{s.district}</span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Pending payments
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setSubFilter('pending');
                        setTab('subscriptions');
                      }}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                  {subscriptions.filter((s) => s.status === 'pending').length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">No pending payments.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-100">
                      {subscriptions
                        .filter((s) => s.status === 'pending')
                        .slice(0, 4)
                        .map((s) => (
                          <div
                            key={s.id}
                            className="flex items-center justify-between gap-2 py-2.5 text-xs"
                          >
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-slate-800">
                                {s.sellerShopName}
                              </p>
                              <p className="truncate text-slate-500 tabular-nums">
                                {formatUgx(s.amountUgx)} · {s.paymentRef}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busyId === s.id}
                              onClick={() => void handleSubscriptionDecision(s, 'approve')}
                              className="shrink-0 rounded-lg bg-emerald-600 px-2 py-1 text-[11px] font-bold text-white hover:bg-emerald-700"
                            >
                              Activate
                            </button>
                          </div>
                        ))}
                    </div>
                  )}
                </div>

                <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Pending orders
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        setOrderFilter('pending');
                        setTab('orders');
                      }}
                      className="text-xs font-semibold text-brand hover:underline"
                    >
                      Manage
                    </button>
                  </div>
                  {orders.filter((o) => o.status === 'pending').length === 0 ? (
                    <p className="mt-4 text-xs text-slate-500">No pending orders.</p>
                  ) : (
                    <div className="mt-3 divide-y divide-slate-100">
                      {orders
                        .filter((o) => o.status === 'pending')
                        .slice(0, 4)
                        .map((o) => (
                          <button
                            key={o.id}
                            type="button"
                            onClick={() => {
                              setTab('orders');
                              setSelectedOrder(o);
                              setOrderAdminNote(o.adminNote || '');
                              setOrderTrackingRef(o.trackingRef || '');
                              setOrderCourierName(o.courierName || '');
                            }}
                            className="flex w-full items-center justify-between py-2.5 text-left text-xs hover:text-brand"
                          >
                            <span className="truncate font-semibold text-slate-800">
                              {o.orderNumber} · {o.buyerName}
                            </span>
                            <span className="shrink-0 font-semibold text-brand tabular-nums">
                              {formatUgx(o.totalUgx)}
                            </span>
                          </button>
                        ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : tab === 'sellers' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[200px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={sellerQuery}
                    onChange={(e) => setSellerQuery(e.target.value)}
                    placeholder="Search shops or districts…"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/60 p-1">
                    {(['all', 'pending', 'approved', 'needs_info', 'rejected'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setSellerFilter(f)}
                        className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold capitalize transition ${
                          sellerFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {f.replace('_', ' ')}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={exportSellersCsv}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Download className="size-3.5" /> CSV
                  </button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-[1fr_1.15fr]">
                <div className="space-y-2.5">
                  {filteredSellers.length === 0 ? (
                    <div className="rounded-2xl bg-white p-6 text-center text-xs text-slate-500 ring-1 ring-slate-200">
                      No sellers match this filter.
                    </div>
                  ) : (
                    filteredSellers.map((s) => (
                      <button
                        key={s.ownerId}
                        type="button"
                        onClick={() => void inspectSeller(s)}
                        className={`w-full rounded-2xl border bg-white p-4 text-left transition ${
                          selectedSeller?.ownerId === s.ownerId
                            ? 'border-brand ring-1 ring-brand'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">{s.shopName}</p>
                            <p className="text-xs text-slate-500">
                              {CATEGORY_MAP[s.primaryCategory]?.label} · {s.district}
                            </p>
                          </div>
                          <span className="shrink-0 text-[11px] font-bold capitalize text-slate-700">
                            {s.status.replace('_', ' ')}
                          </span>
                        </div>
                        <p className="mt-2 text-[11px] text-slate-500">
                          Plan:{' '}
                          <strong className={isSellerSubscribed(s) ? 'text-emerald-700' : 'text-slate-700'}>
                            {isSellerSubscribed(s)
                              ? `${s.subscriptionPlan} (until ${formatDateShort(s.subscriptionExpiresAtMs)})`
                              : 'None active'}
                          </strong>
                        </p>
                      </button>
                    ))
                  )}
                </div>

                <div className="h-fit rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  {!selectedSeller ? (
                    <div className="flex min-h-[260px] flex-col items-center justify-center text-center text-xs text-slate-500">
                      <ShieldCheck className="mb-2 size-8 text-slate-300" />
                      Select a seller to inspect details, edit shop info, approve/suspend, manage subscriptions, or delete.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="font-display text-lg font-bold text-slate-900">
                            {selectedSeller.shopName}
                          </h2>
                          <p className="text-xs text-slate-500">
                            @{selectedSeller.shopSlug} · {selectedSeller.sellerType} · {selectedSeller.sellingMode}
                          </p>
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingSellerInfo((v) => !v)}
                            aria-label="Edit shop details"
                            className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand"
                          >
                            <Edit3 className="size-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSeller(selectedSeller)}
                            disabled={busyId === selectedSeller.ownerId}
                            aria-label="Delete seller"
                            className={`flex h-9 items-center justify-center rounded-lg transition ${
                              confirmDeleteId === `seller:${selectedSeller.ownerId}`
                                ? 'bg-rose-600 px-2.5 text-[11px] font-bold text-white'
                                : 'w-9 text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                            }`}
                          >
                            {confirmDeleteId === `seller:${selectedSeller.ownerId}` ? (
                              'Confirm?'
                            ) : (
                              <Trash2 className="size-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      {editingSellerInfo ? (
                        <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
                          <p className="font-bold text-slate-900">Edit shop profile</p>
                          <input
                            type="text"
                            value={editShopName}
                            onChange={(e) => setEditShopName(e.target.value)}
                            placeholder="Shop name"
                            className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 outline-none focus:border-brand"
                          />
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="text"
                              value={editDistrict}
                              onChange={(e) => setEditDistrict(e.target.value)}
                              placeholder="District"
                              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 outline-none focus:border-brand"
                            />
                            <input
                              type="text"
                              value={editTown}
                              onChange={(e) => setEditTown(e.target.value)}
                              placeholder="Town"
                              className="h-9 w-full rounded-lg border border-slate-200 bg-white px-2.5 outline-none focus:border-brand"
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <select
                              value={editPrimaryCat}
                              onChange={(e) => setEditPrimaryCat(e.target.value as CategorySlug)}
                              className="h-9 rounded-lg border border-slate-200 bg-white px-2 outline-none focus:border-brand"
                            >
                              {CATEGORIES.map((c) => (
                                <option key={c.slug} value={c.slug}>
                                  {c.label}
                                </option>
                              ))}
                            </select>
                            <select
                              value={editSellingMode}
                              onChange={(e) => setEditSellingMode(e.target.value as SellingMode)}
                              className="h-9 rounded-lg border border-slate-200 bg-white px-2 outline-none focus:border-brand"
                            >
                              <option value="retail">Retail</option>
                              <option value="wholesale">Wholesale</option>
                              <option value="both">Both</option>
                            </select>
                          </div>
                          <div className="flex justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingSellerInfo(false)}
                              className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-semibold text-slate-600"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={busyId === selectedSeller.ownerId}
                              onClick={() => void saveSellerDetails()}
                              className="rounded-lg bg-brand px-3 py-1.5 font-bold text-white"
                            >
                              Save shop
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700">
                          <p>
                            <strong>Location:</strong> {selectedSeller.town}, {selectedSeller.district} ({selectedSeller.region})
                          </p>
                          {selectedKyc && (
                            <>
                              <p>
                                <strong>Legal Name:</strong> {selectedKyc.legalName}
                              </p>
                              <p>
                                <strong>Phone / Email:</strong> {selectedKyc.phone} · {selectedKyc.email}
                              </p>
                              <p>
                                <strong>Address:</strong> {selectedKyc.physicalAddress}
                              </p>
                              <p>
                                <strong>ID / NIN (optional):</strong>{' '}
                                {selectedKyc.idNumber
                                  ? `${selectedKyc.idType} (${selectedKyc.idNumber})`
                                  : 'Not provided'}
                              </p>
                              <p>
                                <strong>Payout:</strong> {selectedKyc.payoutMethod.replace('_', ' ')} ·{' '}
                                {selectedKyc.payoutAccount} ({selectedKyc.payoutName})
                              </p>
                            </>
                          )}
                        </div>
                      )}

                      <div className="rounded-xl border border-slate-200 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-slate-900">Subscription control</p>
                          {isSellerSubscribed(selectedSeller) && (
                            <button
                              type="button"
                              disabled={busyId === selectedSeller.ownerId}
                              onClick={() => void expireSellerSubscription(selectedSeller)}
                              className="text-[11px] font-semibold text-rose-600 hover:underline"
                            >
                              End active plan
                            </button>
                          )}
                        </div>
                        <div className="mt-2 flex gap-2">
                          <select
                            value={grantPlan}
                            onChange={(e) => setGrantPlan(e.target.value as SubscriptionPlan)}
                            className="h-9 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs outline-none focus:border-brand"
                          >
                            {SUBSCRIPTION_PLANS.map((pl) => (
                              <option key={pl.id} value={pl.id}>
                                {pl.label} — {formatUgx(pl.amountUgx)} ({pl.durationDays}d)
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            disabled={busyId === selectedSeller.ownerId}
                            onClick={() => void grantSubscriptionToSeller(selectedSeller, grantPlan)}
                            className="h-9 shrink-0 rounded-lg bg-brand px-3 text-xs font-bold text-white hover:bg-brand-light disabled:opacity-60"
                          >
                            Activate
                          </button>
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Admin note (visible to seller)
                        </label>
                        <textarea
                          rows={2}
                          maxLength={400}
                          value={reviewNote}
                          onChange={(e) => setReviewNote(e.target.value)}
                          placeholder="Optional message for the seller…"
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand"
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={busyId === selectedSeller.ownerId}
                          onClick={() => void updateSellerStatus('approved')}
                          className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                        >
                          <CheckCircle2 className="size-3.5" /> Approve
                        </button>
                        <button
                          type="button"
                          disabled={busyId === selectedSeller.ownerId}
                          onClick={() => void updateSellerStatus('needs_info')}
                          className="inline-flex h-10 flex-1 items-center justify-center gap-1 rounded-xl bg-amber-500 px-3 text-xs font-bold text-white hover:bg-amber-600 disabled:opacity-60"
                        >
                          <Clock className="size-3.5" /> Needs info
                        </button>
                        <button
                          type="button"
                          disabled={busyId === selectedSeller.ownerId}
                          onClick={() => void updateSellerStatus('rejected')}
                          className="inline-flex h-10 items-center justify-center gap-1 rounded-xl bg-rose-600 px-3 text-xs font-bold text-white hover:bg-rose-700 disabled:opacity-60"
                        >
                          <XCircle className="size-3.5" /> Suspend
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : tab === 'subscriptions' ? (
            <div className="space-y-4">
              {/* Direct 0755 576 121 SMS Auto-Sync Receipts */}
              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-display text-sm font-bold text-slate-900">
                      Direct MoMo Auto-Sync ({SUBSCRIPTION_PAY_PHONE_DISPLAY})
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {momoReceiptsData?.autoSyncConfigured
                        ? 'SMS webhook connected — incoming Airtel Money & MTN MoMo payments auto-appear when sellers tap Refresh.'
                        : 'To auto-fill seller Transaction IDs from 0755 576 121, add MOMO_WEBHOOK_SECRET in Settings → Secrets and forward incoming MoMo SMS to POST /api/momo/incoming (header: x-momo-secret).'}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={momoReceiptsLoading}
                    onClick={loadMomoReceipts}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                  >
                    <RefreshCw className={`size-3.5 ${momoReceiptsLoading ? 'animate-spin' : ''}`} />
                    Refresh receipts
                  </button>
                </div>

                {momoReceiptsData && momoReceiptsData.receipts.length > 0 && (
                  <div className="mt-3 max-h-48 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                    {momoReceiptsData.receipts.map((r) => (
                      <div
                        key={r.txId}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 text-xs"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-900">{r.txId}</span>{' '}
                          <span className="font-semibold text-slate-600 tabular-nums">
                            · {formatUgx(r.amountUgx)}
                          </span>{' '}
                          <span className="text-slate-500">
                            · {r.provider === 'mtn_momo' ? 'MTN MoMo' : 'Airtel Money'}
                            {r.senderPhone ? ` (${r.senderPhone})` : ''}
                          </span>
                        </div>
                        <span
                          className={`text-[11px] font-bold ${
                            r.claimedByUid ? 'text-brand' : 'text-emerald-700'
                          }`}
                        >
                          {r.claimedByUid ? 'Matched to seller' : 'Available'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Voucher Activation Codes generator */}
              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                      <Ticket className="size-4 text-brand-orange" />
                      Voucher Activation Codes
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Generate one-time codes after receiving MoMo ({SUBSCRIPTION_PAY_PHONE_DISPLAY}) or cash. Sellers redeem a code to activate instantly — no Ssentezo needed.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {vouchers.filter((v) => !v.used).length} unused · {vouchers.filter((v) => v.used).length} redeemed
                  </span>
                </div>

                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setVoucherBusy(true);
                    try {
                      const created = await createVouchersBatch({
                        plan: voucherPlan,
                        count: voucherQty,
                        note: voucherNote,
                      });
                      const updated = await listAllVouchers().catch(() => [...created, ...vouchers]);
                      setVouchers(updated);
                      setVoucherNote('');
                      const first = created[0]?.code;
                      notify(
                        created.length === 1 && first
                          ? `Created voucher ${first}`
                          : `Created ${created.length} ${SUBSCRIPTION_PLAN_MAP[voucherPlan].label} vouchers`,
                      );
                    } catch (error) {
                      handleFirestoreError(error, OperationType.CREATE, 'vouchers');
                    } finally {
                      setVoucherBusy(false);
                    }
                  }}
                  className="mt-4 grid gap-3 sm:grid-cols-[1fr_100px_1.2fr_auto] sm:items-end"
                >
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Plan</label>
                    <select
                      value={voucherPlan}
                      onChange={(e) => setVoucherPlan(e.target.value as SubscriptionPlan)}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold outline-none focus:border-brand"
                    >
                      {SUBSCRIPTION_PLANS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label} · {formatUgx(p.amountUgx)} ({p.durationDays}d)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">Quantity</label>
                    <select
                      value={voucherQty}
                      onChange={(e) => setVoucherQty(Number(e.target.value))}
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold tabular-nums outline-none focus:border-brand"
                    >
                      <option value={1}>1</option>
                      <option value={5}>5</option>
                      <option value={10}>10</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600">
                      Note (optional)
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={voucherNote}
                      onChange={(e) => setVoucherNote(e.target.value)}
                      placeholder="e.g. Paid by Sarah via MoMo"
                      className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-brand"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={voucherBusy}
                    className="inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                  >
                    <Plus className="size-3.5" />
                    {voucherBusy ? 'Generating…' : 'Generate'}
                  </button>
                </form>

                {vouchers.length > 0 && (
                  <div className="mt-4">
                    <div className="mb-2 flex items-center gap-1 rounded-xl bg-slate-100 p-1 w-fit">
                      {(['all', 'unused', 'used'] as const).map((f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setVoucherFilter(f)}
                          className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                            voucherFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {f === 'used' ? 'Redeemed' : f}
                        </button>
                      ))}
                    </div>

                    <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
                      {vouchers
                        .filter((v) =>
                          voucherFilter === 'all'
                            ? true
                            : voucherFilter === 'unused'
                            ? !v.used
                            : v.used,
                        )
                        .map((v) => {
                          const planMeta = SUBSCRIPTION_PLAN_MAP[v.plan];
                          const waText = `Your KISAKYE DIGITAL GADGETS ${planMeta?.label || v.plan} activation code is: ${v.code}\nOpen Seller Hub → Subscription → Voucher Code and enter it to activate instantly.`;
                          return (
                            <div
                              key={v.code}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-sm font-extrabold tracking-wide text-slate-900 select-all">
                                    {v.code}
                                  </span>
                                  <span className="font-semibold text-slate-600">
                                    {planMeta?.label || v.plan} ({formatUgx(v.amountUgx)})
                                  </span>
                                  <span
                                    className={`font-bold ${
                                      v.used ? 'text-slate-400' : 'text-emerald-700'
                                    }`}
                                  >
                                    {v.used ? 'Redeemed' : 'Unused'}
                                  </span>
                                </div>
                                <p className="mt-0.5 text-[11px] text-slate-500">
                                  {v.used
                                    ? `Used by ${v.redeemedShopName || 'seller'}${
                                        v.redeemedAtMs > 0
                                          ? ` on ${formatDateShort(v.redeemedAtMs)}`
                                          : ''
                                      }`
                                    : v.note || 'Ready to share with a paid seller'}
                                </p>
                              </div>

                              <div className="flex items-center gap-1.5">
                                {!v.used && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard
                                          .writeText(v.code)
                                          .then(() => {
                                            setCopiedVoucherKey(`code:${v.code}`);
                                            window.setTimeout(() => setCopiedVoucherKey(null), 1800);
                                          })
                                          .catch(() => {});
                                      }}
                                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-slate-100 px-2.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-200"
                                    >
                                      {copiedVoucherKey === `code:${v.code}` ? (
                                        <Check className="size-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="size-3" />
                                      )}
                                      {copiedVoucherKey === `code:${v.code}` ? 'Copied' : 'Copy'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void navigator.clipboard
                                          .writeText(waText)
                                          .then(() => {
                                            setCopiedVoucherKey(`wa:${v.code}`);
                                            window.setTimeout(() => setCopiedVoucherKey(null), 1800);
                                            notify(`Copied activation message for ${v.code}`);
                                          })
                                          .catch(() => {});
                                      }}
                                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-50 px-2.5 text-[11px] font-semibold text-emerald-800 ring-1 ring-emerald-200 hover:bg-emerald-100"
                                    >
                                      {copiedVoucherKey === `wa:${v.code}` ? 'Copied!' : 'Copy message'}
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  title="Delete voucher"
                                  onClick={async () => {
                                    try {
                                      await deleteVoucherByCode(v.code);
                                      setVouchers((prev) => prev.filter((item) => item.code !== v.code));
                                      notify(`Deleted voucher ${v.code}`);
                                    } catch (error) {
                                      handleFirestoreError(error, OperationType.DELETE, `vouchers/${v.code}`);
                                    }
                                  }}
                                  className="inline-flex size-7 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="size-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                    </div>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand/5 p-4 text-xs text-slate-700 ring-1 ring-brand/15">
                <div>
                  <p className="font-bold text-slate-900">Ssentezo Wallet Integration</p>
                  <p className="mt-0.5 text-slate-600">
                    {walletBalance === null
                      ? 'Checking Ssentezo Wallet connection…'
                      : !walletBalance.configured
                      ? `Not connected yet — add SSENTEZO_API_USER and SSENTEZO_API_KEY in Settings → Secrets. Direct fee fallback: ${SUBSCRIPTION_PAY_PHONE_DISPLAY}.`
                      : walletBalance.error
                      ? `Ssentezo status: ${walletBalance.error}`
                      : `Connected · Available UGX balance: ${formatUgx(
                          Number(
                            walletBalance.data?.available ??
                              walletBalance.data?.amount ??
                              walletBalance.data?.availableBalance ??
                              walletBalance.data?.balance ??
                              0,
                          ),
                        )}${
                          Number(walletBalance.data?.held ?? 0) > 0
                            ? ` (Held: ${formatUgx(Number(walletBalance.data?.held ?? 0))})`
                            : ''
                        }`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void fetchSsentezoBalance().then(setWalletBalance)}
                  className="h-9 shrink-0 rounded-xl border border-brand/25 bg-white px-3 text-xs font-semibold text-brand hover:bg-brand/5"
                >
                  Check wallet
                </button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[200px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={subQuery}
                    onChange={(e) => setSubQuery(e.target.value)}
                    placeholder="Search shop, phone, or transaction ID…"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/60 p-1">
                    {(['all', 'pending', 'active', 'expired', 'rejected'] as const).map((f) => (
                      <button
                        key={f}
                        type="button"
                        onClick={() => setSubFilter(f)}
                        className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                          subFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {f}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={exportSubscriptionsCsv}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Download className="size-3.5" /> CSV
                  </button>
                </div>
              </div>

              {filteredSubscriptions.length === 0 ? (
                <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500 ring-1 ring-slate-200">
                  No subscription records in this category.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-2xl bg-white ring-1 ring-slate-200">
                  <table className="w-full min-w-[660px] text-left text-xs">
                    <thead className="border-b border-slate-100 bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">Shop</th>
                        <th className="px-4 py-3 font-semibold">Plan</th>
                        <th className="px-4 py-3 font-semibold">Amount</th>
                        <th className="px-4 py-3 font-semibold">Payment Ref</th>
                        <th className="px-4 py-3 font-semibold">Status</th>
                        <th className="px-4 py-3 text-right font-semibold">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredSubscriptions.map((sub) => (
                        <tr key={sub.id} className="hover:bg-slate-50/70">
                          <td className="px-4 py-3 font-bold text-slate-900">{sub.sellerShopName}</td>
                          <td className="px-4 py-3 capitalize text-slate-700">
                            {sub.plan} ({sub.durationDays}d)
                          </td>
                          <td className="px-4 py-3 font-semibold text-brand tabular-nums">
                            {formatUgx(sub.amountUgx)}
                          </td>
                          <td className="px-4 py-3 text-slate-600 tabular-nums">
                            {sub.paymentRef}
                            <span className="block text-[10.5px] text-slate-400">
                              {sub.paymentMethod.replace('_', ' ')}
                              {sub.payerPhone ? ` · ${sub.payerPhone}` : ''}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`font-bold capitalize ${
                                sub.status === 'active'
                                  ? 'text-emerald-700'
                                  : sub.status === 'pending'
                                  ? 'text-amber-700'
                                  : 'text-rose-700'
                              }`}
                            >
                              {sub.status}
                            </span>
                            {sub.expiresAtMs > 0 && (
                              <span className="block text-[10.5px] text-slate-400 tabular-nums">
                                Ends {formatDateShort(sub.expiresAtMs)}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              {sub.status === 'pending' && (
                                <>
                                  {walletBalance?.configured && (
                                    <button
                                      type="button"
                                      disabled={busyId === sub.id}
                                      onClick={() => void verifyViaSsentezo(sub)}
                                      className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-brand-light"
                                    >
                                      Verify Ssentezo
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    disabled={busyId === sub.id}
                                    onClick={() => void handleSubscriptionDecision(sub, 'approve')}
                                    className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                                  >
                                    Received · Activate
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === sub.id}
                                    onClick={() => void handleSubscriptionDecision(sub, 'reject')}
                                    className="rounded-lg bg-rose-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-rose-700"
                                  >
                                    Reject
                                  </button>
                                </>
                              )}
                              {sub.status === 'active' && (
                                <>
                                  <button
                                    type="button"
                                    disabled={busyId === sub.id}
                                    onClick={() => void handleSubscriptionDecision(sub, 'extend')}
                                    className="rounded-lg bg-brand px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-brand-light"
                                  >
                                    +{sub.durationDays}d
                                  </button>
                                  <button
                                    type="button"
                                    disabled={busyId === sub.id}
                                    onClick={() => void handleSubscriptionDecision(sub, 'expire')}
                                    className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
                                  >
                                    End
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                disabled={busyId === sub.id}
                                onClick={() => void deleteSubscription(sub)}
                                aria-label="Delete subscription record"
                                className={`flex h-8 items-center justify-center rounded-lg transition ${
                                  confirmDeleteId === `sub:${sub.id}`
                                    ? 'bg-rose-600 px-2 text-[10.5px] font-bold text-white'
                                    : 'w-8 text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                                }`}
                              >
                                {confirmDeleteId === `sub:${sub.id}` ? (
                                  'Delete?'
                                ) : (
                                  <Trash2 className="size-3.5" />
                                )}
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          ) : tab === 'products' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[200px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={prodQuery}
                    onChange={(e) => setProdQuery(e.target.value)}
                    placeholder="Search products or sellers…"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex gap-1 rounded-xl bg-slate-200/60 p-1">
                    {([
                      { id: 'all', label: 'All' },
                      { id: 'active', label: 'Live' },
                      { id: 'hidden', label: 'Hidden' },
                      { id: 'low_stock', label: `Low stock (${kpis.lowStockProds})` },
                    ] as const).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setProdFilter(f.id)}
                        className={`rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
                          prodFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={exportProductsCsv}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Download className="size-3.5" /> CSV
                  </button>
                  <button
                    type="button"
                    onClick={openNewProduct}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-orange px-3.5 text-xs font-bold text-white transition hover:bg-brand-orange-dark"
                  >
                    <Plus className="size-4" />
                    Add product
                  </button>
                </div>
              </div>

              {filteredProducts.length === 0 ? (
                <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500 ring-1 ring-slate-200">
                  No seller products found.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredProducts.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-200"
                    >
                      <div
                        className={`grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br ${
                          TONE_CLASSES[p.tone] || TONE_CLASSES.sky
                        } text-2xl`}
                      >
                        {p.images && p.images[0] ? (
                          <img
                            src={p.images[0]}
                            alt={p.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          p.emoji
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-bold text-slate-900">{p.title}</p>
                        <p className="truncate text-xs text-slate-500">
                          {p.sellerShopName} · {p.district}
                        </p>
                        <p className="mt-0.5 text-xs font-semibold text-brand tabular-nums">
                          {formatUgx(p.priceUgx)} · Stock {p.stockQty} · {p.active ? 'Live' : 'Hidden'}
                        </p>
                        {(p.stockQty ?? 0) <= 5 && (
                          <p className="mt-0.5 flex items-center gap-1 text-[10.5px] font-semibold text-amber-700">
                            <AlertTriangle className="size-3" /> Low stock alert
                          </p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => openEditProduct(p)}
                          aria-label="Edit product"
                          className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand"
                        >
                          <Edit3 className="size-4" />
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => void toggleProductActive(p)}
                          aria-label={p.active ? 'Hide product' : 'Publish product'}
                          className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-brand"
                        >
                          {p.active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                        </button>
                        <button
                          type="button"
                          disabled={busyId === p.id}
                          onClick={() => void deleteProduct(p)}
                          aria-label="Delete product"
                          className={`flex h-9 items-center justify-center rounded-lg transition ${
                            confirmDeleteId === `prod:${p.id}`
                              ? 'bg-rose-600 px-2.5 text-[11px] font-bold text-white'
                              : 'w-9 text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                          }`}
                        >
                          {confirmDeleteId === `prod:${p.id}` ? (
                            'Delete?'
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ) : tab === 'orders' ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[200px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={orderQuery}
                    onChange={(e) => setOrderQuery(e.target.value)}
                    placeholder="Search order #, buyer, phone, or area…"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/60 p-1">
                    {(['all', 'pending', 'confirmed', 'dispatched', 'delivered', 'cancelled'] as const).map(
                      (f) => (
                        <button
                          key={f}
                          type="button"
                          onClick={() => setOrderFilter(f)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold capitalize transition ${
                            orderFilter === f ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {f}
                        </button>
                      ),
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={exportOrdersCsv}
                    className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
                  >
                    <Download className="size-3.5" /> CSV
                  </button>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-[1fr_1.15fr]">
                <div className="space-y-2.5">
                  {filteredOrders.length === 0 ? (
                    <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500 ring-1 ring-slate-200">
                      No orders found for this filter.
                    </div>
                  ) : (
                    filteredOrders.map((o) => (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() => {
                          setSelectedOrder(o);
                          setOrderAdminNote(o.adminNote || '');
                          setOrderTrackingRef(o.trackingRef || '');
                          setOrderCourierName(o.courierName || '');
                        }}
                        className={`w-full rounded-2xl border bg-white p-4 text-left transition ${
                          selectedOrder?.id === o.id
                            ? 'border-brand ring-1 ring-brand'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {o.orderNumber} · {o.buyerName}
                            </p>
                            <p className="truncate text-xs text-slate-500">
                              {o.itemCount} item{o.itemCount === 1 ? '' : 's'} · {o.deliveryAddress}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 text-[11px] font-bold ${ORDER_STATUS_META[o.status].color}`}
                          >
                            {ORDER_STATUS_META[o.status].label}
                          </span>
                        </div>
                        <p className="mt-2 text-xs font-semibold text-brand tabular-nums">
                          {formatUgx(o.totalUgx)} ·{' '}
                          <span className="font-normal text-slate-500">
                            {o.paymentMethod === 'mobile_money' ? 'Mobile Money' : 'Cash on Delivery'}
                          </span>
                        </p>
                      </button>
                    ))
                  )}
                </div>

                <div className="h-fit rounded-2xl bg-white p-5 ring-1 ring-slate-200">
                  {!selectedOrder ? (
                    <div className="flex min-h-[240px] flex-col items-center justify-center text-center text-xs text-slate-500">
                      <ShoppingBag className="mb-2 size-8 text-slate-300" />
                      Select an order to view items, contact the buyer, update fulfillment status, or remove it.
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="font-display text-lg font-bold text-slate-900">
                            {selectedOrder.orderNumber}
                          </h2>
                          <p className={`text-xs font-bold ${ORDER_STATUS_META[selectedOrder.status].color}`}>
                            {ORDER_STATUS_META[selectedOrder.status].label}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={busyId === selectedOrder.id}
                          onClick={() => void deleteOrder(selectedOrder)}
                          aria-label="Delete order"
                          className={`flex h-9 items-center justify-center rounded-lg transition ${
                            confirmDeleteId === `order:${selectedOrder.id}`
                              ? 'bg-rose-600 px-2.5 text-[11px] font-bold text-white'
                              : 'w-9 text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                          }`}
                        >
                          {confirmDeleteId === `order:${selectedOrder.id}` ? (
                            'Confirm?'
                          ) : (
                            <Trash2 className="size-4" />
                          )}
                        </button>
                      </div>

                      <div className="space-y-1.5 rounded-xl bg-slate-50 p-3.5 text-xs text-slate-700">
                        <p>
                          <strong>Buyer:</strong> {selectedOrder.buyerName} ({selectedOrder.buyerPhone})
                        </p>
                        {selectedOrder.buyerEmail && (
                          <p>
                            <strong>Email:</strong> {selectedOrder.buyerEmail}
                          </p>
                        )}
                        <p>
                          <strong>Delivery area:</strong> {selectedOrder.deliveryAddress}
                        </p>
                        <p>
                          <strong>Sellers:</strong> {selectedOrder.sellerNames}
                        </p>
                        <p>
                          <strong>Items:</strong> {selectedOrder.itemsSummary}
                        </p>
                        <p className="tabular-nums">
                          <strong>Payment:</strong>{' '}
                          {selectedOrder.paymentMethod === 'mobile_money'
                            ? 'Mobile Money'
                            : 'Cash on Delivery'}{' '}
                          · Total <strong>{formatUgx(selectedOrder.totalUgx)}</strong> (Subtotal{' '}
                          {formatUgx(selectedOrder.subtotalUgx)} + Delivery{' '}
                          {formatUgx(selectedOrder.deliveryFeeUgx)})
                        </p>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <div>
                          <label className="flex items-center gap-1 text-xs font-semibold text-slate-700">
                            <Truck className="size-3.5 text-brand" /> Courier / Rider
                          </label>
                          <input
                            type="text"
                            maxLength={80}
                            value={orderCourierName}
                            onChange={(e) => setOrderCourierName(e.target.value)}
                            placeholder="e.g. Kisakye Express"
                            className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-brand"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700">
                            Tracking ref
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={orderTrackingRef}
                            onChange={(e) => setOrderTrackingRef(e.target.value)}
                            placeholder="e.g. KMP-2041"
                            className="mt-1 h-9 w-full rounded-xl border border-slate-200 px-3 text-xs uppercase outline-none focus:border-brand"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-slate-700">
                          Fulfillment / admin note
                        </label>
                        <textarea
                          rows={2}
                          maxLength={400}
                          value={orderAdminNote}
                          onChange={(e) => setOrderAdminNote(e.target.value)}
                          placeholder="Rider phone, payment check, or delivery update…"
                          className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand"
                        />
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                        {(['confirmed', 'dispatched', 'delivered', 'pending', 'cancelled'] as const).map(
                          (st) => (
                            <button
                              key={st}
                              type="button"
                              disabled={busyId === selectedOrder.id}
                              onClick={() => void updateOrderStatus(selectedOrder, st)}
                              className={`h-9 rounded-xl px-3 text-xs font-bold capitalize transition disabled:opacity-60 ${
                                st === 'delivered'
                                  ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                                  : st === 'cancelled'
                                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                                  : st === 'confirmed'
                                  ? 'bg-brand text-white hover:bg-brand-light'
                                  : st === 'dispatched'
                                  ? 'bg-indigo-600 text-white hover:bg-indigo-700'
                                  : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                              }`}
                            >
                              {st}
                            </button>
                          ),
                        )}
                      </div>

                      {selectedOrder.buyerEmail && (
                        <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50/70 p-3">
                          <p className="text-[11px] font-bold text-slate-700">
                            Customer email updates ({selectedOrder.buyerEmail})
                          </p>
                          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                            {(
                              [
                                { event: 'payment_verified', label: 'Payment verified' },
                                { event: 'payment_failed', label: 'Payment failed' },
                                { event: 'seller_accepted', label: 'Seller accepted' },
                                { event: 'preparing', label: 'Preparing' },
                                { event: 'refunded', label: 'Refunded' },
                              ] as const
                            ).map((btn) => (
                              <button
                                key={btn.event}
                                type="button"
                                disabled={busyId === `email:${selectedOrder.id}:${btn.event}`}
                                onClick={() => void sendSpecificOrderEmail(selectedOrder, btn.event)}
                                className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-[11px] font-semibold text-slate-700 transition hover:border-brand/40 hover:text-brand disabled:opacity-60"
                              >
                                {busyId === `email:${selectedOrder.id}:${btn.event}` ? 'Sending…' : btn.label}
                              </button>
                            ))}
                            <button
                              type="button"
                              disabled={busyId === `email:${selectedOrder.id}`}
                              onClick={() => void resendConfirmationEmail(selectedOrder)}
                              className="inline-flex h-8 items-center justify-center gap-1 rounded-lg border border-brand/25 bg-brand/5 px-2 text-[11px] font-bold text-brand transition hover:bg-brand/10 disabled:opacity-60"
                            >
                              <Mail className="size-3" />
                              {busyId === `email:${selectedOrder.id}` ? 'Sending…' : 'Resend status'}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : tab === 'reviews' ? (
            <div className="space-y-3">
              {reviews.length === 0 ? (
                <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500 ring-1 ring-slate-200">
                  No customer reviews submitted yet.
                </div>
              ) : (
                reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex flex-wrap items-start justify-between gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-200"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900">
                        {rev.productTitle} · <span className="font-normal text-slate-500">by {rev.buyerName}</span>
                      </p>
                      <div className="mt-1 flex items-center gap-0.5 text-amber-400">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            className={`size-3.5 ${i < rev.rating ? 'fill-amber-400' : 'text-slate-200'}`}
                          />
                        ))}
                      </div>
                      <p className="mt-1.5 text-xs text-slate-700">{rev.comment}</p>
                      {rev.photoUrl && (
                        <img
                          src={rev.photoUrl}
                          alt="Customer review"
                          className="mt-2 h-16 w-16 rounded-lg object-cover ring-1 ring-slate-200"
                        />
                      )}
                    </div>
                    <button
                      type="button"
                      disabled={busyId === rev.id}
                      onClick={() => void deleteReview(rev)}
                      className={`flex h-9 items-center justify-center rounded-lg px-2.5 text-xs font-bold transition ${
                        confirmDeleteId === `rev:${rev.id}`
                          ? 'bg-rose-600 text-white'
                          : 'text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                      }`}
                    >
                      {confirmDeleteId === `rev:${rev.id}` ? 'Delete?' : <Trash2 className="size-4" />}
                    </button>
                  </div>
                ))
              )}
            </div>
          ) : tab === 'emails' ? (
            <div className="space-y-5">
              {/* Provider status + quick actions */}
              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                      <Mail className="size-4 text-brand" />
                      Automated Email System
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {emailLogsData?.configured
                        ? `Connected via Resend · Sending from ${emailLogsData.fromAddress}`
                        : 'RESEND_API_KEY is not set yet in Settings → Secrets. Emails are logged as unconfigured until added and republished.'}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={emailLogsLoading}
                      onClick={loadEmailLogs}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
                    >
                      <RefreshCw className={`size-3.5 ${emailLogsLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    <button
                      type="button"
                      disabled={sendingTestEmail}
                      onClick={() => void handleSendTestEmail()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
                    >
                      <Mail className="size-3.5" />
                      {sendingTestEmail ? 'Sending…' : 'Send test email'}
                    </button>
                    <button
                      type="button"
                      disabled={runningReminders}
                      onClick={() => void handleRunRenewalReminders()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-orange px-3.5 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                    >
                      <Clock className="size-3.5" />
                      {runningReminders ? 'Checking…' : 'Run renewal reminders'}
                    </button>
                  </div>
                </div>

                {emailActionMsg && (
                  <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200">
                    {emailActionMsg}
                  </p>
                )}

                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl bg-emerald-50 p-3 ring-1 ring-emerald-200/70">
                    <p className="text-[11px] font-medium text-emerald-700">Sent (24h)</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-emerald-900 tabular-nums">
                      {emailLogsData?.stats.sent24h ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-rose-50 p-3 ring-1 ring-rose-200/70">
                    <p className="text-[11px] font-medium text-rose-700">Failed (24h)</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-rose-900 tabular-nums">
                      {emailLogsData?.stats.failed24h ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-slate-100 p-3 ring-1 ring-slate-200">
                    <p className="text-[11px] font-medium text-slate-600">Skipped (24h)</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                      {emailLogsData?.stats.skipped24h ?? 0}
                    </p>
                  </div>
                  <div className="rounded-xl bg-amber-50 p-3 ring-1 ring-amber-200/70">
                    <p className="text-[11px] font-medium text-amber-700">Unconfigured (24h)</p>
                    <p className="mt-1 font-display text-xl font-extrabold text-amber-900 tabular-nums">
                      {emailLogsData?.stats.unconfigured24h ?? 0}
                    </p>
                  </div>
                </div>
              </div>

              {/* Admin notification toggles */}
              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
                <h3 className="font-display text-sm font-bold text-slate-900">
                  Admin email alert settings ({ADMIN_EMAIL})
                </h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  Control non-essential alerts. Critical alerts (failed payments, refund requests, suspicious activity, and customer complaints) remain enabled.
                </p>
                <div className="mt-4 grid gap-2.5 sm:grid-cols-2">
                  {[
                    { key: 'nonEssentialEnabled', label: 'Enable non-essential alerts (master switch)' },
                    { key: 'newBuyerAlerts', label: 'New buyer registrations' },
                    { key: 'newSellerAlerts', label: 'New seller registrations' },
                    { key: 'newOrderAlerts', label: 'New orders placed' },
                    { key: 'paymentAlerts', label: 'Successful & subscription payments' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      <span>{item.label}</span>
                      <input
                        type="checkbox"
                        checked={Boolean(adminEmailSettings[item.key as keyof AdminEmailSettings])}
                        onChange={(e) =>
                          setAdminEmailSettings((prev) => ({
                            ...prev,
                            [item.key]: e.target.checked,
                          }))
                        }
                        className="h-4 w-4 accent-[#073B74]"
                      />
                    </label>
                  ))}
                </div>
                <div className="mt-4">
                  <button
                    type="button"
                    disabled={savingEmailSettings}
                    onClick={() => void handleSaveAdminEmailSettings()}
                    className="h-10 rounded-xl bg-brand px-5 text-xs font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
                  >
                    {savingEmailSettings ? 'Saving…' : 'Save email settings'}
                  </button>
                </div>
              </div>

              {/* Delivery Logs */}
              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="font-display text-sm font-bold text-slate-900">
                    Recent delivery logs ({emailLogsData?.logs.length ?? 0})
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {(['all', 'sent', 'failed', 'skipped', 'unconfigured'] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setEmailStatusFilter(st)}
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold capitalize transition ${
                          emailStatusFilter === st
                            ? 'bg-brand text-white'
                            : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                        }`}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="mt-3 overflow-x-auto">
                  {!emailLogsData || emailLogsData.logs.length === 0 ? (
                    <p className="py-8 text-center text-xs text-slate-500">
                      No emails logged yet. Send a test email or trigger an order/registration event.
                    </p>
                  ) : (
                    <table className="w-full min-w-[640px] text-left text-xs">
                      <thead>
                        <tr className="border-b border-slate-100 text-[11px] font-bold uppercase text-slate-400">
                          <th className="py-2 pr-3">Status</th>
                          <th className="py-2 pr-3">Event</th>
                          <th className="py-2 pr-3">Recipient</th>
                          <th className="py-2 pr-3">Subject</th>
                          <th className="py-2">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {emailLogsData.logs
                          .filter((l) => emailStatusFilter === 'all' || l.status === emailStatusFilter)
                          .map((log) => (
                            <tr key={log.id}>
                              <td className="py-2.5 pr-3">
                                <span
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                                    log.status === 'sent'
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : log.status === 'failed'
                                      ? 'bg-rose-100 text-rose-800'
                                      : log.status === 'unconfigured'
                                      ? 'bg-amber-100 text-amber-800'
                                      : 'bg-slate-100 text-slate-700'
                                  }`}
                                >
                                  {log.status}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3 font-medium text-slate-700">{log.eventType}</td>
                              <td className="py-2.5 pr-3 text-slate-600">{log.recipient}</td>
                              <td className="max-w-[240px] truncate py-2.5 pr-3 text-slate-800">
                                {log.subject}
                                {log.error && (
                                  <span className="block truncate text-[10px] text-rose-600">{log.error}</span>
                                )}
                              </td>
                              <td className="py-2.5 text-slate-500 tabular-nums">
                                {new Date(log.createdAt).toLocaleString('en-UG', {
                                  day: 'numeric',
                                  month: 'short',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </td>
                            </tr>
                          ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                      <ShieldCheck className="size-4 text-emerald-600" />
                      Security &amp; system readiness
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Live protection checks for your admin account, payment webhooks, and Play Store verification.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={securityLoading}
                      onClick={loadSecurityOverview}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-100 disabled:opacity-60"
                    >
                      <RefreshCw className={`size-3.5 ${securityLoading ? 'animate-spin' : ''}`} />
                      Refresh
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleLockPanel()}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-50 px-3 text-xs font-bold text-rose-700 ring-1 ring-rose-200 transition hover:bg-rose-100"
                    >
                      <Lock className="size-3.5" />
                      Lock now
                    </button>
                  </div>
                </div>

                <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-3">
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Admin passcode lock</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {securityOverview?.passcodeSource === 'env'
                        ? 'Set in Secrets (permanent)'
                        : securityOverview?.passcodeSource === 'claimed'
                        ? 'Active (set in app — move to Secrets)'
                        : 'Checking…'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Active unlocked sessions</dt>
                    <dd className="mt-0.5 font-bold text-slate-900 tabular-nums">
                      {securityOverview ? `${securityOverview.activeUnlockSessions} active (${securityOverview.passcodeTtlMinutes}m max)` : '—'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Recent failed unlocks (15m)</dt>
                    <dd
                      className={`mt-0.5 font-bold tabular-nums ${
                        (securityOverview?.recentFailedPasscodeAttempts || 0) > 0
                          ? 'text-amber-700'
                          : 'text-emerald-700'
                      }`}
                    >
                      {securityOverview ? securityOverview.recentFailedPasscodeAttempts : '—'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Ssentezo webhook secret</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {securityOverview?.ssentezoWebhookConfigured ? 'Configured' : 'Not set'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Direct MoMo SMS auto-sync</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {securityOverview?.momoAutoSyncConfigured ? 'Header-secured & active' : 'Not set (manual review)'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Order confirmation email</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {securityOverview?.emailConfigured ? 'Resend API configured' : 'Add RESEND_API_KEY in Secrets'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Play Store Asset Links</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {securityOverview?.twaConfigured ? 'Verified config set' : 'Pending TWA secrets'}
                    </dd>
                  </div>
                </dl>
              </div>

              <form
                onSubmit={saveAnnouncement}
                className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 font-display text-base font-bold text-slate-900">
                      <Megaphone className="size-4 text-brand-orange" />
                      Storefront announcement banner
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Display a live notice across the top of the KISAKYE DIGITAL GADGETS homepage (promotions, delivery schedules, or seller updates).
                    </p>
                  </div>
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-800">
                    <input
                      type="checkbox"
                      checked={annEnabled}
                      onChange={(e) => setAnnEnabled(e.target.checked)}
                      className="h-4 w-4 accent-brand-orange"
                    />
                    {annEnabled ? 'Active' : 'Hidden'}
                  </label>
                </div>

                <div className="mt-4 space-y-4">
                  <div>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-700">
                      <label htmlFor="ann-message">Announcement message</label>
                      <span className="font-normal text-slate-400 tabular-nums">
                        {annMessage.length}/200
                      </span>
                    </div>
                    <textarea
                      id="ann-message"
                      rows={2}
                      maxLength={200}
                      value={annMessage}
                      onChange={(e) => setAnnMessage(e.target.value)}
                      placeholder="e.g. Same-day Kampala delivery available on all orders placed before 3:00 PM!"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand"
                    />
                  </div>

                  <div>
                    <span className="block text-xs font-semibold text-slate-700">Banner tone</span>
                    <div className="mt-1.5 flex flex-wrap gap-2">
                      {([
                        { id: 'brand', label: 'Navy brand', preview: 'bg-brand/5 text-brand ring-brand/20' },
                        { id: 'orange', label: 'Warm highlight', preview: 'bg-orange-50 text-orange-950 ring-orange-200' },
                        { id: 'emerald', label: 'Positive green', preview: 'bg-emerald-50 text-emerald-950 ring-emerald-200' },
                      ] as const).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setAnnTone(t.id)}
                          className={`rounded-xl px-3.5 py-2 text-xs font-semibold ring-1 transition ${
                            annTone === t.id
                              ? 'bg-slate-900 text-white ring-slate-900'
                              : 'bg-white text-slate-700 ring-slate-200 hover:bg-slate-50'
                          }`}
                        >
                          {t.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {annMessage.trim() && (
                    <div>
                      <span className="block text-[11px] font-medium text-slate-500">Live preview</span>
                      <div
                        className={`mt-1.5 flex items-center gap-2.5 rounded-2xl px-4 py-3 text-xs font-semibold ring-1 ${
                          annTone === 'orange'
                            ? 'bg-orange-50 text-orange-950 ring-orange-200'
                            : annTone === 'emerald'
                            ? 'bg-emerald-50 text-emerald-950 ring-emerald-200'
                            : 'bg-brand/5 text-brand ring-brand/20'
                        }`}
                      >
                        <Megaphone className="size-4 shrink-0" />
                        <p className="min-w-0 flex-1">{annMessage.trim()}</p>
                      </div>
                    </div>
                  )}

                  <div className="flex justify-end border-t border-slate-100 pt-4">
                    <button
                      type="submit"
                      disabled={savingSettings}
                      className="h-10 rounded-xl bg-brand-orange px-5 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                    >
                      {savingSettings ? 'Saving…' : 'Save banner settings'}
                    </button>
                  </div>
                </div>
              </form>

              <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
                <h2 className="font-display text-base font-bold text-slate-900">
                  Platform configuration
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Read-only summary of your marketplace rules and payment setup.
                </p>
                <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2">
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Admin account</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">{ADMIN_EMAIL}</dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Direct MoMo fallback</dt>
                    <dd className="mt-0.5 font-bold text-slate-900 tabular-nums">
                      {SUBSCRIPTION_PAY_PHONE_DISPLAY}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Ssentezo Wallet API</dt>
                    <dd className="mt-0.5 font-bold text-slate-900">
                      {walletBalance === null
                        ? 'Checking…'
                        : walletBalance.configured
                        ? walletBalance.error
                          ? `Configured (${walletBalance.error})`
                          : 'Connected & Live'
                        : 'Not configured'}
                    </dd>
                  </div>
                  <div className="rounded-xl bg-slate-50 p-3.5">
                    <dt className="text-slate-500">Seller subscription plans</dt>
                    <dd className="mt-0.5 font-bold text-slate-900 tabular-nums">
                      Daily {formatUgx(SUBSCRIPTION_PLAN_MAP.daily.amountUgx)} · Weekly{' '}
                      {formatUgx(SUBSCRIPTION_PLAN_MAP.weekly.amountUgx)} · Monthly{' '}
                      {formatUgx(SUBSCRIPTION_PLAN_MAP.monthly.amountUgx)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">Pesapal Live Connection Test</p>
                      <p className="text-[11px] text-slate-500">
                        Accept MTN MoMo, Airtel Money &amp; cards automatically — no IP whitelist required.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={pesapalDiagLoading}
                      onClick={runPesapalDiagnostics}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand-orange px-3.5 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                    >
                      <RefreshCw className={`size-3.5 ${pesapalDiagLoading ? 'animate-spin' : ''}`} />
                      {pesapalDiagLoading ? 'Testing…' : 'Test Pesapal Connection'}
                    </button>
                  </div>

                  {pesapalDiag && (
                    <div
                      className={`mt-3 space-y-1 rounded-xl p-3.5 text-xs ring-1 ${
                        pesapalDiag.tokenOk
                          ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                          : pesapalDiag.configured
                          ? 'bg-rose-50 text-rose-900 ring-rose-200'
                          : 'bg-amber-50 text-amber-900 ring-amber-200'
                      }`}
                    >
                      <p className="font-bold">{pesapalDiag.message}</p>
                      <p className="tabular-nums opacity-90">
                        Host: <strong>{pesapalDiag.host}</strong> · Mode:{' '}
                        <strong className="uppercase">{pesapalDiag.env}</strong> · Secrets loaded:{' '}
                        <strong>{pesapalDiag.configured ? 'Yes' : 'No'}</strong>
                      </p>
                    </div>
                  )}
                </div>

                <div className="mt-5 border-t border-slate-100 pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-bold text-slate-900">Ssentezo Live Connection Test</p>
                      <p className="text-[11px] text-slate-500">
                        Check if your published server can reach Ssentezo and see its exact outbound IP to whitelist.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={diagLoading}
                      onClick={runDiagnostics}
                      className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
                    >
                      <RefreshCw className={`size-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
                      {diagLoading ? 'Testing…' : 'Test Ssentezo Connection'}
                    </button>
                  </div>

                  {diagResult && (
                    <div
                      className={`mt-3 space-y-2 rounded-xl p-3.5 text-xs ring-1 ${
                        diagResult.balanceOk
                          ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                          : 'bg-rose-50 text-rose-900 ring-rose-200'
                      }`}
                    >
                      <p className="font-bold">{diagResult.balanceMessage}</p>
                      <p className="tabular-nums opacity-90">
                        Host: <strong>{diagResult.host}</strong> · Secrets loaded:{' '}
                        <strong>{diagResult.configured ? 'Yes' : 'No'}</strong> · Webhook secret:{' '}
                        <strong>{diagResult.webhookConfigured ? 'Set' : 'Not set'}</strong>
                      </p>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular-nums opacity-90">
                          Server outbound IP:{' '}
                          <strong className="select-all">
                            {diagResult.outboundIp || 'Could not detect'}
                          </strong>
                        </span>
                        {diagResult.outboundIp && (
                          <button
                            type="button"
                            onClick={() => {
                              if (!diagResult.outboundIp) return;
                              void navigator.clipboard
                                .writeText(diagResult.outboundIp)
                                .then(() => {
                                  setCopiedIp(true);
                                  window.setTimeout(() => setCopiedIp(false), 2000);
                                })
                                .catch(() => {});
                            }}
                            className="inline-flex h-7 items-center gap-1 rounded-lg bg-white/80 px-2.5 text-[11px] font-bold text-slate-800 ring-1 ring-slate-200 transition hover:bg-white"
                          >
                            {copiedIp ? (
                              <>
                                <Check className="size-3 text-emerald-600" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="size-3" />
                                Copy IP
                              </>
                            )}
                          </button>
                        )}
                      </div>
                      {!diagResult.balanceOk && /invalid[\s_]*ip/i.test(diagResult.balanceMessage) && (
                        <p className="text-[11px] opacity-90">
                          Your API User and API Key are valid — Ssentezo is only blocking this server&apos;s IP address. Add it to your IP whitelist at wallet.ssentezo.com, or ask Ssentezo support to allow dynamic Cloud Run IPs.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Admin Add/Edit Product Modal */}
      {showProdModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowProdModal(false)}
        >
          <form
            onSubmit={saveProduct}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingProduct ? 'Edit product' : 'Add product (Admin)'}
              </h2>
              <button
                type="button"
                onClick={() => setShowProdModal(false)}
                className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Title *</label>
                <input
                  type="text"
                  value={pTitle}
                  onChange={(e) => setPTitle(e.target.value)}
                  className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                />
                {pErrors.title && <p className="mt-1 text-xs text-rose-600">{pErrors.title}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Shop name</label>
                  <input
                    type="text"
                    value={pShopName}
                    onChange={(e) => setPShopName(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">District</label>
                  <input
                    type="text"
                    value={pDistrict}
                    onChange={(e) => setPDistrict(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={pCat}
                    onChange={(e) => setPCat(e.target.value as CategorySlug)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm outline-none focus:border-brand"
                  >
                    {CATEGORIES.map((c) => (
                      <option key={c.slug} value={c.slug}>
                        {c.emoji} {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Card theme</label>
                  <select
                    value={pTone}
                    onChange={(e) => setPTone(e.target.value as CardTone)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm outline-none focus:border-brand"
                  >
                    {TONE_OPTIONS.map((t) => (
                      <option key={t.value} value={t.value}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <PhotoUploader
                images={pImages}
                onChange={setPImages}
                maxImages={3}
                label="Product photos (gallery or camera)"
                helper="Upload up to 3 photos. First photo is used as the cover."
              />

              <div>
                <span className="block text-xs font-semibold text-slate-700">Fallback icon</span>
                <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
                  {EMOJI_CHOICES.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setPEmoji(em)}
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg border text-lg ${
                        pEmoji === em ? 'border-brand-orange bg-brand-cream' : 'border-slate-200'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Price (UGX) *</label>
                  <input
                    type="number"
                    min={100}
                    value={pPrice}
                    onChange={(e) => setPPrice(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                  {pErrors.priceUgx && <p className="mt-1 text-xs text-rose-600">{pErrors.priceUgx}</p>}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Old price</label>
                  <input
                    type="number"
                    min={0}
                    value={pCompare}
                    onChange={(e) => setPCompare(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Stock qty</label>
                  <input
                    type="number"
                    min={0}
                    value={pStock}
                    onChange={(e) => setPStock(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Min order qty</label>
                  <input
                    type="number"
                    min={1}
                    value={pMoq}
                    onChange={(e) => setPMoq(e.target.value)}
                    className="mt-1 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={pDesc}
                  onChange={(e) => setPDesc(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand"
                />
              </div>

              <div className="flex items-center justify-between text-xs font-medium text-slate-700">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={pWholesale}
                    onChange={(e) => setPWholesale(e.target.checked)}
                    className="h-4 w-4 accent-brand-orange"
                  />
                  Wholesale
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={pActive}
                    onChange={(e) => setPActive(e.target.checked)}
                    className="h-4 w-4 accent-brand"
                  />
                  Live on storefront
                </label>
              </div>
              {pErrors.submit && <p className="text-xs text-rose-600">{pErrors.submit}</p>}
            </div>

            <div className="mt-5 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowProdModal(false)}
                className="h-10 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busyId !== null}
                className="h-10 rounded-xl bg-brand-orange px-5 text-xs font-bold text-white disabled:opacity-60"
              >
                {editingProduct ? 'Save changes' : 'Publish product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1.5 font-display text-xl font-extrabold text-slate-900 tabular-nums">
        {value}
      </p>
      <p className="mt-0.5 text-[11px] text-slate-400">{sub}</p>
    </div>
  );
}
