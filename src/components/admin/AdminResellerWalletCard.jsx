import { useCallback, useEffect, useState } from 'react';
import { RefreshCw, AlertCircle, CheckCircle2, Wallet, Info, X } from 'lucide-react';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

function formatTxnType(type, isBn) {
  const map = {
    order_earning: isBn ? 'অর্ডার কমিশন' : 'Order Commission',
    order_reversal: isBn ? 'অর্ডার রিভার্সাল' : 'Order Reversal',
    withdrawal_reserve: isBn ? 'উত্তোলন রিজার্ভ' : 'Withdrawal Reserve',
    withdrawal_release: isBn ? 'রিজার্ভ ফেরত' : 'Withdrawal Release',
    payout: isBn ? 'পেআউট সম্পন্ন' : 'Payout Paid',
    bonus: isBn ? 'বোনাস' : 'Bonus',
    adjustment: isBn ? 'সমন্বয়' : 'Adjustment',
  };
  return map[type] || String(type || '').replace(/_/g, ' ');
}

export default function AdminResellerWalletCard({ resellerId, isBn, statusLabel }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [data, setData] = useState(null);

  // Bonus / Adjustment form (manual payout removed — use Withdrawal Requests workflow)
  const [txType, setTxType] = useState('bonus');
  const [txAmount, setTxAmount] = useState('');
  const [txRef, setTxRef] = useState('');
  const [txDesc, setTxDesc] = useState('');
  const [txBusy, setTxBusy] = useState(false);
  const [txNotice, setTxNotice] = useState(null);

  // Withdrawal review modal + confirmation state
  const [reviewTarget, setReviewTarget] = useState(null); // { withdrawal, mode: 'mark_paid' | 'reject' }
  const [paymentRef, setPaymentRef] = useState('');
  const [adminNote, setAdminNote] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [reviewError, setReviewError] = useState('');
  const [confirmState, setConfirmState] = useState(null);
  const [reviewBusy, setReviewBusy] = useState(false);

  const load = useCallback(async () => {
    if (!resellerId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/api/admin/resellers/${encodeURIComponent(resellerId)}/wallet`);
      if (res?.ok) setData(res);
      else setError(res?.error || 'Failed to load wallet.');
    } catch (err) {
      setError(err?.message || 'Failed to load wallet.');
    } finally {
      setLoading(false);
    }
  }, [resellerId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setTxNotice(null);
    const num = Number(txAmount);
    if (!Number.isFinite(num) || num === 0) {
      setTxNotice({
        type: 'error',
        text: isBn ? 'সঠিক অ-শূন্য পরিমাণ দিন।' : 'Enter a valid non-zero amount.',
      });
      return;
    }
    if (txType === 'bonus' && num < 0) {
      setTxNotice({
        type: 'error',
        text: isBn ? 'বোনাসের জন্য ধনাত্মক পরিমাণ লিখুন।' : 'Enter a positive amount for bonus.',
      });
      return;
    }
    if (txDesc.trim().length < 3) {
      setTxNotice({
        type: 'error',
        text: isBn ? 'কমপক্ষে ৩ অক্ষরের বিবরণ লিখুন।' : 'Description (at least 3 characters) is required.',
      });
      return;
    }

    setTxBusy(true);
    try {
      const res = await apiClient.post(`/api/admin/resellers/${encodeURIComponent(resellerId)}/wallet-adjustment`, {
        transactionType: txType,
        amount: num,
        referenceId: txRef.trim() || undefined,
        description: txDesc.trim(),
      });
      const replay = Boolean(res?.result?.idempotent_replay);
      setTxNotice({
        type: 'success',
        text: replay
          ? isBn
            ? `এই রেফারেন্স (${res?.referenceId || ''}) আগেই রেকর্ড করা হয়েছে।`
            : `This reference (${res?.referenceId || ''}) was already recorded (idempotent replay).`
          : isBn
            ? `লেনদেন রেকর্ড হয়েছে (${res?.referenceId || ''})।`
            : `Recorded ${txType} entry (${res?.referenceId || ''}).`,
      });
      setTxAmount('');
      setTxRef('');
      setTxDesc('');
      await load();
    } catch (err) {
      setTxNotice({ type: 'error', text: err?.message || 'Wallet transaction failed.' });
    } finally {
      setTxBusy(false);
    }
  };

  const openReview = (withdrawal, mode) => {
    setReviewTarget({ withdrawal, mode });
    setPaymentRef('');
    setAdminNote('');
    setRejectionReason('');
    setReviewError('');
  };

  const handlePrepareReview = (e) => {
    e.preventDefault();
    if (!reviewTarget) return;
    const { withdrawal, mode } = reviewTarget;
    if (mode === 'reject' && rejectionReason.trim().length < 3) {
      setReviewError(isBn ? 'প্রত্যাখ্যানের কারণ (কমপক্ষে ৩ অক্ষর) আবশ্যক।' : 'Rejection reason (at least 3 characters) is required.');
      return;
    }
    setReviewError('');
    setConfirmState({
      title: mode === 'mark_paid'
        ? (isBn ? 'উত্তোলন পরিশোধিত চিহ্নিত করবেন?' : 'Confirm Manual Transfer & Mark Paid?')
        : (isBn ? 'উত্তোলন অনুরোধ প্রত্যাখ্যান করবেন?' : 'Reject Withdrawal Request?'),
      message: mode === 'mark_paid'
        ? (isBn
            ? `নিশ্চিত করুন যে আপনি ইতিমধ্যে ${withdrawal.payoutMethod} (${withdrawal.payoutAccount})-এ ${formatBDT(withdrawal.amount)} ম্যানুয়ালি পাঠিয়েছেন। ওয়েবসাইট স্বয়ংক্রিয়ভাবে টাকা পাঠায় না।`
            : `Confirm that you have ALREADY manually transferred ${formatBDT(withdrawal.amount)} to ${withdrawal.payoutMethod} (${withdrawal.payoutAccount}). The website does NOT transfer money automatically.`)
        : (isBn
            ? `${withdrawal.withdrawalNumber} (${formatBDT(withdrawal.amount)}) প্রত্যাখ্যান করা হবে এবং রিজার্ভ অর্থ Available Balance-এ একবার ফেরত দেওয়া হবে।`
            : `Reject ${withdrawal.withdrawalNumber} (${formatBDT(withdrawal.amount)}) and refund the reserved amount back to Available Balance exactly once.`),
      confirmLabel: mode === 'mark_paid' ? (isBn ? 'হ্যাঁ, Paid করুন' : 'Yes, Mark Paid') : (isBn ? 'প্রত্যাখ্যান করুন' : 'Confirm Reject'),
      variant: mode === 'mark_paid' ? 'primary' : 'danger',
      action: async () => {
        setReviewBusy(true);
        try {
          const res = await apiClient.post(`/api/admin/withdrawals/${encodeURIComponent(withdrawal.id)}/review`, {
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
          setTxNotice({
            type: 'success',
            text: mode === 'mark_paid'
              ? (isBn ? `${withdrawal.withdrawalNumber} Paid হিসেবে আপডেট হয়েছে।` : `${withdrawal.withdrawalNumber} marked as Paid.`)
              : (isBn ? `${withdrawal.withdrawalNumber} প্রত্যাখ্যান ও অর্থ ফেরত হয়েছে।` : `${withdrawal.withdrawalNumber} rejected and reserved balance refunded.`),
          });
          setConfirmState(null);
          setReviewTarget(null);
          await load();
        } catch (err) {
          setReviewError(err?.message || 'Action failed.');
          setConfirmState(null);
        } finally {
          setReviewBusy(false);
        }
      },
    });
  };

  if (loading && !data) {
    return (
      <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-5 text-center text-xs text-slate-500">
        <RefreshCw className="w-4 h-4 mx-auto mb-1 animate-spin text-[#0b63ce]" />
        {isBn ? 'ওয়ালেট তথ্য লোড হচ্ছে...' : 'Loading reseller wallet ledger...'}
      </div>
    );
  }

  if (error) {
    return (
      <div className="border border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 rounded-xl p-4 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
        <button
          type="button"
          onClick={load}
          className="px-2.5 py-1 rounded bg-amber-600 text-white text-[11px] font-semibold"
        >
          {isBn ? 'আবার চেষ্টা' : 'Retry'}
        </button>
      </div>
    );
  }

  const wallet = data?.wallet;
  const transactions = data?.transactions || [];
  const sales = data?.sales || [];
  const withdrawals = data?.withdrawals || [];

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Wallet className="w-3.5 h-3.5 text-[#0b63ce]" />
            {isBn ? 'রিসেলার ওয়ালেট ও অডিট লেজার' : 'Reseller Wallet & Audit Ledger'}
          </h3>
          {wallet?.payoutAccount && (
            <p className="text-[11px] text-slate-500 mt-0.5 font-mono">
              {wallet.payoutMethod || 'bKash'} · {wallet.payoutAccount}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={load}
          className="text-[11px] font-semibold text-[#0b63ce] hover:underline inline-flex items-center gap-1"
        >
          <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} /> {isBn ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      {wallet && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 text-xs">
          <div className="p-2.5 rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/60">
            <p className="text-[10px] text-slate-500">{isBn ? 'উত্তোলনযোগ্য' : 'Available Balance'}</p>
            <p className={`font-mono font-bold mt-0.5 ${wallet.availableBalance < 0 ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'}`}>
              {formatBDT(wallet.availableBalance)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-indigo-50/70 dark:bg-indigo-950/30 border border-indigo-200/70 dark:border-indigo-900/60">
            <p className="text-[10px] text-slate-500">{isBn ? 'রিজার্ভড' : 'Reserved Balance'}</p>
            <p className="font-mono font-bold text-indigo-700 dark:text-indigo-400 mt-0.5">
              {formatBDT(wallet.reservedBalance || 0)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a111f] border border-slate-200/70 dark:border-slate-800">
            <p className="text-[10px] text-slate-500">{isBn ? 'মোট উত্তোলন' : 'Total Withdrawn'}</p>
            <p className="font-mono font-bold text-slate-900 dark:text-slate-100 mt-0.5">
              {formatBDT(wallet.withdrawnTotal || 0)}
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200/70 dark:border-amber-900/60">
            <p className="text-[10px] text-slate-500">{isBn ? 'পেন্ডিং' : 'Pending'}</p>
            <p className="font-mono font-bold text-amber-700 dark:text-amber-400 mt-0.5">{formatBDT(wallet.pendingEarnings)}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a111f]">
            <p className="text-[10px] text-slate-500">{isBn ? 'মোট অর্জিত' : 'Total Earned'}</p>
            <p className="font-mono font-bold text-[#0b63ce] dark:text-sky-400 mt-0.5">{formatBDT(wallet.totalEarnings)}</p>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a111f]">
            <p className="text-[10px] text-slate-500">{isBn ? 'বিক্রয় / অর্ডার' : 'Sales / Orders'}</p>
            <p className="font-mono font-bold mt-0.5">{formatBDT(wallet.totalSales)}</p>
            <p className="text-[10px] text-slate-400">{wallet.totalOrders} {isBn ? 'অর্ডার' : 'orders'}</p>
          </div>
        </div>
      )}

      {/* Bonus / Adjustment Form (Direct manual payout removed) */}
      <form onSubmit={handleSubmit} className="p-3 rounded-lg bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
            {isBn ? 'বোনাস / সমন্বয় রেকর্ড করুন' : 'Record Bonus / Wallet Adjustment'}
          </p>
        </div>

        <div className="rounded-lg bg-blue-50/70 dark:bg-sky-950/30 border border-blue-200/80 dark:border-sky-900/60 px-2.5 py-2 text-[11px] text-slate-700 dark:text-slate-300 flex items-start gap-2">
          <Info className="w-3.5 h-3.5 text-[#0b63ce] shrink-0 mt-0.5" />
          <span>
            {isBn
              ? 'সরাসরি ম্যানুয়াল পেআউট বন্ধ করা হয়েছে। রিসেলার উত্তোলন পরিশোধ করতে নিচের উত্তোলন অনুরোধ তালিকা অথবা Admin → Finance → Withdrawal Requests ব্যবহার করুন।'
              : 'Direct manual payouts are disabled. To pay a reseller withdrawal, transfer funds manually via bKash/Nagad/Rocket and mark the request Paid in Withdrawal Requests below or in Admin Finance.'}
          </span>
        </div>

        {txNotice && (
          <p className={`text-[11px] flex items-center gap-1 ${txNotice.type === 'success' ? 'text-emerald-600' : 'text-rose-600'}`}>
            {txNotice.type === 'success' ? <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> : <AlertCircle className="w-3.5 h-3.5 shrink-0" />}
            {txNotice.text}
          </p>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
          <select
            value={txType}
            onChange={(e) => setTxType(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs"
          >
            <option value="bonus">{isBn ? 'বোনাস (+)' : 'Bonus (+)'}</option>
            <option value="adjustment">{isBn ? 'সমন্বয় (+/-)' : 'Adjustment (+/-)'}</option>
          </select>
          <input
            type="number"
            step="0.01"
            required
            placeholder={txType === 'adjustment' ? (isBn ? 'পরিমাণ (+/-)' : 'Amount (+/-)') : (isBn ? 'পরিমাণ (৳)' : 'Amount (৳)')}
            value={txAmount}
            onChange={(e) => setTxAmount(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs font-mono"
          />
          <input
            type="text"
            placeholder={isBn ? 'রেফারেন্স (ঐচ্ছিক)' : 'Reference ID (opt)'}
            value={txRef}
            onChange={(e) => setTxRef(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs font-mono"
          />
          <input
            type="text"
            required
            placeholder={isBn ? 'বিবরণ (আবশ্যক)' : 'Description (required)'}
            value={txDesc}
            onChange={(e) => setTxDesc(e.target.value)}
            className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs"
          />
          <button
            type="submit"
            disabled={txBusy}
            className="h-9 px-3 rounded-lg bg-[#0b63ce] hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            {txBusy ? '...' : isBn ? 'রেকর্ড করুন' : 'Record Entry'}
          </button>
        </div>
      </form>

      {/* Per-Reseller Withdrawal Requests */}
      <div className="space-y-1.5 text-xs">
        <p className="text-[11px] font-bold text-slate-500">
          {isBn ? `উত্তোলন অনুরোধ (${withdrawals.length})` : `Withdrawal Requests (${withdrawals.length})`}
        </p>
        <div className="max-h-56 overflow-auto border border-slate-100 dark:border-slate-800 rounded-lg">
          {withdrawals.length === 0 ? (
            <p className="p-3 text-slate-400">{isBn ? 'কোনো উত্তোলন অনুরোধ নেই।' : 'No withdrawal requests submitted yet.'}</p>
          ) : (
            <table className="w-full min-w-[600px] text-[11px]">
              <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-semibold">Withdrawal #</th>
                  <th className="px-2 py-2 font-semibold">Method / Account</th>
                  <th className="px-2 py-2 font-semibold text-right">Amount</th>
                  <th className="px-2 py-2 font-semibold">Status</th>
                  <th className="px-2 py-2 font-semibold">Date</th>
                  <th className="px-3 py-2 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {withdrawals.map((wd) => (
                  <tr key={wd.id}>
                    <td className="px-3 py-2 font-mono font-bold whitespace-nowrap">{wd.withdrawalNumber}</td>
                    <td className="px-2 py-2 font-mono whitespace-nowrap">{wd.payoutMethod} · {wd.payoutAccount}</td>
                    <td className="px-2 py-2 font-mono font-bold text-right whitespace-nowrap">{formatBDT(wd.amount)}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(wd.status)}`}>
                        {statusLabel(wd.status)}
                      </span>
                    </td>
                    <td className="px-2 py-2 font-mono text-slate-400 whitespace-nowrap">{formatDateTime(wd.createdAt)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {wd.status === 'Pending' ? (
                        <div className="inline-flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => openReview(wd, 'mark_paid')}
                            className="px-2 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-semibold"
                          >
                            {isBn ? 'Paid করুন' : 'Mark Paid'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openReview(wd, 'reject')}
                            className="px-2 py-1 rounded bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-semibold"
                          >
                            {isBn ? 'প্রত্যাখ্যান' : 'Reject'}
                          </button>
                        </div>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-mono">
                          {wd.status === 'Paid' ? (wd.paymentReference || 'Paid') : (wd.rejectionReason || 'Rejected')}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Sales / Commission Schedule */}
      <div className="space-y-1.5 text-xs">
        <p className="text-[11px] font-bold text-slate-500">
          {isBn ? `কমিশন ও বিক্রয় রেকর্ড (${sales.length})` : `Sales & Commission History (${sales.length})`}
        </p>
        <div className="max-h-48 overflow-auto border border-slate-100 dark:border-slate-800 rounded-lg">
          {sales.length === 0 ? (
            <p className="p-3 text-slate-400">{isBn ? 'কোনো কমিশন রেকর্ড নেই।' : 'No sales commissions recorded yet.'}</p>
          ) : (
            <table className="w-full min-w-[540px] text-[11px]">
              <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-semibold">Order</th>
                  <th className="px-2 py-2 font-semibold">Order / Pay</th>
                  <th className="px-2 py-2 font-semibold">Sale Status</th>
                  <th className="px-2 py-2 font-semibold text-right">Sale</th>
                  <th className="px-2 py-2 font-semibold text-right">Commission</th>
                  <th className="px-3 py-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="px-3 py-1.5 font-mono font-bold">{s.orderNumber}</td>
                    <td className="px-2 py-1.5 text-slate-500">
                      {s.orderStatus || '—'} · {s.paymentStatus || '—'}
                    </td>
                    <td className="px-2 py-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(s.saleStatus)}`}>
                        {statusLabel(s.saleStatus)}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 font-mono text-right">{formatBDT(s.grossSale)}</td>
                    <td className="px-2 py-1.5 font-mono font-bold text-right text-emerald-700 dark:text-emerald-400">
                      {formatBDT(s.earningAmount)}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTime(s.creditedAt || s.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Full Wallet Transaction Ledger */}
      <div className="space-y-1.5">
        <p className="text-[11px] font-bold text-slate-500">
          {isBn ? `ওয়ালেট লেনদেন লেজার (${transactions.length})` : `Wallet Transaction Ledger (${transactions.length})`}
        </p>
        <div className="max-h-56 overflow-auto border border-slate-100 dark:border-slate-800 rounded-lg">
          {transactions.length === 0 ? (
            <p className="p-3 text-xs text-slate-400">{isBn ? 'কোনো লেনদেন নেই।' : 'No wallet transactions recorded.'}</p>
          ) : (
            <table className="w-full min-w-[560px] text-[11px]">
              <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left sticky top-0">
                <tr>
                  <th className="px-3 py-2 font-semibold">Ref / TrxID</th>
                  <th className="px-2 py-2 font-semibold">Type</th>
                  <th className="px-2 py-2 font-semibold">Description</th>
                  <th className="px-2 py-2 font-semibold">Status</th>
                  <th className="px-2 py-2 font-semibold text-right">Amount</th>
                  <th className="px-3 py-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td className="px-3 py-1.5 font-mono font-semibold whitespace-nowrap">
                      {tx.referenceId || String(tx.id).slice(0, 8)}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">{formatTxnType(tx.type, isBn)}</td>
                    <td className="px-2 py-1.5 text-slate-500 max-w-[200px] truncate">{tx.description}</td>
                    <td className="px-2 py-1.5">
                      <span className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(tx.status)}`}>
                        {statusLabel(tx.status)}
                      </span>
                    </td>
                    <td className={`px-2 py-1.5 font-mono font-bold text-right whitespace-nowrap ${tx.amount < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                      {tx.amount > 0 ? '+' : ''}{formatBDT(tx.amount)}
                    </td>
                    <td className="px-3 py-1.5 font-mono text-slate-400 whitespace-nowrap">
                      {formatDateTime(tx.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Inline Review Modal */}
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
                  {reviewTarget.withdrawal.withdrawalNumber} · {formatBDT(reviewTarget.withdrawal.amount)}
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
                  ? `প্রথমে ব্যক্তিগত ${reviewTarget.withdrawal.payoutMethod} থেকে ${reviewTarget.withdrawal.payoutAccount} নম্বরে ${formatBDT(reviewTarget.withdrawal.amount)} ম্যানুয়ালি পাঠান। শুধুমাত্র সফল ট্রান্সফারের পরই Mark Paid-এ ক্লিক করুন।`
                  : `Send ${formatBDT(reviewTarget.withdrawal.amount)} manually to ${reviewTarget.withdrawal.payoutMethod} (${reviewTarget.withdrawal.payoutAccount}) FIRST. Only click Mark Paid after confirming the external transfer.`}
              </div>
            ) : (
              <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 p-3 text-xs text-rose-800 dark:text-rose-300">
                {isBn
                  ? 'প্রত্যাখ্যান করলে রিজার্ভকৃত অর্থ সম্পূর্ণভাবে Available Balance-এ ফেরত যাবে।'
                  : 'Rejecting refunds the full reserved amount back to Available Balance once.'}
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
                {reviewTarget.mode === 'mark_paid' ? (isBn ? 'এগিয়ে যান' : 'Continue') : (isBn ? 'এগিয়ে যান' : 'Continue')}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel}
        variant={confirmState?.variant || 'warning'}
        busy={reviewBusy}
        onConfirm={() => confirmState?.action?.()}
        onCancel={() => !reviewBusy && setConfirmState(null)}
      />
    </div>
  );
}
