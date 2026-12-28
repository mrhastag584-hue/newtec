import { readStorage, writeStorage } from './utils.js';
import {
  SEED_DELIVERY_CONFIG,
  SEED_COURIERS,
  SEED_SITE_SETTINGS,
} from '../data/platformSeed.js';

const KEYS = {
  customers: 'techvault_customers_v1',
  resellers: 'techvault_resellers_v1',
  reviews: 'techvault_reviews_v1',
  coupons: 'techvault_coupons_v1',
  deliveryConfig: 'techvault_delivery_config_v1',
  couriers: 'techvault_couriers_v1',
  payments: 'techvault_payments_v1',
  refunds: 'techvault_refunds_v1',
  complaints: 'techvault_complaints_v1',
  siteSettings: 'techvault_site_settings_v1',
  notifications: 'techvault_notifications_v1',
  activityLogs: 'techvault_activity_logs_v1',
  loginHistory: 'techvault_login_history_v1',
};

function loadArray(key, fallback) {
  const saved = readStorage(key, null);
  return Array.isArray(saved) ? saved : fallback;
}

function loadObject(key, fallback) {
  const saved = readStorage(key, null);
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    return { ...fallback, ...saved };
  }
  return fallback;
}

/**
 * Unified localStorage platform service for caching & offline settings alongside Supabase/PostgreSQL.
 */
export const platformService = {
  loadCustomers: () => loadArray(KEYS.customers, []),
  saveCustomers: (list) => (writeStorage(KEYS.customers, list), list),

  loadResellers: () => loadArray(KEYS.resellers, []),
  saveResellers: (list) => (writeStorage(KEYS.resellers, list), list),

  loadReviews: () => loadArray(KEYS.reviews, []),
  saveReviews: (list) => (writeStorage(KEYS.reviews, list), list),

  loadCoupons: () => loadArray(KEYS.coupons, []),
  saveCoupons: (list) => (writeStorage(KEYS.coupons, list), list),

  loadDeliveryConfig: () => loadObject(KEYS.deliveryConfig, SEED_DELIVERY_CONFIG),
  saveDeliveryConfig: (cfg) => (writeStorage(KEYS.deliveryConfig, cfg), cfg),

  loadCouriers: () => loadArray(KEYS.couriers, SEED_COURIERS),
  saveCouriers: (list) => (writeStorage(KEYS.couriers, list), list),

  loadPayments: () => loadArray(KEYS.payments, []),
  savePayments: (list) => (writeStorage(KEYS.payments, list), list),

  loadRefunds: () => loadArray(KEYS.refunds, []),
  saveRefunds: (list) => (writeStorage(KEYS.refunds, list), list),

  loadComplaints: () => loadArray(KEYS.complaints, []),
  saveComplaints: (list) => (writeStorage(KEYS.complaints, list), list),

  loadSiteSettings: () => {
    const base = loadObject(KEYS.siteSettings, SEED_SITE_SETTINGS);
    return {
      ...SEED_SITE_SETTINGS,
      ...base,
      policies: { ...SEED_SITE_SETTINGS.policies, ...(base.policies || {}) },
      notificationsConfig: {
        ...SEED_SITE_SETTINGS.notificationsConfig,
        ...(base.notificationsConfig || {}),
      },
    };
  },
  saveSiteSettings: (cfg) => (writeStorage(KEYS.siteSettings, cfg), cfg),

  loadNotifications: () => loadArray(KEYS.notifications, []),
  saveNotifications: (list) => (writeStorage(KEYS.notifications, list), list),

  loadActivityLogs: () => loadArray(KEYS.activityLogs, []),
  saveActivityLogs: (list) => (writeStorage(KEYS.activityLogs, list), list),

  loadLoginHistory: () => loadArray(KEYS.loginHistory, []),
  saveLoginHistory: (list) => (writeStorage(KEYS.loginHistory, list), list),
};
