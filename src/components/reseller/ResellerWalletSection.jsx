import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw,
  ShieldCheck,
  Wallet,
  AlertCircle,
  CheckCircle2,
  ArrowDownLeft,
  ArrowUpRight,
  Send,
  HelpCircle,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';

const PAYOUT_METHODS = ['bKash', 'Nagad', 'Rocket'];

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

function formatTxnType(type, isBn) {
  const labels = {
    order_earning: isBn ? 'অর্ডার কমিশন' : 'Order Commission',
    order_reversal: isBn ? 'অর্ডার রিভার্সাল' : 'Order Reversal',
    withdrawal_reserve: isBn ? 'উত্তোলন রিজার্ভ' : 'Withdrawal Reserve',
    withdrawal_release: isBn ? 'রিজার্ভ ফেরত' : 'Withdrawal Release',
    payout: isBn ? 'পেআউট সম্পন্ন' : 'Payout Paid',
    bonus: isBn ? 'বোনাস' : 'Bonus',
    adjustment: isBn ? 'ওয়ালেট সমন্বয়' : 'Wallet Adjustment',
  };
  return labels[type] || String(type || '—').replace(/_/g, ' ');
}

function formatSaleStatus(status, isBn) {
  const map = {
    Pending: isBn ? 'পেন্ডিং' : 'Pending',
    Earned: isBn ? 'অর্জিত' : 'Earned',
    Reversed: isBn ? 'রিভার্সড' : 'Reversed',
    Paid: isBn ? 'পরিশোধিত' : 'Paid',
  };
  return map[status] || status || 'Pending';
}

function makeIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `wd-${crypto.randomUUID()}`;
  }
  return `wd-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

export default function ResellerWalletSection({ isBn, statusLabel, backendReady, onWalletLoaded }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [schemaPending, setSchemaPending] = useState(false);
  const [data, setData] = useState(null);
  const [subTab, setSubTab] = useState('withdrawals');

  // Withdrawal request form state
  const [wdAmount, setWdAmount] = useState('');
  const [wdMethod, setWdMethod] = useState('bKash');
  const [wdAccount, setWdAccount] = useState('');
  const [wdNote, setWdNote] = useState('');
  const [wdBusy, setWdBusy] = useState(false);
  const [wdNotice, setWdNotice] = useState(null);
  const defaultsAppliedRef = useRef(false);

  // Keep ONE idempotency key per distinct submission attempt; reuse on retry after network error.
  const idempotencyRef = useRef({ fingerprint: '', key: '' });

  const loadWallet = useCallback(async () => {
    setLoading(true);
    setError('');
    setSchemaPending(false);
    try {
      const res = await apiClient.get('/api/reseller/wallet');
      if (res?.ok) {
        setData(res);
        if (onWalletLoaded && res.wallet) onWalletLoaded(res.wallet);
        if (!defaultsAppliedRef.current && res.wallet) {
          defaultsAppliedRef.current = true;
          if (PAYOUT_METHODS.includes(res.wallet.payoutMethod)) {
            setWdMethod(res.wallet.payoutMethod);
          }
          if (res.wallet.payoutAccount) {
            setWdAccount(res.wallet.payoutAccount);
          }
        }
      } else {
        setError(res?.error || (isBn ? 'ওয়ালেট লোড করা যায়নি।' : 'Failed to load wallet.'));
      }
    } catch (err) {
      if (err?.status === 503 || err?.data?.schemaReady === false) {
        setSchemaPending(true);
      }
      setError(err?.message || (isBn ? 'ওয়ালেট লোড করা যায়নি।' : 'Failed to load wallet.'));
    } finally {
      setLoading(false);
    }
  }, [isBn, onWalletLoaded]);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const wallet = data?.wallet || null;
  const sales = data?.sales || [];
  const transactions = data?.transactions || [];
  const withdrawals = data?.withdrawals || [];

  // Authoritative server/database balance fields — NEVER derived by summing wallet_transactions.
  const available = Number(wallet?.availableBalance ?? 0);
  const pending = Number(wallet?.pendingEarnings ?? 0);
  const totalEarnings = Number(wallet?.totalEarnings ?? 0);
  const reserved = Number(wallet?.reservedBalance ?? 0);
  const withdrawnTotal = Number(wallet?.withdrawnTotal ?? 0);
  const totalSales = Number(wallet?.totalSales ?? 0);
  const totalOrders = Number(wallet?.totalOrders ?? 0);

  const commissionTxns = useMemo(
    () => transactions.filter((tx) => tx.type === 'order_earning' || tx.type === 'order_reversal'),
    [transactions]
  );

  const handleWithdrawalSubmit = async (e) => {
    e.preventDefault();
    setWdNotice(null);

    const parsedAmount = Number(wdAmount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setWdNotice({
        type: 'error',
        text: isBn ? 'সঠিক ধনাত্মক উত্তোলনের পরিমাণ লিখুন।' : 'Enter a valid positive withdrawal amount.',
      });
      return;
    }
    if (Math.abs(parsedAmount * 100 - Math.round(parsedAmount * 100)) >= 1e-6) {
      setWdNotice({
        type: 'error',
        text: isBn ? 'সর্বোচ্চ ২ দশমিক ঘর পর্যন্ত পরিমাণ দিন।' : 'Amount may have at most 2 decimal places.',
      });
      return;
    }
    if (parsedAmount > available) {
      setWdNotice({
        type: 'error',
        text: isBn
          ? `উত্তোলনযোগ্য ব্যালেন্স (${formatBDT(available)}) এর বেশি অনুরোধ করা যাবে না।`
          : `Requested amount exceeds your Available Balance (${formatBDT(available)}).`,
      });
      return;
    }
    if (!PAYOUT_METHODS.includes(wdMethod)) {
      setWdNotice({
        type: 'error',
        text: isBn ? 'সঠিক পেআউট পদ্ধতি নির্বাচন করুন।' : 'Select a valid payout method.',
      });
      return;
    }
    const cleanAccount = wdAccount.trim();
    if (cleanAccount.length < 4) {
      setWdNotice({
        type: 'error',
        text: isBn ? 'সঠিক অ্যাকাউন্ট নম্বর লিখুন (কমপক্ষে ৪ অক্ষর)।' : 'Enter a valid payout account number (at least 4 characters).',
      });
      return;
    }
    const cleanNote = wdNote.trim();
    const fingerprint = JSON.stringify({
      amount: Number(parsedAmount.toFixed(2)),
      payoutMethod: wdMethod,
      payoutAccount: cleanAccount,
      note: cleanNote,
    });

    if (idempotencyRef.current.fingerprint !== fingerprint || !idempotencyRef.current.key) {
      idempotencyRef.current = {
        fingerprint,
        key: makeIdempotencyKey(),
      };
    }

    setWdBusy(true);
    try {
      const res = await apiClient.post('/api/reseller/withdrawals', {
        amount: Number(parsedAmount.toFixed(2)),
        payoutMethod: wdMethod,
        payoutAccount: cleanAccount,
        note: cleanNote,
        idempotencyKey: idempotencyRef.current.key,
      });

      if (res?.ok) {
        idempotencyRef.current = { fingerprint: '', key: '' };
        const wdNum = res?.withdrawal?.withdrawalNumber || '';
        setWdNotice({
          type: 'success',
          text: res.idempotentReplay
            ? isBn
              ? `এই উত্তোলন অনুরোধ (${wdNum}) আগেই জমা হয়েছে।`
              : `This withdrawal request (${wdNum}) was already submitted.`
            : isBn
              ? `উত্তোলন অনুরোধ ${wdNum} সফলভাবে জমা হয়েছে। পরিমাণটি রিজার্ভ ব্যালেন্সে স্থানান্তরিত হয়েছে এবং অ্যাডমিন পর্যালোচনার অপেক্ষায় আছে।`
              : `Withdrawal request ${wdNum} submitted. The amount has been moved to Reserved Balance pending Admin payout.`,
        });
        setWdAmount('');
        setWdNote('');
        setSubTab('withdrawals');
        await loadWallet();
      } else {
        setWdNotice({
          type: 'error',
          text: res?.error || (isBn ? 'উত্তোলন অনুরোধ জমা দেওয়া যায়নি।' : 'Failed to submit withdrawal request.'),
        });
      }
    } catch (err) {
      // Keep idempotencyRef intact so retrying the same submission reuses the exact same key.
      setWdNotice({
        type: 'error',
        text: err?.message || (isBn ? 'নেটওয়ার্ক সমস্যা হয়েছে। একই তথ্য দিয়ে আবার চেষ্টা করুন।' : 'Network error. Retry with the same details to safely resubmit.'),
      });
    } finally {
      setWdBusy(false);
    }
  };

  if (loading && !data) {
    return (
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center space-y-2">
        <RefreshCw className="w-5 h-5 mx-auto text-[#0b63ce] animate-spin" />
        <p className="text-sm text-slate-500 dark:text-slate-400">
          {isBn ? 'ওয়ালেট তথ্য লোড হচ্ছে...' : 'Loading wallet balances and ledger...'}
        </p>
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white dark:bg-[#0e1625] border border-amber-200 dark:border-amber-900/60 rounded-2xl p-6 space-y-3">
        <div className="flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1 text-sm">
            <h3 className="font-bold text-slate-900 dark:text-slate-100">
              {schemaPending
                ? isBn ? 'মাইগ্রেশন 010 প্রয়োজন' : 'Migration 010 Required'
                : isBn ? 'ওয়ালেট লোড করতে সমস্যা হয়েছে' : 'Unable to Load Reseller Wallet'}
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">{error}</p>
            {!backendReady && (
              <p className="text-[11px] text-slate-500">
                {isBn
                  ? 'সঠিক আর্থিক নিরাপত্তার জন্য কোনো কাল্পনিক ব্যালেন্স দেখানো হচ্ছে না।'
                  : 'No placeholder or simulated balances are shown.'}
              </p>
            )}
          </div>
        </div>
        <button
          type="button"
          onClick={loadWallet}
          className="btn-premium-outline h-9 px-3.5 rounded-lg text-xs inline-flex items-center gap-1.5"
        >
          <RefreshCw className="w-3.5 h-3.5" /> {isBn ? 'আবার চেষ্টা করুন' : 'Retry'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Wallet className="w-5 h-5 text-[#0b63ce] dark:text-sky-400" />
            {isBn ? 'রিসেলার ওয়ালেট ও উত্তোলন' : 'Reseller Wallet & Withdrawals'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn
              ? 'উত্তোলনযোগ্য ব্যালেন্স থেকে উত্তোলন অনুরোধ জমা দিন; অ্যাডমিন ম্যানুয়ালি অর্থ পাঠিয়ে স্ট্যাটাস আপডেট করবেন।'
              : 'Request withdrawals from Available Balance. Admin sends funds manually via bKash/Nagad/Rocket and updates the status.'}
          </p>
        </div>
        <button
          type="button"
          onClick={loadWallet}
          disabled={loading}
          className="btn-premium-outline h-9 px-3 rounded-lg text-xs inline-flex items-center gap-1.5 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isBn ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      {/* Policy banner */}
      <div className="bg-blue-50/70 dark:bg-sky-950/30 border border-blue-200/80 dark:border-sky-900 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 text-xs">
        <ShieldCheck className="w-5 h-5 text-[#0b63ce] dark:text-sky-400 shrink-0" />
        <div className="space-y-0.5 text-slate-700 dark:text-slate-300">
          <p className="font-semibold text-slate-900 dark:text-slate-100">
            {isBn ? 'কমিশন ও ম্যানুয়াল পেআউট নিয়ম' : 'Commission & Manual Withdrawal Policy'}
          </p>
          <p>
            {isBn
              ? 'উত্তোলন অনুরোধ জমা দিলে অর্থটি তাৎক্ষণিকভাবে Reserved Balance-এ সংরক্ষিত হয়। অ্যাডমিন bKash/Nagad/Rocket-এ টাকা পাঠিয়ে Paid চিহ্নিত করলে তা Total Withdrawn-এ যুক্ত হয়; বাতিল হলে সম্পূর্ণ অর্থ Available Balance-এ ফেরত আসে।'
              : 'Submitting a withdrawal moves the requested amount from Available Balance to Reserved Balance. Once Admin transfers funds manually and marks it Paid, it moves to Total Withdrawn. Rejected requests return the full amount to Available Balance.'}
          </p>
        </div>
      </div>

      {/* Authoritative Balance KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white dark:bg-[#0e1625] border border-emerald-200 dark:border-emerald-900/60 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'উত্তোলনযোগ্য ব্যালেন্স' : 'Available Balance'}
          </p>
          <p className={`text-lg sm:text-xl font-bold font-mono font-tabular mt-1 ${available < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
            {formatBDT(available)}
          </p>
          <p className="text-[10px] text-slate-400 mt-1">{isBn ? 'এখন উত্তোলনযোগ্য' : 'Ready to withdraw'}</p>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-indigo-200 dark:border-indigo-900/60 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'রিজার্ভ ব্যালেন্স' : 'Reserved Balance'}
          </p>
          <p className="text-lg sm:text-xl font-bold font-mono font-tabular text-indigo-700 dark:text-indigo-400 mt-1">
            {formatBDT(reserved)}
          </p>
          <p className="text-[10px] text-slate-400 mt-1">{isBn ? 'প্রক্রিয়াধীন অনুরোধে আটকে আছে' : 'Held for pending requests'}</p>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'মোট উত্তোলন' : 'Total Withdrawn'}
          </p>
          <p className="text-lg sm:text-xl font-bold font-mono font-tabular text-slate-900 dark:text-slate-100 mt-1">
            {formatBDT(withdrawnTotal)}
          </p>
          <p className="text-[10px] text-slate-400 mt-1">{isBn ? 'শুধুমাত্র পরিশোধিত অনুরোধ' : 'Paid withdrawals only'}</p>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-amber-200 dark:border-amber-900/60 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'পেন্ডিং আয়' : 'Pending Earnings'}
          </p>
          <p className="text-lg sm:text-xl font-bold font-mono font-tabular text-amber-700 dark:text-amber-400 mt-1">
            {formatBDT(pending)}
          </p>
          <p className="text-[10px] text-slate-400 mt-1">{isBn ? 'ডেলিভারি / পেমেন্ট বাকি' : 'Awaiting Delivered + Paid'}</p>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'মোট অর্জিত কমিশন' : 'Total Earnings'}
          </p>
          <p className="text-lg sm:text-xl font-bold font-mono font-tabular text-[#0b63ce] dark:text-sky-400 mt-1">
            {formatBDT(totalEarnings)}
          </p>
          <p className="text-[10px] text-slate-400 mt-1">{isBn ? 'সর্বমোট অর্জিত' : 'Cumulative earned'}</p>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'বিক্রয় / অর্ডার' : 'Sales / Orders'}
          </p>
          <p className="text-base sm:text-lg font-bold font-mono font-tabular text-slate-900 dark:text-slate-100 mt-1">
            {formatBDT(totalSales)}
          </p>
          <p className="text-[10px] text-slate-400 mt-1">{isBn ? `${totalOrders}টি অর্ডার` : `${totalOrders} order(s)`}</p>
        </div>
      </div>

      {/* Negative available balance recovery notice */}
      {available < 0 && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded-xl p-4 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <p>
            {isBn
              ? `রিটার্ন বা সমন্বয়ের কারণে আপনার ব্যালেন্সে ${formatBDT(Math.abs(available))} রিকভারি বাকি আছে। পরবর্তী কমিশন অর্জিত হলে এটি স্বয়ংক্রিয়ভাবে সমন্বয় হবে।`
              : `A return, refund, or adjustment created a ${formatBDT(Math.abs(available))} recovery balance. Future earned commissions will offset this automatically.`}
          </p>
        </div>
      )}

      {/* Withdrawal Request Form */}
      <form
        onSubmit={handleWithdrawalSubmit}
        className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'নতুন উত্তোলন অনুরোধ জমা দিন' : 'Request a Withdrawal'}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn
                ? 'পেমেন্ট ম্যানুয়ালি পাঠানো হয়। ট্রান্সফার সম্পন্ন হলে অ্যাডমিন Paid হিসেবে আপডেট করবেন।'
                : 'Payouts are sent manually by Admin outside the website. Do not submit duplicate requests.'}
            </p>
          </div>
          <span className="text-[11px] font-mono text-emerald-700 dark:text-emerald-400 font-semibold">
            {isBn ? 'সর্বোচ্চ:' : 'Max:'} {formatBDT(Math.max(0, available))}
          </span>
        </div>

        {wdNotice && (
          <div
            className={`rounded-xl px-3.5 py-2.5 text-xs flex items-start gap-2 border ${
              wdNotice.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
            }`}
          >
            {wdNotice.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{wdNotice.text}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isBn ? 'পরিমাণ (৳)' : 'Amount (৳)'}
            </label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              required
              disabled={wdBusy || available <= 0}
              value={wdAmount}
              onChange={(e) => setWdAmount(e.target.value)}
              placeholder={isBn ? 'যেমন: 1000' : 'e.g. 1000'}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isBn ? 'পেআউট পদ্ধতি' : 'Payout Method'}
            </label>
            <select
              value={wdMethod}
              disabled={wdBusy || available <= 0}
              onChange={(e) => setWdMethod(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-medium disabled:opacity-60"
            >
              {PAYOUT_METHODS.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isBn ? 'অ্যাকাউন্ট নম্বর' : 'Account Number'}
            </label>
            <input
              type="text"
              required
              maxLength={120}
              disabled={wdBusy || available <= 0}
              value={wdAccount}
              onChange={(e) => setWdAccount(e.target.value)}
              placeholder={isBn ? '01XXXXXXXXX' : '01XXXXXXXXX'}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono disabled:opacity-60"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              {isBn ? 'নোট (ঐচ্ছিক)' : 'Note (Optional)'}
            </label>
            <input
              type="text"
              maxLength={400}
              disabled={wdBusy || available <= 0}
              value={wdNote}
              onChange={(e) => setWdNote(e.target.value)}
              placeholder={isBn ? 'অতিরিক্ত তথ্য...' : 'Optional payout note'}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs disabled:opacity-60"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={wdBusy || available <= 0}
              className="w-full h-10 px-4 rounded-lg bg-[#0b63ce] hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              <Send className="w-3.5 h-3.5" />
              {wdBusy
                ? (isBn ? 'জমা হচ্ছে...' : 'Submitting...')
                : (isBn ? 'অনুরোধ জমা দিন' : 'Submit Request')}
            </button>
          </div>
        </div>
      </form>

      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-2">
        {[
          {
            id: 'withdrawals',
            label: isBn
              ? `উত্তোলন ইতিহাস (${withdrawals.length})`
              : `Withdrawal History (${withdrawals.length})`,
          },
          {
            id: 'ledger',
            label: isBn
              ? `লেনদেন ইতিহাস (${transactions.length})`
              : `Transaction History (${transactions.length})`,
          },
          {
            id: 'sales',
            label: isBn
              ? `কমিশন ইতিহাস (${sales.length})`
              : `Sales & Commissions (${sales.length})`,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubTab(tab.id)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              subTab === tab.id
                ? 'bg-[#0b63ce] text-white'
                : 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Withdrawal History (NO Accept/Confirm/Mark Received buttons for resellers) */}
      {subTab === 'withdrawals' && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {withdrawals.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isBn ? 'এখনো কোনো উত্তোলন অনুরোধ জমা দেওয়া হয়নি।' : 'No withdrawal requests submitted yet.'}
            </p>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {withdrawals.map((wd) => (
                  <div key={wd.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {wd.withdrawalNumber}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(wd.status)}`}>
                        {statusLabel(wd.status)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-slate-500 font-mono">
                        {wd.payoutMethod} · {wd.payoutAccount}
                      </span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {formatBDT(wd.amount)}
                      </span>
                    </div>
                    {wd.status === 'Paid' && wd.paymentReference && (
                      <p className="text-emerald-700 dark:text-emerald-400 font-mono">
                        TrxID: {wd.paymentReference}
                      </p>
                    )}
                    {wd.status === 'Rejected' && wd.rejectionReason && (
                      <p className="text-rose-600 dark:text-rose-400">
                        {isBn ? 'কারণ:' : 'Reason:'} {wd.rejectionReason}
                      </p>
                    )}
                    <div className="flex items-center justify-between pt-1 text-[11px] text-slate-400">
                      <span className="font-mono">{formatDateTime(wd.createdAt)}</span>
                      {wd.status === 'Paid' && (
                        <Link
                          to="/reseller?tab=support"
                          className="inline-flex items-center gap-1 font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline"
                        >
                          <HelpCircle className="w-3 h-3" />
                          {isBn ? 'সমস্যা?' : 'Issue?'}
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[760px] text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 dark:text-slate-400 text-left">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'উত্তোলন নং' : 'Withdrawal #'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'পদ্ধতি ও অ্যাকাউন্ট' : 'Method & Account'}</th>
                      <th className="px-4 py-3 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'TrxID / কারণ' : 'Reference / Reason'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'তারিখ' : 'Requested'}</th>
                      <th className="px-4 py-3 font-semibold text-right">{isBn ? 'সহায়তা' : 'Support'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {withdrawals.map((wd) => (
                      <tr key={wd.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {wd.withdrawalNumber}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="font-medium text-slate-800 dark:text-slate-200">{wd.payoutMethod}</span>
                          <span className="block font-mono text-[11px] text-slate-500">{wd.payoutAccount}</span>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-right whitespace-nowrap text-slate-900 dark:text-slate-100">
                          {formatBDT(wd.amount)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(wd.status)}`}>
                            {statusLabel(wd.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 max-w-[260px]">
                          {wd.status === 'Paid' ? (
                            <span className="font-mono text-emerald-700 dark:text-emerald-400">
                              {wd.paymentReference ? `TrxID: ${wd.paymentReference}` : (isBn ? 'পরিশোধিত' : 'Paid')}
                            </span>
                          ) : wd.status === 'Rejected' ? (
                            <span className="text-rose-600 dark:text-rose-400">
                              {wd.rejectionReason || '—'}
                            </span>
                          ) : (
                            <span className="text-slate-400">{wd.note || (isBn ? 'পর্যালোচনাধীন' : 'Pending review')}</span>
                          )}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatDateTime(wd.createdAt)}
                        </td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {wd.status === 'Paid' ? (
                            <Link
                              to="/reseller?tab=support"
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline"
                            >
                              <HelpCircle className="w-3.5 h-3.5" />
                              {isBn ? 'সহায়তা' : 'Report Issue'}
                            </Link>
                          ) : (
                            <span className="text-slate-300 dark:text-slate-600">—</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Transaction History */}
      {subTab === 'ledger' && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {transactions.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isBn ? 'এখনো কোনো ওয়ালেট লেনদেন রেকর্ড হয়নি।' : 'No wallet transactions recorded yet.'}
            </p>
          ) : (
            <>
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((txn) => (
                  <div key={txn.id} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {txn.referenceId || String(txn.id).slice(0, 8)}
                      </span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(txn.status)}`}>
                        {statusLabel(txn.status)}
                      </span>
                    </div>
                    <p className="font-semibold text-slate-800 dark:text-slate-200">{formatTxnType(txn.type, isBn)}</p>
                    <p className="text-slate-500 dark:text-slate-400">{txn.description}</p>
                    <div className="flex justify-between pt-1 font-mono font-tabular">
                      <span className="text-slate-400">{formatDateTime(txn.createdAt)}</span>
                      <span className={txn.amount < 0 ? 'font-bold text-rose-600' : 'font-bold text-emerald-700 dark:text-emerald-400'}>
                        {txn.amount > 0 ? '+' : ''}{formatBDT(txn.amount)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full min-w-[720px] text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 dark:text-slate-400 text-left">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'রেফারেন্স' : 'Reference'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'ধরন' : 'Type'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'বিবরণ' : 'Description'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                      <th className="px-4 py-3 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'তারিখ' : 'Created'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {transactions.map((txn) => (
                      <tr key={txn.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {txn.referenceId || String(txn.id).slice(0, 8)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 font-medium text-slate-700 dark:text-slate-300">
                            {txn.amount >= 0 ? (
                              <ArrowDownLeft className="w-3.5 h-3.5 text-emerald-500" />
                            ) : (
                              <ArrowUpRight className="w-3.5 h-3.5 text-rose-500" />
                            )}
                            {formatTxnType(txn.type, isBn)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-[320px]">
                          {txn.description}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(txn.status)}`}>
                            {statusLabel(txn.status)}
                          </span>
                        </td>
                        <td className={`px-4 py-3 font-mono font-tabular font-bold text-right whitespace-nowrap ${txn.amount < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {txn.amount > 0 ? '+' : ''}{formatBDT(txn.amount)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatDateTime(txn.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {/* Sales & Commission History */}
      {subTab === 'sales' && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          {sales.length === 0 ? (
            <p className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isBn ? 'এখনো কোনো রিসেলার বিক্রয় বা কমিশন রেকর্ড নেই।' : 'No reseller sales or commission records yet.'}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-xs">
                <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left">
                  <tr>
                    <th className="px-5 py-3 font-semibold">{isBn ? 'অর্ডার' : 'Order'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'অর্ডার / পেমেন্ট' : 'Order / Payment'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'কমিশন অবস্থা' : 'Commission Status'}</th>
                    <th className="px-4 py-3 font-semibold text-right">{isBn ? 'বিক্রয়' : 'Gross Sale'}</th>
                    <th className="px-4 py-3 font-semibold text-right">{isBn ? 'পাইকারি খরচ' : 'Wholesale Cost'}</th>
                    <th className="px-4 py-3 font-semibold text-right">{isBn ? 'কমিশন' : 'Commission'}</th>
                    <th className="px-5 py-3 font-semibold">{isBn ? 'তারিখ' : 'Date'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {sales.map((s) => (
                    <tr key={s.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="px-5 py-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        {s.orderNumber}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                        {s.orderStatus ? statusLabel(s.orderStatus) : '—'}
                        <span className="block text-[10px] text-slate-400">
                          {isBn ? 'পেমেন্ট:' : 'Payment:'} {s.paymentStatus ? statusLabel(s.paymentStatus) : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(s.saleStatus)}`}>
                          {formatSaleStatus(s.saleStatus, isBn)}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-right">{formatBDT(s.grossSale)}</td>
                      <td className="px-4 py-3 font-mono text-right text-slate-500">{formatBDT(s.wholesaleCost)}</td>
                      <td className="px-4 py-3 font-mono font-bold text-right text-emerald-700 dark:text-emerald-400">
                        {formatBDT(s.earningAmount)}
                      </td>
                      <td className="px-5 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                        {formatDateTime(s.creditedAt || s.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {commissionTxns.length > 0 && (
            <div className="px-5 py-2.5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500">
              {isBn
                ? `${commissionTxns.length}টি কমিশন/রিভার্সাল লেজার এন্ট্রি রেকর্ড আছে।`
                : `${commissionTxns.length} commission/reversal ledger entries recorded.`}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
