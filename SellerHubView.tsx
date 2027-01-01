import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertTriangle,
  Bell,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CreditCard,
  Edit3,
  Eye,
  EyeOff,
  HelpCircle,
  Lock,
  Loader2,
  MapPin,
  MessageSquare,
  Minus,
  Package,
  Plus,
  RefreshCw,
  Search,
  Share2,
  ShieldAlert,
  ShoppingBag,
  Smartphone,
  Store,
  Ticket,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_MAP,
  DISPATCH_LABELS,
  EMOJI_CHOICES,
  formatDateShort,
  formatUgx,
  FULFILLMENT_LABELS,
  isSellerSubscribed,
  SUBSCRIPTION_PAY_PHONE,
  SUBSCRIPTION_PAY_PHONE_DISPLAY,
  SUBSCRIPTION_PLAN_MAP,
  SUBSCRIPTION_PLANS,
  TONE_CLASSES,
  TONE_OPTIONS,
} from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sendSellerAlertEmail, sendSubscriptionEmailEvent } from '../lib/emailClient';
import { matchIncomingMomo } from '../lib/momoSync';
import {
  checkPesapalStatus,
  fetchPesapalConfig,
  submitPesapalOrder,
  type PesapalConfig,
} from '../lib/pesapal';
import {
  checkSsentezoStatus,
  fetchSsentezoConfig,
  initiateSsentezoDeposit,
} from '../lib/ssentezo';
import { normalizeVoucherCode, redeemVoucherAtomic } from '../lib/vouchers';
import { VALIDATION_PATTERNS, validateProductForm } from '../lib/validation';
import { PhotoUploader } from './PhotoUploader';
import type {
  CardTone,
  CategorySlug,
  Order,
  OrderStatus,
  PayoutMethod,
  Product,
  SellerProfile,
  SellerStatus,
  SellerSubscription,
  SellerVerification,
  SubscriptionPlan,
} from '../types/marketplace';
import { PageGuideBanner } from './PageGuideBanner';

interface SellerHubViewProps {
  profile: SellerProfile;
  verification: SellerVerification | null;
  myProducts: Product[];
  mySubscriptions: SellerSubscription[];
  sellerOrders: Order[];
  isAdmin: boolean;
  unreadMessages?: number;
  onOpenMessages?: () => void;
  onOpenEmailPrefs?: () => void;
  onEditProfile: (step: number) => void;
  onProductsChanged: () => void;
  onSubscriptionsChanged: () => void;
  onBackToMarket: () => void;
  onOpenGuide?: (role?: 'buyer' | 'seller') => void;
}

const ORDER_STATUS_STYLES: Record<OrderStatus, { label: string; color: string }> = {
  pending: { label: 'Pending', color: 'text-amber-700' },
  confirmed: { label: 'Confirmed', color: 'text-sky-700' },
  dispatched: { label: 'Dispatched', color: 'text-indigo-700' },
  delivered: { label: 'Delivered', color: 'text-emerald-700' },
  cancelled: { label: 'Cancelled', color: 'text-rose-700' },
};

const STATUS_CONFIG: Record<
  SellerStatus,
  { label: string; summary: string; classes: string; icon: typeof Clock }
> = {
  pending: {
    label: 'Pending Verification',
    summary:
      'Your seller registration has been received. Our team is reviewing your shop details. Activate a Daily (UGX 1,000), Weekly (UGX 2,500), or Monthly (UGX 4,500) plan to start listing products.',
    classes: 'bg-amber-50 text-amber-800 ring-amber-200',
    icon: Clock,
  },
  approved: {
    label: 'Verified Seller',
    summary:
      'Your shop is approved and verified on KISAKYE DIGITAL GADGETS. Keep an active subscription to add new products.',
    classes: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
    icon: CheckCircle2,
  },
  needs_info: {
    label: 'Additional Info Needed',
    summary:
      'Please review the admin note below, update your details, and resubmit your shop application.',
    classes: 'bg-orange-50 text-orange-800 ring-orange-200',
    icon: ShieldAlert,
  },
  rejected: {
    label: 'Application Not Approved',
    summary:
      'This registration could not be approved. Review the admin note below for details.',
    classes: 'bg-rose-50 text-rose-800 ring-rose-200',
    icon: ShieldAlert,
  },
};

export function SellerHubView({
  profile,
  verification,
  myProducts,
  mySubscriptions,
  sellerOrders,
  isAdmin: _isAdmin,
  unreadMessages = 0,
  onOpenMessages,
  onOpenEmailPrefs,
  onEditProfile,
  onProductsChanged,
  onSubscriptionsChanged,
  onBackToMarket,
  onOpenGuide,
}: SellerHubViewProps) {
  const [tab, setTab] = useState<'overview' | 'subscription' | 'products' | 'orders'>(() =>
    isSellerSubscribed(profile) ? 'overview' : 'subscription',
  );
  const [showForm, setShowForm] = useState(false);
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [saving, setSaving] = useState(false);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});
  const [prodSearch, setProdSearch] = useState('');
  const [prodFilter, setProdFilter] = useState<'all' | 'active' | 'hidden' | 'low_stock'>('all');
  const [stockBusyId, setStockBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [copiedShop, setCopiedShop] = useState(false);

  // Product form fields
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<CategorySlug>(profile.primaryCategory);
  const [priceUgx, setPriceUgx] = useState('');
  const [compareAtUgx, setCompareAtUgx] = useState('');
  const [wholesale, setWholesale] = useState(profile.sellingMode !== 'retail');
  const [minOrderQty, setMinOrderQty] = useState('1');
  const [stockQty, setStockQty] = useState('10');
  const [emoji, setEmoji] = useState('📦');
  const [tone, setTone] = useState<CardTone>('sky');
  const [images, setImages] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [brandingBusy, setBrandingBusy] = useState(false);

  // Subscription request state
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan>('weekly');
  const [payChannel, setPayChannel] = useState<'manual' | 'voucher' | 'ssentezo' | 'pesapal'>('manual');
  const [momoRefreshing, setMomoRefreshing] = useState(false);
  const [pesapalCfg, setPesapalCfg] = useState<PesapalConfig | null>(null);
  const [pesapalPhone, setPesapalPhone] = useState(verification?.phone || '');
  const [pesapalTrackingId, setPesapalTrackingId] = useState<string | null>(null);
  const [pesapalMerchantRef, setPesapalMerchantRef] = useState<string | null>(null);
  const [pesapalRedirectUrl, setPesapalRedirectUrl] = useState<string | null>(null);
  const [pesapalStatus, setPesapalStatus] = useState<'IDLE' | 'PENDING' | 'SUCCEEDED' | 'FAILED'>('IDLE');
  const [pesapalSavedId, setPesapalSavedId] = useState<string | null>(null);
  const [voucherCode, setVoucherCode] = useState('');
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [ssentezoReady, setSsentezoReady] = useState<boolean | null>(null);
  const [ssentezoPhone, setSsentezoPhone] = useState(verification?.phone || '');
  const [ssentezoTxRef, setSsentezoTxRef] = useState<string | null>(null);
  const [ssentezoStatus, setSsentezoStatus] = useState<'IDLE' | 'PENDING' | 'SUCCEEDED' | 'FAILED'>('IDLE');
  const [ssentezoSavedRef, setSsentezoSavedRef] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<PayoutMethod>('airtel_money');
  const [payerPhone, setPayerPhone] = useState(verification?.phone || '');
  const [paymentRef, setPaymentRef] = useState('');
  const [subError, setSubError] = useState('');
  const [subSubmitting, setSubSubmitting] = useState(false);
  const [subNotice, setSubNotice] = useState('');
  const [copiedPhone, setCopiedPhone] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchPesapalConfig().then((cfg) => {
      if (alive) setPesapalCfg(cfg);
    });
    void fetchSsentezoConfig().then((cfg) => {
      if (alive) setSsentezoReady(cfg.configured);
    });
    return () => {
      alive = false;
    };
  }, []);

  const verifySsentezoRef = async (extRef: string, planId: SubscriptionPlan, phone: string) => {
    try {
      const result = await checkSsentezoStatus(extRef);
      setSubError('');
      setSsentezoStatus(result.status);
      if (result.verified && ssentezoSavedRef !== extRef) {
        setSsentezoSavedRef(extRef);
        const planMeta = SUBSCRIPTION_PLAN_MAP[planId];
        await addDoc(collection(db, 'subscriptions'), {
          ownerId: profile.ownerId,
          sellerShopName: profile.shopName,
          plan: planMeta.id,
          amountUgx: planMeta.amountUgx,
          durationDays: planMeta.durationDays,
          paymentMethod: phone.replace(/\D/g, '').startsWith('25670') || phone.replace(/\D/g, '').startsWith('25675') || phone.replace(/\D/g, '').startsWith('070') || phone.replace(/\D/g, '').startsWith('075')
            ? 'airtel_money'
            : 'mtn_momo',
          payerPhone: phone.trim().slice(0, 20),
          paymentRef: extRef.slice(0, 60),
          status: 'pending',
          reviewNote: '',
          expiresAtMs: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setSubNotice(
          `Ssentezo confirmed ${formatUgx(planMeta.amountUgx)} (Ref: ${extRef}). Sent to admin for final activation.`,
        );
        void sendSubscriptionEmailEvent({
          event: 'payment_confirmed',
          shopName: profile.shopName,
          plan: planMeta.id,
          paymentRef: extRef,
        }).catch(() => {});
        onSubscriptionsChanged();
      } else if (result.status === 'FAILED') {
        setSubError('Payment was declined or cancelled on your phone. Please try again.');
      }
    } catch (error) {
      setSubError(error instanceof Error ? error.message : 'Unable to check Ssentezo status.');
    }
  };

  useEffect(() => {
    if (!ssentezoTxRef || ssentezoStatus !== 'PENDING') return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 45) {
        window.clearInterval(timer);
        setSubNotice(
          'Still waiting on Ssentezo confirmation. If you already approved the Mobile Money PIN on your phone, tap "Check status" below or contact admin with your reference.',
        );
        return;
      }
      void verifySsentezoRef(ssentezoTxRef, selectedPlan, ssentezoPhone);
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ssentezoTxRef, ssentezoStatus, selectedPlan, ssentezoPhone]);

  const handleStartSsentezo = async (e: FormEvent) => {
    e.preventDefault();
    setSubError('');
    setSubNotice('');
    setSsentezoStatus('IDLE');
    setSsentezoTxRef(null);
    setSubSubmitting(true);

    try {
      const res = await initiateSsentezoDeposit({
        plan: selectedPlan,
        msisdn: ssentezoPhone.trim(),
        sellerShopName: profile.shopName,
      });
      setSsentezoTxRef(res.externalReference);
      setSsentezoStatus(res.status);
      setSubNotice(res.message);
      if (res.status === 'SUCCEEDED') {
        await verifySsentezoRef(res.externalReference, selectedPlan, ssentezoPhone);
      }
    } catch (error) {
      setSubError(error instanceof Error ? error.message : 'Could not initiate Ssentezo payment.');
    } finally {
      setSubSubmitting(false);
    }
  };

  const verifyPesapalOrder = async (
    trackingId: string,
    planId: SubscriptionPlan,
    phone: string,
  ) => {
    try {
      const result = await checkPesapalStatus(trackingId);
      setSubError('');
      setPesapalStatus(result.status);
      if (result.verified && pesapalSavedId !== trackingId) {
        setPesapalSavedId(trackingId);
        const planMeta = SUBSCRIPTION_PLAN_MAP[planId];
        const rawRef = result.confirmationCode
          ? `PESAPAL-${result.confirmationCode}`
          : result.merchantReference || `PESAPAL-${trackingId.slice(0, 12)}`;
        const cleanRef = rawRef.replace(/[^A-Za-z0-9_\-\s]/g, '').slice(0, 60) || 'PESAPAL-PAID';
        const pmLower = result.paymentMethod.toLowerCase();
        const inferredMethod: PayoutMethod = pmLower.includes('mtn')
          ? 'mtn_momo'
          : pmLower.includes('airtel')
          ? 'airtel_money'
          : 'airtel_money';
        await addDoc(collection(db, 'subscriptions'), {
          ownerId: profile.ownerId,
          sellerShopName: profile.shopName,
          plan: planMeta.id,
          amountUgx: planMeta.amountUgx,
          durationDays: planMeta.durationDays,
          paymentMethod: inferredMethod,
          payerPhone: phone.trim().slice(0, 20),
          paymentRef: cleanRef,
          status: 'pending',
          reviewNote: '',
          expiresAtMs: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setPesapalRedirectUrl(null);
        setSubNotice(
          `Pesapal confirmed ${formatUgx(planMeta.amountUgx)} (Ref: ${cleanRef}). Recorded for final activation.`,
        );
        void sendSubscriptionEmailEvent({
          event: 'payment_confirmed',
          shopName: profile.shopName,
          plan: planMeta.id,
          paymentRef: cleanRef,
        }).catch(() => {});
        onSubscriptionsChanged();
      } else if (result.status === 'FAILED') {
        setSubError(
          `Pesapal payment was ${result.paymentStatusDescription || 'declined or cancelled'}. Please try again.`,
        );
      }
    } catch (error) {
      setSubError(error instanceof Error ? error.message : 'Unable to check Pesapal status.');
    }
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const trackingId = params.get('OrderTrackingId') || params.get('orderTrackingId');
    if (params.get('pesapal_callback') === '1' && trackingId) {
      setTab('subscription');
      setPayChannel('pesapal');
      setPesapalTrackingId(trackingId);
      setPesapalStatus('PENDING');
      void verifyPesapalOrder(trackingId, selectedPlan, pesapalPhone);
      params.delete('pesapal_callback');
      params.delete('OrderTrackingId');
      params.delete('orderTrackingId');
      params.delete('OrderMerchantReference');
      const cleanQuery = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${cleanQuery ? `?${cleanQuery}` : ''}`,
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!pesapalTrackingId || pesapalStatus !== 'PENDING') return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (attempts > 60) {
        window.clearInterval(timer);
        setSubNotice(
          'Still waiting for Pesapal confirmation. If you already completed payment, tap "Check status" below.',
        );
        return;
      }
      void verifyPesapalOrder(pesapalTrackingId, selectedPlan, pesapalPhone);
    }, 4000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pesapalTrackingId, pesapalStatus, selectedPlan, pesapalPhone]);

  const handleStartPesapal = async (e: FormEvent) => {
    e.preventDefault();
    setSubError('');
    setSubNotice('');
    setPesapalStatus('IDLE');
    setPesapalTrackingId(null);
    setPesapalMerchantRef(null);
    setPesapalRedirectUrl(null);
    setSubSubmitting(true);

    try {
      const res = await submitPesapalOrder({
        plan: selectedPlan,
        phone: pesapalPhone.trim(),
        sellerShopName: profile.shopName,
      });
      setPesapalTrackingId(res.orderTrackingId);
      setPesapalMerchantRef(res.merchantReference);
      setPesapalRedirectUrl(res.redirectUrl);
      setPesapalStatus('PENDING');
      setSubNotice(
        'Complete payment inside the Pesapal checkout below (MTN MoMo, Airtel Money, or card). We verify automatically.',
      );
    } catch (error) {
      setSubError(error instanceof Error ? error.message : 'Could not start Pesapal checkout.');
    } finally {
      setSubSubmitting(false);
    }
  };

  const handleRedeemVoucher = async (e: FormEvent) => {
    e.preventDefault();
    setSubError('');
    setSubNotice('');
    const normalized = normalizeVoucherCode(voucherCode);
    if (!normalized) {
      setSubError('Enter your voucher activation code (e.g. KDG-7X4K-9M2P).');
      return;
    }
    setVoucherBusy(true);
    try {
      const result = await redeemVoucherAtomic({
        rawCode: normalized,
        sellerUid: profile.ownerId,
        sellerShopName: profile.shopName,
      });
      setVoucherCode('');
      setSubNotice(
        `Activated! Your ${SUBSCRIPTION_PLAN_MAP[result.plan]?.label || result.plan} is now active until ${formatDateShort(result.expiresAtMs)}. You can post products immediately.`,
      );
      void sendSubscriptionEmailEvent({
        event: isSellerSubscribed(profile) ? 'renewed' : 'activated',
        shopName: profile.shopName,
        plan: result.plan,
        expiresAtMs: result.expiresAtMs,
        paymentRef: normalized,
      }).catch(() => {});
      onSubscriptionsChanged();
    } catch (error) {
      setSubError(
        error instanceof Error
          ? error.message
          : 'Could not redeem voucher code. Please check the code and try again.',
      );
    } finally {
      setVoucherBusy(false);
    }
  };

  const handleRefreshMomo = async () => {
    setSubError('');
    setSubNotice('');
    setMomoRefreshing(true);
    try {
      const res = await matchIncomingMomo({
        plan: selectedPlan,
        phone: payerPhone.trim(),
      });
      if (res.found && res.txId) {
        setPaymentRef(res.txId);
        if (res.provider) setPayMethod(res.provider);
        if (res.senderPhone && !payerPhone.trim()) {
          setPayerPhone(res.senderPhone.replace(/^256/, '0'));
        }
        setSubNotice(
          `Payment found! Transaction ID ${res.txId} (${formatUgx(res.amountUgx || SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)}) is filled in below — tap "Proceed & Activate" to submit.`,
        );
      } else {
        setSubNotice(
          res.message ||
            'No matching payment synced yet. Wait a moment after sending and tap Refresh again, or enter your SMS Transaction ID below.',
        );
      }
    } catch (error) {
      setSubError(
        error instanceof Error ? error.message : 'Unable to check incoming payments right now.',
      );
    } finally {
      setMomoRefreshing(false);
    }
  };

  const copyPayPhone = async () => {
    try {
      await navigator.clipboard.writeText(SUBSCRIPTION_PAY_PHONE);
      setCopiedPhone(true);
      window.setTimeout(() => setCopiedPhone(false), 2000);
    } catch {
      setCopiedPhone(false);
    }
  };

  const handleShareShop = async () => {
    const url = `${window.location.origin}/?shop=${encodeURIComponent(profile.shopSlug)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedShop(true);
      window.setTimeout(() => setCopiedShop(false), 2200);
    } catch {
      setCopiedShop(false);
    }
  };

  const statusMeta = STATUS_CONFIG[profile.status] || STATUS_CONFIG.pending;
  const StatusIcon = statusMeta.icon;
  const subscribed = isSellerSubscribed(profile);
  const canAddProduct = subscribed;
  const hasPendingSub = mySubscriptions.some((s) => s.status === 'pending');
  const activePlanMeta =
    profile.subscriptionPlan && profile.subscriptionPlan !== 'none'
      ? SUBSCRIPTION_PLAN_MAP[profile.subscriptionPlan]
      : null;

  const storeStats = useMemo(() => {
    const liveCount = myProducts.filter((p) => p.active).length;
    const totalStock = myProducts.reduce((sum, p) => sum + (p.stockQty || 0), 0);
    const lowStockCount = myProducts.filter((p) => (p.stockQty ?? 0) <= 5).length;
    const catalogValueUgx = myProducts.reduce(
      (sum, p) => sum + (p.priceUgx || 0) * (p.stockQty || 0),
      0,
    );
    const msLeft = subscribed ? Math.max(0, (profile.subscriptionExpiresAtMs || 0) - Date.now()) : 0;
    const daysLeft = subscribed ? Math.max(1, Math.ceil(msLeft / 86400000)) : 0;
    const planDays = activePlanMeta?.durationDays ?? 1;
    const progressPct = subscribed ? Math.min(100, Math.max(5, Math.round((daysLeft / planDays) * 100))) : 0;
    const activeOrders = sellerOrders.filter((o) => o.status !== 'cancelled').length;
    const pendingOrders = sellerOrders.filter((o) => o.status === 'pending').length;
    return {
      liveCount,
      totalStock,
      lowStockCount,
      catalogValueUgx,
      daysLeft,
      planDays,
      progressPct,
      activeOrders,
      pendingOrders,
    };
  }, [myProducts, subscribed, profile.subscriptionExpiresAtMs, activePlanMeta, sellerOrders]);

  const filteredMyProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return myProducts.filter((p) => {
      if (prodFilter === 'active' && !p.active) return false;
      if (prodFilter === 'hidden' && p.active) return false;
      if (prodFilter === 'low_stock' && (p.stockQty ?? 0) > 5) return false;
      if (q && !`${p.title} ${p.description} ${p.category}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [myProducts, prodSearch, prodFilter]);

  useEffect(() => {
    if (!canAddProduct && showForm) {
      setShowForm(false);
      setTab('subscription');
    }
  }, [canAddProduct, showForm]);

  const openNewProduct = () => {
    if (!canAddProduct) {
      setTab('subscription');
      return;
    }
    setEditingProduct(null);
    setTitle('');
    setDescription('');
    setCategory(profile.primaryCategory);
    setPriceUgx('');
    setCompareAtUgx('');
    setWholesale(profile.sellingMode !== 'retail');
    setMinOrderQty('1');
    setStockQty('10');
    setEmoji(CATEGORY_MAP[profile.primaryCategory]?.emoji || '📦');
    setTone('sky');
    setImages([]);
    setActive(true);
    setFormErrors({});
    setShowForm(true);
  };

  const openEditProduct = (p: Product) => {
    if (!canAddProduct) {
      setTab('subscription');
      return;
    }
    setEditingProduct(p);
    setTitle(p.title);
    setDescription(p.description);
    setCategory(p.category);
    setPriceUgx(String(p.priceUgx));
    setCompareAtUgx(p.compareAtUgx > 0 ? String(p.compareAtUgx) : '');
    setWholesale(p.wholesale);
    setMinOrderQty(String(p.minOrderQty || 1));
    setStockQty(String(p.stockQty));
    setEmoji(p.emoji);
    setTone(p.tone);
    setImages(p.images || []);
    setActive(p.active);
    setFormErrors({});
    setShowForm(true);
  };

  const handleSaveProduct = async (e: FormEvent) => {
    e.preventDefault();
    if (!canAddProduct) {
      setShowForm(false);
      setTab('subscription');
      setSubError('Activate a seller subscription before adding or editing products.');
      return;
    }
    const errs = validateProductForm({
      title,
      description,
      priceUgx,
      compareAtUgx,
      minOrderQty,
      stockQty,
    });
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    setSaving(true);
    const payload = {
      sellerShopName: profile.shopName,
      title: title.trim(),
      description: description.trim(),
      category,
      priceUgx: Math.round(Number(priceUgx)),
      compareAtUgx: Math.round(Number(compareAtUgx || 0)),
      wholesale,
      minOrderQty: Math.round(Number(minOrderQty || 1)),
      stockQty: Math.round(Number(stockQty || 0)),
      emoji,
      tone,
      images: images.slice(0, 3),
      district: profile.district,
      active,
    };

    try {
      if (editingProduct) {
        await updateDoc(doc(db, 'products', editingProduct.id), {
          ...payload,
          updatedAt: serverTimestamp(),
        });
      } else {
        await addDoc(collection(db, 'products'), {
          ...payload,
          ownerId: profile.ownerId,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      setShowForm(false);
      if (payload.stockQty <= 5) {
        void sendSellerAlertEmail({
          event: 'low_stock',
          shopName: profile.shopName,
          productTitle: payload.title,
          stockQty: payload.stockQty,
        }).catch(() => {});
      }
      onProductsChanged();
    } catch (error) {
      setFormErrors({
        submit:
          'Unable to publish listing. Please confirm your seller subscription is active.',
      });
      handleFirestoreError(
        error,
        editingProduct ? OperationType.UPDATE : OperationType.CREATE,
        editingProduct ? `products/${editingProduct.id}` : 'products',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRequestSubscription = async (e: FormEvent) => {
    e.preventDefault();
    const refTrim = paymentRef.trim();
    if (refTrim.length < 3 || refTrim.length > 60 || !VALIDATION_PATTERNS.paymentRef.test(refTrim)) {
      setSubError('Enter a valid Mobile Money transaction ID or payment reference (3–60 characters).');
      return;
    }
    const planMeta = SUBSCRIPTION_PLAN_MAP[selectedPlan];
    setSubError('');
    setSubNotice('');
    setSubSubmitting(true);

    try {
      await addDoc(collection(db, 'subscriptions'), {
        ownerId: profile.ownerId,
        sellerShopName: profile.shopName,
        plan: planMeta.id,
        amountUgx: planMeta.amountUgx,
        durationDays: planMeta.durationDays,
        paymentMethod: payMethod,
        payerPhone: payerPhone.trim().slice(0, 20),
        paymentRef: refTrim,
        status: 'pending',
        reviewNote: '',
        expiresAtMs: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setPaymentRef('');
      setSubNotice(
        `${planMeta.label} (${formatUgx(planMeta.amountUgx)}) payment reference submitted. Once receipt on ${SUBSCRIPTION_PAY_PHONE} is confirmed, your plan activates automatically on this screen.`,
      );
      onSubscriptionsChanged();
    } catch (error) {
      setSubError('Could not submit subscription request. Please try again.');
      handleFirestoreError(error, OperationType.CREATE, 'subscriptions');
    } finally {
      setSubSubmitting(false);
    }
  };

  const toggleProductActive = async (p: Product) => {
    if (!p.active && !canAddProduct) {
      setTab('subscription');
      setSubError('Activate a seller subscription before publishing products.');
      return;
    }
    try {
      await updateDoc(doc(db, 'products', p.id), {
        active: !p.active,
        updatedAt: serverTimestamp(),
      });
      onProductsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${p.id}`);
    }
  };

  const adjustStock = async (p: Product, delta: number) => {
    if (!canAddProduct) {
      setTab('subscription');
      setSubError('Activate a seller subscription before editing product stock.');
      return;
    }
    const nextQty = Math.min(100000, Math.max(0, (p.stockQty || 0) + delta));
    if (nextQty === p.stockQty) return;
    setStockBusyId(p.id);
    try {
      await updateDoc(doc(db, 'products', p.id), {
        stockQty: nextQty,
        updatedAt: serverTimestamp(),
      });
      if (nextQty <= 5 && (p.stockQty || 0) > 5) {
        void sendSellerAlertEmail({
          event: 'low_stock',
          shopName: profile.shopName,
          productTitle: p.title,
          stockQty: nextQty,
        }).catch(() => {});
      }
      onProductsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `products/${p.id}`);
    } finally {
      setStockBusyId(null);
    }
  };

  const handleDeleteProduct = async (p: Product) => {
    if (confirmDeleteId !== p.id) {
      setConfirmDeleteId(p.id);
      window.setTimeout(() => {
        setConfirmDeleteId((curr) => (curr === p.id ? null : curr));
      }, 3500);
      return;
    }
    setConfirmDeleteId(null);
    try {
      await deleteDoc(doc(db, 'products', p.id));
      onProductsChanged();
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `products/${p.id}`);
    }
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold text-brand-orange">Seller Hub</p>
          <h1 className="mt-0.5 font-display text-2xl font-extrabold text-slate-900 sm:text-3xl">
            {profile.shopName}
          </h1>
          <p className="mt-1 text-xs text-slate-500">
            @{profile.shopSlug} · {CATEGORY_MAP[profile.primaryCategory]?.label} · {profile.district}, {profile.region}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {onOpenMessages && (
            <button
              type="button"
              onClick={onOpenMessages}
              className="relative inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <MessageSquare className="size-3.5 text-brand" />
              Messages
              {unreadMessages > 0 && (
                <span className="rounded-full bg-brand-orange px-1.5 py-0.5 text-[10px] font-bold text-white tabular-nums">
                  {unreadMessages}
                </span>
              )}
            </button>
          )}
          {onOpenEmailPrefs && (
            <button
              type="button"
              onClick={onOpenEmailPrefs}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <Bell className="size-3.5 text-brand" />
              Email alerts
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleShareShop()}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            {copiedShop ? <Check className="size-3.5 text-emerald-600" /> : <Share2 className="size-3.5" />}
            {copiedShop ? 'Link copied' : 'Share shop'}
          </button>
          <button
            type="button"
            onClick={onBackToMarket}
            className="h-10 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            View market
          </button>
          {onOpenGuide && (
            <button
              type="button"
              onClick={() => onOpenGuide('seller')}
              className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
            >
              <HelpCircle className="size-3.5 text-brand-royal" />
              Seller guide
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (canAddProduct) {
                setTab('products');
                openNewProduct();
              } else {
                setTab('subscription');
              }
            }}
            className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark"
          >
            {canAddProduct ? <Plus className="size-4" /> : <Lock className="size-4" />}
            {canAddProduct ? 'Add product' : 'Subscribe first'}
          </button>
        </div>
      </div>

      <PageGuideBanner
        id="seller-hub"
        className="mt-4"
        tone="orange"
        title={`Welcome to your Seller Hub, ${profile.shopName}!`}
        description="This is where you manage your plan, list products, fulfill buyer orders, and reply to messages."
        steps={[
          'Keep an active plan (Daily UGX 1,000 · Weekly UGX 2,500 · Monthly UGX 4,500) under Subscription to post new items.',
          'Upload clear product photos, UGX prices, stock counts & optional wholesale MOQ discounts under Products.',
          'Check Orders and Messages regularly so buyers get fast confirmations and deliveries.',
        ]}
        onOpenFullGuide={onOpenGuide ? () => onOpenGuide('seller') : undefined}
      />

      {/* Verification Status banner */}
      <div className={`mt-5 flex items-start gap-3 rounded-2xl p-4 ring-1 ${statusMeta.classes}`}>
        <StatusIcon className="mt-0.5 size-5 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold">{statusMeta.label}</p>
          <p className="mt-0.5 text-xs leading-relaxed">{statusMeta.summary}</p>
          {profile.reviewNote && (
            <p className="mt-2 rounded-xl bg-white/70 px-3 py-2 text-xs font-medium text-slate-800">
              Admin note: {profile.reviewNote}
            </p>
          )}
          {profile.status === 'needs_info' && (
            <button
              type="button"
              onClick={() => onEditProfile(1)}
              className="mt-2.5 text-xs font-bold underline"
            >
              Update and resubmit application
            </button>
          )}
        </div>
      </div>

      {/* Subscription status quick banner */}
      <div
        className={`mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 ring-1 ${
          subscribed
            ? 'bg-emerald-50/70 text-emerald-900 ring-emerald-200'
            : hasPendingSub
            ? 'bg-amber-50/70 text-amber-900 ring-amber-200'
            : 'bg-brand-cream text-slate-900 ring-orange-200'
        }`}
      >
        <div className="flex items-center gap-3">
          <CreditCard className="size-5 shrink-0 text-brand-orange" />
          <div className="text-xs">
            {subscribed ? (
              <>
                <p className="font-bold">
                  Active Subscription: {activePlanMeta?.label || profile.subscriptionPlan}
                </p>
                <p className="text-slate-600 tabular-nums">
                  Valid until {formatDateShort(profile.subscriptionExpiresAtMs)} · You can add & publish products.
                </p>
              </>
            ) : hasPendingSub ? (
              <>
                <p className="font-bold">Subscription payment awaiting confirmation on {SUBSCRIPTION_PAY_PHONE}</p>
                <p className="text-slate-600">
                  Your plan activates live on this screen automatically as soon as your payment is confirmed — no refresh needed.
                </p>
              </>
            ) : (
              <>
                <p className="font-bold">Seller subscription required before adding products</p>
                <p className="text-slate-600">
                  Choose Daily (UGX 1,000), Weekly (UGX 2,500), or Monthly (UGX 4,500).
                </p>
              </>
            )}
          </div>
        </div>
        {!subscribed && (
          <button
            type="button"
            onClick={() => setTab('subscription')}
            className="h-9 shrink-0 rounded-xl bg-brand px-3.5 text-xs font-bold text-white transition hover:bg-brand-light"
          >
            {hasPendingSub ? 'View status' : 'Choose plan'}
          </button>
        )}
      </div>

      {/* Tabs */}
      <div className="mt-6 flex items-center gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 sm:w-fit">
        <button
          type="button"
          onClick={() => setTab('overview')}
          className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'overview' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Store overview
        </button>
        <button
          type="button"
          onClick={() => setTab('subscription')}
          className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'subscription' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Subscription
        </button>
        <button
          type="button"
          onClick={() => setTab('products')}
          className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'products' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          My products ({myProducts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('orders')}
          className={`shrink-0 rounded-lg px-4 py-2 text-xs font-semibold transition ${
            tab === 'orders' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Orders ({sellerOrders.length})
        </button>
      </div>

      {tab === 'overview' && (
        <div className="mt-5 grid gap-5 sm:grid-cols-2">
          {/* Real KPI Summary */}
          <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <Package className="size-3.5 text-brand" /> Live listings
              </p>
              <p className="mt-1.5 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                {storeStats.liveCount}
                <span className="ml-1 text-xs font-medium text-slate-400">/ {myProducts.length}</span>
              </p>
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <AlertTriangle className={`size-3.5 ${storeStats.lowStockCount > 0 ? 'text-amber-500' : 'text-emerald-500'}`} />
                Total stock
              </p>
              <p className="mt-1.5 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                {storeStats.totalStock}
              </p>
              {storeStats.lowStockCount > 0 && (
                <p className="mt-0.5 text-[10.5px] font-semibold text-amber-700">
                  {storeStats.lowStockCount} low stock (≤5)
                </p>
              )}
            </div>
            <div className="rounded-2xl bg-white p-4 ring-1 ring-slate-200">
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <TrendingUp className="size-3.5 text-brand-orange" /> Catalog value
              </p>
              <p className="mt-1.5 font-display text-lg font-extrabold text-brand tabular-nums">
                {formatUgx(storeStats.catalogValueUgx)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTab('orders')}
              className="rounded-2xl bg-white p-4 text-left ring-1 ring-slate-200 transition hover:ring-brand/40"
            >
              <p className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500">
                <ShoppingBag className="size-3.5 text-indigo-500" /> Shop orders
              </p>
              <p className="mt-1.5 font-display text-xl font-extrabold text-slate-900 tabular-nums">
                {storeStats.activeOrders}
              </p>
              <p className="mt-0.5 text-[10.5px] text-slate-500">
                {storeStats.pendingOrders > 0 ? `${storeStats.pendingOrders} pending` : 'View orders'}
              </p>
            </button>
          </div>

          {subscribed && (
            <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:col-span-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <p className="font-bold text-slate-900">
                  {activePlanMeta?.label || profile.subscriptionPlan} countdown
                </p>
                <p className="font-semibold text-emerald-700 tabular-nums">
                  {storeStats.daysLeft} day{storeStats.daysLeft === 1 ? '' : 's'} remaining · Renews by {formatDateShort(profile.subscriptionExpiresAtMs)}
                </p>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div
                  className="h-full rounded-full bg-emerald-500 transition-all"
                  style={{ width: `${storeStats.progressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:col-span-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Shop logo & cover photo</h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Brand your storefront with a logo and cover banner uploaded from your phone gallery or camera.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <PhotoUploader
                label="Shop logo"
                helper="Square photo works best (1 image)."
                maxImages={1}
                images={profile.logoUrl ? [profile.logoUrl] : []}
                onChange={async (next) => {
                  setBrandingBusy(true);
                  try {
                    await updateDoc(doc(db, 'sellers', profile.ownerId), {
                      logoUrl: next[0] || '',
                      updatedAt: serverTimestamp(),
                    });
                    onProductsChanged();
                  } catch (error) {
                    handleFirestoreError(error, OperationType.UPDATE, `sellers/${profile.ownerId}`);
                  } finally {
                    setBrandingBusy(false);
                  }
                }}
              />
              <PhotoUploader
                label="Shop cover photo"
                helper="Wide photo for your shop banner (1 image)."
                maxImages={1}
                images={profile.coverUrl ? [profile.coverUrl] : []}
                onChange={async (next) => {
                  setBrandingBusy(true);
                  try {
                    await updateDoc(doc(db, 'sellers', profile.ownerId), {
                      coverUrl: next[0] || '',
                      updatedAt: serverTimestamp(),
                    });
                    onProductsChanged();
                  } catch (error) {
                    handleFirestoreError(error, OperationType.UPDATE, `sellers/${profile.ownerId}`);
                  } finally {
                    setBrandingBusy(false);
                  }
                }}
              />
            </div>
            {brandingBusy && <p className="mt-2 text-xs text-brand">Saving shop branding…</p>}
          </div>

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:col-span-2">
            <h2 className="font-display text-sm font-bold text-slate-900">Onboarding progress</h2>
            <ol className="mt-4 grid gap-3 sm:grid-cols-4">
              {[
                { label: 'Google account linked', done: true },
                { label: 'Shop registered', done: true },
                { label: 'Active subscription', done: subscribed, active: hasPendingSub },
                { label: 'Verified storefront live', done: profile.status === 'approved' },
              ].map((step, i) => (
                <li
                  key={i}
                  className={`flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold ${
                    step.done
                      ? 'bg-emerald-50 text-emerald-800'
                      : step.active
                      ? 'bg-amber-50 text-amber-800'
                      : 'bg-slate-50 text-slate-500'
                  }`}
                >
                  <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-white text-[11px] font-bold tabular-nums">
                    {step.done ? '✓' : i + 1}
                  </span>
                  <span>{step.label}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="flex items-center justify-between">
              <h2 className="flex items-center gap-2 font-display text-sm font-bold text-slate-900">
                <Store className="size-4 text-brand" />
                Store profile
              </h2>
              <button
                type="button"
                onClick={() => onEditProfile(2)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <Edit3 className="size-3.5" /> Edit
              </button>
            </div>
            <dl className="mt-3 space-y-2 text-xs text-slate-600">
              <div>
                <dt className="text-slate-400">Seller type & mode</dt>
                <dd className="font-semibold capitalize text-slate-800">
                  {profile.sellerType} · {profile.sellingMode}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Primary category</dt>
                <dd className="font-semibold text-slate-800">
                  {CATEGORY_MAP[profile.primaryCategory]?.emoji}{' '}
                  {CATEGORY_MAP[profile.primaryCategory]?.label}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Location & dispatch</dt>
                <dd className="flex items-center gap-1 font-semibold text-slate-800">
                  <MapPin className="size-3.5 text-brand-orange" />
                  {profile.town}, {profile.district} · {DISPATCH_LABELS[profile.dispatchTime]}
                </dd>
              </div>
              <div>
                <dt className="text-slate-400">Fulfillment</dt>
                <dd className="font-semibold text-slate-800">
                  {profile.fulfillmentOptions.map((o) => FULFILLMENT_LABELS[o].title).join(', ')}
                </dd>
              </div>
            </dl>
          </div>

          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Contact & payouts
              </h2>
              <button
                type="button"
                onClick={() => onEditProfile(4)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
              >
                <Edit3 className="size-3.5" /> Edit
              </button>
            </div>
            {verification ? (
              <dl className="mt-3 space-y-2 text-xs text-slate-600">
                <div>
                  <dt className="text-slate-400">Legal name & phone</dt>
                  <dd className="font-semibold text-slate-800">
                    {verification.legalName} · {verification.phone}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">ID / NIN (optional)</dt>
                  <dd className="font-semibold text-slate-800">
                    {verification.idNumber
                      ? `${verification.idType === 'none' ? 'ID' : verification.idType.replace('_', ' ').toUpperCase()} · ••••${verification.idNumber.slice(-4)}`
                      : 'Not provided (optional)'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Payout method</dt>
                  <dd className="font-semibold text-slate-800">
                    {verification.payoutMethod === 'mtn_momo'
                      ? 'MTN MoMo'
                      : verification.payoutMethod === 'airtel_money'
                      ? 'Airtel Money'
                      : verification.bankName || 'Bank Transfer'}{' '}
                    · ••••{verification.payoutAccount.slice(-4)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-400">Registered account name</dt>
                  <dd className="font-semibold text-slate-800">{verification.payoutName}</dd>
                </div>
              </dl>
            ) : (
              <p className="mt-3 text-xs text-slate-500">Private details loading…</p>
            )}
          </div>
        </div>
      )}

      {tab === 'subscription' && (
        <div className="mt-5 space-y-6">
          {/* 3 Subscription plan cards */}
          <div className="grid gap-3 sm:grid-cols-3">
            {SUBSCRIPTION_PLANS.map((plan) => {
              const selected = selectedPlan === plan.id;
              return (
                <button
                  key={plan.id}
                  type="button"
                  onClick={() => setSelectedPlan(plan.id)}
                  className={`flex flex-col justify-between rounded-2xl border bg-white p-5 text-left transition ${
                    selected
                      ? 'border-brand-orange ring-2 ring-brand-orange/25'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-sm font-bold text-slate-900">
                        {plan.label}
                      </span>
                      {plan.highlight && (
                        <span className="text-[10.5px] font-bold text-brand-orange">Popular</span>
                      )}
                    </div>
                    <p className="mt-2 font-display text-2xl font-extrabold text-brand tabular-nums">
                      {formatUgx(plan.amountUgx)}
                    </p>
                    <p className="text-[11px] font-medium text-slate-500">
                      {plan.durationDays} {plan.durationDays === 1 ? 'day' : 'days'} · {plan.cadence}
                    </p>
                    <p className="mt-2.5 text-xs leading-relaxed text-slate-600">{plan.summary}</p>
                  </div>
                  <p
                    className={`mt-4 text-xs font-bold ${
                      selected ? 'text-brand-orange' : 'text-slate-400'
                    }`}
                  >
                    {selected ? 'Selected plan' : 'Select plan'}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Payment method toggle: Ssentezo instant vs Direct Transfer */}
          <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Pay {SUBSCRIPTION_PLAN_MAP[selectedPlan].label} ·{' '}
                  {formatUgx(SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)}
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Send to {SUBSCRIPTION_PAY_PHONE_DISPLAY} (Airtel Money / MTN MoMo), tap Refresh to load your Transaction ID, then proceed.
                </p>
              </div>
              <div className="flex flex-wrap rounded-xl bg-slate-100 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setPayChannel('manual');
                    setSubError('');
                    setSubNotice('');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    payChannel === 'manual'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Direct ({SUBSCRIPTION_PAY_PHONE})
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayChannel('voucher');
                    setSubError('');
                    setSubNotice('');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    payChannel === 'voucher'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Voucher Code
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPayChannel('ssentezo');
                    setSubError('');
                    setSubNotice('');
                  }}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    payChannel === 'ssentezo'
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600'
                  }`}
                >
                  Ssentezo MoMo
                </button>
                {pesapalCfg?.configured && (
                  <button
                    type="button"
                    onClick={() => {
                      setPayChannel('pesapal');
                      setSubError('');
                      setSubNotice('');
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      payChannel === 'pesapal'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600'
                    }`}
                  >
                    Pesapal (MoMo/Card)
                  </button>
                )}
              </div>
            </div>

            {payChannel === 'pesapal' ? (
              <form onSubmit={handleStartPesapal} className="mt-4 space-y-4">
                {pesapalCfg && !pesapalCfg.configured && (
                  <div className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900 ring-1 ring-amber-200">
                    Pesapal keys are not added yet. Add <strong>PESAPAL_CONSUMER_KEY</strong> and{' '}
                    <strong>PESAPAL_CONSUMER_SECRET</strong> in <strong>Settings → Secrets</strong> to turn on automatic MTN MoMo, Airtel Money &amp; card payments, or switch to{' '}
                    <button
                      type="button"
                      onClick={() => {
                        setPayChannel('manual');
                        setSubError('');
                      }}
                      className="font-bold underline"
                    >
                      Direct ({SUBSCRIPTION_PAY_PHONE})
                    </button>
                    .
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Your phone number (optional for checkout prefill)
                    </label>
                    <input
                      type="tel"
                      value={pesapalPhone}
                      onChange={(e) => setPesapalPhone(e.target.value)}
                      placeholder="e.g. 0772 123 456 or 0755 576 121"
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={subSubmitting || pesapalCfg?.configured === false}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-orange px-5 text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                  >
                    {subSubmitting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <CreditCard className="size-4" />
                    )}
                    {subSubmitting
                      ? 'Opening Pesapal…'
                      : `Pay ${formatUgx(SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)} with Pesapal`}
                  </button>
                </div>

                {pesapalRedirectUrl && pesapalStatus === 'PENDING' && (
                  <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50 px-4 py-2.5 text-xs">
                      <span className="font-semibold text-slate-700">
                        Pesapal Secure Checkout{pesapalCfg?.env === 'sandbox' ? ' (Sandbox)' : ''}
                      </span>
                      <a
                        href={pesapalRedirectUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-bold text-brand underline"
                      >
                        Open in new tab
                      </a>
                    </div>
                    <iframe
                      src={pesapalRedirectUrl}
                      title="Pesapal secure checkout"
                      className="h-[520px] w-full border-0"
                      sandbox="allow-scripts allow-forms allow-same-origin allow-top-navigation-by-user-activation allow-popups"
                    />
                  </div>
                )}

                {pesapalTrackingId && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs ring-1 ${
                      pesapalStatus === 'SUCCEEDED'
                        ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                        : pesapalStatus === 'FAILED'
                        ? 'bg-rose-50 text-rose-900 ring-rose-200'
                        : 'bg-brand/5 text-slate-800 ring-brand/15'
                    }`}
                  >
                    <div>
                      <p className="font-bold">
                        {pesapalStatus === 'SUCCEEDED'
                          ? 'Payment confirmed by Pesapal'
                          : pesapalStatus === 'FAILED'
                          ? 'Payment not completed'
                          : 'Waiting for Pesapal payment confirmation…'}
                      </p>
                      <p className="mt-0.5 tabular-nums opacity-80">
                        Ref: {pesapalMerchantRef || pesapalTrackingId}
                      </p>
                    </div>
                    {pesapalStatus === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() =>
                          void verifyPesapalOrder(pesapalTrackingId, selectedPlan, pesapalPhone)
                        }
                        className="h-9 rounded-xl bg-brand px-3.5 text-xs font-bold text-white"
                      >
                        Check status
                      </button>
                    )}
                  </div>
                )}

                {subError && (
                  <div className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 ring-1 ring-rose-200">
                    {subError}
                  </div>
                )}
                {subNotice && (
                  <div className="rounded-xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
                    {subNotice}
                  </div>
                )}
              </form>
            ) : payChannel === 'voucher' ? (
              <form onSubmit={handleRedeemVoucher} className="mt-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand/5 p-4 ring-1 ring-brand/15">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Instant Activation Code
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Already received a one-time voucher code? Enter it below to activate your subscription immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setPayChannel('manual');
                      setSubError('');
                    }}
                    className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-brand px-3.5 text-xs font-bold text-white transition hover:bg-brand-light"
                  >
                    Pay directly ({SUBSCRIPTION_PAY_PHONE})
                  </button>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Enter your one-time voucher code *
                  </label>
                  <div className="mt-1 grid gap-3 sm:grid-cols-[1fr_auto] sm:items-center">
                    <input
                      type="text"
                      value={voucherCode}
                      onChange={(e) => setVoucherCode(e.target.value.toUpperCase())}
                      placeholder="KDG-7X4K-9M2P"
                      maxLength={13}
                      className="h-11 w-full rounded-xl border border-slate-200 px-3 font-mono text-sm font-bold uppercase tracking-widest outline-none focus:border-brand"
                    />
                    <button
                      type="submit"
                      disabled={voucherBusy}
                      className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-orange px-5 text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                    >
                      {voucherBusy ? (
                        <Loader2 className="size-4 animate-spin" />
                      ) : (
                        <Ticket className="size-4" />
                      )}
                      {voucherBusy ? 'Activating…' : 'Activate Instantly'}
                    </button>
                  </div>
                </div>

                {subError && (
                  <div className="rounded-xl bg-rose-50 px-4 py-3 text-xs font-semibold text-rose-900 ring-1 ring-rose-200">
                    {subError}
                  </div>
                )}
                {subNotice && (
                  <div className="rounded-xl bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
                    {subNotice}
                  </div>
                )}
              </form>
            ) : payChannel === 'ssentezo' ? (
              <form onSubmit={handleStartSsentezo} className="mt-4 space-y-4">
                {ssentezoReady === false && (
                  <div className="rounded-xl bg-amber-50 px-4 py-3 text-xs text-amber-900 ring-1 ring-amber-200">
                    Ssentezo API credentials are not configured yet. Add <strong>SSENTEZO_API_USER</strong> and <strong>SSENTEZO_API_KEY</strong> in Settings → Secrets to turn on automatic PIN prompts, or switch to <strong>Direct ({SUBSCRIPTION_PAY_PHONE})</strong>.
                  </div>
                )}

                <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Your Airtel Money / MTN MoMo number *
                    </label>
                    <input
                      type="tel"
                      value={ssentezoPhone}
                      onChange={(e) => setSsentezoPhone(e.target.value)}
                      placeholder="e.g. 0772 123 456 or 0755 576 121"
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={subSubmitting || ssentezoReady === false}
                    className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-brand-orange px-5 text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                  >
                    {subSubmitting ? (
                      <Loader2 className="size-4 animate-spin" />
                    ) : (
                      <Smartphone className="size-4" />
                    )}
                    {subSubmitting
                      ? 'Sending prompt…'
                      : `Pay ${formatUgx(SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)} with Ssentezo`}
                  </button>
                </div>

                {ssentezoTxRef && (
                  <div
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4 text-xs ring-1 ${
                      ssentezoStatus === 'SUCCEEDED'
                        ? 'bg-emerald-50 text-emerald-900 ring-emerald-200'
                        : ssentezoStatus === 'FAILED'
                        ? 'bg-rose-50 text-rose-900 ring-rose-200'
                        : 'bg-brand/5 text-slate-800 ring-brand/15'
                    }`}
                  >
                    <div>
                      <p className="font-bold">
                        {ssentezoStatus === 'SUCCEEDED'
                          ? 'Payment confirmed by Ssentezo'
                          : ssentezoStatus === 'FAILED'
                          ? 'Payment not completed'
                          : 'Waiting for PIN approval on your phone…'}
                      </p>
                      <p className="mt-0.5 tabular-nums opacity-80">Reference: {ssentezoTxRef}</p>
                    </div>
                    {ssentezoStatus === 'PENDING' && (
                      <button
                        type="button"
                        onClick={() =>
                          void verifySsentezoRef(ssentezoTxRef, selectedPlan, ssentezoPhone)
                        }
                        className="h-9 rounded-xl bg-brand px-3.5 text-xs font-bold text-white"
                      >
                        Check status
                      </button>
                    )}
                  </div>
                )}

                {subError && (
                  <div className="space-y-1.5 rounded-xl bg-rose-50 px-4 py-3 text-xs text-rose-900 ring-1 ring-rose-200">
                    <p className="font-semibold">{subError}</p>
                    <p className="opacity-85">
                      You can switch to{' '}
                      <button
                        type="button"
                        onClick={() => {
                          setPayChannel('manual');
                          setSubError('');
                        }}
                        className="font-bold underline"
                      >
                        Direct ({SUBSCRIPTION_PAY_PHONE})
                      </button>{' '}
                      to subscribe immediately while Ssentezo is being configured.
                    </p>
                  </div>
                )}
                {subNotice && <p className="text-xs font-semibold text-emerald-700">{subNotice}</p>}
              </form>
            ) : (
              <form onSubmit={handleRequestSubscription} className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand/5 p-4 ring-1 ring-brand/15">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                      Send subscription fee to (Airtel Money / MoMo)
                    </p>
                    <p className="mt-0.5 font-display text-2xl font-extrabold tracking-wide text-brand tabular-nums">
                      {SUBSCRIPTION_PAY_PHONE_DISPLAY}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-600 tabular-nums">
                      Amount to send: <strong>{formatUgx(SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)}</strong>
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => void copyPayPhone()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-light"
                    >
                      {copiedPhone ? <Check className="size-4" /> : <Copy className="size-4" />}
                      {copiedPhone ? 'Copied' : 'Copy number'}
                    </button>
                    <button
                      type="button"
                      disabled={momoRefreshing}
                      onClick={() => void handleRefreshMomo()}
                      className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-white px-4 text-xs font-bold text-brand ring-1 ring-brand/25 transition hover:bg-brand/5 disabled:opacity-60"
                    >
                      <RefreshCw className={`size-4 ${momoRefreshing ? 'animate-spin' : ''}`} />
                      {momoRefreshing ? 'Checking…' : 'Refresh payment'}
                    </button>
                  </div>
                </div>

                <p className="mt-3 text-[11px] text-slate-500">
                  After sending <strong>{formatUgx(SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)}</strong> to <strong>{SUBSCRIPTION_PAY_PHONE_DISPLAY}</strong>, tap <strong>Refresh payment</strong> to pull your Transaction ID automatically (when SMS auto-sync is connected), or enter the Transaction ID from your SMS below and tap Proceed.
                </p>

                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Payment method</label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as PayoutMethod)}
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none focus:border-brand"
                    >
                      <option value="airtel_money">Airtel Money</option>
                      <option value="mtn_momo">MTN MoMo</option>
                      <option value="bank_transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Payer phone (optional)</label>
                    <input
                      type="tel"
                      value={payerPhone}
                      onChange={(e) => setPayerPhone(e.target.value)}
                      placeholder="0772 123 456"
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">
                      Transaction ID / Ref *
                    </label>
                    <input
                      type="text"
                      value={paymentRef}
                      onChange={(e) => setPaymentRef(e.target.value)}
                      placeholder="Auto-fills on Refresh or enter ID"
                      className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm uppercase tabular-nums outline-none focus:border-brand"
                    />
                  </div>
                </div>

                {subError && (
                  <div className="mt-3 rounded-xl bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-900 ring-1 ring-rose-200">
                    {subError}
                  </div>
                )}
                {subNotice && (
                  <div className="mt-3 rounded-xl bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200">
                    {subNotice}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={subSubmitting}
                  className="mt-4 h-11 rounded-xl bg-brand-orange px-5 text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                >
                  {subSubmitting
                    ? 'Submitting…'
                    : `Proceed & Activate ${SUBSCRIPTION_PLAN_MAP[selectedPlan].label} (${formatUgx(SUBSCRIPTION_PLAN_MAP[selectedPlan].amountUgx)})`}
                </button>
              </form>
            )}
          </div>

          {/* Subscription history */}
          {mySubscriptions.length > 0 && (
            <div className="rounded-2xl bg-white p-5 ring-1 ring-slate-200">
              <h3 className="font-display text-sm font-bold text-slate-900">
                Payment & subscription history
              </h3>
              <div className="mt-3 divide-y divide-slate-100">
                {mySubscriptions.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs"
                  >
                    <div>
                      <p className="font-bold text-slate-900">
                        {SUBSCRIPTION_PLAN_MAP[sub.plan]?.label || sub.plan} ·{' '}
                        <span className="tabular-nums">{formatUgx(sub.amountUgx)}</span>
                      </p>
                      <p className="text-slate-500 tabular-nums">
                        Ref: {sub.paymentRef} · {sub.paymentMethod.replace('_', ' ')}
                        {sub.expiresAtMs > 0 ? ` · Expires ${formatDateShort(sub.expiresAtMs)}` : ''}
                      </p>
                      {sub.reviewNote && (
                        <p className="mt-0.5 text-slate-600">Note: {sub.reviewNote}</p>
                      )}
                    </div>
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
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'products' && (
        <div className="mt-5">
          {!canAddProduct && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-brand-cream p-4 ring-1 ring-orange-200">
              <div className="flex items-center gap-2.5 text-xs text-slate-800">
                <Lock className="size-4 shrink-0 text-brand-orange" />
                <span>
                  Subscribe to <strong>Daily (UGX 1,000)</strong>, <strong>Weekly (UGX 2,500)</strong>, or <strong>Monthly (UGX 5,000)</strong> to unlock adding products.
                </span>
              </div>
              <button
                type="button"
                onClick={() => setTab('subscription')}
                className="h-9 rounded-xl bg-brand-orange px-3.5 text-xs font-bold text-white"
              >
                Subscribe now
              </button>
            </div>
          )}

          {myProducts.length === 0 ? (
            <div className="rounded-3xl bg-white px-6 py-12 text-center ring-1 ring-slate-200">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
                <Package className="size-6" />
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-slate-900">
                No products listed yet
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                {canAddProduct
                  ? 'Publish your first retail or wholesale item in UGX and reach shoppers across Uganda.'
                  : 'Activate a seller subscription first (from UGX 1,000/day) to add products.'}
              </p>
              <button
                type="button"
                onClick={openNewProduct}
                className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand-orange px-4 text-xs font-bold text-white transition hover:bg-brand-orange-dark"
              >
                {canAddProduct ? <Plus className="size-4" /> : <Lock className="size-4" />}
                {canAddProduct ? 'Add your first product' : 'Choose a subscription plan'}
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative min-w-[200px] max-w-sm flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
                  <input
                    type="search"
                    value={prodSearch}
                    onChange={(e) => setProdSearch(e.target.value)}
                    placeholder="Search your products…"
                    className="h-10 w-full rounded-xl border border-slate-200 bg-white pl-9 pr-3 text-xs outline-none focus:border-brand"
                  />
                </div>
                <div className="flex flex-wrap gap-1 rounded-xl bg-slate-200/60 p-1">
                  {([
                    { id: 'all', label: 'All' },
                    { id: 'active', label: 'Live' },
                    { id: 'hidden', label: 'Hidden' },
                    { id: 'low_stock', label: `Low stock (${storeStats.lowStockCount})` },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setProdFilter(f.id)}
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold transition ${
                        prodFilter === f.id ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              {filteredMyProducts.length === 0 ? (
                <div className="rounded-2xl bg-white p-8 text-center text-xs text-slate-500 ring-1 ring-slate-200">
                  No products match this search or filter.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2">
                  {filteredMyProducts.map((p) => {
                    const isLow = (p.stockQty ?? 0) <= 5;
                    const confirming = confirmDeleteId === p.id;
                    return (
                      <div
                        key={p.id}
                        className="flex items-center gap-3 rounded-2xl bg-white p-3.5 ring-1 ring-slate-200"
                      >
                        <div
                          className={`grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-gradient-to-br ${
                            TONE_CLASSES[p.tone] || TONE_CLASSES.sky
                          } text-3xl`}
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
                          <p className="text-xs font-semibold text-brand tabular-nums">
                            {formatUgx(p.priceUgx)}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                            <span>{p.active ? 'Live' : 'Hidden'}{p.wholesale ? ' · Wholesale' : ''}</span>
                            {isLow && (
                              <span className="font-semibold text-amber-700">Low stock</span>
                            )}
                          </div>
                          <div className="mt-1.5 flex items-center gap-1.5">
                            <span className="text-[10.5px] font-medium text-slate-500">Stock:</span>
                            <button
                              type="button"
                              disabled={!canAddProduct || stockBusyId === p.id || p.stockQty <= 0}
                              onClick={() => void adjustStock(p, -1)}
                              aria-label="Decrease stock"
                              className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                            >
                              <Minus className="size-3" />
                            </button>
                            <span className="min-w-[26px] text-center text-xs font-bold tabular-nums text-slate-800">
                              {p.stockQty}
                            </span>
                            <button
                              type="button"
                              disabled={!canAddProduct || stockBusyId === p.id}
                              onClick={() => void adjustStock(p, 1)}
                              aria-label="Increase stock"
                              className="grid h-6 w-6 place-items-center rounded-md border border-slate-200 text-slate-600 transition hover:bg-slate-50 disabled:opacity-40"
                            >
                              <Plus className="size-3" />
                            </button>
                          </div>
                        </div>
                        <div className="flex shrink-0 flex-col items-end gap-1">
                          <div className="flex items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => toggleProductActive(p)}
                              aria-label={p.active ? 'Hide listing' : 'Publish listing'}
                              className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-brand"
                            >
                              {p.active ? <Eye className="size-4" /> : <EyeOff className="size-4" />}
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditProduct(p)}
                              aria-label="Edit product"
                              className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-brand"
                            >
                              <Edit3 className="size-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p)}
                              aria-label={confirming ? 'Confirm delete product' : 'Delete product'}
                              className={`flex h-8 items-center justify-center rounded-lg transition ${
                                confirming
                                  ? 'bg-rose-600 px-2 text-[10.5px] font-bold text-white'
                                  : 'w-8 text-slate-400 hover:bg-rose-50 hover:text-rose-600'
                              }`}
                            >
                              {confirming ? 'Delete?' : <Trash2 className="size-4" />}
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'orders' && (
        <div className="mt-5 space-y-3">
          {sellerOrders.length === 0 ? (
            <div className="rounded-3xl bg-white px-6 py-12 text-center ring-1 ring-slate-200">
              <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-500">
                <ShoppingBag className="size-6" />
              </div>
              <h3 className="mt-4 font-display text-base font-bold text-slate-900">
                No incoming orders yet
              </h3>
              <p className="mx-auto mt-1 max-w-sm text-xs text-slate-500">
                When customers place orders containing your live products, their delivery details and order status will appear right here.
              </p>
              <button
                type="button"
                onClick={() => void handleShareShop()}
                className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-xl bg-brand px-4 text-xs font-bold text-white transition hover:bg-brand-light"
              >
                <Share2 className="size-4" />
                {copiedShop ? 'Shop link copied!' : 'Share your shop link'}
              </button>
            </div>
          ) : (
            sellerOrders.map((o) => {
              const st = ORDER_STATUS_STYLES[o.status] || ORDER_STATUS_STYLES.pending;
              return (
                <div
                  key={o.id}
                  className="rounded-2xl bg-white p-4 ring-1 ring-slate-200 sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-slate-900">
                        {o.orderNumber} · {o.buyerName}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {o.buyerPhone} · {o.deliveryAddress}
                      </p>
                    </div>
                    <span className={`text-xs font-bold ${st.color}`}>{st.label}</span>
                  </div>
                  <p className="mt-2.5 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700">
                    {o.itemsSummary}
                  </p>
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-brand tabular-nums">
                      Total: {formatUgx(o.totalUgx)}{' '}
                      <span className="font-normal text-slate-500">
                        ({o.paymentMethod === 'mobile_money' ? 'Mobile Money' : 'Cash on Delivery'})
                      </span>
                    </span>
                    <span className="text-[11px] text-slate-400">
                      Status managed by KISAKYE DIGITAL GADGETS admin
                    </span>
                  </div>
                  {o.adminNote && (
                    <p className="mt-2 rounded-xl bg-amber-50 px-3 py-1.5 text-xs font-medium text-amber-900">
                      Note: {o.adminNote}
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {showForm && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 backdrop-blur-xs sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowForm(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-xl sm:rounded-3xl sm:p-6"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingProduct ? 'Edit product' : 'Add new product'}
              </h2>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="grid h-9 w-9 place-items-center rounded-full text-slate-500 hover:bg-slate-100"
              >
                <X className="size-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Product title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. Solar Lantern 20W"
                  className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm outline-none focus:border-brand"
                />
                {formErrors.title && <p className="mt-1 text-xs text-rose-600">{formErrors.title}</p>}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as CategorySlug)}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm outline-none focus:border-brand"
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
                    value={tone}
                    onChange={(e) => setTone(e.target.value as CardTone)}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 bg-white px-2.5 text-sm outline-none focus:border-brand"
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
                images={images}
                onChange={setImages}
                maxImages={3}
                label="Product photos (gallery or camera)"
                helper="Add up to 3 clear photos. The first photo appears as the product cover."
              />

              <div>
                <span className="block text-xs font-semibold text-slate-700">Fallback icon</span>
                <div className="no-scrollbar mt-1.5 flex gap-1.5 overflow-x-auto pb-1">
                  {EMOJI_CHOICES.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setEmoji(em)}
                      className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl border text-xl transition ${
                        emoji === em
                          ? 'border-brand-orange bg-brand-cream'
                          : 'border-slate-200 hover:border-slate-300'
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
                    value={priceUgx}
                    onChange={(e) => setPriceUgx(e.target.value)}
                    placeholder="45000"
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                  {formErrors.priceUgx && (
                    <p className="mt-1 text-xs text-rose-600">{formErrors.priceUgx}</p>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">
                    Old price (optional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={compareAtUgx}
                    onChange={(e) => setCompareAtUgx(e.target.value)}
                    placeholder="55000"
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Stock qty *</label>
                  <input
                    type="number"
                    min={0}
                    value={stockQty}
                    onChange={(e) => setStockQty(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700">Min order qty</label>
                  <input
                    type="number"
                    min={1}
                    value={minOrderQty}
                    onChange={(e) => setMinOrderQty(e.target.value)}
                    className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm tabular-nums outline-none focus:border-brand"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700">Description</label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Condition, dimensions, warranty, bulk pricing…"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-brand"
                />
              </div>

              <div className="flex items-center justify-between gap-4 pt-1 text-xs font-medium text-slate-700">
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={wholesale}
                    onChange={(e) => setWholesale(e.target.checked)}
                    className="h-4 w-4 accent-brand-orange"
                  />
                  Wholesale available
                </label>
                <label className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={active}
                    onChange={(e) => setActive(e.target.checked)}
                    className="h-4 w-4 accent-brand"
                  />
                  Show on storefront
                </label>
              </div>
              {formErrors.submit && (
                <p className="text-xs font-medium text-rose-600">{formErrors.submit}</p>
              )}
            </div>

            <div className="mt-6 flex justify-end gap-2 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="h-11 rounded-xl bg-brand-orange px-5 text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
              >
                {saving ? 'Saving…' : editingProduct ? 'Save changes' : 'Publish listing'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
