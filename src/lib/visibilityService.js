import { CATEGORIES, applyCategoryAssetFallback } from '../data/categories.js';
import { BRANDS } from '../data/brands.js';
import { readStorage, writeStorage } from './utils.js';

/**
 * Centralized Global Website Visibility Service.
 *
 * Phase 1 persists visibility rules in localStorage so changes apply immediately
 * across storefront, navigation, search, filters, product URLs, and Reseller Portal.
 *
 * Phase 2 (Supabase / PostgreSQL) migration note:
 * Replace load/save methods with server queries against `categories`, `brands`,
 * `homepage_sections`, and `products` tables enforcing `is_active = true` via RLS
 * and API-level policies so hidden entities are never leaked to public clients.
 */

const CATEGORIES_KEY = 'techvault_categories_v1';
const BRANDS_KEY = 'techvault_brands_v1';
const SECTIONS_KEY = 'techvault_homepage_sections_v1';

export const DEFAULT_HOMEPAGE_SECTIONS = [
  {
    id: 'hero_banner',
    name: 'Hero Banner',
    nameBn: 'হিরো ব্যানার',
    description: 'Top 4-slide promotional carousel slider.',
    descriptionBn: 'শীর্ষের ৪টি স্লাইডের প্রমোশনাল ক্যারোসেল।',
    isActive: true,
    displayOrder: 1,
    critical: true,
  },
  {
    id: 'category_showcase',
    name: 'Category Showcase',
    nameBn: 'ক্যাটাগরি শোকেস',
    description: 'Shop by Category product image grid.',
    descriptionBn: 'পণ্যের ছবিসহ ক্যাটাগরি গ্রিড।',
    isActive: true,
    displayOrder: 2,
    critical: true,
  },
  {
    id: 'special_offers',
    name: 'Special Offers (Flash Sale)',
    nameBn: 'স্পেশাল অফার (ফ্ল্যাশ সেল)',
    description: 'Countdown flash sale product strip.',
    descriptionBn: 'কাউন্টডাউনসহ ফ্ল্যাশ সেল পণ্য তালিকা।',
    isActive: true,
    displayOrder: 3,
    critical: false,
  },
  {
    id: 'promo_duo_banners',
    name: 'Promotional Offer Banners',
    nameBn: 'প্রমোশনাল অফার ব্যানার',
    description: 'Editorial side-by-side campaign banners.',
    descriptionBn: 'পাশাপাশি দুটি ক্যাম্পেইন ব্যানার।',
    isActive: true,
    displayOrder: 4,
    critical: false,
  },
  {
    id: 'trending_products',
    name: 'Trending Products',
    nameBn: 'ট্রেন্ডিং পণ্য',
    description: 'Tabbed trending products showcase.',
    descriptionBn: 'ট্যাবসহ ট্রেন্ডিং পণ্য প্রদর্শনী।',
    isActive: true,
    displayOrder: 5,
    critical: false,
  },
  {
    id: 'clip_to_cart',
    name: 'Clip to Cart Showcase',
    nameBn: 'ক্লিপ টু কার্ট ভিডিও',
    description: 'Quick product preview video cards.',
    descriptionBn: 'দ্রুত প্রোডাক্ট প্রিভিউ ভিডিও কার্ড।',
    isActive: true,
    displayOrder: 6,
    critical: false,
  },
  {
    id: 'brand_showcase',
    name: 'Brand Showcase',
    nameBn: 'ব্র্যান্ড শোকেস',
    description: 'Shop by Brand logo grid.',
    descriptionBn: 'লোগোসহ ব্র্যান্ড অনুযায়ী কেনাকাটার সেকশন।',
    isActive: true,
    displayOrder: 7,
    critical: true,
  },
  {
    id: 'new_arrivals',
    name: 'New Arrivals',
    nameBn: 'নতুন কালেকশন',
    description: 'Latest hardware launches and arrivals.',
    descriptionBn: 'সর্বশেষ লঞ্চ হওয়া নতুন পণ্য।',
    isActive: true,
    displayOrder: 8,
    critical: false,
  },
  {
    id: 'promo_workspace_reseller',
    name: 'Workspace & Reseller Banners',
    nameBn: 'ওয়ার্কস্পেস ও রিসেলার ব্যানার',
    description: 'Monitors banner and wholesale reseller CTA card.',
    descriptionBn: 'মনিটর ব্যানার ও রিসেলার প্রোগ্রাম কার্ড।',
    isActive: true,
    displayOrder: 9,
    critical: false,
  },
  {
    id: 'best_selling',
    name: 'Best Selling Products',
    nameBn: 'সর্বাধিক বিক্রিত পণ্য',
    description: 'Most popular and top-reviewed products.',
    descriptionBn: 'সবচেয়ে জনপ্রিয় ও সর্বাধিক বিক্রিত পণ্য।',
    isActive: true,
    displayOrder: 10,
    critical: false,
  },
  {
    id: 'hot_deal',
    name: 'Hot Deal of the Day',
    nameBn: 'আজকের সেরা ডিল',
    description: 'Single spotlight daily deal block.',
    descriptionBn: 'একক স্পটলাইট ডেইলি ডিল সেকশন।',
    isActive: true,
    displayOrder: 11,
    critical: false,
  },
  {
    id: 'featured_products',
    name: 'Featured Products',
    nameBn: 'ফিচার্ড পণ্য',
    description: 'Curated flagship picks grid.',
    descriptionBn: 'বাছাইকৃত ফ্ল্যাগশিপ পণ্যের গ্রিড।',
    isActive: true,
    displayOrder: 12,
    critical: false,
  },
  {
    id: 'tech_blogs',
    name: 'Latest Technology Blogs',
    nameBn: 'সর্বশেষ প্রযুক্তি ব্লগ',
    description: 'Editorial buying guides and comparisons.',
    descriptionBn: 'প্রযুক্তি গাইড ও তুলনামূলক ব্লগ।',
    isActive: true,
    displayOrder: 13,
    critical: false,
  },
  {
    id: 'service_benefits',
    name: 'Service Benefits',
    nameBn: 'সেবার সুবিধাসমূহ',
    description: 'Warranty, delivery, payment, and support strip.',
    descriptionBn: 'ওয়ারেন্টি, ডেলিভারি, পেমেন্ট ও সাপোর্ট তথ্য।',
    isActive: true,
    displayOrder: 14,
    critical: false,
  },
  {
    id: 'newsletter',
    name: 'Newsletter Subscription',
    nameBn: 'নিউজলেটার সাবস্ক্রিপশন',
    description: 'Email signup banner for price drop alerts.',
    descriptionBn: 'দাম কমার অ্যালার্টের জন্য ইমেইল সাইনআপ।',
    isActive: true,
    displayOrder: 15,
    critical: false,
  },
];

function normalizeCategory(cat, idx = 0) {
  const withMedia = applyCategoryAssetFallback(cat);
  return {
    ...withMedia,
    isActive: withMedia.isActive !== false,
    displayOrder: Number.isFinite(Number(withMedia.displayOrder)) ? Number(withMedia.displayOrder) : idx + 1,
  };
}

function normalizeBrand(brand, idx = 0) {
  return {
    ...brand,
    isActive: brand.isActive !== false,
    displayOrder: Number.isFinite(Number(brand.displayOrder)) ? Number(brand.displayOrder) : idx + 1,
  };
}

function normalizeSection(sec, idx = 0) {
  return {
    ...sec,
    isActive: sec.isActive !== false,
    displayOrder: Number.isFinite(Number(sec.displayOrder)) ? Number(sec.displayOrder) : idx + 1,
  };
}

export const visibilityService = {
  loadCategories() {
    const saved = readStorage(CATEGORIES_KEY, null);
    if (Array.isArray(saved) && saved.length > 0) {
      return saved.map(normalizeCategory).sort((a, b) => a.displayOrder - b.displayOrder);
    }
    return CATEGORIES.map(normalizeCategory);
  },

  saveCategories(list) {
    const normalized = list.map(normalizeCategory).sort((a, b) => a.displayOrder - b.displayOrder);
    writeStorage(CATEGORIES_KEY, normalized);
    return normalized;
  },

  loadBrands() {
    const saved = readStorage(BRANDS_KEY, null);
    if (Array.isArray(saved) && saved.length > 0) {
      return saved.map(normalizeBrand).sort((a, b) => a.displayOrder - b.displayOrder);
    }
    return BRANDS.map(normalizeBrand);
  },

  saveBrands(list) {
    const normalized = list.map(normalizeBrand).sort((a, b) => a.displayOrder - b.displayOrder);
    writeStorage(BRANDS_KEY, normalized);
    return normalized;
  },

  sortByOrder(list = []) {
    return [...(Array.isArray(list) ? list : [])].sort(
      (a, b) => (Number(a?.displayOrder) || 999) - (Number(b?.displayOrder) || 999)
    );
  },

  mergeHomepageSections(remoteList) {
    if (!Array.isArray(remoteList) || remoteList.length === 0) {
      return DEFAULT_HOMEPAGE_SECTIONS.map(normalizeSection).sort((a, b) => a.displayOrder - b.displayOrder);
    }
    const map = new Map(remoteList.filter((s) => s && s.id).map((s) => [s.id, s]));
    const merged = DEFAULT_HOMEPAGE_SECTIONS.map((def, idx) => {
      const existing = map.get(def.id);
      if (!existing) return normalizeSection(def, idx);
      return normalizeSection(
        {
          ...def,
          isActive: existing.isActive !== false,
          displayOrder: Number.isFinite(Number(existing.displayOrder))
            ? Number(existing.displayOrder)
            : def.displayOrder,
          customTitle: typeof existing.customTitle === 'string' ? existing.customTitle : '',
          customTitleBn: typeof existing.customTitleBn === 'string' ? existing.customTitleBn : '',
        },
        idx
      );
    });
    return merged.sort((a, b) => a.displayOrder - b.displayOrder);
  },

  toPersistedHomepageSections(list = []) {
    return this.mergeHomepageSections(list).map((sec, idx) => ({
      id: sec.id,
      isActive: sec.isActive !== false,
      displayOrder: Number.isFinite(Number(sec.displayOrder)) && Number(sec.displayOrder) >= 1
        ? Math.floor(Number(sec.displayOrder))
        : idx + 1,
      customTitle: typeof sec.customTitle === 'string' ? sec.customTitle.trim() : '',
      customTitleBn: typeof sec.customTitleBn === 'string' ? sec.customTitleBn.trim() : '',
    }));
  },

  loadSections() {
    const saved = readStorage(SECTIONS_KEY, null);
    if (Array.isArray(saved) && saved.length > 0) {
      return this.mergeHomepageSections(saved);
    }
    return DEFAULT_HOMEPAGE_SECTIONS.map(normalizeSection);
  },

  saveSections(list) {
    const normalized = this.mergeHomepageSections(list);
    writeStorage(SECTIONS_KEY, normalized);
    return normalized;
  },

  resetDefaults() {
    const cats = CATEGORIES.map(normalizeCategory);
    const brands = BRANDS.map(normalizeBrand);
    const secs = DEFAULT_HOMEPAGE_SECTIONS.map(normalizeSection);
    writeStorage(CATEGORIES_KEY, cats);
    writeStorage(BRANDS_KEY, brands);
    writeStorage(SECTIONS_KEY, secs);
    return { categories: cats, brands, sections: secs };
  },

  /**
   * Role authorization check.
   * Blocks explicitly signed-in non-admin roles (`customer`, `reseller`).
   * In production, enforce server-side via JWT claims and PostgreSQL RLS policies.
   */
  canMutateVisibility(user) {
    return Boolean(user && user.role === 'admin' && user.status === 'Active');
  },

  isProductActive(product) {
    return Boolean(product) && product.isActive !== false;
  },

  isCategoryActive(categorySlug, categories = []) {
    if (!categorySlug) return false;
    const cat = categories.find((c) => c.slug === categorySlug);
    if (!cat) return false;
    return cat.isActive !== false;
  },

  isBrandActive(brandName, brands = []) {
    if (!brandName || !String(brandName).trim()) return true;
    const needle = String(brandName).trim().toLowerCase();
    const match = brands.find(
      (b) => b.name.toLowerCase() === needle || b.id.toLowerCase() === needle
    );
    // If brand exists in directory, strictly honor its isActive flag
    if (match) return match.isActive !== false;
    return true;
  },

  /**
   * Global Product Visibility Rule:
   * Visible ONLY when:
   *  1) Product itself is active
   *  2) Product's category is active
   *  3) Product's brand is active (if assigned)
   */
  isProductGloballyVisible(product, categories = [], brands = []) {
    if (!this.isProductActive(product)) return false;
    if (!this.isCategoryActive(product.category, categories)) return false;
    if (!this.isBrandActive(product.brand, brands)) return false;
    return true;
  },

  getProductVisibilityReason(product, categories = [], brands = []) {
    const reasons = [];
    if (!this.isProductActive(product)) reasons.push('product_disabled');
    if (!this.isCategoryActive(product.category, categories)) reasons.push('category_disabled');
    if (!this.isBrandActive(product.brand, brands)) reasons.push('brand_disabled');
    return {
      visible: reasons.length === 0,
      reasons,
    };
  },

  filterVisibleProducts(products = [], categories = [], brands = []) {
    return products.filter((p) => this.isProductGloballyVisible(p, categories, brands));
  },

  getActiveCategories(categories = []) {
    return categories
      .filter((c) => c.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
  },

  getActiveBrands(brands = []) {
    return brands
      .filter((b) => b.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
  },

  getVisibleHomepageSections(sections = []) {
    return sections
      .filter((s) => s.isActive !== false)
      .sort((a, b) => (a.displayOrder ?? 99) - (b.displayOrder ?? 99));
  },

  isSectionActive(sectionId, sections = []) {
    const sec = sections.find((s) => s.id === sectionId);
    return sec ? sec.isActive !== false : true;
  },
};
