import { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Play,
  X,
  ShieldCheck,
  Truck,
  CreditCard,
  Headphones,
  Store,
  ShoppingCart,
  LayoutGrid,
  Zap,
  Flame,
  Clapperboard,
  Sparkles,
  Award,
  BookOpen,
  Clock,
  Mail,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { visibilityService } from '../lib/visibilityService.js';
import BrandLogo from '../components/common/BrandLogo.jsx';
import {
  HERO_SLIDES,
  PROMO_DUO_BANNERS,
  VIDEO_REELS,
  TECH_BLOGS,
  SERVICE_BENEFITS,
} from '../data/banners.js';
import { formatBDT } from '../lib/utils.js';
import HeroSlider from '../components/home/HeroSlider.jsx';
import ProductSection from '../components/home/ProductSection.jsx';
import SectionHeading, { getSectionUnderlineClass } from '../components/home/SectionHeading.jsx';
import QuickViewModal from '../components/products/QuickViewModal.jsx';
import ProductVisual from '../components/common/ProductVisual.jsx';
import CategoryIcon from '../components/common/CategoryIcon.jsx';

const BENEFIT_ICON_MAP = {
  ShieldCheck,
  Truck,
  CreditCard,
  Headphones,
};

export default function HomePage() {
  const {
    products,
    activeCategories,
    activeBrands,
    homepageSections,
    siteSettings,
    addToCart,
    showToast,
  } = useStore();
  const { t, catName, isBn } = useLanguage();
  const [trendingTab, setTrendingTab] = useState('all');
  const [quickViewProduct, setQuickViewProduct] = useState(null);
  const [activeReel, setActiveReel] = useState(null);
  const [newsletterEmail, setNewsletterEmail] = useState('');
  const [countdown, setCountdown] = useState({ h: 5, m: 42, s: 18 });
  const [failedCatImages, setFailedCatImages] = useState(() => new Set());

  useEffect(() => {
    const id = window.setInterval(() => {
      setCountdown((prev) => {
        if (prev.s > 0) return { ...prev, s: prev.s - 1 };
        if (prev.m > 0) return { ...prev, m: prev.m - 1, s: 59 };
        if (prev.h > 0) return { h: prev.h - 1, m: 59, s: 59 };
        return { h: 6, m: 0, s: 0 };
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const activeCategorySlugs = useMemo(
    () => new Set(activeCategories.map((c) => c.slug)),
    [activeCategories]
  );

  // Filter trending tabs so disabled categories never appear as filter tabs
  const trendingTabs = useMemo(() => {
    const base = [
      { value: 'all', label: t('tab.all') },
      { value: 'phones', label: t('tab.phones') },
      { value: 'laptops', label: t('tab.laptops') },
      { value: 'sounds', label: t('tab.audio') },
      { value: 'smart-watches', label: t('tab.watches') },
    ];
    return base.filter((tab) => tab.value === 'all' || activeCategorySlugs.has(tab.value));
  }, [t, activeCategorySlugs]);

  const effectiveTrendingTab =
    trendingTab === 'all' || activeCategorySlugs.has(trendingTab) ? trendingTab : 'all';

  const flashSaleProducts = products.filter((p) => p.flashSale).slice(0, 10);
  const trendingProducts = products
    .filter((p) => p.trending && (effectiveTrendingTab === 'all' || p.category === effectiveTrendingTab))
    .slice(0, 10);
  const newArrivals = products.filter((p) => p.newArrival).slice(0, 10);
  const mostPopular = products
    .filter((p) => p.bestSelling)
    .sort((a, b) => (b.reviewCount || 0) - (a.reviewCount || 0))
    .slice(0, 10);
  const featuredProducts = products.filter((p) => p.featured).slice(0, 10);
  const hotDeal = products.find((p) => p.hotDeal) || products[3] || products[0];

  // Only show video reels whose linked product is currently globally visible
  const visibleReels = useMemo(
    () => VIDEO_REELS.filter((reel) => products.some((p) => p.slug === reel.productSlug)),
    [products]
  );

  const visiblePromoDuo = useMemo(
    () =>
      PROMO_DUO_BANNERS.filter((banner) => {
        const match = String(banner.ctaLink || '').match(/^\/category\/([^/?]+)/);
        if (match) return activeCategorySlugs.has(match[1]);
        return true;
      }),
    [activeCategorySlugs]
  );

  const monitorsActive = activeCategorySlugs.has('monitors');

  const orderedVisibleSections = useMemo(
    () => visibilityService.getVisibleHomepageSections(homepageSections),
    [homepageSections]
  );

  const handleNewsletter = (e) => {
    e.preventDefault();
    if (!newsletterEmail.trim()) return;
    showToast(
      isBn
        ? `${newsletterEmail.trim()} টেকভল্ট আপডেটে সাবস্ক্রাইব করা হয়েছে`
        : `Subscribed ${newsletterEmail.trim()} to TechVault updates`,
      'success'
    );
    setNewsletterEmail('');
  };

  const renderSection = (sec) => {
    const heading = isBn ? sec.customTitleBn || sec.nameBn : sec.customTitle || sec.name;

    switch (sec.id) {
      case 'hero_banner': {
        const configuredSlides = Array.isArray(siteSettings?.heroSlides) && siteSettings.heroSlides.length > 0
          ? siteSettings.heroSlides
              .filter((s) => s && s.isActive !== false && (s.image || s.imageUrl || s.image_url))
              .sort((a, b) => Number(a.displayOrder ?? a.display_order ?? 0) - Number(b.displayOrder ?? b.display_order ?? 0))
              .map((s) => ({
                ...s,
                image: s.image || s.imageUrl || s.image_url,
                ctaLink: s.ctaLink || s.cta_link || '/shop',
              }))
          : HERO_SLIDES;
        return <HeroSlider key={sec.id} slides={configuredSlides.length > 0 ? configuredSlides : HERO_SLIDES} />;
      }

      case 'category_showcase':
        if (activeCategories.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-11">
            <div className="relative flex items-end justify-between gap-3 mb-5 pb-3.5 border-b border-slate-200 dark:border-slate-800">
              <SectionHeading
                title={sec.customTitle || sec.customTitleBn ? heading : t('home.shopByCat')}
                subtitle={
                  isBn
                    ? `${activeCategories.length}টি সক্রিয় ক্যাটাগরিতে যাচাইকৃত হার্ডওয়্যার ব্রাউজ করুন।`
                    : `Browse verified hardware across ${activeCategories.length} active departments.`
                }
                icon={LayoutGrid}
                variant="brand"
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 -bottom-px h-[2px] w-44 sm:w-64 rounded-full bg-gradient-to-r ${getSectionUnderlineClass('brand')}`}
              />
              <Link
                to="/shop"
                className="text-sm font-semibold text-[#0b63ce] dark:text-sky-400 hover:text-[#084ca0] dark:hover:text-sky-300 flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                {isBn ? 'সব দেখুন' : 'Browse All'} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5 sm:gap-3">
              {activeCategories.map((cat) => {
                const count = products.filter((p) => p.category === cat.slug).length;
                return (
                  <Link
                    key={cat.slug}
                    to={`/category/${cat.slug}`}
                    className="group bg-white dark:bg-[#0e1625] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-2 sm:p-2.5 pb-3 flex flex-col items-center text-center transition-all duration-200 hover:border-[#0b63ce]/50 dark:hover:border-sky-500/60 hover:shadow-sm"
                  >
                    <div className="w-full aspect-square rounded-xl product-stage-surface bg-sky-50 p-2 sm:p-2.5 flex items-center justify-center overflow-hidden mb-2.5">
                      {cat.image && !failedCatImages.has(cat.slug) ? (
                        <img
                          src={cat.image}
                          alt={catName(cat.slug, cat.name)}
                          loading="lazy"
                          onError={() =>
                            setFailedCatImages((prev) => {
                              if (prev.has(cat.slug)) return prev;
                              const next = new Set(prev);
                              next.add(cat.slug);
                              return next;
                            })
                          }
                          className="w-full h-full object-contain object-center mix-blend-multiply brightness-[1.03] contrast-[1.03] transition-transform duration-300 group-hover:scale-105"
                        />
                      ) : (
                        <CategoryIcon name={cat.icon} className="w-6 h-6 text-[#0b63ce]" strokeWidth={1.75} />
                      )}
                    </div>
                    <span className="text-[12px] sm:text-[13px] font-semibold text-slate-900 dark:text-slate-100 leading-snug tracking-[-0.01em] group-hover:text-[#0b63ce] dark:group-hover:text-sky-400 transition-colors line-clamp-1">
                      {catName(cat.slug, cat.name)}
                    </span>
                    <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 font-tabular mt-0.5">
                      {count} {isBn ? 'টি পণ্য' : 'items'}
                    </span>
                  </Link>
                );
              })}
            </div>
          </section>
        );

      case 'special_offers':
        if (flashSaleProducts.length === 0) return null;
        return (
          <ProductSection
            key={sec.id}
            id="flash-sale"
            title={sec.customTitle || sec.customTitleBn ? heading : (isBn ? 'ফ্ল্যাশ সেল' : 'Flash Sale')}
            subtitle={
              isBn
                ? 'ফ্ল্যাগশিপ ফোন, অডিও ও চার্জারে সীমিত সময়ের বিশেষ ছাড়।'
                : 'Limited-time price drops across flagship phones, audio, and chargers.'
            }
            headingVariant="deal"
            headingIcon={Zap}
            seeAllLink="/shop?minDiscount=8"
            products={flashSaleProducts}
            onQuickView={setQuickViewProduct}
            headerRight={
              <div className="flex items-center gap-1.5 text-xs font-mono font-tabular">
                <span className="text-slate-500 dark:text-slate-400 font-sans mr-1">
                  {isBn ? 'শেষ হতে বাকি' : 'Ends in'}
                </span>
                <span className="px-2 py-1 rounded bg-[#ea580c] text-white font-semibold">
                  {String(countdown.h).padStart(2, '0')}h
                </span>
                <span className="px-2 py-1 rounded bg-[#ea580c] text-white font-semibold">
                  {String(countdown.m).padStart(2, '0')}m
                </span>
                <span className="px-2 py-1 rounded bg-[#ea580c] text-white font-semibold">
                  {String(countdown.s).padStart(2, '0')}s
                </span>
              </div>
            }
          />
        );

      case 'promo_duo_banners':
        if (visiblePromoDuo.length === 0) return null;
        return (
          <section
            key={sec.id}
            className="max-w-[1380px] mx-auto px-3 sm:px-4 mt-10 sm:mt-12 grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5"
          >
            {visiblePromoDuo.map((banner) => (
              <Link
                key={banner.id}
                to={banner.ctaLink}
                className="group relative overflow-hidden rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-900 min-h-[250px] sm:min-h-[290px] flex items-end shadow-xs hover:shadow-lg transition-all duration-300"
              >
                <img
                  src={banner.image}
                  alt={banner.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover object-center transition-transform duration-700 ease-out group-hover:scale-105"
                />
                <div
                  className={`absolute inset-0 bg-gradient-to-r ${banner.overlay} transition-opacity duration-300`}
                />
                <div className="relative z-10 w-full p-6 sm:p-8 flex flex-col justify-between min-h-[250px] sm:min-h-[290px]">
                  <div className="max-w-xs sm:max-w-sm">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300">
                      {banner.kicker}
                    </p>
                    <h3 className="text-2xl sm:text-[28px] font-extrabold text-white leading-[1.15] mt-2 tracking-tight text-balance">
                      {banner.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-slate-200/90 mt-2.5 leading-relaxed">
                      {banner.subtitle}
                    </p>
                  </div>

                  <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-2 min-h-[40px] px-4 py-2 rounded-lg bg-white text-slate-900 text-xs sm:text-sm font-semibold group-hover:bg-[#0b63ce] group-hover:text-white transition-colors duration-200">
                      {banner.ctaLabel}
                      <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                    {banner.meta && (
                      <span className="text-xs font-mono font-tabular font-semibold text-white/90">
                        {banner.meta}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            ))}
          </section>
        );

      case 'trending_products':
        if (trendingProducts.length === 0) return null;
        return (
          <ProductSection
            key={sec.id}
            id="trending"
            title={sec.customTitle || sec.customTitleBn ? heading : t('home.trending')}
            subtitle={t('home.trendingSub')}
            headingVariant="trending"
            headingIcon={Flame}
            seeAllLink="/shop?sort=popularity"
            products={trendingProducts}
            onQuickView={setQuickViewProduct}
            activeTab={effectiveTrendingTab}
            onTabChange={setTrendingTab}
            tabs={trendingTabs}
          />
        );

      case 'clip_to_cart':
        if (visibleReels.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-12">
            <div className="relative flex items-end justify-between gap-3 mb-5 pb-3.5 border-b border-slate-200 dark:border-slate-800">
              <SectionHeading
                title={sec.customTitle || sec.customTitleBn ? heading : t('home.clipToCart')}
                subtitle={t('home.clipToCartSub')}
                icon={Clapperboard}
                variant="clip"
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 -bottom-px h-[2px] w-44 sm:w-64 rounded-full bg-gradient-to-r ${getSectionUnderlineClass('clip')}`}
              />
              <Link to="/shop" className="text-sm font-semibold text-[#0b63ce] dark:text-sky-400 flex items-center gap-1 whitespace-nowrap shrink-0">
                {t('home.shopAll')} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {visibleReels.map((reel) => {
                const matchedProduct = products.find((p) => p.slug === reel.productSlug);
                return (
                  <div
                    key={reel.id}
                    className="group bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => setActiveReel(reel)}
                      className="relative aspect-[16/10] bg-slate-900 overflow-hidden text-left"
                    >
                      <img
                        src={reel.image}
                        alt={reel.title}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105 opacity-90"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/75 via-transparent to-transparent" />
                      <span className="absolute top-3 right-3 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[11px] font-mono font-tabular">
                        {reel.duration}
                      </span>
                      <div className="absolute inset-0 flex items-center justify-center">
                        <span className="w-11 h-11 rounded-full bg-white/95 text-slate-900 flex items-center justify-center shadow-lg group-hover:scale-110 transition-transform">
                          <Play className="w-5 h-5 ml-0.5" fill="currentColor" />
                        </span>
                      </div>
                    </button>
                    <div className="p-3.5 flex flex-col flex-1 gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2">
                        {reel.title}
                      </h3>
                      <div className="mt-auto flex items-center justify-between gap-2 pt-1">
                        <span className="text-sm font-mono font-tabular font-bold text-slate-900 dark:text-slate-100">
                          {formatBDT(reel.price)}
                        </span>
                        {matchedProduct && (
                          <button
                            type="button"
                            onClick={() => addToCart(matchedProduct, { openDrawer: true })}
                            className="btn-premium-cart px-3 py-1.5 rounded-lg text-xs"
                          >
                            <ShoppingCart className="w-3.5 h-3.5" /> {t('card.add')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );

      case 'brand_showcase':
        if (activeBrands.length === 0) return null;
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-12">
            <div className="flex items-end justify-between mb-4 pb-3 border-b border-slate-200 dark:border-slate-800">
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                {sec.customTitle || sec.customTitleBn ? heading : t('home.shopByBrand')}
              </h2>
              <Link to="/shop?view=brands" className="text-sm font-semibold text-[#0b63ce] dark:text-sky-400 flex items-center gap-1">
                {t('home.allBrands')} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-7 gap-2.5">
              {activeBrands.map((brand) => (
                <Link
                  key={brand.id}
                  to={`/shop?brand=${encodeURIComponent(brand.name)}&page=1`}
                  title={brand.name}
                  className="group bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-3.5 flex flex-col items-center justify-center text-center gap-1.5 hover:border-[#0b63ce] dark:hover:border-sky-500 hover:shadow-xs transition-all"
                >
                  <div className="h-8 w-full flex items-center justify-center transition-transform duration-200 group-hover:scale-105">
                    <BrandLogo brandId={brand.id} name={brand.name} className="h-7 max-w-[116px] w-auto" />
                  </div>
                  <span className="text-[11px] font-medium text-slate-400 dark:text-slate-500 line-clamp-1">
                    {brand.origin}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        );

      case 'new_arrivals':
        if (newArrivals.length === 0) return null;
        return (
          <ProductSection
            key={sec.id}
            id="new-arrivals"
            title={sec.customTitle || sec.customTitleBn ? heading : t('home.newArrivals')}
            subtitle={t('home.newArrivalsSub')}
            headingVariant="fresh"
            headingIcon={Sparkles}
            seeAllLink="/shop?sort=newest"
            products={newArrivals}
            onQuickView={setQuickViewProduct}
          />
        );

      case 'promo_workspace_reseller':
        return (
          <section
            key={sec.id}
            className={`max-w-[1380px] mx-auto px-4 mt-12 grid grid-cols-1 ${
              monitorsActive ? 'lg:grid-cols-3' : 'lg:grid-cols-1'
            } gap-4`}
          >
            {monitorsActive && (
              <div className="lg:col-span-2 relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 min-h-[240px] flex items-center bg-slate-900">
                <img
                  src="/src/assets/images/promo_workspace_banner_1798018741393.jpg"
                  alt="Minimalist desk setup"
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-950/60 to-transparent" />
                <div className="relative z-10 p-7 sm:p-10 max-w-md">
                  <p className="text-xs font-semibold text-sky-300 mb-2">
                    {isBn ? 'ডিসপ্লে ও ওয়ার্কস্টেশন' : 'Displays & Workstations'}
                  </p>
                  <h3 className="text-2xl sm:text-3xl font-bold text-white leading-tight">
                    {isBn
                      ? 'ক্যালিব্রেটেড মনিটরে আপনার হোম অফিস আপগ্রেড করুন'
                      : 'Upgrade your home office with calibrated monitors'}
                  </h3>
                  <Link
                    to="/category/monitors"
                    className="mt-5 inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-white text-slate-900 hover:bg-slate-100 text-sm font-semibold transition-colors"
                  >
                    {isBn ? 'মনিটর দেখুন' : 'Shop Monitors'} <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-blue-200 dark:border-sky-500/30 bg-[#0b63ce] dark:bg-gradient-to-br dark:from-[#0b5cc4] dark:to-[#0f2952] text-white p-7 flex flex-col justify-between min-h-[240px]">
              <div>
                <div className="w-10 h-10 rounded-lg bg-white/15 flex items-center justify-center mb-4">
                  <Store className="w-5 h-5" />
                </div>
                <h3 className="text-2xl font-bold leading-tight">
                  {t('home.resellerBannerTitle')}
                </h3>
                <p className="text-sm text-blue-100 mt-2 leading-relaxed">
                  {t('home.resellerBannerDesc')}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 mt-6">
                <Link
                  to="/reseller"
                  className="px-4 py-2 rounded-lg bg-white text-[#0b63ce] text-sm font-semibold hover:bg-blue-50 transition-colors"
                >
                  {t('home.resellerBannerCta')}
                </Link>
              </div>
            </div>
          </section>
        );

      case 'best_selling':
        if (mostPopular.length === 0) return null;
        return (
          <ProductSection
            key={sec.id}
            id="popular"
            title={sec.customTitle || sec.customTitleBn ? heading : (isBn ? 'সবচেয়ে জনপ্রিয়' : 'Most Popular')}
            subtitle={isBn ? 'যাচাইকৃত ক্রেতাদের সেরা পছন্দের পণ্য।' : 'Top reviewed picks from verified buyers.'}
            headingVariant="popular"
            headingIcon={Award}
            seeAllLink="/shop?sort=best-selling"
            products={mostPopular}
            onQuickView={setQuickViewProduct}
          />
        );

      case 'hot_deal':
        if (!hotDeal) return null;
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-12">
            <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-2">
              <div className="product-stage-surface bg-sky-50 p-8 sm:p-12 flex items-center justify-center min-h-[300px]">
                <ProductVisual product={hotDeal} className="w-full max-w-md aspect-[4/3]" />
              </div>
              <div className="p-7 sm:p-10 lg:p-12 flex flex-col justify-center">
                <p className="text-xs font-semibold text-[#ea580c] uppercase tracking-wider mb-2">
                  {t('home.hotDeal')}
                </p>
                <h2 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 leading-tight">
                  {hotDeal.name}
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-300 mt-3 leading-relaxed max-w-lg">
                  {hotDeal.description}
                </p>
                <div className="flex items-baseline gap-3 mt-5 flex-wrap">
                  <span className="text-3xl font-bold font-mono font-tabular text-slate-900 dark:text-slate-100">
                    {formatBDT(hotDeal.price)}
                  </span>
                  <span className="text-base font-mono font-tabular text-slate-400 dark:text-slate-500 line-through">
                    {formatBDT(hotDeal.originalPrice)}
                  </span>
                  <span className="px-2 py-0.5 text-xs font-semibold text-white bg-[#ea580c] rounded">
                    {t('card.save')} {formatBDT(hotDeal.originalPrice - hotDeal.price)}
                  </span>
                </div>
                <div className="flex flex-wrap gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => addToCart(hotDeal, { openDrawer: true })}
                    className="btn-premium-primary px-6 py-3 rounded-xl text-sm"
                  >
                    <ShoppingCart className="w-4 h-4" />
                    {t('card.addToCart')}
                  </button>
                  <Link
                    to={`/product/${hotDeal.slug}`}
                    className="btn-premium-outline px-6 py-3 rounded-xl text-sm"
                  >
                    {t('card.viewDetails')}
                  </Link>
                </div>
              </div>
            </div>
          </section>
        );

      case 'featured_products':
        if (featuredProducts.length === 0) return null;
        return (
          <ProductSection
            key={sec.id}
            id="featured"
            title={sec.customTitle || sec.customTitleBn ? heading : t('home.featured')}
            subtitle={t('home.featuredSub')}
            seeAllLink="/shop"
            products={featuredProducts}
            onQuickView={setQuickViewProduct}
          />
        );

      case 'tech_blogs':
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-14">
            <div className="relative flex items-end justify-between gap-3 mb-6 pb-3.5 border-b border-slate-200 dark:border-slate-800">
              <SectionHeading
                title={sec.customTitle || sec.customTitleBn ? heading : t('home.blogs')}
                subtitle={t('home.blogsSub')}
                icon={BookOpen}
                variant="brand"
              />
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute left-0 -bottom-px h-[2px] w-44 sm:w-64 rounded-full bg-gradient-to-r ${getSectionUnderlineClass('brand')}`}
              />
              <Link
                to="/shop"
                className="hidden sm:inline-flex text-sm font-semibold text-[#0b63ce] dark:text-sky-400 hover:text-[#084ca0] dark:hover:text-sky-300 items-center gap-1 whitespace-nowrap shrink-0"
              >
                {t('home.shopAll')} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
              {TECH_BLOGS.map((blog) => (
                <article
                  key={blog.id}
                  className="group relative bg-white dark:bg-[#0e1625] border border-slate-200/90 dark:border-slate-800 rounded-2xl overflow-hidden flex flex-col shadow-[0_6px_24px_-16px_rgba(15,23,42,0.18)] dark:shadow-[0_10px_28px_-16px_rgba(2,6,23,0.75)] hover:border-sky-400/70 dark:hover:border-sky-500/60 hover:-translate-y-1 hover:shadow-[0_18px_36px_-18px_rgba(11,99,206,0.3)] transition-all duration-300"
                >
                  <div className="relative aspect-[16/10] bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <img
                      src={blog.image}
                      alt={blog.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-slate-950/65 via-slate-950/10 to-transparent" />
                    <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-slate-950/70 backdrop-blur-xs text-[11px] font-semibold tracking-wide text-sky-200 border border-white/15">
                      {blog.category}
                    </span>
                    <span className="absolute bottom-3 right-3 inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-950/70 backdrop-blur-xs text-[11px] font-medium text-white/95">
                      <Clock className="w-3 h-3 text-sky-300" />
                      {blog.readTime}
                    </span>
                  </div>

                  <div className="p-5 sm:p-6 flex flex-col flex-1">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                      {blog.date}
                    </p>
                    <h3 className="text-base sm:text-[17px] font-bold text-slate-900 dark:text-slate-100 mt-2 leading-snug group-hover:text-[#0b63ce] dark:group-hover:text-sky-300 transition-colors">
                      {blog.title}
                    </h3>
                    <p className="text-sm text-slate-600 dark:text-slate-300/90 mt-2.5 leading-relaxed line-clamp-3">
                      {blog.excerpt}
                    </p>
                    <div className="mt-auto pt-4">
                      <div className="h-px bg-gradient-to-r from-slate-200 via-slate-100 to-transparent dark:from-slate-800 dark:via-slate-800/60 dark:to-transparent mb-3.5" />
                      <Link
                        to={blog.relatedLink}
                        className="text-sm font-semibold text-[#0b63ce] dark:text-sky-400 hover:text-[#084ca0] dark:hover:text-sky-300 inline-flex items-center gap-1.5"
                      >
                        <span>{t('home.exploreGear')}</span>
                        <ArrowRight className="w-4 h-4 transition-transform duration-200 group-hover:translate-x-1" />
                      </Link>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        );

      case 'service_benefits': {
        const benefitThemes = [
          'from-[#0b5cc4] to-[#0ea5e9] shadow-[0_10px_20px_-8px_rgba(14,116,224,0.55)]',
          'from-[#059669] to-[#0ea5e9] shadow-[0_10px_20px_-8px_rgba(5,150,105,0.5)]',
          'from-[#4338ca] to-[#2563eb] shadow-[0_10px_20px_-8px_rgba(67,56,202,0.5)]',
          'from-[#d97706] to-[#ea580c] shadow-[0_10px_20px_-8px_rgba(234,88,12,0.5)]',
        ];
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-14">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {SERVICE_BENEFITS.map((item, idx) => {
                const Icon = BENEFIT_ICON_MAP[item.icon] || ShieldCheck;
                const theme = benefitThemes[idx % benefitThemes.length];
                return (
                  <div
                    key={item.id}
                    className="group relative overflow-hidden bg-white dark:bg-[#0e1625] border border-slate-200/90 dark:border-slate-800 rounded-2xl p-5 sm:p-6 flex gap-4 items-start shadow-[0_6px_22px_-16px_rgba(15,23,42,0.16)] dark:shadow-[0_10px_26px_-16px_rgba(2,6,23,0.72)] hover:border-sky-400/60 dark:hover:border-sky-500/50 hover:-translate-y-0.5 transition-all duration-250"
                  >
                    <div
                      className={`w-12 h-12 rounded-xl bg-gradient-to-br ${theme} text-white flex items-center justify-center shrink-0 transition-transform duration-250 group-hover:scale-105`}
                    >
                      <Icon className="w-5.5 h-5.5" strokeWidth={2.1} />
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-[15px] font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.title}
                      </h3>
                      <p className="text-xs sm:text-[13px] text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
                        {item.description}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      }

      case 'newsletter':
        return (
          <section key={sec.id} className="max-w-[1380px] mx-auto px-4 mt-14">
            <div className="relative overflow-hidden rounded-3xl border border-sky-300/40 dark:border-sky-500/25 bg-gradient-to-br from-[#08245a] via-[#0b5cc4] to-[#0ea5e9] dark:from-[#071630] dark:via-[#0b3c8a] dark:to-[#0c4a6e] p-7 sm:p-10 lg:p-12 shadow-[0_20px_50px_-24px_rgba(11,99,206,0.55)]">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-sky-300/25 blur-3xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-24 -left-16 w-64 h-64 rounded-full bg-blue-950/35 blur-3xl"
              />

              <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6 lg:gap-10">
                <div className="flex items-start gap-4 max-w-xl">
                  <div className="w-12 h-12 rounded-2xl bg-white/15 border border-white/25 backdrop-blur-xs text-white flex items-center justify-center shrink-0 shadow-inner">
                    <Mail className="w-5.5 h-5.5" strokeWidth={2} />
                  </div>
                  <div>
                    <h2 className="text-xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
                      {sec.customTitle || sec.customTitleBn ? heading : t('home.newsletterTitle')}
                    </h2>
                    <p className="text-sm sm:text-[15px] text-sky-100/90 mt-1.5 leading-relaxed">
                      {t('home.newsletterSub')}
                    </p>
                  </div>
                </div>

                <form
                  onSubmit={handleNewsletter}
                  className="flex flex-col sm:flex-row gap-2.5 w-full lg:w-auto lg:min-w-[420px]"
                >
                  <input
                    type="email"
                    required
                    value={newsletterEmail}
                    onChange={(e) => setNewsletterEmail(e.target.value)}
                    placeholder={t('home.newsletterPlaceholder')}
                    className="h-12 px-4 rounded-xl border border-white/30 bg-white/95 dark:bg-slate-950/75 text-slate-900 dark:text-slate-100 placeholder:text-slate-500 dark:placeholder:text-slate-400 text-sm flex-1 focus:outline-none focus:ring-2 focus:ring-sky-300/80 shadow-sm"
                  />
                  <button
                    type="submit"
                    className="btn-premium-secondary h-12 px-6 rounded-xl text-sm whitespace-nowrap shrink-0"
                  >
                    {t('home.subscribe')}
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>
          </section>
        );

      default:
        return null;
    }
  };

  return (
    <div className="pb-6">
      {orderedVisibleSections.map((sec) => renderSection(sec))}

      {/* Quick View Modal */}
      <QuickViewModal product={quickViewProduct} onClose={() => setQuickViewProduct(null)} />

      {/* Clip-to-Cart Modal */}
      {activeReel && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/70 backdrop-blur-[2px]"
          onClick={() => setActiveReel(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-xl bg-white dark:bg-[#0e1625] border border-transparent dark:border-slate-800 rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-video bg-slate-900">
              <img src={activeReel.image} alt={activeReel.title} className="w-full h-full object-cover" />
              <button
                type="button"
                onClick={() => setActiveReel(null)}
                aria-label="Close preview"
                className="absolute top-3 right-3 p-2 rounded-full bg-slate-900/80 text-white hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6">
              <p className="text-xs font-semibold text-[#0b63ce] dark:text-sky-400">
                {isBn ? 'প্রোডাক্ট ক্লিপ' : 'Product Clip'} · {activeReel.duration}
              </p>
              <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-1">{activeReel.title}</h3>
              <p className="text-sm text-slate-600 dark:text-slate-300 mt-2">{activeReel.summary}</p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
                <div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{activeReel.productName}</p>
                  <p className="text-lg font-bold font-mono font-tabular text-slate-900 dark:text-slate-100">
                    {formatBDT(activeReel.price)}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    to={`/product/${activeReel.productSlug}`}
                    onClick={() => setActiveReel(null)}
                    className="btn-premium-outline px-4 py-2 rounded-xl text-sm"
                  >
                    {t('card.viewProduct')}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      const prod = products.find((p) => p.slug === activeReel.productSlug);
                      if (prod) addToCart(prod, { openDrawer: true });
                      setActiveReel(null);
                    }}
                    className="btn-premium-primary px-4 py-2 rounded-xl text-sm"
                  >
                    {t('card.addToCart')}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
