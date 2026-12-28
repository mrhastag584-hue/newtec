import { useState, useEffect } from 'react';
import { Bell, Shield, Save, CheckCheck, BarChart3, History, MessageCircle, Search, UserPlus, Loader2 } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { apiClient } from '../../lib/apiClient.js';
import { formatBDT, getStatusStyles, isWhatsAppConfigured } from '../../lib/utils.js';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

export default function AdminSystem({ mode = 'settings' }) {
  const {
    siteSettings,
    updateSiteSettings,
    notifications,
    markNotificationRead,
    markAllNotificationsRead,
    activityLogs,
    loginHistory,
    orders,
    allProducts,
    resellers,
    backendReady,
  } = useStore();
  const { isBn } = useLanguage();

  const [form, setForm] = useState(siteSettings);
  const [remoteLogs, setRemoteLogs] = useState(null);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  // Protected Grant Admin Access state (existing admins only)
  const [adminSearch, setAdminSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingUsers, setSearchingUsers] = useState(false);
  const [grantNote, setGrantNote] = useState('');
  const [grantTarget, setGrantTarget] = useState(null);
  const [grantBusy, setGrantBusy] = useState(false);
  const [grantFeedback, setGrantFeedback] = useState({ type: '', text: '' });

  useEffect(() => setForm(siteSettings), [siteSettings]);

  useEffect(() => {
    if (mode !== 'settings' || !backendReady) {
      setSearchResults([]);
      return;
    }
    const q = adminSearch.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearchingUsers(true);
      try {
        const res = await apiClient.get(`/api/admin/users?q=${encodeURIComponent(q)}&limit=10`);
        if (!cancelled && res?.ok && Array.isArray(res.users)) {
          setSearchResults(res.users);
        }
      } catch {
        if (!cancelled) setSearchResults([]);
      } finally {
        if (!cancelled) setSearchingUsers(false);
      }
    }, 280);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [mode, backendReady, adminSearch]);

  const handleConfirmGrantAdmin = async () => {
    if (!grantTarget) return;
    setGrantBusy(true);
    setGrantFeedback({ type: '', text: '' });
    try {
      const res = await apiClient.post(`/api/admin/users/${grantTarget.id}/grant-admin`, {
        note: grantNote.trim(),
      });
      if (!res?.ok) {
        setGrantFeedback({
          type: 'error',
          text: res?.error || (isBn ? 'অ্যাডমিন অ্যাক্সেস দেওয়া যায়নি।' : 'Could not grant admin role.'),
        });
      } else {
        setGrantFeedback({
          type: 'success',
          text: isBn
            ? `${grantTarget.email} কে অ্যাডমিন রোল প্রদান করা হয়েছে এবং অডিট লগে রেকর্ড করা হয়েছে।`
            : `Admin access granted to ${grantTarget.email} and recorded in the audit log.`,
        });
        setSearchResults((prev) =>
          prev.map((u) => (u.id === grantTarget.id ? { ...u, role: 'admin' } : u))
        );
        setGrantNote('');
      }
    } catch (err) {
      setGrantFeedback({
        type: 'error',
        text: err?.message || (isBn ? 'অ্যাডমিন অ্যাক্সেস দেওয়া যায়নি।' : 'Could not grant admin role.'),
      });
    } finally {
      setGrantBusy(false);
      setGrantTarget(null);
    }
  };

  useEffect(() => {
    if (mode !== 'logs' || !backendReady) {
      setRemoteLogs(null);
      return;
    }
    let cancelled = false;
    apiClient
      .get('/api/admin/logs?limit=200')
      .then((res) => {
        if (!cancelled && res?.ok && Array.isArray(res.logs)) {
          setRemoteLogs(
            res.logs.map((l) => ({
              id: l.id,
              actor: l.actor_name || 'Admin',
              role: l.actor_role || 'admin',
              action: l.action,
              target: l.description || l.target || '',
              timestamp: (l.created_at || '').replace('T', ' ').slice(0, 19),
            }))
          );
        }
      })
      .catch(() => {
        if (!cancelled) setRemoteLogs(null);
      });
    return () => {
      cancelled = true;
    };
  }, [mode, backendReady]);

  const inputCls =
    'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm text-slate-900 dark:text-slate-100';

  if (mode === 'notifications') {
    const unread = notifications.filter((n) => !n.read).length;
    return (
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? `নোটিফিকেশন (${unread} অপঠিত)` : `Notifications (${unread} unread)`}
            </h3>
          </div>
          {notifications.length > 0 && (
            <button type="button" onClick={markAllNotificationsRead} className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400 inline-flex items-center gap-1 hover:underline">
              <CheckCheck className="w-4 h-4" /> {isBn ? 'সব পঠিত চিহ্নিত করুন' : 'Mark all read'}
            </button>
          )}
        </div>
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => markNotificationRead(n.id)}
              className={`w-full text-left px-5 py-4 flex items-start justify-between gap-3 transition-colors ${
                n.read ? 'opacity-70' : 'bg-blue-50/40 dark:bg-sky-950/20'
              }`}
            >
              <div>
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">{n.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{n.message}</p>
              </div>
              <span className="text-[11px] text-slate-400 shrink-0">{n.time}</span>
            </button>
          ))}
          {notifications.length === 0 && (
            <p className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
              {isBn ? 'কোনো নতুন নোটিফিকেশন নেই।' : 'No notifications right now.'}
            </p>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'logs') {
    const displayedLogs = remoteLogs !== null ? remoteLogs : activityLogs;
    return (
      <div className="space-y-5">
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2">
            <History className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'অ্যাডমিন অডিট ও অ্যাক্টিভিটি লগ' : 'Admin Audit & Activity Logs'}
            </h3>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {displayedLogs.map((l) => (
              <div key={l.id} className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs">
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-100">{l.actor}</span>
                  <span className="text-slate-400 mx-1.5">({l.role})</span>
                  <span className="font-semibold text-[#0b63ce] dark:text-sky-400">{l.action}</span>
                  <span className="text-slate-600 dark:text-slate-400 ml-1.5">— {l.target}</span>
                </div>
                <span className="font-mono text-slate-400 shrink-0">{l.timestamp}</span>
              </div>
            ))}
            {displayedLogs.length === 0 && (
              <p className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
                {isBn ? 'এখনো কোনো অডিট লগ রেকর্ড হয়নি।' : 'No admin audit logs recorded yet.'}
              </p>
            )}
          </div>
        </div>

        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'সেশন লগইন হিস্টোরি' : 'Session Login History'}
            </h3>
          </div>
          <div className="touch-scroll-x">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 text-left">
                <tr>
                  <th className="px-5 py-3 font-semibold">{isBn ? 'ব্যবহারকারী' : 'User'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'ভূমিকা' : 'Role'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'ডিভাইস' : 'Device'}</th>
                  <th className="px-4 py-3 font-semibold">{isBn ? 'উৎস' : 'Source'}</th>
                  <th className="px-5 py-3 font-semibold text-right">{isBn ? 'সময়' : 'Time'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {loginHistory.map((h) => (
                  <tr key={h.id}>
                    <td className="px-5 py-3 text-xs"><p className="font-semibold">{h.user}</p><p className="text-slate-400">{h.email}</p></td>
                    <td className="px-4 py-3 text-xs capitalize">{h.role}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{h.device}</td>
                    <td className="px-4 py-3 text-xs font-mono text-slate-500">{h.ip}</td>
                    <td className="px-5 py-3 text-xs font-mono text-right text-slate-500">{h.timestamp}</td>
                  </tr>
                ))}
                {loginHistory.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-5 py-8 text-center text-xs text-slate-400">
                      {isBn ? 'কোনো লগইন রেকর্ড নেই।' : 'No login events recorded yet.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    );
  }

  if (mode === 'analytics') {
    const gross = orders.reduce((s, o) => s + Number(o.total || o.sellingPriceTotal || 0), 0);
    const resellerGross = orders.filter((o) => o.type === 'reseller').reduce((s, o) => s + Number(o.sellingPriceTotal || o.total || 0), 0);
    const inventoryVal = allProducts.reduce((s, p) => s + Number(p.price || 0) * Number(p.stock || 0), 0);
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <p className="text-xs text-slate-500">{isBn ? 'মোট অর্ডার মূল্য' : 'Total Order Value'}</p>
            <p className="text-2xl font-bold font-mono text-[#0b63ce] dark:text-sky-400 mt-1">{formatBDT(gross)}</p>
          </div>
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <p className="text-xs text-slate-500">{isBn ? 'রিসেলার চ্যানেল শেয়ার' : 'Reseller Channel Share'}</p>
            <p className="text-2xl font-bold font-mono text-emerald-600 mt-1">
              {gross > 0 ? Math.round((resellerGross / gross) * 100) : 0}%
            </p>
          </div>
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5">
            <p className="text-xs text-slate-500">{isBn ? 'আনুমানিক ইনভেন্টরি মূল্য' : 'Estimated Inventory Value'}</p>
            <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">{formatBDT(inventoryVal)}</p>
          </div>
        </div>
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
          <h3 className="text-sm font-bold flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
            {isBn ? 'অপারেশনাল সারসংক্ষেপ' : 'Operational Summary'}
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {isBn
              ? `মোট ${allProducts.length}টি পণ্য, ${resellers.length}জন রিসেলার এবং ${orders.length}টি অর্ডার। ডেলিভারি সম্পন্ন: ${orders.filter((o) => o.status === 'Delivered').length}, বাতিল: ${orders.filter((o) => o.status === 'Cancelled').length}।`
              : `Active catalog contains ${allProducts.length} SKUs across ${resellers.length} registered reseller partners and ${orders.length} tracked orders. Status distribution: ${orders.filter((o) => o.status === 'Delivered').length} delivered, ${orders.filter((o) => ['Shipped', 'Out for Delivery'].includes(o.status)).length} in transit, ${orders.filter((o) => o.status === 'Cancelled').length} cancelled.`}
          </p>
        </div>
      </div>
    );
  }

  // Default: Admin Settings
  const waOk = isWhatsAppConfigured(form.whatsappNumber);
  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {isBn ? 'ওয়েবসাইট ও স্টোর সেটিংস' : 'Website & Store Settings'}
        </h3>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'স্টোরের নাম' : 'Store Name'}</label>
          <input value={form.storeName || ''} onChange={(e) => setForm({ ...form, storeName: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'সাপোর্ট হটলাইন' : 'Support Hotline'}</label>
          <input value={form.hotline || ''} onChange={(e) => setForm({ ...form, hotline: e.target.value })} className={inputCls} />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1 flex items-center gap-1.5">
            <MessageCircle className="w-3.5 h-3.5 text-emerald-500" /> {isBn ? 'হোয়াটসঅ্যাপ নম্বর' : 'Floating WhatsApp Number'}
          </label>
          <input
            value={form.whatsappNumber || ''}
            onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
            placeholder="WHATSAPP_PHONE_NUMBER"
            className={`${inputCls} font-mono`}
          />
          <p className="text-[11px] mt-1 text-slate-500">
            {isBn ? 'অবস্থা:' : 'Status:'}{' '}
            <span className={`px-1.5 py-0.5 rounded font-semibold ${getStatusStyles(waOk ? 'Active' : 'Pending')}`}>
              {waOk ? (isBn ? 'সেট করা আছে' : 'Configured') : (isBn ? 'কনফিগার করা হয়নি' : 'Not configured')}
            </span>
          </p>
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'ডিফল্ট হোয়াটসঅ্যাপ বার্তা' : 'Default WhatsApp Message'}</label>
          <input value={form.whatsappDefaultMessage || ''} onChange={(e) => setForm({ ...form, whatsappDefaultMessage: e.target.value })} className={inputCls} />
        </div>
        <button
          type="button"
          onClick={() => setConfirmSaveOpen(true)}
          className="btn-premium-primary px-5 py-2.5 rounded-xl text-xs"
        >
          <Save className="w-4 h-4" /> {isBn ? 'সেটিংস সংরক্ষণ করুন' : 'Save Settings'}
        </button>
      </div>

      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
          {isBn ? 'নোটিফিকেশন ও নিরাপত্তা পছন্দসমূহ' : 'Notification & Security Preferences'}
        </h3>
        {[
          { key: 'orderPlacedEmail', label: isBn ? 'নতুন অর্ডার এলে নোটিফাই করুন' : 'Notify on new customer/reseller orders' },
          { key: 'lowStockAlert', label: isBn ? 'স্টক ৫-এর নিচে নামলে সতর্ক করুন' : 'Alert when product stock drops below 5 units' },
          { key: 'resellerApplicationAlert', label: isBn ? 'রিসেলার আবেদন এলে জানান' : 'Notify on pending reseller applications' },
          { key: 'dailyDigest', label: isBn ? 'দৈনিক বিক্রয় সারসংক্ষেপ চালু করুন' : 'Enable daily sales summary digest' },
        ].map((item) => (
          <label key={item.key} className="flex items-center justify-between py-2 border-b border-slate-100 dark:border-slate-800 text-sm">
            <span className="text-slate-700 dark:text-slate-300">{item.label}</span>
            <input
              type="checkbox"
              checked={Boolean(form.notificationsConfig?.[item.key])}
              onChange={(e) => {
                const nextCfg = { ...(form.notificationsConfig || {}), [item.key]: e.target.checked };
                setForm({ ...form, notificationsConfig: nextCfg });
                updateSiteSettings({ notificationsConfig: nextCfg });
              }}
              className="w-4 h-4 accent-[#0b63ce]"
            />
          </label>
        ))}
        <p className="text-xs text-slate-400">
          {isBn
            ? 'নিরাপত্তা নোট: অ্যাডমিন API রুটসমূহ সার্ভারে Supabase JWT এবং অ্যাডমিন রোল যাচাই করে।'
            : 'Security: All protected admin routes verify Supabase JWT and active admin role server-side with PostgreSQL RLS.'}
        </p>
      </div>

      <div className="xl:col-span-2 bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start gap-2.5">
          <UserPlus className="w-5 h-5 text-[#0b63ce] dark:text-sky-400 mt-0.5 shrink-0" />
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'অ্যাডমিন অ্যাক্সেস প্রদান করুন (সুরক্ষিত)' : 'Grant Admin Access (Protected)'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn
                ? 'শুধুমাত্র অনুমোদিত অ্যাডমিনিস্ট্রেটররাই যাচাইকৃত অ্যাকাউন্টকে অ্যাডমিন রোল দিতে পারেন। প্রতিটি পরিবর্তন অডিট লগে সংরক্ষিত হয়।'
                : 'Only authorized administrators can promote an existing verified user to Admin. Every role grant is permanently recorded in the audit log.'}
            </p>
          </div>
        </div>

        {grantFeedback.text && (
          <div
            className={`p-3 rounded-xl text-xs font-medium border ${
              grantFeedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/40 text-emerald-700 dark:text-emerald-300'
                : 'bg-rose-50 dark:bg-rose-500/15 border-rose-200 dark:border-rose-500/40 text-rose-700 dark:text-rose-300'
            }`}
          >
            {grantFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={adminSearch}
              onChange={(e) => setAdminSearch(e.target.value)}
              placeholder={isBn ? 'ইমেইল বা নাম দিয়ে ব্যবহারকারী খুঁজুন...' : 'Search user by email or name (min 2 chars)...'}
              className={`${inputCls} pl-9 pr-9`}
            />
            {searchingUsers && <Loader2 className="w-4 h-4 animate-spin text-[#0b63ce] absolute right-3 top-1/2 -translate-y-1/2" />}
          </div>
          <input
            type="text"
            value={grantNote}
            onChange={(e) => setGrantNote(e.target.value)}
            placeholder={isBn ? 'অডিট নোট / কারণ (ঐচ্ছিক)' : 'Audit note / reason (optional)'}
            className={inputCls}
          />
        </div>

        {searchResults.length > 0 && (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
            {searchResults.map((u) => (
              <div key={u.id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-slate-100 truncate">{u.full_name || 'User'}</p>
                  <p className="text-slate-500 break-all">{u.email}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className={`px-2 py-0.5 rounded text-[10px] font-semibold uppercase ${getStatusStyles(u.role === 'admin' ? 'Active' : 'Pending')}`}>
                    {u.role}
                  </span>
                  {u.role !== 'admin' && (
                    <button
                      type="button"
                      onClick={() => setGrantTarget(u)}
                      className="px-3 py-1.5 rounded-lg bg-[#0b63ce] text-white text-[11px] font-semibold hover:opacity-90"
                    >
                      {isBn ? 'অ্যাডমিন বানান' : 'Grant Admin'}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmSaveOpen}
        variant="primary"
        title={isBn ? 'স্টোর সেটিংস সংরক্ষণ করবেন?' : 'Save Store Settings?'}
        message={isBn ? 'নতুন স্টোর নাম, হটলাইন ও হোয়াটসঅ্যাপ তথ্য সংরক্ষণ করা হবে।' : 'Updated store name, hotline, and WhatsApp settings will be saved.'}
        onCancel={() => setConfirmSaveOpen(false)}
        onConfirm={() => {
          updateSiteSettings({
            storeName: form.storeName,
            hotline: form.hotline,
            whatsappNumber: form.whatsappNumber,
            whatsappDefaultMessage: form.whatsappDefaultMessage,
          });
          setConfirmSaveOpen(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(grantTarget)}
        variant="warning"
        busy={grantBusy}
        title={isBn ? 'অ্যাডমিন রোল প্রদান করবেন?' : 'Grant Administrator Role?'}
        message={
          grantTarget
            ? isBn
              ? `${grantTarget.full_name || grantTarget.email} (${grantTarget.email})-কে পূর্ণ অ্যাডমিন অ্যাক্সেস প্রদান করা হবে। এই পরিবর্তনটি অডিট লগে সংরক্ষিত হবে।`
              : `Grant full administrator privileges to ${grantTarget.full_name || grantTarget.email} (${grantTarget.email})? This action is audited.`
            : ''
        }
        onCancel={() => {
          if (!grantBusy) setGrantTarget(null);
        }}
        onConfirm={handleConfirmGrantAdmin}
      />
    </div>
  );
}
