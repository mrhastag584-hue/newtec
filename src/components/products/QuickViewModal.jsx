import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { X, ShoppingCart, Heart, ArrowRight } from 'lucide-react';
import ProductVisual from '../common/ProductVisual.jsx';
import { formatBDT, getColorHex } from '../../lib/utils.js';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';

export default function QuickViewModal({ product, onClose }) {
  const { addToCart, toggleWishlist, wishlist } = useStore();
  const { t } = useLanguage();
  const [selectedColor, setSelectedColor] = useState(product?.colors?.[0] || '');
  const [selectedStorage, setSelectedStorage] = useState(product?.storage?.[0] || '');

  useEffect(() => {
    if (product) {
      setSelectedColor(product.colors?.[0] || '');
      setSelectedStorage(product.storage?.[0] || '');
    }
  }, [product]);

  if (!product) return null;
  const isSaved = wishlist.includes(product.id);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/65 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Quick view ${product.name}`}
    >
      <div
        className="w-full max-w-3xl bg-white dark:bg-[#0e1625] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden grid grid-cols-1 md:grid-cols-2"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="relative product-stage-surface bg-sky-50 p-6 flex items-center justify-center aspect-[4/3] md:aspect-auto md:min-h-[360px]">
          <ProductVisual product={product} selectedColor={selectedColor} className="w-full h-full max-h-[300px]" />
          {product.discount > 0 && (
            <span className="absolute top-4 left-4 px-2.5 py-1 text-xs font-semibold font-tabular text-white bg-[#ea580c] rounded">
              -{product.discount}%
            </span>
          )}
        </div>

        <div className="p-6 flex flex-col gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                {product.brand} · {product.subcategory}
              </p>
              <h3 className="text-xl font-bold text-slate-900 dark:text-slate-100 mt-1 leading-tight">{product.name}</h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close quick view"
              className="p-1.5 rounded-lg text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-baseline gap-2.5">
            <span className="text-2xl font-bold font-mono font-tabular text-slate-900 dark:text-slate-100">
              {formatBDT(product.price)}
            </span>
            {product.originalPrice > product.price && (
              <span className="text-sm font-mono font-tabular text-slate-400 dark:text-slate-500 line-through">
                {formatBDT(product.originalPrice)}
              </span>
            )}
          </div>

          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">{product.description}</p>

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
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-lg border transition-colors ${
                      selectedColor === color
                        ? 'border-[#0b63ce] bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 font-medium'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                    }`}
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-slate-300 dark:border-slate-600"
                      style={{ backgroundColor: getColorHex(color) }}
                    />
                    {color}
                  </button>
                ))}
              </div>
            </div>
          )}

          {product.storage?.length > 0 && (
            <div>
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">{t('card.option')}</p>
              <div className="flex flex-wrap gap-2">
                {product.storage.map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => setSelectedStorage(opt)}
                    className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
                      selectedStorage === opt
                        ? 'border-[#0b63ce] bg-blue-50 dark:bg-sky-500/15 text-[#0b63ce] dark:text-sky-300 font-medium'
                        : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                    }`}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mt-auto pt-2 flex flex-col gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  addToCart(product, { color: selectedColor, storage: selectedStorage, openDrawer: true });
                  onClose();
                }}
                className="btn-premium-primary flex-1 py-2.5 px-4 rounded-xl text-sm"
              >
                <ShoppingCart className="w-4 h-4" />
                {t('card.addToCart')}
              </button>
              <button
                type="button"
                onClick={() => toggleWishlist(product)}
                aria-label="Save to wishlist"
                className={`px-3 rounded-xl border flex items-center justify-center transition-colors ${
                  isSaved
                    ? 'border-rose-200 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-500'
                }`}
              >
                <Heart className="w-4 h-4" fill={isSaved ? 'currentColor' : 'none'} />
              </button>
            </div>
            <Link
              to={`/product/${product.slug}`}
              onClick={onClose}
              className="py-2 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-[#0b63ce] dark:hover:text-sky-400 flex items-center justify-center gap-1"
            >
              {t('card.viewSpecs')} <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
