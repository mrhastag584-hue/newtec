import {
  CheckCircle2,
  Clock,
  Package,
  ShieldCheck,
  Truck,
  MapPin,
  AlertTriangle,
  Copy,
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { EXCEPTION_STATUSES, buildOrderTimeline } from '../../lib/orderService.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';

const STAGE_ICONS = {
  'Order Placed': Clock,
  'Order Confirmed': ShieldCheck,
  Processing: Package,
  'Ready to Ship': Package,
  Shipped: Truck,
  'Out for Delivery': MapPin,
  Delivered: CheckCircle2,
};

export default function TrackingTimeline({ order, showHistory = true, onCopyTracking, isBn: isBnProp }) {
  const { isBn: ctxIsBn, statusLabel } = useLanguage();
  const isBn = isBnProp ?? ctxIsBn;
  if (!order) return null;

  const timeline = buildOrderTimeline(order);
  const isException = EXCEPTION_STATUSES.includes(order.status);
  const history = [...(order.trackingHistory || [])].reverse();

  return (
    <div className="space-y-5">
      {/* Meta Summary Bar */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'ট্র্যাকিং নম্বর' : 'Tracking Number'}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5">
            <span className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {order.trackingNumber || 'Pending'}
            </span>
            {order.trackingNumber && onCopyTracking && (
              <button
                type="button"
                onClick={() => onCopyTracking(order.trackingNumber)}
                aria-label="Copy tracking number"
                className="text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 shrink-0"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'কুরিয়ার' : 'Courier Provider'}
          </p>
          <p className="text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {order.courierProvider || order.deliveryMethod || 'Assigned soon'}
          </p>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'আনুমানিক ডেলিভারি' : 'Est. Delivery'}
          </p>
          <p className="font-mono text-xs sm:text-sm font-bold text-slate-900 dark:text-slate-100 mt-0.5 truncate">
            {order.estimatedDelivery || '2–4 days'}
          </p>
        </div>

        <div className="rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 p-3">
          <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
            {isBn ? 'পেমেন্ট অবস্থা' : 'Payment'}
          </p>
          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
            <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(order.paymentStatus)}`}>
              {statusLabel(order.paymentStatus || 'Pending')}
            </span>
            <span className="font-mono text-xs font-semibold text-slate-700 dark:text-slate-300">
              {formatBDT(order.total || order.sellingPriceTotal)}
            </span>
          </div>
        </div>
      </div>

      {/* Exception Banner */}
      {isException && (
        <div className="flex items-start gap-2.5 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70">
          <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
          <div className="text-xs">
            <p className="font-bold text-rose-900 dark:text-rose-200">
              {isBn ? `অর্ডারের অবস্থা: ${statusLabel(order.status)}` : `Order Status: ${order.status}`}
            </p>
            <p className="text-rose-700 dark:text-rose-300 mt-0.5">
              {order.refundAmount > 0
                ? isBn
                  ? `রেকর্ডকৃত রিফান্ড পরিমাণ: ${formatBDT(order.refundAmount)}।`
                  : `Refund amount recorded: ${formatBDT(order.refundAmount)}.`
                : isBn
                ? 'এই অর্ডারটি স্বাভাবিক ডেলিভারি প্রক্রিয়ার বাইরে রয়েছে বা পর্যালোচনার প্রয়োজন।'
                : 'This order requires attention or has exited the standard delivery flow.'}
            </p>
          </div>
        </div>
      )}

      {/* Visual Step Progress */}
      <div className="overflow-x-auto pb-1">
        <div className="grid grid-cols-1 sm:grid-cols-7 gap-3 sm:gap-1.5 min-w-0 sm:min-w-[640px]">
          {timeline.map((step, idx) => {
            const Icon = STAGE_ICONS[step.status] || Package;
            const completed = step.done;
            const active = step.active;
            return (
              <div key={step.status} className="relative flex sm:flex-col items-start sm:items-center gap-3 sm:gap-1.5">
                {idx < timeline.length - 1 && (
                  <div
                    className={`hidden sm:block absolute top-4 left-[calc(50%+16px)] right-[calc(-50%+16px)] h-0.5 ${
                      completed && timeline[idx + 1]?.done
                        ? 'bg-emerald-500'
                        : 'bg-slate-200 dark:bg-slate-700'
                    }`}
                  />
                )}
                <div
                  className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors ${
                    active
                      ? 'bg-[#0b63ce] dark:bg-sky-500 text-white ring-4 ring-blue-100 dark:ring-sky-900/60'
                      : completed
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-200 dark:bg-slate-800 text-slate-400 dark:text-slate-500'
                  }`}
                >
                  {completed && !active ? (
                    <CheckCircle2 className="w-4 h-4" />
                  ) : (
                    <Icon className="w-4 h-4" />
                  )}
                </div>
                <div className="sm:text-center min-w-0">
                  <p
                    className={`text-xs font-semibold leading-tight ${
                      active
                        ? 'text-[#0b63ce] dark:text-sky-400'
                        : completed
                        ? 'text-slate-900 dark:text-slate-100'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {statusLabel(step.label)}
                  </p>
                  <p className="text-[10px] text-slate-500 dark:text-slate-400 font-tabular mt-0.5 truncate">
                    {step.date === 'Pending' && isBn
                      ? 'অপেক্ষমাণ'
                      : step.date === 'Skipped' && isBn
                      ? 'এড়িয়ে যাওয়া হয়েছে'
                      : step.date}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Delivery Address */}
      {order.address && (
        <div className="flex items-start gap-2 text-xs text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-[#0a111f] px-3.5 py-2.5 rounded-xl border border-slate-100 dark:border-slate-800">
          <MapPin className="w-4 h-4 text-[#0b63ce] dark:text-sky-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {isBn ? 'ডেলিভারি ঠিকানা:' : 'Shipping to:'}{' '}
            </span>
            {order.customerName} · {order.address} ({order.phone})
          </div>
        </div>
      )}

      {/* Tracking History Log */}
      {showHistory && history.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            {isBn ? 'ডেলিভারি আপডেট ইতিহাস' : 'Delivery History'}
          </h4>
          <div className="border-l-2 border-slate-200 dark:border-slate-700 ml-2 pl-4 space-y-3">
            {history.map((evt) => (
              <div key={evt.id} className="relative">
                <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-[#0b63ce] dark:bg-sky-400 ring-2 ring-white dark:ring-[#0e1625]" />
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(evt.status)}`}>
                    {statusLabel(evt.status)}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {evt.timestamp}
                  </span>
                  {evt.actor && (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      · {evt.actor}
                    </span>
                  )}
                </div>
                {evt.note && (
                  <p className="text-xs text-slate-700 dark:text-slate-300 mt-1 leading-relaxed">
                    {evt.note}
                  </p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
