import { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Store,
  ArrowRight,
  LogOut,
  ShieldAlert,
  User,
  Building2,
  Phone,
  Map,
  MapPin,
  Mail,
  Home,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { getStatusStyles } from '../../lib/utils.js';

export default function ResellerApplicationStatus({ compact = false }) {
  const { user, fetchResellerPrefill, submitResellerApplication, refreshMyApplication, logout } =
    useStore();
  const { isBn } = useLanguage();
  const navigate = useNavigate();

  const submitLockRef = useRef(false);

  const [loadingPrefill, setLoadingPrefill] = useState(true);
  const [prefill, setPrefill] = useState(null);
  const [schemaReady, setSchemaReady] = useState(true);
  const [schemaError, setSchemaError] = useState('');
  const [loadError, setLoadError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  const app = user?.resellerApplication || null;
  const status = user?.resellerApplicationStatus || app?.status || null;
  const isApprovedReseller =
    user?.role === 'reseller' &&
    (user?.resellerStatus === 'Active' || user?.resellerStatus === 'Verified');

  // Redirect automatically when already approved
  useEffect(() => {
    if (!compact && (isApprovedReseller || status === 'approved')) {
      navigate('/reseller', { replace: true });
    }
  }, [compact, isApprovedReseller, status, navigate]);

  const loadPrefill = useCallback(async () => {
    if (!user?.id) {
      setLoadingPrefill(false);
      return;
    }
    setLoadingPrefill(true);
    setLoadError('');
    try {
      const res = await fetchResellerPrefill();
      if (res?.ok) {
        setPrefill(res.prefill || null);
        setSchemaReady(res.schemaReady !== false);
        setSchemaError(res.schemaError || '');
      } else {
        setLoadError(
          res?.error ||
            (isBn
              ? 'আপনার নিবন্ধিত তথ্য লোড করা যায়নি।'
              : 'Could not retrieve your registered profile details.')
        );
      }
    } finally {
      setLoadingPrefill(false);
    }
  }, [user?.id, fetchResellerPrefill, isBn]);

  useEffect(() => {
    loadPrefill();
  }, [loadPrefill]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshMyApplication();
      await loadPrefill();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSignOut = async () => {
    await logout();
    navigate('/login', { replace: true });
  };

  const handleSubmit = async () => {
    if (submitLockRef.current || submitting || status === 'pending') return;
    submitLockRef.current = true;
    setSubmitError('');
    setSubmitting(true);
    try {
      const res = await submitResellerApplication();
      if (!res?.ok) {
        setSubmitError(
          res?.error ||
            (isBn
              ? 'রিসেলার আবেদন জমা দেওয়া যায়নি।'
              : 'Could not submit reseller application.')
        );
        return;
      }
      // Re-sync prefill state after DB confirms insert
      setPrefill((prev) =>
        prev
          ? {
              ...prev,
              fullName: res.application.fullName || prev.fullName,
              businessName: res.application.businessName || prev.businessName,
              phone: res.application.phone || prev.phone,
              division: res.application.division || prev.division,
              city: res.application.city || prev.city,
              email: res.application.email || prev.email,
              address: res.application.address || prev.address,
            }
          : prev
      );
      if (!compact) {
        navigate('/reseller-pending', { replace: true });
      }
    } finally {
      setSubmitting(false);
      submitLockRef.current = false;
    }
  };

  const wrapperCls = compact
    ? 'bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6'
    : 'max-w-2xl mx-auto px-4 py-10 sm:py-14';

  const cardCls = compact
    ? 'space-y-4'
    : 'bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 space-y-5';

  // Derive read-only summary purely from the authenticated Supabase response
  // (falling back only to the authenticated user's own session fields when still loading)
  const summaryData = {
    fullName: prefill?.fullName || app?.fullName || user?.name || '',
    businessName: prefill?.businessName || app?.businessName || user?.businessName || '',
    phone: prefill?.phone || app?.phone || user?.phone || '',
    division: prefill?.division || app?.division || user?.division || '',
    city: prefill?.city || app?.city || user?.city || '',
    email: prefill?.email || app?.email || user?.email || '',
    address: prefill?.address || app?.address || user?.address || '',
  };

  const renderSummaryCards = (data) => {
    const items = [
      {
        key: 'fullName',
        icon: User,
        label: isBn ? 'পূর্ণ নাম' : 'Full Name',
        value: data.fullName,
      },
      {
        key: 'businessName',
        icon: Building2,
        label: isBn ? 'ব্যবসা / শপের নাম' : 'Business / Shop Name',
        value: data.businessName,
      },
      {
        key: 'phone',
        icon: Phone,
        label: isBn ? 'ফোন নম্বর' : 'Phone Number',
        value: data.phone,
        mono: true,
      },
      {
        key: 'division',
        icon: Map,
        label: isBn ? 'বিভাগ' : 'Division',
        value: data.division,
      },
      {
        key: 'city',
        icon: MapPin,
        label: isBn ? 'শহর / জেলা' : 'City / District',
        value: data.city,
      },
      {
        key: 'email',
        icon: Mail,
        label: isBn ? 'অ্যাকাউন্ট ইমেইল' : 'Account Email',
        value: data.email,
        breakAll: true,
      },
      {
        key: 'address',
        icon: Home,
        label: isBn ? 'সম্পূর্ণ ঠিকানা' : 'Full Address',
        value: data.address,
        span2: true,
      },
    ];

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {items.map((item) => {
          const Icon = item.icon;
          const empty = !item.value || !String(item.value).trim();
          return (
            <div
              key={item.key}
              className={`rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-[#0a111f] px-4 py-3 ${
                item.span2 ? 'sm:col-span-2' : ''
              }`}
            >
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                <Icon className="w-3.5 h-3.5 text-[#0b63ce] dark:text-sky-400 shrink-0" />
                {item.label}
              </div>
              <p
                className={`mt-1 text-sm font-semibold ${
                  empty
                    ? 'text-slate-400 dark:text-slate-500 italic'
                    : 'text-slate-900 dark:text-slate-100'
                } ${item.mono ? 'font-tabular' : ''} ${item.breakAll ? 'break-all' : ''}`}
              >
                {empty ? (isBn ? 'দেওয়া হয়নি' : 'Not provided') : item.value}
              </p>
            </div>
          );
        })}
      </div>
    );
  };

  // Approved reseller state
  if (isApprovedReseller || status === 'approved') {
    return (
      <div className={wrapperCls}>
        <div className={cardCls}>
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'আপনার রিসেলার অ্যাকাউন্ট অনুমোদিত হয়েছে' : 'Reseller Account Approved'}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {isBn
                  ? 'আপনি এখন রিসেলার পোর্টালে প্রবেশ করে নির্ধারিত পণ্য বিক্রি ও অর্ডার পরিচালনা করতে পারবেন।'
                  : 'Your reseller partnership is active. You can now access the Reseller Portal to manage orders and earnings.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <Link
              to="/reseller"
              className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm inline-flex items-center gap-1.5"
            >
              <Store className="w-4 h-4" />
              {isBn ? 'রিসেলার পোর্টালে যান' : 'Open Reseller Portal'}
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Pending review state — NO submit button shown again
  if (status === 'pending' && app) {
    const submittedDate = app.createdAt ? app.createdAt.replace('T', ' ').slice(0, 16) : '—';
    return (
      <div className={wrapperCls}>
        <div className={cardCls}>
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Clock className="w-6 h-6" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  {isBn ? 'আবেদন সফলভাবে জমা দেওয়া হয়েছে!' : 'Application Submitted Successfully!'}
                </h2>
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles('Pending')}`}>
                  {isBn ? 'অবস্থা: অনুমোদনের অপেক্ষায়' : 'Status: Pending Approval'}
                </span>
              </div>
              <p className="text-sm font-medium text-slate-800 dark:text-slate-200 mt-2">
                {isBn
                  ? 'আপনার রিসেলার আবেদনটি অ্যাডমিনিস্ট্রেটরের কাছে পাঠানো হয়েছে।'
                  : 'Your reseller application has been sent to the administrator.'}
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {isBn
                  ? 'অনুগ্রহ করে আপনার আবেদন পর্যালোচনা করা পর্যন্ত অপেক্ষা করুন।'
                  : 'Please wait while your application is reviewed.'}
              </p>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {isBn
                ? `জমা দেওয়ার সময়: ${submittedDate}। অ্যাডমিন অনুমোদনের আগ পর্যন্ত রিসেলার ড্যাশবোর্ড বন্ধ থাকবে, তবে আপনি সাধারণ ক্রেতা হিসেবে কেনাকাটা চালিয়ে যেতে পারবেন।`
                : `Submitted at: ${submittedDate}. Reseller dashboard features stay locked until an administrator approves your request. You may continue shopping as a regular customer.`}
            </span>
          </div>

          {renderSummaryCards({
            fullName: app.fullName || summaryData.fullName,
            businessName: app.businessName || summaryData.businessName,
            phone: app.phone || summaryData.phone,
            division: app.division || summaryData.division,
            city: app.city || summaryData.city,
            email: app.email || summaryData.email,
            address: app.address || summaryData.address,
          })}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={refreshing}
              onClick={handleRefresh}
              className="btn-premium-outline px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
              {isBn ? 'অবস্থা রিফ্রেশ করুন' : 'Refresh Status'}
            </button>
            {!compact && (
              <>
                <Link
                  to="/account"
                  className="btn-premium-outline px-4 py-2.5 rounded-xl text-xs inline-flex items-center gap-1.5"
                >
                  {isBn ? 'ক্রেতা ড্যাশবোর্ডে যান' : 'Go to Customer Dashboard'}
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="px-4 py-2.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {isBn ? 'সাইন আউট' : 'Sign Out'}
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Rejected state OR new application — read-only pre-filled summary + ONE submit button
  const isRejected = status === 'rejected' && Boolean(app);
  const missingCore = !summaryData.fullName || !summaryData.phone || !summaryData.email;

  return (
    <div className={wrapperCls}>
      <div className={cardCls}>
        <div className="flex items-start gap-3">
          <div
            className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
              isRejected
                ? 'bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                : 'bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-400'
            }`}
          >
            {isRejected ? <XCircle className="w-5 h-5" /> : <Store className="w-5 h-5" />}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                {isRejected
                  ? isBn
                    ? 'রিসেলার আবেদন প্রত্যাখ্যাত হয়েছে'
                    : 'Reseller Application Rejected'
                  : isBn
                  ? 'রিসেলার পার্টনার হিসেবে আবেদন করুন'
                  : 'Apply to Become a Reseller'}
              </h2>
              {isRejected && (
                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles('Rejected')}`}>
                  {isBn ? 'প্রত্যাখ্যাত' : 'Rejected'}
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
              {isRejected
                ? isBn
                  ? 'আপনার অ্যাকাউন্টটি সাধারণ ক্রেতা হিসেবে সক্রিয় আছে। নিচের নিবন্ধিত তথ্য যাচাই করে পুনরায় আবেদন জমা দিতে পারেন।'
                  : 'Your account remains an active customer account. Review your registered details below to submit a new application.'
                : isBn
                ? 'আপনার নিবন্ধিত তথ্য প্রস্তুত আছে। অনুগ্রহ করে তথ্যগুলো যাচাই করে অ্যাডমিনিস্ট্রেটরের অনুমোদনের জন্য আবেদন জমা দিন।'
                : 'Your registered information is ready. Please review your details and submit your application for administrator approval.'}
            </p>
          </div>
        </div>

        {isRejected && app?.adminNote && (
          <div className="p-4 rounded-xl bg-rose-50/70 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/30 text-xs">
            <p className="font-bold text-rose-700 dark:text-rose-300 mb-1">
              {isBn ? 'অ্যাডমিন নোট:' : 'Administrator Note:'}
            </p>
            <p className="text-rose-800 dark:text-rose-200">{app.adminNote}</p>
          </div>
        )}

        {!schemaReady && (
          <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 flex items-start gap-2.5 text-xs text-amber-800 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              {schemaError ||
                (isBn
                  ? 'ডাটাবেসে Migration 008 এখনো চালানো হয়নি। Supabase SQL Editor-এ মাইগ্রেশন 001–008 রান করলে আবেদন জমা দেওয়া সক্রিয় হবে।'
                  : 'Database Migration 008 has not been applied on Supabase yet. Run migrations 001–008 in Supabase SQL Editor to enable live application submission.')}
            </span>
          </div>
        )}

        {loadError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-300 font-medium">
            {loadError}
          </div>
        )}

        {submitError && (
          <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-300 font-medium">
            {submitError}
          </div>
        )}

        {loadingPrefill ? (
          <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Loader2 className="w-5 h-5 animate-spin text-[#0b63ce] dark:text-sky-400" />
            <span>
              {isBn
                ? 'Supabase থেকে আপনার নিবন্ধিত তথ্য আনা হচ্ছে...'
                : 'Loading your registered information from Supabase...'}
            </span>
          </div>
        ) : (
          <>
            {renderSummaryCards(summaryData)}

            {missingCore && (
              <div className="p-3.5 rounded-xl bg-amber-50/70 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/30 text-xs text-amber-800 dark:text-amber-200">
                {isBn
                  ? 'আবেদন জমা দেওয়ার আগে অনুগ্রহ করে আপনার প্রোফাইলে নাম, ফোন নম্বর এবং ইমেইল সম্পূর্ণ করুন।'
                  : 'Please complete your Full Name, Phone Number, and Email in your profile before submitting.'}{' '}
                <Link
                  to="/account?tab=profile"
                  className="font-semibold underline text-[#0b63ce] dark:text-sky-400"
                >
                  {isBn ? 'প্রোফাইল দেখুন' : 'View Profile'}
                </Link>
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                disabled={submitting || !schemaReady || missingCore}
                onClick={handleSubmit}
                className="btn-premium-primary w-full sm:w-auto px-6 h-11 rounded-xl text-sm inline-flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                {submitting
                  ? isBn
                    ? 'জমা দেওয়া হচ্ছে...'
                    : 'Submitting Application...'
                  : isBn
                  ? 'রিসেলার আবেদন জমা দিন'
                  : 'Submit Reseller Application'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
