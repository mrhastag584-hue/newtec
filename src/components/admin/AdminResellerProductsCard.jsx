import { useState, useEffect, useCallback, useMemo } from 'react';
import { Package, Search, Loader2, RefreshCw } from 'lucide-react';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT } from '../../lib/utils.js';

export default function AdminResellerProductsCard({ resellerId, isBn = false }) {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('all'); // all | assigned | unassigned
  const [busyId, setBusyId] = useState('');
  const [priceDrafts, setPriceDrafts] = useState({});
  const [feedback, setFeedback] = useState('');

  const loadAssignments = useCallback(async () => {
    if (!resellerId) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.get(`/api/admin/resellers/${encodeURIComponent(resellerId)}/products`);
      if (!res?.ok || !Array.isArray(res.products)) {
        throw new Error(res?.error || 'Failed to load reseller product assignments.');
      }
      setProducts(res.products);
      const nextDrafts = {};
      for (const p of res.products) {
        nextDrafts[p.id] =
          p.assignment?.customWholesalePrice !== null && p.assignment?.customWholesalePrice !== undefined
            ? String(p.assignment.customWholesalePrice)
            : '';
      }
      setPriceDrafts(nextDrafts);
    } catch (err) {
      setError(err?.message || 'Failed to load product assignments.');
    } finally {
      setLoading(false);
    }
  }, [resellerId]);

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const handleAssignOrUpdate = async (product, { isEnabled, customWholesalePrice }) => {
    setBusyId(product.id);
    setError('');
    setFeedback('');
    try {
      const res = await apiClient.put(
        `/api/admin/resellers/${encodeURIComponent(resellerId)}/products/${encodeURIComponent(product.id)}`,
        { isEnabled, customWholesalePrice }
      );
      if (!res?.ok || !res.assignment) {
        throw new Error(res?.error || 'Failed to save assignment.');
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, assignment: res.assignment } : p))
      );
      setPriceDrafts((prev) => ({
        ...prev,
        [product.id]:
          res.assignment.customWholesalePrice !== null && res.assignment.customWholesalePrice !== undefined
            ? String(res.assignment.customWholesalePrice)
            : '',
      }));
      setFeedback(
        isBn
          ? `"${product.name}" আপডেট করা হয়েছে।`
          : `Saved assignment for "${product.name}".`
      );
    } catch (err) {
      setError(err?.message || 'Failed to save assignment.');
    } finally {
      setBusyId('');
    }
  };

  const handleUnassign = async (product) => {
    setBusyId(product.id);
    setError('');
    setFeedback('');
    try {
      const res = await apiClient.delete(
        `/api/admin/resellers/${encodeURIComponent(resellerId)}/products/${encodeURIComponent(product.id)}`
      );
      if (!res?.ok) {
        throw new Error(res?.error || 'Failed to unassign product.');
      }
      setProducts((prev) =>
        prev.map((p) => (p.id === product.id ? { ...p, assignment: null } : p))
      );
      setPriceDrafts((prev) => ({ ...prev, [product.id]: '' }));
      setFeedback(
        isBn
          ? `"${product.name}" আনঅ্যাসাইন করা হয়েছে।`
          : `Unassigned "${product.name}".`
      );
    } catch (err) {
      setError(err?.message || 'Failed to unassign product.');
    } finally {
      setBusyId('');
    }
  };

  const parseDraftPrice = (productId) => {
    const raw = String(priceDrafts[productId] ?? '').trim();
    if (!raw) return { ok: true, value: null };
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0) {
      return { ok: false, error: isBn ? 'সঠিক পাইকারি মূল্য লিখুন।' : 'Enter a valid non-negative wholesale price.' };
    }
    return { ok: true, value: num };
  };

  const assignedCount = useMemo(
    () => products.filter((p) => p.assignment && p.assignment.isEnabled).length,
    [products]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (filter === 'assigned' && !p.assignment) return false;
      if (filter === 'unassigned' && p.assignment) return false;
      if (!q) return true;
      return (
        (p.name || '').toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q) ||
        (p.id || '').toLowerCase().includes(q)
      );
    });
  }, [products, search, filter]);

  return (
    <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Package className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
            {isBn
              ? `বরাদ্দকৃত পণ্য (${assignedCount} সক্রিয় / ${products.length} মোট)`
              : `Assigned Products (${assignedCount} enabled / ${products.length} active)`}
          </h3>
        </div>
        <button
          type="button"
          onClick={loadAssignments}
          disabled={loading}
          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isBn ? 'রিফ্রেশ' : 'Refresh'}
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={isBn ? 'পণ্য, ব্র্যান্ড বা SKU খুঁজুন...' : 'Search product, brand, SKU, ID...'}
            className="w-full h-9 pl-8 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
          />
        </div>
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
        >
          <option value="all">{isBn ? 'সকল সক্রিয় পণ্য' : 'All Active Products'}</option>
          <option value="assigned">{isBn ? 'শুধু অ্যাসাইনড' : 'Assigned Only'}</option>
          <option value="unassigned">{isBn ? 'আনঅ্যাসাইনড' : 'Unassigned Only'}</option>
        </select>
      </div>

      {error && (
        <div className="rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 px-3 py-2 text-xs text-rose-700 dark:text-rose-300">
          {error}
        </div>
      )}
      {feedback && (
        <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
          {feedback}
        </div>
      )}

      {loading ? (
        <div className="py-6 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          {isBn ? 'পণ্য লোড হচ্ছে...' : 'Loading products...'}
        </div>
      ) : (
        <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-100 dark:border-slate-800 rounded-xl">
          {filtered.map((p) => {
            const assigned = Boolean(p.assignment);
            const enabled = Boolean(p.assignment?.isEnabled);
            const isBusy = busyId === p.id;
            return (
              <div
                key={p.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs bg-white dark:bg-[#0e1625]"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {p.name}
                    </span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                        assigned && enabled
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : assigned && !enabled
                          ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                          : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}
                    >
                      {assigned && enabled
                        ? isBn ? 'সক্রিয়' : 'Enabled'
                        : assigned && !enabled
                        ? isBn ? 'নিষ্ক্রিয়' : 'Disabled'
                        : isBn ? 'অ্যাসাইন নেই' : 'Unassigned'}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono truncate mt-0.5">
                    {p.id} · {p.brand} · {isBn ? 'খুচরা' : 'Retail'} {formatBDT(p.price)} · {isBn ? 'ডিফল্ট পাইকারি' : 'Default Wholesale'} {formatBDT(p.resellerPrice)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {assigned && (
                    <>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={isBusy}
                        value={priceDrafts[p.id] ?? ''}
                        onChange={(e) =>
                          setPriceDrafts((prev) => ({ ...prev, [p.id]: e.target.value }))
                        }
                        placeholder={isBn ? 'কাস্টম মূল্য' : 'Custom price'}
                        className="w-28 h-8 px-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono"
                      />
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const parsed = parseDraftPrice(p.id);
                          if (!parsed.ok) {
                            setError(parsed.error);
                            return;
                          }
                          handleAssignOrUpdate(p, {
                            isEnabled: enabled,
                            customWholesalePrice: parsed.value,
                          });
                        }}
                        className="h-8 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50"
                      >
                        {isBn ? 'মূল্য সেভ' : 'Save Price'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          const parsed = parseDraftPrice(p.id);
                          handleAssignOrUpdate(p, {
                            isEnabled: !enabled,
                            customWholesalePrice: parsed.ok
                              ? parsed.value
                              : p.assignment?.customWholesalePrice ?? null,
                          });
                        }}
                        className={`h-8 px-2.5 rounded-lg text-xs font-semibold text-white disabled:opacity-50 ${
                          enabled ? 'bg-amber-600 hover:bg-amber-700' : 'bg-emerald-600 hover:bg-emerald-700'
                        }`}
                      >
                        {enabled ? (isBn ? 'বন্ধ' : 'Disable') : (isBn ? 'চালু' : 'Enable')}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleUnassign(p)}
                        className="h-8 px-2.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                      >
                        {isBn ? 'সরান' : 'Unassign'}
                      </button>
                    </>
                  )}
                  {!assigned && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() =>
                        handleAssignOrUpdate(p, {
                          isEnabled: true,
                          customWholesalePrice: null,
                        })
                      }
                      className="h-8 px-3 rounded-lg bg-[#0b63ce] hover:bg-blue-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      {isBusy ? '...' : isBn ? 'অ্যাসাইন করুন' : 'Assign'}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <p className="py-6 text-center text-xs text-slate-400">
              {isBn ? 'কোনো পণ্য পাওয়া যায়নি।' : 'No matching active products found.'}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
