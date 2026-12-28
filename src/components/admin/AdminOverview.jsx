import { useState, useMemo } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { useStore } from '../../context/StoreContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';

function buildOrderSeries(orders = [], period = 'monthly') {
  const valid = orders.filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded');
  const buckets = new Map();

  for (const ord of valid) {
    const rawDate = String(ord.date || ord.createdAt || '').slice(0, 10);
    const dt = rawDate ? new Date(`${rawDate}T00:00:00`) : new Date();
    if (Number.isNaN(dt.getTime())) continue;

    let key = rawDate;
    let label = rawDate;
    if (period === 'yearly') {
      key = String(dt.getFullYear());
      label = key;
    } else if (period === 'monthly') {
      key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      label = dt.toLocaleString('en-US', { month: 'short', year: '2-digit' });
    } else if (period === 'weekly') {
      const start = new Date(dt);
      start.setDate(dt.getDate() - dt.getDay());
      key = start.toISOString().slice(0, 10);
      label = start.toLocaleString('en-US', { month: 'short', day: '2-digit' });
    } else {
      key = rawDate || dt.toISOString().slice(0, 10);
      label = dt.toLocaleString('en-US', { month: 'short', day: '2-digit' });
    }

    const curr = buckets.get(key) || { key, label, retail: 0, reseller: 0, orders: 0 };
    const amount = Number(ord.total || ord.sellingPriceTotal || 0);
    if (ord.type === 'reseller') curr.reseller += amount;
    else curr.retail += amount;
    curr.orders += 1;
    buckets.set(key, curr);
  }

  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key)).slice(-12);
}

export default function AdminOverview({ onNavigate }) {
  const {
    orders,
    allProducts,
    categories,
    brands,
    customers,
    resellers,
    reviews,
    refunds,
    transactions,
    activityLogs,
  } = useStore();
  const { isDark } = useTheme();
  const { statusLabel, isBn } = useLanguage();
  const [period, setPeriod] = useState('monthly');

  const stats = useMemo(() => {
    const countBy = (st) => orders.filter((o) => o.status === st).length;
    const totalRevenue = orders
      .filter((o) => o.status !== 'Cancelled' && o.status !== 'Refunded')
      .reduce((s, o) => s + Number(o.total || o.sellingPriceTotal || 0), 0);
    const totalDeliveryCharges = orders.reduce((s, o) => s + Number(o.deliveryFee || 0), 0);
    const totalRefunds = refunds.reduce((s, r) => s + Number(r.amount || 0), 0);
    const totalResellerEarnings = transactions.reduce((s, t) => s + Number(t.amount || 0), 0);
    const lowStockProducts = allProducts.filter((p) => Number(p.stock) > 0 && Number(p.stock) <= 5).length;
    const outOfStockProducts = allProducts.filter((p) => Number(p.stock) <= 0).length;
    const activeResellers = resellers.filter((r) => r.status === 'Verified' || r.status === 'Active').length;
    const pendingResellers = resellers.filter((r) => r.status === 'Pending Review').length;
    const pendingReviews = reviews.filter((r) => r.status === 'Pending').length;

    return {
      totalRevenue,
      totalOrders: orders.length,
      pendingOrders: countBy('Order Placed') + countBy('Order Confirmed'),
      processingOrders: countBy('Processing') + countBy('Ready to Ship'),
      shippedOrders: countBy('Shipped') + countBy('Out for Delivery'),
      deliveredOrders: countBy('Delivered'),
      cancelledOrders: countBy('Cancelled'),
      totalCustomers: customers.length,
      totalResellers: resellers.length,
      activeResellers,
      pendingResellers,
      totalProducts: allProducts.length,
      lowStockProducts,
      outOfStockProducts,
      totalReviews: reviews.length,
      pendingReviews,
      totalRefunds,
      totalDeliveryCharges,
      totalResellerEarnings,
    };
  }, [orders, allProducts, customers, resellers, reviews, refunds, transactions]);

  const topProducts = useMemo(() => {
    const map = new Map();
    orders.forEach((o) => {
      (o.items || []).forEach((it) => {
        const key = it.name || it.productId;
        const curr = map.get(key) || { name: key, qty: 0, revenue: 0 };
        curr.qty += Number(it.quantity || 1);
        curr.revenue += Number(it.unitPrice || it.price || 0) * Number(it.quantity || 1);
        map.set(key, curr);
      });
    });
    return [...map.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5);
  }, [orders]);

  const bestCategories = useMemo(
    () =>
      categories
        .map((c) => ({
          name: c.name,
          count: allProducts.filter((p) => p.category === c.slug).length,
          active: c.isActive !== false,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    [categories, allProducts]
  );

  const bestBrands = useMemo(
    () =>
      brands
        .map((b) => ({
          name: b.name,
          count: allProducts.filter((p) => p.brand?.toLowerCase() === b.name?.toLowerCase()).length,
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 5),
    [brands, allProducts]
  );

  const chartData = useMemo(() => buildOrderSeries(orders, period), [orders, period]);

  const periodLabels = {
    daily: isBn ? 'দৈনিক' : 'Daily',
    weekly: isBn ? 'সাপ্তাহিক' : 'Weekly',
    monthly: isBn ? 'মাসিক' : 'Monthly',
    yearly: isBn ? 'বার্ষিক' : 'Yearly',
  };

  const kpiCards = [
    { label: isBn ? 'মোট আয়' : 'Total Revenue', value: formatBDT(stats.totalRevenue), accent: 'text-[#0b63ce] dark:text-sky-400', tab: 'finance' },
    { label: isBn ? 'মোট অর্ডার' : 'Total Orders', value: stats.totalOrders, tab: 'orders' },
    { label: isBn ? 'পেন্ডিং অর্ডার' : 'Pending Orders', value: stats.pendingOrders, accent: 'text-amber-600 dark:text-amber-400', tab: 'orders' },
    { label: isBn ? 'প্রসেসিং অর্ডার' : 'Processing', value: stats.processingOrders, tab: 'orders' },
    { label: isBn ? 'শিপড / পথে' : 'Shipped', value: stats.shippedOrders, accent: 'text-blue-600 dark:text-sky-400', tab: 'orders' },
    { label: isBn ? 'ডেলিভার্ড' : 'Delivered', value: stats.deliveredOrders, accent: 'text-emerald-600 dark:text-emerald-400', tab: 'orders' },
    { label: isBn ? 'বাতিল' : 'Cancelled', value: stats.cancelledOrders, accent: 'text-rose-600 dark:text-rose-400', tab: 'orders' },
    { label: isBn ? 'মোট কাস্টমার' : 'Total Customers', value: stats.totalCustomers, tab: 'customers' },
    { label: isBn ? 'মোট রিসেলার' : 'Total Resellers', value: stats.totalResellers, tab: 'resellers' },
    { label: isBn ? 'সক্রিয় রিসেলার' : 'Active Resellers', value: stats.activeResellers, accent: 'text-emerald-600 dark:text-emerald-400', tab: 'resellers' },
    { label: isBn ? 'রিসেলার আবেদন' : 'Pending Resellers', value: stats.pendingResellers, accent: 'text-amber-600 dark:text-amber-400', tab: 'resellers' },
    { label: isBn ? 'মোট পণ্য' : 'Total Products', value: stats.totalProducts, tab: 'products' },
    { label: isBn ? 'লো স্টক' : 'Low Stock (≤5)', value: stats.lowStockProducts, accent: 'text-amber-600 dark:text-amber-400', tab: 'products' },
    { label: isBn ? 'স্টক আউট' : 'Out of Stock', value: stats.outOfStockProducts, accent: 'text-rose-600 dark:text-rose-400', tab: 'products' },
    { label: isBn ? 'মোট রিভিউ' : 'Total Reviews', value: stats.totalReviews, tab: 'reviews' },
    { label: isBn ? 'পেন্ডিং রিভিউ' : 'Pending Reviews', value: stats.pendingReviews, accent: 'text-amber-600 dark:text-amber-400', tab: 'reviews' },
    { label: isBn ? 'মোট রিফান্ড' : 'Total Refunds', value: formatBDT(stats.totalRefunds), accent: 'text-rose-600 dark:text-rose-400', tab: 'finance' },
    { label: isBn ? 'ডেলিভারি চার্জ' : 'Delivery Charges', value: formatBDT(stats.totalDeliveryCharges), tab: 'delivery' },
    { label: isBn ? 'রিসেলার আয়' : 'Reseller Earnings', value: formatBDT(stats.totalResellerEarnings), accent: 'text-emerald-600 dark:text-emerald-400', tab: 'finance' },
  ];

  const tooltipStyle = {
    backgroundColor: isDark ? '#0e1625' : '#ffffff',
    borderColor: isDark ? '#334155' : '#e2e8f0',
    borderRadius: '0.75rem',
    color: isDark ? '#f1f5f9' : '#0f172a',
  };

  return (
    <div className="space-y-5">
      {/* Comprehensive KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5">
        {kpiCards.map((k) => (
          <button
            key={k.label}
            type="button"
            onClick={() => onNavigate?.(k.tab)}
            className="text-left bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 hover:border-[#0b63ce]/45 dark:hover:border-sky-500/45 rounded-xl p-3.5 transition-colors"
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {k.label}
            </p>
            <p className={`text-lg sm:text-xl font-bold font-mono font-tabular mt-1 truncate ${k.accent || 'text-slate-900 dark:text-slate-100'}`}>
              {k.value}
            </p>
          </button>
        ))}
      </div>

      {/* Period Reports & Revenue Charts */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        <div className="xl:col-span-2 bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'রাজস্ব ও বিক্রয় রিপোর্ট' : 'Revenue & Sales Report'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isBn ? 'প্রকৃত অর্ডার থেকে খুচরা বনাম রিসেলার বিক্রি' : 'Retail vs. Reseller revenue derived from live orders'}
              </p>
            </div>
            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-[#0a111f] p-1 border border-slate-200 dark:border-slate-800">
              {['daily', 'weekly', 'monthly', 'yearly'].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`px-2.5 sm:px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                    period === p
                      ? 'bg-white dark:bg-sky-600 text-[#0b63ce] dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {periodLabels[p]}
                </button>
              ))}
            </div>
          </div>
          {chartData.length === 0 ? (
            <div className="h-60 sm:h-72 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 text-center px-4">
              {isBn
                ? 'এখনো কোনো বিক্রয় ডেটা নেই। নতুন অর্ডার প্লেস হলে এখানে চার্ট দেখা যাবে।'
                : 'No sales data yet. Revenue trends will appear here once real orders are placed.'}
            </div>
          ) : (
            <div className="h-60 sm:h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
                  <YAxis
                    tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }}
                    tickFormatter={(v) => (v >= 1000000 ? `৳${(v / 1000000).toFixed(1)}M` : v >= 1000 ? `৳${(v / 1000).toFixed(0)}k` : `৳${v}`)}
                  />
                  <Tooltip formatter={(val) => formatBDT(val)} contentStyle={tooltipStyle} />
                  <Area type="monotone" dataKey="retail" name={isBn ? 'খুচরা' : 'Retail'} stroke={isDark ? '#38bdf8' : '#0b63ce'} fill={isDark ? '#38bdf8' : '#0b63ce'} fillOpacity={0.14} strokeWidth={2} />
                  <Area type="monotone" dataKey="reseller" name={isBn ? 'রিসেলার' : 'Reseller'} stroke={isDark ? '#34d399' : '#15803d'} fill={isDark ? '#34d399' : '#15803d'} fillOpacity={0.14} strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6">
          <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-1">
            {isBn ? 'অর্ডার পরিসংখ্যান' : 'Order Volume'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
            {isBn ? `${periodLabels[period]} অর্ডার ট্রেন্ড` : `${periodLabels[period]} orders trend`}
          </p>
          {chartData.length === 0 ? (
            <div className="h-60 sm:h-72 flex items-center justify-center rounded-xl border border-dashed border-slate-200 dark:border-slate-800 text-sm text-slate-500 dark:text-slate-400 text-center px-4">
              {isBn ? 'কোনো অর্ডার রেকর্ড পাওয়া যায়নি।' : 'No order records yet.'}
            </div>
          ) : (
            <div className="h-60 sm:h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#1e293b' : '#e2e8f0'} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: isDark ? '#94a3b8' : '#64748b' }} />
                  <YAxis tick={{ fontSize: 10, fill: isDark ? '#94a3b8' : '#64748b' }} allowDecimals={false} />
                  <Tooltip contentStyle={tooltipStyle} />
                  <Bar dataKey="orders" name={isBn ? 'অর্ডার' : 'Orders'} fill={isDark ? '#38bdf8' : '#0b63ce'} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Top Performers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {isBn ? 'সর্বাধিক বিক্রিত পণ্য' : 'Top-Selling Products'}
          </h3>
          {topProducts.length === 0 ? (
            <p className="text-xs text-slate-400 py-4">{isBn ? 'এখনো কোনো বিক্রয় রেকর্ড নেই।' : 'No sales recorded yet.'}</p>
          ) : (
            <div className="space-y-3">
              {topProducts.map((p, i) => (
                <div key={p.name} className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="w-5 h-5 rounded-md bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-400 font-bold flex items-center justify-center shrink-0">
                      {i + 1}
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200 truncate">{p.name}</span>
                  </div>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100 shrink-0">
                    {formatBDT(p.revenue)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {isBn ? 'সেরা ক্যাটাগরি' : 'Best-Performing Categories'}
          </h3>
          <div className="space-y-2.5">
            {bestCategories.map((c) => (
              <div key={c.name} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200">{c.name}</span>
                  <span className="font-mono text-slate-500 dark:text-slate-400">
                    {c.count} {isBn ? 'টি' : 'items'}
                  </span>
                </div>
                <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-[#0b63ce] dark:bg-sky-400"
                    style={{ width: `${Math.min(100, (c.count / Math.max(1, allProducts.length)) * 300)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
            {isBn ? 'সেরা ব্র্যান্ড' : 'Best-Performing Brands'}
          </h3>
          <div className="space-y-2.5">
            {bestBrands.map((b) => (
              <div key={b.name} className="flex items-center justify-between text-xs py-1 border-b border-slate-100 dark:border-slate-800 last:border-0">
                <span className="font-medium text-slate-800 dark:text-slate-200">{b.name}</span>
                <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 font-mono text-slate-700 dark:text-slate-300">
                  {b.count} {isBn ? 'টি পণ্য' : 'products'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Recent Orders, Registrations & Activities */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'সাম্প্রতিক অর্ডার' : 'Recent Orders'}
            </h3>
            <button type="button" onClick={() => onNavigate?.('orders')} className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline">
              {isBn ? 'সব দেখুন' : 'View All'}
            </button>
          </div>
          {orders.length === 0 ? (
            <p className="px-5 py-8 text-xs text-slate-400 text-center">
              {isBn ? 'এখনো কোনো অর্ডার নেই।' : 'No orders placed yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {orders.slice(0, 5).map((ord) => (
                <div key={ord.id} className="px-5 py-3 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-mono font-bold text-slate-900 dark:text-slate-100">{ord.id}</p>
                    <p className="text-slate-500 dark:text-slate-400 truncate">
                      {ord.customerName} · {ord.type}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {formatBDT(ord.total || ord.sellingPriceTotal)}
                    </p>
                    <span className={`inline-block px-2 py-0.5 rounded text-[10px] font-semibold mt-0.5 ${getStatusStyles(ord.status)}`}>
                      {statusLabel(ord.status)}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'সাম্প্রতিক কার্যক্রম ও নিবন্ধন' : 'Recent Registrations & Activity'}
            </h3>
            <button type="button" onClick={() => onNavigate?.('logs')} className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline">
              {isBn ? 'অডিট লগ' : 'Audit Logs'}
            </button>
          </div>
          {resellers.length === 0 && customers.length === 0 && activityLogs.length === 0 ? (
            <p className="px-5 py-8 text-xs text-slate-400 text-center">
              {isBn ? 'এখনো কোনো নিবন্ধন বা কার্যক্রম নেই।' : 'No recent registrations or admin activities yet.'}
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {resellers.slice(0, 2).map((r) => (
                <div key={r.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {isBn ? 'রিসেলার' : 'Reseller'}: {r.businessName}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">{r.name} · {isBn ? 'যোগদান' : 'Joined'} {r.joinedDate}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${getStatusStyles(r.status)}`}>
                    {statusLabel(r.status)}
                  </span>
                </div>
              ))}
              {customers.slice(0, 2).map((c) => (
                <div key={c.id} className="px-5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {isBn ? 'কাস্টমার' : 'Customer'}: {c.name}
                    </p>
                    <p className="text-slate-500 dark:text-slate-400">{c.city} · {isBn ? 'যোগদান' : 'Joined'} {c.joinedDate}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${getStatusStyles(c.status)}`}>
                    {statusLabel(c.status)}
                  </span>
                </div>
              ))}
              {activityLogs.slice(0, 2).map((log) => (
                <div key={log.id} className="px-5 py-2.5 text-xs bg-slate-50/60 dark:bg-[#0a111f]">
                  <p className="font-medium text-slate-800 dark:text-slate-200">
                    {log.actor}: <span className="text-[#0b63ce] dark:text-sky-400">{log.action}</span> — {log.target}
                  </p>
                  <p className="text-[10px] font-mono text-slate-400 mt-0.5">{log.timestamp}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
