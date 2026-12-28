import { useState, useMemo, useCallback, useEffect } from 'react';
import {
  CheckCircle2,
  XCircle,
  RefreshCw,
  AlertCircle,
  X,
  Wallet,
  Search,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

const LEDGER_PAGE_SIZE = 20;

const WALLET_TYPE_OPTIONS = [
  { value: 'all', en: 'All Types', bn: 'সব ধরন' },
  { value: 'order_payment', en: 'Order Payment', bn: 'অর্ডার পেমেন্ট' },
  { value: 'order_earning', en: 'Commission Earned', bn: 'অর্জিত কমিশন' },
  { value: 'order_reversal', en: 'Commission Reversal', bn: 'কমিশন রিভার্সাল' },
  { value: 'payout', en: 'Reseller Payout', bn: 'রিসেলার পেআউট' },
  { value: 'withdrawal_reserve', en: 'Withdrawal Reserve', bn: 'উত্তোলন রিজার্ভ' },
  { value: 'withdrawal_release', en: 'Withdrawal Release', bn: 'উত্তোলন রিলিজ' },
  { value: 'bonus', en: 'Bonus', bn: 'বোনাস' },
  { value: 'adjustment', en: 'Adjustment', bn: 'সমন্বয়' },
];

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

function getDateOnly(value) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 10);
  return d.toISOString().slice(0, 10);
}

function getFinanceStatusStyles(status = '') {
  switch (status) {
    case 'Earned':
      return 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/60';
    case 'Reserved':
      return 'text-blue-700 bg-blue-50 dark:text-sky-300 dark:bg-sky-950/60';
    case 'Reversed':
    case 'Partially Reversed':
      return 'text-rose-700 bg-rose-50 dark:text-rose-300 dark:bg-rose-950/60';
    default:
      return getStatusStyles(status);
  }
}

function formatLedgerTypeLabel(row, isBn) {
  const type = row.transactionType || '';
  if (type === 'order_payment') {
    if (row.partyRole === 'reseller_order') {
      return isBn ? 'রিসেলার অর্ডার পেমেন্ট' : 'Reseller Order Payment';
    }
    return isBn ? 'কাস্টমার অর্ডার পেমেন্ট' : 'Order Payment';
  }
  const found = WALLET_TYPE_OPTIONS.find((opt) => opt.value === type);
  if (found) return isBn ? found.bn : found.en;
  return row.typeLabel || type || '—';
}

function formatLedgerAmount(row) {
  const numeric = Number(row.amount || 0);
  if (row.source === 'order') {
    return formatBDT(Math.abs(numeric));
  }
  if (numeric > 0) return `+${formatBDT(numeric)}`;
  if (numeric < 0) return `-${formatBDT(Math.abs(numeric))}`;
  return formatBDT(0);
}

function getLedgerAmountTone(row) {
  const numeric = Number(row.amount || 0);
  if (row.source === 'order') {
    if (row.status === 'Success' || row.paymentStatus === 'Paid') {
      return 'text-emerald-600 dark:text-emerald-400';
    }
    if (row.status === 'Pending') {
      return 'text-amber-600 dark:text-amber-400';
    }
    if (row.status === 'Failed' || row.status === 'Refunded') {
      return 'text-rose-600 dark:text-rose-400';
    }
    return 'text-slate-900 dark:text-slate-100';
  }
  if (row.transactionType === 'withdrawal_reserve') {
    return 'text-amber-600 dark:text-amber-400';
  }
  if (numeric > 0) return 'text-emerald-600 dark:text-emerald-400';
  if (numeric < 0) return 'text-rose-600 dark:text-rose-400';
  return 'text-slate-900 dark:text-slate-100';
}

function getTypeBadgeClass(row) {
  switch (row.transactionType) {
    case 'order_payment':
      return 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/40 dark:text-sky-300 dark:border-sky-900/60';
    case 'order_earning':
    case 'bonus':
    case 'withdrawal_release':
      return 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900/60';
    case 'withdrawal_reserve':
      return 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900/60';
    case 'payout':
    case 'order_reversal':
      return 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-900/60';
    default:
      return 'bg-slate-50 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';
  }
}

export default function AdminFinance() {
  const { payments, refunds, transactions, orders, backendReady, settleResellerPayout, updateRefundStatus } = useStore();
  const { isBn, statusLabel } = useLanguage();

  // Ledger filter state
  const [payFilter, setPayFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [ledgerPage, setLedgerPage] = useState(1);

  // Commission / Payout tab switcher (live backend mode)
  const [resellerTab, setResellerTab] = useState('commissions'); // 'commissions' | 'payouts'

  const [confirmState, setConfirmState] = useState(null);

  // Live Finance API state (GET /api/admin/finance)
  const [financeData, setFinanceData] = useState(null);
  const [financeLoading, setFinanceLoading] = useState(false);
  const [financeError, setFinanceError] = useState('');
  const [financeSchemaMissing, setFinanceSchemaMissing] = useState(false);

  // Reseller withdrawal requests queue (Migration 010)
  const [wdFilter, setWdFilter] = useState('Pending');
  const [withdrawals, setWithdrawals] = useState([]);
  const [wdLoading, setWdLoading] = useState(false);
  const [wdError, setWdError] = useState('');
  const [wdSchemaMissing, setWdSchemaMissing] = useState(false);
  const [wdNotice, setWdNotice] = useState(null);

  // Review modal state
  const [reviewTarget, setReviewTarget] = useState(null); // { wd, mode: 'mark_paid' | 'reject' }
  const [paymentRef, setPaymentRef] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [reviewBusy, setReviewBusy] = useState(false);

  const loadFinance = useCallback(async () => {
    if (!backendReady) {
      setFinanceData(null);
      setFinanceError('');
      setFinanceSchemaMissing(false);
      return;
    }
    setFinanceLoading(true);
    setFinanceError('');
    setFinanceSchemaMissing(false);
    try {
      const res = await apiClient.get('/api/admin/finance');
      if (res?.ok) {
        setFinanceData({
          summary: res.summary || null,
          pendingWithdrawalCount: Number(res.pendingWithdrawalCount ?? res.summary?.pendingWithdrawals ?? 0),
          ledger: Array.isArray(res.ledger) ? res.ledger : [],
          refunds: Array.isArray(res.refunds) ? res.refunds : [],
          commissions: Array.isArray(res.commissions) ? res.commissions : [],
          payouts: Array.isArray(res.payouts) ? res.payouts : [],
          meta: res.meta || null,
        });
      } else {
        setFinanceData(null);
        setFinanceError(res?.error || (isBn ? 'ফিন্যান্স তথ্য লোড করা যায়নি।' : 'Failed to load finance dashboard data.'));
      }
    } catch (err) {
      setFinanceData(null);
      if (err?.status === 503 || err?.data?.schemaReady === false) {
        setFinanceSchemaMissing(true);
      }
      setFinanceError(err?.message || (isBn ? 'ফিন্যান্স তথ্য লোড করা যায়নি।' : 'Failed to load finance dashboard data.'));
    } finally {
      setFinanceLoading(false);
    }
  }, [backendReady, isBn]);

  const loadWithdrawals = useCallback(async () => {
    if (!backendReady) {
      setWithdrawals([]);
      return;
    }
    setWdLoading(true);
    setWdError('');
    setWdSchemaMissing(false);
    try {
      const params = new URLSearchParams();
      if (wdFilter !== 'all') params.set('status', wdFilter);
      const res = await apiClient.get(`/api/admin/withdrawals?${params.toString()}`);
      if (res?.ok && Array.isArray(res.withdrawals)) {
        setWithdrawals(res.withdrawals);
      } else {
        setWdError(res?.error || (isBn ? 'উত্তোলন তালিকা লোড করা যায়নি।' : 'Failed to load withdrawal requests.'));
      }
    } catch (err) {
      if (err?.status === 503 || err?.data?.schemaReady === false) {
        setWdSchemaMissing(true);
      }
      setWdError(err?.message || (isBn ? 'উত্তোলন তালিকা লোড করা যায়নি।' : 'Failed to load withdrawal requests.'));
    } finally {
      setWdLoading(false);
    }
  }, [backendReady, wdFilter, isBn]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  useEffect(() => {
    loadWithdrawals();
  }, [loadWithdrawals]);

  useEffect(() => {
    setLedgerPage(1);
  }, [payFilter, typeFilter, dateFrom, dateTo, searchQuery, backendReady]);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadFinance(), loadWithdrawals()]);
  }, [loadFinance, loadWithdrawals]);

  const openReview = (wd, mode) => {
    setReviewTarget({ wd, mode });
    setPaymentRef('');
    setAdminNote('');
    setRejectionReason('');
    setReviewError('');
  };

  const handlePrepareReview = (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const { wd, mode } = reviewTarget;
    if (mode === 'reject' && rejectionReason.trim().length < 3) {
      setReviewError(isBn ? 'প্রত্যাখ্যানের কারণ (কমপক্ষে ৩ অক্ষর) আবশ্যক।' : 'Rejection reason (at least 3 characters) is required.');
      return;
    }
    setReviewError('');
    setConfirmState({
      title: mode === 'mark_paid'
        ? (isBn ? 'ম্যানুয়াল ট্রান্সফার নিশ্চিত করে Paid করবেন?' : 'Confirm External Transfer & Mark Paid?')
        : (isBn ? 'উত্তোলন অনুরোধ প্রত্যাখ্যান করবেন?' : 'Reject Withdrawal Request?'),
      message: mode === 'mark_paid'
        ? (isBn
            ? `আপনি কি ইতিমধ্যে ${wd.payoutMethod} (${wd.payoutAccount})-এ ${formatBDT(wd.amount)} ম্যানুয়ালি পাঠিয়েছেন? এই ওয়েবসাইট স্বয়ংক্রিয়ভাবে টাকা পাঠায় না।`
            : `Confirm you have ALREADY manually sent ${formatBDT(wd.amount)} to ${wd.payoutMethod} (${wd.payoutAccount}). The website does NOT transfer money automatically.`)
        : (isBn
            ? `${wd.withdrawalNumber} (${formatBDT(wd.amount)}) প্রত্যাখ্যান করা হবে এবং রিজার্ভকৃত অর্থ Available Balance-এ একবার ফেরত দেওয়া হবে।`
            : `Reject ${wd.withdrawalNumber} (${formatBDT(wd.amount)}) and refund the reserved amount to Available Balance exactly once.`),
      confirmLabel: mode === 'mark_paid' ? (isBn ? 'হ্যাঁ, Paid করুন' : 'Yes, Mark Paid') : (isBn ? 'প্রত্যাখ্যান করুন' : 'Confirm Reject'),
      variant: mode === 'mark_paid' ? 'primary' : 'danger',
      onConfirm: async () => {
        setReviewBusy(true);
        try {
          const res = await apiClient.post(`/api/admin/withdrawals/${encodeURIComponent(wd.id)}/review`, {
            action: mode,
            paymentReference: mode === 'mark_paid' ? paymentRef.trim() : '',
            adminNote: adminNote.trim(),
            rejectionReason: mode === 'reject' ? rejectionReason.trim() : '',
          });
          if (!res?.ok) {
            setReviewError(res?.error || 'Action failed.');
            setConfirmState(null);
            return;
          }
          setWdNotice({
            type: 'success',
            text: mode === 'mark_paid'
              ? (isBn ? `${wd.withdrawalNumber} সফলভাবে Paid হিসেবে আপডেট হয়েছে।` : `${wd.withdrawalNumber} marked as Paid.`)
              : (isBn ? `${wd.withdrawalNumber} প্রত্যাখ্যান ও রিজার্ভ অর্থ ফেরত হয়েছে।` : `${wd.withdrawalNumber} rejected and reserve refunded.`),
          });
          setConfirmState(null);
          setReviewTarget(null);
          await refreshAll();
        } catch (err) {
          setReviewError(err?.message || 'Action failed.');
          setConfirmState(null);
        } finally {
          setReviewBusy(false);
        }
      },
    });
  };

  const pendingWithdrawalsCountFallback = useMemo(
    () => withdrawals.filter((w) => w.status === 'Pending').length,
    [withdrawals]
  );

  const summary = useMemo(() => {
    if (backendReady) {
      const s = financeData?.summary;
      if (s) {
        return {
          collected: Number(s.collectedRevenue || 0),
          pending: Number(s.outstandingPayments || 0),
          refunded: Number(s.totalRefunds || 0),
          commissionPending: Number(s.pendingWithdrawals ?? financeData?.pendingWithdrawalCount ?? 0),
          deliveryRevenue: Number(s.deliveryRevenue || 0),
          hasData: true,
        };
      }
      return {
        collected: 0,
        pending: 0,
        refunded: 0,
        commissionPending: wdFilter === 'Pending' || wdFilter === 'all' ? pendingWithdrawalsCountFallback : null,
        deliveryRevenue: 0,
        hasData: false,
      };
    }

    const collected = payments.filter((p) => p.status === 'Success').reduce((s, p) => s + Number(p.amount || 0), 0);
    const pending = payments.filter((p) => p.status === 'Pending').reduce((s, p) => s + Number(p.amount || 0), 0);
    const refunded = refunds.reduce((s, r) => s + Number(r.amount || 0), 0);
    const commissionPending = transactions.filter((t) => t.status === 'Pending').reduce((s, t) => s + Number(t.amount || 0), 0);
    const deliveryRevenue = orders.reduce((s, o) => s + Number(o.deliveryFee || 0), 0);
    return { collected, pending, refunded, commissionPending, deliveryRevenue, hasData: true };
  }, [backendReady, financeData, wdFilter, pendingWithdrawalsCountFallback, payments, refunds, transactions, orders]);

  // Unified filtered live ledger (backendReady === true)
  const filteredLiveLedger = useMemo(() => {
    if (!backendReady || !financeData) return [];
    const q = searchQuery.trim().toLowerCase();
    return financeData.ledger.filter((row) => {
      if (payFilter !== 'all' && row.status !== payFilter) return false;
      if (typeFilter !== 'all' && row.transactionType !== typeFilter) return false;
      if (dateFrom || dateTo) {
        const day = getDateOnly(row.date);
        if (!day) return false;
        if (dateFrom && day < dateFrom) return false;
        if (dateTo && day > dateTo) return false;
      }
      if (q) {
        const haystack = [
          row.id,
          row.orderId,
          row.withdrawalId,
          row.referenceId,
          row.partyName,
          row.description,
          row.paymentMethod,
          row.paymentReference,
          row.typeLabel,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [backendReady, financeData, payFilter, typeFilter, dateFrom, dateTo, searchQuery]);

  const totalLedgerPages = Math.max(1, Math.ceil(filteredLiveLedger.length / LEDGER_PAGE_SIZE));
  const safeLedgerPage = Math.min(ledgerPage, totalLedgerPages);
  const pagedLiveLedger = useMemo(() => {
    const start = (safeLedgerPage - 1) * LEDGER_PAGE_SIZE;
    return filteredLiveLedger.slice(start, start + LEDGER_PAGE_SIZE);
  }, [filteredLiveLedger, safeLedgerPage]);

  // Legacy localStorage filtered payments (backendReady === false)
  const filteredPayments = useMemo(() => {
    if (payFilter === 'all') return payments;
    return payments.filter((p) => p.status === payFilter);
  }, [payments, payFilter]);

  const liveRefunds = backendReady ? financeData?.refunds || [] : [];
  const liveCommissions = backendReady ? financeData?.commissions || [] : [];
  const livePayouts = backendReady ? financeData?.payouts || [] : [];
  const truncatedAny = Boolean(
    financeData?.meta?.truncated &&
      Object.values(financeData.meta.truncated).some(Boolean)
  );

  return (
    <div className="space-y-5">
      {/* Live Finance Error Banner */}
      {backendReady && financeError && (
        <div className="rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 p-4 text-xs text-rose-800 dark:text-rose-300 flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">
                {financeSchemaMissing
                  ? (isBn ? 'ফিন্যান্স ডাটাবেস স্কিমা অনুপস্থিত' : 'Finance Database Schema Missing')
                  : (isBn ? 'ফিন্যান্স তথ্য লোড করা যায়নি' : 'Failed to Load Finance Data')}
              </p>
              <p className="mt-0.5">{financeError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={refreshAll}
            disabled={financeLoading}
            className="px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-300 font-semibold inline-flex items-center gap-1.5 hover:bg-rose-100/60 dark:hover:bg-rose-900/40 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${financeLoading ? 'animate-spin' : ''}`} />
            {isBn ? 'পুনরায় চেষ্টা করুন' : 'Retry'}
          </button>
        </div>
      )}

      {backendReady && truncatedAny && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 px-4 py-2.5 text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {isBn
              ? 'রেকর্ড সংখ্যা সর্বোচ্চ সীমায় পৌঁছেছে (প্রতি টেবিলে ১০,০০০টি সাম্প্রতিক সারি দেখানো হচ্ছে)।'
              : 'Record count reached the 10,000-row safety cap for at least one table; totals reflect the most recent rows.'}
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {[
          {
            label: isBn ? 'সংগৃহীত রাজস্ব' : 'Collected Revenue',
            value: backendReady && !summary.hasData ? (financeLoading ? '…' : '—') : formatBDT(summary.collected),
            sub: backendReady && financeData?.summary
              ? (isBn ? `${financeData.summary.paidOrderCount || 0}টি Paid অর্ডার` : `${financeData.summary.paidOrderCount || 0} Paid orders`)
              : null,
            color: 'text-emerald-600',
          },
          {
            label: isBn ? 'বকেয়া পেমেন্ট' : 'Pending Payments',
            value: backendReady && !summary.hasData ? (financeLoading ? '…' : '—') : formatBDT(summary.pending),
            sub: backendReady && financeData?.summary
              ? (isBn ? `${financeData.summary.pendingOrderCount || 0}টি Pending অর্ডার` : `${financeData.summary.pendingOrderCount || 0} Pending orders`)
              : null,
            color: 'text-amber-600',
          },
          {
            label: isBn ? 'মোট রিফান্ড' : 'Total Refunds',
            value: backendReady && !summary.hasData ? (financeLoading ? '…' : '—') : formatBDT(summary.refunded),
            sub: backendReady && financeData?.summary
              ? (isBn ? `${financeData.summary.refundCompletedCount || 0}টি সম্পন্ন` : `${financeData.summary.refundCompletedCount || 0} completed`)
              : null,
            color: 'text-rose-600',
          },
          {
            label: backendReady
              ? (isBn ? 'অপেক্ষমাণ উত্তোলন' : 'Pending Withdrawals')
              : (isBn ? 'বকেয়া পেআউট' : 'Pending Payouts'),
            value: backendReady
              ? (summary.commissionPending === null ? (financeLoading ? '…' : '—') : String(summary.commissionPending))
              : formatBDT(summary.commissionPending),
            sub: backendReady && financeData?.summary
              ? formatBDT(financeData.summary.pendingWithdrawalAmount || 0)
              : null,
            color: 'text-[#0b63ce] dark:text-sky-400',
          },
          {
            label: isBn ? 'ডেলিভারি রাজস্ব' : 'Delivery Revenue',
            value: backendReady && !summary.hasData ? (financeLoading ? '…' : '—') : formatBDT(summary.deliveryRevenue),
            sub: null,
          },
        ].map((k) => (
          <div key={k.label} className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-4">
            <p className="text-[11px] text-slate-500">{k.label}</p>
            <p className={`text-lg font-bold font-mono mt-1 ${k.color || 'text-slate-900 dark:text-slate-100'}`}>{k.value}</p>
            {k.sub && <p className="text-[10px] text-slate-400 mt-0.5 font-mono">{k.sub}</p>}
          </div>
        ))}
      </div>

      {/* Reseller Withdrawal Requests Queue (Migration 010) */}
      {backendReady && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Wallet className="w-4 h-4 text-[#0b63ce]" />
                {isBn ? 'রিসেলার উত্তোলন অনুরোধ কিউ' : 'Reseller Withdrawal Requests'}
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {isBn
                  ? 'প্রথমে ব্যক্তিগত bKash/Nagad/Rocket থেকে ম্যানুয়ালি টাকা পাঠান, তারপর Mark Paid-এ ক্লিক করুন।'
                  : 'Send money manually via personal bKash/Nagad/Rocket FIRST, then click Mark Paid with optional TrxID.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {['Pending', 'Paid', 'Rejected', 'all'].map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setWdFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                    wdFilter === f
                      ? 'bg-[#0b63ce] text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f === 'all' ? (isBn ? 'সব' : 'All') : statusLabel(f)}
                </button>
              ))}
              <button
                type="button"
                onClick={refreshAll}
                disabled={wdLoading || financeLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                aria-label="Refresh withdrawals and finance"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${wdLoading || financeLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {wdNotice && (
            <div
              className={`mx-5 mt-4 rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 border ${
                wdNotice.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900/60 text-emerald-800 dark:text-emerald-300'
                  : 'bg-rose-50 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-300'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{wdNotice.text}</span>
            </div>
          )}

          {wdError && (
            <div className="m-5 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 p-4 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">
                  {wdSchemaMissing
                    ? (isBn ? 'মাইগ্রেশন 010 প্রয়োগ করা হয়নি' : 'Migration 010 Not Applied Yet')
                    : (isBn ? 'লোড করতে সমস্যা হয়েছে' : 'Failed to Load Withdrawals')}
                </p>
                <p className="mt-0.5">{wdError}</p>
              </div>
            </div>
          )}

          {!wdError && withdrawals.length === 0 ? (
            <p className="p-8 text-xs text-slate-400 text-center">
              {wdLoading
                ? (isBn ? 'লোড হচ্ছে...' : 'Loading withdrawal requests...')
                : (isBn ? 'এই ফিল্টারে কোনো উত্তোলন অনুরোধ নেই।' : 'No withdrawal requests found for this filter.')}
            </p>
          ) : !wdError && (
            <>
              {/* Mobile cards */}
              <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                {withdrawals.map((wd) => (
                  <div key={wd.id} className="p-4 space-y-2 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-mono font-bold text-slate-900 dark:text-slate-100">{wd.withdrawalNumber}</p>
                        <p className="text-slate-600 dark:text-slate-300 font-medium">
                          {wd.resellerName || wd.businessName || '—'} · <span className="font-mono text-slate-400">{wd.resellerCode || '—'}</span>
                        </p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${getStatusStyles(wd.status)}`}>
                        {statusLabel(wd.status)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-slate-500">{wd.payoutMethod} · {wd.payoutAccount}</span>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{formatBDT(wd.amount)}</span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-400">{formatDateTime(wd.createdAt)}</p>
                    {wd.status === 'Paid' && wd.paymentReference && (
                      <p className="font-mono text-emerald-700 dark:text-emerald-400">TrxID: {wd.paymentReference}</p>
                    )}
                    {wd.status === 'Rejected' && wd.rejectionReason && (
                      <p className="text-rose-600 dark:text-rose-400">{isBn ? 'কারণ:' : 'Reason:'} {wd.rejectionReason}</p>
                    )}
                    {wd.status === 'Pending' && (
                      <div className="flex gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => openReview(wd, 'mark_paid')}
                          className="flex-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> {isBn ? 'Paid করুন' : 'Mark Paid'}
                        </button>
                        <button
                          type="button"
                          onClick={() => openReview(wd, 'reject')}
                          className="flex-1 h-9 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> {isBn ? 'প্রত্যাখ্যান' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block touch-scroll-x">
                <table className="w-full min-w-[880px] text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left">
                    <tr>
                      <th className="px-5 py-3 font-semibold">{isBn ? 'উত্তোলন নং' : 'Withdrawal #'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'রিসেলার' : 'Reseller'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'পদ্ধতি ও অ্যাকাউন্ট' : 'Method & Account'}</th>
                      <th className="px-4 py-3 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'তারিখ' : 'Requested'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                      <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {withdrawals.map((wd) => (
                      <tr key={wd.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {wd.withdrawalNumber}
                        </td>
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{wd.resellerName || wd.businessName || '—'}</p>
                          <p className="font-mono text-[11px] text-slate-500">{wd.resellerCode || '—'}</p>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <p className="font-medium text-slate-800 dark:text-slate-200">{wd.payoutMethod}</p>
                          <p className="font-mono text-[11px] text-slate-500">{wd.payoutAccount}</p>
                        </td>
                        <td className="px-4 py-3 font-mono font-bold text-right whitespace-nowrap text-slate-900 dark:text-slate-100">
                          {formatBDT(wd.amount)}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatDateTime(wd.createdAt)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(wd.status)}`}>
                            {statusLabel(wd.status)}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          {wd.status === 'Pending' ? (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() => openReview(wd, 'mark_paid')}
                                className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" /> {isBn ? 'Paid করুন' : 'Mark Paid'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openReview(wd, 'reject')}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" /> {isBn ? 'প্রত্যাখ্যান' : 'Reject'}
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] font-mono text-slate-500 max-w-[180px] inline-block truncate">
                              {wd.status === 'Paid'
                                ? (wd.paymentReference ? `TrxID: ${wd.paymentReference}` : (isBn ? 'পরিশোধিত' : 'Paid'))
                                : (wd.rejectionReason || (isBn ? 'প্রত্যাখ্যাত' : 'Rejected'))}
                            </span>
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

      {/* Transactions Ledger */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'লেনদেনের খতিয়ান' : 'Transactions Ledger'}
              </h3>
              {backendReady && financeData && (
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {isBn
                    ? `মোট ${filteredLiveLedger.length}টি রেকর্ড (অর্ডার পেমেন্ট ও ওয়ালেট লেনদেন পৃথকভাবে চিহ্নিত)`
                    : `${filteredLiveLedger.length} records (order payments and wallet ledger entries clearly separated)`}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(backendReady
                ? ['all', 'Success', 'Pending', 'Completed', 'Failed']
                : ['all', 'Success', 'Pending', 'Failed']
              ).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setPayFilter(f)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${payFilter === f ? 'bg-[#0b63ce] text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}
                >
                  {f === 'all' ? (isBn ? 'সব' : 'All') : statusLabel(f)}
                </button>
              ))}
              {backendReady && (
                <button
                  type="button"
                  onClick={loadFinance}
                  disabled={financeLoading}
                  className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                  aria-label="Refresh ledger"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${financeLoading ? 'animate-spin' : ''}`} />
                </button>
              )}
            </div>
          </div>

          {backendReady && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[180px] max-w-xs">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isBn ? 'অর্ডার, উত্তোলন, নাম বা TrxID...' : 'Order, withdrawal, name or TrxID...'}
                  className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                />
              </div>
              <select
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
                aria-label="Filter by transaction type"
                className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              >
                {WALLET_TYPE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {isBn ? opt.bn : opt.en}
                  </option>
                ))}
              </select>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                aria-label="Date from"
                className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              />
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                aria-label="Date to"
                className="h-8 px-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              />
              {(payFilter !== 'all' || typeFilter !== 'all' || dateFrom || dateTo || searchQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    setPayFilter('all');
                    setTypeFilter('all');
                    setDateFrom('');
                    setDateTo('');
                    setSearchQuery('');
                  }}
                  className="h-8 px-2.5 rounded-lg text-[11px] font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  {isBn ? 'রিসেট' : 'Reset'}
                </button>
              )}
            </div>
          )}
        </div>

        {backendReady ? (
          financeError ? (
            <p className="p-8 text-xs text-rose-500 text-center">
              {isBn ? 'খতিয়ান লোড করতে সমস্যা হয়েছে। উপরে পুনরায় চেষ্টা করুন।' : 'Unable to load transactions ledger. Use Retry above.'}
            </p>
          ) : financeLoading && !financeData ? (
            <p className="p-8 text-xs text-slate-400 text-center">
              {isBn ? 'খতিয়ান লোড হচ্ছে...' : 'Loading transactions ledger...'}
            </p>
          ) : pagedLiveLedger.length === 0 ? (
            <p className="p-8 text-xs text-slate-400 text-center">
              {isBn ? 'কোনো পেমেন্ট বা ওয়ালেট লেনদেন পাওয়া যায়নি।' : 'No payment or wallet ledger records found.'}
            </p>
          ) : (
            <>
              <div className="touch-scroll-x">
                <table className="w-full min-w-[960px] text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left">
                    <tr>
                      <th className="px-5 py-3 font-semibold">{isBn ? 'লেনদেন আইডি' : 'Transaction ID'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'তারিখ ও সময়' : 'Date & Time'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'ধরন' : 'Type'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'অর্ডার / উত্তোলন' : 'Order / Withdrawal'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'কাস্টমার / রিসেলার' : 'Party'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'বিবরণ' : 'Description'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'পদ্ধতি / রেফ' : 'Method / Ref'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                      <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pagedLiveLedger.map((row) => (
                      <tr key={`${row.source}-${row.id}`} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3 font-mono font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {row.id}
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                          {formatDateTime(row.date)}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded border text-[10px] font-semibold ${getTypeBadgeClass(row)}`}>
                            {formatLedgerTypeLabel(row, isBn)}
                          </span>
                        </td>
                        <td className="px-4 py-3 font-mono text-[11px] text-slate-600 dark:text-slate-300 whitespace-nowrap">
                          {row.orderId || row.withdrawalId || row.referenceId || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-800 dark:text-slate-200 font-medium">
                          {row.partyName || '—'}
                        </td>
                        <td className="px-4 py-3 text-slate-500 max-w-[240px] truncate" title={row.description}>
                          {row.description || '—'}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                          {row.paymentMethod || row.paymentReference ? (
                            <div>
                              <span>{row.paymentMethod || '—'}</span>
                              {row.paymentReference && (
                                <p className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                                  Ref: {row.paymentReference}
                                </p>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getFinanceStatusStyles(row.status)}`}>
                            {statusLabel(row.status)}
                          </span>
                        </td>
                        <td className={`px-5 py-3 font-mono font-bold text-right whitespace-nowrap ${getLedgerAmountTone(row)}`}>
                          {formatLedgerAmount(row)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {totalLedgerPages > 1 && (
                <div className="px-5 py-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                  <span>
                    {isBn
                      ? `পৃষ্ঠা ${safeLedgerPage} / ${totalLedgerPages}`
                      : `Page ${safeLedgerPage} of ${totalLedgerPages}`}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={safeLedgerPage <= 1}
                      onClick={() => setLedgerPage((p) => Math.max(1, p - 1))}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={safeLedgerPage >= totalLedgerPages}
                      onClick={() => setLedgerPage((p) => Math.min(totalLedgerPages, p + 1))}
                      className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40 hover:bg-slate-50 dark:hover:bg-slate-800"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )
        ) : filteredPayments.length === 0 ? (
          <p className="p-8 text-xs text-slate-400 text-center">
            {isBn ? 'কোনো পেমেন্ট রেকর্ড পাওয়া যায়নি।' : 'No payment records found.'}
          </p>
        ) : (
          <div className="touch-scroll-x">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 text-left">
                <tr>
                  <th className="px-5 py-3 font-semibold">{isBn ? 'পেমেন্ট আইডি' : 'Payment ID'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'অর্ডার' : 'Order'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'কাস্টমার' : 'Customer'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'পদ্ধতি / রেফ' : 'Method / Ref'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                  <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পরিমাণ' : 'Amount'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filteredPayments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-5 py-3 font-mono text-xs font-bold">{p.id}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-500">{p.orderId}</td>
                    <td className="px-4 py-3 text-xs">{p.customerName}</td>
                    <td className="px-4 py-3 text-xs">{p.method} · <span className="font-mono text-slate-400">{p.ref}</span></td>
                    <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(p.status)}`}>{statusLabel(p.status)}</span></td>
                    <td className="px-5 py-3 font-mono font-bold text-right">{formatBDT(p.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Refund List & Reseller Commission / Payout History */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {/* Refund List */}
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'রিফান্ড তালিকা' : 'Refund Queue'}
            </h3>
            {backendReady && financeData?.summary && (
              <span className="text-[11px] font-mono text-slate-500">
                {isBn
                  ? `সম্পন্ন: ${formatBDT(financeData.summary.totalRefunds || 0)}`
                  : `Refunded: ${formatBDT(financeData.summary.totalRefunds || 0)}`}
              </span>
            )}
          </div>

          {backendReady ? (
            financeError ? (
              <p className="text-xs text-rose-500 py-4">
                {isBn ? 'রিফান্ড তথ্য লোড করা যায়নি।' : 'Failed to load refund records.'}
              </p>
            ) : financeLoading && !financeData ? (
              <p className="text-xs text-slate-400 py-4">{isBn ? 'লোড হচ্ছে...' : 'Loading refund records...'}</p>
            ) : liveRefunds.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">{isBn ? 'কোনো রিফান্ড অনুরোধ নেই।' : 'No refund requests yet.'}</p>
            ) : (
              <div className="space-y-2.5">
                {liveRefunds.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-mono font-bold text-slate-900 dark:text-slate-100">{r.orderId}</p>
                      <p className="text-slate-700 dark:text-slate-300 font-medium">{r.customerName}</p>
                      <p className="text-[11px] text-slate-500">
                        {r.paymentMethod} · <span className="font-mono">{formatDateTime(r.updatedAt)}</span>
                      </p>
                      {r.reason && (
                        <p className="text-[11px] text-slate-500 break-words">{isBn ? 'কারণ:' : 'Reason:'} {r.reason}</p>
                      )}
                      {r.refundReference && (
                        <p className="font-mono text-[10px] text-slate-400">Ref: {r.refundReference}</p>
                      )}
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="font-mono font-bold text-rose-600">{formatBDT(r.refundAmount)}</p>
                      <p className="font-mono text-[10px] text-slate-400">
                        {isBn ? 'অর্ডার:' : 'Order:'} {formatBDT(r.orderAmount)}
                      </p>
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${getFinanceStatusStyles(r.refundStatus)}`}>
                        {statusLabel(r.refundStatus)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : refunds.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">{isBn ? 'কোনো রিফান্ড অনুরোধ নেই।' : 'No refund requests yet.'}</p>
          ) : (
            refunds.map((r) => (
              <div key={r.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono font-bold">{r.id} · {r.orderId}</p>
                  <p className="text-slate-500">{r.customerName} — {r.reason}</p>
                </div>
                <div className="text-right shrink-0 space-y-1">
                  <p className="font-mono font-bold text-rose-600">{formatBDT(r.amount)}</p>
                  {r.status !== 'Refunded' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: isBn ? 'রিফান্ড সম্পন্ন করবেন?' : 'Complete refund?',
                          message: isBn
                            ? `${r.orderId} এর জন্য ${formatBDT(r.amount)} রিফান্ড সম্পন্ন হিসেবে চিহ্নিত করবেন?`
                            : `Mark ${formatBDT(r.amount)} refund for order ${r.orderId} as completed?`,
                          confirmLabel: isBn ? 'রিফান্ড সম্পন্ন' : 'Complete Refund',
                          variant: 'danger',
                          onConfirm: () => {
                            updateRefundStatus(r.id, 'Refunded');
                            setConfirmState(null);
                          },
                        })
                      }
                      className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-semibold"
                    >
                      {isBn ? 'রিফান্ড সম্পন্ন' : 'Complete Refund'}
                    </button>
                  ) : (
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(r.status)}`}>{statusLabel(r.status)}</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>

        {/* Reseller Commission Payout (Strictly Separated: Commission Earnings vs Payout History) */}
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'রিসেলার কমিশন ও পেআউট' : 'Reseller Commission Payouts'}
            </h3>
            {backendReady && (
              <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 p-0.5 rounded-lg">
                <button
                  type="button"
                  onClick={() => setResellerTab('commissions')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    resellerTab === 'commissions'
                      ? 'bg-white dark:bg-[#0e1625] text-[#0b63ce] dark:text-sky-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isBn ? `কমিশন (${liveCommissions.length})` : `Commissions (${liveCommissions.length})`}
                </button>
                <button
                  type="button"
                  onClick={() => setResellerTab('payouts')}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold ${
                    resellerTab === 'payouts'
                      ? 'bg-white dark:bg-[#0e1625] text-[#0b63ce] dark:text-sky-400 shadow-sm'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {isBn ? `পেআউট (${livePayouts.length})` : `Payouts (${livePayouts.length})`}
                </button>
              </div>
            )}
          </div>

          {backendReady ? (
            financeError ? (
              <p className="text-xs text-rose-500 py-4">
                {isBn ? 'রিসেলার কমিশন ও পেআউট তথ্য লোড করা যায়নি।' : 'Failed to load reseller commissions and payouts.'}
              </p>
            ) : financeLoading && !financeData ? (
              <p className="text-xs text-slate-400 py-4">{isBn ? 'লোড হচ্ছে...' : 'Loading reseller records...'}</p>
            ) : resellerTab === 'commissions' ? (
              liveCommissions.length === 0 ? (
                <p className="text-xs text-slate-400 py-4">{isBn ? 'কোনো রিসেলার কমিশন রেকর্ড নেই।' : 'No reseller commission records yet.'}</p>
              ) : (
                <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                  {financeData?.summary && (
                    <div className="grid grid-cols-3 gap-2 text-[11px] pb-1">
                      <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 px-2.5 py-1.5">
                        <span className="text-slate-500 block">{isBn ? 'অর্জিত' : 'Earned'}</span>
                        <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                          {formatBDT(financeData.summary.totalEarnedCommissions || 0)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 px-2.5 py-1.5">
                        <span className="text-slate-500 block">{isBn ? 'বকেয়া' : 'Pending'}</span>
                        <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                          {formatBDT(financeData.summary.totalPendingCommissions || 0)}
                        </span>
                      </div>
                      <div className="rounded-lg bg-rose-50/70 dark:bg-rose-950/20 px-2.5 py-1.5">
                        <span className="text-slate-500 block">{isBn ? 'রিভার্সড' : 'Reversed'}</span>
                        <span className="font-mono font-bold text-rose-700 dark:text-rose-400">
                          {formatBDT(financeData.summary.totalReversedCommissions || 0)}
                        </span>
                      </div>
                    </div>
                  )}
                  {liveCommissions.map((c) => (
                    <div key={c.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 text-xs">
                      <div className="space-y-0.5 min-w-0">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">
                          {c.resellerName}{' '}
                          <span className="font-mono text-[11px] font-normal text-slate-400">
                            ({c.resellerCode || c.resellerId.slice(0, 8)})
                          </span>
                        </p>
                        <p className="font-mono text-[11px] text-slate-500">
                          {isBn ? 'অর্ডার:' : 'Order:'} {c.orderId || '—'} · {isBn ? 'মূল্য:' : 'Value:'} {formatBDT(c.orderValue)}
                        </p>
                        <p className="font-mono text-[10px] text-slate-400">
                          {formatDateTime(c.earningDate)}
                        </p>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <p className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {formatBDT(c.commissionAmount)}
                        </p>
                        <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${getFinanceStatusStyles(c.status)}`}>
                          {statusLabel(c.status)}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )
            ) : livePayouts.length === 0 ? (
              <p className="text-xs text-slate-400 py-4">{isBn ? 'কোনো পেআউট / উত্তোলন রেকর্ড নেই।' : 'No payout or withdrawal records yet.'}</p>
            ) : (
              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {financeData?.summary && (
                  <div className="grid grid-cols-3 gap-2 text-[11px] pb-1">
                    <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/20 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{isBn ? 'মোট পরিশোধিত' : 'Paid Out'}</span>
                      <span className="font-mono font-bold text-emerald-700 dark:text-emerald-400">
                        {formatBDT(financeData.summary.totalPaidWithdrawals || 0)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-amber-50/70 dark:bg-amber-950/20 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{isBn ? 'অপেক্ষমাণ' : 'Pending'}</span>
                      <span className="font-mono font-bold text-amber-700 dark:text-amber-400">
                        {financeData.summary.pendingWithdrawals || 0}
                      </span>
                    </div>
                    <div className="rounded-lg bg-rose-50/70 dark:bg-rose-950/20 px-2.5 py-1.5">
                      <span className="text-slate-500 block">{isBn ? 'প্রত্যাখ্যাত' : 'Rejected'}</span>
                      <span className="font-mono font-bold text-rose-700 dark:text-rose-400">
                        {financeData.summary.rejectedWithdrawalCount || 0}
                      </span>
                    </div>
                  </div>
                )}
                {livePayouts.map((p) => (
                  <div key={p.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-start justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-mono font-bold text-slate-900 dark:text-slate-100">{p.withdrawalNumber}</p>
                      <p className="text-slate-700 dark:text-slate-300 font-medium">{p.resellerName}</p>
                      <p className="font-mono text-[11px] text-slate-500">
                        {p.payoutMethod || '—'} · {p.payoutAccountMasked || '—'}
                      </p>
                      {p.status === 'Paid' && p.paymentReference && (
                        <p className="font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                          TrxID: {p.paymentReference}
                        </p>
                      )}
                      <p className="font-mono text-[10px] text-slate-400">
                        {p.processedAt
                          ? `${isBn ? 'প্রসেসড:' : 'Processed:'} ${formatDateTime(p.processedAt)}`
                          : `${isBn ? 'অনুরোধ:' : 'Requested:'} ${formatDateTime(p.createdAt)}`}
                      </p>
                    </div>
                    <div className="text-right shrink-0 space-y-1">
                      <p className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {formatBDT(p.amount)}
                      </p>
                      <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold ${getFinanceStatusStyles(p.status)}`}>
                        {statusLabel(p.status)}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : transactions.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">{isBn ? 'কোনো রিসেলার লেনদেন নেই।' : 'No reseller transactions yet.'}</p>
          ) : (
            transactions.map((tx) => (
              <div key={tx.id} className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 text-xs">
                <div>
                  <p className="font-mono font-bold">{tx.id} · {tx.orderId}</p>
                  <p className="text-slate-500">{tx.description} ({tx.date})</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="font-mono font-bold">{formatBDT(tx.amount)}</span>
                  {tx.status === 'Pending' ? (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: isBn ? 'পেআউট পরিশোধিত চিহ্নিত করবেন?' : 'Mark payout as paid?',
                          message: isBn
                            ? `${tx.id} (${formatBDT(tx.amount)}) পরিশোধিত হিসেবে চিহ্নিত করবেন?`
                            : `Mark reseller payout ${tx.id} (${formatBDT(tx.amount)}) as Paid?`,
                          confirmLabel: isBn ? 'পরিশোধিত করুন' : 'Mark Paid',
                          variant: 'primary',
                          onConfirm: () => {
                            settleResellerPayout(tx.id);
                            setConfirmState(null);
                          },
                        })
                      }
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[10px] font-semibold inline-flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3 h-3" /> {isBn ? 'পরিশোধিত করুন' : 'Mark Paid'}
                    </button>
                  ) : (
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(tx.status)}`}>{statusLabel(tx.status)}</span>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Withdrawal Review Modal */}
      {reviewTarget && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-slate-950/60"
          onClick={() => !reviewBusy && setReviewTarget(null)}
        >
          <form
            onSubmit={handlePrepareReview}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {reviewTarget.mode === 'mark_paid'
                    ? (isBn ? 'উত্তোলন Paid হিসেবে চিহ্নিত করুন' : 'Mark Withdrawal as Paid')
                    : (isBn ? 'উত্তোলন অনুরোধ প্রত্যাখ্যান করুন' : 'Reject Withdrawal Request')}
                </h4>
                <p className="text-xs font-mono text-slate-500 mt-0.5">
                  {reviewTarget.wd.withdrawalNumber} · {reviewTarget.wd.resellerName || reviewTarget.wd.businessName} · {formatBDT(reviewTarget.wd.amount)}
                </p>
              </div>
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewTarget(null)}
                className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reviewTarget.mode === 'mark_paid' ? (
              <div className="rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 p-3 text-xs text-amber-800 dark:text-amber-300">
                {isBn
                  ? `প্রথমে ব্যক্তিগত ${reviewTarget.wd.payoutMethod} থেকে ${reviewTarget.wd.payoutAccount} নম্বরে ${formatBDT(reviewTarget.wd.amount)} ম্যানুয়ালি পাঠান। শুধুমাত্র সফল ট্রান্সফারের পরই Mark Paid-এ ক্লিক করুন।`
                  : `Send ${formatBDT(reviewTarget.wd.amount)} manually to ${reviewTarget.wd.payoutMethod} (${reviewTarget.wd.payoutAccount}) FIRST. Only click Mark Paid after confirming the transfer outside the website.`}
              </div>
            ) : (
              <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-800 dark:text-rose-300">
                {isBn
                  ? 'প্রত্যাখ্যান করলে রিজার্ভকৃত অর্থ সম্পূর্ণভাবে Available Balance-এ একবার ফেরত যাবে।'
                  : 'Rejecting refunds the reserved amount back to Available Balance exactly once.'}
              </div>
            )}

            {reviewError && (
              <p className="text-xs text-rose-600 flex items-center gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" /> {reviewError}
              </p>
            )}

            {reviewTarget.mode === 'mark_paid' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'bKash / Nagad / Rocket TrxID (ঐচ্ছিক)' : 'bKash / Nagad / Rocket TrxID (Optional)'}
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={paymentRef}
                  onChange={(e) => setPaymentRef(e.target.value)}
                  placeholder="e.g. BL74K92XYZ"
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  {isBn ? 'প্রত্যাখ্যানের কারণ (আবশ্যক)' : 'Rejection Reason (Required)'}
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={400}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder={isBn ? 'যেমন: ভুল অ্যাকাউন্ট নম্বর' : 'e.g. Invalid bKash account number'}
                  className="w-full p-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                {isBn ? 'অ্যাডমিন নোট (ঐচ্ছিক)' : 'Admin Note (Optional)'}
              </label>
              <input
                type="text"
                maxLength={400}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder={isBn ? 'অভ্যন্তরীণ নোট...' : 'Internal note (optional)'}
                className="w-full h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={reviewBusy}
                onClick={() => setReviewTarget(null)}
                className="btn-premium-outline h-9 px-3.5 rounded-lg text-xs"
              >
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={reviewBusy}
                className={`h-9 px-4 rounded-lg text-white text-xs font-semibold disabled:opacity-50 ${
                  reviewTarget.mode === 'mark_paid'
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-rose-600 hover:bg-rose-700'
                }`}
              >
                {isBn ? 'এগিয়ে যান' : 'Continue'}
              </button>
            </div>
          </form>
        </div>
      )}

      {confirmState && (
        <ConfirmDialog
          open
          title={confirmState.title}
          message={confirmState.message}
          confirmLabel={confirmState.confirmLabel}
          variant={confirmState.variant}
          busy={reviewBusy}
          onConfirm={confirmState.onConfirm}
          onCancel={() => !reviewBusy && setConfirmState(null)}
        />
      )}
    </div>
  );
}
