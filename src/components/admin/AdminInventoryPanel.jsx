import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  History,
  Layers,
  Package,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { apiClient } from '../../lib/apiClient.js';

function formatDateTime(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value).slice(0, 16);
  return d.toISOString().replace('T', ' ').slice(0, 16);
}

function getStockBadge(status) {
  if (status === 'Out of Stock') return 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300';
  if (status === 'Low Stock') return 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300';
  return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300';
}

export default function AdminInventoryPanel({ isBn, onInventoryChanged }) {
  const [items, setItems] = useState([]);
  const [summary, setSummary] = useState(null);
  const [threshold, setThreshold] = useState(10);
  const [thresholdDraft, setThresholdDraft] = useState('10');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(null);
  const [expandedIds, setExpandedIds] = useState({});
  const [cfgBusy, setCfgBusy] = useState(false);

  // Stock adjustment modal
  const [adjustTarget, setAdjustTarget] = useState(null); // { product, variant|null }
  const [newStockInput, setNewStockInput] = useState('');
  const [adjustReason, setAdjustReason] = useState('');
  const [adjustBusy, setAdjustBusy] = useState(false);

  // Variant editor modal
  const [variantModal, setVariantModal] = useState(null); // { product, variant|null }
  const [variantForm, setVariantForm] = useState({
    sku: '',
    color: '',
    storage: '',
    priceOverride: '',
    resellerPriceOverride: '',
    stockQuantity: '0',
    isActive: true,
    reason: '',
  });
  const [variantBusy, setVariantBusy] = useState(false);

  // Audit history modal
  const [historyTarget, setHistoryTarget] = useState(null); // null | { productId, title }
  const [historyRows, setHistoryRows] = useState([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: '10',
        filter,
      });
      if (search.trim()) params.set('search', search.trim());
      const res = await apiClient.get(`/api/admin/inventory?${params.toString()}`);
      if (res?.ok) {
        setItems(res.items || []);
        setSummary(res.summary || null);
        const t = Number(res.lowStockThreshold ?? 10);
        setThreshold(t);
        setThresholdDraft(String(t));
        setTotal(Number(res.total || 0));
        setTotalPages(Math.max(1, Number(res.totalPages || 1)));
      } else {
        setError(res?.error || 'Failed to load inventory.');
      }
    } catch (err) {
      setError(err?.message || 'Failed to load inventory.');
    } finally {
      setLoading(false);
    }
  }, [page, filter, search]);

  useEffect(() => {
    const timer = window.setTimeout(loadInventory, 180);
    return () => window.clearTimeout(timer);
  }, [loadInventory]);

  const handleSaveThreshold = async (e) => {
    e.preventDefault();
    const val = Math.floor(Number(thresholdDraft));
    if (!Number.isFinite(val) || val < 1 || val > 10000) {
      setNotice({ type: 'error', text: isBn ? 'থ্রেশহোল্ড ১ থেকে ১০০০০ এর মধ্যে হতে হবে।' : 'Threshold must be between 1 and 10,000.' });
      return;
    }
    setCfgBusy(true);
    setNotice(null);
    try {
      await apiClient.put('/api/admin/inventory/config', { lowStockThreshold: val });
      setNotice({
        type: 'success',
        text: isBn ? `লো-স্টক থ্রেশহোল্ড ${val}-এ আপডেট হয়েছে।` : `Low-stock threshold updated to ${val}.`,
      });
      await loadInventory();
      if (onInventoryChanged) onInventoryChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Failed to update threshold.' });
    } finally {
      setCfgBusy(false);
    }
  };

  const openAdjustModal = (product, variant = null) => {
    setAdjustTarget({ product, variant });
    setNewStockInput(String(variant ? variant.stock : product.currentStock));
    setAdjustReason('');
    setNotice(null);
  };

  const handleAdjustSubmit = async (e) => {
    e.preventDefault();
    if (!adjustTarget) return;
    const qty = Math.floor(Number(newStockInput));
    if (!Number.isFinite(qty) || qty < 0) {
      setNotice({ type: 'error', text: isBn ? 'সঠিক স্টক সংখ্যা দিন।' : 'Enter a non-negative stock quantity.' });
      return;
    }
    if (adjustReason.trim().length < 3) {
      setNotice({ type: 'error', text: isBn ? 'স্টক পরিবর্তনের কারণ লিখুন।' : 'A reason is required for every manual stock adjustment.' });
      return;
    }
    setAdjustBusy(true);
    setNotice(null);
    try {
      await apiClient.post('/api/admin/inventory/adjust', {
        productId: adjustTarget.product.id,
        variantId: adjustTarget.variant?.id || null,
        newStock: qty,
        reason: adjustReason.trim(),
      });
      setNotice({
        type: 'success',
        text: isBn ? 'স্টক সফলভাবে আপডেট এবং লগ করা হয়েছে।' : 'Stock updated and logged in inventory history.',
      });
      setAdjustTarget(null);
      await loadInventory();
      if (onInventoryChanged) onInventoryChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Stock adjustment failed.' });
    } finally {
      setAdjustBusy(false);
    }
  };

  const openVariantModal = (product, variant = null) => {
    setVariantModal({ product, variant });
    setVariantForm({
      sku: variant?.sku || '',
      color: variant?.color || '',
      storage: variant?.storage || '',
      priceOverride: variant?.priceOverride !== null && variant?.priceOverride !== undefined ? String(variant.priceOverride) : '',
      resellerPriceOverride:
        variant?.resellerPriceOverride !== null && variant?.resellerPriceOverride !== undefined
          ? String(variant.resellerPriceOverride)
          : '',
      stockQuantity: String(variant?.stock ?? 0),
      isActive: variant ? variant.isActive !== false : true,
      reason: variant ? 'Variant updated via inventory manager' : 'New variant added',
    });
  };

  const handleVariantSubmit = async (e) => {
    e.preventDefault();
    if (!variantModal) return;
    setVariantBusy(true);
    setNotice(null);
    try {
      await apiClient.post('/api/admin/inventory/variants', {
        productId: variantModal.product.id,
        variantId: variantModal.variant?.id || null,
        sku: variantForm.sku.trim() || null,
        color: variantForm.color.trim(),
        storage: variantForm.storage.trim(),
        priceOverride: variantForm.priceOverride === '' ? null : Number(variantForm.priceOverride),
        resellerPriceOverride: variantForm.resellerPriceOverride === '' ? null : Number(variantForm.resellerPriceOverride),
        stockQuantity: Math.max(0, Math.floor(Number(variantForm.stockQuantity) || 0)),
        isActive: variantForm.isActive,
        reason: variantForm.reason.trim() || 'Variant saved by admin',
      });
      setNotice({
        type: 'success',
        text: isBn
          ? 'ভ্যারিয়েন্ট সংরক্ষিত হয়েছে এবং মূল পণ্যের স্টক সিঙ্ক হয়েছে।'
          : 'Variant saved and parent product stock synchronized.',
      });
      setVariantModal(null);
      await loadInventory();
      if (onInventoryChanged) onInventoryChanged();
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Failed to save variant.' });
    } finally {
      setVariantBusy(false);
    }
  };

  const openHistory = async (productId = null, title = null) => {
    setHistoryTarget({ productId, title: title || (isBn ? 'সম্পূর্ণ স্টক ইতিহাস' : 'All Inventory Movements') });
    setHistoryLoading(true);
    setHistoryRows([]);
    try {
      const qs = productId ? `?productId=${encodeURIComponent(productId)}&limit=100` : '?limit=150';
      const res = await apiClient.get(`/api/admin/inventory/history${qs}`);
      if (res?.ok) setHistoryRows(res.transactions || []);
    } catch (err) {
      setNotice({ type: 'error', text: err?.message || 'Failed to load stock history.' });
    } finally {
      setHistoryLoading(false);
    }
  };

  const prevStockPreview = adjustTarget ? (adjustTarget.variant ? adjustTarget.variant.stock : adjustTarget.product.currentStock) : 0;
  const deltaPreview = adjustTarget && newStockInput !== '' ? Math.floor(Number(newStockInput)) - prevStockPreview : 0;

  return (
    <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4">
      {/* Header + Low-stock threshold setting */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Package className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
            {isBn ? 'ইনভেন্টরি কন্ট্রোল ও ভ্যারিয়েন্ট স্টক' : 'Inventory Control & Variant Stock Sync'}
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBn
              ? 'ভ্যারিয়েন্টযুক্ত পণ্যের স্টক স্বয়ংক্রিয়ভাবে সক্রিয় ভ্যারিয়েন্টগুলোর যোগফল থেকে সিঙ্ক হয়।'
              : 'Parent stock automatically sums active variants. Every change is recorded in the inventory audit ledger.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleSaveThreshold} className="flex items-center gap-1.5 bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1">
            <span className="text-[11px] text-slate-500 whitespace-nowrap">
              {isBn ? 'লো-স্টক সীমা:' : 'Low-Stock Threshold:'}
            </span>
            <input
              type="number"
              min="1"
              max="10000"
              value={thresholdDraft}
              onChange={(e) => setThresholdDraft(e.target.value)}
              className="w-16 h-7 px-1.5 rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs font-mono text-center"
            />
            <button
              type="submit"
              disabled={cfgBusy}
              className="h-7 px-2.5 rounded bg-[#0b63ce] text-white text-[11px] font-semibold disabled:opacity-50"
            >
              {isBn ? 'সেভ' : 'Save'}
            </button>
          </form>
          <button
            type="button"
            onClick={() => openHistory(null, isBn ? 'সম্পূর্ণ স্টক মুভমেন্ট লগ' : 'Inventory Audit History')}
            className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            <History className="w-3.5 h-3.5" /> {isBn ? 'স্টক ইতিহাস' : 'Stock History'}
          </button>
          <button
            type="button"
            onClick={loadInventory}
            className="h-9 w-9 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300"
            title="Refresh"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          {[
            { label: isBn ? 'মোট পণ্য' : 'Total Products', value: summary.totalProducts },
            { label: isBn ? 'স্টকে আছে' : 'In Stock', value: summary.inStockCount, color: 'text-emerald-600' },
            { label: isBn ? `লো স্টক (≤${threshold})` : `Low Stock (≤${threshold})`, value: summary.lowStockCount, color: 'text-amber-600' },
            { label: isBn ? 'স্টক শেষ' : 'Out of Stock', value: summary.outOfStockCount, color: 'text-rose-600' },
            { label: isBn ? 'ভ্যারিয়েন্ট পণ্য' : 'With Variants', value: summary.variantProductCount, color: 'text-[#0b63ce] dark:text-sky-400' },
            { label: isBn ? 'অর্ডারে সংরক্ষিত' : 'Reserved Units', value: summary.totalReservedUnits, color: 'text-sky-600' },
          ].map((k) => (
            <div key={k.label} className="rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200/80 dark:border-slate-800 px-3 py-2.5">
              <p className="text-[10px] text-slate-500">{k.label}</p>
              <p className={`text-base font-bold font-mono mt-0.5 ${k.color || 'text-slate-900 dark:text-slate-100'}`}>{k.value}</p>
            </div>
          ))}
        </div>
      )}

      {notice && (
        <div
          className={`rounded-xl px-3.5 py-2.5 text-xs flex items-center gap-2 border ${
            notice.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-200'
              : 'bg-rose-50 border-rose-200 text-rose-800 dark:bg-rose-950/40 dark:border-rose-800 dark:text-rose-200'
          }`}
        >
          {notice.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{notice.text}</span>
        </div>
      )}

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(1); }}
            placeholder={isBn ? 'নাম, SKU বা ভ্যারিয়েন্ট খুঁজুন...' : 'Search product name, SKU, or variant...'}
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => { setFilter(e.target.value); setPage(1); }}
          className="h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
        >
          <option value="all">{isBn ? 'সব পণ্য' : 'All Inventory'}</option>
          <option value="in_stock">{isBn ? 'স্টকে আছে' : 'In Stock'}</option>
          <option value="low">{isBn ? `লো স্টক (≤${threshold})` : `Low Stock (≤${threshold})`}</option>
          <option value="out">{isBn ? 'স্টক শেষ' : 'Out of Stock'}</option>
          <option value="variants">{isBn ? 'ভ্যারিয়েন্টসহ' : 'With Variants'}</option>
          <option value="visible">{isBn ? 'দৃশ্যমান' : 'Visible'}</option>
          <option value="hidden">{isBn ? 'লুকানো' : 'Hidden'}</option>
        </select>
      </div>

      {error ? (
        <p className="p-6 text-xs text-amber-600 text-center">{error}</p>
      ) : (
        <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
          <div className="touch-scroll-x">
            <table className="w-full min-w-[820px] text-xs">
              <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">{isBn ? 'পণ্য ও SKU' : 'Product / SKU'}</th>
                  <th className="px-3 py-2.5 font-semibold text-center">{isBn ? 'ভ্যারিয়েন্ট' : 'Variants'}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'বর্তমান স্টক' : 'Current'}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'সংরক্ষিত' : 'Reserved'}</th>
                  <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'বিক্রয়যোগ্য' : 'Available'}</th>
                  <th className="px-3 py-2.5 font-semibold text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                  <th className="px-3 py-2.5 font-semibold">{isBn ? 'সর্বশেষ আপডেট' : 'Last Update'}</th>
                  <th className="px-4 py-2.5 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {items.map((item) => {
                  const isExpanded = Boolean(expandedIds[item.id]);
                  return (
                    <Fragment key={item.id}>
                      <tr className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            {item.variants.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setExpandedIds((prev) => ({ ...prev, [item.id]: !isExpanded }))}
                                className="p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                              >
                                {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              </button>
                            ) : (
                              <span className="w-5" />
                            )}
                            {item.image && (
                              <img src={item.image} alt={item.name} className="w-8 h-8 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                            )}
                            <div className="min-w-0">
                              <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[220px]">{item.name}</p>
                              <p className="font-mono text-[10px] text-slate-400">{item.sku} · {item.brand}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-center">
                          {item.hasVariants ? (
                            <span className="px-2 py-0.5 rounded bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 text-[10px] font-semibold">
                              {item.activeVariantCount} active
                            </span>
                          ) : (
                            <span className="text-[10px] text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 font-mono font-bold text-right">{item.currentStock}</td>
                        <td className="px-3 py-2.5 font-mono text-right text-sky-600">{item.reservedStock}</td>
                        <td className="px-3 py-2.5 font-mono font-bold text-right text-emerald-700 dark:text-emerald-400">{item.availableStock}</td>
                        <td className="px-3 py-2.5 text-center">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStockBadge(item.stockStatus)}`}>
                            {item.stockStatus}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 font-mono text-[10px] text-slate-500 whitespace-nowrap">{formatDateTime(item.lastStockUpdate)}</td>
                        <td className="px-4 py-2.5 text-right whitespace-nowrap space-x-1">
                          {!item.hasVariants && (
                            <button
                              type="button"
                              onClick={() => openAdjustModal(item, null)}
                              className="px-2 py-1 rounded bg-[#0b63ce] text-white text-[10px] font-semibold inline-flex items-center gap-1"
                            >
                              <SlidersHorizontal className="w-3 h-3" /> {isBn ? 'স্টক' : 'Adjust'}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openVariantModal(item, null)}
                            className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-semibold inline-flex items-center gap-1"
                          >
                            <Layers className="w-3 h-3" /> {isBn ? '+ ভ্যারিয়েন্ট' : '+ Variant'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openHistory(item.id, `${item.name} — ${isBn ? 'স্টক ইতিহাস' : 'Stock History'}`)}
                            className="p-1 rounded text-slate-500 hover:text-[#0b63ce]"
                            title={isBn ? 'ইতিহাস' : 'History'}
                          >
                            <History className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>

                      {isExpanded &&
                        item.variants.map((v) => (
                          <tr key={v.id} className="bg-slate-50/80 dark:bg-[#0a111f]/70">
                            <td className="px-4 py-2 pl-12">
                              <p className="font-semibold text-slate-800 dark:text-slate-200">{v.label}</p>
                              <p className="font-mono text-[10px] text-slate-400">
                                SKU: {v.sku || '—'} {!v.isActive ? '· Inactive' : ''}
                              </p>
                            </td>
                            <td className="px-3 py-2 text-center text-[10px] text-slate-500">{v.isActive ? 'Active' : 'Inactive'}</td>
                            <td className="px-3 py-2 font-mono font-bold text-right">{v.stock}</td>
                            <td className="px-3 py-2 font-mono text-right text-sky-600">{v.reservedStock}</td>
                            <td className="px-3 py-2 font-mono font-bold text-right text-emerald-700 dark:text-emerald-400">{v.availableStock}</td>
                            <td className="px-3 py-2 text-center">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStockBadge(v.status)}`}>{v.status}</span>
                            </td>
                            <td className="px-3 py-2 text-[10px] text-slate-400">Variant</td>
                            <td className="px-4 py-2 text-right whitespace-nowrap space-x-1">
                              <button
                                type="button"
                                onClick={() => openAdjustModal(item, v)}
                                className="px-2 py-0.5 rounded bg-[#0b63ce] text-white text-[10px] font-semibold"
                              >
                                {isBn ? 'স্টক পরিবর্তন' : 'Adjust'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openVariantModal(item, v)}
                                className="px-2 py-0.5 rounded border border-slate-300 dark:border-slate-700 text-[10px] font-semibold"
                              >
                                {isBn ? 'এডিট' : 'Edit'}
                              </button>
                            </td>
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
                {items.length === 0 && (
                  <tr>
                    <td colSpan={8} className="px-4 py-8 text-center text-xs text-slate-400">
                      {loading ? (isBn ? 'লোড হচ্ছে...' : 'Loading inventory...') : (isBn ? 'কোনো পণ্য পাওয়া যায়নি।' : 'No inventory records found.')}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 font-tabular">
              {isBn ? `পৃষ্ঠা ${page} / ${totalPages} · মোট ${total}টি পণ্য` : `Page ${page} of ${totalPages} · ${total} item(s)`}
            </span>
            <div className="flex gap-1.5">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold disabled:opacity-40"
              >
                {isBn ? 'পূর্ববর্তী' : 'Prev'}
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 font-semibold disabled:opacity-40"
              >
                {isBn ? 'পরবর্তী' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Manual Stock Adjustment Modal */}
      {adjustTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65" onClick={() => !adjustBusy && setAdjustTarget(null)}>
          <form
            onSubmit={handleAdjustSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">{isBn ? 'স্টক সমন্বয় করুন' : 'Manual Stock Adjustment'}</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {adjustTarget.product.name}
                  {adjustTarget.variant ? ` · ${adjustTarget.variant.label}` : ''}
                </p>
              </div>
              <button type="button" onClick={() => setAdjustTarget(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-xs">
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-[10px] text-slate-500">{isBn ? 'আগের স্টক' : 'Previous'}</p>
                <p className="font-mono font-bold text-base mt-0.5">{prevStockPreview}</p>
              </div>
              <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-[10px] text-slate-500">{isBn ? 'পরিবর্তন' : 'Delta'}</p>
                <p className={`font-mono font-bold text-base mt-0.5 ${deltaPreview < 0 ? 'text-rose-600' : deltaPreview > 0 ? 'text-emerald-600' : 'text-slate-400'}`}>
                  {deltaPreview > 0 ? `+${deltaPreview}` : deltaPreview}
                </p>
              </div>
              <div className="p-2.5 rounded-lg bg-sky-50/70 dark:bg-sky-950/30">
                <p className="text-[10px] text-slate-500">{isBn ? 'নতুন স্টক' : 'New'}</p>
                <p className="font-mono font-bold text-base mt-0.5 text-[#0b63ce] dark:text-sky-400">{newStockInput || '—'}</p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isBn ? 'নতুন স্টক পরিমাণ *' : 'New Stock Quantity *'}
              </label>
              <input
                type="number"
                min="0"
                max="1000000"
                required
                value={newStockInput}
                onChange={(e) => setNewStockInput(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isBn ? 'পরিবর্তনের কারণ (আবশ্যক) *' : 'Adjustment Reason (Required) *'}
              </label>
              <textarea
                rows={3}
                required
                value={adjustReason}
                onChange={(e) => setAdjustReason(e.target.value)}
                placeholder={isBn ? 'যেমন: নতুন শিপমেন্ট, ড্যামেজ, স্টক কাউন্ট...' : 'e.g., Supplier restock batch #42, damaged unit write-off, cycle count...'}
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              />
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" disabled={adjustBusy} onClick={() => setAdjustTarget(null)} className="btn-premium-outline h-9 px-3.5 rounded-lg text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" disabled={adjustBusy} className="btn-premium-primary h-9 px-4 rounded-lg text-xs disabled:opacity-50">
                {adjustBusy ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : (isBn ? 'স্টক আপডেট করুন' : 'Update Stock')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Variant Modal */}
      {variantModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65" onClick={() => !variantBusy && setVariantModal(null)}>
          <form
            onSubmit={handleVariantSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold">
                  {variantModal.variant ? (isBn ? 'ভ্যারিয়েন্ট এডিট' : 'Edit Variant') : (isBn ? 'নতুন ভ্যারিয়েন্ট যোগ করুন' : 'Add Product Variant')}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {variantModal.product.name} — {isBn ? 'মূল পণ্যের স্টক স্বয়ংক্রিয়ভাবে আপডেট হবে।' : 'Parent product stock syncs automatically.'}
                </p>
              </div>
              <button type="button" onClick={() => setVariantModal(null)} className="p-1 text-slate-400">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-500 mb-1">SKU</label>
                <input
                  value={variantForm.sku}
                  onChange={(e) => setVariantForm({ ...variantForm, sku: e.target.value })}
                  placeholder="Optional SKU"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isBn ? 'স্টক পরিমাণ *' : 'Stock Qty *'}</label>
                <input
                  type="number"
                  min="0"
                  required
                  value={variantForm.stockQuantity}
                  onChange={(e) => setVariantForm({ ...variantForm, stockQuantity: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isBn ? 'রঙ' : 'Color'}</label>
                <input
                  value={variantForm.color}
                  onChange={(e) => setVariantForm({ ...variantForm, color: e.target.value })}
                  placeholder="e.g. Titanium Black"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isBn ? 'স্টোরেজ / সাইজ' : 'Storage / Spec'}</label>
                <input
                  value={variantForm.storage}
                  onChange={(e) => setVariantForm({ ...variantForm, storage: e.target.value })}
                  placeholder="e.g. 256GB"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f]"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isBn ? 'মূল্য ওভাররাইড (৳)' : 'Price Override (৳)'}</label>
                <input
                  type="number"
                  min="0"
                  value={variantForm.priceOverride}
                  onChange={(e) => setVariantForm({ ...variantForm, priceOverride: e.target.value })}
                  placeholder="Leave blank for default"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-mono"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-500 mb-1">{isBn ? 'রিসেলার মূল্য ওভাররাইড' : 'Reseller Override (৳)'}</label>
                <input
                  type="number"
                  min="0"
                  value={variantForm.resellerPriceOverride}
                  onChange={(e) => setVariantForm({ ...variantForm, resellerPriceOverride: e.target.value })}
                  placeholder="Leave blank for default"
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-mono"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-500 mb-1">{isBn ? 'অডিট কারণ' : 'Audit Reason'}</label>
                <input
                  value={variantForm.reason}
                  onChange={(e) => setVariantForm({ ...variantForm, reason: e.target.value })}
                  className="w-full h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f]"
                />
              </div>
              <label className="sm:col-span-2 flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={variantForm.isActive}
                  onChange={(e) => setVariantForm({ ...variantForm, isActive: e.target.checked })}
                  className="w-4 h-4 rounded accent-[#0b63ce]"
                />
                {isBn ? 'সক্রিয় ভ্যারিয়েন্ট (স্টক যোগফলে অন্তর্ভুক্ত)' : 'Active variant (included in parent stock total)'}
              </label>
            </div>

            <div className="flex justify-end gap-2">
              <button type="button" disabled={variantBusy} onClick={() => setVariantModal(null)} className="btn-premium-outline h-9 px-3.5 rounded-lg text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" disabled={variantBusy} className="btn-premium-primary h-9 px-4 rounded-lg text-xs disabled:opacity-50">
                {variantBusy ? (isBn ? 'সংরক্ষণ হচ্ছে...' : 'Saving...') : (isBn ? 'ভ্যারিয়েন্ট সংরক্ষণ' : 'Save Variant')}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Inventory Audit History Modal */}
      {historyTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65" onClick={() => setHistoryTarget(null)}>
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[88vh] flex flex-col bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold flex items-center gap-2">
                <History className="w-4 h-4 text-[#0b63ce]" />
                {historyTarget.title}
              </h3>
              <button type="button" onClick={() => setHistoryTarget(null)} className="p-1 text-slate-400 hover:text-slate-700">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="overflow-auto flex-1">
              {historyLoading ? (
                <p className="p-8 text-center text-xs text-slate-400">{isBn ? 'ইতিহাস লোড হচ্ছে...' : 'Loading stock audit history...'}</p>
              ) : historyRows.length === 0 ? (
                <p className="p-8 text-center text-xs text-slate-400">{isBn ? 'কোনো স্টক মুভমেন্ট রেকর্ড নেই।' : 'No stock movement records found yet.'}</p>
              ) : (
                <table className="w-full min-w-[740px] text-xs">
                  <thead className="bg-slate-50 dark:bg-[#0a111f] text-slate-500 text-left sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5 font-semibold">{isBn ? 'পণ্য / ভ্যারিয়েন্ট' : 'Product / Variant'}</th>
                      <th className="px-3 py-2.5 font-semibold">{isBn ? 'ধরন' : 'Type'}</th>
                      <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'আগে → পরে' : 'Prev → New'}</th>
                      <th className="px-3 py-2.5 font-semibold text-right">{isBn ? 'পার্থক্য' : 'Delta'}</th>
                      <th className="px-3 py-2.5 font-semibold">{isBn ? 'কারণ' : 'Reason'}</th>
                      <th className="px-3 py-2.5 font-semibold">{isBn ? 'অভিনেতা' : 'Actor'}</th>
                      <th className="px-4 py-2.5 font-semibold">{isBn ? 'তারিখ' : 'Date'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {historyRows.map((row) => (
                      <tr key={row.id}>
                        <td className="px-4 py-2">
                          <p className="font-semibold">{row.productName}</p>
                          <p className="text-[10px] font-mono text-slate-400">
                            {row.variantLabel ? `${row.variantLabel} (${row.variantSku || 'variant'})` : row.productSku}
                          </p>
                        </td>
                        <td className="px-3 py-2 capitalize">{String(row.transactionType || '').replace(/_/g, ' ')}</td>
                        <td className="px-3 py-2 font-mono text-right">{row.previousStock} → {row.newStock}</td>
                        <td className={`px-3 py-2 font-mono font-bold text-right ${row.adjustmentQuantity < 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                          {row.adjustmentQuantity > 0 ? `+${row.adjustmentQuantity}` : row.adjustmentQuantity}
                        </td>
                        <td className="px-3 py-2 text-slate-600 dark:text-slate-400 max-w-[220px]">{row.reason}</td>
                        <td className="px-3 py-2">{row.actorName}</td>
                        <td className="px-4 py-2 font-mono text-[10px] text-slate-400 whitespace-nowrap">{formatDateTime(row.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
