import { useState, useEffect, useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  Heart,
  User,
  Menu,
  X,
  ChevronRight,
  ChevronDown,
  PhoneCall,
  ArrowRight,
  Tag,
  Sun,
  Moon,
  Languages,
} from 'lucide-react';
import { ANNOUNCEMENTS } from '../../data/banners.js';
import { QUICK_ACCESS_LINKS } from '../../data/categories.js';
import { productService } from '../../lib/productService.js';
import { formatBDT } from '../../lib/utils.js';
import { useStore } from '../../context/StoreContext.jsx';
import { useTheme } from '../../context/ThemeContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import ProductVisual from '../common/ProductVisual.jsx';
import CategoryIcon from '../common/CategoryIcon.jsx';
import { QUICK_ICON_MAP } from './MobileQuickNav.jsx';

export default function Header() {
  const { cartCount, wishlist, user, products, activeCategories, activeBrands, siteSettings, setCartDrawerOpen } = useStore();
  const logoUrl = siteSettings?.logoUrl || '';
  const { isDark, toggleTheme } = useTheme();
  const { lang, isBn, toggleLang, t, catName } = useLanguage();
  const navigate = useNavigate();
  const [announceIdx, setAnnounceIdx] = useState(0);
  const [query, setQuery] = useState('');
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [expandedMobileCat, setExpandedMobileCat] = useState(null);
  const [activeMegaSlug, setActiveMegaSlug] = useState(null);

  const searchRef = useRef(null);
  const navAreaRef = useRef(null);
  const closeTimerRef = useRef(null);

  useEffect(() => {
    const id = window.setInterval(() => {
      setAnnounceIdx((prev) => (prev + 1) % ANNOUNCEMENTS.length);
    }, 4500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    function handleOutside(e) {
      if (searchRef.current && !searchRef.current.contains(e.target)) {
        setShowSuggestions(false);
      }
      if (navAreaRef.current && !navAreaRef.current.contains(e.target)) {
        setActiveMegaSlug(null);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileMenuOpen]);

  const suggestions = productService.searchSuggestions(query, products, 6);
  const activeMegaCategory = activeMegaSlug
    ? activeCategories.find((c) => c.slug === activeMegaSlug) || null
    : null;
  const activeBrandNames = new Set(activeBrands.map((b) => b.name.toLowerCase()));
  const disabledBrandNames = new Set(
    ['apple', 'samsung', 'xiaomi', 'oneplus', 'google', 'sony', 'anker', 'asus', 'lenovo', 'hp', 'dell', 'dji', 'lg', 'jbl', 'oppo', 'vivo', 'realme', 'honor', 'iqoo', 'amazfit', 'garmin', 'ugreen', 'baseus', 'bose', 'marshall', 'philips']
      .filter((name) => !activeBrandNames.has(name))
  );
  const isSubAllowed = (sub) => {
    const low = String(sub || '').toLowerCase();
    for (const db of disabledBrandNames) {
      if (low.includes(db)) return false;
    }
    return true;
  };

  const openMegaMenu = (slug) => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setActiveMegaSlug(slug);
  };

  const scheduleCloseMegaMenu = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    closeTimerRef.current = window.setTimeout(() => {
      setActiveMegaSlug(null);
    }, 140);
  };

  const closeMegaNow = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setActiveMegaSlug(null);
  };

  const handleSearchSubmit = (e) => {
    e.preventDefault();
    const q = query.trim();
    setShowSuggestions(false);
    setMobileMenuOpen(false);
    navigate(q ? `/shop?search=${encodeURIComponent(q)}&page=1` : '/shop');
  };

  const accountHref =
    user?.status === 'Active' && user?.role === 'admin'
      ? '/admin'
      : user?.status === 'Active' && user?.role === 'reseller'
      ? '/reseller'
      : user?.status === 'Active' && user?.role === 'customer'
      ? '/account'
      : '/login';

  return (
    <>
      {/* Top Announcement Bar */}
      <div className="bg-[#0f172a] dark:bg-[#040812] text-slate-100 text-xs border-b border-slate-800/70">
        <div className="max-w-[1380px] mx-auto px-4 h-9 flex items-center justify-between gap-4">
          <div className="hidden md:flex items-center gap-1.5 text-slate-300 whitespace-nowrap shrink-0">
            <PhoneCall className="w-3.5 h-3.5" />
            <span className="font-tabular">{isBn ? 'হটলাইন: ০৯৬৩৮-২২৪৪৬৬' : 'Hotline: 09638-224466'}</span>
          </div>
          <p className="flex-1 text-center truncate font-medium tracking-wide">
            {isBn ? t('announce.text') : ANNOUNCEMENTS[announceIdx]}
          </p>
          <div className="hidden md:flex items-center gap-4 text-slate-300 whitespace-nowrap shrink-0">
            <Link to={accountHref} className="hover:text-white flex items-center gap-1 transition-colors">
              <User className="w-3.5 h-3.5" />
              {user ? t('nav.account') : t('auth.signInBtn')}
            </Link>
          </div>
        </div>
      </div>

      {/* Main Sticky Two-Level Header */}
      <header className="sticky top-0 z-40 bg-white dark:bg-[#0b1220]/95 dark:backdrop-blur-md border-b border-slate-200 dark:border-slate-800 transition-colors duration-200">
        {/* LEVEL 1: Brand + Search + Quick-Access Links + Switchers + Account / Wishlist / Cart */}
        <div className="max-w-[1380px] mx-auto px-3 sm:px-4 h-16 flex items-center justify-between gap-2 sm:gap-3 lg:gap-4">
          {/* Brand */}
          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t('nav.menu')}
              className="lg:hidden w-10 h-10 -ml-1.5 flex items-center justify-center rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 active:bg-slate-200"
            >
              <Menu className="w-5 h-5" />
            </button>
            <Link
              to="/"
              className="text-lg sm:text-xl lg:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
            >
              {logoUrl ? (
                <img
                  src={logoUrl}
                  alt={siteSettings?.storeName || 'TechVault'}
                  className="h-8 sm:h-9 max-w-[160px] object-contain"
                />
              ) : (
                <>
                  Tech<span className="text-[#0e74e4] dark:text-sky-400">Vault</span>
                </>
              )}
            </Link>
          </div>

          {/* Search Bar */}
          <div ref={searchRef} className="hidden md:block flex-1 max-w-md lg:max-w-lg xl:max-w-xl relative">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 pointer-events-none" />
              <input
                type="search"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setShowSuggestions(true);
                }}
                onFocus={() => setShowSuggestions(true)}
                placeholder={t('nav.searchPlaceholder')}
                className="w-full h-10 pl-10 pr-20 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131d31] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:bg-white dark:focus:bg-[#162238] focus:border-[#0e74e4] transition-colors"
              />
              <button
                type="submit"
                className="btn-premium-primary absolute right-1.5 h-7 px-3 rounded-lg text-xs"
              >
                {t('nav.search')}
              </button>
            </form>

            {showSuggestions && query.trim().length > 0 && (
              <div className="absolute left-0 right-0 top-[calc(100%+6px)] bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-700 rounded-xl shadow-xl overflow-hidden z-50">
                {suggestions.length === 0 ? (
                  <p className="p-4 text-sm text-slate-500 dark:text-slate-400">
                    {t('nav.noResults')} “{query}”.
                  </p>
                ) : (
                  <div>
                    {suggestions.map((item) => (
                      <Link
                        key={item.id}
                        to={`/product/${item.slug}`}
                        onClick={() => {
                          setShowSuggestions(false);
                          setQuery('');
                        }}
                        className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 border-b border-slate-100 dark:border-slate-800 last:border-b-0"
                      >
                        <div className="w-10 h-10 rounded border border-slate-100 dark:border-slate-700 bg-blue-50/60 p-0.5 shrink-0">
                          <ProductVisual product={item} className="w-full h-full" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{item.name}</p>
                          <p className="text-xs text-slate-500 dark:text-slate-400">{item.brand} · {item.subcategory}</p>
                        </div>
                        <span className="text-sm font-mono font-tabular font-semibold text-slate-900 dark:text-sky-300 shrink-0">
                          {formatBDT(item.price)}
                        </span>
                      </Link>
                    ))}
                    <button
                      type="button"
                      onClick={handleSearchSubmit}
                      className="w-full px-4 py-2.5 text-xs font-semibold text-[#0b63ce] dark:text-sky-400 bg-slate-50 dark:bg-[#131d31] hover:bg-blue-50 dark:hover:bg-slate-800 text-center"
                    >
                      {t('nav.viewAllResults')} “{query}”
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Four Distinct Quick-Access Pill Links (Desktop) */}
          <div
            aria-label={t('nav.quickAccess')}
            className="hidden xl:flex items-center gap-1.5 shrink-0"
          >
            {QUICK_ACCESS_LINKS.map((item) => {
              const Icon = QUICK_ICON_MAP[item.key];
              return (
                <Link
                  key={item.key}
                  to={item.to}
                  className="group inline-flex items-center gap-1.5 h-8 px-2.5 rounded-full border border-slate-200/90 dark:border-slate-700 bg-slate-50/70 dark:bg-[#131d31] hover:bg-blue-50/70 dark:hover:bg-slate-800 hover:border-[#0e74e4]/50 dark:hover:border-sky-400/50 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0b63ce] dark:hover:text-sky-300 whitespace-nowrap shrink-0 transition-all duration-150"
                >
                  {Icon && (
                    <Icon
                      className="w-3.5 h-3.5 tv-quick-nav-icon group-hover:scale-105 transition-transform duration-150 shrink-0"
                      strokeWidth={1.85}
                    />
                  )}
                  <span>{t(`nav.${item.key}`, item.label)}</span>
                </Link>
              );
            })}
          </div>

          {/* Right: Language / Theme / Account / Wishlist / Cart */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            {/* One-Click Language Switcher */}
            <button
              type="button"
              onClick={toggleLang}
              aria-label="Switch language between English and Bangla"
              title={lang === 'bn' ? 'Switch to English' : 'বাংলায় দেখুন'}
              className="inline-flex items-center gap-1 h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131d31] hover:border-[#0e74e4]/50 dark:hover:border-sky-400/60 text-xs font-semibold text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 text-[#0e74e4] dark:text-sky-400 shrink-0" />
              <span>{lang === 'bn' ? 'EN' : 'বাং'}</span>
            </button>

            {/* One-Click Light/Dark Theme Switcher */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={isDark ? t('nav.themeLight') : t('nav.themeDark')}
              title={isDark ? t('nav.themeLight') : t('nav.themeDark')}
              className="flex items-center justify-center w-9 h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131d31] hover:border-[#0e74e4]/50 dark:hover:border-sky-400/60 text-slate-700 dark:text-amber-300 transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <Link
              to={accountHref}
              className="hidden sm:flex items-center gap-1.5 h-10 px-2 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap"
              title={user ? `${user.name} (${user.role})` : t('nav.signIn')}
            >
              <User className="w-5 h-5" />
              <span className="hidden 2xl:inline text-xs font-semibold">
                {user ? user.name.split(' ')[0] : t('nav.account')}
              </span>
            </Link>

            <Link
              to="/account?tab=wishlist"
              aria-label={`Wishlist with ${wishlist.length} items`}
              className="relative hidden sm:flex items-center justify-center w-10 h-10 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <Heart className="w-5 h-5" />
              {wishlist.length > 0 && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#0e74e4] text-white text-[10px] font-bold font-tabular flex items-center justify-center">
                  {wishlist.length}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setCartDrawerOpen(true)}
              aria-label={`Shopping cart with ${cartCount} items`}
              className="btn-premium-primary relative h-10 px-2.5 sm:px-3 rounded-xl whitespace-nowrap"
            >
              <ShoppingCart className="w-4 h-4" />
              <span className="hidden sm:inline text-xs font-semibold">{t('nav.cart')}</span>
              <span className="min-w-[18px] h-[18px] px-1 rounded-md bg-white text-slate-900 text-[10px] font-bold font-tabular flex items-center justify-center">
                {cartCount}
              </span>
            </button>
          </div>
        </div>

        {/* LEVEL 2: Product Categories ONLY + Hover Mega Menu (Desktop) */}
        <div
          ref={navAreaRef}
          className="hidden lg:block relative border-t border-slate-100 dark:border-slate-800/80 bg-white dark:bg-[#0b1220]"
          onMouseLeave={scheduleCloseMegaMenu}
        >
          <nav
            aria-label={t('nav.categories')}
            className="max-w-[1380px] mx-auto px-4 h-11 flex items-center justify-between gap-2"
          >
            {activeCategories.map((cat) => {
              const isOpen = activeMegaSlug === cat.slug;
              return (
                <div
                  key={cat.slug}
                  className="h-full flex items-center"
                  onMouseEnter={() => openMegaMenu(cat.slug)}
                >
                  <Link
                    to={`/category/${cat.slug}`}
                    onClick={closeMegaNow}
                    onFocus={() => openMegaMenu(cat.slug)}
                    aria-expanded={isOpen}
                    className={`inline-flex items-center gap-1 h-full px-2 text-[13px] font-medium whitespace-nowrap border-b-2 transition-colors ${
                      isOpen
                        ? 'text-[#0b63ce] dark:text-sky-400 border-[#0b63ce] dark:border-sky-400'
                        : 'text-slate-700 dark:text-slate-300 border-transparent hover:text-[#0b63ce] dark:hover:text-sky-400'
                    }`}
                  >
                    <span>{catName(cat.slug, cat.name)}</span>
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition-transform duration-150 ${
                        isOpen ? 'rotate-180 text-[#0b63ce] dark:text-sky-400' : 'text-slate-400'
                      }`}
                    />
                  </Link>
                </div>
              );
            })}
          </nav>

          {/* Desktop Mega Menu Dropdown Panel */}
          {activeMegaCategory && (
            <div
              onMouseEnter={() => openMegaMenu(activeMegaCategory.slug)}
              onMouseLeave={scheduleCloseMegaMenu}
              className="mega-menu-enter absolute left-0 right-0 top-full z-50 bg-white dark:bg-[#0e1625] border-t border-slate-100 dark:border-slate-800 border-b border-slate-200 dark:border-slate-700 rounded-b-2xl shadow-[0_18px_40px_-15px_rgba(15,23,42,0.14)] dark:shadow-[0_22px_50px_-12px_rgba(2,6,23,0.75)]"
            >
              <div className="max-w-[1380px] mx-auto px-6 py-7 grid grid-cols-12 gap-8">
                {/* Col 1: Category Overview */}
                <div className="col-span-3 pr-6 border-r border-slate-100 dark:border-slate-800 flex flex-col justify-between">
                  <div>
                    <div
                      className={`w-12 h-12 rounded-xl border flex items-center justify-center mb-3.5 ${activeMegaCategory.tint}`}
                    >
                      <CategoryIcon name={activeMegaCategory.icon} className="w-6 h-6" />
                    </div>
                    <h3 className="text-lg font-bold text-slate-900 dark:text-white">
                      {catName(activeMegaCategory.slug, activeMegaCategory.name)}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                      {activeMegaCategory.description}
                    </p>
                  </div>
                  <Link
                    to={`/category/${activeMegaCategory.slug}`}
                    onClick={closeMegaNow}
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-semibold text-[#0b63ce] dark:text-sky-400 hover:underline"
                  >
                    {t('nav.viewAll')} {catName(activeMegaCategory.slug, activeMegaCategory.name)}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>

                {/* Col 2: Subcategories */}
                <div className="col-span-4">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    {t('nav.subcategories')}
                  </p>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                    {(activeMegaCategory.subcategories || []).filter(isSubAllowed).map((sub) => (
                      <Link
                        key={sub}
                        to={`/category/${activeMegaCategory.slug}?subcategory=${encodeURIComponent(sub)}`}
                        onClick={closeMegaNow}
                        className="group flex items-center justify-between py-1.5 px-2 -mx-2 rounded-lg text-sm text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-[#0b63ce] dark:hover:text-sky-400 transition-colors"
                      >
                        <span className="truncate">{sub}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-300 dark:text-slate-600 group-hover:text-[#0b63ce] dark:group-hover:text-sky-400 shrink-0" />
                      </Link>
                    ))}
                  </div>
                </div>

                {/* Col 3: Popular Brands */}
                <div className="col-span-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    {t('nav.popularBrands')}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(activeMegaCategory.brands || [])
                      .filter((brand) => activeBrandNames.has(brand.toLowerCase()))
                      .map((brand) => (
                      <Link
                        key={brand}
                        to={`/category/${activeMegaCategory.slug}?brand=${encodeURIComponent(brand)}`}
                        onClick={closeMegaNow}
                        className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50/60 dark:bg-[#131d31] hover:bg-blue-50 dark:hover:bg-slate-800 hover:border-[#0e74e4]/40 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-[#0b63ce] dark:hover:text-sky-300 transition-colors"
                      >
                        {brand}
                      </Link>
                    ))}
                  </div>
                </div>

                {/* Col 4: Curated Highlights */}
                <div className="col-span-2">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 mb-3">
                    {t('nav.highlights')}
                  </p>
                  <div className="space-y-1.5">
                    {activeMegaCategory.highlights.map((hl) => (
                      <Link
                        key={hl.label}
                        to={hl.to}
                        onClick={closeMegaNow}
                        className="block py-2 px-3 rounded-lg bg-slate-50 dark:bg-[#131d31] hover:bg-blue-50 dark:hover:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:text-[#0b63ce] dark:hover:text-sky-300 transition-colors"
                      >
                        {hl.label}
                      </Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </header>

      {/* Mobile / Tablet Compact Search + Quick Links + Swipeable Categories */}
      <div className="lg:hidden bg-white dark:bg-[#0b1220] border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 py-2.5 space-y-2.5">
        <form onSubmit={handleSearchSubmit} className="md:hidden relative flex items-center">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('nav.searchPlaceholderShort')}
            className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131d31] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:border-[#0e74e4]"
          />
        </form>
        {/* Swipeable Mobile Category Pills */}
        <div className="touch-scroll-x no-scrollbar flex items-center gap-1.5 -mx-3 px-3 sm:-mx-4 sm:px-4 pb-0.5">
          {activeCategories.map((cat) => (
            <Link
              key={cat.slug}
              to={`/category/${cat.slug}`}
              className="inline-flex items-center gap-1.5 min-h-[34px] px-3 rounded-lg border border-slate-200/90 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-xs font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
            >
              <CategoryIcon name={cat.icon} className="w-3.5 h-3.5 text-slate-500 dark:text-sky-400" />
              <span>{catName(cat.slug, cat.name)}</span>
            </Link>
          ))}
        </div>
      </div>

      {/* Mobile Drawer Navigation with Tap-to-Expand Categories */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="absolute inset-0 bg-slate-950/60 backdrop-blur-[1px]"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-80 max-w-[86vw] bg-white dark:bg-[#0e1625] h-full shadow-2xl flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="px-4 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <span className="text-lg font-extrabold text-slate-900 dark:text-white" style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}>
                Tech<span className="text-[#0e74e4] dark:text-sky-400">Vault</span>
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close menu"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3 px-3 space-y-1">
              {/* Quick Preferences Row inside Mobile Drawer */}
              <div className="grid grid-cols-2 gap-2 px-1 pb-3 border-b border-slate-100 dark:border-slate-800 mb-2">
                <button
                  type="button"
                  onClick={toggleTheme}
                  className="btn-premium-outline h-10 px-3 rounded-xl text-xs"
                >
                  {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
                  <span>{isDark ? t('nav.themeLight') : t('nav.themeDark')}</span>
                </button>
                <button
                  type="button"
                  onClick={toggleLang}
                  className="btn-premium-outline h-10 px-3 rounded-xl text-xs"
                >
                  <Languages className="w-4 h-4 text-[#0e74e4] dark:text-sky-400" />
                  <span>{lang === 'bn' ? 'English' : 'বাংলা'}</span>
                </button>
              </div>

              <p className="px-2 pt-1 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t('nav.quickAccess')}
              </p>
              <div className="grid grid-cols-2 gap-1.5 px-1 pb-2">
                {QUICK_ACCESS_LINKS.map((item) => {
                  const Icon = QUICK_ICON_MAP[item.key];
                  return (
                    <Link
                      key={item.key}
                      to={item.to}
                      onClick={() => setMobileMenuOpen(false)}
                      className="flex items-center gap-1.5 px-3 py-2 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#131d31] text-xs font-semibold text-slate-800 dark:text-slate-200"
                    >
                      {Icon && <Icon className="w-3.5 h-3.5 opacity-75 shrink-0" />}
                      <span className="truncate">{t(`nav.${item.key}`, item.label)}</span>
                    </Link>
                  );
                })}
              </div>

              <p className="px-2 pt-4 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t('nav.categories')}
              </p>
              {activeCategories.map((cat) => {
                const isExpanded = expandedMobileCat === cat.slug;
                return (
                  <div key={cat.slug} className="rounded-xl overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setExpandedMobileCat(isExpanded ? null : cat.slug)}
                      aria-expanded={isExpanded}
                      className="w-full flex items-center justify-between px-2.5 py-2.5 rounded-lg text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <span className="flex items-center gap-2.5">
                        <span className={`w-8 h-8 rounded-lg border flex items-center justify-center ${cat.tint}`}>
                          <CategoryIcon name={cat.icon} className="w-4 h-4" />
                        </span>
                        {catName(cat.slug, cat.name)}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-slate-400 transition-transform ${isExpanded ? 'rotate-180 text-[#0e74e4] dark:text-sky-400' : ''}`}
                      />
                    </button>

                    {isExpanded && (
                      <div className="pl-12 pr-3 pb-2.5 space-y-1">
                        <Link
                          to={`/category/${cat.slug}`}
                          onClick={() => setMobileMenuOpen(false)}
                          className="block py-1.5 text-xs font-semibold text-[#0b63ce] dark:text-sky-400"
                        >
                          {t('nav.viewAll')} {catName(cat.slug, cat.name)}
                        </Link>
                        {(cat.subcategories || []).filter(isSubAllowed).map((sub) => (
                          <Link
                            key={sub}
                            to={`/category/${cat.slug}?subcategory=${encodeURIComponent(sub)}`}
                            onClick={() => setMobileMenuOpen(false)}
                            className="block py-1 text-xs text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                          >
                            {sub}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}

              <div className="pt-4 mt-3 border-t border-slate-100 dark:border-slate-800">
                <Link
                  to={accountHref}
                  onClick={() => setMobileMenuOpen(false)}
                  className="flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <User className="w-4 h-4 text-[#0b63ce] dark:text-sky-400" />
                  <span>{user ? t('nav.account') : t('auth.signInBtn')}</span>
                </Link>
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
}
