import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext.jsx';

export default function Pagination({ page, totalPages, total, pageSize, onPageChange }) {
  const { t } = useLanguage();
  if (total === 0) return null;

  const startItem = (page - 1) * pageSize + 1;
  const endItem = Math.min(page * pageSize, total);

  const pages = [];
  for (let i = 1; i <= totalPages; i += 1) {
    pages.push(i);
  }

  return (
    <nav
      aria-label="Product pagination"
      className="mt-8 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-4"
    >
      <p className="text-sm text-slate-600 dark:text-slate-400 font-tabular">
        {t('page.showing')}{' '}
        <span className="font-semibold text-slate-900 dark:text-slate-100">{startItem}–{endItem}</span>{' '}
        {t('shop.of')}{' '}
        <span className="font-semibold text-slate-900 dark:text-slate-100">{total}</span>{' '}
        {t('shop.products')}
      </p>

      <div className="flex items-center gap-1.5 flex-wrap justify-center">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          aria-label="Previous page"
          className="btn-premium-outline h-10 px-2.5 sm:px-3 rounded-xl text-sm whitespace-nowrap"
        >
          <ChevronLeft className="w-4 h-4" />
          <span className="hidden sm:inline">{t('page.prev')}</span>
        </button>

        {pages.map((num) => (
          <button
            key={num}
            type="button"
            onClick={() => onPageChange(num)}
            aria-current={num === page ? 'page' : undefined}
            className={`h-10 min-w-[2.5rem] px-2.5 rounded-xl text-sm font-semibold font-tabular ${
              num === page ? 'btn-premium-primary' : 'btn-premium-outline'
            }`}
          >
            {num}
          </button>
        ))}

        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          aria-label="Next page"
          className="btn-premium-outline h-10 px-2.5 sm:px-3 rounded-xl text-sm whitespace-nowrap"
        >
          <span className="hidden sm:inline">{t('page.next')}</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </nav>
  );
}
