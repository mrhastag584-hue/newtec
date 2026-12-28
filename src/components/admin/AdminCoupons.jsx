import { useState } from 'react';
import { Plus, Trash2, Tag } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { formatBDT, getStatusStyles } from '../../lib/utils.js';
import ToggleSwitch from '../common/ToggleSwitch.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';

export default function AdminCoupons() {
  const { coupons, addCoupon, updateCoupon, deleteCoupon } = useStore();
  const { isBn, statusLabel } = useLanguage();
  const [form, setForm] = useState({
    code: '',
    discountType: 'percent',
    value: 10,
    minSpend: 5000,
    usageLimit: 200,
    expiresAt: '2027-06-30',
  });
  const [deleteCode, setDeleteCode] = useState(null);
  const [confirmCreate, setConfirmCreate] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!form.code.trim()) return;
    setConfirmCreate(true);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
      <form onSubmit={handleSubmit} className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-3.5 h-fit">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <Tag className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" /> {isBn ? 'কুপন তৈরি করুন' : 'Create Coupon'}
        </h3>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">{isBn ? 'কুপন কোড *' : 'Coupon Code *'}</label>
          <input required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} placeholder="EID2027" className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono uppercase" />
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{isBn ? 'ধরন' : 'Type'}</label>
            <select value={form.discountType} onChange={(e) => setForm({ ...form, discountType: e.target.value })} className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold">
              <option value="percent">{isBn ? 'শতাংশ (%)' : 'Percentage (%)'}</option>
              <option value="fixed">{isBn ? 'নির্দিষ্ট ছাড় (৳)' : 'Fixed Amount (৳)'}</option>
              <option value="shipping">{isBn ? 'ফ্রি শিপিং' : 'Free Shipping'}</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{isBn ? 'মান' : 'Value'}</label>
            <input type="number" required value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{isBn ? 'সর্বনিম্ন খরচ (৳)' : 'Min Spend (৳)'}</label>
            <input type="number" value={form.minSpend} onChange={(e) => setForm({ ...form, minSpend: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">{isBn ? 'ব্যবহারের সীমা' : 'Usage Limit'}</label>
            <input type="number" value={form.usageLimit} onChange={(e) => setForm({ ...form, usageLimit: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
          </div>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">{isBn ? 'মেয়াদ উত্তীর্ণের তারিখ' : 'Expiry Date'}</label>
          <input type="date" value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-mono" />
        </div>
        <button type="submit" className="btn-premium-primary w-full h-10 rounded-xl text-xs">
          <Plus className="w-4 h-4" /> {isBn ? 'প্রোমোশন তৈরি করুন' : 'Create Promotion'}
        </button>
      </form>

      <div className="xl:col-span-2 bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
            {isBn ? `সক্রিয় ও নির্ধারিত কুপন (${coupons.length})` : `Active & Scheduled Coupons (${coupons.length})`}
          </h3>
        </div>
        {coupons.length === 0 ? (
          <p className="p-8 text-sm text-slate-500 text-center">
            {isBn ? 'এখনো কোনো কুপন তৈরি করা হয়নি।' : 'No coupons created yet.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {coupons.map((c) => {
              const active = c.status === 'Active';
              return (
                <div key={c.code} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-base text-slate-900 dark:text-slate-100">{c.code}</span>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${getStatusStyles(c.status)}`}>{statusLabel(c.status)}</span>
                      <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-sky-950/60 text-[#0b63ce] dark:text-sky-300 text-[10px] font-semibold">
                        {c.discountType === 'percent'
                          ? `${c.value}% ${isBn ? 'ছাড়' : 'OFF'}`
                          : c.discountType === 'shipping'
                          ? (isBn ? 'ফ্রি শিপিং' : 'Free Shipping')
                          : `${formatBDT(c.value)} ${isBn ? 'ছাড়' : 'OFF'}`}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {isBn
                        ? `সর্বনিম্ন খরচ ${formatBDT(c.minSpend)} · ব্যবহৃত ${c.usage || 0}${c.usageLimit ? ` / ${c.usageLimit}` : ''} বার`
                        : `Min spend ${formatBDT(c.minSpend)} · Used ${c.usage || 0}${c.usageLimit ? ` / ${c.usageLimit}` : ''} times`}
                      {c.expiresAt ? (isBn ? ` · মেয়াদ ${c.expiresAt}` : ` · Expires ${c.expiresAt}`) : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <ToggleSwitch
                      size="sm"
                      checked={active}
                      onChange={(val) => updateCoupon(c.code, { status: val ? 'Active' : 'Inactive' })}
                      label={isBn ? `কুপন ${c.code} পরিবর্তন` : `Toggle coupon ${c.code}`}
                    />
                    <button type="button" onClick={() => setDeleteCode(c.code)} aria-label={isBn ? `${c.code} মুছুন` : `Delete ${c.code}`} className="w-8 h-8 rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-600 flex items-center justify-center">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmCreate}
        variant="primary"
        title={isBn ? 'কুপন তৈরি করবেন?' : 'Create Coupon?'}
        message={isBn
          ? `প্রোমো কোড ${form.code.trim().toUpperCase()} সংরক্ষণ করবেন?`
          : `Save promo code ${form.code.trim().toUpperCase()}?`}
        confirmLabel={isBn ? 'তৈরি করুন' : 'Create'}
        onCancel={() => setConfirmCreate(false)}
        onConfirm={() => {
          addCoupon({
            ...form,
            value: Number(form.value),
            minSpend: Number(form.minSpend),
            usageLimit: Number(form.usageLimit) || 0,
          });
          setForm({ code: '', discountType: 'percent', value: 10, minSpend: 5000, usageLimit: 200, expiresAt: '2027-06-30' });
          setConfirmCreate(false);
        }}
      />

      <ConfirmDialog
        open={Boolean(deleteCode)}
        variant="danger"
        title={isBn ? 'কুপন মুছে ফেলবেন?' : 'Delete Coupon?'}
        message={isBn
          ? `প্রোমো কোড ${deleteCode} মুছে ফেলবেন? গ্রাহকরা এটি আর চেকআউটে ব্যবহার করতে পারবেন না।`
          : `Remove promo code ${deleteCode}? Customers will no longer be able to apply it at checkout.`}
        confirmLabel={isBn ? 'মুছে ফেলুন' : 'Delete'}
        onCancel={() => setDeleteCode(null)}
        onConfirm={() => {
          deleteCoupon(deleteCode);
          setDeleteCode(null);
        }}
      />
    </div>
  );
}
