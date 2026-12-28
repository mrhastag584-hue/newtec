import { Check, Zap, Flame, Sparkles, Award, Star, X } from 'lucide-react';

/**
 * Maps the 5 Homepage Section Tags directly to the existing boolean columns on
 * `public.products` (`001_initial_schema.sql`). Zero schema changes required.
 */
export const HOMEPAGE_SECTION_TAGS = [
  {
    key: 'flashSale',
    dbColumn: 'is_flash_sale',
    sectionId: 'special_offers',
    labelEn: 'Flash Sale',
    labelBn: 'ফ্ল্যাশ সেল',
    badgeLabel: 'Flash Sale',
    icon: Zap,
    activeClass:
      'border-orange-400 bg-orange-50 text-orange-700 dark:border-orange-500/70 dark:bg-orange-500/15 dark:text-orange-300',
  },
  {
    key: 'trending',
    dbColumn: 'is_trending',
    sectionId: 'trending_products',
    labelEn: 'Trending Now',
    labelBn: 'ট্রেন্ডিং পণ্য',
    badgeLabel: 'Trending',
    icon: Flame,
    activeClass:
      'border-sky-400 bg-sky-50 text-[#0b63ce] dark:border-sky-400/70 dark:bg-sky-500/15 dark:text-sky-300',
  },
  {
    key: 'newArrival',
    dbColumn: 'is_new_arrival',
    sectionId: 'new_arrivals',
    labelEn: 'New Arrivals',
    labelBn: 'নতুন কালেকশন',
    badgeLabel: 'New Arrival',
    icon: Sparkles,
    activeClass:
      'border-emerald-400 bg-emerald-50 text-emerald-700 dark:border-emerald-500/70 dark:bg-emerald-500/15 dark:text-emerald-300',
  },
  {
    key: 'bestSelling',
    dbColumn: 'is_best_selling',
    sectionId: 'best_selling',
    labelEn: 'Most Popular',
    labelBn: 'সবচেয়ে জনপ্রিয়',
    badgeLabel: 'Most Popular',
    icon: Award,
    activeClass:
      'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-500/70 dark:bg-amber-500/15 dark:text-amber-300',
  },
  {
    key: 'featured',
    dbColumn: 'is_featured',
    sectionId: 'featured_products',
    labelEn: 'Featured Products',
    labelBn: 'ফিচার্ড পণ্য',
    badgeLabel: 'Featured',
    icon: Star,
    activeClass:
      'border-indigo-400 bg-indigo-50 text-indigo-700 dark:border-indigo-400/70 dark:bg-indigo-500/15 dark:text-indigo-300',
  },
];

export function getEmptySectionFlags() {
  return {
    flashSale: false,
    trending: false,
    newArrival: false,
    bestSelling: false,
    featured: false,
  };
}

export function extractSectionFlags(product) {
  return {
    flashSale: Boolean(product?.flashSale),
    trending: Boolean(product?.trending),
    newArrival: Boolean(product?.newArrival),
    bestSelling: Boolean(product?.bestSelling),
    featured: Boolean(product?.featured),
  };
}

export function getPrimaryBadgeFromSectionFlags(flags) {
  const firstSelected = HOMEPAGE_SECTION_TAGS.find((tag) => Boolean(flags?.[tag.key]));
  return firstSelected ? firstSelected.badgeLabel : '';
}

export default function HomepageSectionTagSelector({ value, onChange, isBn = false }) {
  const flags = extractSectionFlags(value);
  const selectedCount = HOMEPAGE_SECTION_TAGS.filter((tag) => flags[tag.key]).length;

  const toggleTag = (key) => {
    const nextFlags = {
      ...flags,
      [key]: !flags[key],
    };
    onChange(nextFlags, getPrimaryBadgeFromSectionFlags(nextFlags));
  };

  const clearAll = () => {
    const cleared = getEmptySectionFlags();
    onChange(cleared, '');
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0a111f] p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            {isBn ? 'হোমপেজ সেকশন ট্যাগ' : 'Homepage Section Tags'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isBn
              ? 'একাধিক ট্যাগ নির্বাচন করলে পণ্যটি সংশ্লিষ্ট প্রতিটি হোমপেজ সেকশনে দেখাবে।'
              : 'Select one or more sections where this product should appear on the homepage.'}
          </p>
        </div>
        <div className="flex items-center gap-2 text-[11px] shrink-0">
          <span className="font-semibold text-slate-600 dark:text-slate-300 font-tabular">
            {isBn ? `${selectedCount}টি নির্বাচিত` : `${selectedCount} selected`}
          </span>
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={clearAll}
              className="inline-flex items-center gap-0.5 font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 transition-colors"
            >
              <X className="w-3 h-3" />
              {isBn ? 'মুছুন' : 'Clear'}
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2" role="group" aria-label={isBn ? 'হোমপেজ সেকশন ট্যাগ' : 'Homepage Section Tags'}>
        {HOMEPAGE_SECTION_TAGS.map((tag) => {
          const Icon = tag.icon;
          const active = flags[tag.key];
          return (
            <button
              key={tag.key}
              type="button"
              aria-pressed={active}
              onClick={() => toggleTag(tag.key)}
              className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-semibold transition-all duration-150 ${
                active
                  ? `${tag.activeClass} shadow-xs`
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-[#0e1625] text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {active ? (
                <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2.4} />
              ) : (
                <Icon className="w-3.5 h-3.5 opacity-70 shrink-0" strokeWidth={1.9} />
              )}
              <span>{isBn ? tag.labelBn : tag.labelEn}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
