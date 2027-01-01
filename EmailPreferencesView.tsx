import { useEffect, useState, type FormEvent } from 'react';
import type { User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  CheckCircle2,
  Lock,
  Mail,
  MessageSquareWarning,
  RefreshCw,
  ShieldCheck,
  ShieldAlert,
} from 'lucide-react';
import {
  DEFAULT_NOTIFICATION_PREFS,
  fetchEmailStatus,
  loadUserNotificationPrefs,
  saveUserNotificationPrefs,
  sendAdminAlertEmail,
  sendVerificationEmail,
  type EmailUserStatus,
} from '../lib/emailClient';
import { handleFirestoreError, OperationType } from '../lib/firebase';

interface EmailPreferencesViewProps {
  user: User | null;
  onSignIn: () => Promise<void>;
  onBack: () => void;
}

export function EmailPreferencesView({ user, onSignIn, onBack }: EmailPreferencesViewProps) {
  const [status, setStatus] = useState<EmailUserStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [sendingVerify, setSendingVerify] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);

  const [promoEmails, setPromoEmails] = useState(DEFAULT_NOTIFICATION_PREFS.promotionalEmails);
  const [newsletters, setNewsletters] = useState(DEFAULT_NOTIFICATION_PREFS.marketingNewsletters);
  const [loadingPrefs, setLoadingPrefs] = useState(true);
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsMsg, setPrefsMsg] = useState<string | null>(null);

  const [issueRef, setIssueRef] = useState('');
  const [issueText, setIssueText] = useState('');
  const [issueType, setIssueType] = useState<'customer_complaint' | 'refund_requested'>('customer_complaint');
  const [sendingIssue, setSendingIssue] = useState(false);
  const [issueMsg, setIssueMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    let active = true;
    setLoadingStatus(true);
    setLoadingPrefs(true);

    void fetchEmailStatus()
      .then((res) => {
        if (active) setStatus(res);
      })
      .catch(() => {
        if (active) setStatus(null);
      })
      .finally(() => {
        if (active) setLoadingStatus(false);
      });

    void loadUserNotificationPrefs(user.uid)
      .then((prefs) => {
        if (!active) return;
        setPromoEmails(prefs.promotionalEmails);
        setNewsletters(prefs.marketingNewsletters);
      })
      .catch((err) => {
        handleFirestoreError(err, OperationType.GET, `notificationPreferences/${user.uid}`);
      })
      .finally(() => {
        if (active) setLoadingPrefs(false);
      });

    return () => {
      active = false;
    };
  }, [user]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14 text-center">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand/10 text-brand">
          <Mail className="size-7" />
        </div>
        <h1 className="mt-4 font-display text-2xl font-extrabold text-slate-900">
          Email Notifications
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Sign in with Google to verify your email address and manage notification preferences.
        </p>
        <button
          type="button"
          onClick={() => void onSignIn()}
          className="mt-6 h-11 rounded-xl bg-brand px-6 text-sm font-bold text-white transition hover:bg-brand-light"
        >
          Sign in with Google
        </button>
      </div>
    );
  }

  const handleSendVerification = async () => {
    setSendingVerify(true);
    setVerifyMsg(null);
    try {
      const res = await sendVerificationEmail(user.displayName || undefined);
      setVerifyMsg(
        res.sent
          ? `Verification link sent to ${user.email}. Please check your inbox and spam folder.`
          : res.message,
      );
    } catch (err) {
      setVerifyMsg(err instanceof Error ? err.message : 'Could not send verification email.');
    } finally {
      setSendingVerify(false);
    }
  };

  const handleSavePrefs = async () => {
    setSavingPrefs(true);
    setPrefsMsg(null);
    try {
      await saveUserNotificationPrefs(user.uid, {
        promotionalEmails: promoEmails,
        marketingNewsletters: newsletters,
      });
      setPrefsMsg('Notification preferences saved.');
    } catch (err) {
      setPrefsMsg('Could not save preferences right now.');
      handleFirestoreError(err, OperationType.WRITE, `notificationPreferences/${user.uid}`);
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleSendIssue = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = issueText.trim();
    if (cleaned.length < 10) {
      setIssueMsg('Please describe your issue or refund request (at least 10 characters).');
      return;
    }
    setSendingIssue(true);
    setIssueMsg(null);
    try {
      const res = await sendAdminAlertEmail({
        event: issueType,
        summary:
          issueType === 'refund_requested'
            ? `Refund request from ${user.displayName || user.email}`
            : `Customer complaint from ${user.displayName || user.email}`,
        reference: issueRef.trim().slice(0, 40),
        details: cleaned.slice(0, 400),
      });
      if (res.sent) {
        setIssueText('');
        setIssueRef('');
        setIssueMsg('Sent to Kisakye Market support. We will reply by email.');
      } else {
        setIssueMsg(
          res.configured
            ? res.message
            : 'Request noted, though outbound email is not active yet — call/WhatsApp 0755 576 121 for immediate help.',
        );
      }
    } catch (err) {
      setIssueMsg(err instanceof Error ? err.message : 'Could not submit request.');
    } finally {
      setSendingIssue(false);
    }
  };

  const isVerified = Boolean(status?.verified || user.emailVerified);

  return (
    <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6 sm:py-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 transition hover:text-brand"
      >
        <ArrowLeft className="size-3.5" /> Back
      </button>

      <div className="mt-2 flex items-center gap-3">
        <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand/10 text-brand">
          <Bell className="size-5" />
        </div>
        <div>
          <h1 className="font-display text-2xl font-extrabold text-slate-900">
            Email Notifications
          </h1>
          <p className="text-xs text-slate-500">
            Manage verification and updates sent to {user.email}
          </p>
        </div>
      </div>

      {/* Email Verification Status */}
      <section className="mt-6 rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            {isVerified ? (
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 className="size-5" />
              </div>
            ) : (
              <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-50 text-amber-600">
                <ShieldAlert className="size-5" />
              </div>
            )}
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900">
                Email verification status
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {loadingStatus
                  ? 'Checking status…'
                  : isVerified
                  ? `Verified — ${user.email} is confirmed for order, payment, and security emails.`
                  : `Unverified — verify ${user.email} to confirm ownership for notifications.`}
              </p>
              {status && !status.configured && (
                <p className="mt-1.5 text-[11px] font-medium text-amber-700">
                  Note: Outbound email sending is waiting for the store administrator to add the email API key.
                </p>
              )}
            </div>
          </div>
          <button
            type="button"
            disabled={sendingVerify}
            onClick={() => void handleSendVerification()}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-brand/25 bg-brand/5 px-3.5 text-xs font-bold text-brand transition hover:bg-brand/10 disabled:opacity-60"
          >
            <RefreshCw className={`size-3.5 ${sendingVerify ? 'animate-spin' : ''}`} />
            {sendingVerify ? 'Sending…' : 'Send verification link'}
          </button>
        </div>
        {verifyMsg && (
          <p className="mt-3 rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-700 ring-1 ring-slate-200">
            {verifyMsg}
          </p>
        )}
      </section>

      {/* Notification Preferences */}
      <section className="mt-5 rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
        <h2 className="font-display text-base font-bold text-slate-900">
          Email preferences
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">
          Choose which marketing emails you want to receive. Essential order, payment, and security alerts stay enabled to protect your account.
        </p>

        {loadingPrefs ? (
          <p className="mt-4 text-xs text-slate-500">Loading preferences…</p>
        ) : (
          <div className="mt-4 space-y-3">
            {/* Toggleable promotional preferences */}
            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-200 p-3.5 transition hover:bg-slate-50">
              <div>
                <span className="block text-xs font-bold text-slate-900">Promotional emails</span>
                <span className="block text-[11px] text-slate-500">
                  Flash deals, seller discounts, and seasonal Uganda marketplace offers
                </span>
              </div>
              <input
                type="checkbox"
                checked={promoEmails}
                onChange={(e) => setPromoEmails(e.target.checked)}
                className="h-4 w-4 accent-[#073B74]"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border border-slate-200 p-3.5 transition hover:bg-slate-50">
              <div>
                <span className="block text-xs font-bold text-slate-900">Marketing newsletters</span>
                <span className="block text-[11px] text-slate-500">
                  Marketplace tips, new categories, and Kisakye Market announcements
                </span>
              </div>
              <input
                type="checkbox"
                checked={newsletters}
                onChange={(e) => setNewsletters(e.target.checked)}
                className="h-4 w-4 accent-[#073B74]"
              />
            </label>

            {/* Locked essential alerts */}
            <div className="pt-2">
              <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                <Lock className="size-3" /> Always enabled for your safety
              </p>
              <div className="space-y-2">
                {[
                  {
                    title: 'Order notifications',
                    desc: 'Order placement, confirmation, preparation, dispatch, delivery, and cancellation updates',
                  },
                  {
                    title: 'Payment confirmations',
                    desc: 'Verified payments, failed payment alerts, refund updates, and seller subscription receipts',
                  },
                  {
                    title: 'Account security notifications',
                    desc: 'Email verification links, login alerts, password changes, and account status notices',
                  },
                ].map((item) => (
                  <div
                    key={item.title}
                    className="flex items-center justify-between gap-4 rounded-2xl bg-slate-50 p-3.5 ring-1 ring-slate-200/80"
                  >
                    <div>
                      <span className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <ShieldCheck className="size-3.5 text-emerald-600" />
                        {item.title}
                      </span>
                      <span className="block text-[11px] text-slate-500">{item.desc}</span>
                    </div>
                    <span className="shrink-0 rounded-lg bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                      Required
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleSavePrefs()}
                className="h-10 rounded-xl bg-brand px-5 text-xs font-bold text-white transition hover:bg-brand-light disabled:opacity-60"
              >
                {savingPrefs ? 'Saving…' : 'Save preferences'}
              </button>
              {prefsMsg && <p className="text-xs font-semibold text-emerald-700">{prefsMsg}</p>}
            </div>
          </div>
        )}
      </section>

      {/* Customer complaint / refund request */}
      <section className="mt-5 rounded-3xl bg-white p-5 ring-1 ring-slate-200 sm:p-6">
        <div className="flex items-center gap-2">
          <MessageSquareWarning className="size-4 text-brand-orange" />
          <h2 className="font-display text-sm font-bold text-slate-900">
            Report an issue or request a refund
          </h2>
        </div>
        <p className="mt-0.5 text-xs text-slate-500">
          Alerts the Kisakye Market team directly via email. For urgent help, call or WhatsApp 0755 576 121.
        </p>
        <form onSubmit={handleSendIssue} className="mt-3 space-y-2.5">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <select
              value={issueType}
              onChange={(e) => setIssueType(e.target.value as 'customer_complaint' | 'refund_requested')}
              className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 outline-none focus:border-brand"
            >
              <option value="customer_complaint">Customer complaint / issue</option>
              <option value="refund_requested">Refund request</option>
            </select>
            <input
              type="text"
              maxLength={40}
              value={issueRef}
              onChange={(e) => setIssueRef(e.target.value)}
              placeholder="Order # (optional, e.g. KM-123456)"
              className="h-10 rounded-xl border border-slate-200 px-3 text-xs outline-none focus:border-brand"
            />
          </div>
          <textarea
            rows={3}
            maxLength={400}
            value={issueText}
            onChange={(e) => setIssueText(e.target.value)}
            placeholder="Describe what happened so our support team can help you quickly…"
            className="w-full rounded-xl border border-slate-200 px-3 py-2 text-xs outline-none focus:border-brand"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="submit"
              disabled={sendingIssue}
              className="h-10 rounded-xl bg-brand-orange px-5 text-xs font-bold text-white transition hover:bg-brand-orange-dark disabled:opacity-60"
            >
              {sendingIssue ? 'Sending…' : 'Send to support'}
            </button>
            {issueMsg && <p className="text-xs text-slate-700">{issueMsg}</p>}
          </div>
        </form>
      </section>
    </div>
  );
}
