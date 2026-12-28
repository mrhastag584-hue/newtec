import { PRODUCTS } from '../data/products.js';
import { CATEGORIES } from '../data/categories.js';
import { BRANDS } from '../data/brands.js';
import { readStorage, writeStorage } from './utils.js';

const PRODUCTS_STORAGE_KEY = 'techvault_catalog_v1';

/**
 * Product service abstraction.
 * Phase 1 uses local mock data persisted in localStorage for admin demo edits.
 * Ready to be swapped for Supabase queries without changing UI components.
 */
export const productService = {
  getAllProducts() {
    const saved = readStorage(PRODUCTS_STORAGE_KEY, null);
    const list = Array.isArray(saved) && saved.length > 0 ? saved : PRODUCTS;
    return list.map((p) => ({ ...p, isActive: p.isActive !== false }));
  },

  saveProducts(list) {
    const normalized = list.map((p) => ({ ...p, isActive: p.isActive !== false }));
    writeStorage(PRODUCTS_STORAGE_KEY, normalized);
    return normalized;
  },

  getCategories(categories = CATEGORIES) {
    return categories;
  },

  getCategoryBySlug(slug, categories = CATEGORIES) {
    return categories.find((c) => c.slug === slug) || null;
  },

  getBrands(brands = BRANDS) {
    return brands;
  },

  getBySlug(slug, catalog = this.getAllProducts()) {
    return catalog.find((p) => p.slug === slug || p.id === slug) || null;
  },

  searchSuggestions(query, catalog = this.getAllProducts(), limit = 6) {
    const q = (query || '').trim().toLowerCase();
    if (!q) return [];
    return catalog
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q)
      )
      .slice(0, limit);
  },

  queryProducts(params = {}, catalog = this.getAllProducts()) {
    const {
      category = '',
      subcategory = '',
      search = '',
      brands = [],
      minPrice = 0,
      maxPrice = Infinity,
      inStockOnly = false,
      minDiscount = 0,
      exclusiveOnly = false,
      preOrderOnly = false,
      sort = 'newest',
      page = 1,
      pageSize = 12,
    } = params;

    let filtered = [...catalog];

    if (category && category !== 'all') {
      filtered = filtered.filter((p) => p.category === category);
    }

    if (subcategory) {
      const subLower = subcategory.toLowerCase();
      filtered = filtered.filter((p) => p.subcategory.toLowerCase() === subLower);
    }

    if (search && search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.brand.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          p.subcategory.toLowerCase().includes(q)
      );
    }

    if (Array.isArray(brands) && brands.length > 0) {
      const set = new Set(brands.map((b) => b.toLowerCase()));
      filtered = filtered.filter((p) => set.has(p.brand.toLowerCase()));
    }

    if (Number(minPrice) > 0) {
      filtered = filtered.filter((p) => p.price >= Number(minPrice));
    }

    if (Number(maxPrice) > 0 && Number.isFinite(Number(maxPrice))) {
      filtered = filtered.filter((p) => p.price <= Number(maxPrice));
    }

    if (inStockOnly) {
      filtered = filtered.filter((p) => p.stock > 0);
    }

    if (Number(minDiscount) > 0) {
      filtered = filtered.filter((p) => p.discount >= Number(minDiscount));
    }

    if (exclusiveOnly) {
      filtered = filtered.filter((p) => p.onlineExclusive);
    }

    if (preOrderOnly) {
      filtered = filtered.filter((p) => p.preOrder);
    }

    switch (sort) {
      case 'popularity':
        filtered.sort((a, b) => b.reviewCount - a.reviewCount);
        break;
      case 'best-selling':
        filtered.sort((a, b) => Number(b.bestSelling) - Number(a.bestSelling) || b.reviewCount - a.reviewCount);
        break;
      case 'price-asc':
        filtered.sort((a, b) => a.price - b.price);
        break;
      case 'price-desc':
        filtered.sort((a, b) => b.price - a.price);
        break;
      case 'discount':
        filtered.sort((a, b) => b.discount - a.discount);
        break;
      case 'newest':
      default:
        filtered.sort((a, b) => Number(b.newArrival) - Number(a.newArrival) || Number(b.featured) - Number(a.featured));
        break;
    }

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const currentPage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const start = (currentPage - 1) * pageSize;
    const items = filtered.slice(start, start + pageSize);

    return {
      items,
      total,
      page: currentPage,
      pageSize,
      totalPages,
    };
  },

  getRelatedProducts(product, catalog = this.getAllProducts(), limit = 4) {
    if (!product) return [];
    const sameCat = catalog.filter((p) => p.category === product.category && p.id !== product.id);
    return sameCat.slice(0, limit);
  },
};
