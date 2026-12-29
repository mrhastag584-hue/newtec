import { useState, useMemo, useEffect, useCallback } from 'react';
import { Search, Eye, X, RotateCcw, Send, Truck, AlertCircle, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { apiClient } from '../../lib/apiClient.js';
import { ALL_ORDER_STATUSES, getAllowedNextStatuses } from '../../lib/orderService.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';
import TrackingTimeline from '../common/TrackingTimeline.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

const NON_PAYABLE_ORDER_STATUSES = ['Cancelled', 'Returned', 'Refund Processing', 'Refunded'];

export default function AdminOrders() {
  const {
    orders,
    couriers,
    backendReady,
    refreshOrders,
    updateOrderTracking,
    addOrderNote,
    processRefund,
    showToast,
  } = useStore();
  const { isBn, statusLabel } = useLanguage();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [channelFilter, setChannelFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [ordersError, setOrdersError] = useState('');

  const loadOrders = useCallback(async () => {
    if (!backendReady) return;
    setOrdersLoading(true);
    setOrdersError('');
    try {
      await refreshOrders();
    } catch (err) {
      setOrdersError(err?.message || 'Failed to load orders from database.');
    } finally {
      setOrdersLoading(false);
    }
  }, [backendReady, refreshOrders]);

  useEffect(() => {
    loadOrders();
  }, [loadOrders]);

  const [trackingForm, setTrackingForm] = useState({
    status: '',
    courierProvider: '',
    trackingNumber: '',
    estimatedDelivery: '',
    trackingNote: '',
  });
  const [noteInput, setNoteInput] = useState('');
  const [refundForm, setRefundForm] = useState({ amount: '', reason: '' });
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreReason, setRestoreReason] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (channelFilter !== 'all' && o.type !== channelFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.phone || '').toLowerCase().includes(q) ||
        (o.trackingNumber || '').toLowerCase().includes(q) ||
        (o.resellerName || '').toLowerCase().includes(q)
      );
    });
  }, [orders, query, statusFilter, channelFilter]);

  const selectedOrder = orders.find((o) => o.id === selectedId) || null;

  const openOrder = (ord) => {
    setSelectedId(ord.id);
    setTrackingForm({
      status: ord.status,
      courierProvider: ord.courierProvider || couriers[0]?.name || 'Pathao Courier',
      trackingNumber: ord.trackingNumber || '',
      estimatedDelivery: ord.estimatedDelivery || '',
      trackingNote: '',
    });
    setRefundForm({ amount: String(ord.total || ord.sellingPriceTotal || ''), reason: '' });
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setBusy(true);
    try {
      await confirmState.action();
    } catch {
      // Error toast is already displayed by StoreContext
    } finally {
      setBusy(false);
      setConfirmState(null);
    }
  };

  const handleSaveTracking = (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setConfirmState({
      title: isBn ? 'অর্ডার ট্র্যাকিং ও অবস্থা আপডেট করবেন?' : 'Update Order Status & Tracking?',
      message: isBn
        ? `অর্ডার ${selectedOrder.id}-এর অবস্থা "${statusLabel(trackingForm.status)}" হিসেবে আপডেট করা হবে।`
        : `Update order ${selectedOrder.id} status to "${trackingForm.status}" and sync the shared tracking timeline.`,
      variant: trackingForm.status === 'Cancelled' ? 'danger' : 'primary',
      action: async () => {
        await updateOrderTracking(selectedOrder.id, trackingForm);
        setTrackingForm((f) => ({ ...f, trackingNote: '' }));
      },
    });
  };

  const canConfirmPayment = Boolean(
    selectedOrder &&
      selectedOrder.paymentStatus === 'Pending' &&
      !NON_PAYABLE_ORDER_STATUSES.includes(selectedOrder.status)
  );

  const allowedStatusOptions = useMemo(() => {
    if (!selectedOrder) return [];
    const next = getAllowedNextStatuses(selectedOrder.status, selectedOrder.paymentStatus);
    return [selectedOrder.status, ...next.filter((st) => st !== selectedOrder.status)];
  }, [selectedOrder]);

  const handleConfirmPayment = () => {
    if (!selectedOrder || !canConfirmPayment || paymentBusy) return;
    if (!backendReady) {
      showToast(
        isBn
          ? 'পেমেন্ট নিশ্চিত করতে ব্যাকএন্ড সংযোগ প্রয়োজন।'
          : 'Backend connection required to confirm payment.',
        'info'
      );
      return;
    }
    const orderId = selectedOrder.id;
    setConfirmState({
      title: isBn ? 'পেমেন্ট নিশ্চিত করবেন?' : 'Confirm Payment (Mark Paid)?',
      message: isBn
        ? `অর্ডার ${orderId}-এর পেমেন্ট অবস্থা "Paid" হিসেবে চিহ্নিত করা হবে। অর্ডারটি ইতিমধ্যে Delivered হলে রিসেলার কমিশন স্বয়ংক্রিয়ভাবে Available Balance-এ যোগ হবে।`
        : `Mark payment for order ${orderId} as Paid? If this reseller order is already Delivered, commission will be credited to Available Balance automatically.`,
      variant: 'primary',
      action: async () => {
        if (paymentBusy) return;
        setPaymentBusy(true);
        try {
          const res = await apiClient.post(
            `/api/admin/orders/${encodeURIComponent(orderId)}/confirm-payment`,
            { note: 'Payment confirmed by administrator.' }
          );
          if (!res?.ok) {
            throw new Error(res?.error || 'Failed to confirm payment.');
          }
          await refreshOrders();
          showToast(
            isBn
              ? `অর্ডার ${orderId}-এর পেমেন্ট Paid হিসেবে নিশ্চিত হয়েছে।`
              : `Payment confirmed for order ${orderId}.`,
            'success'
          );
        } catch (err) {
          showToast(
            err?.message || (isBn ? 'পেমেন্ট নিশ্চিত করা যায়নি।' : 'Failed to confirm payment.'),
            'info'
          );
          throw err;
        } finally {
          setPaymentBusy(false);
        }
      },
    });
  };

  const canRestoreInventory =
    Boolean(selectedOrder) &&
    backendReady &&
    ['Cancelled', 'Returned', 'Refunded'].includes(selectedOrder.status) &&
    !selectedOrder.inventoryRestoredAt;

  const handleRestoreInventory = () => {
    if (!selectedOrder || !canRestoreInventory || restoreBusy) return;
    const orderId = selectedOrder.id;
    const reason =
      restoreReason.trim() ||
      (selectedOrder.status === 'Returned'
        ? 'Parcel physically returned to warehouse and verified by admin'
        : `Inventory restored after order ${selectedOrder.status}`);
    setConfirmState({
      title: isBn ? 'ফেরত আসা স্টক পুনরুদ্ধার করবেন?' : 'Restore Returned Stock?',
      message: isBn
        ? `অর্ডার ${orderId}-এর পণ্যগুলো গুদামে ফেরত এসেছে নিশ্চিত করে ইনভেন্টরি স্টকে যোগ করা হবে। এই কাজটি ডুপ্লিকেট হতে পারবে না।`
        : `Confirm the parcel for order ${orderId} is physically back at the warehouse and restore its quantities to stock. Duplicate restoration is blocked automatically.`,
      variant: 'primary',
      action: async () => {
        if (restoreBusy) return;
        setRestoreBusy(true);
        try {
          const res = await apiClient.post(
            `/api/admin/orders/${encodeURIComponent(orderId)}/restore-inventory`,
            { reason }
          );
          if (!res?.ok) {
            throw new Error(res?.error || 'Failed to restore inventory.');
          }
          setRestoreReason('');
          await refreshOrders();
          showToast(
            isBn
              ? `অর্ডার ${orderId}-এর স্টক সফলভাবে পুনরুদ্ধার হয়েছে।`
              : `Stock restored for order ${orderId}.`,
            'success'
          );
        } catch (err) {
          showToast(
            err?.message || (isBn ? 'স্টক পুনরুদ্ধার করা যায়নি।' : 'Failed to restore stock.'),
            'info'
          );
          throw err;
        } finally {
          setRestoreBusy(false);
        }
      },
    });
  };

  const handleRefundSubmit = (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setConfirmState({
      title: isBn ? 'রিফান্ড প্রক্রিয়া নিশ্চিত করবেন?' : 'Process Order Refund?',
      message: isBn
        ? `অর্ডার ${selectedOrder.id}-এর জন্য ${formatBDT(Number(refundForm.amount || 0))} রিফান্ড হিসেবে চিহ্নিত করা হবে।`
        : `Mark ${formatBDT(Number(refundForm.amount || 0))} refunded on order ${selectedOrder.id}?`,
      variant: 'danger',
      action: async () => {
        processRefund(selectedOrder.id, refundForm.amount, refundForm.reason);
        setRefundForm({ amount: '', reason: '' });
      },
    });
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={isBn ? 'অর্ডার আইডি, ট্র্যাকিং, নাম বা ফোন খুঁজুন...' : 'Search Order ID, tracking #, customer, phone...'}
            className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          <option value="all">{isBn ? `সকল অবস্থা (${orders.length})` : `All Statuses (${orders.length})`}</option>
          {ALL_ORDER_STATUSES.map((s) => (
            <option key={s} value={s}>{statusLabel(s)}</option>
          ))}
        </select>
        <select
          value={channelFilter}
          onChange={(e) => setChannelFilter(e.target.value)}
          className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold text-slate-800 dark:text-slate-200"
        >
          <option value="all">{isBn ? 'সকল চ্যানেল' : 'All Channels'}</option>
          <option value="customer">{isBn ? 'খুচরা ক্রেতা' : 'Retail Customers'}</option>
          <option value="reseller">{isBn ? 'রিসেলার অর্ডার' : 'Reseller Orders'}</option>
        </select>
        {backendReady && (
          <button
            type="button"
            onClick={loadOrders}
            disabled={ordersLoading}
            className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold text-slate-700 dark:text-slate-300 inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
            {isBn ? 'রিফ্রেশ' : 'Refresh'}
          </button>
        )}
      </div>

      {ordersError && (
        <div className="bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800/70 rounded-2xl px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center justify-between gap-3">
          <span>{ordersError}</span>
          <button type="button" onClick={loadOrders} className="font-semibold underline shrink-0">
            {isBn ? 'আবার চেষ্টা করুন' : 'Retry'}
          </button>
        </div>
      )}

      {/* Orders Table / Mobile Cards */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((ord) => (
            <div key={ord.id} className="p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">{ord.id}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    {ord.customerName} · <span className="capitalize">{ord.type}</span>
                  </p>
                  <p className="text-[11px] font-mono text-slate-400">{ord.trackingNumber}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">
                    {formatBDT(ord.total || ord.sellingPriceTotal)}
                  </p>
                  <span className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(ord.status)}`}>
                    {statusLabel(ord.status)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openOrder(ord)}
                  className="flex-1 h-9 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Eye className="w-3.5 h-3.5" /> {isBn ? 'বিস্তারিত ও ট্র্যাকিং' : 'Manage & Track'}
                </button>
                {ord.status !== 'Cancelled' && ord.status !== 'Delivered' && (
                  <button
                    type="button"
                    onClick={() =>
                      setConfirmState({
                        title: isBn ? 'অর্ডার বাতিল করবেন?' : 'Cancel Order?',
                        message: isBn
                          ? `আপনি কি অর্ডার ${ord.id} বাতিল করতে চান?`
                          : `Are you sure you want to cancel order ${ord.id}?`,
                        variant: 'danger',
                        action: async () => updateOrderTracking(ord.id, { status: 'Cancelled', trackingNote: 'Cancelled by Admin.' }),
                      })
                    }
                    className="h-9 px-3 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 text-xs font-semibold"
                  >
                    {isBn ? 'বাতিল' : 'Cancel'}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
              <tr>
                <th className="px-5 py-3 font-semibold">{isBn ? 'অর্ডার / ট্র্যাকিং' : 'Order / Tracking'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'চ্যানেল' : 'Channel'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'ক্রেতা' : 'Customer'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'কুরিয়ার' : 'Courier'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'পেমেন্ট' : 'Payment'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট' : 'Total'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((ord) => (
                <tr key={ord.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3">
                    <p className="font-mono font-semibold text-slate-900 dark:text-slate-100">{ord.id}</p>
                    <p className="text-[11px] font-mono text-slate-400">{ord.trackingNumber}</p>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <span className="capitalize font-semibold text-slate-700 dark:text-slate-300">
                      {ord.type === 'reseller' ? (isBn ? 'রিসেলার' : 'Reseller') : (isBn ? 'ক্রেতা' : 'Customer')}
                    </span>
                    {ord.resellerName && (
                      <p className="text-[10px] text-slate-400 truncate max-w-[120px]">{ord.resellerName}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-900 dark:text-slate-100">{ord.customerName}</p>
                    <p className="text-[11px] text-slate-500 font-tabular">{ord.phone}</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    {ord.courierProvider || (isBn ? 'অনির্ধারিত' : 'Unassigned')}
                  </td>
                  <td className="px-4 py-3 text-xs">
                    <p className="text-slate-700 dark:text-slate-300">{ord.paymentMethod}</p>
                    <span className={`inline-block mt-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(ord.paymentStatus)}`}>
                      {statusLabel(ord.paymentStatus)}
                    </span>
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-slate-900 dark:text-slate-100 text-right">
                    {formatBDT(ord.total || ord.sellingPriceTotal)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold whitespace-nowrap ${getStatusStyles(ord.status)}`}>
                      {statusLabel(ord.status)}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openOrder(ord)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-sky-900/60"
                    >
                      <Eye className="w-3.5 h-3.5" /> {isBn ? 'পরিদর্শন' : 'Inspect'}
                    </button>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    {ordersLoading
                      ? (isBn ? 'অর্ডার লোড হচ্ছে...' : 'Loading orders...')
                      : (isBn ? 'কোনো মিল থাকা অর্ডার পাওয়া যায়নি।' : 'No matching orders found.')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Order Detail & Tracking Modal */}
      {selectedOrder && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65 backdrop-blur-[1px]"
          onClick={() => setSelectedId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl"
          >
            <div className="sticky top-0 z-10 bg-white dark:bg-[#0e1625] px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-mono">
                  {selectedOrder.id}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {selectedOrder.date} · {selectedOrder.type.toUpperCase()}
                  {selectedOrder.resellerName ? ` · ${isBn ? 'রিসেলার' : 'Reseller'}: ${selectedOrder.resellerName}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-6">
              {/* Customer, Delivery & Payment Summary */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0a111f] p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isBn ? 'ক্রেতার তথ্য' : 'Customer Information'}
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{selectedOrder.customerName || '—'}</p>
                  <p className="text-slate-600 dark:text-slate-300 font-tabular">{selectedOrder.phone || '—'}</p>
                  {selectedOrder.email && (
                    <p className="text-slate-500 dark:text-slate-400 break-all">{selectedOrder.email}</p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0a111f] p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isBn ? 'ডেলিভারি তথ্য' : 'Delivery Information'}
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{selectedOrder.deliveryMethod || '—'}</p>
                  <p className="text-slate-600 dark:text-slate-300">{selectedOrder.address || '—'}</p>
                  {selectedOrder.courierProvider && (
                    <p className="text-slate-500 dark:text-slate-400">{selectedOrder.courierProvider}</p>
                  )}
                </div>
                <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0a111f] p-3.5 space-y-1">
                  <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {isBn ? 'পেমেন্ট ও অবস্থা' : 'Payment & Status'}
                  </p>
                  <p className="font-semibold text-slate-900 dark:text-slate-100">{selectedOrder.paymentMethod || '—'}</p>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(selectedOrder.paymentStatus)}`}>
                      {statusLabel(selectedOrder.paymentStatus)}
                    </span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(selectedOrder.status)}`}>
                      {statusLabel(selectedOrder.status)}
                    </span>
                  </div>
                  {canConfirmPayment && (
                    <button
                      type="button"
                      disabled={paymentBusy || busy}
                      onClick={handleConfirmPayment}
                      className="mt-2 w-full h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 disabled:cursor-not-allowed text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {paymentBusy
                        ? isBn ? 'নিশ্চিত হচ্ছে...' : 'Confirming...'
                        : isBn ? 'পেমেন্ট নিশ্চিত করুন (Paid)' : 'Confirm Payment (Mark Paid)'}
                    </button>
                  )}
                  {selectedOrder.inventoryRestoredAt && (
                    <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold">
                      {isBn ? 'ইনভেন্টরি স্টক পুনরুদ্ধার হয়েছে' : 'Inventory Restored'}
                      <span className="block font-mono font-normal text-[10px] opacity-80">
                        {String(selectedOrder.inventoryRestoredAt).slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Failed Delivery Policy Notice (No Auto-Restoration) */}
              {selectedOrder.status === 'Failed Delivery' && !selectedOrder.inventoryRestoredAt && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/30 px-4 py-3 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <p>
                    <strong className="font-semibold">
                      {isBn ? 'Failed Delivery স্টক নীতি:' : 'Failed Delivery Stock Policy:'}
                    </strong>{' '}
                    {isBn
                      ? 'Failed Delivery অবস্থায় স্টক স্বয়ংক্রিয়ভাবে ফেরত হয় না। পার্সেলটি শারীরিকভাবে গুদামে পৌঁছানোর পর স্ট্যাটাস "Returned" করুন এবং তারপর নিশ্চিত করে স্টক পুনরুদ্ধার করুন।'
                      : 'Stock is NOT automatically restored on Failed Delivery. Only mark this order as "Returned" and restore stock after the parcel physically returns to the warehouse.'}
                  </p>
                </div>
              )}

              {/* Explicit Returned / Cancelled / Refunded Stock Restoration Action */}
              {canRestoreInventory && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-[#0a111f] px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2.5">
                  <input
                    value={restoreReason}
                    onChange={(e) => setRestoreReason(e.target.value)}
                    placeholder={
                      isBn
                        ? 'ঐচ্ছিক নোট (যেমন: পার্সেল গুদামে যাচাই করা হয়েছে)'
                        : 'Optional note (e.g., Parcel received & verified at warehouse)'
                    }
                    className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs"
                  />
                  <button
                    type="button"
                    disabled={restoreBusy || busy}
                    onClick={handleRestoreInventory}
                    className="h-9 px-4 rounded-lg bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 disabled:cursor-not-allowed text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {restoreBusy
                      ? isBn ? 'পুনরুদ্ধার হচ্ছে...' : 'Restoring...'
                      : isBn ? 'ফেরত আসা স্টক পুনরুদ্ধার করুন' : 'Restore Returned Stock'}
                  </button>
                </div>
              )}

              {/* Live Shared Tracking Timeline */}
              <TrackingTimeline
                order={selectedOrder}
                isBn={isBn}
                onCopyTracking={(trk) => {
                  navigator.clipboard?.writeText(trk).catch(() => {});
                  showToast(isBn ? `কপি হয়েছে: ${trk}` : `Copied ${trk}`, 'info');
                }}
              />

              {/* Update Tracking & Shipment Form */}
              <form
                onSubmit={handleSaveTracking}
                className="rounded-2xl border border-blue-200 dark:border-sky-900/70 bg-blue-50/40 dark:bg-sky-950/20 p-4 sm:p-5 space-y-4"
              >
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
                    {isBn ? 'অর্ডার ও শিপমেন্ট ট্র্যাকিং আপডেট করুন' : 'Update Live Order & Shipment Tracking'}
                  </h3>
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    {isBn ? 'ক্রেতা ও রিসেলারের সাথে সাথে সিঙ্ক হয়' : 'Syncs with Customer & Reseller'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'অর্ডার / শিপমেন্ট অবস্থা' : 'Order / Shipment Status'}
                    </label>
                    <select
                      value={trackingForm.status}
                      onChange={(e) => setTrackingForm({ ...trackingForm, status: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
                    >
                      {allowedStatusOptions.map((s) => (
                        <option key={s} value={s}>{statusLabel(s)}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'কুরিয়ার পার্টনার' : 'Courier Provider (Manual)'}
                    </label>
                    <select
                      value={trackingForm.courierProvider}
                      onChange={(e) => setTrackingForm({ ...trackingForm, courierProvider: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                    >
                      {couriers.map((c) => (
                        <option key={c.id} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'ট্র্যাকিং নম্বর' : 'Tracking Number'}
                    </label>
                    <input
                      value={trackingForm.trackingNumber}
                      onChange={(e) => setTrackingForm({ ...trackingForm, trackingNumber: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-400 mb-1">
                      {isBn ? 'সম্ভাব্য ডেলিভারি তারিখ' : 'Estimated Delivery'}
                    </label>
                    <input
                      type="date"
                      value={trackingForm.estimatedDelivery}
                      onChange={(e) => setTrackingForm({ ...trackingForm, estimatedDelivery: e.target.value })}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    value={trackingForm.trackingNote}
                    onChange={(e) => setTrackingForm({ ...trackingForm, trackingNote: e.target.value })}
                    placeholder={
                      isBn
                        ? 'টাইমলাইনে দৃশ্যমান নোট লিখুন (যেমন: ঢাকা হাব রাইডারের কাছে হস্তান্তর)...'
                        : 'Tracking note visible in timeline (e.g., Handed over to Dhaka hub rider)...'
                    }
                    className="flex-1 h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                  />
                  <button type="submit" className="btn-premium-primary h-10 px-5 rounded-xl text-xs whitespace-nowrap">
                    {isBn ? 'ট্র্যাকিং আপডেট সংরক্ষণ' : 'Save Tracking Update'}
                  </button>
                </div>
              </form>

              {/* Items & Financial Breakdown */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isBn ? 'অর্ডারের পণ্যসমূহ' : 'Order Items'}
                  </h3>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                    {(selectedOrder.items || []).map((item, i) => (
                      <div key={i} className="py-2 flex items-start justify-between gap-3">
                        <div>
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{item.name}</p>
                          <p className="text-slate-500">{item.variant} × {item.quantity}</p>
                        </div>
                        <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                          {formatBDT(Number(item.unitPrice || item.price || 0) * Number(item.quantity || 1))}
                        </span>
                      </div>
                    ))}
                  </div>
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">{isBn ? 'ছাড়' : 'Discount'}</span>
                      <span className="font-mono">-{formatBDT(selectedOrder.discount || 0)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">{isBn ? 'ডেলিভারি চার্জ' : 'Delivery Charge'}</span>
                      <span className="font-mono">{formatBDT(selectedOrder.deliveryFee || 0)}</span>
                    </div>
                    {selectedOrder.type === 'reseller' && selectedOrder.estimatedProfit !== undefined && (
                      <div className="flex justify-between text-emerald-700 dark:text-emerald-400 font-semibold">
                        <span>{isBn ? 'রিসেলার লাভ' : 'Reseller Margin'}</span>
                        <span className="font-mono">+{formatBDT(selectedOrder.estimatedProfit)}</span>
                      </div>
                    )}
                    <div className="flex justify-between text-sm font-bold pt-1 text-slate-900 dark:text-slate-100">
                      <span>{isBn ? 'মোট' : 'Total'}</span>
                      <span className="font-mono">{formatBDT(selectedOrder.total || selectedOrder.sellingPriceTotal)}</span>
                    </div>
                  </div>
                </div>

                {/* Refund & Internal Notes */}
                <div className="space-y-4">
                  <form
                    onSubmit={handleRefundSubmit}
                    className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/40 dark:bg-rose-950/20 p-4 space-y-2.5"
                  >
                    <h3 className="text-xs font-bold text-rose-800 dark:text-rose-300 flex items-center gap-1.5">
                      <RotateCcw className="w-3.5 h-3.5" /> {isBn ? 'রিফান্ড ব্যবস্থাপনা' : 'Refund Workflow'}
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <input
                        type="number"
                        required
                        min="0"
                        placeholder={isBn ? 'পরিমাণ (৳)' : 'Amount (৳)'}
                        value={refundForm.amount}
                        onChange={(e) => setRefundForm({ ...refundForm, amount: e.target.value })}
                        className="h-9 px-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#0a111f] text-xs font-mono"
                      />
                      <input
                        required
                        placeholder={isBn ? 'কারণ' : 'Reason'}
                        value={refundForm.reason}
                        onChange={(e) => setRefundForm({ ...refundForm, reason: e.target.value })}
                        className="sm:col-span-2 h-9 px-3 rounded-lg border border-rose-200 dark:border-rose-800 bg-white dark:bg-[#0a111f] text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      className="h-9 px-3.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                    >
                      {isBn ? 'রিফান্ড হিসেবে চিহ্নিত করুন' : 'Mark Refunded'}
                    </button>
                  </form>

                  <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
                    <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-slate-400" /> {isBn ? 'অভ্যন্তরীণ অ্যাডমিন নোট' : 'Internal Admin Notes'}
                    </h3>
                    <div className="flex gap-2">
                      <input
                        value={noteInput}
                        onChange={(e) => setNoteInput(e.target.value)}
                        placeholder={isBn ? 'ব্যক্তিগত অপারেশন নোট যোগ করুন...' : 'Add private operations note...'}
                        className="flex-1 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          addOrderNote(selectedOrder.id, noteInput);
                          setNoteInput('');
                        }}
                        className="h-9 px-3 rounded-lg bg-slate-900 dark:bg-sky-600 text-white text-xs font-semibold flex items-center gap-1"
                      >
                        <Send className="w-3.5 h-3.5" /> {isBn ? 'যোগ' : 'Add'}
                      </button>
                    </div>
                    <div className="space-y-1.5 max-h-28 overflow-y-auto">
                      {(selectedOrder.internalNotes || []).map((n) => (
                        <div key={n.id} className="text-[11px] bg-slate-50 dark:bg-[#0a111f] p-2 rounded-lg">
                          <p className="text-slate-800 dark:text-slate-200">{n.text}</p>
                          <p className="text-slate-400 mt-0.5">{n.author} · {n.timestamp}</p>
                        </div>
                      ))}
                      {(!selectedOrder.internalNotes || selectedOrder.internalNotes.length === 0) && (
                        <p className="text-[11px] text-slate-400">{isBn ? 'এখনো কোনো নোট নেই।' : 'No internal notes yet.'}</p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        variant={confirmState?.variant || 'warning'}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        busy={busy}
        onCancel={() => {
          if (!busy) setConfirmState(null);
        }}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
