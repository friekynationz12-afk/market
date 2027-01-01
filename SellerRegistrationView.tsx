import { useEffect, useState, type ChangeEvent } from 'react';
import type { User } from 'firebase/auth';
import { doc, serverTimestamp, writeBatch } from 'firebase/firestore';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  CreditCard,
  FileCheck2,
  Lock,
  MapPin,
  ShieldCheck,
  Store,
  User as UserIcon,
} from 'lucide-react';
import {
  CATEGORIES,
  CATEGORY_MAP,
  DISPATCH_LABELS,
  FULFILLMENT_LABELS,
  UGANDA_BANKS,
  UGANDA_REGIONS,
} from '../data/catalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { sendWelcomeEmail } from '../lib/emailClient';
import { normalizeUgPhone, slugifyShopName, validateStep } from '../lib/validation';
import { PageGuideBanner } from './PageGuideBanner';
import type {
  CategorySlug,
  DispatchTime,
  FulfillmentOption,
  IdDocumentType,
  PayoutMethod,
  SellerDraft,
  SellerProfile,
  SellerType,
  SellerVerification,
  SellingMode,
  UgandaRegion,
} from '../types/marketplace';

const DRAFT_KEY = 'kisakye_seller_draft_v1';

const STEP_META = [
  { num: 1, label: 'Identity', icon: UserIcon },
  { num: 2, label: 'Shop', icon: Store },
  { num: 3, label: 'Delivery', icon: MapPin },
  { num: 4, label: 'Verification', icon: CreditCard },
  { num: 5, label: 'Review', icon: FileCheck2 },
];

function createEmptyDraft(user: User | null): SellerDraft {
  return {
    step: 1,
    legalName: user?.displayName || '',
    phone: '',
    whatsapp: '',
    sellerType: 'business',
    shopName: '',
    shopSlug: '',
    description: '',
    sellingMode: 'both',
    primaryCategory: 'electronics',
    secondaryCategories: [],
    businessRegNo: '',
    physicalAddress: '',
    region: 'Central',
    district: 'Kampala',
    town: '',
    fulfillmentOptions: ['pickup', 'kisakye_courier'],
    dispatchTime: '1_2_days',
    nationwideDelivery: true,
    idType: 'none',
    idNumber: '',
    idDocumentLabel: '',
    payoutMethod: 'mtn_momo',
    payoutAccount: '',
    payoutName: user?.displayName || '',
    bankName: UGANDA_BANKS[0],
    agreedToTerms: false,
  };
}

interface SellerRegistrationViewProps {
  user: User | null;
  authReady: boolean;
  onSignIn: () => Promise<void>;
  existingProfile: SellerProfile | null;
  existingVerification: SellerVerification | null;
  initialStep?: number;
  onBack: () => void;
  onSubmitted: (profile: SellerProfile, verification: SellerVerification) => void;
  onOpenGuide?: (role?: 'buyer' | 'seller') => void;
}

export function SellerRegistrationView({
  user,
  authReady,
  onSignIn,
  existingProfile,
  existingVerification,
  initialStep = 1,
  onBack,
  onSubmitted,
  onOpenGuide,
}: SellerRegistrationViewProps) {
  const isEditing = Boolean(existingProfile && existingVerification);
  const [slugTouched, setSlugTouched] = useState(isEditing);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitError, setSubmitError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [draft, setDraft] = useState<SellerDraft>(() => {
    if (existingProfile && existingVerification) {
      return {
        step: initialStep,
        legalName: existingVerification.legalName,
        phone: existingVerification.phone,
        whatsapp: existingVerification.whatsapp,
        sellerType: existingProfile.sellerType,
        shopName: existingProfile.shopName,
        shopSlug: existingProfile.shopSlug,
        description: existingProfile.description,
        sellingMode: existingProfile.sellingMode,
        primaryCategory: existingProfile.primaryCategory,
        secondaryCategories: existingProfile.secondaryCategories,
        businessRegNo: existingVerification.businessRegNo,
        physicalAddress: existingVerification.physicalAddress,
        region: existingProfile.region,
        district: existingProfile.district,
        town: existingProfile.town,
        fulfillmentOptions: existingProfile.fulfillmentOptions,
        dispatchTime: existingProfile.dispatchTime,
        nationwideDelivery: existingProfile.nationwideDelivery,
        idType: existingVerification.idType,
        idNumber: existingVerification.idNumber,
        idDocumentLabel: existingVerification.idDocumentLabel,
        payoutMethod: existingVerification.payoutMethod,
        payoutAccount: existingVerification.payoutAccount,
        payoutName: existingVerification.payoutName,
        bankName: existingVerification.bankName || UGANDA_BANKS[0],
        agreedToTerms: existingVerification.agreedToTerms,
      };
    }

    try {
      const saved = localStorage.getItem(DRAFT_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<SellerDraft>;
        return {
          ...createEmptyDraft(user),
          ...parsed,
          step: Math.min(5, Math.max(1, Number(parsed.step) || 1)),
        };
      }
    } catch {
      // Ignore malformed draft
    }
    return createEmptyDraft(user);
  });

  useEffect(() => {
    if (user?.displayName && !draft.legalName && !isEditing) {
      setDraft((prev) => ({
        ...prev,
        legalName: user.displayName || prev.legalName,
        payoutName: prev.payoutName || user.displayName || '',
      }));
    }
  }, [user, draft.legalName, isEditing]);

  useEffect(() => {
    if (isEditing) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
    } catch {
      // Ignore storage quota issues
    }
  }, [draft, isEditing]);

  const update = <K extends keyof SellerDraft>(key: K, value: SellerDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const handleShopNameChange = (value: string) => {
    setDraft((prev) => ({
      ...prev,
      shopName: value,
      shopSlug: slugTouched ? prev.shopSlug : slugifyShopName(value),
    }));
    if (errors.shopName || errors.shopSlug) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.shopName;
        delete next.shopSlug;
        return next;
      });
    }
  };

  const toggleSecondaryCategory = (slug: CategorySlug) => {
    if (slug === draft.primaryCategory) return;
    setDraft((prev) => {
      const exists = prev.secondaryCategories.includes(slug);
      if (exists) {
        return {
          ...prev,
          secondaryCategories: prev.secondaryCategories.filter((c) => c !== slug),
        };
      }
      if (prev.secondaryCategories.length >= 4) return prev;
      return {
        ...prev,
        secondaryCategories: [...prev.secondaryCategories, slug],
      };
    });
  };

  const toggleFulfillment = (opt: FulfillmentOption) => {
    setDraft((prev) => {
      const exists = prev.fulfillmentOptions.includes(opt);
      const next = exists
        ? prev.fulfillmentOptions.filter((o) => o !== opt)
        : [...prev.fulfillmentOptions, opt];
      return { ...prev, fulfillmentOptions: next };
    });
    if (errors.fulfillmentOptions) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next.fulfillmentOptions;
        return next;
      });
    }
  };

  const handleIdFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      update('idDocumentLabel', file.name.slice(0, 120));
    }
  };

  const goNext = () => {
    const stepErrors = validateStep(draft.step, draft);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    setSubmitError('');
    setDraft((prev) => ({ ...prev, step: Math.min(5, prev.step + 1) }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const goBack = () => {
    setErrors({});
    setSubmitError('');
    setDraft((prev) => ({ ...prev, step: Math.max(1, prev.step - 1) }));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const saveDraftNow = () => {
    if (isEditing) return;
    try {
      localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
      setDraftSavedAt(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch {
      // Ignore storage error
    }
  };

  const handleGoogleSignIn = async () => {
    setSigningIn(true);
    setSubmitError('');
    try {
      await onSignIn();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Sign-in was cancelled. Please try again.');
    } finally {
      setSigningIn(false);
    }
  };

  const handleSubmit = async () => {
    if (!user) {
      setSubmitError('Please sign in with Google before submitting your seller application.');
      return;
    }
    if (!user.emailVerified) {
      setSubmitError('Your Google email must be verified to register a seller shop.');
      return;
    }

    const allErrors = validateStep(5, draft);
    if (Object.keys(allErrors).length > 0) {
      setErrors(allErrors);
      setSubmitError('Please fix the highlighted fields before submitting.');
      return;
    }

    setSubmitting(true);
    setSubmitError('');

    const uid = user.uid;
    const normalizedPhone = normalizeUgPhone(draft.phone);
    const cleanWhatsapp = draft.whatsapp.trim() ? normalizeUgPhone(draft.whatsapp) : '';
    const nextStatus =
      isEditing && existingProfile
        ? existingProfile.status === 'needs_info'
          ? 'pending'
          : existingProfile.status
        : 'pending';

    const sellerDocData = {
      ownerId: uid,
      shopName: draft.shopName.trim(),
      shopSlug: draft.shopSlug.trim().toLowerCase(),
      description: draft.description.trim(),
      sellerType: draft.sellerType,
      sellingMode: draft.sellingMode,
      primaryCategory: draft.primaryCategory,
      secondaryCategories: draft.secondaryCategories.slice(0, 4),
      region: draft.region,
      district: draft.district.trim(),
      town: draft.town.trim(),
      fulfillmentOptions: draft.fulfillmentOptions.slice(0, 3),
      dispatchTime: draft.dispatchTime,
      nationwideDelivery: draft.nationwideDelivery,
      status: nextStatus,
      reviewNote: existingProfile?.reviewNote || '',
      subscriptionPlan: existingProfile?.subscriptionPlan || 'none',
      subscriptionStatus: existingProfile?.subscriptionStatus || 'none',
      subscriptionExpiresAtMs: existingProfile?.subscriptionExpiresAtMs || 0,
      createdAt: existingProfile?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const verificationDocData = {
      ownerId: uid,
      legalName: draft.legalName.trim(),
      phone: normalizedPhone,
      whatsapp: cleanWhatsapp,
      email: (existingVerification?.email || user.email || '').trim(),
      businessRegNo: draft.businessRegNo.trim(),
      physicalAddress: draft.physicalAddress.trim(),
      idType: draft.idNumber.trim() ? (draft.idType === 'none' ? 'national_id' : draft.idType) : draft.idType,
      idNumber: draft.idNumber.trim().toUpperCase(),
      idDocumentLabel: draft.idDocumentLabel.trim(),
      payoutMethod: draft.payoutMethod,
      payoutAccount: draft.payoutAccount.trim(),
      payoutName: draft.payoutName.trim(),
      bankName: draft.payoutMethod === 'bank_transfer' ? draft.bankName.trim() : '',
      agreedToTerms: existingVerification?.agreedToTerms ?? draft.agreedToTerms,
      submittedAt: existingVerification?.submittedAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const sellerRef = doc(db, 'sellers', uid);
    const verificationRef = doc(db, 'sellers', uid, 'private', 'verification');

    try {
      const batch = writeBatch(db);
      if (isEditing && existingProfile && existingVerification) {
        const sellerPatch: Record<string, unknown> = {
          shopName: sellerDocData.shopName,
          shopSlug: sellerDocData.shopSlug,
          description: sellerDocData.description,
          sellerType: sellerDocData.sellerType,
          sellingMode: sellerDocData.sellingMode,
          primaryCategory: sellerDocData.primaryCategory,
          secondaryCategories: sellerDocData.secondaryCategories,
          region: sellerDocData.region,
          district: sellerDocData.district,
          town: sellerDocData.town,
          fulfillmentOptions: sellerDocData.fulfillmentOptions,
          dispatchTime: sellerDocData.dispatchTime,
          nationwideDelivery: sellerDocData.nationwideDelivery,
          updatedAt: serverTimestamp(),
        };
        if (existingProfile.status === 'needs_info') {
          sellerPatch.status = 'pending';
        }
        batch.update(sellerRef, sellerPatch);

        batch.update(verificationRef, {
          legalName: verificationDocData.legalName,
          phone: verificationDocData.phone,
          whatsapp: verificationDocData.whatsapp,
          businessRegNo: verificationDocData.businessRegNo,
          physicalAddress: verificationDocData.physicalAddress,
          idType: verificationDocData.idType,
          idNumber: verificationDocData.idNumber,
          idDocumentLabel: verificationDocData.idDocumentLabel,
          payoutMethod: verificationDocData.payoutMethod,
          payoutAccount: verificationDocData.payoutAccount,
          payoutName: verificationDocData.payoutName,
          bankName: verificationDocData.bankName,
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(sellerRef, sellerDocData);
        batch.set(verificationRef, verificationDocData);
      }

      await batch.commit();
      if (!isEditing) {
        localStorage.removeItem(DRAFT_KEY);
        void sendWelcomeEmail({
          role: 'seller',
          name: draft.legalName.trim(),
          shopName: draft.shopName.trim(),
        }).catch(() => {});
      }
      onSubmitted(sellerDocData as SellerProfile, verificationDocData as SellerVerification);
    } catch (error) {
      setSubmitError('Could not save your registration. Please check your entries and try again.');
      handleFirestoreError(error, OperationType.WRITE, `sellers/${uid}`);
    } finally {
      setSubmitting(false);
    }
  };

  if (!authReady) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center text-sm text-slate-500">
        Loading seller registration…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl px-2 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-brand"
        >
          <ArrowLeft className="size-4" />
          <span>{isEditing ? 'Back to Seller Hub' : 'Back'}</span>
        </button>

        {!isEditing && (
          <button
            type="button"
            onClick={saveDraftNow}
            className="text-xs font-semibold text-brand hover:underline"
          >
            {draftSavedAt ? `Draft saved ${draftSavedAt}` : 'Save draft'}
          </button>
        )}
      </div>

      <div className="mt-4">
        <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 sm:text-3xl">
          {isEditing ? 'Update your seller profile' : 'Complete seller registration'}
        </h1>
        <p className="mt-1.5 text-sm text-slate-600">
          {isEditing
            ? 'Keep your shop details, delivery coverage, and Mobile Money payout info up to date.'
            : 'Open your verified shop on KISAKYE DIGITAL GADGETS and start selling retail or wholesale across Uganda.'}
        </p>
      </div>

      {!isEditing && (
        <PageGuideBanner
          id="seller-register"
          className="mt-4"
          tone="orange"
          title="Welcome, future seller! How registration works"
          description="Your progress auto-saves as a draft so you can complete all 5 steps at your own pace. Your ID and payout details stay private and encrypted."
          steps={[
            'Fill in Identity, Shop details, Delivery coverage & Payout number (MTN MoMo, Airtel Money, or bank).',
            'Submit once — our team verifies your shop and emails you confirmation.',
            'Activate Daily (UGX 1,000), Weekly (UGX 2,500), or Monthly (UGX 4,500) to list products immediately.',
          ]}
          onOpenFullGuide={onOpenGuide ? () => onOpenGuide('seller') : undefined}
        />
      )}

      {/* Sign-in gate */}
      {!user ? (
        <div className="mt-6 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-200 sm:p-8">
          <div className="mx-auto max-w-md text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand/10 text-brand">
              <Store className="size-7" />
            </div>
            <h2 className="mt-4 font-display text-xl font-bold text-slate-900">
              Sign in to link your shop
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Connect your Google account so your seller application, ID verification, and payouts stay securely linked to you.
            </p>
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={signingIn}
              className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand px-5 text-sm font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
            >
              {signingIn ? 'Opening Google Sign-In…' : 'Continue with Google'}
            </button>
            {submitError && (
              <p className="mt-3 text-xs font-medium text-rose-600" role="alert">
                {submitError}
              </p>
            )}
            <div className="mt-6 flex items-center justify-center gap-4 border-t border-slate-100 pt-5 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="size-3.5 text-emerald-600" />
                Verified shops
              </span>
              <span className="inline-flex items-center gap-1">
                <Lock className="size-3.5 text-brand" />
                Private KYC storage
              </span>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Progress stepper */}
          <div className="mt-6 overflow-x-auto pb-1">
            <ol className="flex min-w-[460px] items-center justify-between gap-2 rounded-2xl bg-white p-3 ring-1 ring-slate-200/90">
              {STEP_META.map((s, idx) => {
                const active = draft.step === s.num;
                const done = draft.step > s.num;
                const Icon = s.icon;
                return (
                  <li key={s.num} className="flex flex-1 items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (done || isEditing) {
                          setErrors({});
                          update('step', s.num);
                        }
                      }}
                      className={`flex items-center gap-2 rounded-xl px-2.5 py-2 text-left transition ${
                        active
                          ? 'bg-brand text-white'
                          : done
                          ? 'text-brand hover:bg-slate-50'
                          : 'text-slate-400'
                      }`}
                    >
                      <span
                        className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-xs font-bold ${
                          active
                            ? 'bg-brand-orange text-white'
                            : done
                            ? 'bg-emerald-100 text-emerald-700'
                            : 'bg-slate-100 text-slate-500'
                        }`}
                      >
                        {done ? <Check className="size-3.5" strokeWidth={2.8} /> : <Icon className="size-3.5" />}
                      </span>
                      <span className="whitespace-nowrap text-xs font-semibold">{s.label}</span>
                    </button>
                    {idx < STEP_META.length - 1 && (
                      <span className="h-px flex-1 bg-slate-200" aria-hidden="true" />
                    )}
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Step content card */}
          <div className="mt-5 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200 sm:p-7">
            {draft.step === 1 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    1. Seller identity & contact
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Your legal name and phone number are stored privately for verification and order alerts.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <label htmlFor="legalName" className="block text-xs font-semibold text-slate-700">
                      Full legal name (as on ID) *
                    </label>
                    <input
                      id="legalName"
                      type="text"
                      value={draft.legalName}
                      onChange={(e) => update('legalName', e.target.value)}
                      placeholder="e.g. Sarah Nakato"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.legalName && <p className="mt-1 text-xs text-rose-600">{errors.legalName}</p>}
                  </div>

                  <div>
                    <label htmlFor="sellerEmail" className="block text-xs font-semibold text-slate-700">
                      Account email (verified)
                    </label>
                    <input
                      id="sellerEmail"
                      type="email"
                      value={user.email || ''}
                      readOnly
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 text-sm text-slate-500"
                    />
                  </div>

                  <div>
                    <label htmlFor="phone" className="block text-xs font-semibold text-slate-700">
                      Primary mobile number (Uganda) *
                    </label>
                    <input
                      id="phone"
                      type="tel"
                      value={draft.phone}
                      onChange={(e) => update('phone', e.target.value)}
                      placeholder="0772 123 456 or +256772123456"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm tabular-nums outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.phone && <p className="mt-1 text-xs text-rose-600">{errors.phone}</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="whatsapp" className="block text-xs font-semibold text-slate-700">
                      WhatsApp order number (optional)
                    </label>
                    <input
                      id="whatsapp"
                      type="tel"
                      value={draft.whatsapp}
                      onChange={(e) => update('whatsapp', e.target.value)}
                      placeholder="Leave blank if same as primary mobile"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm tabular-nums outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700">Account type *</span>
                  <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        { id: 'individual', title: 'Individual', desc: 'Independent seller or artisan' },
                        { id: 'business', title: 'Registered Shop', desc: 'Physical store or brand' },
                        { id: 'wholesaler', title: 'Wholesaler', desc: 'Bulk Kikuubo or farm supplier' },
                      ] as { id: SellerType; title: string; desc: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => update('sellerType', opt.id)}
                        className={`rounded-2xl border p-3.5 text-left transition ${
                          draft.sellerType === opt.id
                            ? 'border-brand bg-brand/5 ring-1 ring-brand'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <p className="text-sm font-bold text-slate-900">{opt.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {draft.step === 2 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    2. Shop & business details
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Choose how buyers will see your storefront across KISAKYE DIGITAL GADGETS.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="shopName" className="block text-xs font-semibold text-slate-700">
                      Shop name *
                    </label>
                    <input
                      id="shopName"
                      type="text"
                      value={draft.shopName}
                      onChange={(e) => handleShopNameChange(e.target.value)}
                      placeholder="e.g. Kampala Tech Hub"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.shopName && <p className="mt-1 text-xs text-rose-600">{errors.shopName}</p>}
                  </div>

                  <div>
                    <label htmlFor="shopSlug" className="block text-xs font-semibold text-slate-700">
                      Store handle *
                    </label>
                    <input
                      id="shopSlug"
                      type="text"
                      value={draft.shopSlug}
                      onChange={(e) => {
                        setSlugTouched(true);
                        update('shopSlug', e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''));
                      }}
                      placeholder="kampala-tech-hub"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    <p className="mt-1 text-[11px] text-slate-400">
                      kisakyemarket.online/shop/{draft.shopSlug || 'your-store'}
                    </p>
                    {errors.shopSlug && <p className="mt-1 text-xs text-rose-600">{errors.shopSlug}</p>}
                  </div>

                  <div>
                    <label htmlFor="primaryCategory" className="block text-xs font-semibold text-slate-700">
                      Primary category *
                    </label>
                    <select
                      id="primaryCategory"
                      value={draft.primaryCategory}
                      onChange={(e) => {
                        const val = e.target.value as CategorySlug;
                        setDraft((prev) => ({
                          ...prev,
                          primaryCategory: val,
                          secondaryCategories: prev.secondaryCategories.filter((c) => c !== val),
                        }));
                      }}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      {CATEGORIES.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.emoji} {c.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="sellingMode" className="block text-xs font-semibold text-slate-700">
                      Selling mode *
                    </label>
                    <select
                      id="sellingMode"
                      value={draft.sellingMode}
                      onChange={(e) => update('sellingMode', e.target.value as SellingMode)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      <option value="retail">Retail (single units)</option>
                      <option value="wholesale">Wholesale (bulk orders)</option>
                      <option value="both">Both retail & wholesale</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <span className="block text-xs font-semibold text-slate-700">
                      Additional categories (optional, up to 4)
                    </span>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {CATEGORIES.filter((c) => c.slug !== draft.primaryCategory).map((c) => {
                        const selected = draft.secondaryCategories.includes(c.slug);
                        return (
                          <button
                            key={c.slug}
                            type="button"
                            onClick={() => toggleSecondaryCategory(c.slug)}
                            className={`rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                              selected
                                ? 'border-brand bg-brand text-white'
                                : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300'
                            }`}
                          >
                            {c.emoji} {c.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="description" className="block text-xs font-semibold text-slate-700">
                      Shop description
                    </label>
                    <textarea
                      id="description"
                      rows={3}
                      maxLength={500}
                      value={draft.description}
                      onChange={(e) => update('description', e.target.value)}
                      placeholder="Tell buyers what you specialize in, warranties, or bulk discounts…"
                      className="mt-1.5 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    <p className="mt-1 text-right text-[11px] text-slate-400 tabular-nums">
                      {draft.description.length}/500
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="physicalAddress" className="block text-xs font-semibold text-slate-700">
                      Physical shop / arcade address * <span className="font-normal text-slate-400">(kept private)</span>
                    </label>
                    <input
                      id="physicalAddress"
                      type="text"
                      value={draft.physicalAddress}
                      onChange={(e) => update('physicalAddress', e.target.value)}
                      placeholder="e.g. Gazaland Arcade, Level 2, Shop B14, Kampala"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.physicalAddress && (
                      <p className="mt-1 text-xs text-rose-600">{errors.physicalAddress}</p>
                    )}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="businessRegNo" className="block text-xs font-semibold text-slate-700">
                      URSB registration or URA TIN number (optional)
                    </label>
                    <input
                      id="businessRegNo"
                      type="text"
                      value={draft.businessRegNo}
                      onChange={(e) => update('businessRegNo', e.target.value)}
                      placeholder="Helps speed up Verified Seller approval"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                  </div>
                </div>
              </div>
            )}

            {draft.step === 3 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    3. Location & delivery coverage
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Let buyers know where orders ship from and how quickly you dispatch.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="region" className="block text-xs font-semibold text-slate-700">
                      Region *
                    </label>
                    <select
                      id="region"
                      value={draft.region}
                      onChange={(e) => {
                        const region = e.target.value as UgandaRegion;
                        setDraft((prev) => ({
                          ...prev,
                          region,
                          district: UGANDA_REGIONS[region][0],
                        }));
                      }}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      {(Object.keys(UGANDA_REGIONS) as UgandaRegion[]).map((r) => (
                        <option key={r} value={r}>
                          {r} Region
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label htmlFor="district" className="block text-xs font-semibold text-slate-700">
                      District *
                    </label>
                    <select
                      id="district"
                      value={draft.district}
                      onChange={(e) => update('district', e.target.value)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      {UGANDA_REGIONS[draft.region].map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                    {errors.district && <p className="mt-1 text-xs text-rose-600">{errors.district}</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="town" className="block text-xs font-semibold text-slate-700">
                      Town, division, or trading center *
                    </label>
                    <input
                      id="town"
                      type="text"
                      value={draft.town}
                      onChange={(e) => update('town', e.target.value)}
                      placeholder="e.g. Nakawa, Kikuubo, Ntinda, Kira…"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.town && <p className="mt-1 text-xs text-rose-600">{errors.town}</p>}
                  </div>
                </div>

                <div>
                  <span className="block text-xs font-semibold text-slate-700">
                    How will buyers receive orders? *
                  </span>
                  <div className="mt-2 space-y-2.5">
                    {(Object.keys(FULFILLMENT_LABELS) as FulfillmentOption[]).map((opt) => {
                      const checked = draft.fulfillmentOptions.includes(opt);
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => toggleFulfillment(opt)}
                          className={`flex w-full items-start gap-3 rounded-2xl border p-3.5 text-left transition ${
                            checked
                              ? 'border-brand bg-brand/5 ring-1 ring-brand'
                              : 'border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <span
                            className={`mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-md border ${
                              checked
                                ? 'border-brand bg-brand text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {checked && <Check className="size-3.5" strokeWidth={3} />}
                          </span>
                          <span>
                            <span className="block text-sm font-semibold text-slate-900">
                              {FULFILLMENT_LABELS[opt].title}
                            </span>
                            <span className="mt-0.5 block text-xs text-slate-500">
                              {FULFILLMENT_LABELS[opt].subtitle}
                            </span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  {errors.fulfillmentOptions && (
                    <p className="mt-1 text-xs text-rose-600">{errors.fulfillmentOptions}</p>
                  )}
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="dispatchTime" className="block text-xs font-semibold text-slate-700">
                      Typical dispatch time *
                    </label>
                    <select
                      id="dispatchTime"
                      value={draft.dispatchTime}
                      onChange={(e) => update('dispatchTime', e.target.value as DispatchTime)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      {(Object.keys(DISPATCH_LABELS) as DispatchTime[]).map((k) => (
                        <option key={k} value={k}>
                          {DISPATCH_LABELS[k]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-end">
                    <label className="flex h-11 w-full cursor-pointer items-center justify-between rounded-xl border border-slate-200 px-3.5 text-sm font-medium text-slate-800">
                      <span>Ship nationwide across Uganda</span>
                      <input
                        type="checkbox"
                        checked={draft.nationwideDelivery}
                        onChange={(e) => update('nationwideDelivery', e.target.checked)}
                        className="h-4 w-4 accent-brand-orange"
                      />
                    </label>
                  </div>
                </div>
              </div>
            )}

            {draft.step === 4 && (
              <div className="space-y-5">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    4. Identity verification & payouts
                  </h2>
                  <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500">
                    <Lock className="size-3.5 text-brand" />
                    Encrypted and isolated strictly to you and the KISAKYE DIGITAL GADGETS verification team.
                  </p>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="idType" className="block text-xs font-semibold text-slate-700">
                      ID document type <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <select
                      id="idType"
                      value={draft.idType}
                      onChange={(e) => update('idType', e.target.value as IdDocumentType)}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    >
                      <option value="none">Skip for now (add later)</option>
                      <option value="national_id">Uganda National ID (NIN)</option>
                      <option value="passport">Passport</option>
                      <option value="driving_permit">Driving Permit</option>
                    </select>
                  </div>

                  <div>
                    <label htmlFor="idNumber" className="block text-xs font-semibold text-slate-700">
                      ID / NIN number <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="idNumber"
                      type="text"
                      value={draft.idNumber}
                      onChange={(e) => update('idNumber', e.target.value.toUpperCase())}
                      placeholder="Optional — leave blank if skipping"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm uppercase tabular-nums outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.idNumber && <p className="mt-1 text-xs text-rose-600">{errors.idNumber}</p>}
                  </div>

                  <div className="sm:col-span-2">
                    <label htmlFor="idFile" className="block text-xs font-semibold text-slate-700">
                      ID document reference <span className="font-normal text-slate-400">(optional)</span>
                    </label>
                    <input
                      id="idFile"
                      type="file"
                      accept="image/*,.pdf"
                      onChange={handleIdFileSelect}
                      className="mt-1.5 block w-full rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-white hover:file:bg-brand-light"
                    />
                    {draft.idDocumentLabel && (
                      <p className="mt-1 text-xs text-emerald-700">
                        Attached reference: {draft.idDocumentLabel}
                      </p>
                    )}
                    <p className="mt-1 text-[11px] text-slate-400">
                      No ID/NIN is required to finish registration. You can add it anytime later in your Seller Hub.
                    </p>
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-5">
                  <span className="block text-xs font-semibold text-slate-700">
                    Preferred UGX payout channel *
                  </span>
                  <div className="mt-2 grid gap-2.5 sm:grid-cols-3">
                    {(
                      [
                        { id: 'mtn_momo', label: 'MTN MoMo', desc: 'Instant mobile money' },
                        { id: 'airtel_money', label: 'Airtel Money', desc: 'Instant mobile money' },
                        { id: 'bank_transfer', label: 'Bank Account', desc: 'Ugandan bank settlement' },
                      ] as { id: PayoutMethod; label: string; desc: string }[]
                    ).map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => update('payoutMethod', m.id)}
                        className={`rounded-2xl border p-3.5 text-left transition ${
                          draft.payoutMethod === m.id
                            ? 'border-brand-orange bg-brand-cream ring-1 ring-brand-orange'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <p className="text-sm font-bold text-slate-900">{m.label}</p>
                        <p className="mt-0.5 text-xs text-slate-500">{m.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  {draft.payoutMethod === 'bank_transfer' && (
                    <div className="sm:col-span-2">
                      <label htmlFor="bankName" className="block text-xs font-semibold text-slate-700">
                        Bank name *
                      </label>
                      <select
                        id="bankName"
                        value={draft.bankName}
                        onChange={(e) => update('bankName', e.target.value)}
                        className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                      >
                        {UGANDA_BANKS.map((b) => (
                          <option key={b} value={b}>
                            {b}
                          </option>
                        ))}
                      </select>
                      {errors.bankName && <p className="mt-1 text-xs text-rose-600">{errors.bankName}</p>}
                    </div>
                  )}

                  <div>
                    <label htmlFor="payoutAccount" className="block text-xs font-semibold text-slate-700">
                      {draft.payoutMethod === 'bank_transfer' ? 'Bank account number *' : 'Mobile Money number *'}
                    </label>
                    <input
                      id="payoutAccount"
                      type="text"
                      value={draft.payoutAccount}
                      onChange={(e) => update('payoutAccount', e.target.value)}
                      placeholder={draft.payoutMethod === 'bank_transfer' ? 'e.g. 9030012345678' : '0772123456'}
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm tabular-nums outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.payoutAccount && (
                      <p className="mt-1 text-xs text-rose-600">{errors.payoutAccount}</p>
                    )}
                  </div>

                  <div>
                    <label htmlFor="payoutName" className="block text-xs font-semibold text-slate-700">
                      Registered account name *
                    </label>
                    <input
                      id="payoutName"
                      type="text"
                      value={draft.payoutName}
                      onChange={(e) => update('payoutName', e.target.value)}
                      placeholder="Must match your ID name"
                      className="mt-1.5 h-11 w-full rounded-xl border border-slate-200 px-3.5 text-sm outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/15"
                    />
                    {errors.payoutName && (
                      <p className="mt-1 text-xs text-rose-600">{errors.payoutName}</p>
                    )}
                  </div>
                </div>

                {!isEditing && (
                  <div className="border-t border-slate-100 pt-4">
                    <label className="flex cursor-pointer items-start gap-3 text-xs leading-relaxed text-slate-600">
                      <input
                        type="checkbox"
                        checked={draft.agreedToTerms}
                        onChange={(e) => update('agreedToTerms', e.target.checked)}
                        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-orange"
                      />
                      <span>
                        I confirm that all details provided are accurate, I will list only genuine goods complying with Ugandan law, and I agree to the KISAKYE DIGITAL GADGETS Seller Terms & Payout Policy.
                      </span>
                    </label>
                    {errors.agreedToTerms && (
                      <p className="mt-1.5 text-xs text-rose-600">{errors.agreedToTerms}</p>
                    )}
                  </div>
                )}
              </div>
            )}

            {draft.step === 5 && (
              <div className="space-y-5">
                <div className="flex items-start gap-3 rounded-2xl bg-brand-cream p-4">
                  <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-brand-orange" />
                  <div>
                    <h2 className="font-display text-base font-bold text-slate-900">
                      Review your seller application
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Confirm everything looks accurate before {isEditing ? 'saving updates' : 'submitting for verification'}.
                    </p>
                  </div>
                </div>

                <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200">
                  <ReviewRow
                    title="Seller identity"
                    onEdit={() => update('step', 1)}
                    lines={[
                      `${draft.legalName} (${draft.sellerType})`,
                      `${draft.phone}${draft.whatsapp ? ` · WhatsApp: ${draft.whatsapp}` : ''}`,
                      user.email || '',
                    ]}
                  />
                  <ReviewRow
                    title="Shop details"
                    onEdit={() => update('step', 2)}
                    lines={[
                      `${draft.shopName} (@${draft.shopSlug})`,
                      `${CATEGORY_MAP[draft.primaryCategory]?.label} · ${draft.sellingMode}`,
                      draft.physicalAddress,
                    ]}
                  />
                  <ReviewRow
                    title="Location & delivery"
                    onEdit={() => update('step', 3)}
                    lines={[
                      `${draft.town}, ${draft.district} (${draft.region})`,
                      `${draft.fulfillmentOptions.map((o) => FULFILLMENT_LABELS[o].title).join(', ')}`,
                      `${DISPATCH_LABELS[draft.dispatchTime]}${draft.nationwideDelivery ? ' · Nationwide delivery' : ''}`,
                    ]}
                  />
                  <ReviewRow
                    title="Verification & payouts"
                    onEdit={() => update('step', 4)}
                    lines={[
                      draft.idNumber
                        ? `${draft.idType === 'none' ? 'ID' : draft.idType.replace('_', ' ')}: ${draft.idNumber}${draft.idDocumentLabel ? ` · ${draft.idDocumentLabel}` : ''}`
                        : 'ID / NIN: Not provided (optional — can add later)',
                      `${draft.payoutMethod === 'mtn_momo' ? 'MTN MoMo' : draft.payoutMethod === 'airtel_money' ? 'Airtel Money' : draft.bankName}: ${draft.payoutAccount}`,
                      `Account name: ${draft.payoutName}`,
                    ]}
                  />
                </div>

                {submitError && (
                  <p className="rounded-xl bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700" role="alert">
                    {submitError}
                  </p>
                )}
              </div>
            )}

            {/* Navigation actions */}
            <div className="mt-7 flex items-center justify-between gap-3 border-t border-slate-100 pt-5">
              {draft.step > 1 ? (
                <button
                  type="button"
                  onClick={goBack}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
                >
                  <ArrowLeft className="size-4" />
                  Back
                </button>
              ) : (
                <div />
              )}

              {draft.step < 5 ? (
                <button
                  type="button"
                  onClick={goNext}
                  className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-brand px-5 text-sm font-bold text-white transition hover:bg-brand-light"
                >
                  Continue
                  <ArrowRight className="size-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-orange px-6 text-sm font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
                >
                  {submitting
                    ? 'Submitting…'
                    : isEditing
                    ? 'Save seller changes'
                    : 'Submit seller registration'}
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function ReviewRow({
  title,
  lines,
  onEdit,
}: {
  title: string;
  lines: string[];
  onEdit: () => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4 p-4">
      <div className="min-w-0">
        <p className="text-xs font-bold text-slate-900">{title}</p>
        <div className="mt-1 space-y-0.5 text-xs text-slate-600">
          {lines.filter(Boolean).map((line, i) => (
            <p key={i} className="truncate">
              {line}
            </p>
          ))}
        </div>
      </div>
      <button
        type="button"
        onClick={onEdit}
        className="shrink-0 text-xs font-semibold text-brand hover:underline"
      >
        Edit
      </button>
    </div>
  );
}
