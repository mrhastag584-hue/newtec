const VARIANT_STYLES = {
  brand: {
    title: 'tv-section-title tv-section-title--brand',
    iconWrap:
      'bg-gradient-to-br from-[#0b5cc4] to-[#0ea5e9] text-white shadow-[0_6px_14px_-4px_rgba(14,116,224,0.48)] ring-1 ring-sky-200/70 dark:ring-sky-400/35',
    subtitleTint: 'text-slate-600 dark:text-slate-300',
    underline: 'from-[#0b63ce]/65 via-sky-400/35 to-transparent',
  },
  deal: {
    title: 'tv-section-title tv-section-title--deal',
    iconWrap:
      'bg-gradient-to-br from-[#c2410c] via-[#ea580c] to-[#f59e0b] text-white shadow-[0_6px_14px_-4px_rgba(234,88,12,0.5)] ring-1 ring-orange-200/75 dark:ring-orange-400/35',
    subtitleTint: 'text-slate-600 dark:text-slate-300',
    underline: 'from-[#ea580c]/70 via-amber-400/35 to-transparent',
  },
  trending: {
    title: 'tv-section-title tv-section-title--trending',
    iconWrap:
      'bg-gradient-to-br from-[#1d4ed8] via-[#2563eb] to-[#0ea5e9] text-white shadow-[0_6px_14px_-4px_rgba(37,99,235,0.48)] ring-1 ring-blue-200/75 dark:ring-blue-400/35',
    subtitleTint: 'text-slate-600 dark:text-slate-300',
    underline: 'from-[#2563eb]/65 via-sky-400/35 to-transparent',
  },
  clip: {
    title: 'tv-section-title tv-section-title--clip',
    iconWrap:
      'bg-gradient-to-br from-[#4338ca] via-[#4f46e5] to-[#0891b2] text-white shadow-[0_6px_14px_-4px_rgba(79,70,229,0.48)] ring-1 ring-indigo-200/75 dark:ring-indigo-400/35',
    subtitleTint: 'text-slate-600 dark:text-slate-300',
    underline: 'from-[#4f46e5]/65 via-cyan-400/35 to-transparent',
  },
  fresh: {
    title: 'tv-section-title tv-section-title--fresh',
    iconWrap:
      'bg-gradient-to-br from-[#047857] via-[#059669] to-[#0284c7] text-white shadow-[0_6px_14px_-4px_rgba(5,150,105,0.45)] ring-1 ring-emerald-200/75 dark:ring-emerald-400/35',
    subtitleTint: 'text-slate-600 dark:text-slate-300',
    underline: 'from-[#059669]/65 via-sky-400/35 to-transparent',
  },
  popular: {
    title: 'tv-section-title tv-section-title--popular',
    iconWrap:
      'bg-gradient-to-br from-[#b45309] via-[#d97706] to-[#ea580c] text-white shadow-[0_6px_14px_-4px_rgba(217,119,6,0.48)] ring-1 ring-amber-200/75 dark:ring-amber-400/35',
    subtitleTint: 'text-slate-600 dark:text-slate-300',
    underline: 'from-[#d97706]/70 via-amber-400/35 to-transparent',
  },
};

export function getSectionUnderlineClass(variant = 'brand') {
  return (VARIANT_STYLES[variant] || VARIANT_STYLES.brand).underline;
}

export default function SectionHeading({
  title,
  subtitle,
  icon: Icon,
  variant = 'brand',
}) {
  const styles = VARIANT_STYLES[variant] || VARIANT_STYLES.brand;

  return (
    <div className="flex items-start gap-3 sm:gap-3.5 min-w-0">
      {Icon && (
        <span
          className={`mt-0.5 w-9 h-9 sm:w-10 sm:h-10 rounded-xl flex items-center justify-center shrink-0 ${styles.iconWrap}`}
          aria-hidden="true"
        >
          <Icon className="w-4.5 h-4.5 sm:w-5 sm:h-5" strokeWidth={2.2} />
        </span>
      )}
      <div className="min-w-0">
        <h2
          className={`text-xl sm:text-[26px] font-extrabold tracking-[-0.025em] ${styles.title}`}
        >
          {title}
        </h2>
        {subtitle && (
          <p
            className={`tv-section-subtitle text-[13px] sm:text-sm font-medium mt-0.5 leading-snug ${styles.subtitleTint}`}
          >
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
}
