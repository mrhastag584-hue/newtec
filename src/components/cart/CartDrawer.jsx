import { Link } from 'react-router-dom';
import { X, Minus, Plus, Trash2, ShoppingBag, ArrowRight } from 'lucide-react';
import { useStore } from '../../context/StoreContext.jsx';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { cartService } from '../../lib/cartService.js';
import { formatBDT } from '../../lib/utils.js';
import ProductVisual from '../common/ProductVisual.jsx';

export default function CartDrawer() {
  const {
    cart,
    cartDrawerOpen,
    setCartDrawerOpen,
    updateCartQuantity,
    removeFromCart,
  } = useStore();
  const { t, isBn } = useLanguage();

  if (!cartDrawerOpen) return null;

  const totals = cartService.calculateTotals(cart);

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-slate-950/60"
        onClick={() => setCartDrawerOpen(false)}
        aria-hidden="true"
      />
      <aside
        aria-label="Shopping cart drawer"
        className="relative w-full max-w-md bg-white dark:bg-[#0e1625] h-full shadow-2xl flex flex-col border-l border-slate-200 dark:border-slate-800"
      >
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('cart.title')}</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-tabular">
              {totals.itemCount} {isBn ? 'টি পণ্য' : 'item(s)'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setCartDrawerOpen(false)}
            aria-label="Close cart"
            className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-16">
              <ShoppingBag className="w-10 h-10 text-slate-300 dark:text-slate-600 mb-3" />
              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t('cart.empty')}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 mb-5">{t('cart.emptySub')}</p>
              <Link
                to="/shop"
                onClick={() => setCartDrawerOpen(false)}
                className="btn-premium-primary px-4 py-2.5 rounded-xl text-sm"
              >
                {t('cart.explore')}
              </Link>
            </div>
          ) : (
            cart.map((item) => (
              <div key={item.variantKey} className="flex gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div className="w-20 h-20 rounded-lg border border-slate-200 dark:border-slate-700 product-stage-surface bg-sky-50 p-1.5 shrink-0">
                  <ProductVisual product={item} selectedColor={item.color} className="w-full h-full" />
                </div>
                <div className="flex-1 min-w-0">
                  <Link
                    to={`/product/${item.slug}`}
                    onClick={() => setCartDrawerOpen(false)}
                    className="text-sm font-semibold text-slate-900 dark:text-slate-100 hover:text-[#0b63ce] dark:hover:text-sky-400 line-clamp-1"
                  >
                    {item.name}
                  </Link>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                    {item.color}{item.storage ? ` · ${item.storage}` : ''}
                  </p>
                  <p className="text-sm font-mono font-tabular font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {formatBDT(item.price)}
                  </p>

                  <div className="flex items-center justify-between mt-2">
                    <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.variantKey, item.quantity - 1)}
                        aria-label="Decrease quantity"
                        className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold font-tabular text-slate-900 dark:text-slate-100">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(item.variantKey, item.quantity + 1)}
                        aria-label="Increase quantity"
                        className="w-7 h-7 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFromCart(item.variantKey)}
                      aria-label={`Remove ${item.name}`}
                      className="p-1.5 text-slate-400 hover:text-rose-500"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {cart.length > 0 && (
          <div className="p-5 border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-[#0a111f] space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600 dark:text-slate-300">{t('cart.subtotal')}</span>
              <span className="font-mono font-tabular font-bold text-slate-900 dark:text-slate-100">
                {formatBDT(totals.subtotal)}
              </span>
            </div>
            {totals.productSavings > 0 && (
              <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
                <span>{t('cart.discountSavings')}</span>
                <span className="font-mono font-tabular font-semibold">-{formatBDT(totals.productSavings)}</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <Link
                to="/cart"
                onClick={() => setCartDrawerOpen(false)}
                className="btn-premium-outline py-2.5 px-3 rounded-xl text-center text-sm"
              >
                {t('cart.viewCart')}
              </Link>
              <Link
                to="/checkout"
                onClick={() => setCartDrawerOpen(false)}
                className="btn-premium-primary py-2.5 px-3 rounded-xl text-sm"
              >
                {t('cart.checkout')} <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
