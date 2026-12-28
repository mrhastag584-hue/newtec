import { readStorage, writeStorage } from './utils.js';

// Legacy unowned global keys — cleared automatically so historical unowned carts
// never leak into any logged-in account.
const LEGACY_GLOBAL_KEYS = [
  'techvault_cart_v1',
  'techvault_wishlist_v1',
  'techvault_recent_v1',
];

function scopeKey(base, userId) {
  const safeId = userId && typeof userId === 'string' && userId.trim() ? userId.trim() : 'guest';
  return `${base}_${safeId === 'guest' ? 'guest' : `u_${safeId}`}`;
}

export const cartService = {
  /**
   * Removes legacy un-scoped global cart/wishlist/recent keys so old shared browser
   * state can never be attributed to the currently signed-in account.
   */
  clearLegacyGlobalKeys() {
    if (typeof window === 'undefined' || !window.localStorage) return;
    for (const key of LEGACY_GLOBAL_KEYS) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage errors in restricted contexts
      }
    }
  },

  clearUserStorage(userId) {
    if (typeof window === 'undefined' || !window.localStorage || !userId) return;
    const keys = [
      scopeKey('techvault_cart', userId),
      scopeKey('techvault_wishlist', userId),
      scopeKey('techvault_recent', userId),
    ];
    for (const key of keys) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage errors
      }
    }
  },

  loadCart(userId = null) {
    const data = readStorage(scopeKey('techvault_cart', userId), []);
    return Array.isArray(data) ? data : [];
  },

  saveCart(items, userId = null) {
    writeStorage(scopeKey('techvault_cart', userId), Array.isArray(items) ? items : []);
    return items;
  },

  loadWishlist(userId = null) {
    const data = readStorage(scopeKey('techvault_wishlist', userId), []);
    return Array.isArray(data) ? data : [];
  },

  saveWishlist(ids, userId = null) {
    writeStorage(scopeKey('techvault_wishlist', userId), Array.isArray(ids) ? ids : []);
    return ids;
  },

  loadRecent(userId = null) {
    const data = readStorage(scopeKey('techvault_recent', userId), []);
    return Array.isArray(data) ? data : [];
  },

  saveRecent(ids, userId = null) {
    const next = Array.isArray(ids) ? ids.slice(0, 8) : [];
    writeStorage(scopeKey('techvault_recent', userId), next);
    return next;
  },

  calculateTotals(items = [], coupon = null, deliveryFee = 0) {
    const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
    const originalSubtotal = items.reduce((sum, item) => sum + (item.originalPrice || item.price) * item.quantity, 0);
    const productSavings = Math.max(0, originalSubtotal - subtotal);

    let couponDiscount = 0;
    let effectiveDelivery = deliveryFee;

    if (coupon && subtotal >= coupon.minSpend) {
      if (coupon.discountType === 'fixed') {
        couponDiscount = coupon.value;
      } else if (coupon.discountType === 'percent') {
        couponDiscount = Math.round((subtotal * coupon.value) / 100);
      } else if (coupon.discountType === 'shipping') {
        effectiveDelivery = 0;
      }
    }

    const total = Math.max(0, subtotal - couponDiscount + effectiveDelivery);

    return {
      subtotal,
      productSavings,
      couponDiscount,
      deliveryFee: effectiveDelivery,
      total,
      itemCount: items.reduce((sum, item) => sum + item.quantity, 0),
    };
  },
};
