import { useState, useEffect } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { authService } from '../lib/authService.js';

const inputCls =
  'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400';

export function LoginPage() {
  const { login, user, authLoading, authError } = useStore();
  const { t, isBn } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const redirectForUser = (signedInUser) => {
    if (!signedInUser || signedInUser.status !== 'Active') {
      setError(
        signedInUser
          ? `Your account status is "${signedInUser.status || 'Inactive'}". Only Active accounts can access dashboards.`
          : 'Unable to verify your account profile.'
      );
      return false;
    }

    const rawFrom = location.state?.from;
    if (
      typeof rawFrom === 'string' &&
      rawFrom.startsWith('/') &&
      !rawFrom.startsWith('//') &&
      rawFrom !== '/login' &&
      rawFrom !== '/register'
    ) {
      navigate(rawFrom, { replace: true });
      return true;
    }

    const role = signedInUser.role;
    const resellerStatus = signedInUser.resellerStatus || '';
    const appStatus = signedInUser.resellerApplicationStatus || null;

    if (role === 'admin') {
      navigate('/admin', { replace: true });
      return true;
    }
    if (role === 'reseller') {
      if (resellerStatus === 'Active' || resellerStatus === 'Verified') {
        navigate('/reseller', { replace: true });
      } else {
        navigate('/reseller-pending', { replace: true });
      }
      return true;
    }
    if (role === 'customer') {
      if (appStatus === 'pending' || appStatus === 'rejected') {
        navigate('/reseller-pending', { replace: true });
      } else {
        navigate('/account', { replace: true });
      }
      return true;
    }

    setError('Your account does not have a valid role assigned. Please contact support.');
    return false;
  };

  useEffect(() => {
    if (!authLoading && !authError && user?.status === 'Active' && !submitting) {
      redirectForUser(user);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, authError, user?.id, user?.role, user?.status]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await login(email, password);
      if (res?.stale) return;
      if (!res?.ok) {
        setError(res?.error || (isBn ? 'সাইন ইন করা যায়নি।' : 'Unable to sign in.'));
        return;
      }
      redirectForUser(res.user);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-10 sm:py-14">
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('auth.signInTitle')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('auth.signInSub')}</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {(error || authError?.message) && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {error || authError?.message}
            </div>
          )}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('auth.email')}
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={isBn ? 'আপনার ইমেইল লিখুন' : 'you@example.com'}
              className={inputCls}
            />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                {t('auth.password')}
              </label>
              <Link to="/forgot-password" className="text-xs font-medium text-[#0b63ce] dark:text-sky-400 hover:underline">
                {t('auth.forgot')}
              </Link>
            </div>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isBn ? 'পাসওয়ার্ড লিখুন' : 'Enter your password'}
              className={inputCls}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-premium-primary w-full h-11 rounded-xl text-sm disabled:opacity-60"
          >
            {submitting ? (isBn ? 'সাইন ইন হচ্ছে...' : 'Signing in...') : t('auth.signInBtn')}
          </button>
        </form>

        <p className="text-xs text-slate-600 dark:text-slate-400 mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-center">
          {t('auth.noAccount')}{' '}
          <Link to="/register" className="font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline">
            {t('auth.createOne')}
          </Link>
        </p>
      </div>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useStore();
  const { t, isBn } = useLanguage();
  const navigate = useNavigate();
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    role: 'customer',
    businessName: '',
    division: 'Dhaka',
    city: 'Dhaka',
    address: '',
    password: '',
  });

  const [regError, setRegError] = useState('');
  const [regNotice, setRegNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setRegError('');
    setRegNotice('');
    setSubmitting(true);
    try {
      const res = await register(form);
      if (res?.stale) return;
      if (!res?.ok) {
        setRegError(res?.error || (isBn ? 'নিবন্ধন ব্যর্থ হয়েছে।' : 'Registration failed.'));
        return;
      }
      if (res.needsEmailConfirmation) {
        setRegNotice(
          res.message ||
            (form.role === 'reseller'
              ? isBn
                ? 'আপনার রিসেলার আবেদন জমা হয়েছে। ইমেইল নিশ্চিত করার পর অ্যাডমিন অনুমোদনের জন্য অপেক্ষা করুন।'
                : 'Your reseller application has been submitted. Confirm your email inbox and wait for administrator approval.'
              : isBn
              ? 'সাইন ইন করার আগে আপনার ইমেইল ইনবক্সে গিয়ে অ্যাকাউন্ট নিশ্চিত করুন।'
              : 'Check your email inbox to confirm your account before signing in.')
        );
        return;
      }
      if (!res.user || res.user.status !== 'Active') {
        setRegError(
          res.user
            ? `Your account status is "${res.user.status || 'Inactive'}". Only Active accounts can access dashboards.`
            : 'Unable to verify your new account profile.'
        );
        return;
      }
      if (res.user.role === 'admin') {
        navigate('/admin', { replace: true });
      } else if (res.user.role === 'reseller' || form.role === 'reseller' || res.user.resellerApplicationStatus === 'pending') {
        navigate('/reseller-pending', { replace: true });
      } else if (res.user.role === 'customer') {
        navigate('/account', { replace: true });
      } else {
        setRegError('Your account does not have a valid role assigned. Please contact support.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-lg mx-auto px-4 py-12">
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 sm:p-8">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('auth.registerTitle')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('auth.registerSub')}</p>

        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {regError && (
            <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-300 font-medium">
              {regError}
            </div>
          )}
          {regNotice && (
            <div className="p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-xs text-emerald-700 dark:text-emerald-300 font-medium">
              {regNotice}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
            {[
              { value: 'customer', label: t('auth.customerTab') },
              { value: 'reseller', label: t('auth.resellerTab') },
            ].map((tab) => (
              <button
                key={tab.value}
                type="button"
                onClick={() => setForm({ ...form, role: tab.value })}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  form.role === tab.value
                    ? 'bg-white dark:bg-[#0e1625] text-slate-900 dark:text-slate-100 shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('checkout.fullName')}
            </label>
            <input
              type="text"
              required
              autoComplete="name"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              className={inputCls}
            />
          </div>

          {form.role === 'reseller' && (
            <div className="space-y-3 p-3.5 rounded-xl bg-blue-50/60 dark:bg-sky-950/20 border border-blue-200/70 dark:border-sky-800/60">
              <p className="text-[11px] font-medium text-[#0b63ce] dark:text-sky-300">
                {isBn
                  ? 'রিসেলার হিসেবে নিবন্ধনের পর আপনার আবেদনটি অ্যাডমিন যাচাই করে অনুমোদন না করা পর্যন্ত অপেক্ষমাণ থাকবে।'
                  : 'Reseller applications remain pending until reviewed and approved by an administrator.'}
              </p>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('auth.businessName')} *
                </label>
                <input
                  type="text"
                  required
                  value={form.businessName}
                  onChange={(e) => setForm({ ...form, businessName: e.target.value })}
                  placeholder={isBn ? 'যেমন: মেট্রো গ্যাজেট হাব' : 'e.g. Metro Gadget Hub'}
                  className={inputCls}
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'বিভাগ *' : 'Division *'}
                  </label>
                  <select
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    className={inputCls}
                  >
                    {['Dhaka', 'Chattogram', 'Rajshahi', 'Khulna', 'Barishal', 'Sylhet', 'Rangpur', 'Mymensingh'].map((d) => (
                      <option key={d} value={d}>{d}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    {isBn ? 'শহর / জেলা *' : 'City / District *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.city}
                    onChange={(e) => setForm({ ...form, city: e.target.value })}
                    placeholder={isBn ? 'যেমন: ঢাকা' : 'e.g. Dhaka'}
                    className={inputCls}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'সম্পূর্ণ ঠিকানা *' : 'Full Address *'}
                </label>
                <input
                  type="text"
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder={isBn ? 'বাসা, রোড ও এলাকার নাম' : 'House, road, and area'}
                  className={inputCls}
                />
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('checkout.phone')}
            </label>
            <input
              type="tel"
              required
              autoComplete="tel"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="+880 1XXX-XXXXXX"
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('checkout.email')}
            </label>
            <input
              type="email"
              required
              autoComplete="email"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={inputCls}
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              {t('auth.password')} *
            </label>
            <input
              type="password"
              required
              autoComplete="new-password"
              minLength={6}
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder={isBn ? 'কমপক্ষে ৬ অক্ষর' : 'Minimum 6 characters'}
              className={inputCls}
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="btn-premium-primary w-full h-11 rounded-xl text-sm disabled:opacity-60"
          >
            {submitting
              ? (isBn ? 'তৈরি হচ্ছে...' : 'Creating account...')
              : form.role === 'reseller'
              ? t('auth.createResellerBtn')
              : t('auth.createBtn')}
          </button>
        </form>

        <p className="text-xs text-slate-600 dark:text-slate-400 mt-5 text-center">
          {t('auth.alreadyReg')}{' '}
          <Link to="/login" className="font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline">
            {isBn ? 'সাইন ইন করুন' : 'Sign in'}
          </Link>
        </p>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const { t, isBn } = useLanguage();
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);

  return (
    <div className="max-w-md mx-auto px-4 py-14">
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-7">
        {sent ? (
          <div className="text-center">
            <CheckCircle2 className="w-10 h-10 text-emerald-600 dark:text-emerald-400 mx-auto mb-3" />
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'রিসেট নির্দেশনা পাঠানো হয়েছে' : 'Reset instructions sent'}
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2">
              {isBn ? (
                <>যদি <strong>{email}</strong> ঠিকানায় কোনো অ্যাকাউন্ট থাকে, তবে পাসওয়ার্ড রিসেট লিংক পাঠানো হয়েছে।</>
              ) : (
                <>If an account exists for <strong>{email}</strong>, a password recovery link has been sent.</>
              )}
            </p>
            <Link to="/login" className="btn-premium-primary mt-6 inline-flex px-5 py-2.5 rounded-xl text-sm">
              {t('auth.backLogin')}
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">{t('auth.resetTitle')}</h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('auth.resetSub')}</p>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                setSending(true);
                try {
                  const res = await authService.sendPasswordReset(email);
                  if (res?.ok === false) {
                    setError(res.error || (isBn ? 'রিসেট ইমেইল পাঠানো যায়নি।' : 'Could not send reset email.'));
                    return;
                  }
                  setSent(true);
                } finally {
                  setSending(false);
                }
              }}
              className="mt-5 space-y-4"
            >
              {error && (
                <div className="p-3 rounded-lg bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-xs text-rose-700 dark:text-rose-300 font-medium">
                  {error}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('auth.email')}
                </label>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputCls}
                />
              </div>
              <button
                type="submit"
                disabled={sending}
                className="btn-premium-primary w-full h-11 rounded-xl text-sm disabled:opacity-60"
              >
                {sending ? (isBn ? 'পাঠানো হচ্ছে...' : 'Sending...') : t('auth.sendReset')}
              </button>
            </form>
            <p className="text-xs text-center mt-5">
              <Link to="/login" className="text-[#0b63ce] dark:text-sky-400 font-medium hover:underline">
                {t('auth.backLogin')}
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
