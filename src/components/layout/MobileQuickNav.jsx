import { Link, useLocation } from 'react-router-dom';
import { Award, Sparkles, Tag, Clock } from 'lucide-react';
import { QUICK_ACCESS_LINKS } from '../../data/categories.js';
import { useLanguage } from '../../context/LanguageContext.jsx';

export const QUICK_ICON_MAP = {
  brands: Award,
  exclusive: Sparkles,
  offers: Tag,
  preorder: Clock,
};

function isQuickLinkActive(key, pathname, searchParams) {
  if (pathname !== '/shop') return false;
  switch (key) {
    case 'brands':
      return searchParams.get('view') === 'brands';
    case 'exclusive':
      return searchParams.get('exclusive') === 'true';
    case 'offers':
      return Number(searchParams.get('minDiscount')) > 0;
    case 'preorder':
      return searchParams.get('preorder') === 'true';
    default:
      return false;
  }
}

export default function MobileQuickNav() {
  const { pathname, search } = useLocation();
  const { isBn, t } = useLanguage();

  // Keep Admin tables, forms, and drawers completely unobstructed
  if (pathname.startsWith('/admin')) return null;

  const searchParams = new URLSearchParams(search);

  return (
    <nav
      aria-label={t('nav.quickAccess')}
      className="tv-mobile-quick-nav xl:hidden fixed inset-x-3 z-40 mx-auto max-w-md rounded-2xl border border-sky-200/80 dark:border-sky-400/25 bg-white/92 dark:bg-[#0c1424]/92 backdrop-blur-xl shadow-[0_12px_32px_-8px_rgba(11,99,206,0.22),0_4px_12px_-4px_rgba(15,23,42,0.12)] dark:shadow-[0_14px_34px_-8px_rgba(2,6,23,0.72),0_0_24px_-6px_rgba(14,165,233,0.22)]"
    >
      <div className="grid grid-cols-4 gap-1 p-1.5">
        {QUICK_ACCESS_LINKS.map((item) => {
          const Icon = QUICK_ICON_MAP[item.key];
          const active = isQuickLinkActive(item.key, pathname, searchParams);
          const fullLabel = t(`nav.${item.key}`, item.label);
          const compactLabel =
            item.key === 'exclusive'
              ? isBn
                ? 'এক্সক্লুসিভ'
                : 'Exclusive'
              : fullLabel;

          return (
            <Link
              key={item.key}
              to={item.to}
              aria-label={fullLabel}
              aria-current={active ? 'page' : undefined}
              title={fullLabel}
              className={`group relative flex flex-col items-center justify-center gap-1 min-w-0 min-h-[54px] px-1 py-1.5 rounded-xl transition-all duration-200 active:scale-[0.96] ${
                active
                  ? 'bg-gradient-to-b from-sky-50 to-blue-100/80 dark:from-sky-500/22 dark:to-blue-600/14 text-[#0b63ce] dark:text-sky-300 ring-1 ring-sky-300/75 dark:ring-sky-400/40'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-sky-50/70 dark:hover:bg-slate-800/60 hover:text-[#0b63ce] dark:hover:text-sky-300'
              }`}
            >
              {Icon && (
                <span
                  className={`relative flex items-center justify-center w-6 h-6 rounded-lg transition-transform duration-200 group-hover:-translate-y-0.5 ${
                    active ? 'tv-quick-nav-icon-wrap--active' : 'tv-quick-nav-icon-wrap'
                  }`}
                >
                  <Icon
                    className={`w-[19px] h-[19px] shrink-0 transition-all duration-200 ${
                      active ? 'tv-quick-nav-icon tv-quick-nav-icon--active' : 'tv-quick-nav-icon'
                    }`}
                    strokeWidth={active ? 2.15 : 1.85}
                  />
                </span>
              )}
              <span
                className={`w-full text-center text-[10.5px] sm:text-[11px] leading-tight truncate tracking-[-0.01em] ${
                  active ? 'font-bold' : 'font-semibold'
                }`}
              >
                {compactLabel}
              </span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
