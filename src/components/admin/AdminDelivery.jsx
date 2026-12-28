import { useState, useMemo } from 'react';
import { Truck, Plus, Trash2, Save, MessageSquareWarning } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { getAllowedNextStatuses } from '../../lib/orderService.js';
import { getStatusStyles } from '../../lib/utils.js';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

export default function AdminDelivery() {
  const {
    deliveryConfig,
    updateDeliveryConfig,
    couriers,
    saveCourier,
    deleteCourier,
    orders,
    updateOrderTracking,
    complaints,
    updateComplaintStatus,
  } = useStore();
  const { isBn, statusLabel } = useLanguage();

  const [subTab, setSubTab] = useState('shipments');
  const [zones, setZones] = useState(deliveryConfig.zones || []);
  const [threshold, setThreshold] = useState(deliveryConfig.freeShippingThreshold || 5000);
  const [newCourier, setNewCourier] = useState({ name: '', phone: '', coverage: '', manualNote: '' });
  const [confirmCourierId, setConfirmCourierId] = useState(null);
  const [confirmSaveRates, setConfirmSaveRates] = useState(false);
  const [shipFilter, setShipFilter] = useState('all');

  const shipments = useMemo(() => {
    if (shipFilter === 'pending') return orders.filter((o) => ['Order Placed', 'Order Confirmed', 'Processing', 'Ready to Ship'].includes(o.status));
    if (shipFilter === 'shipped') return orders.filter((o) => ['Shipped', 'Out for Delivery'].includes(o.status));
    if (shipFilter === 'delivered') return orders.filter((o) => o.status === 'Delivered');
    if (shipFilter === 'issues') return orders.filter((o) => ['Failed Delivery', 'Returned', 'Cancelled'].includes(o.status));
    return orders;
  }, [orders, shipFilter]);

  const deliveryRate = useMemo(() => {
    if (orders.length === 0) return 0;
    return Math.round((orders.filter((o) => o.status === 'Delivered').length / orders.length) * 100);
  }, [orders]);

  const filterLabels = {
    all: isBn ? 'সব' : 'All',
    pending: isBn ? 'পেন্ডিং' : 'Pending',
    shipped: isBn ? 'শিপড' : 'Shipped',
    delivered: isBn ? 'ডেলিভার্ড' : 'Delivered',
    issues: isBn ? 'সমস্যা' : 'Issues',
  };

  return (
    <div className="space-y-4">
      <div className="bg-blue-50 dark:bg-sky-950/30 border border-blue-200 dark:border-sky-900/60 rounded-xl px-4 py-2.5 text-xs text-blue-900 dark:text-sky-200 flex items-center gap-2">
        <Truck className="w-4 h-4 shrink-0" />
        {isBn
          ? 'ম্যানুয়াল কুরিয়ার ওয়ার্কফ্লো সক্রিয়: আপনার কুরিয়ার পার্টনারের মাধ্যমে পার্সেল বুক করে এখানে ট্র্যাকিং নম্বর আপডেট করুন।'
          : 'Manual courier workflow active: book parcels with your courier partner and update tracking numbers here.'}
      </div>

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'shipments', label: isBn ? 'শিপমেন্ট ও ট্র্যাকিং' : 'Shipments & Tracking' },
          { id: 'zones', label: isBn ? 'জোন ও চার্জ' : 'Zones & Charges' },
          { id: 'couriers', label: isBn ? 'কুরিয়ার পার্টনার' : 'Courier Providers' },
          { id: 'complaints', label: isBn ? `অভিযোগ (${complaints.filter((c) => c.status !== 'Resolved').length})` : `Complaints (${complaints.filter((c) => c.status !== 'Resolved').length})` },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setSubTab(t.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors ${
              subTab === t.id
                ? 'bg-slate-900 border-slate-900 dark:bg-sky-600 dark:border-sky-600 text-white'
                : 'bg-white dark:bg-[#0e1625] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {subTab === 'shipments' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { label: isBn ? 'পেন্ডিং / প্রস্তুত' : 'Pending / Ready', value: orders.filter((o) => ['Order Placed', 'Order Confirmed', 'Processing', 'Ready to Ship'].includes(o.status)).length, filter: 'pending' },
              { label: isBn ? 'পথে আছে' : 'In Transit', value: orders.filter((o) => ['Shipped', 'Out for Delivery'].includes(o.status)).length, filter: 'shipped' },
              { label: isBn ? 'ডেলিভার্ড' : 'Delivered', value: orders.filter((o) => o.status === 'Delivered').length, filter: 'delivered' },
              { label: isBn ? 'ডেলিভারি হার' : 'Delivery Rate', value: `${deliveryRate}%`, filter: 'issues' },
            ].map((k) => (
              <button
                key={k.label}
                type="button"
                onClick={() => setShipFilter(k.filter)}
                className="text-left bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5"
              >
                <p className="text-[11px] text-slate-500">{k.label}</p>
                <p className="text-xl font-bold font-mono mt-0.5">{k.value}</p>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {['all', 'pending', 'shipped', 'delivered', 'issues'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setShipFilter(f)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${
                  shipFilter === f
                    ? 'bg-[#0b63ce] text-white'
                    : 'bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300'
                }`}
              >
                {filterLabels[f]}
              </button>
            ))}
          </div>

          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {shipments.length === 0 ? (
              <p className="p-8 text-xs text-slate-400 text-center">
                {isBn ? 'কোনো শিপমেন্ট রেকর্ড পাওয়া যায়নি।' : 'No shipments found.'}
              </p>
            ) : (
              <div className="touch-scroll-x">
                <table className="w-full min-w-[600px] text-sm">
                  <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 text-left">
                    <tr>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'অর্ডার' : 'Order'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'প্রাপক' : 'Recipient'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'কুরিয়ার' : 'Courier'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'ট্র্যাকিং #' : 'Tracking #'}</th>
                      <th className="px-4 py-3 font-semibold">{isBn ? 'স্ট্যাটাস' : 'Status'}</th>
                      <th className="px-4 py-3 font-semibold text-right">{isBn ? 'দ্রুত আপডেট' : 'Quick Update'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {shipments.map((o) => (
                      <tr key={o.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-4 py-3 font-mono font-bold text-xs">{o.id}</td>
                        <td className="px-4 py-3 text-xs">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">{o.customerName}</p>
                          <p className="text-slate-500 truncate max-w-[200px]">{o.address}</p>
                        </td>
                        <td className="px-4 py-3">
                          <select
                            value={o.courierProvider || ''}
                            onChange={(e) => updateOrderTracking(o.id, { courierProvider: e.target.value })}
                            className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                          >
                            {couriers.map((c) => (
                              <option key={c.id} value={c.name}>{c.name}</option>
                            ))}
                          </select>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs">{o.trackingNumber}</td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getStatusStyles(o.status)}`}>{statusLabel(o.status)}</span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <select
                            value={o.status}
                            onChange={(e) => updateOrderTracking(o.id, { status: e.target.value })}
                            className="h-8 px-2 rounded border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
                          >
                            {[o.status, ...getAllowedNextStatuses(o.status, o.paymentStatus).filter((st) => st !== o.status)].map((st) => (
                              <option key={st} value={st}>{statusLabel(st)}</option>
                            ))}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {subTab === 'zones' && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'ডেলিভারি জোন ও চার্জ' : 'Delivery Zones & Charges'}
            </h3>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-500">{isBn ? 'ফ্রি শিপিং সীমা (৳):' : 'Free Shipping Over (৳):'}</span>
              <input
                type="number"
                value={threshold}
                onChange={(e) => setThreshold(Number(e.target.value))}
                className="w-28 h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-mono"
              />
            </div>
          </div>
          <div className="space-y-2.5">
            {zones.map((z, idx) => (
              <div key={z.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 p-3 rounded-xl border border-slate-200 dark:border-slate-800">
                <input
                  value={z.name}
                  onChange={(e) => setZones(zones.map((it, i) => (i === idx ? { ...it, name: e.target.value } : it)))}
                  className="sm:col-span-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-medium"
                />
                <input
                  type="number"
                  value={z.charge}
                  onChange={(e) => setZones(zones.map((it, i) => (i === idx ? { ...it, charge: Number(e.target.value) } : it)))}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono"
                />
                <input
                  value={z.eta}
                  onChange={(e) => setZones(zones.map((it, i) => (i === idx ? { ...it, eta: e.target.value } : it)))}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
                />
              </div>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setConfirmSaveRates(true)}
            className="btn-premium-primary px-5 py-2.5 rounded-xl text-xs"
          >
            <Save className="w-4 h-4" /> {isBn ? 'ডেলিভারি রেট সংরক্ষণ করুন' : 'Save Delivery Rates'}
          </button>
        </div>
      )}

      {subTab === 'couriers' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {couriers.map((c) => (
              <div key={c.id} className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="font-bold text-slate-900 dark:text-slate-100">{c.name}</h4>
                    <p className="text-xs text-slate-500">{c.coverage} · {c.phone}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(c.status)}`}>{statusLabel(c.status)}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-400">{c.manualNote}</p>
                <div className="flex gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => saveCourier({ ...c, status: c.status === 'Active' ? 'Inactive' : 'Active' })}
                    className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold"
                  >
                    {c.status === 'Active' ? (isBn ? 'নিষ্ক্রিয় করুন' : 'Disable') : (isBn ? 'সক্রিয় করুন' : 'Enable')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmCourierId(c.id)}
                    className="h-8 px-2.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                    aria-label={isBn ? 'কুরিয়ার মুছুন' : 'Remove courier'}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newCourier.name.trim()) return;
              saveCourier({ ...newCourier, status: 'Active' });
              setNewCourier({ name: '', phone: '', coverage: '', manualNote: '' });
            }}
            className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3"
          >
            <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'ম্যানুয়াল কুরিয়ার পার্টনার যোগ করুন' : 'Add Manual Courier Provider'}
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input required value={newCourier.name} onChange={(e) => setNewCourier({ ...newCourier, name: e.target.value })} placeholder={isBn ? 'কুরিয়ারের নাম' : 'Courier name'} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs" />
              <input value={newCourier.phone} onChange={(e) => setNewCourier({ ...newCourier, phone: e.target.value })} placeholder={isBn ? 'যোগাযোগ নম্বর' : 'Contact phone'} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs" />
              <input value={newCourier.coverage} onChange={(e) => setNewCourier({ ...newCourier, coverage: e.target.value })} placeholder={isBn ? 'কাভারেজ এলাকা' : 'Coverage area'} className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs" />
            </div>
            <input value={newCourier.manualNote} onChange={(e) => setNewCourier({ ...newCourier, manualNote: e.target.value })} placeholder={isBn ? 'বুকিং নির্দেশনা নোট...' : 'Booking workflow note...'} className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs" />
            <button type="submit" className="btn-premium-primary px-4 py-2 rounded-xl text-xs">
              <Plus className="w-3.5 h-3.5" /> {isBn ? 'কুরিয়ার যোগ করুন' : 'Add Courier'}
            </button>
          </form>
        </div>
      )}

      {subTab === 'complaints' && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
          {complaints.length === 0 ? (
            <p className="p-8 text-xs text-slate-400 text-center">
              {isBn ? 'কোনো সাপোর্ট অভিযোগ নেই।' : 'No support complaints yet.'}
            </p>
          ) : (
            complaints.map((c) => (
              <div key={c.id} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <MessageSquareWarning className="w-4 h-4 text-amber-500" />
                    <span className="font-mono text-xs font-bold">{c.id}</span>
                    <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{c.subject}</span>
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(c.status)}`}>{statusLabel(c.status)}</span>
                    <span className="text-[10px] uppercase font-semibold text-slate-400">{c.source}</span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-400">{c.message}</p>
                  <p className="text-[11px] text-slate-400">
                    {c.senderName} · {isBn ? 'অর্ডার' : 'Order'}: {c.orderId || (isBn ? 'সাধারণ' : 'General')} · {c.date}
                  </p>
                </div>
                <select
                  value={c.status}
                  onChange={(e) => updateComplaintStatus(c.id, e.target.value)}
                  className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold shrink-0"
                >
                  <option value="Open">{statusLabel('Open')}</option>
                  <option value="In Progress">{statusLabel('In Progress')}</option>
                  <option value="Resolved">{statusLabel('Resolved')}</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      <ConfirmDialog
        open={confirmSaveRates}
        variant="primary"
        title={isBn ? 'ডেলিভারি রেট সংরক্ষণ করবেন?' : 'Save Delivery Rates?'}
        message={isBn
          ? 'আপনার আপডেট করা ডেলিভারি জোন চার্জ এবং ফ্রি শিপিং সীমা সংরক্ষণ করবেন?'
          : 'Save your updated delivery zone charges and free shipping threshold?'}
        confirmLabel={isBn ? 'সংরক্ষণ করুন' : 'Save'}
        onCancel={() => setConfirmSaveRates(false)}
        onConfirm={() => {
          updateDeliveryConfig({ zones, freeShippingThreshold: threshold });
          setConfirmSaveRates(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(confirmCourierId)}
        variant="danger"
        title={isBn ? 'কুরিয়ার পার্টনার মুছে ফেলবেন?' : 'Remove Courier Provider?'}
        message={isBn
          ? 'এটি আপনার কুরিয়ার তালিকা থেকে মুছে যাবে। বিদ্যমান অর্ডার ট্র্যাকিং রেকর্ড অপরিবর্তিত থাকবে।'
          : 'This removes the courier from your selectable manual providers list. Existing order tracking records remain intact.'}
        confirmLabel={isBn ? 'মুছে ফেলুন' : 'Remove'}
        onCancel={() => setConfirmCourierId(null)}
        onConfirm={() => {
          deleteCourier(confirmCourierId);
          setConfirmCourierId(null);
        }}
      />
    </div>
  );
}
