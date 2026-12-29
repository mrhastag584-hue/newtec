import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CheckCircle2, Truck, CreditCard, ShieldCheck, Lock } from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { cartService } from '../lib/cartService.js';
import { orderService } from '../lib/orderService.js';
import { formatBDT } from '../lib/utils.js';

const PAYMENT_OPTIONS = [
  { id: 'Cash on Delivery', desc: 'Pay in cash when courier arrives.', descBn: 'কুরিয়ার এলে নগদ অর্থ প্রদান করুন।' },
  { id: 'bKash', desc: 'Instant mobile wallet checkout.', descBn: 'তাৎক্ষণিক মোবাইল ওয়ালেট চেকআউট।' },
  { id: 'Nagad', desc: 'Digital wallet payment.', descBn: 'ডিজিটাল ওয়ালেট পেমেন্ট।' },
  { id: 'Card Payment', desc: 'Visa / Mastercard / Amex / EMI.', descBn: 'ভিসা / মাস্টারকার্ড / অ্যামেক্স / ইএমআই।' },
];

function makeCheckoutIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `ord-${crypto.randomUUID()}`;
  }
  return `ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function formatCartVariantLabel(item) {
  const color = String(item?.color || '').trim();
  const storage = String(item?.storage || '').trim();
  if (color && storage) return `${color} / ${storage}`;
  return color || storage || 'Standard';
}

export default function CheckoutPage() {
  const { cart, user, authLoading, coupons, placeCustomerOrder, showToast } = useStore();
  const { t, isBn } = useLanguage();
  const navigate = useNavigate();
  const idempotencyRef = useRef({ fingerprint: '', key: '' });
  const authRedirectedRef = useRef(false);
  const [form, setForm] = useState({
    customerName: user?.name || '',
    phone: user?.phone || '',
    email: user?.email || '',
    address: user?.address || '',
    city: user?.city || 'Dhaka',
    area: 'Dhanmondi',
    deliveryMethod: 'Express Dhaka Courier',
    paymentMethod: 'Cash on Delivery',
  });
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [confirmedOrder, setConfirmedOrder] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!authLoading && !user?.id && !authRedirectedRef.current && !confirmedOrder) {
      authRedirectedRef.current = true;
      showToast(
        isBn
          ? 'অর্ডার করার জন্য অনুগ্রহ করে সাইন ইন করুন।'
          : 'Please sign in before placing an order.',
        'info'
      );
      navigate('/login', { replace: true, state: { from: '/checkout' } });
    }
  }, [authLoading, user?.id, confirmedOrder, navigate, showToast, isBn]);

  const rawDeliveryFee =
    form.deliveryMethod === 'Express Dhaka Courier'
      ? cart.reduce((s, i) => s + i.price * i.quantity, 0) >= 5000
        ? 0
        : 60
      : 120;

  const totals = cartService.calculateTotals(cart, appliedCoupon, rawDeliveryFee);

  const handleApplyCoupon = () => {
    const found = orderService.validateCoupon(couponInput, coupons);
    if (!found) {
      showToast(
        isBn
          ? 'অবৈধ বা মেয়াদোত্তীর্ণ কুপন কোড।'
          : 'Invalid or expired coupon code.',
        'info'
      );
      return;
    }
    if (totals.subtotal < found.minSpend) {
      showToast(
        isBn
          ? `${found.code} এর জন্য ন্যূনতম খরচ ${formatBDT(found.minSpend)}।`
          : `Minimum spend for ${found.code} is ${formatBDT(found.minSpend)}.`,
        'info'
      );
      return;
    }
    setAppliedCoupon(found);
    showToast(isBn ? `কুপন ${found.code} প্রয়োগ হয়েছে` : `Applied coupon ${found.code}`, 'success');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (cart.length === 0 || submitting || authLoading) return;
    if (!user?.id) {
      showToast(
        isBn
          ? 'অর্ডার করার জন্য অনুগ্রহ করে সাইন ইন করুন।'
          : 'Please sign in before placing an order.',
        'info'
      );
      navigate('/login', { replace: true, state: { from: '/checkout' } });
      return;
    }

    const normalizedItems = cart.map((i) => ({
      productId: i.id,
      name: i.name,
      variantId: i.variantId || null,
      variant: formatCartVariantLabel(i),
      quantity: i.quantity,
    }));
    const fullAddress = `${form.address}, ${form.area}, ${form.city}`;
    const fingerprint = JSON.stringify({
      userId: user.id,
      customerName: form.customerName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      address: fullAddress.trim(),
      deliveryMethod: form.deliveryMethod,
      paymentMethod: form.paymentMethod,
      couponCode: appliedCoupon?.code || '',
      items: [...normalizedItems]
        .map((i) => ({
          productId: i.productId,
          variantId: i.variantId,
          variant: i.variant,
          quantity: i.quantity,
        }))
        .sort((a, b) =>
          `${a.productId}:${a.variantId || ''}:${a.variant}`.localeCompare(
            `${b.productId}:${b.variantId || ''}:${b.variant}`
          )
        ),
    });

    if (idempotencyRef.current.fingerprint !== fingerprint || !idempotencyRef.current.key) {
      idempotencyRef.current = {
        fingerprint,
        key: makeCheckoutIdempotencyKey(),
      };
    }

    setSubmitting(true);
    try {
      const order = await placeCustomerOrder({
        customerName: form.customerName,
        phone: form.phone,
        email: form.email,
        address: fullAddress,
        paymentMethod: form.paymentMethod,
        deliveryMethod: form.deliveryMethod,
        couponCode: appliedCoupon?.code || '',
        idempotencyKey: idempotencyRef.current.key,
        items: normalizedItems,
      });
      idempotencyRef.current = { fingerprint: '', key: '' };
      setConfirmedOrder(order);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      // Keep idempotencyRef intact so retries reuse the same key; toast already shown by StoreContext
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full h-11 sm:h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400';

  if (confirmedOrder) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-14">
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
          <CheckCircle2 className="w-12 h-12 text-emerald-600 dark:text-emerald-400 mx-auto mb-3" />
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('checkout.confirmed')}</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
            {isBn
              ? `ধন্যবাদ, ${confirmedOrder.customerName}। আপনার অর্ডারটি সফলভাবে গ্রহণ করা হয়েছে।`
              : `Thank you, ${confirmedOrder.customerName}. Your order has been placed successfully.`}
          </p>
          <p className="mt-3 text-base font-mono font-bold text-[#0b63ce] dark:text-sky-400">{confirmedOrder.id}</p>

          <div className="mt-6 text-left border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">{isBn ? 'পেমেন্ট পদ্ধতি' : 'Payment Method'}</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100">{confirmedOrder.paymentMethod}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500 dark:text-slate-400">{isBn ? 'ডেলিভারি ঠিকানা' : 'Delivery To'}</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 text-right max-w-xs">
                {confirmedOrder.address}
              </span>
            </div>
            <div className="flex justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="font-bold text-slate-900 dark:text-slate-100">{isBn ? 'মোট পরিমাণ' : 'Total Amount'}</span>
              <span className="font-mono font-tabular font-bold text-slate-900 dark:text-slate-100">
                {formatBDT(confirmedOrder.total)}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap justify-center gap-3 mt-7">
            <Link to="/account" className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm">
              {t('checkout.trackAccount')}
            </Link>
            <Link to="/shop" className="btn-premium-outline px-5 py-2.5 rounded-xl text-sm">
              {t('cart.continue')}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('cart.empty')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-6">{t('cart.emptySub')}</p>
        <Link to="/shop" className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm">
          {t('cart.explore')}
        </Link>
      </div>
    );
  }

  if (!authLoading && !user?.id) {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-8 text-center">
          <Lock className="w-10 h-10 text-[#0b63ce] dark:text-sky-400 mx-auto mb-3" />
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            {isBn ? 'অর্ডার করতে সাইন ইন করুন' : 'Sign in to complete checkout'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-6">
            {isBn
              ? 'নিরাপদ অর্ডার ট্র্যাকিং ও স্টক সুরক্ষার জন্য আপনার অ্যাকাউন্টে সাইন ইন করা প্রয়োজন।'
              : 'Please sign in to your account before placing an order so your purchase and inventory are securely verified.'}
          </p>
          <Link
            to="/login"
            state={{ from: '/checkout' }}
            className="btn-premium-primary inline-flex items-center justify-center px-5 py-2.5 rounded-xl text-sm"
          >
            {isBn ? 'সাইন ইন করুন' : 'Sign in to continue'}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1380px] mx-auto px-4 py-8">
      <div className="mb-6">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">{t('checkout.title')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">{t('checkout.subtitle')}</p>
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-6 items-start">
        <div className="space-y-6">
          {/* Customer Details */}
          <section className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('checkout.step1')}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('checkout.fullName')}
                </label>
                <input
                  required
                  type="text"
                  value={form.customerName}
                  onChange={(e) => setForm({ ...form, customerName: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('checkout.phone')}
                </label>
                <input
                  required
                  type="tel"
                  placeholder="+880 17XX-XXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('checkout.email')}
                </label>
                <input
                  required
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('checkout.address')}
                </label>
                <input
                  required
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('checkout.city')}
                </label>
                <select
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className={inputCls}
                >
                  <option>Dhaka</option>
                  <option>Chattogram</option>
                  <option>Sylhet</option>
                  <option>Rajshahi</option>
                  <option>Khulna</option>
                  <option>Barishal</option>
                  <option>Rangpur</option>
                  <option>Mymensingh</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {t('checkout.area')}
                </label>
                <input
                  required
                  type="text"
                  value={form.area}
                  onChange={(e) => setForm({ ...form, area: e.target.value })}
                  className={inputCls}
                />
              </div>
            </div>
          </section>

          {/* Delivery Method */}
          <section className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" /> {t('checkout.step2')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {[
                {
                  id: 'Express Dhaka Courier',
                  desc: isBn
                    ? 'ঢাকার ভেতরে সেম/নেক্সট ডে (৳৫,০০০+ ফ্রি)'
                    : 'Same/Next day inside Dhaka (Free over ৳5,000)',
                },
                {
                  id: 'Nationwide Insured Courier',
                  desc: isBn
                    ? 'সারাদেশে ৪৮–৭২ ঘণ্টায় ডেলিভারি (৳১২০)'
                    : '48–72h delivery across Bangladesh (৳120)',
                },
              ].map((opt) => (
                <label
                  key={opt.id}
                  className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-3 transition-colors ${
                    form.deliveryMethod === opt.id
                      ? 'border-[#0b63ce] bg-blue-50/60 dark:bg-sky-500/15'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <input
                    type="radio"
                    name="deliveryMethod"
                    checked={form.deliveryMethod === opt.id}
                    onChange={() => setForm({ ...form, deliveryMethod: opt.id })}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{opt.id}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{opt.desc}</p>
                  </div>
                </label>
              ))}
            </div>
          </section>

          {/* Payment Method */}
          <section className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-3">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" /> {t('checkout.step3')}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {PAYMENT_OPTIONS.map((opt) => (
                <label
                  key={opt.id}
                  className={`p-3.5 rounded-xl border cursor-pointer flex items-start gap-3 transition-colors ${
                    form.paymentMethod === opt.id
                      ? 'border-[#0b63ce] bg-blue-50/60 dark:bg-sky-500/15'
                      : 'border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    checked={form.paymentMethod === opt.id}
                    onChange={() => setForm({ ...form, paymentMethod: opt.id })}
                    className="mt-1"
                  />
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{opt.id}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {isBn ? opt.descBn : opt.desc}
                    </p>
                  </div>
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* Order Summary Sidebar */}
        <aside className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 lg:sticky lg:top-28">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-100 dark:border-slate-800">
            {t('cart.orderSummary')}
          </h2>

          <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
            {cart.map((item) => (
              <div key={item.variantKey} className="flex justify-between gap-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{item.name}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Qty {item.quantity} · {item.color}
                  </p>
                </div>
                <span className="font-mono font-tabular font-semibold text-slate-900 dark:text-slate-100 shrink-0">
                  {formatBDT(item.price * item.quantity)}
                </span>
              </div>
            ))}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1.5">
              {t('checkout.coupon')}{' '}
              <span className="font-normal text-slate-400 dark:text-slate-500">{t('checkout.couponHint')}</span>
            </label>
            <div className="flex gap-2">
              <input
                type="text"
                value={couponInput}
                onChange={(e) => setCouponInput(e.target.value)}
                placeholder={t('checkout.enterCode')}
                className="flex-1 min-w-0 h-10 sm:h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-mono uppercase focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400"
              />
              <button
                type="button"
                onClick={handleApplyCoupon}
                className="btn-premium-secondary px-4 sm:px-3.5 h-10 sm:h-9 rounded-xl text-xs shrink-0"
              >
                {t('checkout.apply')}
              </button>
            </div>
            {appliedCoupon && (
              <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-1.5">
                {isBn ? 'প্রয়োগকৃত:' : 'Applied:'} {appliedCoupon.code}
              </p>
            )}
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">{t('cart.subtotal')}</span>
              <span className="font-mono font-tabular font-semibold text-slate-900 dark:text-slate-100">
                {formatBDT(totals.subtotal)}
              </span>
            </div>
            {totals.couponDiscount > 0 && (
              <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                <span>{isBn ? 'কুপন ছাড়' : 'Coupon discount'}</span>
                <span className="font-mono font-tabular font-semibold">-{formatBDT(totals.couponDiscount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-slate-300">{t('checkout.deliveryFee')}</span>
              <span className="font-mono font-tabular font-semibold text-slate-900 dark:text-slate-100">
                {totals.deliveryFee === 0 ? t('checkout.free') : formatBDT(totals.deliveryFee)}
              </span>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between items-baseline">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('checkout.totalPayable')}</span>
            <span className="text-xl font-bold font-mono font-tabular text-slate-900 dark:text-slate-100">
              {formatBDT(totals.total)}
            </span>
          </div>

          <button
            type="submit"
            disabled={submitting || authLoading}
            className="btn-premium-primary w-full min-h-[46px] py-3 rounded-xl text-sm disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {submitting
              ? isBn
                ? 'অর্ডার প্রক্রিয়াকরণ হচ্ছে...'
                : 'Placing order...'
              : t('checkout.placeOrder')}
          </button>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
            {t('checkout.protected')}
          </p>
        </aside>
      </form>
    </div>
  );
}
