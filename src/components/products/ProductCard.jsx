import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Eye } from 'lucide-react';
import ProductVisual from '../common/ProductVisual.jsx';
import { formatBDT } from '../../lib/utils.js';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';

export default function ProductCard({ product, onQuickView }) {
  const { addToCart, toggleWishlist, wishlist } = useStore();
  const { t } = useLanguage();
  const isSaved = wishlist.includes(product.id);
  const inStock = product.stock > 0;

  return (
    <article className="product-card-wave group flex flex-col h-full rounded-2xl overflow-hidden">
      {/* Creative curved/wave showcase stage */}
      <div className="relative aspect-[4/3] product-stage-surface px-4 pt-4 pb-6 overflow-hidden">
        {/* Subtle decorative curve glow behind media */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-8 -right-8 w-28 h-28 rounded-full bg-sky-400/14 blur-2xl transition-opacity duration-300 opacity-75 group-hover:opacity-100"
        />

        <Link to={`/product/${product.slug}`} className="relative block w-full h-full">
          <ProductVisual
            product={product}
            className="w-full h-full transition-transform duration-300 ease-out group-hover:scale-[1.045]"
          />
        </Link>

        {product.discount > 0 && (
          <span className="absolute top-2.5 left-2.5 z-20 px-2 py-0.5 text-[11px] font-bold font-tabular text-white bg-gradient-to-r from-[#ea580c] to-[#f97316] rounded-md shadow-sm">
            -{product.discount}%
          </span>
        )}

        <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            onClick={() => toggleWishlist(product)}
            aria-label={isSaved ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
            className={`w-8 h-8 flex items-center justify-center rounded-xl border backdrop-blur-sm transition-all duration-200 ${
              isSaved
                ? 'bg-rose-50/95 border-rose-200 text-rose-600 shadow-xs'
                : 'bg-white/88 border-slate-200/90 text-slate-600 hover:text-[#0b63ce] hover:border-sky-300 hover:bg-white'
            }`}
          >
            <Heart className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
          </button>
          {onQuickView && (
            <button
              type="button"
              onClick={() => onQuickView(product)}
              aria-label={`Quick view ${product.name}`}
              className="w-8 h-8 flex items-center justify-center rounded-xl border bg-white/88 backdrop-blur-sm border-slate-200/90 text-slate-600 hover:text-[#0b63ce] hover:border-sky-300 hover:bg-white transition-all duration-200 opacity-100 md:opacity-0 md:group-hover:opacity-100 focus:opacity-100"
            >
              <Eye className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Restrained wave contour bridging media stage into card body */}
        <svg
          aria-hidden="true"
          viewBox="0 0 360 28"
          preserveAspectRatio="none"
          className="pointer-events-none absolute bottom-0 left-0 right-0 w-full h-5 sm:h-6 z-10"
        >
          <path
            d="M0,14 C75,28 155,0 245,12 C295,19 332,16 360,8 L360,28 L0,28 Z"
            fill="var(--card-wave-fill)"
          />
          <path
            d="M0,14 C75,28 155,0 245,12 C295,19 332,16 360,8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.25"
            className="text-sky-300/80 dark:text-sky-400/70 transition-colors duration-300 group-hover:text-sky-500"
          />
        </svg>
      </div>

      {/* Content */}
      <div className="relative z-10 flex flex-1 flex-col bg-white dark:bg-[#0e1625] px-3 sm:px-3.5 pt-1 pb-3 sm:pb-3.5 gap-1.5 sm:gap-2 transition-colors duration-200">
        <div className="flex items-center justify-between gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="font-medium truncate">{product.brand}</span>
          {product.badge && (
            <span className="text-[#0b63ce] dark:text-sky-400 font-semibold whitespace-nowrap shrink-0 hidden sm:inline">
              {product.badge}
            </span>
          )}
        </div>

        <Link
          to={`/product/${product.slug}`}
          className="text-[13px] sm:text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug line-clamp-2 min-h-[2.35rem] sm:min-h-[2.5rem] hover:text-[#0b63ce] dark:hover:text-sky-400 transition-colors"
        >
          {product.name}
        </Link>

        <div className="mt-auto pt-1.5 flex flex-col gap-1.5 sm:gap-2">
          <div className="flex items-baseline gap-1.5 sm:gap-2 flex-wrap">
            <span className="text-sm sm:text-[15px] font-bold font-mono font-tabular text-slate-900 dark:text-white">
              {formatBDT(product.price)}
            </span>
            {product.originalPrice > product.price && (
              <span className="text-[11px] sm:text-xs font-mono font-tabular text-slate-400 dark:text-slate-500 line-through">
                {formatBDT(product.originalPrice)}
              </span>
            )}
          </div>

          <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
            <span className={inStock ? 'text-emerald-700 dark:text-emerald-400 font-medium truncate' : 'text-rose-600 dark:text-rose-400 font-medium truncate'}>
              {product.preOrder ? t('card.preOrder') : inStock ? `${t('card.inStock')} (${product.stock})` : t('card.outOfStock')}
            </span>
            <span className="text-amber-500 font-semibold font-tabular shrink-0">
              {product.rating.toFixed(1)} ★
            </span>
          </div>

          <button
            type="button"
            disabled={!inStock && !product.preOrder}
            onClick={() => addToCart(product, { openDrawer: true })}
            className="btn-premium-cart w-full mt-1 min-h-[40px] py-2 px-2.5 sm:px-3 rounded-xl text-xs"
          >
            <ShoppingCart className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{product.preOrder ? t('card.preOrder') : inStock ? t('card.addToCart') : t('card.unavailable')}</span>
          </button>
        </div>
      </div>
    </article>
  );
}
