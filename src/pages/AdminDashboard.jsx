import { useState, useMemo, useEffect } from 'react';
import { Link, useSearchParams, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  Store,
  Settings,
  ArrowLeft,
  Plus,
  Pencil,
  Trash2,
  X,
  Search,
  Menu,
  SlidersHorizontal,
  ShieldAlert,
  Truck,
  Star,
  Wallet,
  Tag,
  Globe,
  Wrench,
  BarChart3,
  Bell,
  History,
  User,
  ChevronDown,
  ChevronRight,
  LogOut,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { formatBDT } from '../lib/utils.js';
import { visibilityService } from '../lib/visibilityService.js';
import ToggleSwitch from '../components/common/ToggleSwitch.jsx';
import ConfirmDialog from '../components/common/ConfirmDialog.jsx';
import ProfileView from '../components/common/ProfileView.jsx';
import WebsiteControlCenter from '../components/admin/WebsiteControlCenter.jsx';
import AdminOverview from '../components/admin/AdminOverview.jsx';
import AdminOrders from '../components/admin/AdminOrders.jsx';
import AdminCustomers from '../components/admin/AdminCustomers.jsx';
import AdminResellers from '../components/admin/AdminResellers.jsx';
import AdminDelivery from '../components/admin/AdminDelivery.jsx';
import AdminReviews from '../components/admin/AdminReviews.jsx';
import AdminFinance from '../components/admin/AdminFinance.jsx';
import AdminCoupons from '../components/admin/AdminCoupons.jsx';
import AdminContent from '../components/admin/AdminContent.jsx';
import AdminSystem from '../components/admin/AdminSystem.jsx';
import ProductImageUploader from '../components/admin/ProductImageUploader.jsx';
import AdminInventoryPanel from '../components/admin/AdminInventoryPanel.jsx';
import HomepageSectionTagSelector, {
  extractSectionFlags,
  getEmptySectionFlags,
} from '../components/admin/HomepageSectionTagSelector.jsx';
import { apiClient } from '../lib/apiClient.js';

const PRODUCTS_PER_PAGE = 10;

const ADMIN_GROUPS = [
  {
    id: 'core',
    titleEn: 'Core',
    titleBn: 'মূল বিভাগ',
    items: [
      { id: 'overview', labelEn: 'Overview', labelBn: 'ওভারভিউ', icon: LayoutDashboard },
      { id: 'orders', labelEn: 'Orders & Tracking', labelBn: 'অর্ডার ও ট্র্যাকিং', icon: ShoppingBag },
      { id: 'delivery', labelEn: 'Delivery & Shipping', labelBn: 'ডেলিভারি ও শিপিং', icon: Truck },
    ],
  },
  {
    id: 'catalog',
    titleEn: 'Catalog & Control',
    titleBn: 'ক্যাটালগ ও কন্ট্রোল',
    items: [
      { id: 'products', labelEn: 'Products & Inventory', labelBn: 'পণ্য ও ইনভেন্টরি', icon: Package },
      { id: 'visibility', labelEn: 'Categories & Brands', labelBn: 'ক্যাটাগরি ও ব্র্যান্ড', icon: SlidersHorizontal },
      { id: 'reviews', labelEn: 'Reviews & Ratings', labelBn: 'রিভিউ ও রেটিং', icon: Star },
      { id: 'coupons', labelEn: 'Coupons & Promos', labelBn: 'কুপন ও অফার', icon: Tag },
    ],
  },
  {
    id: 'people',
    titleEn: 'Users & Finance',
    titleBn: 'ব্যবহারকারী ও অর্থ',
    items: [
      { id: 'customers', labelEn: 'Customers', labelBn: 'কাস্টমার', icon: Users },
      { id: 'resellers', labelEn: 'Resellers', labelBn: 'রিসেলার', icon: Store },
      { id: 'finance', labelEn: 'Payments & Finance', labelBn: 'পেমেন্ট ও ফাইন্যান্স', icon: Wallet },
    ],
  },
  {
    id: 'website',
    titleEn: 'Website & System',
    titleBn: 'ওয়েবসাইট ও সিস্টেম',
    items: [
      { id: 'content', labelEn: 'Website Content', labelBn: 'ওয়েবসাইট কনটেন্ট', icon: Globe },
      { id: 'maintenance', labelEn: 'Maintenance Mode', labelBn: 'মেইনটেন্যান্স মোড', icon: Wrench },
      { id: 'analytics', labelEn: 'Analytics & Reports', labelBn: 'এনালিটিক্স রিপোর্ট', icon: BarChart3 },
      { id: 'notifications', labelEn: 'Notifications', labelBn: 'নোটিফিকেশন', icon: Bell },
      { id: 'logs', labelEn: 'Activity Logs', labelBn: 'অ্যাক্টিভিটি লগ', icon: History },
      { id: 'settings', labelEn: 'Admin Settings', labelBn: 'অ্যাডমিন সেটিংস', icon: Settings },
      { id: 'profile', labelEn: 'My Profile', labelBn: 'আমার প্রোফাইল', icon: User },
    ],
  },
];

const FLAT_NAV = ADMIN_GROUPS.flatMap((g) => g.items);

export default function AdminDashboard() {
  const {
    user,
    allProducts,
    categories,
    brands,
    orders,
    notifications,
    activityLogs,
    siteSettings,
    backendReady,
    canManageVisibility,
    updateUserProfile,
    uploadProfileMedia,
    removeProfileMedia,
    logout,
    addProduct,
    updateProduct,
    deleteProduct,
    toggleProductActive,
    bulkSetProductsActive,
    showToast,
  } = useStore();
  const { t, catName, isBn } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const handleSignOut = async () => {
    setDrawerOpen(false);
    await logout();
    navigate('/login', { replace: true });
  };
  const activeTab = searchParams.get('tab') || 'overview';

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navSearch, setNavSearch] = useState('');
  const [openGroups, setOpenGroups] = useState({ core: true, catalog: true, people: true, website: true });

  const [prodSearch, setProdSearch] = useState('');
  const [prodVisFilter, setProdVisFilter] = useState('all');
  const [prodPage, setProdPage] = useState(1);
  const [remotePageData, setRemotePageData] = useState(null);
  const [remoteLoading, setRemoteLoading] = useState(false);
  const [lowStockThreshold, setLowStockThreshold] = useState(10);
  const [prodRefreshTick, setProdRefreshTick] = useState(0);
  const [selectedProdIds, setSelectedProdIds] = useState([]);
  const [editingProduct, setEditingProduct] = useState(null);
  const [editingOriginalStock, setEditingOriginalStock] = useState(null);
  const [editImages, setEditImages] = useState([]);
  const [editOriginalImages, setEditOriginalImages] = useState([]);
  const [deleteProdTarget, setDeleteProdTarget] = useState(null);
  const [pendingProdAction, setPendingProdAction] = useState(null);
  const [prodActionBusy, setProdActionBusy] = useState(false);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newProdImages, setNewProdImages] = useState([]);
  const [newProd, setNewProd] = useState({
    name: '',
    brand: 'Apple',
    category: 'phones',
    subcategory: 'Apple iPhone',
    price: '',
    originalPrice: '',
    resellerPrice: '',
    stock: '15',
    badge: '',
    description: '',
    ...getEmptySectionFlags(),
  });

  useEffect(() => {
    if (!drawerOpen && !editingProduct) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [drawerOpen, editingProduct]);

  const selectTab = (tabId) => {
    setSearchParams({ tab: tabId });
    setDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const filteredGroups = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    if (!q) return ADMIN_GROUPS;
    return ADMIN_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (it) => it.labelEn.toLowerCase().includes(q) || it.labelBn.includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [navSearch]);

  const filteredProducts = useMemo(() => {
    const q = prodSearch.trim().toLowerCase();
    return allProducts.filter((p) => {
      const vis = visibilityService.getProductVisibilityReason(p, categories, brands);
      if (prodVisFilter === 'visible' && !vis.visible) return false;
      if (prodVisFilter === 'hidden' && vis.visible) return false;
      if (prodVisFilter === 'in_stock' && Number(p.stock) <= 0) return false;
      if (prodVisFilter === 'low' && !(Number(p.stock) > 0 && Number(p.stock) <= lowStockThreshold)) return false;
      if (prodVisFilter === 'out' && Number(p.stock) > 0) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q) ||
        (p.category || '').toLowerCase().includes(q) ||
        (p.sku || '').toLowerCase().includes(q)
      );
    });
  }, [allProducts, categories, brands, prodSearch, prodVisFilter, lowStockThreshold]);

  // Reset pagination to page 1 whenever search or filter changes
  useEffect(() => {
    setProdPage(1);
  }, [prodSearch, prodVisFilter]);

  // Server-side pagination via Supabase backend when migrated
  useEffect(() => {
    if (!backendReady || activeTab !== 'products') {
      setRemotePageData(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setRemoteLoading(true);
      try {
        const params = new URLSearchParams({
          page: String(prodPage),
          pageSize: String(PRODUCTS_PER_PAGE),
          filter: prodVisFilter,
        });
        if (prodSearch.trim()) params.set('search', prodSearch.trim());
        const [res, cfgRes] = await Promise.all([
          apiClient.get(`/api/admin/products?${params.toString()}`),
          apiClient.get('/api/admin/inventory/config').catch(() => null),
        ]);
        if (!cancelled && cfgRes?.ok && cfgRes.config?.lowStockThreshold) {
          setLowStockThreshold(Number(cfgRes.config.lowStockThreshold));
        }
        if (!cancelled && res?.ok && Array.isArray(res.items)) {
          setRemotePageData({
            items: res.items,
            total: Number(res.total || 0),
            totalPages: Math.max(1, Number(res.totalPages || 1)),
            page: Number(res.page || prodPage),
          });
        }
      } catch {
        if (!cancelled) setRemotePageData(null);
      } finally {
        if (!cancelled) setRemoteLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [backendReady, activeTab, prodPage, prodSearch, prodVisFilter, prodRefreshTick]);

  const totalProdCount = remotePageData ? remotePageData.total : filteredProducts.length;
  const totalProdPages = remotePageData
    ? remotePageData.totalPages
    : Math.max(1, Math.ceil(filteredProducts.length / PRODUCTS_PER_PAGE));
  const safeProdPage = Math.min(prodPage, totalProdPages);
  const pagedProducts = remotePageData
    ? remotePageData.items
    : filteredProducts.slice((safeProdPage - 1) * PRODUCTS_PER_PAGE, safeProdPage * PRODUCTS_PER_PAGE);

  const openEditProduct = async (product) => {
    setEditingProduct({ ...product, ...extractSectionFlags(product) });
    setEditingOriginalStock(Number(product.stock ?? 0));
    const seedImgs = Array.isArray(product.images) && product.images.length > 0
      ? product.images.map((im, i) => ({
          id: im.id || `img-${i}`,
          url: im.image_url || im.url,
          provider: im.provider || 'supabase',
          publicId: im.public_id || im.publicId || '',
          altText: im.alt_text || im.altText || product.name,
          isPrimary: Boolean(im.is_primary ?? im.isPrimary ?? i === 0),
        }))
      : product.image
        ? [{ id: `main-${product.id}`, url: product.image, provider: 'external', publicId: '', altText: product.name, isPrimary: true }]
        : [];
    setEditImages(seedImgs);
    setEditOriginalImages(seedImgs);
    if (backendReady && product.id) {
      try {
        const res = await apiClient.get(`/api/admin/products/${product.id}/images`);
        if (res?.ok && Array.isArray(res.images)) {
          const loaded = res.images.map((im, i) => ({
            id: im.id,
            url: im.image_url,
            provider: im.provider || 'supabase',
            publicId: im.public_id || '',
            altText: im.alt_text || product.name,
            isPrimary: Boolean(im.is_primary ?? i === 0),
          }));
          setEditImages(loaded);
          setEditOriginalImages(loaded);
        }
      } catch {
        // Keep seeded preview images
      }
    }
  };

  const executePendingProdAction = async () => {
    if (!pendingProdAction) return;
    setProdActionBusy(true);
    try {
      await pendingProdAction.action();
    } catch (err) {
      showToast?.(err?.message || 'Failed to save product.', 'info');
    } finally {
      setProdActionBusy(false);
      setPendingProdAction(null);
    }
  };

  const activeNavMeta = FLAT_NAV.find((n) => n.id === activeTab) || FLAT_NAV[0];
  const activeGroup = ADMIN_GROUPS.find((g) => g.items.some((i) => i.id === activeTab));

  const renderVisibilityBadge = (product) => {
    const { visible, reasons } = visibilityService.getProductVisibilityReason(product, categories, brands);
    if (visible) {
      return (
        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
          {isBn ? 'দৃশ্যমান' : 'Visible'}
        </span>
      );
    }
    const labels = reasons.map((r) => {
      if (r === 'product_disabled') return isBn ? 'পণ্য বন্ধ' : 'Product Off';
      if (r === 'category_disabled') return isBn ? 'ক্যাটাগরি বন্ধ' : 'Cat Off';
      return isBn ? 'ব্র্যান্ড বন্ধ' : 'Brand Off';
    });
    return (
      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
        {isBn ? `লুকানো (${labels.join(', ')})` : `Hidden (${labels.join(', ')})`}
      </span>
    );
  };

  const renderSidebarContent = () => (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={navSearch}
          onChange={(e) => setNavSearch(e.target.value)}
          placeholder={isBn ? 'মেনু খুঁজুন...' : 'Search modules...'}
          className="w-full h-9 pl-8 pr-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0b63ce]"
        />
      </div>

      {filteredGroups.map((group) => {
        const isOpen = navSearch.trim() ? true : openGroups[group.id] !== false;
        return (
          <div key={group.id} className="space-y-1">
            <button
              type="button"
              onClick={() => setOpenGroups((prev) => ({ ...prev, [group.id]: !isOpen }))}
              className="w-full flex items-center justify-between px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
            >
              <span>{isBn ? group.titleBn : group.titleEn}</span>
              {isOpen ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
            </button>
            {isOpen && (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => selectTab(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-xs font-medium transition-colors text-left ${
                        isActive
                          ? 'bg-slate-900 dark:bg-sky-600 text-white font-semibold'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{isBn ? item.labelBn : item.labelEn}</span>
                      </span>
                      {item.id === 'notifications' && unreadNotifs > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                          {unreadNotifs}
                        </span>
                      )}
                      {item.id === 'maintenance' && siteSettings?.maintenanceMode && (
                        <span className="w-2 h-2 rounded-full bg-amber-400 shrink-0" title="Maintenance active" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}

      <div className="pt-3 mt-3 border-t border-slate-200 dark:border-slate-800">
        <button
          type="button"
          onClick={handleSignOut}
          className="w-full min-h-[42px] flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 transition-colors text-left"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{t('cust.logout')}</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-[calc(100vh-140px)] bg-[#f5f6f8] dark:bg-[#060b14] overflow-x-clip transition-colors">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-4 py-4 sm:py-6">
        {/* Top Bar with Breadcrumbs */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 sm:mb-5">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-0.5">
                <Link to="/" className="hover:text-[#0b63ce] dark:hover:text-sky-400 inline-flex items-center gap-1">
                  <ArrowLeft className="w-3 h-3" /> {isBn ? 'স্টোরফ্রন্ট' : 'Storefront'}
                </Link>
                <span>/</span>
                <span>{isBn ? activeGroup?.titleBn : activeGroup?.titleEn}</span>
                <span>/</span>
                <span className="text-slate-900 dark:text-slate-100 font-semibold">
                  {isBn ? activeNavMeta.labelBn : activeNavMeta.labelEn}
                </span>
              </div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight truncate">
                {isBn ? activeNavMeta.labelBn : activeNavMeta.labelEn}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden h-10 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <Menu className="w-4 h-4" />
              <span>{t('nav.menu')}</span>
            </button>
          </div>
          {siteSettings?.maintenanceMode && (
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => selectTab('maintenance')}
                className="px-3 py-1.5 rounded-lg bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 text-xs font-bold border border-amber-300 dark:border-amber-800"
              >
                Maintenance Active
              </button>
            </div>
          )}
        </div>

        {/* Mobile Quick Pill Nav */}
        <nav className="lg:hidden touch-scroll-x no-scrollbar flex items-center gap-2 pb-3 mb-4 -mx-3 px-3 sm:-mx-4 sm:px-4">
          {FLAT_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectTab(item.id)}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-full border text-xs font-semibold whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-slate-900 border-slate-900 dark:bg-sky-600 dark:border-sky-600 text-white'
                    : 'bg-white dark:bg-[#0e1625] border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{isBn ? item.labelBn : item.labelEn}</span>
              </button>
            );
          })}
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-[248px_1fr] gap-5 items-start">
          {/* Desktop Collapsible Grouped Sidebar */}
          <aside className="hidden lg:block bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-3 sticky top-24 max-h-[calc(100vh-120px)] overflow-y-auto">
            {renderSidebarContent()}
          </aside>

          <main className="min-w-0 space-y-5">
            {!canManageVisibility && activeTab !== 'profile' && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <p className="text-xs text-amber-900 dark:text-amber-200">
                    {isBn
                      ? 'শুধুমাত্র দেখার মোড: পণ্য, দৃশ্যমানতা বা সেটিংস পরিবর্তনের জন্য অনুমোদিত অ্যাডমিন অ্যাকাউন্ট দিয়ে সাইন ইন করুন।'
                      : 'Read-only view: sign in with an authorized Admin account to modify products, visibility, or system settings.'}
                  </p>
                </div>
                <Link to="/login" className="btn-premium-primary min-h-[34px] px-3 rounded-xl text-xs shrink-0 inline-flex items-center justify-center">
                  {isBn ? 'অ্যাডমিন সাইন ইন' : 'Admin Sign In'}
                </Link>
              </div>
            )}

            {activeTab === 'overview' && <AdminOverview onNavigate={selectTab} />}
            {activeTab === 'orders' && <AdminOrders />}
            {activeTab === 'delivery' && <AdminDelivery />}
            {activeTab === 'visibility' && <WebsiteControlCenter onNavigateProducts={() => selectTab('products')} />}
            {activeTab === 'reviews' && <AdminReviews />}
            {activeTab === 'coupons' && <AdminCoupons />}
            {activeTab === 'customers' && <AdminCustomers />}
            {activeTab === 'resellers' && <AdminResellers />}
            {activeTab === 'finance' && <AdminFinance />}
            {activeTab === 'content' && <AdminContent />}
            {activeTab === 'maintenance' && <AdminContent maintenanceOnly />}
            {activeTab === 'analytics' && <AdminSystem mode="analytics" />}
            {activeTab === 'notifications' && <AdminSystem mode="notifications" />}
            {activeTab === 'logs' && <AdminSystem mode="logs" />}
            {activeTab === 'settings' && <AdminSystem mode="settings" />}

            {activeTab === 'profile' && user && (
              <ProfileView
                user={user}
                roleLabel={
                  user.role === 'admin'
                    ? (isBn ? 'সুপার অ্যাডমিনিস্ট্রেটর' : 'Super Administrator')
                    : user.role
                }
                badgeText={isBn ? 'পূর্ণ প্ল্যাটফর্ম নিয়ন্ত্রণ' : 'Full Platform Control'}
                onSave={updateUserProfile}
                onUploadMedia={uploadProfileMedia}
                onRemoveMedia={removeProfileMedia}
                isBn={isBn}
                stats={[
                  { label: isBn ? 'মোট পণ্য' : 'Managed Products', value: allProducts.length },
                  { label: isBn ? 'মোট অর্ডার' : 'Total Orders', value: orders.length },
                  { label: isBn ? 'অপঠিত নোটিফিকেশন' : 'Unread Alerts', value: unreadNotifs, color: 'text-amber-600' },
                  { label: isBn ? 'লগকৃত কার্যক্রম' : 'Logged Actions', value: activityLogs.length, color: 'text-[#0b63ce] dark:text-sky-400' },
                ]}
              >
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 space-y-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {isBn ? 'সাম্প্রতিক অ্যাডমিন কার্যক্রম' : 'Recent Admin Activities'}
                  </h3>
                  {activityLogs.slice(0, 5).map((l) => (
                    <div key={l.id} className="text-xs py-1.5 border-b border-slate-100 dark:border-slate-800 last:border-0 flex justify-between gap-2">
                      <span><strong>{l.action}</strong> — {l.target}</span>
                      <span className="font-mono text-slate-400 shrink-0">{l.timestamp}</span>
                    </div>
                  ))}
                  {activityLogs.length === 0 && (
                    <p className="text-xs text-slate-400">
                      {isBn ? 'এখনো কোনো কার্যক্রম লগ নেই।' : 'No admin activities recorded yet.'}
                    </p>
                  )}
                </div>
              </ProfileView>
            )}

            {activeTab === 'products' && (
              <div className="space-y-4">
                {backendReady && (
                  <AdminInventoryPanel
                    isBn={isBn}
                    onInventoryChanged={() => setProdRefreshTick((t) => t + 1)}
                  />
                )}
                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex flex-col sm:flex-row gap-2.5 flex-1">
                    <div className="relative flex-1 sm:max-w-sm">
                      <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                      <input
                        type="search"
                        value={prodSearch}
                        onChange={(e) => setProdSearch(e.target.value)}
                        placeholder={isBn ? 'পণ্য, ব্র্যান্ড বা SKU খুঁজুন...' : 'Filter by product, brand, SKU...'}
                        className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm"
                      />
                    </div>
                    <select
                      value={prodVisFilter}
                      onChange={(e) => setProdVisFilter(e.target.value)}
                      className="h-10 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs font-semibold"
                    >
                      <option value="all">{isBn ? `সকল পণ্য (${totalProdCount})` : `All Products (${totalProdCount})`}</option>
                      <option value="in_stock">{isBn ? 'স্টকে আছে' : 'In Stock'}</option>
                      <option value="visible">{isBn ? 'দৃশ্যমান' : 'Visible'}</option>
                      <option value="hidden">{isBn ? 'লুকানো' : 'Hidden'}</option>
                      <option value="low">{isBn ? `কম স্টক (≤${lowStockThreshold})` : `Low Stock (≤${lowStockThreshold})`}</option>
                      <option value="out">{isBn ? 'স্টক শেষ' : 'Out of Stock'}</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    disabled={!canManageVisibility}
                    onClick={() => setShowAddForm(true)}
                    className="btn-premium-primary min-h-[40px] px-4 rounded-xl text-xs disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4" /> {t('admin.addProduct')}
                  </button>
                </div>

                {selectedProdIds.length > 0 && (
                  <div className="bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 rounded-xl px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold">
                      {isBn ? `${selectedProdIds.length}টি নির্বাচিত` : `${selectedProdIds.length} selected`}
                    </span>
                    <div className="flex gap-2">
                      <button type="button" onClick={() => { bulkSetProductsActive(selectedProdIds, true); setSelectedProdIds([]); }} className="px-3 py-1 rounded-lg bg-emerald-600 text-white font-semibold">{isBn ? 'সক্রিয় করুন' : 'Enable'}</button>
                      <button type="button" onClick={() => { bulkSetProductsActive(selectedProdIds, false); setSelectedProdIds([]); }} className="px-3 py-1 rounded-lg bg-amber-600 text-white font-semibold">{isBn ? 'লুকান' : 'Hide'}</button>
                      <button type="button" onClick={() => setSelectedProdIds([])} className="px-2 py-1">{isBn ? 'বাতিল' : 'Clear'}</button>
                    </div>
                  </div>
                )}

                {showAddForm && (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const primaryImg = newProdImages.find((im) => im.isPrimary) || newProdImages[0] || null;
                      setPendingProdAction({
                        title: isBn ? 'নতুন পণ্য যোগ করবেন?' : 'Add New Product?',
                        message: isBn
                          ? `"${newProd.name}" (মূল্য: ৳${newProd.price}, স্টক: ${newProd.stock}) ক্যাটালগে সংরক্ষণ করা হবে।`
                          : `Save "${newProd.name}" (Price: ৳${newProd.price}, Stock: ${newProd.stock}) to catalog?`,
                        variant: 'primary',
                        action: async () => {
                          if (backendReady) {
                            const res = await apiClient.post('/api/admin/products', {
                              ...newProd,
                              price: Number(newProd.price),
                              originalPrice: Number(newProd.originalPrice || newProd.price),
                              resellerPrice: Number(newProd.resellerPrice || Math.round(Number(newProd.price) * 0.9)),
                              stock: Number(newProd.stock || 0),
                              image: primaryImg?.url || '',
                              images: newProdImages,
                            });
                            if (!res?.ok || !res.product?.id) {
                              throw new Error(res?.error || 'Failed to create product in database.');
                            }
                            addProduct(res.product, { authoritative: true });
                            setProdPage(1);
                            setProdRefreshTick((tick) => tick + 1);
                          } else {
                            addProduct({
                              ...newProd,
                              image: primaryImg?.url || '',
                              images: newProdImages,
                            });
                          }
                          setShowAddForm(false);
                          setNewProdImages([]);
                          setNewProd({
                            name: '',
                            brand: 'Apple',
                            category: 'phones',
                            subcategory: 'Apple iPhone',
                            price: '',
                            originalPrice: '',
                            resellerPrice: '',
                            stock: '15',
                            badge: '',
                            description: '',
                            ...getEmptySectionFlags(),
                          });
                        },
                      });
                    }}
                    className="bg-white dark:bg-[#0e1625] border border-blue-200 dark:border-sky-800 rounded-2xl p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-base font-bold">{isBn ? 'নতুন পণ্য যোগ করুন' : 'Add New Product'}</h2>
                      <button type="button" onClick={() => setShowAddForm(false)} className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-4 h-4" /></button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      <input required placeholder={isBn ? 'পণ্যের নাম *' : 'Product Name *'} value={newProd.name} onChange={(e) => setNewProd({ ...newProd, name: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm" />
                      <select value={newProd.brand} onChange={(e) => setNewProd({ ...newProd, brand: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm">
                        {brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
                      </select>
                      <select value={newProd.category} onChange={(e) => setNewProd({ ...newProd, category: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm">
                        {categories.map((c) => <option key={c.slug} value={c.slug}>{catName(c.slug, c.name)}</option>)}
                      </select>
                      <input required type="number" min="0" placeholder={isBn ? 'বিক্রয় মূল্য (৳) *' : 'Selling Price (৳) *'} value={newProd.price} onChange={(e) => setNewProd({ ...newProd, price: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                      <input type="number" min="0" placeholder={isBn ? 'আসল মূল্য (৳)' : 'Original Price (৳)'} value={newProd.originalPrice} onChange={(e) => setNewProd({ ...newProd, originalPrice: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                      <input type="number" min="0" placeholder={isBn ? 'রিসেলার মূল্য (৳)' : 'Reseller Price (৳)'} value={newProd.resellerPrice} onChange={(e) => setNewProd({ ...newProd, resellerPrice: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                      <input required type="number" min="0" placeholder={isBn ? 'স্টক পরিমাণ' : 'Stock Qty'} value={newProd.stock} onChange={(e) => setNewProd({ ...newProd, stock: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                      <input placeholder={isBn ? 'সংক্ষিপ্ত বিবরণ' : 'Short description'} value={newProd.description} onChange={(e) => setNewProd({ ...newProd, description: e.target.value })} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm sm:col-span-2 lg:col-span-2" />
                    </div>

                    <HomepageSectionTagSelector
                      value={newProd}
                      isBn={isBn}
                      onChange={(nextFlags, primaryBadge) =>
                        setNewProd((prev) => ({
                          ...prev,
                          ...nextFlags,
                          badge: primaryBadge,
                        }))
                      }
                    />

                    <ProductImageUploader
                      images={newProdImages}
                      onChange={setNewProdImages}
                      folder="products"
                      multiple
                      backendReady={backendReady}
                      label={isBn ? 'পণ্যের ছবি আপলোড (একাধিক)' : 'Upload Product Images (Multiple)'}
                    />

                    <div className="flex justify-end gap-2">
                      <button type="button" onClick={() => setShowAddForm(false)} className="btn-premium-outline h-10 px-4 rounded-xl text-xs">{isBn ? 'বাতিল' : 'Cancel'}</button>
                      <button type="submit" className="btn-premium-primary h-10 px-5 rounded-xl text-xs">{isBn ? 'পণ্য সংরক্ষণ করুন' : 'Save Product'}</button>
                    </div>
                  </form>
                )}

                <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden">
                  <div className="touch-scroll-x">
                    <table className="w-full min-w-[760px] text-sm">
                      <thead className="bg-slate-50 dark:bg-[#0a111f] text-xs text-slate-500 text-left">
                        <tr>
                          <th className="pl-5 pr-2 py-3 w-10">
                            <input
                              type="checkbox"
                              checked={pagedProducts.length > 0 && pagedProducts.every((p) => selectedProdIds.includes(p.id))}
                              onChange={() => {
                                const ids = pagedProducts.map((p) => p.id);
                                setSelectedProdIds(ids.every((id) => selectedProdIds.includes(id)) ? [] : ids);
                              }}
                              className="w-4 h-4 rounded accent-[#0b63ce]"
                            />
                          </th>
                          <th className="px-3 py-3 font-semibold">{isBn ? 'পণ্য' : 'Product'}</th>
                          <th className="px-3 py-3 font-semibold">{isBn ? 'ক্যাটাগরি' : 'Category'}</th>
                          <th className="px-3 py-3 font-semibold text-center">{isBn ? 'দৃশ্যমানতা' : 'Visibility'}</th>
                          <th className="px-3 py-3 font-semibold text-right">{isBn ? 'খুচরা মূল্য' : 'Retail'}</th>
                          <th className="px-3 py-3 font-semibold text-right">{isBn ? 'রিসেলার মূল্য' : 'Reseller'}</th>
                          <th className="px-3 py-3 font-semibold text-center">{isBn ? 'স্টক' : 'Stock'}</th>
                          <th className="px-5 py-3 font-semibold text-right">{isBn ? 'পদক্ষেপ' : 'Actions'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {pagedProducts.map((p) => {
                          const active = p.isActive !== false;
                          const checked = selectedProdIds.includes(p.id);
                          return (
                            <tr key={p.id} className={`hover:bg-slate-50 dark:hover:bg-slate-800/40 ${!active ? 'bg-slate-50/50 dark:bg-slate-900/30' : ''}`}>
                              <td className="pl-5 pr-2 py-3">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => setSelectedProdIds((prev) => (checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]))}
                                  className="w-4 h-4 rounded accent-[#0b63ce]"
                                />
                              </td>
                              <td className="px-3 py-3">
                                <div className="flex items-center gap-2.5">
                                  {p.image && (
                                    <img src={p.image} alt={p.name} className="w-9 h-9 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0" />
                                  )}
                                  <div className="min-w-0">
                                    <p className="font-semibold text-slate-900 dark:text-slate-100 truncate max-w-[240px]">{p.name}</p>
                                    <p className="text-[11px] text-slate-500 font-mono">{p.brand} · {p.sku}</p>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-3 text-xs text-slate-600 dark:text-slate-400 capitalize">{catName(p.category)}</td>
                              <td className="px-3 py-3 text-center">
                                <div className="flex flex-col items-center gap-1">
                                  <ToggleSwitch size="sm" checked={active} disabled={!canManageVisibility} onChange={(val) => toggleProductActive(p.id, val)} label={`Toggle ${p.name}`} />
                                  {renderVisibilityBadge(p)}
                                </div>
                              </td>
                              <td className="px-3 py-3 font-mono font-semibold text-right">{formatBDT(p.price)}</td>
                              <td className="px-3 py-3 font-mono text-[#0b63ce] dark:text-sky-400 text-right">{formatBDT(p.resellerPrice)}</td>
                              <td className="px-3 py-3 text-center font-tabular">
                                <span className={`px-2 py-0.5 rounded text-xs font-semibold ${Number(p.stock) <= 0 ? 'bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-400' : Number(p.stock) <= lowStockThreshold ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300' : 'text-slate-700 dark:text-slate-300'}`}>
                                  {p.stock}
                                </span>
                              </td>
                              <td className="px-5 py-3 text-right whitespace-nowrap">
                                <button type="button" disabled={!canManageVisibility} onClick={() => openEditProduct(p)} className="p-1.5 text-slate-500 hover:text-[#0b63ce] disabled:opacity-40" title={isBn ? 'সম্পাদনা' : 'Edit'}><Pencil className="w-4 h-4" /></button>
                                <button type="button" disabled={!canManageVisibility} onClick={() => setDeleteProdTarget(p)} className="p-1.5 text-slate-500 hover:text-rose-600 ml-1 disabled:opacity-40" title={isBn ? 'মুছে ফেলুন' : 'Delete'}><Trash2 className="w-4 h-4" /></button>
                              </td>
                            </tr>
                          );
                        })}
                        {pagedProducts.length === 0 && (
                          <tr>
                            <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
                              {remoteLoading
                                ? isBn ? 'পণ্য লোড হচ্ছে...' : 'Loading products...'
                                : isBn ? 'কোনো পণ্য পাওয়া যায়নি।' : 'No products match the current search or filter.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  {/* 10-Products-Per-Page Pagination Bar */}
                  <div className="px-4 sm:px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                    <span className="text-slate-500 dark:text-slate-400 font-tabular">
                      {isBn
                        ? `পৃষ্ঠা ${safeProdPage} / ${totalProdPages} · মোট ${totalProdCount}টি পণ্য`
                        : `Page ${safeProdPage} of ${totalProdPages} · ${totalProdCount} total products`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safeProdPage <= 1 || remoteLoading}
                        onClick={() => setProdPage((p) => Math.max(1, p - 1))}
                        className="min-h-[36px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40"
                      >
                        {isBn ? 'পূর্ববর্তী' : 'Previous'}
                      </button>
                      <button
                        type="button"
                        disabled={safeProdPage >= totalProdPages || remoteLoading}
                        onClick={() => setProdPage((p) => Math.min(totalProdPages, p + 1))}
                        className="min-h-[36px] px-3.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] font-semibold text-slate-700 dark:text-slate-300 disabled:opacity-40"
                      >
                        {isBn ? 'পরবর্তী' : 'Next'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="absolute inset-0 bg-slate-900/60" onClick={() => setDrawerOpen(false)} />
          <aside className="relative w-76 max-w-[85vw] bg-white dark:bg-[#0e1625] h-full shadow-2xl flex flex-col">
            <div className="px-4 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <p className="text-sm font-bold">{t('nav.adminConsole')}</p>
              <button type="button" onClick={() => setDrawerOpen(false)} className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-5 h-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3">{renderSidebarContent()}</div>
          </aside>
        </div>
      )}

      {/* Rich Edit Product Modal */}
      {editingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={() => { setEditingProduct(null); setEditingOriginalStock(null); }}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const primaryImg = editImages.find((im) => im.isPrimary) || editImages[0] || null;
              setPendingProdAction({
                title: isBn ? 'পণ্যের পরিবর্তন সংরক্ষণ করবেন?' : 'Save Product Changes?',
                message: isBn
                  ? `"${editingProduct.name}"-এর তথ্য, মূল্য, স্টক ও ছবি আপডেট করা হবে।`
                  : `Update details, pricing, stock, and images for "${editingProduct.name}".`,
                variant: 'primary',
                action: async () => {
                  const isDbUuid = (val) => /^[0-9a-f-]{36}$/i.test(String(val || ''));
                  const removedAllImages = editOriginalImages.length > 0 && editImages.length === 0;
                  const nextImageUrl = primaryImg?.url || (removedAllImages ? '' : editingProduct.image || '');
                  const payload = {
                    ...editingProduct,
                    image: nextImageUrl,
                    images: editImages,
                  };
                  if (backendReady) {
                    const patchBody = {
                      name: payload.name,
                      category: payload.category,
                      brand: payload.brand,
                      price: Number(payload.price),
                      originalPrice: Number(payload.originalPrice || payload.price),
                      resellerPrice: Number(payload.resellerPrice || 0),
                      badge: payload.badge || '',
                      description: payload.description || '',
                      isActive: payload.isActive !== false,
                      ...extractSectionFlags(payload),
                    };
                    if (editImages.length > 0 || removedAllImages) {
                      patchBody.image = nextImageUrl;
                    }
                    const nextStock = Number(payload.stock ?? 0);
                    if (editingOriginalStock === null || nextStock !== editingOriginalStock) {
                      patchBody.stock = nextStock;
                    }
                    const res = await apiClient.patch(`/api/admin/products/${editingProduct.id}`, patchBody);
                    if (!res?.ok || !res.product?.id) {
                      throw new Error(res?.error || 'Failed to update product in database.');
                    }

                    const syncErrors = [];
                    const currentDbIds = new Set(editImages.filter((im) => isDbUuid(im.id)).map((im) => im.id));

                    // Delete removed DB gallery images
                    for (const orig of editOriginalImages) {
                      if (isDbUuid(orig.id) && !currentDbIds.has(orig.id)) {
                        try {
                          const delRes = await apiClient.delete(
                            `/api/admin/products/${res.product.id}/images/${encodeURIComponent(orig.id)}`
                          );
                          if (delRes && delRes.ok === false) {
                            syncErrors.push(delRes.error || 'Failed to remove an image.');
                          }
                        } catch (err) {
                          syncErrors.push(err?.message || 'Failed to remove an image.');
                        }
                      }
                    }

                    // Upload/attach newly added gallery images
                    for (const im of editImages) {
                      if (im.url && !isDbUuid(im.id)) {
                        const alreadyExists = editOriginalImages.some((orig) => orig.url === im.url && isDbUuid(orig.id));
                        if (alreadyExists) continue;
                        try {
                          const addRes = await apiClient.post(`/api/admin/products/${res.product.id}/images`, {
                            url: im.url,
                            altText: im.altText || payload.name,
                            provider: im.provider || 'supabase',
                            publicId: im.publicId || '',
                            isPrimary: Boolean(im.isPrimary),
                            mimeType: im.mimeType || '',
                            fileSize: Number(im.size || 0),
                          });
                          if (addRes && addRes.ok === false) {
                            syncErrors.push(addRes.error || 'Failed to attach a new image.');
                          }
                        } catch (err) {
                          syncErrors.push(err?.message || 'Failed to attach a new image.');
                        }
                      }
                    }

                    // Update primary image flag when an existing DB image is newly marked primary
                    if (primaryImg && isDbUuid(primaryImg.id)) {
                      const prevOrig = editOriginalImages.find((orig) => orig.id === primaryImg.id);
                      if (prevOrig && !prevOrig.isPrimary) {
                        try {
                          const primRes = await apiClient.patch(
                            `/api/admin/products/${res.product.id}/images/${encodeURIComponent(primaryImg.id)}/primary`,
                            {}
                          );
                          if (primRes && primRes.ok === false) {
                            syncErrors.push(primRes.error || 'Failed to update primary image.');
                          }
                        } catch (err) {
                          syncErrors.push(err?.message || 'Failed to update primary image.');
                        }
                      }
                    }

                    if (syncErrors.length > 0) {
                      showToast?.(
                        isBn
                          ? `পণ্য সংরক্ষিত হয়েছে, তবে কিছু ছবি সিঙ্ক হয়নি: ${syncErrors[0]}`
                          : `Product saved, but image sync reported an error: ${syncErrors[0]}`,
                        'info'
                      );
                    }

                    updateProduct(res.product.id, { ...res.product, images: editImages });
                    setProdRefreshTick((tick) => tick + 1);
                  } else {
                    updateProduct(editingProduct.id, payload);
                  }
                  setEditingProduct(null);
                  setEditingOriginalStock(null);
                  setEditImages([]);
                  setEditOriginalImages([]);
                },
              });
            }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90dvh] overflow-y-auto bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-4 sm:p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">{isBn ? 'পণ্য সম্পাদনা' : 'Edit Product'}</h2>
              <button type="button" onClick={() => { setEditingProduct(null); setEditingOriginalStock(null); }} className="w-9 h-9 rounded-lg flex items-center justify-center hover:bg-slate-100 dark:hover:bg-slate-800"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'পণ্যের নাম' : 'Product Name'}</label>
                <input value={editingProduct.name} onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm" />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'ক্যাটাগরি' : 'Category'}</label>
                  <select value={editingProduct.category} onChange={(e) => setEditingProduct({ ...editingProduct, category: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm">
                    {categories.map((c) => <option key={c.slug} value={c.slug}>{catName(c.slug, c.name)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'ব্র্যান্ড' : 'Brand'}</label>
                  <select value={editingProduct.brand} onChange={(e) => setEditingProduct({ ...editingProduct, brand: e.target.value })} className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm">
                    {brands.map((b) => <option key={b.id} value={b.name}>{b.name}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'আসল (৳)' : 'Original (৳)'}</label>
                  <input type="number" min="0" value={editingProduct.originalPrice || ''} onChange={(e) => setEditingProduct({ ...editingProduct, originalPrice: Number(e.target.value) })} className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'বিক্রয় (৳)' : 'Sale (৳)'}</label>
                  <input type="number" min="0" value={editingProduct.price} onChange={(e) => setEditingProduct({ ...editingProduct, price: Number(e.target.value) })} className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'রিসেলার (৳)' : 'Reseller (৳)'}</label>
                  <input type="number" min="0" value={editingProduct.resellerPrice} onChange={(e) => setEditingProduct({ ...editingProduct, resellerPrice: Number(e.target.value) })} className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'স্টক' : 'Stock'}</label>
                  <input type="number" min="0" value={editingProduct.stock} onChange={(e) => setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })} className="w-full h-10 px-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-sm font-mono" />
                </div>
              </div>
              <HomepageSectionTagSelector
                value={editingProduct}
                isBn={isBn}
                onChange={(nextFlags, primaryBadge) =>
                  setEditingProduct((prev) =>
                    prev
                      ? {
                          ...prev,
                          ...nextFlags,
                          badge: primaryBadge,
                        }
                      : prev
                  )
                }
              />
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">{isBn ? 'বিবরণ' : 'Description'}</label>
                <textarea rows={3} value={editingProduct.description || ''} onChange={(e) => setEditingProduct({ ...editingProduct, description: e.target.value })} className="w-full p-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs" />
              </div>

              <ProductImageUploader
                images={editImages}
                onChange={setEditImages}
                folder="products"
                multiple
                backendReady={backendReady}
                label={isBn ? 'পণ্যের ছবি ব্যবস্থাপনা' : 'Manage Product Images'}
              />

              <div className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0a111f] px-3.5 py-2.5">
                <div>
                  <p className="text-xs font-semibold">{isBn ? 'স্টোরফ্রন্টে দৃশ্যমান' : 'Visible on Storefront'}</p>
                  <p className="text-[11px] text-slate-500">
                    {isBn ? 'লুকালে পণ্যটি মুছে না ফেলে সব জায়গা থেকে হাইড হবে।' : 'Hiding disables this product globally without deleting it.'}
                  </p>
                </div>
                <ToggleSwitch checked={editingProduct.isActive !== false} onChange={(val) => setEditingProduct({ ...editingProduct, isActive: val })} label="Toggle edited product visibility" />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditingProduct(null)} className="btn-premium-outline h-10 px-4 rounded-xl text-xs">{isBn ? 'বাতিল' : 'Cancel'}</button>
              <button type="submit" className="btn-premium-primary h-10 px-5 rounded-xl text-xs">{isBn ? 'পরিবর্তন সংরক্ষণ করুন' : 'Save Changes'}</button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteProdTarget)}
        variant="danger"
        title={isBn ? 'পণ্য মুছে ফেলবেন?' : 'Delete Product?'}
        message={
          isBn
            ? `"${deleteProdTarget?.name}" ক্যাটালগ থেকে স্থায়ীভাবে মুছে ফেলবেন? পরে ফিরিয়ে আনতে চাইলে দৃশ্যমানতা বন্ধ রাখুন।`
            : `Permanently delete "${deleteProdTarget?.name}" from the catalog? Consider disabling visibility instead if you may restore it later.`
        }
        confirmLabel={isBn ? 'মুছে ফেলুন' : 'Delete Product'}
        onCancel={() => setDeleteProdTarget(null)}
        onConfirm={() => {
          if (backendReady && deleteProdTarget?.id) {
            apiClient.delete(`/api/admin/products/${deleteProdTarget.id}`).catch(() => {});
          }
          deleteProduct(deleteProdTarget.id);
          setDeleteProdTarget(null);
        }}
      />

      <ConfirmDialog
        open={Boolean(pendingProdAction)}
        title={pendingProdAction?.title || ''}
        message={pendingProdAction?.message || ''}
        variant={pendingProdAction?.variant || 'primary'}
        busy={prodActionBusy}
        onCancel={() => {
          if (!prodActionBusy) setPendingProdAction(null);
        }}
        onConfirm={executePendingProdAction}
      />
    </div>
  );
}
