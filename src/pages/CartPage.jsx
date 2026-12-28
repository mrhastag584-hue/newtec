import { Link } from 'react-router-dom';
import { Minus, Plus, Trash2, ShoppingBag, ArrowRight, ArrowLeft } from 'lucide-react';
import { useStore } from '../context/StoreContext.jsx';
import { useLanguage } from '../context/LanguageContext.jsx';
import { cartService } from '../lib/cartService.js';
import { formatBDT } from '../lib/utils.js';
import ProductVisual from '../components/common/ProductVisual.jsx';

export default function CartPage() {
  const { cart, updateCartQuantity, removeFromCart, clearCart } = useStore();
  const { t } = useLanguage();
  const totals = cartService.calculateTotals(cart);

  return (
    <div className="max-w-[1380px] mx-auto px-4 py-8">
      <div className="flex items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-slate-100">{t('cart.pageTitle')}</h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 font-tabular">
            {totals.itemCount} {t('cart.itemsInCart')}
          </p>
        </div>
        {cart.length > 0 && (
          <button
            type="button"
            onClick={clearCart}
            className="text-xs font-semibold text-rose-600 dark:text-rose-400 hover:underline"
          >
            {t('cart.clear')}
          </button>
        )}
      </div>

      {cart.length === 0 ? (
        <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl py-20 px-6 text-center">
          <ShoppingBag className="w-12 h-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100">{t('cart.emptyPage')}</h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 mb-6">{t('cart.emptySub')}</p>
          <Link
            to="/shop"
            className="btn-premium-primary px-6 py-3 rounded-xl text-sm"
          >
            {t('cart.continue')} <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-6 items-start">
          <div className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl divide-y divide-slate-100 dark:divide-slate-800">
            {cart.map((item) => (
              <div key={item.variantKey} className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-4">
                <Link
                  to={`/product/${item.slug}`}
                  className="w-24 h-24 rounded-xl border border-slate-200 dark:border-slate-700 product-stage-surface bg-sky-50 p-2 shrink-0"
                >
                  <ProductVisual product={item} selectedColor={item.color} className="w-full h-full" />
                </Link>

                <div className="flex-1 min-w-0">
                  <p className="text-xs text-slate-500 dark:text-slate-400">{item.brand}</p>
                  <Link
                    to={`/product/${item.slug}`}
                    className="text-base font-bold text-slate-900 dark:text-slate-100 hover:text-[#0b63ce] dark:hover:text-sky-400 line-clamp-1"
                  >
                    {item.name}
                  </Link>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {item.color}{item.storage ? ` · ${item.storage}` : ''}
                  </p>
                  <div className="flex items-baseline gap-2 mt-2">
                    <span className="text-sm font-mono font-tabular font-bold text-slate-900 dark:text-slate-100">
                      {formatBDT(item.price)}
                    </span>
                    {item.originalPrice > item.price && (
                      <span className="text-xs font-mono font-tabular text-slate-400 dark:text-slate-500 line-through">
                        {formatBDT(item.originalPrice)}
                      </span>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4">
                  <div className="flex items-center border border-slate-200 dark:border-slate-700 rounded-lg overflow-hidden h-10 shrink-0">
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.variantKey, item.quantity - 1)}
                      aria-label="Decrease quantity"
                      className="w-9 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="px-2.5 sm:px-3 text-xs font-bold font-tabular text-slate-900 dark:text-slate-100">
                      {item.quantity}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.variantKey, item.quantity + 1)}
                      aria-label="Increase quantity"
                      className="w-9 h-full flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <p className="text-sm font-mono font-tabular font-bold text-slate-900 dark:text-slate-100 min-w-0 sm:min-w-[92px] text-right">
                    {formatBDT(item.price * item.quantity)}
                  </p>

                  <button
                    type="button"
                    onClick={() => removeFromCart(item.variantKey)}
                    aria-label="Remove item"
                    className="w-10 h-10 flex items-center justify-center rounded-lg text-slate-400 hover:text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-500/10 shrink-0"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <aside className="bg-white dark:bg-[#0e1625] border border-slate-200 dark:border-slate-800 rounded-2xl p-6 space-y-4 lg:sticky lg:top-28">
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 pb-3 border-b border-slate-100 dark:border-slate-800">
              {t('cart.orderSummary')}
            </h2>
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">
                  {t('cart.subtotal')} ({totals.itemCount})
                </span>
                <span className="font-mono font-tabular font-semibold text-slate-900 dark:text-slate-100">
                  {formatBDT(totals.subtotal)}
                </span>
              </div>
              {totals.productSavings > 0 && (
                <div className="flex justify-between text-emerald-700 dark:text-emerald-400">
                  <span>{t('cart.discounts')}</span>
                  <span className="font-mono font-tabular font-semibold">-{formatBDT(totals.productSavings)}</span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600 dark:text-slate-300">{t('cart.delivery')}</span>
                <span className="text-slate-500 dark:text-slate-400">{t('cart.calcAtCheckout')}</span>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 flex justify-between items-baseline">
              <span className="text-sm font-bold text-slate-900 dark:text-slate-100">{t('cart.estTotal')}</span>
              <span className="text-xl font-bold font-mono font-tabular text-slate-900 dark:text-slate-100">
                {formatBDT(totals.total)}
              </span>
            </div>

            <Link
              to="/checkout"
              className="btn-premium-primary w-full py-3 rounded-xl text-sm"
            >
              {t('cart.proceedCheckout')} <ArrowRight className="w-4 h-4" />
            </Link>

            <Link
              to="/shop"
              className="btn-premium-outline w-full py-2.5 rounded-xl text-xs"
            >
              <ArrowLeft className="w-3.5 h-3.5" /> {t('cart.continue')}
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
