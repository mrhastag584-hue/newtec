import { useState, useRef, useMemo, useEffect } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, X, ChevronRight, RotateCcw } from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { productService } from '../lib/productService.js';
import BrandLogo from '../components/common/BrandLogo.jsx';
import ProductCard from '../components/products/ProductCard.jsx';
import Pagination from '../components/products/Pagination.jsx';
import QuickViewModal from '../components/products/QuickViewModal.jsx';

const PAGE_SIZE = 12;

export default function ShopPage() {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [bannerImgError, setBannerImgError] = useState(false);
  const listingTopRef = useRef(null);
  const { products, activeCategories, activeBrands } = useStore();
  const { t, catName, catBanner, isBn } = useLanguage();

  useEffect(() => {
    setBannerImgError(false);
  }, [slug, searchParams]);

  useEffect(() => {
    if (!mobileFilterOpen) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [mobileFilterOpen]);

  const viewMode = searchParams.get('view') || '';
  const activeCategory = slug || searchParams.get('category') || 'all';
  const subcategory = searchParams.get('subcategory') || '';
  const search = searchParams.get('search') || '';
  const brandParam = searchParams.get('brand') || '';
  const selectedBrands = useMemo(
    () => (brandParam ? brandParam.split(',').filter(Boolean) : []),
    [brandParam]
  );
  const minPrice = searchParams.get('minPrice') || '';
  const maxPrice = searchParams.get('maxPrice') || '';
  const inStockOnly = searchParams.get('inStock') === 'true';
  const minDiscount = Number(searchParams.get('minDiscount') || 0);
  const exclusiveOnly = searchParams.get('exclusive') === 'true';
  const preOrderOnly = searchParams.get('preorder') === 'true';
  const sort = searchParams.get('sort') || 'newest';
  const page = Number(searchParams.get('page') || 1);

  const categoryInfo = activeCategory !== 'all' ? productService.getCategoryBySlug(activeCategory, activeCategories) : null;
  const isDisabledCategoryRoute = Boolean(slug && activeCategory !== 'all' && !categoryInfo);
  const localizedBanner = categoryInfo ? catBanner(categoryInfo) : null;

  const updateParams = (updates, resetPage = true) => {
    const next = new URLSearchParams(searchParams);
    next.delete('view');
    Object.entries(updates).forEach(([key, val]) => {
      if (val === '' || val === null || val === undefined || val === false || val === 0) {
        next.delete(key);
      } else {
        next.set(key, String(val));
      }
    });
    if (resetPage) next.set('page', '1');
    setSearchParams(next);
  };

  const handleToggleBrand = (brandName) => {
    const exists = selectedBrands.includes(brandName);
    const next = exists
      ? selectedBrands.filter((b) => b !== brandName)
      : [...selectedBrands, brandName];
    updateParams({ brand: next.join(',') });
  };

  const handlePageChange = (nextPage) => {
    updateParams({ page: nextPage }, false);
    if (listingTopRef.current) {
      listingTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const resetAllFilters = () => {
    setSearchParams({ page: '1' });
  };

  const result = useMemo(
    () =>
      productService.queryProducts(
        {
          category: activeCategory,
          subcategory,
          search,
          brands: selectedBrands,
          minPrice: minPrice ? Number(minPrice) : 0,
          maxPrice: maxPrice ? Number(maxPrice) : Infinity,
          inStockOnly,
          minDiscount,
          exclusiveOnly,
          preOrderOnly,
          sort,
          page,
          pageSize: PAGE_SIZE,
        },
        products
      ),
    [
      activeCategory,
      subcategory,
      search,
      selectedBrands,
      minPrice,
      maxPrice,
      inStockOnly,
      minDiscount,
      exclusiveOnly,
      preOrderOnly,
      sort,
      page,
      products,
    ]
  );

  // Available brands in current scope (strictly active brands only)
  const visibleBrands = useMemo(() => {
    const activeSet = new Set(activeBrands.map((b) => b.name.toLowerCase()));
    const counts = new Map();
    products.forEach((p) => {
      if (
        (activeCategory === 'all' || p.category === activeCategory) &&
        activeSet.has(String(p.brand || '').toLowerCase())
      ) {
        counts.set(p.brand, (counts.get(p.brand) || 0) + 1);
      }
    });
    return Array.from(counts.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [products, activeCategory, activeBrands]);

  const pageTitle = viewMode === 'brands'
    ? t('shop.brandsTitle')
    : localizedBanner
    ? localizedBanner.title
    : search
    ? (isBn ? `“${search}” এর অনুসন্ধান ফলাফল` : `Search results for “${search}”`)
    : exclusiveOnly
    ? t('shop.onlineExclusive')
    : preOrderOnly
    ? t('shop.preOrderCatalog')
    : minDiscount > 0
    ? t('shop.offersTitle')
    : t('shop.allElectronics');

  const pageDesc = localizedBanner
    ? localizedBanner.subtitle
    : exclusiveOnly
    ? t('shop.onlineExclusiveSub')
    : preOrderOnly
    ? t('shop.preOrderCatalogSub')
    : minDiscount > 0
    ? t('shop.offersSub')
    : t('shop.allElectronicsSub');

  const bannerImage = categoryInfo?.bannerImage
    || (exclusiveOnly
      ? '/src/assets/images/hero_flagship_phone_1798018738309.jpg'
      : preOrderOnly
      ? '/src/assets/images/hero_wearables_campaign_1798019963099.jpg'
      : minDiscount > 0
      ? '/src/assets/images/hero_audio_campaign_1798019963399.jpg'
      : '/src/assets/images/promo_workspace_banner_1798018741393.jpg');

  const FilterPanel = (
    <div className="space-y-6">
      {/* Categories */}
      <div>
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">{t('shop.categories')}</h3>
        <div className="space-y-1">
          <Link
            to="/shop?page=1"
            onClick={() => setMobileFilterOpen(false)}
            className={`block px-2.5 py-1.5 rounded-lg text-sm transition-colors ${
              activeCategory === 'all'
                ? 'bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 font-semibold'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {t('shop.allCats')}
          </Link>
          {activeCategories.map((cat) => (
            <Link
              key={cat.slug}
              to={`/category/${cat.slug}`}
              onClick={() => setMobileFilterOpen(false)}
              className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-sm transition-colors ${
                activeCategory === cat.slug
                  ? 'bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 font-semibold'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <span>{catName(cat.slug, cat.name)}</span>
              <span className="text-xs text-slate-400 dark:text-slate-500 font-tabular">
                {products.filter((p) => p.category === cat.slug).length}
              </span>
            </Link>
          ))}
        </div>
      </div>

      {/* Subcategories when inside a category */}
      {categoryInfo && categoryInfo.subcategories?.length > 0 && (
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">{t('shop.subcategory')}</h3>
          <div className="flex flex-wrap gap-1.5">
            {categoryInfo.subcategories.map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => updateParams({ subcategory: subcategory === sub ? '' : sub })}
                className={`px-2.5 py-1 rounded-md border text-xs transition-colors ${
                  subcategory === sub
                    ? 'border-[#0b63ce] bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 font-semibold'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                }`}
              >
                {sub}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Price Range */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">{t('shop.priceRange')}</h3>
        <div className="grid grid-cols-2 gap-2">
          <input
            type="number"
            min="0"
            placeholder={t('shop.min')}
            value={minPrice}
            onChange={(e) => updateParams({ minPrice: e.target.value })}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-mono font-tabular focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400"
          />
          <input
            type="number"
            min="0"
            placeholder={t('shop.max')}
            value={maxPrice}
            onChange={(e) => updateParams({ maxPrice: e.target.value })}
            className="h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 text-xs font-mono font-tabular focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400"
          />
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {[
            { label: isBn ? '৳২০হাজারের নিচে' : 'Under ৳20k', min: '', max: '20000' },
            { label: '৳20k–৳80k', min: '20000', max: '80000' },
            { label: '৳80k+', min: '80000', max: '' },
          ].map((preset) => (
            <button
              key={preset.label}
              type="button"
              onClick={() => updateParams({ minPrice: preset.min, maxPrice: preset.max })}
              className="px-2 py-1 rounded border border-slate-200 dark:border-slate-700 text-[11px] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Brands */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">{t('shop.brand')}</h3>
        <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
          {visibleBrands.map(([name, count]) => (
            <label
              key={name}
              className="flex items-center justify-between text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={selectedBrands.includes(name)}
                  onChange={() => handleToggleBrand(name)}
                  className="rounded border-slate-300 dark:border-slate-600 text-[#0b63ce] focus:ring-[#0b63ce]"
                />
                {name}
              </span>
              <span className="text-xs text-slate-400 dark:text-slate-500 font-tabular">{count}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Availability & Discounts */}
      <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
        <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('shop.availabilityOffers')}</h3>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={inStockOnly}
            onChange={(e) => updateParams({ inStock: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
          {t('shop.inStockOnly')}
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={exclusiveOnly}
            onChange={(e) => updateParams({ exclusive: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
          {t('shop.onlineExclusive')}
        </label>
        <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={preOrderOnly}
            onChange={(e) => updateParams({ preorder: e.target.checked })}
            className="rounded border-slate-300 dark:border-slate-600"
          />
          {t('shop.preOrderItems')}
        </label>
        <div className="pt-2">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
            {t('shop.minDiscount')}
          </label>
          <select
            value={minDiscount}
            onChange={(e) => updateParams({ minDiscount: Number(e.target.value) })}
            className="w-full h-9 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-white dark:bg-[#0a111f] text-slate-900 dark:text-slate-100 focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400"
          >
            <option value={0}>{t('shop.anyDiscount')}</option>
            <option value={5}>{isBn ? '৫% বা তার বেশি ছাড়' : '5% off or more'}</option>
            <option value={8}>{isBn ? '৮% বা তার বেশি ছাড়' : '8% off or more'}</option>
            <option value={10}>{isBn ? '১০% বা তার বেশি ছাড়' : '10% off or more'}</option>
            <option value={12}>{isBn ? '১২% বা তার বেশি ছাড়' : '12% off or more'}</option>
          </select>
        </div>
      </div>

      <button
        type="button"
        onClick={resetAllFilters}
        className="btn-premium-outline w-full py-2 px-3 rounded-xl text-xs"
      >
        <RotateCcw className="w-3.5 h-3.5" /> {t('shop.resetFilters')}
      </button>
    </div>
  );

  // Full brand directory mode
  if (isDisabledCategoryRoute) {
    return (
      <div className="max-w-[1380px] mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          {isBn ? 'এই ক্যাটাগরি বর্তমানে অনুপলব্ধ' : 'Category currently unavailable'}
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-6 max-w-md mx-auto">
          {isBn
            ? 'এই ক্যাটাগরি ও এর পণ্যসমূহ সাময়িকভাবে বন্ধ রাখা হয়েছে। অন্য ক্যাটাগরিগুলো দেখুন।'
            : 'This category and its products are currently hidden. Explore our other active categories.'}
        </p>
        <Link to="/shop" className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm">
          {t('pdp.browseAll')}
        </Link>
      </div>
    );
  }

  if (viewMode === 'brands') {
    return (
      <div className="max-w-[1380px] mx-auto px-4 py-8">
        <nav className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-4">
          <Link to="/" className="hover:text-slate-900 dark:hover:text-white">{t('shop.home')}</Link>
          <ChevronRight className="w-3.5 h-3.5" />
          <span className="text-slate-900 dark:text-slate-100 font-medium">{t('nav.brands')}</span>
        </nav>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">{t('shop.officialBrands')}</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1 mb-8">{t('shop.officialBrandsSub')}</p>

        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
          {activeBrands.map((brand) => {
            const count = products.filter((p) => p.brand.toLowerCase() === brand.name.toLowerCase()).length;
            return (
              <Link
                key={brand.id}
                to={`/shop?brand=${encodeURIComponent(brand.name)}&page=1`}
                className="group bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl p-5 hover:border-[#0b63ce] dark:hover:border-sky-500 hover:shadow-xs transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="h-9 flex items-center justify-start mb-2.5 transition-transform duration-200 group-hover:scale-[1.03] origin-left">
                    <BrandLogo brandId={brand.id} name={brand.name} className="h-8 max-w-[132px] w-auto" />
                  </div>
                  <h2 className="sr-only">{brand.name}</h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{brand.tagline}</p>
                </div>
                <p className="text-xs font-medium text-[#0b63ce] dark:text-sky-400 mt-4 font-tabular">
                  {count} {t('shop.products')} · {brand.origin}
                </p>
              </Link>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-[1380px] mx-auto px-4 py-6 sm:py-8">
      {/* Breadcrumbs */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-4 flex-wrap">
        <Link to="/" className="hover:text-slate-900 dark:hover:text-white">{t('shop.home')}</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link to="/shop" className="hover:text-slate-900 dark:hover:text-white">{t('shop.shop')}</Link>
        {categoryInfo && (
          <>
            <ChevronRight className="w-3.5 h-3.5" />
            <span className="text-slate-900 dark:text-slate-100 font-medium">{catName(categoryInfo.slug, categoryInfo.name)}</span>
          </>
        )}
      </nav>

      {/* Compact Image-Background Category Banner (preserves original compact height) */}
      <div
        ref={listingTopRef}
        className="scroll-mt-28 relative overflow-hidden rounded-2xl border border-slate-800/40 bg-gradient-to-r from-slate-950 via-[#0c1f3d] to-slate-900 px-5 py-5 sm:px-7 sm:py-5 mb-6 min-h-[108px] sm:min-h-[118px] flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4 shadow-sm"
      >
        {bannerImage && !bannerImgError && (
          <img
            src={bannerImage}
            alt={pageTitle}
            onError={() => setBannerImgError(true)}
            referrerPolicy="no-referrer"
            className="absolute inset-0 w-full h-full object-cover object-right sm:object-[right_center] opacity-85"
          />
        )}
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/92 via-[#091529]/76 to-slate-950/28 sm:to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-sky-400/70 via-blue-500/40 to-transparent"
        />
        <svg
          aria-hidden="true"
          viewBox="0 0 420 60"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 right-0 w-2/3 sm:w-1/2 h-10 sm:h-12 opacity-25"
        >
          <path
            d="M0,60 C110,18 220,56 320,20 C365,6 398,10 420,4 L420,60 Z"
            fill="#0ea5e9"
          />
        </svg>

        <div className="relative z-10 min-w-0">
          {categoryInfo && (
            <p className="text-[11px] font-semibold tracking-wide text-sky-300 mb-0.5">
              {catName(categoryInfo.slug, categoryInfo.name)} {isBn ? 'কালেকশন' : 'Collection'}
            </p>
          )}
          <h1 className="text-2xl sm:text-[28px] font-bold text-white tracking-tight leading-tight text-balance">
            {pageTitle}
          </h1>
          <p className="text-xs sm:text-sm text-slate-200/90 mt-1 max-w-xl leading-snug line-clamp-2 sm:line-clamp-1">
            {pageDesc}
          </p>
        </div>

        <div className="relative z-10 text-xs sm:text-sm text-slate-200 font-tabular shrink-0 self-start md:self-center">
          <span className="font-bold text-white">{result.total}</span> {t('shop.products')}
          {result.totalPages > 1 && ` · ${t('shop.pageOf')} ${result.page} ${t('shop.of')} ${result.totalPages}`}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6 items-start">
        {/* Desktop Sidebar Filters */}
        <aside className="hidden lg:block bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sticky top-28">
          {FilterPanel}
        </aside>

        {/* Main Listing Column */}
        <div className="min-w-0">
          {/* Toolbar */}
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl px-3 sm:px-4 py-3 mb-4 flex flex-wrap items-center justify-between gap-2.5 sm:gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(true)}
                className="btn-premium-outline lg:hidden h-10 px-3.5 rounded-xl text-sm"
              >
                <SlidersHorizontal className="w-4 h-4" /> {t('shop.filters')}
              </button>

              {selectedBrands.map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => handleToggleBrand(b)}
                  className="px-2.5 py-1.5 rounded-md bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 text-xs font-semibold flex items-center gap-1"
                >
                  {b} <X className="w-3 h-3" />
                </button>
              ))}
              {search && (
                <button
                  type="button"
                  onClick={() => updateParams({ search: '' })}
                  className="px-2.5 py-1.5 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold flex items-center gap-1"
                >
                  “{search}” <X className="w-3 h-3" />
                </button>
              )}
              <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
                {t('shop.perPage')}
              </span>
            </div>

            <div className="flex items-center gap-2 min-w-0">
              <label htmlFor="sort-select" className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap hidden sm:inline">
                {t('shop.sortBy')}
              </label>
              <select
                id="sort-select"
                value={sort}
                onChange={(e) => updateParams({ sort: e.target.value })}
                aria-label="Sort products"
                className="h-10 px-2.5 sm:px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0a111f] text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 focus:outline-none focus:border-[#0b63ce] dark:focus:border-sky-400 max-w-[175px] sm:max-w-none"
              >
                <option value="newest">{t('sort.newest')}</option>
                <option value="popularity">{t('sort.popularity')}</option>
                <option value="best-selling">{t('sort.bestSelling')}</option>
                <option value="price-asc">{t('sort.priceAsc')}</option>
                <option value="price-desc">{t('sort.priceDesc')}</option>
                <option value="discount">{t('sort.discount')}</option>
              </select>
            </div>
          </div>

          {/* Product Grid */}
          {result.items.length === 0 ? (
            <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-14 text-center">
              <p className="text-base font-bold text-slate-900 dark:text-slate-100">{t('shop.noProducts')}</p>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-5">{t('shop.noProductsSub')}</p>
              <button
                type="button"
                onClick={resetAllFilters}
                className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm"
              >
                {t('shop.reset')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-4">
              {result.items.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  onQuickView={setQuickViewProduct}
                />
              ))}
            </div>
          )}

          {/* Mandatory Numbered Pagination */}
          <Pagination
            page={result.page}
            totalPages={result.totalPages}
            total={result.total}
            pageSize={PAGE_SIZE}
            onPageChange={handlePageChange}
          />
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {mobileFilterOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="absolute inset-0 bg-slate-950/60"
            onClick={() => setMobileFilterOpen(false)}
          />
          <aside className="relative w-80 max-w-[86vw] bg-white dark:bg-[#0e1625] h-full shadow-2xl flex flex-col border-r border-slate-200 dark:border-slate-800">
            <div className="px-4 h-14 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('shop.filters')}</h2>
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                aria-label="Close filters"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{FilterPanel}</div>
            <div className="p-4 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => setMobileFilterOpen(false)}
                className="btn-premium-primary w-full py-2.5 rounded-xl text-sm"
              >
                {t('shop.showResults')} ({result.total})
              </button>
            </div>
          </aside>
        </div>
      )}

      <QuickViewModal product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />
    </div>
  );
}
