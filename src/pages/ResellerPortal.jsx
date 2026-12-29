import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Wallet,
  User,
  HelpCircle,
  Search,
  Plus,
  Trash2,
  ArrowLeft,
  CheckCircle2,
  Menu,
  X,
  ChevronRight,
  Truck,
  LogOut,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiClient } from '../lib/apiClient.js';
import { resellerService } from '../lib/resellerService.js';
import { ALL_ORDER_STATUSES } from '../lib/orderService.js';
import { calculateResellerMetrics, formatBDT, getStatusStyles } from '../lib/utils.js';
import ProductVisual from '../components/common/ProductVisual.jsx';
import TrackingTimeline from '../components/common/TrackingTimeline.jsx';
import ProfileView from '../components/common/ProfileView.jsx';
import ResellerWalletSection from '../components/reseller/ResellerWalletSection.jsx';

import ConfirmDialog from '../components/common/ConfirmDialog.jsx';

const RESELLER_NAV = [
  { id: 'overview', labelEn: 'Overview', labelBn: 'ওভারভিউ', shortEn: 'Overview', shortBn: 'ওভারভিউ', icon: LayoutDashboard },
  { id: 'catalog', labelEn: 'Reseller Products', labelBn: 'রিসেলার পণ্য', shortEn: 'Catalog', shortBn: 'ক্যাটালগ', icon: Package },
  { id: 'orders', labelEn: 'Reseller Orders', labelBn: 'রিসেলার অর্ডার', shortEn: 'Orders', shortBn: 'অর্ডার', icon: ShoppingBag },
  { id: 'tracking', labelEn: 'Order Tracking', labelBn: 'অর্ডার ট্র্যাকিং', shortEn: 'Track', shortBn: 'ট্র্যাকিং', icon: Truck },
  { id: 'earnings', labelEn: 'Earnings', labelBn: 'আয়', shortEn: 'Earnings', shortBn: 'আয়', icon: Wallet },
  { id: 'profile', labelEn: 'Reseller Profile', labelBn: 'রিসেলার প্রোফাইল', shortEn: 'Profile', shortBn: 'প্রোফাইল', icon: User },
  { id: 'support', labelEn: 'Support', labelBn: 'সাপোর্ট', shortEn: 'Support', shortBn: 'সাপোর্ট', icon: HelpCircle },
];

const CATALOG_PAGE_SIZE = 12;

function makeResellerOrderIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rs-ord-${crypto.randomUUID()}`;
  }
  return `rs-ord-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export default function ResellerPortal() {
  const {
    products,
    activeCategories,
    orders,
    transactions,
    user,
    resellerDraft,
    addToResellerDraft,
    updateResellerDraftItem,
    removeResellerDraftItem,
    submitResellerOrder,
    refreshOrders,
    updateUserProfile,
    uploadProfileMedia,
    removeProfileMedia,
    submitComplaint,
    logout,
    showToast,
    backendReady,
  } = useStore();
  const { t, catName, statusLabel, isBn } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const handleSignOut = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };
  const rawTab = searchParams.get('tab') || 'overview';
  // Redirect removed duplicate Payment History route seamlessly to Earnings
  const activeTab = rawTab === 'payments' ? 'earnings' : rawTab;
  const [confirmOrderOpen, setConfirmOrderOpen] = useState(false);
  const [submittingOrder, setSubmittingOrder] = useState(false);
  const orderIdempotencyRef = useRef({ fingerprint: '', key: '' });

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [catalogSearch, setCatalogSearch] = useState('');
  const [catalogCategory, setCatalogCategory] = useState('all');
  const [catalogSort, setCatalogSort] = useState('margin');
  const [catalogPage, setCatalogPage] = useState(1);
  const [trackSearch, setTrackSearch] = useState('');
  const [trackStatusFilter, setTrackStatusFilter] = useState('all');
  const [trackedOrderId, setTrackedOrderId] = useState(null);
  const [orderForm, setOrderForm] = useState({
    customerName: '',
    phone: '',
    address: '',
    paymentMethod: 'Cash on Delivery',
  });
  const [supportMessage, setSupportMessage] = useState('');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportOrderId, setSupportOrderId] = useState('');

  useEffect(() => {
    if (!drawerOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen]);

  const selectTab = (tabId) => {
    setSearchParams({ tab: tabId });
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [assignedProducts, setAssignedProducts] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogError, setCatalogError] = useState('');

  const loadAssignedProducts = useCallback(async () => {
    if (!backendReady || !user?.id) return;
    setCatalogLoading(true);
    setCatalogError('');
    try {
      const res = await apiClient.get('/api/reseller/products');
      if (!res?.ok) {
        setCatalogError(
          res?.error ||
            (isBn ? 'বরাদ্দকৃত পণ্য লোড করা যায়নি।' : 'Failed to load assigned products.')
        );
        setAssignedProducts([]);
        return;
      }
      setAssignedProducts(Array.isArray(res.products) ? res.products : []);
    } catch (err) {
      setCatalogError(
        err?.message ||
          (isBn ? 'বরাদ্দকৃত পণ্য লোড করা যায়নি।' : 'Failed to load assigned products.')
      );
      setAssignedProducts([]);
    } finally {
      setCatalogLoading(false);
    }
  }, [backendReady, user?.id, isBn]);

  useEffect(() => {
    if (!backendReady || !user?.id) return;
    refreshOrders().catch(() => {});
  }, [backendReady, user?.id, refreshOrders]);

  useEffect(() => {
    if (!backendReady || !user?.id) {
      setAssignedProducts([]);
      setCatalogError('');
      return;
    }
    loadAssignedProducts();
  }, [backendReady, user?.id, user?.resellerId, loadAssignedProducts]);

  const catalogProducts = backendReady ? assignedProducts : products;

  const resellerOrders = useMemo(() => {
    const base = orders.filter((o) => o.type === 'reseller');
    if (user?.role === 'reseller') {
      return base.filter(
        (o) =>
          !o.resellerId ||
          (user.resellerId && o.resellerId === user.resellerId) ||
          (o.customerId && o.customerId === user.id)
      );
    }
    return base;
  }, [orders, user]);
  const [liveWallet, setLiveWallet] = useState(null);
  const summary = useMemo(
    () => resellerService.summarizeResellerOrders(resellerOrders, transactions, liveWallet),
    [resellerOrders, transactions, liveWallet]
  );

  const trackedOrders = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    return resellerOrders.filter((o) => {
      if (trackStatusFilter !== 'all' && o.status !== trackStatusFilter) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        (o.customerName || '').toLowerCase().includes(q) ||
        (o.trackingNumber || '').toLowerCase().includes(q)
      );
    });
  }, [resellerOrders, trackSearch, trackStatusFilter]);

  const selectedTrackedOrder = trackedOrders.find((o) => o.id === trackedOrderId) || trackedOrders[0] || null;

  const filteredCatalog = useMemo(() => {
    const q = catalogSearch.trim().toLowerCase();
    const list = catalogProducts.filter((p) => {
      if (catalogCategory !== 'all' && p.category !== catalogCategory) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
    if (catalogSort === 'margin') {
      list.sort((a, b) => (b.price - b.resellerPrice) - (a.price - a.resellerPrice));
    } else if (catalogSort === 'price-asc') {
      list.sort((a, b) => a.resellerPrice - b.resellerPrice);
    } else if (catalogSort === 'price-desc') {
      list.sort((a, b) => b.resellerPrice - a.resellerPrice);
    }
    return list;
  }, [catalogProducts, catalogSearch, catalogCategory, catalogSort]);

  const catalogTotalPages = Math.max(1, Math.ceil(filteredCatalog.length / CATALOG_PAGE_SIZE));
  const safePage = Math.min(catalogPage, catalogTotalPages);
  const pagedCatalog = filteredCatalog.slice(
    (safePage - 1) * CATALOG_PAGE_SIZE,
    safePage * CATALOG_PAGE_SIZE
  );

  const visibleProductIds = useMemo(() => new Set(catalogProducts.map((p) => p.id)), [catalogProducts]);
  const visibleDraft = useMemo(
    () => resellerDraft.filter((item) => visibleProductIds.has(item.id)),
    [resellerDraft, visibleProductIds]
  );
  const draftMetrics = calculateResellerMetrics(visibleDraft);
  const draftCount = visibleDraft.reduce((s, i) => s + i.quantity, 0);
  const activeNavMeta = RESELLER_NAV.find((n) => n.id === activeTab) || RESELLER_NAV[0];

  const handleCreateOrder = (e) => {
    e.preventDefault();
    if (visibleDraft.length === 0) {
      showToast(
        isBn
          ? 'প্রথমে রিসেলার পণ্য থেকে অন্তত একটি পণ্য যোগ করুন।'
          : 'Add at least one product from Reseller Products first.',
        'info'
      );
      return;
    }
    setConfirmOrderOpen(true);
  };

  const confirmPlaceResellerOrder = async () => {
    const fingerprint = JSON.stringify({
      userId: user?.id || '',
      customerName: orderForm.customerName.trim(),
      phone: orderForm.phone.trim(),
      address: orderForm.address.trim(),
      paymentMethod: orderForm.paymentMethod,
      items: visibleDraft.map((item) => ({
        id: item.id,
        variantId: item.variantId || null,
        variant: item.variant || item.storage?.[0] || 'Standard',
        quantity: Number(item.quantity || 1),
        sellingPrice: Number(item.sellingPrice ?? item.price ?? 0),
      })),
    });

    if (orderIdempotencyRef.current.fingerprint !== fingerprint || !orderIdempotencyRef.current.key) {
      orderIdempotencyRef.current = {
        fingerprint,
        key: makeResellerOrderIdempotencyKey(),
      };
    }

    setSubmittingOrder(true);
    try {
      const created = await submitResellerOrder({
        ...orderForm,
        idempotencyKey: orderIdempotencyRef.current.key,
      });
      if (created) {
        orderIdempotencyRef.current = { fingerprint: '', key: '' };
        setOrderForm({ customerName: '', phone: '', address: '', paymentMethod: 'Cash on Delivery' });
      }
    } catch {
      // Error toast is already displayed by StoreContext; keep draft, form, and idempotencyKey intact
    } finally {
      setSubmittingOrder(false);
      setConfirmOrderOpen(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f5f6f8] dark:bg-[#060b14] overflow-x-clip transition-colors">
      <div className="max-w-[1380px] mx-auto px-3 sm:px-4 py-4 sm:py-8">
        {/* Top Context Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 mb-4 sm:mb-6">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <Link
                to="/"
                className="text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 inline-flex items-center gap-1 mb-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> {isBn ? 'স্টোরফ্রন্ট' : 'Storefront'}
              </Link>
              <h1 className="text-xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                {t('reseller.title')}
              </h1>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 truncate">
                {user?.businessName || user?.name || (isBn ? 'রিসেলার পার্টনার' : 'Reseller Partner')} · {isBn ? 'পাইকারি মার্জিন ওয়ার্কস্পেস' : 'Wholesale margin workspace'}
              </p>
            </div>

            {/* Mobile Drawer Trigger */}
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label={isBn ? 'রিসেলার মেনু খুলুন' : 'Open reseller menu'}
              className="lg:hidden h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-slate-800 dark:text-slate-100 text-xs font-semibold flex items-center gap-1.5 shrink-0 active:bg-slate-100 dark:active:bg-slate-800"
            >
              <Menu className="w-4 h-4" />
              <span>{t('nav.menu')}</span>
            </button>
          </div>

          <button
            type="button"
            onClick={() => selectTab('catalog')}
            className="btn-premium-primary w-full sm:w-auto min-h-[44px] px-4 py-2.5 rounded-xl text-sm whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('reseller.createOrder')} ({draftCount})</span>
          </button>
        </div>

        {/* Mobile / Tablet Horizontally Swipeable Tab Navigation */}
        <nav
          aria-label={isBn ? 'রিসেলার সেকশনসমূহ' : 'Reseller sections'}
          className="lg:hidden touch-scroll-x no-scrollbar flex items-center gap-2 pb-3 mb-4 -mx-3 px-3 sm:-mx-4 sm:px-4"
        >
          {RESELLER_NAV.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  isActive
                    ? 'bg-[#0b63ce] border-[#0b63ce] dark:bg-sky-600 dark:border-sky-600 text-white shadow-xs'
                    : 'bg-white dark:bg-[#0e1625] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 active:bg-slate-100 dark:active:bg-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{isBn ? item.shortBn : item.shortEn}</span>
              </button>
            );
          })}
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-6 items-start">
          {/* Desktop Sidebar */}
          <aside className="hidden lg:flex bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 flex-col gap-1 sticky top-28">
            {RESELLER_NAV.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => selectTab(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap transition-colors text-left ${
                    activeTab === item.id
                      ? 'bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-400 font-semibold'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {isBn ? item.labelBn : item.labelEn}
                </button>
              );
            })}
            <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors text-left"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                {t('cust.logout')}
              </button>
            </div>
          </aside>

          {/* Main Workspace */}
          <main className="min-w-0 space-y-5 sm:space-y-6">
            {activeTab === 'overview' && (
              <>
                {/* Compact Responsive KPI Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 sm:gap-4">
                  {[
                    { label: t('reseller.totalOrders'), value: summary.totalOrders, mono: true },
                    { label: t('reseller.totalSales'), value: formatBDT(summary.totalSales), mono: true },
                    { label: t('reseller.totalEarnings'), value: formatBDT(summary.totalEarnings), mono: true, highlight: 'text-emerald-700 dark:text-emerald-400' },
                    { label: isBn ? 'উত্তোলনযোগ্য ব্যালেন্স' : 'Available Balance', value: formatBDT(summary.availableBalance), mono: true, highlight: 'text-[#0b63ce] dark:text-sky-400' },
                    { label: t('reseller.pendingPay'), value: formatBDT(summary.pendingEarnings), mono: true, highlight: 'text-amber-700 dark:text-amber-400', spanFullMobile: true },
                  ].map((kpi) => (
                    <div
                      key={kpi.label}
                      className={`bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-3.5 sm:p-4 ${
                        kpi.spanFullMobile ? 'col-span-2 lg:col-span-1' : ''
                      }`}
                    >
                      <p className="text-[11px] sm:text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
                      <p className={`text-base sm:text-xl font-bold mt-1 font-tabular truncate ${kpi.mono ? 'font-mono' : ''} ${kpi.highlight || 'text-slate-900 dark:text-slate-100'}`}>
                        {kpi.value}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Mobile Quick Actions */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {[
                    { label: isBn ? 'ক্যাটালগ দেখুন' : 'Browse Catalog', tab: 'catalog', icon: Package },
                    { label: isBn ? 'নতুন অর্ডার' : 'New Order', tab: 'catalog', icon: Plus },
                    { label: t('reseller.earnings'), tab: 'earnings', icon: Wallet },
                    { label: isBn ? 'সাপোর্ট নিন' : 'Get Support', tab: 'support', icon: HelpCircle },
                  ].map((act) => {
                    const Icon = act.icon;
                    return (
                      <button
                        key={act.label}
                        type="button"
                        onClick={() => selectTab(act.tab)}
                        className="min-h-[46px] px-3 py-2.5 rounded-xl bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 hover:border-[#0b63ce]/40 dark:hover:border-sky-500/50 active:bg-slate-50 dark:active:bg-slate-800 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 transition-colors"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <Icon className="w-4 h-4 text-[#0b63ce] dark:text-sky-400 shrink-0" />
                          <span className="truncate">{act.label}</span>
                        </span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 shrink-0" />
                      </button>
                    );
                  })}
                </div>

                {/* Recent Orders */}
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                      {isBn ? 'সাম্প্রতিক রিসেলার অর্ডার' : 'Recent Reseller Orders'}
                    </h2>
                    <button
                      type="button"
                      onClick={() => selectTab('orders')}
                      className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline"
                    >
                      {isBn ? 'সব পরিচালনা করুন' : 'Manage All'}
                    </button>
                  </div>

                  {/* Mobile Stacked Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {resellerOrders.slice(0, 6).map((ord) => (
                      <div key={ord.id} className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-mono font-bold text-slate-900 dark:text-slate-100">{ord.id}</span>
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getStatusStyles(ord.status)}`}>
                            {statusLabel(ord.status)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">{ord.customerName}</p>
                        <div className="grid grid-cols-3 gap-2 pt-1 text-xs">
                          <div>
                            <p className="text-slate-400 dark:text-slate-500">{t('reseller.cost')}</p>
                            <p className="font-mono font-tabular font-semibold text-slate-700 dark:text-slate-300">{formatBDT(ord.resellerCostTotal)}</p>
                          </div>
                          <div>
                            <p className="text-slate-400 dark:text-slate-500">{isBn ? 'বিক্রয়' : 'Sell'}</p>
                            <p className="font-mono font-tabular font-semibold text-slate-900 dark:text-slate-100">{formatBDT(ord.sellingPriceTotal || ord.total)}</p>
                          </div>
                          <div className="text-right">
                            <p className="text-slate-400 dark:text-slate-500">{t('reseller.profit')}</p>
                            <p className="font-mono font-tabular font-bold text-emerald-700 dark:text-emerald-400">+{formatBDT(ord.estimatedProfit)}</p>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
                        <tr>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'অর্ডার আইডি' : 'Order ID'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'ক্রেতা' : 'Customer'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{isBn ? 'রিসেলার খরচ' : 'Reseller Cost'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{isBn ? 'বিক্রয় মূল্য' : 'Selling Price'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{t('reseller.profit')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {resellerOrders.slice(0, 6).map((ord) => (
                          <tr key={ord.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-5 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">{ord.id}</td>
                            <td className="px-5 py-3 text-slate-700 dark:text-slate-300">{ord.customerName}</td>
                            <td className="px-5 py-3">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles(ord.status)}`}>
                                {statusLabel(ord.status)}
                              </span>
                            </td>
                            <td className="px-5 py-3 font-mono font-tabular text-slate-600 dark:text-slate-400 text-right">
                              {formatBDT(ord.resellerCostTotal)}
                            </td>
                            <td className="px-5 py-3 font-mono font-tabular text-slate-900 dark:text-slate-100 font-semibold text-right">
                              {formatBDT(ord.sellingPriceTotal || ord.total)}
                            </td>
                            <td className="px-5 py-3 font-mono font-tabular text-emerald-700 dark:text-emerald-400 font-bold text-right">
                              +{formatBDT(ord.estimatedProfit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}

            {activeTab === 'catalog' && (
              <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                <div className="p-4 sm:p-5 border-b border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {isBn ? 'রিসেলার পণ্য ক্যাটালগ' : 'Reseller Product Catalog'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isBn
                          ? `${filteredCatalog.length}টি পাইকারি পণ্য · লাভ স্বয়ংক্রিয়ভাবে হিসাব করা হয়েছে`
                          : `${filteredCatalog.length} wholesale items · margins calculated automatically`}
                      </p>
                    </div>
                    <div className="flex items-center gap-3 self-start sm:self-auto">
                      {backendReady && (
                        <button
                          type="button"
                          onClick={loadAssignedProducts}
                          disabled={catalogLoading}
                          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-[#0b63ce] dark:hover:text-sky-400 disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${catalogLoading ? 'animate-spin' : ''}`} />
                          {isBn ? 'রিফ্রেশ' : 'Refresh'}
                        </button>
                      )}
                      {draftCount > 0 && (
                        <button
                          type="button"
                          onClick={() => selectTab('orders')}
                          className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline"
                        >
                          {isBn ? `ড্রাফট অর্ডার দেখুন (${draftCount}) →` : `Review Draft Order (${draftCount}) →`}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div className="relative">
                      <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={catalogSearch}
                        onChange={(e) => {
                          setCatalogSearch(e.target.value);
                          setCatalogPage(1);
                        }}
                        placeholder={isBn ? 'SKU বা নাম দিয়ে খুঁজুন...' : 'Search SKU or name...'}
                        className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-xs sm:text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                      />
                    </div>
                    <select
                      value={catalogCategory}
                      onChange={(e) => {
                        setCatalogCategory(e.target.value);
                        setCatalogPage(1);
                      }}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                    >
                      <option value="all">{t('shop.allCats')}</option>
                      {activeCategories.map((c) => (
                        <option key={c.slug} value={c.slug}>{catName(c.slug, c.name)}</option>
                      ))}
                    </select>
                    <select
                      value={catalogSort}
                      onChange={(e) => {
                        setCatalogSort(e.target.value);
                        setCatalogPage(1);
                      }}
                      className="w-full h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-xs sm:text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                    >
                      <option value="margin">{isBn ? 'সর্বোচ্চ লাভ আগে' : 'Highest Profit First'}</option>
                      <option value="price-asc">{isBn ? 'পাইকারি মূল্য: কম থেকে বেশি' : 'Reseller Price: Low to High'}</option>
                      <option value="price-desc">{isBn ? 'পাইকারি মূল্য: বেশি থেকে কম' : 'Reseller Price: High to Low'}</option>
                    </select>
                  </div>
                </div>

                {catalogError && (
                  <div className="m-4 rounded-xl border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-rose-700 dark:text-rose-300">
                    <div className="flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{catalogError}</span>
                    </div>
                    <button
                      type="button"
                      onClick={loadAssignedProducts}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-semibold hover:bg-rose-700"
                    >
                      {isBn ? 'আবার চেষ্টা করুন' : 'Retry'}
                    </button>
                  </div>
                )}

                {catalogLoading && pagedCatalog.length === 0 ? (
                  <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                    <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-[#0b63ce] dark:text-sky-400" />
                    {isBn ? 'বরাদ্দকৃত পণ্য লোড হচ্ছে...' : 'Loading assigned products...'}
                  </div>
                ) : !catalogError && pagedCatalog.length === 0 ? (
                  <div className="p-10 text-center space-y-2">
                    <Package className="w-8 h-8 mx-auto text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                      {catalogProducts.length === 0
                        ? isBn
                          ? 'আপনার রিসেলার অ্যাকাউন্টে এখনো কোনো পণ্য বরাদ্দ করা হয়নি।'
                          : 'No products assigned to your reseller account yet.'
                        : isBn
                          ? 'আপনার অনুসন্ধান বা ফিল্টারের সাথে কোনো পণ্য মেলেনি।'
                          : 'No assigned products match your current search or filter.'}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {catalogProducts.length === 0
                        ? isBn
                          ? 'পণ্য বরাদ্দের জন্য অ্যাডমিনের সাথে যোগাযোগ করুন।'
                          : 'Please contact Admin to assign products to your account.'
                        : isBn
                          ? 'অন্য কিওয়ার্ড বা ক্যাটাগরি দিয়ে চেষ্টা করুন।'
                          : 'Try clearing your search term or selecting another category.'}
                    </p>
                  </div>
                ) : (
                  <>
                {/* Mobile 2-Column Wholesale Product Grid */}
                <div className="md:hidden grid grid-cols-2 gap-2.5 p-3">
                  {pagedCatalog.map((product) => {
                    const margin = resellerService.getProductMargin(product);
                    return (
                      <div
                        key={product.id}
                        className="product-card-wave rounded-2xl overflow-hidden flex flex-col"
                      >
                        <div className="relative aspect-[4/3] product-stage-surface px-2 pt-2 pb-4 flex items-center justify-center overflow-hidden">
                          <ProductVisual product={product} className="w-full h-full" />
                          <svg
                            aria-hidden="true"
                            viewBox="0 0 240 22"
                            preserveAspectRatio="none"
                            className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-4 z-10"
                          >
                            <path d="M0,11 C55,22 110,0 175,10 C205,15 225,13 240,6 L240,22 L0,22 Z" fill="var(--card-wave-fill)" />
                            <path d="M0,11 C55,22 110,0 175,10 C205,15 225,13 240,6" fill="none" stroke="currentColor" strokeWidth="1.2" className="text-sky-200/80 dark:text-sky-800/70" />
                          </svg>
                        </div>
                        <div className="flex-1 flex flex-col gap-1 px-2.5 pb-2.5 pt-0.5 bg-white dark:bg-[#0e1625]">
                          <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">{product.brand}</p>
                          <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 line-clamp-2 min-h-[2rem] leading-snug">
                            {product.name}
                          </p>
                          <div className="mt-1 space-y-0.5 text-[11px] font-tabular">
                            <div className="flex justify-between gap-1 text-slate-500 dark:text-slate-400">
                              <span>{t('reseller.retail')}</span>
                              <span className="font-mono line-through">{formatBDT(margin.retailPrice)}</span>
                            </div>
                            <div className="flex justify-between gap-1 font-bold text-[#0b63ce] dark:text-sky-400">
                              <span>{t('reseller.cost')}</span>
                              <span className="font-mono">{formatBDT(margin.resellerPrice)}</span>
                            </div>
                            <div className="flex justify-between gap-1 font-semibold text-emerald-700 dark:text-emerald-400">
                              <span>{t('reseller.profit')}</span>
                              <span className="font-mono">+{formatBDT(margin.profit)}</span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => addToResellerDraft(product, margin.retailPrice)}
                            className="btn-premium-cart w-full mt-2 min-h-[40px] rounded-xl text-xs"
                          >
                            {t('reseller.addToOrder')}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
                      <tr>
                        <th className="px-5 py-3 font-semibold">{isBn ? 'পণ্য' : 'Product'}</th>
                        <th className="px-4 py-3 font-semibold">{isBn ? 'স্টক' : 'Stock'}</th>
                        <th className="px-4 py-3 font-semibold text-right">{isBn ? 'ক্রেতা মূল্য' : 'Customer Price'}</th>
                        <th className="px-4 py-3 font-semibold text-right">{isBn ? 'রিসেলার মূল্য' : 'Reseller Price'}</th>
                        <th className="px-4 py-3 font-semibold text-right">{isBn ? 'আনুমানিক লাভ' : 'Est. Profit'}</th>
                        <th className="px-5 py-3 font-semibold text-right">{isBn ? 'অ্যাকশন' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pagedCatalog.map((product) => {
                        const margin = resellerService.getProductMargin(product);
                        return (
                          <tr key={product.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-5 py-3">
                              <div className="flex items-center gap-3 min-w-[220px]">
                                <div className="w-11 h-11 rounded border border-slate-200 dark:border-slate-700 product-stage-surface bg-sky-50 p-1 shrink-0 overflow-hidden">
                                  <ProductVisual product={product} className="w-full h-full" />
                                </div>
                                <div>
                                  <p className="font-semibold text-slate-900 dark:text-slate-100 leading-snug">{product.name}</p>
                                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">{product.brand} · {product.sku}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-xs font-tabular">
                              <span className={product.stock > 0 ? 'text-emerald-700 dark:text-emerald-400 font-medium' : 'text-rose-600 dark:text-rose-400'}>
                                {product.stock > 0 ? (isBn ? `${product.stock}টি` : `${product.stock} units`) : (isBn ? 'শেষ' : 'Out')}
                              </span>
                            </td>
                            <td className="px-4 py-3 font-mono font-tabular text-slate-600 dark:text-slate-400 text-right">
                              {formatBDT(margin.retailPrice)}
                            </td>
                            <td className="px-4 py-3 font-mono font-tabular font-bold text-[#0b63ce] dark:text-sky-400 text-right">
                              {formatBDT(margin.resellerPrice)}
                            </td>
                            <td className="px-4 py-3 font-mono font-tabular text-emerald-700 dark:text-emerald-400 font-semibold text-right">
                              +{formatBDT(margin.profit)}
                              <span className="block text-[10px] text-slate-400 dark:text-slate-500 font-normal">({margin.marginPercent}%)</span>
                            </td>
                            <td className="px-5 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => addToResellerDraft(product, margin.retailPrice)}
                                className="btn-premium-cart px-3.5 py-1.5 rounded-lg text-xs whitespace-nowrap"
                              >
                                {t('reseller.addToOrder')}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                  </>
                )}

                {/* Pagination Bar */}
                {catalogTotalPages > 1 && (
                  <div className="px-4 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 font-tabular">
                      {t('shop.pageOf')} {safePage} {t('shop.of')} {catalogTotalPages}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => setCatalogPage((p) => Math.max(1, p - 1))}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40"
                      >
                        {t('page.prev')}
                      </button>
                      <button
                        type="button"
                        disabled={safePage >= catalogTotalPages}
                        onClick={() => setCatalogPage((p) => Math.min(catalogTotalPages, p + 1))}
                        className="min-h-[38px] px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40"
                      >
                        {t('page.next')}
                      </button>
                    </div>
                  </div>
                )}
                {/* Proceed to checkout bar when items are selected */}
                {visibleDraft.length > 0 && (
                  <div className="px-4 py-3 border-t border-slate-100 dark:border-slate-800 bg-blue-50/70 dark:bg-sky-950/30 flex flex-wrap items-center justify-between gap-3">
                    <div className="text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-200">
                      {isBn
                        ? `${draftCount}টি পণ্য নির্বাচিত · আনুমানিক লাভ: `
                        : `${draftCount} item(s) selected · Est. profit: `}
                      <strong className="font-mono text-emerald-700 dark:text-emerald-400">
                        +{formatBDT(draftMetrics.totalProfit)}
                      </strong>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectTab('orders')}
                      className="btn-premium-primary px-4 py-2 rounded-lg text-xs"
                    >
                      {isBn ? 'অর্ডার সম্পন্ন করুন →' : 'Continue to Order Checkout →'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {activeTab === 'orders' && (
              <div className="space-y-5 sm:space-y-6">
                {/* Active Draft Order Checkout (only rendered when products are already selected — no empty intermediate page) */}
                {visibleDraft.length > 0 && (
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800 mb-4 sm:mb-5">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                        {isBn ? 'রিসেলার অর্ডার সম্পন্ন করুন' : 'Complete Reseller Order'}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {isBn
                          ? 'প্রতিটি পণ্যের বিক্রয় মূল্য পরিবর্তন করে সাথে সাথে লাভ দেখুন।'
                          : 'Adjust selling price per item for live profit math.'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => selectTab('catalog')}
                      className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline"
                    >
                      {isBn ? '+ আরও পণ্য যোগ করুন' : '+ Add More Products'}
                    </button>
                  </div>

                  {false ? null : (
                    <form onSubmit={handleCreateOrder} className="space-y-5">
                      {/* Mobile Draft Item Cards */}
                      <div className="md:hidden space-y-3">
                        {visibleDraft.map((item) => {
                          const lineProfit = (item.sellingPrice - item.resellerPrice) * item.quantity;
                          return (
                            <div key={item.id} className="border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] rounded-xl p-3.5 space-y-3">
                              <div className="flex items-start justify-between gap-2">
                                <div className="min-w-0">
                                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">{item.name}</p>
                                  <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                                    {t('reseller.cost')}: {formatBDT(item.resellerPrice)}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => removeResellerDraftItem(item.id)}
                                  aria-label={`Remove ${item.name}`}
                                  className="w-9 h-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              <div className="grid grid-cols-2 gap-3">
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                    {isBn ? 'বিক্রয় মূল্য (৳)' : 'Sell Price (৳)'}
                                  </label>
                                  <input
                                    type="number"
                                    min={item.resellerPrice}
                                    value={item.sellingPrice}
                                    onChange={(e) =>
                                      updateResellerDraftItem(item.id, { sellingPrice: Number(e.target.value) })
                                    }
                                    className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-slate-900 dark:text-slate-100 font-mono font-tabular text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                                  />
                                </div>
                                <div>
                                  <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                                    {isBn ? 'পরিমাণ' : 'Quantity'}
                                  </label>
                                  <input
                                    type="number"
                                    min={1}
                                    max={50}
                                    value={item.quantity}
                                    onChange={(e) =>
                                      updateResellerDraftItem(item.id, { quantity: Number(e.target.value) })
                                    }
                                    className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-slate-900 dark:text-slate-100 text-center font-tabular text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                                  />
                                </div>
                              </div>
                              <div className="flex justify-between items-center pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
                                <span className="text-slate-500 dark:text-slate-400">{isBn ? 'এই পণ্যে লাভ' : 'Line profit'}</span>
                                <span className="font-mono font-tabular font-bold text-emerald-700 dark:text-emerald-400">
                                  +{formatBDT(lineProfit)}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {/* Desktop Draft Table */}
                      <div className="hidden md:block overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                        <table className="w-full text-sm">
                          <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
                            <tr>
                              <th className="px-4 py-2.5 font-semibold">{isBn ? 'পণ্য' : 'Product'}</th>
                              <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'রিসেলার খরচ' : 'Reseller Cost'}</th>
                              <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'আপনার বিক্রয় মূল্য' : 'Your Selling Price'}</th>
                              <th className="px-3 py-2.5 font-semibold text-center">{isBn ? 'পরিমাণ' : 'Qty'}</th>
                              <th className="px-3 py-2.5 font-semibold text-right">{t('reseller.profit')}</th>
                              <th className="px-3 py-2.5" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                            {visibleDraft.map((item) => {
                              const lineProfit = (item.sellingPrice - item.resellerPrice) * item.quantity;
                              return (
                                <tr key={item.id}>
                                  <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100">{item.name}</td>
                                  <td className="px-3 py-3 font-mono font-tabular text-slate-600 dark:text-slate-400 text-right">
                                    {formatBDT(item.resellerPrice)}
                                  </td>
                                  <td className="px-3 py-3 text-right">
                                    <input
                                      type="number"
                                      min={item.resellerPrice}
                                      value={item.sellingPrice}
                                      onChange={(e) =>
                                        updateResellerDraftItem(item.id, { sellingPrice: Number(e.target.value) })
                                      }
                                      className="w-28 h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-right font-mono font-tabular text-xs focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                                    />
                                  </td>
                                  <td className="px-3 py-3 text-center">
                                    <input
                                      type="number"
                                      min={1}
                                      max={50}
                                      value={item.quantity}
                                      onChange={(e) =>
                                        updateResellerDraftItem(item.id, { quantity: Number(e.target.value) })
                                      }
                                      className="w-16 h-9 px-2 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-center font-tabular text-xs focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                                    />
                                  </td>
                                  <td className="px-3 py-3 font-mono font-tabular font-bold text-emerald-700 dark:text-emerald-400 text-right">
                                    +{formatBDT(lineProfit)}
                                  </td>
                                  <td className="px-3 py-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => removeResellerDraftItem(item.id)}
                                      className="text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 p-1"
                                    >
                                      <Trash2 className="w-4 h-4" />
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        <input
                          required
                          type="text"
                          placeholder={isBn ? 'ক্রেতার পুরো নাম *' : 'End Customer Full Name *'}
                          value={orderForm.customerName}
                          onChange={(e) => setOrderForm({ ...orderForm, customerName: e.target.value })}
                          className="w-full h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                        />
                        <input
                          required
                          type="tel"
                          placeholder={isBn ? 'ক্রেতার ফোন নম্বর *' : 'Customer Phone Number *'}
                          value={orderForm.phone}
                          onChange={(e) => setOrderForm({ ...orderForm, phone: e.target.value })}
                          className="w-full h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                        />
                        <input
                          required
                          type="text"
                          placeholder={isBn ? 'ডেলিভারি ঠিকানা (বাসা, রোড, এলাকা, শহর) *' : 'Delivery Address (House, Road, Area, City) *'}
                          value={orderForm.address}
                          onChange={(e) => setOrderForm({ ...orderForm, address: e.target.value })}
                          className="w-full h-11 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm md:col-span-2 focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                        />
                      </div>

                      <div className="bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="grid grid-cols-3 gap-3 sm:flex sm:gap-6 text-xs sm:text-sm">
                          <div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('reseller.cost')}</p>
                            <p className="font-mono font-tabular font-bold text-slate-900 dark:text-slate-100">{formatBDT(draftMetrics.totalCost)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{isBn ? 'সংগ্রহ' : 'Collect'}</p>
                            <p className="font-mono font-tabular font-bold text-slate-900 dark:text-slate-100">{formatBDT(draftMetrics.totalSell)}</p>
                          </div>
                          <div>
                            <p className="text-[11px] text-slate-500 dark:text-slate-400">{t('reseller.profit')}</p>
                            <p className="font-mono font-tabular font-bold text-emerald-700 dark:text-emerald-400">+{formatBDT(draftMetrics.totalProfit)}</p>
                          </div>
                        </div>

                        <button
                          type="submit"
                          className="btn-premium-primary w-full sm:w-auto min-h-[44px] px-6 py-2.5 rounded-xl text-sm"
                        >
                          {t('reseller.submitOrder')}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
                )}

                {/* All Reseller Orders */}
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="px-4 sm:px-6 py-4 border-b border-slate-100 dark:border-slate-800">
                    <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('reseller.allOrders')}</h2>
                  </div>

                  {/* Mobile Stacked Order Cards */}
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {resellerOrders.map((ord) => (
                      <div key={ord.id} className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-sm text-slate-900 dark:text-slate-100">{ord.id}</span>
                          <span className={`px-2 py-0.5 rounded text-[11px] font-semibold ${getStatusStyles(ord.status)}`}>
                            {statusLabel(ord.status)}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {ord.customerName} · <span className="text-xs text-slate-500 dark:text-slate-400 font-tabular">{ord.phone}</span>
                        </p>
                        <div className="flex justify-between text-xs pt-1">
                          <span className="text-slate-500 dark:text-slate-400 font-tabular">{ord.date}</span>
                          <div className="flex gap-3 font-mono font-tabular">
                            <span className="font-semibold text-slate-900 dark:text-slate-100">{formatBDT(ord.sellingPriceTotal || ord.total)}</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400">+{formatBDT(ord.estimatedProfit)}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Desktop Table */}
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-sm">
                      <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
                        <tr>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'অর্ডার আইডি' : 'Order ID'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'তারিখ' : 'Date'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'ক্রেতা' : 'Customer'}</th>
                          <th className="px-5 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{isBn ? 'মোট বিক্রয়' : 'Sell Total'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{t('reseller.profit')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {resellerOrders.map((ord) => (
                          <tr key={ord.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-5 py-3 font-mono font-semibold text-slate-900 dark:text-slate-100">{ord.id}</td>
                            <td className="px-5 py-3 text-slate-500 dark:text-slate-400 font-tabular">{ord.date}</td>
                            <td className="px-5 py-3 text-slate-700 dark:text-slate-300">
                              <p className="font-medium text-slate-900 dark:text-slate-100">{ord.customerName}</p>
                              <p className="text-xs text-slate-500 dark:text-slate-400">{ord.phone}</p>
                            </td>
                            <td className="px-5 py-3">
                              <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles(ord.status)}`}>
                                {statusLabel(ord.status)}
                              </span>
                            </td>
                            <td className="px-5 py-3 font-mono font-tabular font-semibold text-slate-900 dark:text-slate-100 text-right">
                              {formatBDT(ord.sellingPriceTotal || ord.total)}
                            </td>
                            <td className="px-5 py-3 font-mono font-tabular font-bold text-emerald-700 dark:text-emerald-400 text-right">
                              +{formatBDT(ord.estimatedProfit)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {resellerOrders.length === 0 && (
                    <div className="px-6 py-10 text-center space-y-3">
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {isBn ? 'এখনো কোনো রিসেলার অর্ডার নেই।' : 'No reseller orders placed yet.'}
                      </p>
                      <button
                        type="button"
                        onClick={() => selectTab('catalog')}
                        className="btn-premium-primary px-4 py-2 rounded-lg text-xs"
                      >
                        {isBn ? '+ পণ্য নির্বাচন করে অর্ডার করুন' : '+ Select Products to Order'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {activeTab === 'earnings' && (
              <ResellerWalletSection
                user={user}
                isBn={isBn}
                statusLabel={statusLabel}
                backendReady={backendReady}
                onWalletLoaded={setLiveWallet}
              />
            )}

            {activeTab === 'tracking' && (
              <div className="space-y-4">
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="search"
                      value={trackSearch}
                      onChange={(e) => setTrackSearch(e.target.value)}
                      placeholder={isBn ? 'অর্ডার আইডি বা ট্র্যাকিং নম্বর খুঁজুন...' : 'Search by Order ID, tracking #, or customer...'}
                      className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
                    />
                  </div>
                  <select
                    value={trackStatusFilter}
                    onChange={(e) => setTrackStatusFilter(e.target.value)}
                    className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
                  >
                    <option value="all">All Statuses ({resellerOrders.length})</option>
                    {ALL_ORDER_STATUSES.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                  <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden divide-y divide-slate-100 dark:divide-slate-800">
                    {trackedOrders.map((ord) => (
                      <button
                        key={ord.id}
                        type="button"
                        onClick={() => setTrackedOrderId(ord.id)}
                        className={`w-full text-left p-4 transition-colors ${
                          selectedTrackedOrder?.id === ord.id
                            ? 'bg-blue-50/70 dark:bg-sky-950/35'
                            : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono font-bold text-sm">{ord.id}</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(ord.status)}`}>
                            {statusLabel(ord.status)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{ord.customerName}</p>
                        <p className="text-[11px] font-mono text-slate-400 mt-0.5">{ord.trackingNumber}</p>
                      </button>
                    ))}
                    {trackedOrders.length === 0 && (
                      <p className="p-6 text-xs text-slate-500 text-center">No matching reseller orders found.</p>
                    )}
                  </div>

                  <div className="xl:col-span-2 bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6">
                    {selectedTrackedOrder ? (
                      <div className="space-y-4">
                        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100 dark:border-slate-800">
                          <div>
                            <h3 className="text-base font-bold font-mono">{selectedTrackedOrder.id}</h3>
                            <p className="text-xs text-slate-500">
                              Live tracking synced directly with TechVault Admin fulfillment.
                            </p>
                          </div>
                          <span className={`px-2.5 py-1 rounded text-xs font-semibold ${getStatusStyles(selectedTrackedOrder.status)}`}>
                            {statusLabel(selectedTrackedOrder.status)}
                          </span>
                        </div>
                        <TrackingTimeline
                          order={selectedTrackedOrder}
                          isBn={isBn}
                          onCopyTracking={(trk) => {
                            navigator.clipboard?.writeText(trk).catch(() => {});
                            showToast(`Copied ${trk}`, 'info');
                          }}
                        />
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500 text-center py-10">Select an order to inspect live tracking.</p>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === 'profile' && (
              <ProfileView
                user={user || { name: '', email: '', role: 'reseller', status: 'Pending Review', tier: 'Starter' }}
                roleLabel={isBn ? 'ভেরিফায়েড রিসেলার' : 'Reseller Partner'}
                badgeText={user?.tier || (isBn ? 'পার্টনার' : 'Partner')}
                onSave={user?.role === 'reseller' ? updateUserProfile : undefined}
                onUploadMedia={user?.role === 'reseller' ? uploadProfileMedia : undefined}
                onRemoveMedia={user?.role === 'reseller' ? removeProfileMedia : undefined}
                isBn={isBn}
                stats={[
                  { label: isBn ? 'মোট অর্ডার' : 'Total Orders', value: summary.totalOrders },
                  { label: isBn ? 'মোট বিক্রয়' : 'Total Sales', value: formatBDT(summary.totalSales) },
                  { label: isBn ? 'মোট আয়' : 'Total Earnings', value: formatBDT(summary.totalEarnings), color: 'text-emerald-600' },
                  { label: isBn ? 'বকেয়া আয়' : 'Pending Earnings', value: formatBDT(summary.pendingEarnings), color: 'text-amber-600' },
                ]}
                extraMeta={[
                  { label: isBn ? 'রিসেলার আইডি' : 'Reseller ID', value: user?.id || '—' },
                  { label: isBn ? 'ব্যবসার নাম' : 'Business Name', value: user?.businessName || '—' },
                  { label: isBn ? 'পেআউট পদ্ধতি' : 'Payout Method', value: user?.bankAccount || '—' },
                ]}
              >
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-slate-600 dark:text-slate-400">
                    {isBn ? 'সফল ডেলিভারি:' : 'Successful deliveries:'}{' '}
                    <strong className="text-emerald-600">{resellerOrders.filter((o) => o.status === 'Delivered').length}</strong> ·{' '}
                    {isBn ? 'বাতিল/ফেরত:' : 'Cancelled/Returned:'}{' '}
                    <strong className="text-rose-600">{resellerOrders.filter((o) => o.status === 'Cancelled' || o.status === 'Returned').length}</strong>
                  </div>
                  <button type="button" onClick={() => selectTab('tracking')} className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> {isBn ? 'অর্ডার ট্র্যাকিং খুলুন →' : 'Open Order Tracking →'}
                  </button>
                </div>
              </ProfileView>
            )}

            {activeTab === 'support' && (
              <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 max-w-2xl space-y-4">
                <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isBn ? 'রিসেলার সাপোর্ট ডেস্ক' : 'Reseller Support Desk'}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  {isBn
                    ? 'বাল্ক স্টক নিশ্চিতকরণ, কাস্টম ইনভয়েস ব্র্যান্ডিং বা কুরিয়ার ক্লেমের জন্য আমাদের পার্টনার ডেস্কে বার্তা পাঠান।'
                    : 'Tickets submitted here appear immediately in the Admin Dashboard complaints queue.'}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!supportMessage.trim()) return;
                    submitComplaint({
                      source: 'reseller',
                      orderId: supportOrderId,
                      subject: supportSubject || 'Reseller Support Request',
                      message: supportMessage,
                    });
                    setSupportMessage('');
                    setSupportSubject('');
                    setSupportOrderId('');
                  }}
                  className="space-y-3"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={supportOrderId}
                      onChange={(e) => setSupportOrderId(e.target.value)}
                      placeholder={isBn ? 'অর্ডার আইডি (ঐচ্ছিক)' : 'Order ID (optional)'}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
                    />
                    <input
                      required
                      type="text"
                      value={supportSubject}
                      onChange={(e) => setSupportSubject(e.target.value)}
                      placeholder={isBn ? 'বিষয় *' : 'Subject *'}
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
                    />
                  </div>
                  <textarea
                    rows={4}
                    required
                    value={supportMessage}
                    onChange={(e) => setSupportMessage(e.target.value)}
                    placeholder={isBn ? 'আপনার অর্ডার আইডি বা স্টক সংক্রান্ত প্রশ্ন লিখুন...' : 'Describe your order ID or stock inquiry...'}
                    className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                  />
                  <button type="submit" className="btn-premium-primary w-full sm:w-auto min-h-[44px] px-5 py-2.5 rounded-xl text-sm">
                    {t('reseller.submitTicket')}
                  </button>
                </form>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Slide-Out Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="absolute inset-0 bg-slate-900/60"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative w-72 max-w-[84vw] bg-white dark:bg-[#0e1625] h-full shadow-2xl flex flex-col">
            <div className="px-4 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('reseller.title')}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {isBn ? activeNavMeta.labelBn : activeNavMeta.labelEn}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label={isBn ? 'রিসেলার মেনু বন্ধ করুন' : 'Close reseller menu'}
                className="w-10 h-10 flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 space-y-1">
              {RESELLER_NAV.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => selectTab(item.id)}
                    className={`w-full min-h-[44px] flex items-center gap-3 px-3 rounded-xl text-sm font-medium transition-colors text-left ${
                      activeTab === item.id
                        ? 'bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-400 font-semibold'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    {isBn ? item.labelBn : item.labelEn}
                  </button>
                );
              })}
            </div>
            <div className="p-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <Link
                to="/"
                onClick={() => setDrawerOpen(false)}
                className="w-full min-h-[42px] flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <ArrowLeft className="w-4 h-4" /> {isBn ? 'স্টোরফ্রন্টে ফিরুন' : 'Back to Storefront'}
              </Link>
              <button
                type="button"
                onClick={handleSignOut}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 text-sm font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-100 dark:hover:bg-rose-950/50 transition-colors"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                {t('cust.logout')}
              </button>
            </div>
          </aside>
        </div>
      )}

      <ConfirmDialog
        open={confirmOrderOpen}
        title={isBn ? 'রিসেলার অর্ডার নিশ্চিত করবেন?' : 'Confirm Reseller Order?'}
        message={
          isBn
            ? `${draftCount}টি পণ্য · মোট সংগ্রহ ${formatBDT(draftMetrics.totalSell)} · আনুমানিক লাভ ${formatBDT(draftMetrics.totalProfit)}। আপনি কি অর্ডারটি জমা দিতে চান?`
            : `${draftCount} item(s) · Total collection ${formatBDT(draftMetrics.totalSell)} · Estimated profit ${formatBDT(draftMetrics.totalProfit)}. Submit this order?`
        }
        variant="primary"
        busy={submittingOrder}
        onCancel={() => {
          if (!submittingOrder) setConfirmOrderOpen(false);
        }}
        onConfirm={confirmPlaceResellerOrder}
      />
    </div>
  );
}
