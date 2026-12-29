import { useState, useMemo, useEffect } from 'react';
import {
  Eye,
  EyeOff,
  LayoutGrid,
  Award,
  Layers,
  Search,
  Plus,
  Pencil,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCcw,
  ShieldAlert,
  X,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { visibilityService } from '../../lib/visibilityService.js';
import ToggleSwitch from '../common/ToggleSwitch.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import BrandLogo from '../common/BrandLogo.jsx';
import CategoryIcon from '../common/CategoryIcon.jsx';

const SUB_TABS = [
  { id: 'overview', labelEn: 'Overview', labelBn: 'ওভারভিউ', icon: Eye },
  { id: 'categories', labelEn: 'Categories', labelBn: 'ক্যাটাগরি', icon: LayoutGrid },
  { id: 'brands', labelEn: 'Brands', labelBn: 'ব্র্যান্ড', icon: Award },
  { id: 'sections', labelEn: 'Homepage Sections', labelBn: 'হোমপেজ সেকশন', icon: Layers },
];

const ICON_OPTIONS = [
  'Smartphone',
  'Tablet',
  'Laptop',
  'Watch',
  'Camera',
  'BatteryCharging',
  'Headphones',
  'Tv',
  'AirVent',
  'Monitor',
];

export default function WebsiteControlCenter({ onNavigateProducts }) {
  const {
    allProducts,
    products,
    categories,
    brands,
    homepageSections,
    canManageVisibility,
    toggleCategoryActive,
    bulkSetCategoriesActive,
    updateCategory,
    reorderCategory,
    addCategory,
    deleteCategory,
    toggleBrandActive,
    bulkSetBrandsActive,
    updateBrand,
    reorderBrand,
    addBrand,
    deleteBrand,
    toggleSectionActive,
    updateSection,
    reorderSection,
    resetVisibilityDefaults,
  } = useStore();
  const { isBn, catName } = useLanguage();

  const [subTab, setSubTab] = useState('overview');
  const [confirmState, setConfirmState] = useState(null);

  // Category state
  const [catSearch, setCatSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [selectedCats, setSelectedCats] = useState([]);
  const [showAddCat, setShowAddCat] = useState(false);
  const [editingCat, setEditingCat] = useState(null);
  const [newCat, setNewCat] = useState({
    name: '',
    description: '',
    icon: 'Smartphone',
    image: '',
    bannerTitle: '',
    bannerSubtitle: '',
  });

  // Brand state
  const [brandSearch, setBrandSearch] = useState('');
  const [brandFilter, setBrandFilter] = useState('all');
  const [selectedBrands, setSelectedBrands] = useState([]);
  const [showAddBrand, setShowAddBrand] = useState(false);
  const [editingBrand, setEditingBrand] = useState(null);
  const [newBrand, setNewBrand] = useState({ name: '', origin: 'Global', tagline: '' });

  // Section state
  const [editingSection, setEditingSection] = useState(null);

  const anyModalOpen = Boolean(showAddCat || editingCat || showAddBrand || editingBrand || editingSection);
  useEffect(() => {
    if (!anyModalOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [anyModalOpen]);

  // Product counts per category and brand
  const catProductCountMap = useMemo(() => {
    const map = {};
    allProducts.forEach((p) => {
      map[p.category] = (map[p.category] || 0) + 1;
    });
    return map;
  }, [allProducts]);

  const brandProductCountMap = useMemo(() => {
    const map = {};
    allProducts.forEach((p) => {
      const key = (p.brand || '').trim().toLowerCase();
      if (key) map[key] = (map[key] || 0) + 1;
    });
    return map;
  }, [allProducts]);

  // Global overview stats
  const stats = useMemo(() => {
    const activeCats = categories.filter((c) => c.isActive !== false).length;
    const activeBr = brands.filter((b) => b.isActive !== false).length;
    const activeSecs = homepageSections.filter((s) => s.isActive !== false).length;
    let hiddenByProduct = 0;
    let hiddenByCategory = 0;
    let hiddenByBrand = 0;

    allProducts.forEach((p) => {
      const res = visibilityService.getProductVisibilityReason(p, categories, brands);
      if (!res.visible) {
        if (res.reasons.includes('product_disabled')) hiddenByProduct += 1;
        if (res.reasons.includes('category_disabled')) hiddenByCategory += 1;
        if (res.reasons.includes('brand_disabled')) hiddenByBrand += 1;
      }
    });

    return {
      activeCats,
      totalCats: categories.length,
      activeBr,
      totalBr: brands.length,
      activeSecs,
      totalSecs: homepageSections.length,
      visibleProducts: products.length,
      totalProducts: allProducts.length,
      hiddenProducts: allProducts.length - products.length,
      hiddenByProduct,
      hiddenByCategory,
      hiddenByBrand,
    };
  }, [allProducts, products, categories, brands, homepageSections]);

  // Filtered lists
  const filteredCategories = useMemo(() => {
    const q = catSearch.trim().toLowerCase();
    return categories.filter((c) => {
      if (catFilter === 'active' && c.isActive === false) return false;
      if (catFilter === 'inactive' && c.isActive !== false) return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.slug.toLowerCase().includes(q) ||
        catName(c.slug, c.name).toLowerCase().includes(q)
      );
    });
  }, [categories, catSearch, catFilter, catName]);

  const filteredBrands = useMemo(() => {
    const q = brandSearch.trim().toLowerCase();
    return brands.filter((b) => {
      if (brandFilter === 'active' && b.isActive === false) return false;
      if (brandFilter === 'inactive' && b.isActive !== false) return false;
      if (!q) return true;
      return (
        b.name.toLowerCase().includes(q) ||
        b.id.toLowerCase().includes(q) ||
        (b.origin || '').toLowerCase().includes(q)
      );
    });
  }, [brands, brandSearch, brandFilter]);

  const canReorderCategories = canManageVisibility && !catSearch.trim() && catFilter === 'all';
  const canReorderBrands = canManageVisibility && !brandSearch.trim() && brandFilter === 'all';

  const sortedSections = useMemo(
    () => [...homepageSections].sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99)),
    [homepageSections]
  );

  // Confirm-wrapped handlers
  const handleToggleCategory = (cat, nextActive) => {
    if (!canManageVisibility) return;
    if (nextActive) {
      toggleCategoryActive(cat.slug, true);
      return;
    }
    const affected = catProductCountMap[cat.slug] || 0;
    setConfirmState({
      title: isBn
        ? `"${catName(cat.slug, cat.name)}" ক্যাটাগরি নিষ্ক্রিয় করবেন?`
        : `Disable "${cat.name}" category?`,
      message: isBn
        ? `এই ক্যাটাগরি বন্ধ করলে এর ${affected}টি পণ্য হোমপেজ, নেভিগেশন, সার্চ, ফিল্টার ও রিসেলার পোর্টাল থেকে লুকিয়ে যাবে। কোনো ডেটা মুছে যাবে না—যেকোনো সময় পুনরায় চালু করতে পারবেন।`
        : `Disabling this category hides ${affected} product(s) from the storefront, navigation, mega menu, search, filters, and Reseller Portal. No data is deleted and you can re-enable anytime.`,
      confirmLabel: isBn ? 'হ্যাঁ, নিষ্ক্রিয় করুন' : 'Disable Category',
      variant: 'warning',
      onConfirm: () => {
        toggleCategoryActive(cat.slug, false);
        setConfirmState(null);
      },
    });
  };

  const handleDeleteCategory = (cat) => {
    if (!canManageVisibility) return;
    const affected = catProductCountMap[cat.slug] || 0;
    setConfirmState({
      title: isBn
        ? `"${catName(cat.slug, cat.name)}" ক্যাটাগরি মুছে ফেলবেন?`
        : `Delete "${cat.name}" category?`,
      message: isBn
        ? `ক্যাটাগরিটি তালিকা থেকে সরানো হবে। এর ${affected}টি পণ্য ডাটাবেসে সংরক্ষিত থাকবে তবে ক্যাটাগরি না থাকায় স্টোরফ্রন্টে দেখাবে না।`
        : `This removes the category entry. Its ${affected} product(s) remain preserved in Admin but will stay hidden from the storefront.`,
      confirmLabel: isBn ? 'মুছে ফেলুন' : 'Delete Category',
      variant: 'danger',
      onConfirm: () => {
        deleteCategory(cat.slug);
        setSelectedCats((prev) => prev.filter((s) => s !== cat.slug));
        setConfirmState(null);
      },
    });
  };

  const handleBulkCategories = (nextActive) => {
    if (!canManageVisibility || selectedCats.length === 0) return;
    if (nextActive) {
      bulkSetCategoriesActive(selectedCats, true);
      setSelectedCats([]);
      return;
    }
    const affected = selectedCats.reduce((sum, slug) => sum + (catProductCountMap[slug] || 0), 0);
    setConfirmState({
      title: isBn
        ? `${selectedCats.length}টি ক্যাটাগরি নিষ্ক্রিয় করবেন?`
        : `Disable ${selectedCats.length} selected categories?`,
      message: isBn
        ? `মোট ${affected}টি পণ্য ওয়েবসাইট ও রিসেলার পোর্টাল থেকে লুকিয়ে যাবে।`
        : `This will hide ${affected} associated product(s) across the storefront and Reseller Portal.`,
      confirmLabel: isBn ? 'সবগুলো নিষ্ক্রিয় করুন' : 'Disable Selected',
      variant: 'warning',
      onConfirm: () => {
        bulkSetCategoriesActive(selectedCats, false);
        setSelectedCats([]);
        setConfirmState(null);
      },
    });
  };

  const handleToggleBrand = (brand, nextActive) => {
    if (!canManageVisibility) return;
    if (nextActive) {
      toggleBrandActive(brand.id, true);
      return;
    }
    const affected = brandProductCountMap[brand.name.toLowerCase()] || 0;
    setConfirmState({
      title: isBn
        ? `"${brand.name}" ব্র্যান্ড নিষ্ক্রিয় করবেন?`
        : `Disable "${brand.name}" brand?`,
      message: isBn
        ? `এই ব্র্যান্ড বন্ধ করলে এর ${affected}টি পণ্য স্টোরফ্রন্ট, মেগা মেনু, সার্চ, ব্র্যান্ড সেকশন ও রিসেলার পোর্টাল থেকে লুকিয়ে যাবে। ডেটা অক্ষত থাকবে।`
        : `Disabling this brand hides ${affected} product(s) from the storefront, mega menu, search, brand showcase, and Reseller Portal. No data is deleted.`,
      confirmLabel: isBn ? 'হ্যাঁ, নিষ্ক্রিয় করুন' : 'Disable Brand',
      variant: 'warning',
      onConfirm: () => {
        toggleBrandActive(brand.id, false);
        setConfirmState(null);
      },
    });
  };

  const handleDeleteBrand = (brand) => {
    if (!canManageVisibility) return;
    const affected = brandProductCountMap[brand.name.toLowerCase()] || 0;
    setConfirmState({
      title: isBn ? `"${brand.name}" ব্র্যান্ড মুছে ফেলবেন?` : `Delete "${brand.name}" brand?`,
      message: isBn
        ? `ব্র্যান্ডটি ডিরেক্টরি থেকে সরানো হবে। এর ${affected}টি পণ্য ডাটাবেসে সংরক্ষিত থাকবে।`
        : `This removes the brand from the directory. Its ${affected} product(s) remain saved in the catalog.`,
      confirmLabel: isBn ? 'মুছে ফেলুন' : 'Delete Brand',
      variant: 'danger',
      onConfirm: () => {
        deleteBrand(brand.id);
        setSelectedBrands((prev) => prev.filter((id) => id !== brand.id));
        setConfirmState(null);
      },
    });
  };

  const handleBulkBrands = (nextActive) => {
    if (!canManageVisibility || selectedBrands.length === 0) return;
    if (nextActive) {
      bulkSetBrandsActive(selectedBrands, true);
      setSelectedBrands([]);
      return;
    }
    const idSet = new Set(selectedBrands);
    const affected = brands
      .filter((b) => idSet.has(b.id))
      .reduce((sum, b) => sum + (brandProductCountMap[b.name.toLowerCase()] || 0), 0);
    setConfirmState({
      title: isBn
        ? `${selectedBrands.length}টি ব্র্যান্ড নিষ্ক্রিয় করবেন?`
        : `Disable ${selectedBrands.length} selected brands?`,
      message: isBn
        ? `এই ব্র্যান্ডগুলোর ${affected}টি পণ্য স্টোরফ্রন্ট ও রিসেলার পোর্টাল থেকে লুকিয়ে যাবে।`
        : `This will hide ${affected} product(s) across the storefront and Reseller Portal.`,
      confirmLabel: isBn ? 'সবগুলো নিষ্ক্রিয় করুন' : 'Disable Selected',
      variant: 'warning',
      onConfirm: () => {
        bulkSetBrandsActive(selectedBrands, false);
        setSelectedBrands([]);
        setConfirmState(null);
      },
    });
  };

  const handleToggleSection = (sec, nextActive) => {
    if (!canManageVisibility) return;
    if (nextActive || !sec.critical) {
      toggleSectionActive(sec.id, nextActive);
      return;
    }
    setConfirmState({
      title: isBn
        ? `গুরুত্বপূর্ণ "${sec.nameBn}" সেকশন লুকাবেন?`
        : `Hide critical section "${sec.name}"?`,
      message: isBn
        ? 'এটি হোমপেজের একটি মূল সেকশন। নিষ্ক্রিয় করলে সাধারণ ভিজিটররা হোমপেজে এটি দেখতে পাবে না। আপনি পরে পুনরায় চালু করতে পারবেন।'
        : 'This is a primary homepage section. Disabling it removes it from the live storefront until you re-enable it.',
      confirmLabel: isBn ? 'সেকশন লুকান' : 'Hide Section',
      variant: 'warning',
      onConfirm: () => {
        toggleSectionActive(sec.id, false);
        setConfirmState(null);
      },
    });
  };

  const handleResetAll = () => {
    if (!canManageVisibility) return;
    setConfirmState({
      title: isBn ? 'সব ভিজিবিলিটি সেটিংস রিসেট করবেন?' : 'Restore default visibility settings?',
      message: isBn
        ? 'সকল ক্যাটাগরি, ব্র্যান্ড, হোমপেজ সেকশন এবং পণ্য পুনরায় সক্রিয় হবে ও ডিফল্ট অর্ডারে ফিরে যাবে।'
        : 'All categories, brands, homepage sections, and products will be re-enabled and restored to default order.',
      confirmLabel: isBn ? 'ডিফল্টে ফেরত যান' : 'Restore Defaults',
      variant: 'warning',
      onConfirm: () => {
        resetVisibilityDefaults();
        setSelectedCats([]);
        setSelectedBrands([]);
        setConfirmState(null);
      },
    });
  };

  const handleAddCategorySubmit = (e) => {
    e.preventDefault();
    if (!newCat.name.trim()) return;
    addCategory(newCat);
    setShowAddCat(false);
    setNewCat({
      name: '',
      description: '',
      icon: 'Smartphone',
      image: '',
      bannerTitle: '',
      bannerSubtitle: '',
    });
  };

  const handleEditCategorySubmit = (e) => {
    e.preventDefault();
    if (!editingCat) return;
    updateCategory(editingCat.slug, {
      name: editingCat.name,
      description: editingCat.description,
      icon: editingCat.icon,
      bannerTitle: editingCat.bannerTitle,
      bannerSubtitle: editingCat.bannerSubtitle,
    });
    setEditingCat(null);
  };

  const handleAddBrandSubmit = (e) => {
    e.preventDefault();
    if (!newBrand.name.trim()) return;
    addBrand(newBrand);
    setShowAddBrand(false);
    setNewBrand({ name: '', origin: 'Global', tagline: '' });
  };

  const handleEditBrandSubmit = (e) => {
    e.preventDefault();
    if (!editingBrand) return;
    updateBrand(editingBrand.id, {
      name: editingBrand.name,
      origin: editingBrand.origin,
      tagline: editingBrand.tagline,
    });
    setEditingBrand(null);
  };

  const handleEditSectionSubmit = (e) => {
    e.preventDefault();
    if (!editingSection) return;
    updateSection(editingSection.id, {
      customTitle: editingSection.customTitle || '',
      customTitleBn: editingSection.customTitleBn || '',
      displayOrder: Number(editingSection.displayOrder) || 1,
    });
    setEditingSection(null);
  };

  const toggleSelectAllCats = () => {
    const visibleSlugs = filteredCategories.map((c) => c.slug);
    const allSelected = visibleSlugs.length > 0 && visibleSlugs.every((s) => selectedCats.includes(s));
    setSelectedCats(allSelected ? [] : visibleSlugs);
  };

  const toggleSelectAllBrands = () => {
    const visibleIds = filteredBrands.map((b) => b.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedBrands.includes(id));
    setSelectedBrands(allSelected ? [] : visibleIds);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Header Banner */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">
            {isBn ? 'ওয়েবসাইট কন্ট্রোল সেন্টার' : 'Website Control Center'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            {isBn
              ? 'ক্যাটাগরি, ব্র্যান্ড, হোমপেজ সেকশন এবং পণ্যের বৈশ্বিক দৃশ্যমানতা এখান থেকে নিয়ন্ত্রণ করুন।'
              : 'Control global storefront visibility for categories, brands, homepage sections, and products.'}
          </p>
        </div>
        <button
          type="button"
          onClick={handleResetAll}
          disabled={!canManageVisibility}
          className="btn-premium-outline min-h-[40px] px-3.5 rounded-xl text-xs self-start sm:self-auto disabled:opacity-50"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          {isBn ? 'ডিফল্ট রিস্টোর' : 'Restore Defaults'}
        </button>
      </div>

      {/* Role Guard Banner */}
      {!canManageVisibility && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-900 dark:text-amber-200">
                {isBn ? 'অ্যাডমিন অনুমতি প্রয়োজন' : 'Admin permission required'}
              </p>
              <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                {isBn
                  ? 'আপনি বর্তমানে নন-অ্যাডমিন অ্যাকাউন্টে লগইন আছেন। ভিজিবিলিটি পরিবর্তন করতে অনুগ্রহ করে অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।'
                  : 'You are signed in as a non-admin role. Only administrators can modify website visibility rules.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Scrollable Sub-Tabs */}
      <div className="touch-scroll-x no-scrollbar flex items-center gap-2 pb-1">
        {SUB_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = subTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`inline-flex items-center gap-1.5 min-h-[40px] px-3.5 rounded-xl border text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                active
                  ? 'bg-[#0b63ce] border-[#0b63ce] dark:bg-sky-600 dark:border-sky-600 text-white'
                  : 'bg-white dark:bg-[#0e1625] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800/70'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{isBn ? tab.labelBn : tab.labelEn}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-Tab 1: Global Visibility Overview */}
      {subTab === 'overview' && (
        <div className="space-y-4 sm:space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <button
              type="button"
              onClick={() => setSubTab('categories')}
              className="text-left bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 hover:border-sky-400/70 dark:hover:border-sky-500/60 rounded-2xl p-4 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isBn ? 'সক্রিয় ক্যাটাগরি' : 'Active Categories'}
                </span>
                <LayoutGrid className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-2">
                {stats.activeCats}
                <span className="text-sm font-medium text-slate-400"> / {stats.totalCats}</span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('brands')}
              className="text-left bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 hover:border-sky-400/70 dark:hover:border-sky-500/60 rounded-2xl p-4 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isBn ? 'সক্রিয় ব্র্যান্ড' : 'Active Brands'}
                </span>
                <Award className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-2">
                {stats.activeBr}
                <span className="text-sm font-medium text-slate-400"> / {stats.totalBr}</span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => setSubTab('sections')}
              className="text-left bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 hover:border-sky-400/70 dark:hover:border-sky-500/60 rounded-2xl p-4 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isBn ? 'হোমপেজ সেকশন' : 'Homepage Sections'}
                </span>
                <Layers className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-2">
                {stats.activeSecs}
                <span className="text-sm font-medium text-slate-400"> / {stats.totalSecs}</span>
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigateProducts?.()}
              className="text-left bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 hover:border-sky-400/70 dark:hover:border-sky-500/60 rounded-2xl p-4 transition-colors"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {isBn ? 'দৃশ্যমান পণ্য' : 'Visible Products'}
                </span>
                <Eye className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              </div>
              <p className="text-2xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-2">
                {stats.visibleProducts}
                <span className="text-sm font-medium text-slate-400"> / {stats.totalProducts}</span>
              </p>
            </button>
          </div>

          {/* Hidden Products Breakdown */}
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                  {isBn ? 'লুকানো পণ্যের বিশ্লেষণ' : 'Global Visibility Breakdown'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {isBn
                    ? 'একটি পণ্য তখনই দেখাবে যখন পণ্য, তার ক্যাটাগরি ও ব্র্যান্ড তিনটিই সক্রিয় থাকবে।'
                    : 'A product is visible only when the product, its category, and its brand are all active.'}
                </p>
              </div>
              {stats.hiddenProducts === 0 ? (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 text-xs font-semibold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  {isBn ? 'সব পণ্য দৃশ্যমান' : 'All products live'}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 text-xs font-semibold">
                  <EyeOff className="w-3.5 h-3.5" />
                  {isBn ? `${stats.hiddenProducts}টি পণ্য লুকানো` : `${stats.hiddenProducts} product(s) hidden`}
                </span>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0a111f] p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBn ? 'পণ্য নিজেই বন্ধ' : 'Hidden by Product Status'}
                </p>
                <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                  {stats.hiddenByProduct}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0a111f] p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBn ? 'ক্যাটাগরি বন্ধ থাকায় লুকানো' : 'Hidden by Disabled Category'}
                </p>
                <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                  {stats.hiddenByCategory}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0a111f] p-3.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {isBn ? 'ব্র্যান্ড বন্ধ থাকায় লুকানো' : 'Hidden by Disabled Brand'}
                </p>
                <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1">
                  {stats.hiddenByBrand}
                </p>
              </div>
            </div>

            <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-[#0b63ce] dark:text-sky-400" />
              <p>
                {isBn
                  ? 'সব পরিবর্তন ডেটা লেভেলে ফিল্টার হয়—হোমপেজ, ক্যাটাগরি পেজ, মেগা মেনু, সার্চ রেজাল্ট, সরাসরি পণ্যের লিংক ও রিসেলার পোর্টালে তাৎক্ষণিকভাবে কার্যকর হয়। কোনো ডেটা মুছে ফেলা হয় না।'
                  : 'Visibility is enforced at the data layer across the homepage, category pages, mega menu, search results, direct product URLs, and the Reseller Portal. Disabling never deletes records.'}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 2: Category Visibility Management */}
      {subTab === 'categories' && (
        <div className="space-y-3.5">
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={catSearch}
                  onChange={(e) => setCatSearch(e.target.value)}
                  placeholder={isBn ? 'ক্যাটাগরি খুঁজুন...' : 'Search categories...'}
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                />
              </div>
              <select
                value={catFilter}
                onChange={(e) => setCatFilter(e.target.value)}
                aria-label="Filter categories by status"
                className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-800 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:border-[#0b63ce]"
              >
                <option value="all">{isBn ? 'সব অবস্থা' : 'All Status'}</option>
                <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
                <option value="inactive">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCat(true)}
              disabled={!canManageVisibility}
              className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs shrink-0 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {isBn ? 'ক্যাটাগরি যোগ করুন' : 'Add Category'}
            </button>
          </div>

          {selectedCats.length > 0 && (
            <div className="bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                {isBn ? `${selectedCats.length}টি নির্বাচিত` : `${selectedCats.length} selected`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkCategories(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  {isBn ? 'সক্রিয় করুন' : 'Enable Selected'}
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkCategories(false)}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  {isBn ? 'নিষ্ক্রিয় করুন' : 'Disable Selected'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCats([])}
                  className="px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                >
                  {isBn ? 'বাতিল' : 'Clear'}
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredCategories.map((cat) => {
                const active = cat.isActive !== false;
                const count = catProductCountMap[cat.slug] || 0;
                const checked = selectedCats.includes(cat.slug);
                return (
                  <div key={cat.slug} className={`p-4 space-y-3 ${!active ? 'bg-slate-50/70 dark:bg-slate-900/40' : ''}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedCats((prev) =>
                              checked ? prev.filter((s) => s !== cat.slug) : [...prev, cat.slug]
                            )
                          }
                          aria-label={`Select ${cat.name}`}
                          className="w-4 h-4 rounded accent-[#0b63ce] shrink-0"
                        />
                        <div className="w-11 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden shrink-0">
                          {cat.image ? (
                            <img src={cat.image} alt={cat.name} className="w-full h-full object-contain p-1" />
                          ) : (
                            <CategoryIcon name={cat.icon} className="w-5 h-5 text-[#0b63ce]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {catName(cat.slug, cat.name)}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-tabular">
                            {isBn ? `${count}টি পণ্য` : `${count} products`}
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={active}
                        disabled={!canManageVisibility}
                        onChange={(val) => handleToggleCategory(cat, val)}
                        label={`Toggle ${cat.name} visibility`}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Inactive'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!canReorderCategories || filteredCategories[0]?.slug === cat.slug}
                          onClick={() => reorderCategory(cat.slug, 'up')}
                          aria-label={`Move ${cat.name} up`}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canReorderCategories || filteredCategories[filteredCategories.length - 1]?.slug === cat.slug}
                          onClick={() => reorderCategory(cat.slug, 'down')}
                          aria-label={`Move ${cat.name} down`}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-35"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canManageVisibility}
                          onClick={() => setEditingCat({ ...cat })}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 disabled:opacity-40"
                        >
                          <Pencil className="w-3.5 h-3.5" /> {isBn ? 'সম্পাদনা' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          disabled={!canManageVisibility}
                          onClick={() => handleDeleteCategory(cat)}
                          aria-label={`Delete ${cat.name}`}
                          className="h-8 w-8 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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
                    <th className="pl-5 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={
                          filteredCategories.length > 0 &&
                          filteredCategories.every((c) => selectedCats.includes(c.slug))
                        }
                        onChange={toggleSelectAllCats}
                        aria-label="Select all categories"
                        className="w-4 h-4 rounded accent-[#0b63ce]"
                      />
                    </th>
                    <th className="px-3 py-3 font-semibold">{isBn ? 'ক্যাটাগরি' : 'Category'}</th>
                    <th className="px-4 py-3 font-semibold text-center">{isBn ? 'মোট পণ্য' : 'Products'}</th>
                    <th className="px-4 py-3 font-semibold text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="px-4 py-3 font-semibold text-center">{isBn ? 'দৃশ্যমানতা' : 'Toggle'}</th>
                    <th className="px-5 py-3 font-semibold text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredCategories.map((cat) => {
                    const active = cat.isActive !== false;
                    const count = catProductCountMap[cat.slug] || 0;
                    const checked = selectedCats.includes(cat.slug);
                    return (
                      <tr
                        key={cat.slug}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${!active ? 'bg-slate-50/50 dark:bg-slate-900/30' : ''}`}
                      >
                        <td className="pl-5 pr-2 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedCats((prev) =>
                                checked ? prev.filter((s) => s !== cat.slug) : [...prev, cat.slug]
                              )
                            }
                            aria-label={`Select ${cat.name}`}
                            className="w-4 h-4 rounded accent-[#0b63ce]"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-lg border border-slate-200 dark:border-slate-700 bg-white flex items-center justify-center overflow-hidden shrink-0">
                              {cat.image ? (
                                <img src={cat.image} alt={cat.name} className="w-full h-full object-contain p-1" />
                              ) : (
                                <CategoryIcon name={cat.icon} className="w-5 h-5 text-[#0b63ce]" />
                              )}
                            </div>
                            <div>
                              <p className="font-semibold text-slate-900 dark:text-slate-100">
                                {catName(cat.slug, cat.name)}
                              </p>
                              <p className="text-[11px] font-mono text-slate-400 dark:text-slate-500">/{cat.slug}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-center font-mono font-tabular font-semibold text-slate-700 dark:text-slate-300">
                          {count}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              active
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex justify-center">
                            <ToggleSwitch
                              checked={active}
                              disabled={!canManageVisibility}
                              onChange={(val) => handleToggleCategory(cat, val)}
                              label={`Toggle ${cat.name} visibility`}
                            />
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canReorderCategories || filteredCategories[0]?.slug === cat.slug}
                            onClick={() => reorderCategory(cat.slug, 'up')}
                            aria-label={`Move ${cat.name} up`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 disabled:opacity-35"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canReorderCategories || filteredCategories[filteredCategories.length - 1]?.slug === cat.slug}
                            onClick={() => reorderCategory(cat.slug, 'down')}
                            aria-label={`Move ${cat.name} down`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 disabled:opacity-35"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canManageVisibility}
                            onClick={() => setEditingCat({ ...cat })}
                            aria-label={`Edit ${cat.name}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 ml-1 disabled:opacity-40"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canManageVisibility}
                            onClick={() => handleDeleteCategory(cat)}
                            aria-label={`Delete ${cat.name}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 ml-1 disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredCategories.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        {isBn ? 'কোনো ক্যাটাগরি পাওয়া যায়নি।' : 'No matching categories found.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 3: Brand Visibility Management */}
      {subTab === 'brands' && (
        <div className="space-y-3.5">
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
              <div className="relative flex-1 sm:max-w-xs">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={brandSearch}
                  onChange={(e) => setBrandSearch(e.target.value)}
                  placeholder={isBn ? 'ব্র্যান্ড খুঁজুন...' : 'Search brands...'}
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-500"
                />
              </div>
              <select
                value={brandFilter}
                onChange={(e) => setBrandFilter(e.target.value)}
                aria-label="Filter brands by status"
                className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-800 dark:text-slate-200 text-xs font-semibold focus:outline-none focus:border-[#0b63ce]"
              >
                <option value="all">{isBn ? 'সব অবস্থা' : 'All Status'}</option>
                <option value="active">{isBn ? 'সক্রিয়' : 'Active'}</option>
                <option value="inactive">{isBn ? 'নিষ্ক্রিয়' : 'Inactive'}</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setShowAddBrand(true)}
              disabled={!canManageVisibility}
              className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs shrink-0 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              {isBn ? 'ব্র্যান্ড যোগ করুন' : 'Add Brand'}
            </button>
          </div>

          {selectedBrands.length > 0 && (
            <div className="bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-sky-900 dark:text-sky-200">
                {isBn ? `${selectedBrands.length}টি নির্বাচিত` : `${selectedBrands.length} selected`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleBulkBrands(true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                >
                  {isBn ? 'সক্রিয় করুন' : 'Enable Selected'}
                </button>
                <button
                  type="button"
                  onClick={() => handleBulkBrands(false)}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                >
                  {isBn ? 'নিষ্ক্রিয় করুন' : 'Disable Selected'}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedBrands([])}
                  className="px-2 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline"
                >
                  {isBn ? 'বাতিল' : 'Clear'}
                </button>
              </div>
            </div>
          )}

          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
            {/* Mobile Cards */}
            <div className="md:hidden divide-y divide-slate-100 dark:divide-slate-800">
              {filteredBrands.map((brand) => {
                const active = brand.isActive !== false;
                const count = brandProductCountMap[brand.name.toLowerCase()] || 0;
                const checked = selectedBrands.includes(brand.id);
                return (
                  <div key={brand.id} className={`p-4 space-y-3 ${!active ? 'bg-slate-50/70 dark:bg-slate-900/40' : ''}`}>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedBrands((prev) =>
                              checked ? prev.filter((id) => id !== brand.id) : [...prev, brand.id]
                            )
                          }
                          aria-label={`Select ${brand.name}`}
                          className="w-4 h-4 rounded accent-[#0b63ce] shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="h-6 flex items-center">
                            <BrandLogo brandId={brand.id} name={brand.name} className="h-5 w-auto max-w-[110px]" />
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-tabular mt-0.5 truncate">
                            {brand.origin} · {isBn ? `${count}টি পণ্য` : `${count} products`}
                          </p>
                        </div>
                      </div>
                      <ToggleSwitch
                        checked={active}
                        disabled={!canManageVisibility}
                        onChange={(val) => handleToggleBrand(brand, val)}
                        label={`Toggle ${brand.name} visibility`}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                          active
                            ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                            : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                      >
                        {active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Inactive'}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={!canReorderBrands || filteredBrands[0]?.id === brand.id}
                          onClick={() => reorderBrand(brand.id, 'up')}
                          aria-label={`Move ${brand.name} up`}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canReorderBrands || filteredBrands[filteredBrands.length - 1]?.id === brand.id}
                          onClick={() => reorderBrand(brand.id, 'down')}
                          aria-label={`Move ${brand.name} down`}
                          className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 flex items-center justify-center disabled:opacity-35"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={!canManageVisibility}
                          onClick={() => setEditingBrand({ ...brand })}
                          className="h-8 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1 disabled:opacity-40"
                        >
                          <Pencil className="w-3.5 h-3.5" /> {isBn ? 'সম্পাদনা' : 'Edit'}
                        </button>
                        <button
                          type="button"
                          disabled={!canManageVisibility}
                          onClick={() => handleDeleteBrand(brand)}
                          aria-label={`Delete ${brand.name}`}
                          className="h-8 w-8 rounded-lg border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/50 text-rose-600 dark:text-rose-400 flex items-center justify-center disabled:opacity-40"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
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
                    <th className="pl-5 pr-2 py-3 w-10">
                      <input
                        type="checkbox"
                        checked={
                          filteredBrands.length > 0 &&
                          filteredBrands.every((b) => selectedBrands.includes(b.id))
                        }
                        onChange={toggleSelectAllBrands}
                        aria-label="Select all brands"
                        className="w-4 h-4 rounded accent-[#0b63ce]"
                      />
                    </th>
                    <th className="px-3 py-3 font-semibold">{isBn ? 'ব্র্যান্ড ও লোগো' : 'Brand & Logo'}</th>
                    <th className="px-4 py-3 font-semibold">{isBn ? 'দেশ / তথ্য' : 'Origin'}</th>
                    <th className="px-4 py-3 font-semibold text-center">{isBn ? 'মোট পণ্য' : 'Products'}</th>
                    <th className="px-4 py-3 font-semibold text-center">{isBn ? 'অবস্থা' : 'Status'}</th>
                    <th className="px-4 py-3 font-semibold text-center">{isBn ? 'দৃশ্যমানতা' : 'Toggle'}</th>
                    <th className="px-5 py-3 font-semibold text-right">{isBn ? 'অ্যাকশন' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredBrands.map((brand) => {
                    const active = brand.isActive !== false;
                    const count = brandProductCountMap[brand.name.toLowerCase()] || 0;
                    const checked = selectedBrands.includes(brand.id);
                    return (
                      <tr
                        key={brand.id}
                        className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${!active ? 'bg-slate-50/50 dark:bg-slate-900/30' : ''}`}
                      >
                        <td className="pl-5 pr-2 py-3">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedBrands((prev) =>
                                checked ? prev.filter((id) => id !== brand.id) : [...prev, brand.id]
                              )
                            }
                            aria-label={`Select ${brand.name}`}
                            className="w-4 h-4 rounded accent-[#0b63ce]"
                          />
                        </td>
                        <td className="px-3 py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-24 h-8 flex items-center shrink-0">
                              <BrandLogo brandId={brand.id} name={brand.name} className="h-6 w-auto max-w-[96px]" />
                            </div>
                            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 hidden lg:inline">
                              {brand.name}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-600 dark:text-slate-400">{brand.origin || 'Global'}</td>
                        <td className="px-4 py-3 text-center font-mono font-tabular font-semibold text-slate-700 dark:text-slate-300">
                          {count}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-block px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                              active
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'নিষ্ক্রিয়' : 'Inactive'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center">
                          <div className="inline-flex justify-center">
                            <ToggleSwitch
                              checked={active}
                              disabled={!canManageVisibility}
                              onChange={(val) => handleToggleBrand(brand, val)}
                              label={`Toggle ${brand.name} visibility`}
                            />
                          </div>
                        </td>
                        <td className="px-5 py-3 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={!canReorderBrands || filteredBrands[0]?.id === brand.id}
                            onClick={() => reorderBrand(brand.id, 'up')}
                            aria-label={`Move ${brand.name} up`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 disabled:opacity-35"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canReorderBrands || filteredBrands[filteredBrands.length - 1]?.id === brand.id}
                            onClick={() => reorderBrand(brand.id, 'down')}
                            aria-label={`Move ${brand.name} down`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 disabled:opacity-35"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canManageVisibility}
                            onClick={() => setEditingBrand({ ...brand })}
                            aria-label={`Edit ${brand.name}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-[#0b63ce] dark:hover:text-sky-400 ml-1 disabled:opacity-40"
                          >
                            <Pencil className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            disabled={!canManageVisibility}
                            onClick={() => handleDeleteBrand(brand)}
                            aria-label={`Delete ${brand.name}`}
                            className="p-1.5 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 ml-1 disabled:opacity-40"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredBrands.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-5 py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                        {isBn ? 'কোনো ব্র্যান্ড পাওয়া যায়নি।' : 'No matching brands found.'}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Sub-Tab 4: Homepage Section Management */}
      {subTab === 'sections' && (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
          <div className="px-4 sm:px-5 py-3.5 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'হোমপেজ সেকশন ক্রম ও দৃশ্যমানতা' : 'Homepage Section Order & Visibility'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isBn
                  ? 'তীর বাটনে ক্লিক করে ক্রম পরিবর্তন করুন বা টগল দিয়ে যেকোনো সেকশন লুকান।'
                  : 'Reorder sections with arrows or toggle visibility immediately on the live homepage.'}
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {sortedSections.map((sec, idx) => {
              const active = sec.isActive !== false;
              return (
                <div
                  key={sec.id}
                  className={`p-3.5 sm:px-5 sm:py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                    !active ? 'bg-slate-50/70 dark:bg-slate-900/35' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span className="w-7 h-7 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-mono text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                      {idx + 1}
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {isBn ? sec.customTitleBn || sec.nameBn : sec.customTitle || sec.name}
                        </p>
                        {sec.critical && (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                            {isBn ? 'মূল সেকশন' : 'Core'}
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                            active
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                              : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {active ? (isBn ? 'সক্রিয়' : 'Active') : isBn ? 'লুকানো' : 'Hidden'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {isBn ? sec.descriptionBn : sec.description}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-1.5 sm:gap-2 shrink-0 pl-10 sm:pl-0">
                    <button
                      type="button"
                      disabled={!canManageVisibility || idx === 0}
                      onClick={() => reorderSection(sec.id, 'up')}
                      aria-label={`Move ${sec.name} up`}
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-600 dark:text-slate-300 flex items-center justify-center hover:border-[#0b63ce] disabled:opacity-35"
                    >
                      <ArrowUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canManageVisibility || idx === sortedSections.length - 1}
                      onClick={() => reorderSection(sec.id, 'down')}
                      aria-label={`Move ${sec.name} down`}
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-600 dark:text-slate-300 flex items-center justify-center hover:border-[#0b63ce] disabled:opacity-35"
                    >
                      <ArrowDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={!canManageVisibility}
                      onClick={() => setEditingSection({ ...sec })}
                      aria-label={`Edit ${sec.name}`}
                      className="w-8 h-8 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-600 dark:text-slate-300 flex items-center justify-center hover:text-[#0b63ce] disabled:opacity-35"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <div className="pl-1">
                      <ToggleSwitch
                        checked={active}
                        disabled={!canManageVisibility}
                        onChange={(val) => handleToggleSection(sec, val)}
                        label={`Toggle ${sec.name} visibility`}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Add Category Modal */}
      {showAddCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={() => setShowAddCat(false)}>
          <form
            onSubmit={handleAddCategorySubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'নতুন ক্যাটাগরি যোগ করুন' : 'Add New Category'}
              </h3>
              <button type="button" onClick={() => setShowAddCat(false)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ক্যাটাগরির নাম *' : 'Category Name *'}
                </label>
                <input
                  required
                  value={newCat.name}
                  onChange={(e) => setNewCat({ ...newCat, name: e.target.value })}
                  placeholder="e.g. Gaming Gear"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'আইকন' : 'Icon'}
                </label>
                <select
                  value={newCat.icon}
                  onChange={(e) => setNewCat({ ...newCat, icon: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                >
                  {ICON_OPTIONS.map((ic) => <option key={ic} value={ic}>{ic}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'বিবরণ' : 'Description'}
                </label>
                <input
                  value={newCat.description}
                  onChange={(e) => setNewCat({ ...newCat, description: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ছবির লিংক (ঐচ্ছিক)' : 'Image URL (optional)'}
                </label>
                <input
                  value={newCat.image}
                  onChange={(e) => setNewCat({ ...newCat, image: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddCat(false)} className="btn-premium-outline min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'যোগ করুন' : 'Create Category'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Category Modal */}
      {editingCat && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={() => setEditingCat(null)}>
          <form
            onSubmit={handleEditCategorySubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'ক্যাটাগরি সম্পাদনা' : 'Edit Category'}
              </h3>
              <button type="button" onClick={() => setEditingCat(null)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'নাম' : 'Category Name'}
                </label>
                <input
                  required
                  value={editingCat.name}
                  onChange={(e) => setEditingCat({ ...editingCat, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ব্যানার শিরোনাম' : 'Banner Title'}
                </label>
                <input
                  value={editingCat.bannerTitle || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, bannerTitle: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ব্যানার সাবটাইটেল' : 'Banner Subtitle'}
                </label>
                <input
                  value={editingCat.bannerSubtitle || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, bannerSubtitle: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'বিবরণ' : 'Description'}
                </label>
                <input
                  value={editingCat.description || ''}
                  onChange={(e) => setEditingCat({ ...editingCat, description: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingCat(null)} className="btn-premium-outline min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'সংরক্ষণ করুন' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Brand Modal */}
      {showAddBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={() => setShowAddBrand(false)}>
          <form
            onSubmit={handleAddBrandSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'নতুন ব্র্যান্ড যোগ করুন' : 'Add New Brand'}
              </h3>
              <button type="button" onClick={() => setShowAddBrand(false)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ব্র্যান্ডের নাম *' : 'Brand Name *'}
                </label>
                <input
                  required
                  value={newBrand.name}
                  onChange={(e) => setNewBrand({ ...newBrand, name: e.target.value })}
                  placeholder="e.g. Logitech"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'দেশ' : 'Origin'}
                </label>
                <input
                  value={newBrand.origin}
                  onChange={(e) => setNewBrand({ ...newBrand, origin: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ট্যাগলাইন' : 'Tagline'}
                </label>
                <input
                  value={newBrand.tagline}
                  onChange={(e) => setNewBrand({ ...newBrand, tagline: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowAddBrand(false)} className="btn-premium-outline min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'যোগ করুন' : 'Create Brand'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Brand Modal */}
      {editingBrand && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={() => setEditingBrand(null)}>
          <form
            onSubmit={handleEditBrandSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'ব্র্যান্ড সম্পাদনা' : 'Edit Brand'}
              </h3>
              <button type="button" onClick={() => setEditingBrand(null)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'নাম' : 'Brand Name'}
                </label>
                <input
                  required
                  value={editingBrand.name}
                  onChange={(e) => setEditingBrand({ ...editingBrand, name: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'দেশ' : 'Origin'}
                </label>
                <input
                  value={editingBrand.origin || ''}
                  onChange={(e) => setEditingBrand({ ...editingBrand, origin: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'ট্যাগলাইন' : 'Tagline'}
                </label>
                <input
                  value={editingBrand.tagline || ''}
                  onChange={(e) => setEditingBrand({ ...editingBrand, tagline: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingBrand(null)} className="btn-premium-outline min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'সংরক্ষণ করুন' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Edit Homepage Section Modal */}
      {editingSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={() => setEditingSection(null)}>
          <form
            onSubmit={handleEditSectionSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {isBn ? 'হোমপেজ সেকশন সম্পাদনা' : 'Edit Homepage Section'}
              </h3>
              <button type="button" onClick={() => setEditingSection(null)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'শিরোনাম (ইংরেজি)' : 'Custom Title (English)'}
                </label>
                <input
                  value={editingSection.customTitle ?? editingSection.name}
                  onChange={(e) => setEditingSection({ ...editingSection, customTitle: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'শিরোনাম (বাংলা)' : 'Custom Title (Bangla)'}
                </label>
                <input
                  value={editingSection.customTitleBn ?? editingSection.nameBn}
                  onChange={(e) => setEditingSection({ ...editingSection, customTitleBn: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 dark:text-slate-400 mb-1">
                  {isBn ? 'প্রদর্শনের ক্রম (Display Order)' : 'Display Order'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={editingSection.displayOrder}
                  onChange={(e) => setEditingSection({ ...editingSection, displayOrder: e.target.value })}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 text-sm font-mono focus:outline-none focus:border-[#0b63ce]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingSection(null)} className="btn-premium-outline min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'বাতিল' : 'Cancel'}
              </button>
              <button type="submit" className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs">
                {isBn ? 'সংরক্ষণ করুন' : 'Save Changes'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Dialog */}
      <ConfirmDialog
        open={Boolean(confirmState)}
        title={confirmState?.title || ''}
        message={confirmState?.message || ''}
        confirmLabel={confirmState?.confirmLabel || (isBn ? 'নিশ্চিত করুন' : 'Confirm')}
        cancelLabel={isBn ? 'বাতিল' : 'Cancel'}
        variant={confirmState?.variant || 'warning'}
        onConfirm={() => confirmState?.onConfirm?.()}
        onCancel={() => setConfirmState(null)}
      />
    </div>
  );
}
