import { Link, useLocation } from 'react-router-dom';
import { MapPin, Phone, Mail } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.jsx';
import { useStore } from '../../context/StoreContext.jsx';

export default function Footer() {
  const { t, catName } = useLanguage();
  const { activeCategories, siteSettings } = useStore();
  const { pathname } = useLocation();
  const logoUrl = siteSettings?.logoUrl || '';
  const isAdminRoute = pathname.startsWith('/admin');

  return (
    <footer
      className={`relative overflow-hidden bg-gradient-to-b from-[#0b1324] via-[#091120] to-[#050914] dark:from-[#040812] dark:to-[#02050b] text-slate-300 mt-16 border-t border-slate-800/80 ${
        isAdminRoute ? '' : 'tv-footer-bottom-clearance'
      }`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-sky-500/70 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-56 bg-[radial-gradient(55%_60%_at_50%_0%,rgba(14,165,233,0.12),transparent_70%)]"
      />

      <div className="relative z-10 max-w-[1380px] mx-auto px-4 py-14 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-9">
        <div className="lg:col-span-2 space-y-5">
          <Link
            to="/"
            className="text-[28px] font-extrabold tracking-tight text-white inline-flex items-center gap-2.5 drop-shadow-[0_2px_10px_rgba(56,189,248,0.25)]"
            style={{ fontFamily: 'Plus Jakarta Sans, sans-serif' }}
          >
            {logoUrl ? (
              <img
                src={logoUrl}
                alt={siteSettings?.storeName || 'TechVault'}
                className="h-9 max-w-[180px] object-contain"
              />
            ) : (
              <>
                Tech<span className="bg-gradient-to-r from-sky-300 to-blue-400 bg-clip-text text-transparent">Vault</span>
              </>
            )}
          </Link>
          <p className="text-sm text-slate-400 max-w-sm leading-relaxed">
            {t('footer.desc')}
          </p>
          <div className="space-y-2.5 text-xs text-slate-300/90">
            <p className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-lg bg-slate-800/90 border border-slate-700/70 text-sky-400 flex items-center justify-center shrink-0">
                <MapPin className="w-3.5 h-3.5" />
              </span>
              {t('footer.location')}
            </p>
            <p className="flex items-center gap-3 font-tabular">
              <span className="w-7 h-7 rounded-lg bg-slate-800/90 border border-slate-700/70 text-sky-400 flex items-center justify-center shrink-0">
                <Phone className="w-3.5 h-3.5" />
              </span>
              {t('footer.hours')}
            </p>
            <p className="flex items-center gap-3">
              <span className="w-7 h-7 rounded-lg bg-slate-800/90 border border-slate-700/70 text-sky-400 flex items-center justify-center shrink-0">
                <Mail className="w-3.5 h-3.5" />
              </span>
              support@techvault.com.bd
            </p>
          </div>
        </div>

        <div>
          <h3 className="text-sm font-bold text-white tracking-wide mb-2">{t('footer.categories')}</h3>
          <span className="block h-[2px] w-8 rounded-full bg-gradient-to-r from-sky-400 to-blue-500 mb-4" aria-hidden="true" />
          <ul className="space-y-2.5 text-sm text-slate-400">
            {activeCategories.slice(0, 6).map((cat) => (
              <li key={cat.slug}>
                <Link
                  to={`/category/${cat.slug}`}
                  className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150"
                >
                  {catName(cat.slug, cat.name)}
                </Link>
              </li>
            ))}
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-bold text-white tracking-wide mb-2">{t('footer.customerCare')}</h3>
          <span className="block h-[2px] w-8 rounded-full bg-gradient-to-r from-sky-400 to-blue-500 mb-4" aria-hidden="true" />
          <ul className="space-y-2.5 text-sm text-slate-400">
            <li><Link to="/shop" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.allProducts')}</Link></li>
            <li><Link to="/shop?minDiscount=5" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.offersDeals')}</Link></li>
            <li><Link to="/account" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.trackOrder')}</Link></li>
            <li><Link to="/cart" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.shoppingCart')}</Link></li>
            <li><Link to="/login" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.warrantyLogin')}</Link></li>
          </ul>
        </div>

        <div>
          <h3 className="text-sm font-bold text-white tracking-wide mb-2">{t('footer.portals')}</h3>
          <span className="block h-[2px] w-8 rounded-full bg-gradient-to-r from-sky-400 to-blue-500 mb-4" aria-hidden="true" />
          <ul className="space-y-2.5 text-sm text-slate-400">
            <li><Link to="/register" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.becomeReseller')}</Link></li>
            <li><Link to="/login" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('auth.signInBtn')}</Link></li>
            <li><Link to="/shop" className="inline-block hover:text-sky-300 hover:translate-x-0.5 transition-all duration-150">{t('footer.allProducts')}</Link></li>
          </ul>
        </div>
      </div>

      <div className="relative z-10 border-t border-slate-800/80 bg-slate-950/35">
        <div className="max-w-[1380px] mx-auto px-4 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <p>© {new Date().getFullYear()} {t('footer.rights')}</p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            {[t('footer.cod'), 'bKash', 'Nagad', 'Visa / Mastercard'].map((method) => (
              <span
                key={method}
                className="px-2.5 py-1 rounded-md bg-slate-900/90 border border-slate-700/70 text-[11px] font-semibold text-slate-300"
              >
                {method}
              </span>
            ))}
          </div>
        </div>
      </div>
    </footer>
  );
}
