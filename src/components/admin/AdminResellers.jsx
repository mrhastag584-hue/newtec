import { useState, useMemo, useEffect, useCallback } from 'react';
import { Search, Eye, X, CheckCircle2, Ban, ShieldCheck, Loader2, ClipboardList, Users } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';
import UserAvatar from '../common/UserAvatar.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import AdminResellerWalletCard from './AdminResellerWalletCard.jsx';
import AdminResellerProductsCard from './AdminResellerProductsCard.jsx';

export default function AdminResellers() {
  const {
    resellers,
    orders,
    transactions,
    complaints,
    activityLogs,
    backendReady,
    updateResellerStatus,
    settleResellerPayout,
  } = useStore();
  const { isBn, statusLabel } = useLanguage();

  const [activeView, setActiveView] = useState('partners');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [remoteResellers, setRemoteResellers] = useState(null);
  const [loading, setLoading] = useState(false);
  const [selectedId, setSelectedId] = useState(null);
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);

  // Reseller Applications Queue state
  const [appQuery, setAppQuery] = useState('');
  const [appStatusFilter, setAppStatusFilter] = useState('pending');
  const [applications, setApplications] = useState([]);
  const [appsLoading, setAppsLoading] = useState(false);
  const [appsError, setAppsError] = useState('');
  const [selectedApp, setSelectedApp] = useState(null);
  const [adminNote, setAdminNote] = useState('');
  const [pendingAppCount, setPendingAppCount] = useState(0);
  const [reviewFeedback, setReviewFeedback] = useState('');

  const loadApplications = useCallback(async () => {
    if (!backendReady) {
      setApplications([]);
      setPendingAppCount(0);
      return;
    }
    setAppsLoading(true);
    setAppsError('');
    try {
      const params = new URLSearchParams();
      if (appQuery.trim()) params.set('q', appQuery.trim());
      if (appStatusFilter !== 'all') params.set('status', appStatusFilter);
      const res = await apiClient.get(`/api/admin/reseller-applications?${params.toString()}`);
      if (res?.ok && Array.isArray(res.applications)) {
        setApplications(res.applications);
        if (appStatusFilter === 'pending' && !appQuery.trim()) {
          setPendingAppCount(res.applications.length);
        }
      } else {
        setAppsError(res?.error || (isBn ? 'আবেদন তালিকা লোড করা যায়নি।' : 'Failed to load applications.'));
      }
    } catch (err) {
      setAppsError(
        err?.message ||
          (isBn
            ? 'আবেদন তালিকা লোড করা যায়নি (মাইগ্রেশন 008 নিশ্চিত করুন)।'
            : 'Could not load applications. Ensure migration 008 is applied.')
      );
      setApplications([]);
    } finally {
      setAppsLoading(false);
    }
  }, [backendReady, appQuery, appStatusFilter, isBn]);

  useEffect(() => {
    if (!backendReady) return;
    let cancelled = false;
    apiClient
      .get('/api/admin/reseller-applications?status=pending')
      .then((res) => {
        if (!cancelled && res?.ok && Array.isArray(res.applications)) {
          setPendingAppCount(res.applications.length);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [backendReady]);

  useEffect(() => {
    if (activeView !== 'applications') return;
    const timer = window.setTimeout(() => {
      loadApplications();
    }, 240);
    return () => window.clearTimeout(timer);
  }, [activeView, loadApplications]);

  const requestApplicationReview = (app, decision) => {
    const isApprove = decision === 'approved';
    setConfirmState({
      title: isApprove
        ? isBn ? 'রিসেলার আবেদন অনুমোদন করবেন?' : 'Approve Reseller Application?'
        : isBn ? 'রিসেলার আবেদন প্রত্যাখ্যান করবেন?' : 'Reject Reseller Application?',
      message: isApprove
        ? isBn
          ? `${app.fullName} (${app.email})-কে সক্রিয় রিসেলার হিসেবে উন্নীত করা হবে এবং তার বর্তমান ইমেইল ও পাসওয়ার্ড অপরিবর্তিত থাকবে।`
          : `Promote ${app.fullName} (${app.email}) to an active reseller account. Existing email and password remain unchanged.`
        : isBn
        ? `${app.fullName} (${app.email})-এর আবেদনটি প্রত্যাখ্যান করা হবে। অ্যাকাউন্টটি সাধারণ ক্রেতা হিসেবেই থাকবে।`
        : `Reject ${app.fullName} (${app.email})'s application. The account will remain a regular customer.`,
      variant: isApprove ? 'primary' : 'danger',
      action: async () => {
        setReviewFeedback('');
        const res = await apiClient.post(`/api/admin/reseller-applications/${app.id}/review`, {
          decision,
          adminNote: adminNote.trim(),
        });
        if (!res?.ok) {
          setAppsError(res?.error || (isBn ? 'আবেদন পর্যালোচনা ব্যর্থ হয়েছে।' : 'Failed to review application.'));
          return;
        }
        setReviewFeedback(
          isApprove
            ? isBn
              ? `${app.fullName}-এর আবেদন সফলভাবে অনুমোদিত হয়েছে।`
              : `${app.fullName}'s reseller application has been approved.`
            : isBn
            ? `${app.fullName}-এর আবেদন প্রত্যাখ্যান করা হয়েছে।`
            : `${app.fullName}'s reseller application has been rejected.`
        );
        setSelectedApp(null);
        setAdminNote('');
        await loadApplications();
        if (app.status === 'pending') {
          setPendingAppCount((c) => Math.max(0, c - 1));
        }
      },
    });
  };

  // Secure admin-only backend search across name, business name, city, phone, email
  useEffect(() => {
    if (!backendReady) {
      setRemoteResellers(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set('q', query.trim());
        if (statusFilter !== 'all') params.set('status', statusFilter === 'Verified' ? 'Active' : statusFilter);
        const res = await apiClient.get(`/api/admin/resellers?${params.toString()}`);
        if (!cancelled && res?.ok && Array.isArray(res.resellers)) {
          setRemoteResellers(
            res.resellers.map((r) => ({
              id: r.id,
              userId: r.user_id,
              name: r.profiles?.full_name || r.business_name || 'Partner',
              businessName: r.business_name || r.profiles?.full_name || 'Partner Store',
              email: r.profiles?.email || '',
              phone: r.phone || r.profiles?.phone || '',
              city: r.city || r.profiles?.city || '',
              avatarUrl: r.profiles?.avatar_url || '',
              tier: r.tier || 'Starter',
              totalOrders: Number(r.total_orders || 0),
              totalSales: Number(r.total_sales || 0),
              totalEarnings: Number(r.total_earnings || 0),
              availableBalance: Number(r.available_balance || 0),
              reservedBalance: Number(r.reserved_balance || 0),
              withdrawnTotal: Number(r.withdrawn_total || 0),
              pendingPayments: Number(r.pending_earnings || 0),
              payoutMethod: r.payout_method || 'bKash',
              payoutAccount: r.payout_account || '',
              status: r.reseller_status === 'Active' ? 'Verified' : r.reseller_status || 'Pending Review',
              joinedDate: (r.created_at || '').slice(0, 10),
            }))
          );
        }
      } catch {
        if (!cancelled) setRemoteResellers(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, 260);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [backendReady, query, statusFilter]);

  const sourceList = remoteResellers !== null ? remoteResellers : resellers;

  const filtered = useMemo(() => {
    if (remoteResellers !== null) return remoteResellers;
    const q = query.trim().toLowerCase();
    return sourceList.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        (r.name || '').toLowerCase().includes(q) ||
        (r.businessName || '').toLowerCase().includes(q) ||
        (r.city || '').toLowerCase().includes(q) ||
        (r.phone || '').toLowerCase().includes(q) ||
        (r.email || '').toLowerCase().includes(q)
      );
    });
  }, [remoteResellers, sourceList, query, statusFilter]);

  const selected = sourceList.find((r) => r.id === selectedId) || null;
  const selectedOrders = useMemo(() => {
    if (!selected) return [];
    return orders.filter(
      (o) => o.type === 'reseller' && (o.resellerId === selected.id || o.resellerName === selected.name)
    );
  }, [selected, orders]);
  const selectedComplaints = useMemo(() => {
    if (!selected) return [];
    return complaints.filter(
      (c) => c.source === 'reseller' && (c.senderId === selected.id || (c.senderName || '').includes(selected.name))
    );
  }, [selected, complaints]);

  const requestStatusChange = (reseller, nextStatus) => {
    const dbStatus = nextStatus === 'Verified' ? 'Active' : nextStatus;
    const titles = {
      Verified: isBn ? 'রিসেলার অনুমোদন করবেন?' : 'Approve Reseller Account?',
      Suspended: isBn ? 'রিসেলার স্থগিত করবেন?' : 'Suspend Reseller Account?',
      Rejected: isBn ? 'রিসেলার আবেদন বাতিল করবেন?' : 'Reject Reseller Application?',
    };
    setConfirmState({
      title: titles[nextStatus] || (isBn ? 'অবস্থা পরিবর্তন করবেন?' : 'Update Reseller Status?'),
      message: isBn
        ? `${reseller.businessName || reseller.name}-এর অবস্থা "${nextStatus}" করা হবে।`
        : `Set status for ${reseller.businessName || reseller.name} to "${nextStatus}".`,
      variant: nextStatus === 'Verified' ? 'primary' : nextStatus === 'Rejected' ? 'danger' : 'warning',
      action: async () => {
        if (backendReady) {
          await apiClient.patch(`/api/admin/resellers/${reseller.id}`, { status: dbStatus });
          setRemoteResellers((prev) =>
            prev ? prev.map((x) => (x.id === reseller.id ? { ...x, status: nextStatus } : x)) : prev
          );
        } else {
          updateResellerStatus(reseller.id, nextStatus);
        }
      },
    });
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
      <div className="flex flex-wrap items-center gap-2 p-1 bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl w-fit">
        <button
          type="button"
          onClick={() => setActiveView('partners')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeView === 'partners'
              ? 'bg-[#0b63ce] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          {isBn ? 'রিসেলার পার্টনার' : 'Partners'}
        </button>
        <button
          type="button"
          onClick={() => setActiveView('applications')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-colors ${
            activeView === 'applications'
              ? 'bg-[#0b63ce] text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <ClipboardList className="w-3.5 h-3.5" />
          {isBn ? 'রিসেলার আবেদনসমূহ' : 'Applications'}
          {pendingAppCount > 0 && (
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                activeView === 'applications'
                  ? 'bg-white text-[#0b63ce]'
                  : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300'
              }`}
            >
              {pendingAppCount}
            </span>
          )}
        </button>
      </div>

      {activeView === 'applications' && (
        <div className="space-y-4">
          {reviewFeedback && (
            <div className="p-3 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/40 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {reviewFeedback}
            </div>
          )}
          {appsError && (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-500/40 text-xs font-medium text-rose-700 dark:text-rose-300">
              {appsError}
            </div>
          )}

          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={appQuery}
                onChange={(e) => setAppQuery(e.target.value)}
                placeholder={
                  isBn
                    ? 'নাম, ব্যবসা, ইমেইল বা ফোন দিয়ে খুঁজুন...'
                    : 'Search applicant by name, business, email, or phone...'
                }
                className="w-full h-10 pl-9 pr-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
              />
              {appsLoading && <Loader2 className="w-4 h-4 animate-spin text-[#0b63ce] absolute right-3 top-1/2 -translate-y-1/2" />}
            </div>
            <select
              value={appStatusFilter}
              onChange={(e) => setAppStatusFilter(e.target.value)}
              className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
            >
              <option value="pending">{isBn ? 'অপেক্ষমাণ (Pending)' : 'Pending Review'}</option>
              <option value="approved">{isBn ? 'অনুমোদিত (Approved)' : 'Approved'}</option>
              <option value="rejected">{isBn ? 'প্রত্যাখ্যাত (Rejected)' : 'Rejected'}</option>
              <option value="all">{isBn ? 'সকল আবেদন' : 'All Applications'}</option>
            </select>
          </div>

          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {applications.map((app) => {
                const badgeKey = app.status === 'approved' ? 'Active' : app.status === 'rejected' ? 'Rejected' : 'Pending';
                return (
                  <div key={app.id} className="p-4 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{app.fullName}</p>
                        <p className="text-xs text-slate-500 truncate">{app.businessName || '—'}</p>
                        <p className="text-[11px] text-slate-400 break-all">{app.email} · {app.phone}</p>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${getStatusStyles(badgeKey)}`}>
                        {statusLabel(badgeKey)}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500">
                      {[app.division, app.city].filter(Boolean).join(', ')} · {(app.createdAt || '').slice(0, 10)}
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedApp(app);
                          setAdminNote(app.adminNote || '');
                        }}
                        className="flex-1 h-9 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold"
                      >
                        {isBn ? 'বিস্তারিত দেখুন' : 'View Details'}
                      </button>
                      {app.status === 'pending' && (
                        <button
                          type="button"
                          onClick={() => {
                            setAdminNote('');
                            requestApplicationReview(app, 'approved');
                          }}
                          className="h-9 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                        >
                          {isBn ? 'অনুমোদন' : 'Approve'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block touch-scroll-x">
              <table className="w-full min-w-[760px] text-sm">
                <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 dark:text-slate-400 text-left">
                  <tr>
                    <th className="px-5 py-3 font-semibold">{isBn ? 'আবেদনকারী' : 'Applicant'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'ব্যবসা' : 'Business'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'যোগাযোগ' : 'Contact'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থান' : 'Location'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'তারিখ' : 'Submitted'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {applications.map((app) => {
                    const badgeKey = app.status === 'approved' ? 'Active' : app.status === 'rejected' ? 'Rejected' : 'Pending';
                    return (
                      <tr key={app.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                        <td className="px-5 py-3 font-semibold text-slate-900 dark:text-slate-100">{app.fullName}</td>
                        <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">{app.businessName || '—'}</td>
                        <td className="px-4 py-3 text-xs">
                          <p className="text-slate-700 dark:text-slate-300">{app.email}</p>
                          <p className="text-slate-400 font-tabular">{app.phone}</p>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
                          {[app.division, app.city].filter(Boolean).join(', ') || '—'}
                        </td>
                        <td className="px-4 py-3 text-xs font-mono text-slate-500">
                          {(app.createdAt || '').slice(0, 10) || '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles(badgeKey)}`}>
                            {statusLabel(badgeKey)}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedApp(app);
                              setAdminNote(app.adminNote || '');
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" /> {isBn ? 'বিস্তারিত' : 'Review'}
                          </button>
                          {app.status === 'pending' && (
                            <button
                              type="button"
                              onClick={() => {
                                setAdminNote('');
                                requestApplicationReview(app, 'approved');
                              }}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                            >
                              {isBn ? 'অনুমোদন' : 'Approve'}
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {!appsLoading && applications.length === 0 && (
              <p className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {isBn ? 'কোনো রিসেলার আবেদন পাওয়া যায়নি।' : 'No reseller applications found for this filter.'}
              </p>
            )}
          </div>
        </div>
      )}

      {activeView === 'partners' && (
        <>
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              isBn
                ? 'নাম, ব্যবসা, শহর/জেলা, ফোন বা ইমেইল দিয়ে খুঁজুন...'
                : 'Search by name, business, city/district, phone, or email...'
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
          <option value="all">{isBn ? `সকল রিসেলার (${filtered.length})` : `All Resellers (${filtered.length})`}</option>
          <option value="Verified">{isBn ? 'অনুমোদিত / ভেরিফায়েড' : 'Verified / Active'}</option>
          <option value="Pending Review">{isBn ? 'অপেক্ষমাণ আবেদন' : 'Pending Applications'}</option>
          <option value="Suspended">{isBn ? 'স্থগিত' : 'Suspended'}</option>
          <option value="Rejected">{isBn ? 'প্রত্যাখ্যাত' : 'Rejected'}</option>
        </select>
      </div>

      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
          {filtered.map((res) => (
            <div key={res.id} className="p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <UserAvatar user={res} size="sm" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{res.businessName}</p>
                    <p className="text-xs text-slate-500">{res.name} · {res.tier}</p>
                  </div>
                </div>
                <span className={`px-2 py-0.5 rounded text-[10px] font-semibold shrink-0 ${getStatusStyles(res.status)}`}>
                  {statusLabel(res.status)}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
                <span>{isBn ? 'বিক্রয়:' : 'Sales:'} <strong>{formatBDT(res.totalSales)}</strong></span>
                <span className="text-emerald-600 dark:text-emerald-400">{isBn ? 'উত্তোলনযোগ্য:' : 'Avail:'} {formatBDT(res.availableBalance ?? 0)}</span>
                <span className="text-indigo-600 dark:text-indigo-400">{isBn ? 'রিজার্ভ:' : 'Res:'} {formatBDT(res.reservedBalance ?? 0)}</span>
                <span className="text-slate-600 dark:text-slate-300">{isBn ? 'উত্তোলিত:' : 'Withdrawn:'} {formatBDT(res.withdrawnTotal ?? 0)}</span>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setSelectedId(res.id)} className="flex-1 h-9 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold">
                  {isBn ? 'পার্টনার দেখুন' : 'Inspect Partner'}
                </button>
                {res.status === 'Pending Review' && (
                  <button type="button" onClick={() => requestStatusChange(res, 'Verified')} className="h-9 px-3 rounded-lg bg-emerald-600 text-white text-xs font-semibold">
                    {isBn ? 'অনুমোদন' : 'Approve'}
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
                <th className="px-5 py-3 font-semibold">{isBn ? 'পার্টনার' : 'Partner'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'টিয়ার' : 'Tier'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'অর্ডার' : 'Orders'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট বিক্রয়' : 'Total Sales'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'উত্তোলনযোগ্য' : 'Available'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'রিজার্ভড' : 'Reserved'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'মোট উত্তোলন' : 'Withdrawn'}</th>
                <th className="px-4 py-3 font-semibold text-right">{isBn ? 'আয়' : 'Earnings'}</th>
                <th className="px-4 py-3 font-semibold">{isBn ? 'অবস্থা' : 'Status'}</th>
                <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {filtered.map((res) => (
                <tr key={res.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <UserAvatar user={res} size="sm" />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{res.businessName}</p>
                        <p className="text-[11px] text-slate-500">{res.name} · {res.city || '—'}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs font-medium text-slate-700 dark:text-slate-300">{res.tier}</td>
                  <td className="px-4 py-3 text-right font-tabular">{res.totalOrders || 0}</td>
                  <td className="px-4 py-3 font-mono text-right">{formatBDT(res.totalSales)}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-emerald-600 dark:text-emerald-400 text-right">{formatBDT(res.availableBalance ?? 0)}</td>
                  <td className="px-4 py-3 font-mono text-indigo-600 dark:text-indigo-400 text-right">{formatBDT(res.reservedBalance ?? 0)}</td>
                  <td className="px-4 py-3 font-mono text-slate-700 dark:text-slate-300 text-right">{formatBDT(res.withdrawnTotal ?? 0)}</td>
                  <td className="px-4 py-3 font-mono text-[#0b63ce] dark:text-sky-400 text-right">{formatBDT(res.totalEarnings)}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-semibold ${getStatusStyles(res.status)}`}>{statusLabel(res.status)}</span>
                  </td>
                  <td className="px-5 py-3 text-right whitespace-nowrap space-x-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedId(res.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold"
                    >
                      <Eye className="w-3.5 h-3.5" /> {isBn ? 'বিস্তারিত' : 'Details'}
                    </button>
                    {res.status === 'Pending Review' && (
                      <button
                        type="button"
                        onClick={() => requestStatusChange(res, 'Verified')}
                        className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                      >
                        {isBn ? 'অনুমোদন' : 'Approve'}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {filtered.length === 0 && (
          <p className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {query.trim()
              ? isBn ? 'আপনার অনুসন্ধানের সাথে কোনো রিসেলার মেলেনি।' : 'No resellers matched your search.'
              : isBn ? 'এখনো কোনো রিসেলার নিবন্ধিত নেই।' : 'No resellers registered yet.'}
          </p>
        )}
      </div>
        </>
      )}

      {/* Reseller Application Review Modal */}
      {selectedApp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65"
          onClick={() => setSelectedApp(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl max-h-[90dvh] overflow-y-auto bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{selectedApp.fullName}</h2>
                <p className="text-xs text-slate-500">{selectedApp.businessName || '—'}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs p-4 rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800">
              <div>
                <span className="text-slate-500 block">{isBn ? 'ইমেইল' : 'Email'}</span>
                <span className="font-semibold break-all">{selectedApp.email}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{isBn ? 'ফোন' : 'Phone'}</span>
                <span className="font-semibold font-tabular">{selectedApp.phone}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{isBn ? 'বিভাগ / শহর' : 'Division / City'}</span>
                <span className="font-semibold">{[selectedApp.division, selectedApp.city].filter(Boolean).join(', ') || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{isBn ? 'জমা দেওয়ার তারিখ' : 'Submitted Date'}</span>
                <span className="font-semibold font-mono">{(selectedApp.createdAt || '').replace('T', ' ').slice(0, 16) || '—'}</span>
              </div>
              <div className="sm:col-span-2">
                <span className="text-slate-500 block">{isBn ? 'ঠিকানা' : 'Address'}</span>
                <span className="font-semibold">{selectedApp.address || '—'}</span>
              </div>
              <div>
                <span className="text-slate-500 block">{isBn ? 'বর্তমান অবস্থা' : 'Current Status'}</span>
                <span className="font-semibold capitalize">{selectedApp.status}</span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 dark:text-slate-300 mb-1">
                {isBn ? 'অ্যাডমিন নোট (ঐচ্ছিক)' : 'Administrator Note (Optional)'}
              </label>
              <textarea
                rows={3}
                readOnly={selectedApp.status !== 'pending'}
                value={adminNote}
                onChange={(e) => setAdminNote(e.target.value)}
                placeholder={
                  isBn
                    ? 'প্রত্যাখ্যান বা অনুমোদনের কারণ লিখতে পারেন...'
                    : 'Optional note shown to the applicant if rejected...'
                }
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              />
            </div>

            {selectedApp.status === 'pending' && (
              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => requestApplicationReview(selectedApp, 'approved')}
                  className="h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  {isBn ? 'রিসেলার অনুমোদন করুন' : 'Approve as Reseller'}
                </button>
                <button
                  type="button"
                  onClick={() => requestApplicationReview(selectedApp, 'rejected')}
                  className="h-10 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Ban className="w-4 h-4" />
                  {isBn ? 'আবেদন প্রত্যাখ্যান করুন' : 'Reject Application'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Detailed Reseller Profile Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/65" onClick={() => setSelectedId(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-4xl max-h-[92vh] overflow-y-auto bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5">
                <UserAvatar user={selected} size="lg" />
                <div>
                  <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{selected.businessName}</h2>
                  <p className="text-xs text-slate-500">{selected.name} · {selected.email || '—'} · {selected.phone || '—'}</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">{selected.city || '—'} · {selected.tier} · {isBn ? 'যোগদান:' : 'Joined'} {selected.joinedDate || '—'}</p>
                </div>
              </div>
              <button type="button" onClick={() => setSelectedId(null)} className="w-9 h-9 rounded-lg flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => requestStatusChange(selected, 'Verified')} className="h-9 px-3.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5" /> {isBn ? 'অনুমোদন / সক্রিয়' : 'Approve / Activate'}
              </button>
              <button type="button" onClick={() => requestStatusChange(selected, 'Suspended')} className="h-9 px-3.5 rounded-lg bg-amber-600 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <Ban className="w-3.5 h-3.5" /> {isBn ? 'স্থগিত করুন' : 'Suspend'}
              </button>
              <button type="button" onClick={() => requestStatusChange(selected, 'Rejected')} className="h-9 px-3.5 rounded-lg bg-rose-600 text-white text-xs font-semibold inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5" /> {isBn ? 'প্রত্যাখ্যান করুন' : 'Reject'}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30">
                <p className="text-slate-500">{isBn ? 'উত্তোলনযোগ্য' : 'Available Balance'}</p>
                <p className="font-mono font-bold text-base text-emerald-700 dark:text-emerald-400 mt-0.5">{formatBDT(selected.availableBalance ?? 0)}</p>
              </div>
              <div className="p-3 rounded-xl bg-indigo-50/70 dark:bg-indigo-950/30">
                <p className="text-slate-500">{isBn ? 'রিজার্ভড' : 'Reserved Balance'}</p>
                <p className="font-mono font-bold text-base text-indigo-700 dark:text-indigo-400 mt-0.5">{formatBDT(selected.reservedBalance ?? 0)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'মোট উত্তোলন' : 'Total Withdrawn'}</p>
                <p className="font-mono font-bold text-base text-slate-900 dark:text-slate-100 mt-0.5">{formatBDT(selected.withdrawnTotal ?? 0)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'মোট বিক্রয়' : 'Total Sales'}</p>
                <p className="font-mono font-bold text-base mt-0.5">{formatBDT(selected.totalSales)}</p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-[#0a111f]">
                <p className="text-slate-500">{isBn ? 'পেন্ডিং আয়' : 'Pending Earnings'}</p>
                <p className="font-mono font-bold text-base text-amber-600 mt-0.5">{formatBDT(selected.pendingPayments || 0)}</p>
              </div>
            </div>

            {backendReady ? (
              <div className="space-y-4">
                <AdminResellerWalletCard
                  resellerId={selected.id}
                  isBn={isBn}
                  statusLabel={statusLabel}
                />
                <AdminResellerProductsCard
                  resellerId={selected.id}
                  isBn={isBn}
                />
                <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    {isBn ? `রিসেলার অর্ডার (${selectedOrders.length})` : `Reseller Orders (${selectedOrders.length})`}
                  </h3>
                  {selectedOrders.map((o) => (
                    <div key={o.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                      <div>
                        <span className="font-mono font-bold">{o.id}</span>
                        <p className="text-slate-500">{o.customerName}</p>
                      </div>
                      <div className="text-right">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(o.status)}`}>{statusLabel(o.status)}</span>
                        <p className="font-mono text-emerald-600 mt-0.5">+{formatBDT(o.estimatedProfit)}</p>
                      </div>
                    </div>
                  ))}
                  {selectedOrders.length === 0 && (
                    <p className="text-xs text-slate-400">
                      {isBn ? 'এই রিসেলারের এখনো কোনো অর্ডার নেই।' : 'No orders yet for this reseller.'}
                    </p>
                  )}
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isBn ? `রিসেলার অর্ডার (${selectedOrders.length})` : `Reseller Orders (${selectedOrders.length})`}
                </h3>
                {selectedOrders.map((o) => (
                  <div key={o.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                    <div>
                      <span className="font-mono font-bold">{o.id}</span>
                      <p className="text-slate-500">{o.customerName}</p>
                    </div>
                    <div className="text-right">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(o.status)}`}>{statusLabel(o.status)}</span>
                      <p className="font-mono text-emerald-600 mt-0.5">+{formatBDT(o.estimatedProfit)}</p>
                    </div>
                  </div>
                ))}
                {selectedOrders.length === 0 && (
                  <p className="text-xs text-slate-400">
                    {isBn ? 'এই রিসেলারের এখনো কোনো অর্ডার নেই।' : 'No orders yet for this reseller.'}
                  </p>
                )}
              </div>

              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isBn ? 'আয় ও লেনদেন লেজার' : 'Earnings & Payout Ledger'}
                </h3>
                {transactions.slice(0, 5).map((tx) => (
                  <div key={tx.id} className="flex items-center justify-between gap-2 text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0">
                    <div>
                      <p className="font-mono font-bold">{tx.id}</p>
                      <p className="text-slate-500">{tx.orderId} · {tx.date}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono font-bold">{formatBDT(tx.amount)}</span>
                      {tx.status === 'Pending' ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmState({
                              title: isBn ? 'পেআউট সম্পন্ন করবেন?' : 'Settle Reseller Payout?',
                              message: isBn
                                ? `লেনদেন ${tx.id} (${formatBDT(tx.amount)}) পরিশোধিত হিসেবে চিহ্নিত হবে।`
                                : `Mark payout ${tx.id} (${formatBDT(tx.amount)}) as paid.`,
                              variant: 'primary',
                              action: async () => settleResellerPayout(tx.id),
                            })
                          }
                          className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-semibold"
                        >
                          {isBn ? 'পরিশোধ' : 'Pay'}
                        </button>
                      ) : (
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(tx.status)}`}>{statusLabel(tx.status)}</span>
                      )}
                    </div>
                  </div>
                ))}
                {transactions.length === 0 && (
                  <p className="text-xs text-slate-400">
                    {isBn ? 'কোনো লেনদেন পাওয়া যায়নি।' : 'No wallet transactions found.'}
                  </p>
                )}
              </div>
            </div>
            )}

            {selectedComplaints.length > 0 && (
              <div className="border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  {isBn ? 'অভিযোগ / সাপোর্ট টিকেট' : 'Complaints / Support Tickets'}
                </h3>
                {selectedComplaints.map((c) => (
                  <div key={c.id} className="text-xs p-2.5 rounded-lg bg-slate-50 dark:bg-[#0a111f]">
                    <div className="flex justify-between font-semibold">
                      <span>{c.subject}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] ${getStatusStyles(c.status)}`}>{statusLabel(c.status)}</span>
                    </div>
                    <p className="text-slate-500 mt-1">{c.message}</p>
                  </div>
                ))}
              </div>
            )}

            {activityLogs.length > 0 && (
              <div className="text-[11px] text-slate-400">
                {isBn ? 'সাম্প্রতিক কার্যক্রম:' : 'Recent platform events:'}{' '}
                {activityLogs.slice(0, 2).map((l) => `${l.action} (${l.timestamp})`).join(' · ')}
              </div>
            )}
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
