import { useState, useEffect } from 'react';
import { Save, Wrench, Globe, Image as ImageIcon, Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { apiClient } from '../../lib/apiClient.js';
import ToggleSwitch from '../common/ToggleSwitch.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import ProductImageUploader from './ProductImageUploader.jsx';

export default function AdminContent({ maintenanceOnly = false }) {
  const { siteSettings, updateSiteSettings, backendReady, showToast } = useStore();
  const { isBn } = useLanguage();
  const [form, setForm] = useState(siteSettings);
  const [logoDraft, setLogoDraft] = useState(siteSettings?.logoUrl || '');
  const [slidesDraft, setSlidesDraft] = useState(() =>
    (siteSettings?.heroSlides || []).map((s, idx) => ({
      ...s,
      isActive: s.isActive !== false,
      displayOrder: s.displayOrder ?? idx,
    }))
  );
  const [newSlideTitle, setNewSlideTitle] = useState('');
  const [newSlideLink, setNewSlideLink] = useState('/shop');
  const [newSlideImage, setNewSlideImage] = useState([]);
  const [confirmState, setConfirmState] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setForm(siteSettings);
    setLogoDraft(siteSettings?.logoUrl || '');
    setSlidesDraft(
      (siteSettings?.heroSlides || []).map((s, idx) => ({
        ...s,
        isActive: s.isActive !== false,
        displayOrder: s.displayOrder ?? idx,
      }))
    );
  }, [siteSettings]);

  const inputCls =
    'w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm text-slate-900 dark:text-slate-100';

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

  if (maintenanceOnly) {
    return (
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-5 max-w-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Wrench className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'ওয়েবসাইট রক্ষণাবেক্ষণ মোড' : 'Website Maintenance Mode'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {isBn
                  ? 'সক্রিয় থাকলে সাধারণ ভিজিটররা রক্ষণাবেক্ষণ বার্তা দেখবেন, তবে অ্যাডমিনরা পূর্ণ অ্যাক্সেস পাবেন।'
                  : 'When enabled, regular visitors see the maintenance screen while Administrators keep full access.'}
              </p>
            </div>
          </div>
          <ToggleSwitch
            checked={Boolean(siteSettings.maintenanceMode)}
            onChange={(val) =>
              setConfirmState({
                title: val
                  ? isBn ? 'রক্ষণাবেক্ষণ মোড চালু করবেন?' : 'Enable Maintenance Mode?'
                  : isBn ? 'রক্ষণাবেক্ষণ মোড বন্ধ করবেন?' : 'Disable Maintenance Mode?',
                message: val
                  ? isBn ? 'সাধারণ ভিজিটররা সাময়িকভাবে স্টোরফ্রন্ট দেখতে পারবেন না।' : 'Public visitors will temporarily see the maintenance screen.'
                  : isBn ? 'স্টোরফ্রন্ট পুনরায় সবার জন্য উন্মুক্ত হবে।' : 'The storefront will immediately reopen to visitors.',
                variant: val ? 'warning' : 'primary',
                action: async () => updateSiteSettings({ maintenanceMode: val }),
              })
            }
            label="Toggle global maintenance mode"
          />
        </div>

        <div className="space-y-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {isBn ? 'রক্ষণাবেক্ষণ শিরোনাম' : 'Maintenance Title'}
            </label>
            <input value={form.maintenanceTitle || ''} onChange={(e) => setForm({ ...form, maintenanceTitle: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
              {isBn ? 'ভিজিটর বার্তা' : 'Visitor Announcement Message'}
            </label>
            <textarea rows={4} value={form.maintenanceMessage || ''} onChange={(e) => setForm({ ...form, maintenanceMessage: e.target.value })} className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm" />
          </div>
          <button
            type="button"
            onClick={() =>
              setConfirmState({
                title: isBn ? 'রক্ষণাবেক্ষণ বার্তা সংরক্ষণ করবেন?' : 'Save Maintenance Message?',
                message: isBn ? 'নতুন শিরোনাম ও বার্তা সংরক্ষিত হবে।' : 'Updated title and message will be saved.',
                variant: 'primary',
                action: async () =>
                  updateSiteSettings({
                    maintenanceTitle: form.maintenanceTitle,
                    maintenanceMessage: form.maintenanceMessage,
                  }),
              })
            }
            className="btn-premium-primary px-5 py-2.5 rounded-xl text-xs"
          >
            <Save className="w-4 h-4" /> {isBn ? 'বার্তা সংরক্ষণ করুন' : 'Save Maintenance Message'}
          </button>
        </div>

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

  const moveSlide = (idx, dir) => {
    const target = idx + dir;
    if (target < 0 || target >= slidesDraft.length) return;
    const copy = [...slidesDraft];
    const [moved] = copy.splice(idx, 1);
    copy.splice(target, 0, moved);
    setSlidesDraft(copy.map((s, i) => ({ ...s, displayOrder: i })));
  };

  const handleAddSlide = () => {
    if (newSlideImage.length === 0) {
      showToast(isBn ? 'প্রথমে একটি হিরো ইমেজ আপলোড করুন।' : 'Please upload a hero image first.', 'info');
      return;
    }
    const created = {
      id: `hero-${Date.now()}`,
      title: newSlideTitle.trim() || `Slide ${slidesDraft.length + 1}`,
      image: newSlideImage[0].url,
      ctaLink: newSlideLink.trim() || '/shop',
      backdrop: 'bg-slate-900',
      theme: 'dark',
      isActive: true,
      displayOrder: slidesDraft.length,
    };
    setSlidesDraft((prev) => [...prev, created]);
    setNewSlideTitle('');
    setNewSlideLink('/shop');
    setNewSlideImage([]);
  };

  const saveLogo = async () => {
    if (backendReady) {
      await apiClient.put('/api/admin/settings/branding', {
        value: { logoUrl: logoDraft, storeName: siteSettings?.storeName || 'TechVault' },
        isPublic: true,
      });
    }
    updateSiteSettings({ logoUrl: logoDraft });
  };

  const saveSlides = async () => {
    const normalized = slidesDraft.map((s, idx) => ({ ...s, displayOrder: idx }));
    if (backendReady) {
      await apiClient.put('/api/admin/settings/hero_slides', {
        value: normalized,
        isPublic: true,
      });
    }
    updateSiteSettings({ heroSlides: normalized });
  };

  return (
    <div className="space-y-5">
      {/* Website Logo Management */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
              {isBn ? 'ওয়েবসাইট লোগো ব্যবস্থাপনা' : 'Website Logo Management'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn
                ? 'এই লোগোটি ওয়েবসাইটের নেভবার ও ফুটারে প্রদর্শিত হবে। মুছে ফেললে ডিফল্ট TechVault লেখা দেখানো হবে।'
                : 'Displayed in the main Navbar/Header and Footer. Clear it to use the default TechVault wordmark.'}
            </p>
          </div>
          {logoDraft && (
            <button
              type="button"
              onClick={() => setLogoDraft('')}
              className="text-xs font-semibold text-rose-600 hover:underline"
            >
              {isBn ? 'ডিফল্ট লোগোতে ফিরুন' : 'Reset to Default'}
            </button>
          )}
        </div>

        <ProductImageUploader
          images={logoDraft ? [{ id: 'site-logo', url: logoDraft, isPrimary: true, altText: 'Website Logo' }] : []}
          onChange={(list) => setLogoDraft(list[0]?.url || '')}
          folder="logo"
          multiple={false}
          backendReady={backendReady}
          label={isBn ? 'লোগো ছবি আপলোড করুন' : 'Upload Website Logo'}
        />

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={() =>
              setConfirmState({
                title: isBn ? 'ওয়েবসাইট লোগো পরিবর্তন করবেন?' : 'Save Website Logo?',
                message: isBn
                  ? 'নতুন লোগোটি হেডার ও ফুটারে সাথে সাথে আপডেট হবে।'
                  : 'This logo change will apply immediately across Header and Footer.',
                variant: 'primary',
                action: saveLogo,
              })
            }
            className="btn-premium-primary px-5 py-2.5 rounded-xl text-xs"
          >
            <Save className="w-4 h-4" /> {isBn ? 'লোগো সংরক্ষণ করুন' : 'Save Website Logo'}
          </button>
        </div>
      </div>

      {/* Hero Section Image Management */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isBn ? 'হিরো সেকশন স্লাইড ব্যবস্থাপনা' : 'Hero Section Slide Management'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {isBn
                ? 'স্লাইড যোগ, প্রতিস্থাপন, মুছে ফেলা, ক্রম পরিবর্তন এবং সক্রিয়/নিষ্ক্রিয় করুন।'
                : 'Upload, replace, add, remove, reorder, and activate/deactivate homepage hero slides.'}
            </p>
          </div>
          <button
            type="button"
            onClick={() =>
              setConfirmState({
                title: isBn ? 'হিরো স্লাইড পরিবর্তন সংরক্ষণ করবেন?' : 'Save Hero Slides?',
                message: isBn
                  ? `মোট ${slidesDraft.length}টি স্লাইডের ক্রম ও অবস্থা হোমপেজে আপডেট করা হবে।`
                  : `Save ordering and visibility of ${slidesDraft.length} hero slide(s) to the storefront.`,
                variant: 'primary',
                action: saveSlides,
              })
            }
            className="btn-premium-primary px-4 py-2 rounded-xl text-xs"
          >
            <Save className="w-4 h-4" /> {isBn ? 'স্লাইড সংরক্ষণ করুন' : 'Save Slides'}
          </button>
        </div>

        {/* Add New Slide */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-[#0a111f] p-4 space-y-3">
          <p className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
            <Plus className="w-3.5 h-3.5 text-[#0b63ce]" />
            {isBn ? 'নতুন হিরো স্লাইড যোগ করুন' : 'Add New Hero Slide'}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              value={newSlideTitle}
              onChange={(e) => setNewSlideTitle(e.target.value)}
              placeholder={isBn ? 'স্লাইড শিরোনাম (Alt text)' : 'Slide title / alt text'}
              className={inputCls}
            />
            <input
              value={newSlideLink}
              onChange={(e) => setNewSlideLink(e.target.value)}
              placeholder={isBn ? 'লিংক (যেমন /shop)' : 'CTA link (e.g. /shop)'}
              className={inputCls}
            />
          </div>
          <ProductImageUploader
            images={newSlideImage}
            onChange={setNewSlideImage}
            folder="hero"
            multiple={false}
            backendReady={backendReady}
            label={isBn ? 'হিরো ব্যানার ছবি' : 'Hero Banner Image'}
          />
          <button type="button" onClick={handleAddSlide} className="btn-premium-outline px-4 py-2 rounded-lg text-xs">
            <Plus className="w-3.5 h-3.5" /> {isBn ? 'তালিকায় যোগ করুন' : 'Add Slide to List'}
          </button>
        </div>

        {/* Existing Slides List */}
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {slidesDraft.map((s, i) => (
            <div key={s.id || i} className="rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-50 dark:bg-[#0a111f] flex flex-col">
              <div className="relative">
                <img src={s.image || s.imageUrl} alt={s.title} className="w-full h-32 object-cover" />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-950/75 text-white text-[10px] font-bold">
                  #{i + 1}
                </span>
              </div>
              <div className="p-3 space-y-2.5 flex-1 flex flex-col justify-between">
                <div className="space-y-2">
                  <input
                    value={s.title || ''}
                    onChange={(e) =>
                      setSlidesDraft((prev) =>
                        prev.map((item, idx) => (idx === i ? { ...item, title: e.target.value } : item))
                      )
                    }
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs font-semibold"
                  />
                  <input
                    value={s.ctaLink || '/shop'}
                    onChange={(e) =>
                      setSlidesDraft((prev) =>
                        prev.map((item, idx) => (idx === i ? { ...item, ctaLink: e.target.value } : item))
                      )
                    }
                    className="w-full h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-[11px] font-mono text-slate-600 dark:text-slate-300"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  <ToggleSwitch
                    checked={s.isActive !== false}
                    onChange={(val) =>
                      setSlidesDraft((prev) =>
                        prev.map((item, idx) => (idx === i ? { ...item, isActive: val } : item))
                      )
                    }
                    label={isBn ? 'স্লাইড দৃশ্যমানতা' : 'Slide active toggle'}
                  />
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      disabled={i === 0}
                      onClick={() => moveSlide(i, -1)}
                      className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-30"
                      title={isBn ? 'উপরে নিন' : 'Move up'}
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={i === slidesDraft.length - 1}
                      onClick={() => moveSlide(i, 1)}
                      className="w-7 h-7 rounded border border-slate-200 dark:border-slate-700 flex items-center justify-center disabled:opacity-30"
                      title={isBn ? 'নিচে নিন' : 'Move down'}
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmState({
                          title: isBn ? 'হিরো স্লাইড মুছে ফেলবেন?' : 'Remove Hero Slide?',
                          message: isBn
                            ? `"${s.title}" তালিকা থেকে সরানো হবে।`
                            : `Remove "${s.title}" from hero slides list.`,
                          variant: 'danger',
                          action: async () =>
                            setSlidesDraft((prev) => prev.filter((_, idx) => idx !== i)),
                        })
                      }
                      className="w-7 h-7 rounded border border-rose-200 dark:border-rose-900 text-rose-600 flex items-center justify-center hover:bg-rose-50 dark:hover:bg-rose-950/50"
                      title={isBn ? 'মুছে ফেলুন' : 'Remove'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Storefront Content & Contact Details */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Globe className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
            {isBn ? 'স্টোরফ্রন্ট কন্টেন্ট ও যোগাযোগ তথ্য' : 'Storefront Content & Contact Details'}
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'হেডার ঘোষণা' : 'Header Announcement'}</label>
            <input value={form.announcement || ''} onChange={(e) => setForm({ ...form, announcement: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'প্রোমো ব্যানার লেখা' : 'Promo Banner Copy'}</label>
            <input value={form.promoBannerText || ''} onChange={(e) => setForm({ ...form, promoBannerText: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'ফুটার / শোরুম ঠিকানা' : 'Footer / Showroom Address'}</label>
            <input value={form.address || ''} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputCls} />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'সাপোর্ট ইমেইল' : 'Support Email'}</label>
            <input value={form.supportEmail || ''} onChange={(e) => setForm({ ...form, supportEmail: e.target.value })} className={inputCls} />
          </div>
        </div>
      </div>

      {/* Policies & FAQs */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
          {isBn ? 'স্টোর নীতিমালা ও FAQ' : 'Store Policies & FAQs'}
        </h3>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {[
            { key: 'terms', label: isBn ? 'শর্তাবলী' : 'Terms & Conditions' },
            { key: 'privacy', label: isBn ? 'গোপনীয়তা নীতি' : 'Privacy Policy' },
            { key: 'returns', label: isBn ? 'রিটার্ন ও রিফান্ড নীতি' : 'Return & Refund Policy' },
            { key: 'shipping', label: isBn ? 'শিপিং নীতি' : 'Shipping Policy' },
          ].map((p) => (
            <div key={p.key}>
              <label className="block text-xs font-semibold text-slate-500 mb-1">{p.label}</label>
              <textarea
                rows={3}
                value={form.policies?.[p.key] || ''}
                onChange={(e) => setForm({ ...form, policies: { ...(form.policies || {}), [p.key]: e.target.value } })}
                className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
              />
            </div>
          ))}
          <div className="lg:col-span-2">
            <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'সাধারণ প্রশ্নাবলী (FAQ)' : 'FAQ Content'}</label>
            <textarea
              rows={3}
              value={form.policies?.faq || ''}
              onChange={(e) => setForm({ ...form, policies: { ...(form.policies || {}), faq: e.target.value } })}
              className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={() =>
            setConfirmState({
              title: isBn ? 'ওয়েবসাইট কন্টেন্ট সংরক্ষণ করবেন?' : 'Save Website Content?',
              message: isBn
                ? 'যোগাযোগ তথ্য, ঘোষণা এবং নীতিমালার পরিবর্তনগুলো সংরক্ষিত হবে।'
                : 'Announcements, contact details, and policy updates will be saved.',
              variant: 'primary',
              action: async () =>
                updateSiteSettings({
                  announcement: form.announcement,
                  promoBannerText: form.promoBannerText,
                  address: form.address,
                  supportEmail: form.supportEmail,
                  policies: form.policies,
                }),
            })
          }
          className="btn-premium-primary px-5 py-2.5 rounded-xl text-xs"
        >
          <Save className="w-4 h-4" /> {isBn ? 'কন্টেন্ট সংরক্ষণ করুন' : 'Save Website Content'}
        </button>
      </div>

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
