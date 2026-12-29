import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import {
  ChevronRight,
  ShoppingCart,
  Heart,
  ShieldCheck,
  Truck,
  RotateCcw,
  Minus,
  Plus,
  Star,
  Store,
} from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { apiClient } from '../lib/apiClient.js';
import { productService } from '../lib/productService.js';
import { formatBDT, getColorHex } from '../lib/utils.js';
import ProductVisual from '../components/common/ProductVisual.jsx';
import ProductCard from '../components/products/ProductCard.jsx';

export default function ProductDetailPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const {
    products,
    activeCategories,
    addToCart,
    toggleWishlist,
    wishlist,
    recordRecentView,
    recentIds,
    addToResellerDraft,
    backendReady,
    user,
  } = useStore();
  const { t, catName, isBn } = useLanguage();

  // Strictly lookup inside globally visible products (active product + active category + active brand)
  const product = productService.getBySlug(slug, products);
  const [selectedColor, setSelectedColor] = useState('');
  const [selectedStorage, setSelectedStorage] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [galleryIdx, setGalleryIdx] = useState(0);
  const [activeTab, setActiveTab] = useState('specs');
  const [authorizedResellerPrice, setAuthorizedResellerPrice] = useState(null);

  const isActiveReseller =
    user?.role === 'reseller' &&
    (user?.resellerStatus === 'Active' || user?.resellerStatus === 'Verified');
  const isAdmin = user?.role === 'admin';
  const canViewResellerPricing = isActiveReseller || isAdmin;

  useEffect(() => {
    if (product) {
      setSelectedColor(product.colors?.[0] || 'Standard');
      setSelectedStorage(product.storage?.[0] || '');
      setQuantity(1);
      setGalleryIdx(0);
      recordRecentView(product.id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [product?.id, recordRecentView]);

  useEffect(() => {
    let cancelled = false;
    setAuthorizedResellerPrice(null);
    if (!product?.id || !canViewResellerPricing) return undefined;

    if (
      product.resellerPrice !== undefined &&
      product.resellerPrice !== null &&
      Number.isFinite(Number(product.resellerPrice)) &&
      Number(product.resellerPrice) >= 0
    ) {
      setAuthorizedResellerPrice(Number(product.resellerPrice));
    }

    if (isActiveReseller && backendReady) {
      apiClient
        .get('/api/reseller/products')
        .then((res) => {
          if (cancelled || !res?.ok || !Array.isArray(res.products)) return;
          const assigned = res.products.find((item) => item.id === product.id);
          if (
            assigned &&
            assigned.resellerPrice !== undefined &&
            assigned.resellerPrice !== null &&
            Number.isFinite(Number(assigned.resellerPrice))
          ) {
            setAuthorizedResellerPrice(Number(assigned.resellerPrice));
          } else {
            setAuthorizedResellerPrice(null);
          }
        })
        .catch(() => {
          if (!cancelled) setAuthorizedResellerPrice(null);
        });
    } else if (
      isAdmin &&
      backendReady &&
      !(product.resellerPrice !== undefined && product.resellerPrice !== null && Number.isFinite(Number(product.resellerPrice)))
    ) {
      apiClient
        .get(`/api/admin/products?pageSize=1&search=${encodeURIComponent(product.sku || product.name)}`)
        .then((res) => {
          if (cancelled || !res?.ok || !Array.isArray(res.products)) return;
          const matched = res.products.find((item) => item.id === product.id);
          if (
            matched &&
            matched.resellerPrice !== undefined &&
            matched.resellerPrice !== null &&
            Number.isFinite(Number(matched.resellerPrice))
          ) {
            setAuthorizedResellerPrice(Number(matched.resellerPrice));
          }
        })
        .catch(() => {});
    }

    return () => {
      cancelled = true;
    };
  }, [product?.id, product?.resellerPrice, product?.sku, product?.name, canViewResellerPricing, isActiveReseller, isAdmin, backendReady]);

  if (!product) {
    return (
      <div className="max-w-[1380px] mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{t('pdp.notFound')}</h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-2 mb-6">{t('pdp.notFoundSub')}</p>
        <Link to="/shop" className="btn-premium-primary px-5 py-2.5 rounded-xl text-sm">
          {t('pdp.browseAll')}
        </Link>
      </div>
    );
  }

  const isSaved = wishlist.includes(product.id);
  const categoryInfo = productService.getCategoryBySlug(product.category, activeCategories);
  const related = productService.getRelatedProducts(product, products, 4);
  const recentlyViewed = recentIds
    .filter((id) => id !== product.id)
    .map((id) => products.find((p) => p.id === id))
    .filter(Boolean)
    .slice(0, 4);

  const rawGallery = Array.isArray(product.gallery) ? product.gallery : [];
  const normalizedGallery = rawGallery
    .map((item, idx) => {
      if (typeof item === 'string') {
        return { type: 'photo', src: item, label: `Image ${idx + 1}` };
      }
      const src = item?.src || item?.url || item?.image_url || '';
      return {
        type: item?.type || (src ? 'photo' : 'vector'),
        src,
        label: item?.label || item?.altText || item?.alt_text || `View ${idx + 1}`,
      };
    })
    .filter((item) => item.type === 'vector' || Boolean(item.src));
  const galleryItems = normalizedGallery.length
    ? normalizedGallery
    : [{ type: product.image ? 'photo' : 'vector', src: product.image, label: 'Main View' }];
  const activeMedia = galleryItems[galleryIdx] || galleryItems[0];

  const handleBuyNow = () => {
    addToCart(product, { color: selectedColor, storage: selectedStorage, quantity, openDrawer: false });
    navigate('/checkout');
  };

  return (
    <div className="max-w-[1380px] mx-auto px-4 py-6 sm:py-8">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 mb-5 flex-wrap">
        <Link to="/" className="hover:text-slate-900 dark:hover:text-white">{t('shop.home')}</Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <Link to={`/category/${product.category}`} className="hover:text-slate-900 dark:hover:text-white">
          {catName(product.category, categoryInfo?.name || product.category)}
        </Link>
        <ChevronRight className="w-3.5 h-3.5" />
        <span className="text-slate-900 dark:text-slate-100 font-medium truncate max-w-xs">{product.name}</span>
      </nav>

      {/* Main PDP Split */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-5 sm:p-8 grid grid-cols-1 lg:grid-cols-2 gap-8 lg:gap-12 items-start">
        {/* Gallery */}
        <div className="space-y-3 lg:sticky lg:top-28">
          <div className="relative aspect-[4/3] product-stage-surface bg-sky-50 border border-slate-100 dark:border-slate-700/80 rounded-xl p-6 flex items-center justify-center overflow-hidden">
            {activeMedia?.type === 'photo' && activeMedia.src ? (
              <img
                src={activeMedia.src}
                alt={`${product.name} - ${activeMedia.label}`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain mix-blend-multiply brightness-[1.02] contrast-[1.02]"
              />
            ) : (
              <ProductVisual
                product={product}
                forceVector
                selectedColor={selectedColor}
                className="w-full h-full"
              />
            )}
            {product.discount > 0 && (
              <span className="absolute top-4 left-4 px-2.5 py-1 rounded bg-[#ea580c] text-white text-xs font-bold font-tabular">
                -{product.discount}%
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2.5">
            {galleryItems.map((media, idx) => (
              <button
                key={`${media.label}-${idx}`}
                type="button"
                onClick={() => setGalleryIdx(idx)}
                className={`aspect-[4/3] rounded-lg border p-2 product-stage-surface bg-sky-50 overflow-hidden flex items-center justify-center transition-colors ${
                  idx === galleryIdx
                    ? 'border-[#0b63ce] ring-1 ring-[#0b63ce]'
                    : 'border-slate-200 dark:border-slate-700 hover:border-slate-300'
                }`}
              >
                {media.type === 'photo' && media.src ? (
                  <img src={media.src} alt={media.label} className="w-full h-full object-contain mix-blend-multiply" />
                ) : (
                  <ProductVisual product={product} forceVector selectedColor={selectedColor} className="w-full h-full" />
                )}
              </button>
            ))}
          </div>
        </div>

        {/* Purchase Module */}
        <div className="space-y-5">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span className="font-semibold text-[#0b63ce] dark:text-sky-400">{product.brand}</span>
              <span aria-hidden="true">·</span>
              <span>SKU: <span className="font-mono">{product.sku}</span></span>
              {product.badge && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-slate-700 dark:text-slate-300 font-medium">{product.badge}</span>
                </>
              )}
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100 mt-1.5 tracking-tight leading-tight">
              {product.name}
            </h1>

            <div className="flex items-center gap-3 mt-2.5 text-sm flex-wrap">
              <span className="inline-flex items-center gap-1 font-semibold text-amber-500 font-tabular">
                <Star className="w-4 h-4 text-amber-500" fill="currentColor" />
                {product.rating.toFixed(1)}
              </span>
              <span className="text-slate-500 dark:text-slate-400 font-tabular">
                ({product.reviewCount} {t('pdp.reviews')})
              </span>
              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">|</span>
              <span className={product.stock > 0 ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-rose-600 dark:text-rose-400 font-semibold'}>
                {product.preOrder
                  ? t('pdp.availPreOrder')
                  : product.stock > 0
                  ? `${t('card.inStock')} (${product.stock} ${t('pdp.units')})`
                  : t('card.outOfStock')}
              </span>
            </div>
          </div>

          {/* Price Block */}
          <div className="py-4 border-y border-slate-100 dark:border-slate-800 flex flex-wrap items-baseline gap-3">
            <span className="text-3xl font-bold font-mono font-tabular text-slate-900 dark:text-slate-100">
              {formatBDT(product.price)}
            </span>
            {product.originalPrice > product.price && (
              <>
                <span className="text-base font-mono font-tabular text-slate-400 dark:text-slate-500 line-through">
                  {formatBDT(product.originalPrice)}
                </span>
                <span className="text-xs font-semibold text-[#ea580c]">
                  {t('card.save')} {formatBDT(product.originalPrice - product.price)}
                </span>
              </>
            )}
          </div>

          {/* Reseller Wholesale Pricing Row — strictly visible to authorized active resellers & admins */}
          {canViewResellerPricing && authorizedResellerPrice !== null && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-xl bg-slate-50 dark:bg-[#0a111f] border border-slate-200 dark:border-slate-800 text-xs">
              <div className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                <Store className="w-4 h-4 text-[#0b63ce] dark:text-sky-400 shrink-0" />
                <span>
                  {t('pdp.resellerPrice')}{' '}
                  <strong className="font-mono font-tabular text-slate-900 dark:text-slate-100">
                    {formatBDT(authorizedResellerPrice)}
                  </strong>
                  <span className="text-emerald-700 dark:text-emerald-400 font-semibold ml-1.5 font-tabular">
                    ({t('pdp.estProfit')} {formatBDT(Math.max(0, product.price - authorizedResellerPrice))})
                  </span>
                </span>
              </div>
              {isActiveReseller && (
                <button
                  type="button"
                  onClick={() => {
                    addToResellerDraft({ ...product, resellerPrice: authorizedResellerPrice }, product.price);
                    navigate('/reseller?tab=orders');
                  }}
                  className="text-[#0b63ce] dark:text-sky-400 font-semibold hover:underline whitespace-nowrap shrink-0"
                >
                  {t('pdp.addToResellerOrder')}
                </button>
              )}
            </div>
          )}

          {/* Color Selector */}
          {product.colors?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                {t('card.color')}: <span className="font-normal text-slate-500 dark:text-slate-400">{selectedColor}</span>
              </p>
              <div className="flex flex-wrap gap-2">
                {product.colors.map((color) => (
                  <button
                    key={color}
                    type="button"
                    onClick={() => setSelectedColor(color)}
                    className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-colors ${
                      selectedColor === color
                        ? 'border-[#0b63ce] bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                      style={{ backgroundColor: getColorHex(color) }}
                    />
                    {color}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Storage / Variant */}
          {product.storage?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">{t('pdp.config')}</p>
              <div className="flex flex-wrap gap-2">
                {product.storage.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSelectedStorage(opt)}
                    className={`px-3.5 py-2 rounded-lg border text-xs font-semibold transition-colors ${
                      selectedStorage === opt
                        ? 'border-[#0b63ce] bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Quantity + Actions */}
          <div className="space-y-3 pt-1">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden h-11">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="w-10 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <span className="px-4 text-sm font-bold font-tabular text-slate-900 dark:text-slate-100">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(product.stock || 20, q + 1))}
                  aria-label="Increase quantity"
                  className="w-10 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Plus className="w-4 h-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => addToCart(product, { color: selectedColor, storage: selectedStorage, quantity, openDrawer: true })}
                className="btn-premium-secondary flex-1 min-w-[160px] h-11 px-5 rounded-xl text-sm"
              >
                <ShoppingCart className="w-4 h-4" />
                {t('card.addToCart')}
              </button>

              <button
                type="button"
                onClick={() => toggleWishlist(product)}
                aria-label="Save to wishlist"
                className={`h-11 w-11 rounded-xl border flex items-center justify-center transition-colors ${
                  isSaved
                    ? 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-sky-300 hover:text-[#0b63ce] dark:hover:text-sky-400 hover:bg-blue-50/40 dark:hover:bg-sky-500/10'
                }`}
              >
                <Heart className="w-5 h-5" fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>

            <button
              type="button"
              onClick={handleBuyNow}
              className="btn-premium-primary w-full h-11 rounded-xl text-sm"
            >
              {t('card.buyNow')} — {formatBDT(product.price * quantity)}
            </button>
          </div>

          {/* Delivery & Warranty Highlights */}
          <div className="pt-3 grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-slate-600 dark:text-slate-400">
            <div className="flex items-start gap-2">
              <Truck className="w-4 h-4 text-[#0b63ce] dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{t('pdp.fastDelivery')}</p>
                <p>{t('pdp.fastDeliverySub')}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[#0b63ce] dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{t('pdp.verifiedWarranty')}</p>
                <p>{t('pdp.verifiedWarrantySub')}</p>
              </div>
            </div>
            <div className="flex items-start gap-2">
              <RotateCcw className="w-4 h-4 text-[#0b63ce] dark:text-sky-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-slate-900 dark:text-slate-100">{t('pdp.replacement')}</p>
                <p>{t('pdp.replacementSub')}</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs: Description, Specifications, Delivery/Warranty, Reviews */}
      <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl mt-8 overflow-hidden">
        <div className="flex items-center gap-1 border-b border-slate-200 dark:border-slate-800 px-3 sm:px-4 pt-3 touch-scroll-x no-scrollbar">
          {[
            { id: 'specs', label: t('pdp.tabSpecs') },
            { id: 'description', label: t('pdp.tabDesc') },
            { id: 'warranty', label: t('pdp.tabWarranty') },
            { id: 'reviews', label: `${t('pdp.tabReviews')} (${product.reviews?.length || 0})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-4 py-2.5 text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                activeTab === tab.id
                  ? 'border-[#0b63ce] dark:border-sky-400 text-[#0b63ce] dark:text-sky-400'
                  : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="p-6">
          {activeTab === 'specs' && (
            <dl className="divide-y divide-slate-100 dark:divide-slate-800 max-w-2xl">
              {Object.entries(product.specifications || {}).map(([key, val]) => (
                <div key={key} className="py-3 grid grid-cols-3 gap-4 text-sm">
                  <dt className="font-medium text-slate-500 dark:text-slate-400">{key}</dt>
                  <dd className="col-span-2 text-slate-900 dark:text-slate-100 font-medium">{val}</dd>
                </div>
              ))}
            </dl>
          )}

          {activeTab === 'description' && (
            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed max-w-3xl">{product.description}</p>
          )}

          {activeTab === 'warranty' && (
            <div className="space-y-3 text-sm text-slate-700 dark:text-slate-300 max-w-3xl">
              <p>
                <strong className="text-slate-900 dark:text-slate-100">
                  {isBn ? 'ওয়ারেন্টি নীতি:' : 'Warranty Policy:'}
                </strong>{' '}
                {product.warranty}
              </p>
              <p>
                <strong className="text-slate-900 dark:text-slate-100">
                  {isBn ? 'ঢাকার ভেতরে:' : 'Inside Dhaka:'}
                </strong>{' '}
                {isBn
                  ? '৳৫,০০০-এর বেশি অর্ডারে ফ্রি এক্সপ্রেস কুরিয়ার (সাধারণ ফি ৳৬০)। বিকাল ৩টার আগে অর্ডার করলে সেম-ডে ডিসপ্যাচ।'
                  : 'Free express courier on orders above ৳5,000 (standard fee ৳60). Same-day dispatch before 3:00 PM.'}
              </p>
              <p>
                <strong className="text-slate-900 dark:text-slate-100">
                  {isBn ? 'ঢাকার বাইরে:' : 'Outside Dhaka:'}
                </strong>{' '}
                {isBn
                  ? 'সারা দেশের ৬৪ জেলায় ৪৮–৭২ ঘণ্টার মধ্যে ইন্স্যুরড কুরিয়ার ডেলিভারি (৳১২০)।'
                  : 'Insured courier delivery within 48–72 hours across all 64 districts (৳120).'}
              </p>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-5 max-w-3xl">
              {(product.reviews || []).length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">{t('pdp.noReviews')}</p>
              ) : (
                product.reviews.map((rev) => (
                  <div key={rev.id} className="pb-4 border-b border-slate-100 dark:border-slate-800 last:border-b-0">
                    <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 mb-1">
                      <span className="font-semibold text-slate-900 dark:text-slate-100">{rev.author}</span>
                      <span>{rev.date}</span>
                    </div>
                    <div className="text-amber-500 text-xs mb-1.5">{'★'.repeat(rev.rating)}</div>
                    <p className="text-sm text-slate-700 dark:text-slate-300">{rev.comment}</p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-4">{t('pdp.related')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {related.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Recently Viewed */}
      {recentlyViewed.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 mb-4">{t('pdp.recent')}</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {recentlyViewed.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}

      {/* Spacer for mobile sticky purchase bar */}
      <div className="h-20 lg:hidden" aria-hidden="true" />

      {/* Sticky Mobile Bottom Purchase Bar */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-[#0e1625]/95 backdrop-blur-sm border-t border-slate-200 dark:border-slate-800 px-3 py-2.5 flex items-center justify-between gap-2.5 shadow-[0_-6px_20px_-8px_rgba(15,23,42,0.18)]">
        <div className="min-w-0">
          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{selectedStorage || product.brand}</p>
          <p className="text-base font-bold font-mono font-tabular text-slate-900 dark:text-slate-100 leading-tight">
            {formatBDT(product.price * quantity)}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => addToCart(product, { color: selectedColor, storage: selectedStorage, quantity, openDrawer: true })}
            className="btn-premium-secondary h-11 px-3.5 rounded-xl text-xs whitespace-nowrap"
          >
            <ShoppingCart className="w-4 h-4" />
            {t('card.add')}
          </button>
          <button
            type="button"
            onClick={handleBuyNow}
            className="btn-premium-primary h-11 px-4 rounded-xl text-xs whitespace-nowrap"
          >
            {t('card.buyNow')}
          </button>
        </div>
      </div>
    </div>
  );
}
