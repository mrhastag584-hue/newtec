import { useState, useMemo, useEffect } from 'react';
import { Search, Eye, X, Loader2, Lock } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';
import UserAvatar from '../common/UserAvatar.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

export default function AdminCustomers() {
  const { customers, orders, reviews, backendReady, toggleCustomerStatus } = useStore();
  const { isBn, statusLabel } = useLanguage();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [remoteCustomers, setRemoteCustomers] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);

  // Secure admin-only backend search (partial, case-insensitive across name, city, phone, email)
  useEffect(() => {
    if (!backendReady) {
      setRemoteCustomers(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (statusFilter !== 'all') params.set('status', statusFilter);
        const res = await apiClient.get(`/api/admin/customers?${params.toString()}`);
        if (!cancelled && res?.ok && Array.isArray(res.customers)) {
          setRemoteCustomers(
            res.customers.map((u) => ({
              id: u.id,
              name: u.full_name || u.email,
              email: u.email,
              phone: u.phone || '',
              city: u.city || '',
              address: u.address || '',
              avatarUrl: u.avatar_url || '',
              coverUrl: u.cover_url || '',
              status: u.account_status || 'Active',
              joinedDate: (u.created_at || '').slice(0, 10),
              ordersCount: 0,
              totalSpent: 0,
            }))
          );
        }
      } catch {
        if (!cancelled) setRemoteCustomers(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [backendReady, query, statusFilter]);

  const sourceList = remoteCustomers !== null ? remoteCustomers : customers;

  const filtered = useMemo(() => {
    if (remoteCustomers !== null) return remoteCustomers;
    const q = query.trim().toLowerCase();
    return sourceList.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (c.name || '').toLowerCase().includes(q) ||
        (c.email || '').toLowerCase().includes(q) ||
        (c.phone || '').toLowerCase().includes(q) ||
        (c.city || '').toLowerCase().includes(q)
      );
    });
  }, [remoteCustomers, sourceList, query, statusFilter]);

  const selected = sourceList.find((c) => c.id === selectedId) || null;
  const selectedOrders = useMemo(() => {
    if (!selected) return [];
    return orders.filter(
      (o) => o.type === 'customer' && (o.email === selected.email || o.customerId === selected.id || o.customerName === selected.name)
    );
  }, [selected, orders]);
  const selectedReviews = useMemo(() => {
    if (!selected) return [];
    return reviews.filter((r) => r.customerName === selected.name || r.customerId === selected.id);
  }, [selected, reviews]);

  const openProfile = (cust) => {
    setSelectedId(cust.id);
  };

  const executeConfirm = async () => {
    if (!confirmState) return;
    setBusy(true);
    try {
      await confirmState.action();
    } finally {
      setBusy(false);
      setConfirmState(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isBn
                ? 'নাম, শহর/জেলা, ফোন নম্বর বা ইমেইল দিয়ে খুঁজুন...'
                : 'Search by name, city/district, phone number, or email...'
            }
            className="w-full h-10 pl-9 pr-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
          />
          {loading && <Loader2 className="w-4 h-4 animate-spin text-[#0b63ce] absolute right-3 top-1/2 -translate-y-1/2" />}
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
        >
          <option value="all">{isBn ? `সকল ক্রেতা (${filtered.length})` : `All Customers (${filtered.length})`}</option>
          <option value="Active">{isBn ? 'সক্রিয়' : 'Active'}</option>
          <option value="Deactivated">{isBn ? 'নিষ্ক্রিয়' : 'Deactivated'}</option>
        </select>
      </div>

      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((cust) => (
            <div key={cust.id} className="p-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar user={cust} size="sm" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{cust.name}</p>
                  <p className="text-xs text-slate-500 truncate">{cust.email}</p>
                  <span className={`inline-block mt-1 px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(cust.status)}`}>
                    {statusLabel(cust.status)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => openProfile(cust)}
                className="h-9 px-3 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold shrink-0"
              >
                {isBn ? 'প্রোফাইল' : 'Profile'}
              </button>
            </div>
          ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
              <tr>
                <th className="px-5 py-3 font-semibold">{isBn ? 'ক্রেতা' : 'Customer'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'যোগাযোগ' : 'Contact'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'যোগদান' : 'Joined'}</th>
                <th className="px-4 py-3 font-semibold text-center">{isBn ? 'অর্ডার' : 'Orders'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট খরচ' : 'Lifetime Spend'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((cust) => (
                <tr key={cust.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <UserAvatar user={cust} size="sm" />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{cust.name}</p>
                        <p className="text-[11px] text-slate-500">{cust.city || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                    <p>{cust.email}</p>
                    <p className="font-tabular">{cust.phone || '—'}</p>
                  </td>
                  <td className="px-4 py-3 text-xs font-tabular text-slate-500">{cust.joinedDate || '—'}</td>
                  <td className="px-4 py-3 text-center font-tabular">{cust.ordersCount || 0}</td>
                  <td className="px-4 py-3 font-mono font-bold text-right text-slate-900 dark:text-slate-100">
                    {formatBDT(cust.totalSpent || 0)}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles(cust.status)}`}>
                      {statusLabel(cust.status)}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => openProfile(cust)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" /> {isBn ? 'দেখুন' : 'View'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: cust.status === 'Active'
                            ? isBn ? 'ক্রেতা অ্যাকাউন্ট নিষ্ক্রিয় করবেন?' : 'Deactivate Customer Account?'
                            : isBn ? 'ক্রেতা অ্যাকাউন্ট সক্রিয় করবেন?' : 'Activate Customer Account?',
                          message: isBn
                            ? `${cust.name} (${cust.email})-এর অ্যাকাউন্ট অবস্থা পরিবর্তন করা হবে।`
                            : `Account status for ${cust.name} (${cust.email}) will be updated.`,
                          variant: cust.status === 'Active' ? 'warning' : 'primary',
                          action: async () => {
                            if (backendReady) {
                              const nextStatus = cust.status === 'Active' ? 'Deactivated' : 'Active';
                              await apiClient.patch(`/api/admin/customers/${cust.id}/status`, { status: nextStatus });
                              setRemoteCustomers((prev) =>
                                prev ? prev.map((x) => (x.id === cust.id ? { ...x, status: nextStatus } : x)) : prev
                              );
                            } else {
                              toggleCustomerStatus(cust.id);
                            }
                          },
                        })
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300"
                    >
                      {cust.status === 'Active' ? (isBn ? 'নিষ্ক্রিয়' : 'Deactivate') : (isBn ? 'সক্রিয়' : 'Activate')}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <p className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {query.trim()
              ? isBn ? 'আপনার অনুসন্ধানের সাথে কোনো ক্রেতা মেলেনি।' : 'No customers matched your search.'
              : isBn ? 'এখনো কোনো নিবন্ধিত ক্রেতা নেই।' : 'No registered customers found yet.'}
          </p>
        )}
      </div>

      {/* Individual Customer Profile Modal (Strictly Read-Only for Admins) */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65"
          onClick={() => setSelectedId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden"
          >
            {/* Read-only Cover Photo Banner */}
            <div className="relative h-28 sm:h-36 bg-gradient-to-r from-[#07192f] via-[#0b63ce] to-[#0284c7]">
              {selected.coverUrl && (
                <img
                  src={selected.coverUrl}
                  alt={isBn ? 'ক্রেতার কভার ছবি' : 'Customer cover photo'}
                  className="w-full h-full object-cover"
                />
              )}
              <button
                type="button"
                onClick={() => setSelectedId(null)}
                aria-label={isBn ? 'বন্ধ করুন' : 'Close'}
                className="absolute top-3 right-3 w-9 h-9 rounded-full bg-slate-950/65 text-white flex items-center justify-center hover:bg-slate-950/85"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 sm:p-6 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 -mt-12 sm:-mt-14 relative z-10">
              <div className="flex items-end gap-3.5 min-w-0">
                <UserAvatar user={selected} size="lg" />
                <div className="min-w-0 pb-0.5">
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 truncate">{selected.name}</h2>
                  <p className="text-xs text-slate-500 break-all">{selected.email} · {selected.phone || '—'}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(selected.status)}`}>
                      {statusLabel(selected.status)}
                    </span>
                    <span className="text-[11px] text-slate-400">
                      {isBn ? 'যোগদান:' : 'Joined'} {selected.joinedDate || '—'}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'মোট খরচ' : 'Total Spending'}</p>
                <p className="font-mono font-bold text-base mt-0.5">{formatBDT(selected.totalSpent || 0)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'সম্পন্ন অর্ডার' : 'Completed'}</p>
                <p className="font-mono font-bold text-base text-emerald-600 mt-0.5">
                  {selectedOrders.filter((o) => o.status === 'Delivered').length}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'চলমান অর্ডার' : 'Pending / Active'}</p>
                <p className="font-mono font-bold text-base text-amber-600 mt-0.5">
                  {selectedOrders.filter((o) => o.status !== 'Delivered' && o.status !== 'Cancelled').length}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'রিভিউ' : 'Reviews'}</p>
                <p className="font-mono font-bold text-base text-[#0b63ce] dark:text-sky-400 mt-0.5">
                  {selectedReviews.length}
                </p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isBn ? 'ক্রেতার প্রোফাইল তথ্য' : 'Customer Profile Details'}
                </h3>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400">
                  <Lock className="w-3 h-3" />
                  {isBn ? 'শুধুমাত্র দেখার জন্য' : 'Read-only'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div><span className="text-slate-400 block">{isBn ? 'নাম' : 'Name'}</span><span className="font-semibold text-slate-900 dark:text-slate-100">{selected.name || '—'}</span></div>
                <div><span className="text-slate-400 block">{isBn ? 'ফোন' : 'Phone'}</span><span className="font-semibold font-tabular text-slate-900 dark:text-slate-100">{selected.phone || '—'}</span></div>
                <div><span className="text-slate-400 block">{isBn ? 'ইমেইল' : 'Email'}</span><span className="font-semibold text-slate-900 dark:text-slate-100 break-all">{selected.email || '—'}</span></div>
                <div><span className="text-slate-400 block">{isBn ? 'শহর/জেলা' : 'City / District'}</span><span className="font-semibold text-slate-900 dark:text-slate-100">{selected.city || '—'}</span></div>
                <div className="sm:col-span-2"><span className="text-slate-400 block">{isBn ? 'ঠিকানা' : 'Address'}</span><span className="font-semibold text-slate-900 dark:text-slate-100">{selected.address || '—'}</span></div>
                <div><span className="text-slate-400 block">{isBn ? 'যোগদানের তারিখ' : 'Joined Date'}</span><span className="font-semibold font-tabular text-slate-900 dark:text-slate-100">{selected.joinedDate || '—'}</span></div>
                <div><span className="text-slate-400 block">{isBn ? 'অ্যাকাউন্ট অবস্থা' : 'Account Status'}</span><span className={`inline-block mt-0.5 px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(selected.status)}`}>{statusLabel(selected.status)}</span></div>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                {isBn ? `অর্ডার ইতিহাস (${selectedOrders.length})` : `Order History (${selectedOrders.length})`}
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
                {selectedOrders.map((o) => (
                  <div key={o.id} className="px-4 py-2.5 flex items-center justify-between text-xs">
                    <div>
                      <span className="font-mono font-bold text-slate-900 dark:text-slate-100">{o.id}</span>
                      <span className="text-slate-400 ml-2">{o.date}</span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(o.status)}`}>{statusLabel(o.status)}</span>
                      <span className="font-mono font-bold">{formatBDT(o.total)}</span>
                    </div>
                  </div>
                ))}
                {selectedOrders.length === 0 && (
                  <p className="p-4 text-xs text-slate-400">
                    {isBn ? 'কোনো অর্ডার পাওয়া যায়নি।' : 'No linked orders found.'}
                  </p>
                )}
              </div>
            </div>

            {selectedReviews.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isBn ? `রিভিউসমূহ (${selectedReviews.length})` : `Reviews (${selectedReviews.length})`}
                </h3>
                {selectedReviews.map((r) => (
                  <div key={r.id} className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f] text-xs">
                    <div className="flex justify-between">
                      <span className="font-semibold">{r.productName}</span>
                      <span className="text-amber-500">{'★'.repeat(r.rating)}</span>
                    </div>
                    <p className="text-slate-600 dark:text-slate-400 mt-1">{r.comment}</p>
                  </div>
                ))}
              </div>
            )}
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        variant={confirmState?.variant || 'warning'}
        busy={busy}
        onCancel={() => {
          if (!busy) setConfirmState(null);
        }}
        onConfirm={executeConfirm}
      />
    </div>
  );
}
