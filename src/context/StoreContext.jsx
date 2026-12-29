import { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { productService } from '../lib/productService.js';
import { visibilityService } from '../lib/visibilityService.js';
import { cartService } from '../lib/cartService.js';
import { authService } from '../lib/authService.js';
import { isSupabaseBrowserConfigured } from '../lib/supabase/client.js';
import { orderService, applyOrderTrackingUpdate, formatShortTimestamp } from '../lib/orderService.js';
import { resellerService } from '../lib/resellerService.js';
import { platformService } from '../lib/platformService.js';
import { apiClient } from '../lib/apiClient.js';
import { applyCategoryAssetFallback } from '../data/categories.js';
import { resolveBundledAsset } from '../lib/assetResolver.js';

const StoreContext = createContext(null);

function reconcileCartWithCatalog(cartItems, liveProducts) {
  const byId = new Map(
    (Array.isArray(liveProducts) ? liveProducts : [])
      .filter((p) => p && p.id)
      .map((p) => [String(p.id), p])
  );

  const validItems = [];
  const removedItems = [];
  let changed = false;

  for (const item of Array.isArray(cartItems) ? cartItems : []) {
    const itemId = String(item?.id ?? item?.productId ?? '').trim();
    const dbProduct = itemId ? byId.get(itemId) : null;
    if (!dbProduct) {
      removedItems.push(item);
      changed = true;
      continue;
    }

    const color = item.color || dbProduct.colors?.[0] || 'Standard';
    const storage = item.storage !== undefined ? item.storage : dbProduct.storage?.[0] || '';
    const variantKey = `${dbProduct.id}__${color}__${storage}`;
    let variantId = item.variantId || null;
    if (Array.isArray(dbProduct.variants) && dbProduct.variants.length > 0) {
      const byVariantId = variantId
        ? dbProduct.variants.find((v) => v && v.id === variantId && v.isActive !== false)
        : null;
      const byAttrs = !byVariantId
        ? dbProduct.variants.find(
            (v) =>
              v &&
              v.isActive !== false &&
              String(v.color || '').toLowerCase() === String(color || '').toLowerCase() &&
              String(v.storage || '').toLowerCase() === String(storage || '').toLowerCase()
          )
        : null;
      variantId = (byVariantId || byAttrs)?.id || variantId;
    }
    const refreshed = {
      ...item,
      variantKey,
      variantId,
      id: dbProduct.id,
      slug: dbProduct.slug,
      name: dbProduct.name,
      brand: dbProduct.brand,
      category: dbProduct.category,
      visualType: dbProduct.visualType,
      image: dbProduct.image,
      price: dbProduct.price,
      originalPrice: dbProduct.originalPrice,
      ...(dbProduct.resellerPrice !== undefined ? { resellerPrice: dbProduct.resellerPrice } : { resellerPrice: undefined }),
      stock: dbProduct.stock,
      color,
      storage,
      quantity: item.quantity,
    };

    if (
      refreshed.variantKey !== item.variantKey ||
      refreshed.variantId !== (item.variantId || null) ||
      refreshed.price !== item.price ||
      refreshed.originalPrice !== item.originalPrice ||
      refreshed.stock !== item.stock ||
      refreshed.name !== item.name ||
      refreshed.image !== item.image ||
      refreshed.slug !== item.slug
    ) {
      changed = true;
    }

    validItems.push(refreshed);
  }

  return { validItems, removedItems, changed };
}

export function StoreProvider({ children }) {
  const [allProducts, setAllProducts] = useState(() => productService.getAllProducts());
  const [categories, setCategories] = useState(() => visibilityService.loadCategories());
  const [brands, setBrands] = useState(() => visibilityService.loadBrands());
  const [homepageSections, setHomepageSections] = useState(() => visibilityService.loadSections());
  const [user, setUser] = useState(() => {
    cartService.clearLegacyGlobalKeys();
    authService.clearLegacyAuthStorage();
    return null;
  });
  const [authLoading, setAuthLoading] = useState(() => isSupabaseBrowserConfigured());
  const [authError, setAuthError] = useState(null);
  const authEpochRef = useRef(0);
  const authUserIdRef = useRef(null);
  const adminCatalogLoadedRef = useRef(false);
  const categoriesRef = useRef(categories);
  const brandsRef = useRef(brands);
  const homepageSectionsRef = useRef(homepageSections);
  const [cart, setCart] = useState(() => cartService.loadCart(null));
  const cartRef = useRef(cart);
  const [wishlist, setWishlist] = useState(() => cartService.loadWishlist(null));
  const [recentIds, setRecentIds] = useState(() => cartService.loadRecent(null));
  const [orders, setOrders] = useState(() => orderService.getAllOrders());
  const ordersRef = useRef(orders);
  const [transactions, setTransactions] = useState(() => resellerService.getTransactions());
  const [customers, setCustomers] = useState(() => platformService.loadCustomers());
  const [resellers, setResellers] = useState(() => platformService.loadResellers());
  const [coupons, setCoupons] = useState(() => platformService.loadCoupons());
  const [reviews, setReviews] = useState(() => platformService.loadReviews());
  const [deliveryConfig, setDeliveryConfig] = useState(() => platformService.loadDeliveryConfig());
  const [couriers, setCouriers] = useState(() => platformService.loadCouriers());
  const [payments, setPayments] = useState(() => platformService.loadPayments());
  const [refunds, setRefunds] = useState(() => platformService.loadRefunds());
  const [complaints, setComplaints] = useState(() => platformService.loadComplaints());
  const [siteSettings, setSiteSettings] = useState(() => platformService.loadSiteSettings());
  const [notifications, setNotifications] = useState(() => platformService.loadNotifications());
  const [activityLogs, setActivityLogs] = useState(() => platformService.loadActivityLogs());
  const [loginHistory, setLoginHistory] = useState(() => platformService.loadLoginHistory());
  const [resellerDraft, setResellerDraft] = useState([]);
  const [toast, setToast] = useState(null);
  const [cartDrawerOpen, setCartDrawerOpen] = useState(false);
  const [backendReady, setBackendReady] = useState(false);

  // Hydrate live catalog from Node.js/Supabase backend when migrated; otherwise preserve existing local catalog seamlessly
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient.get('/api/catalog');
        if (cancelled || !res?.ok || !res.schemaReady) return;
        setBackendReady(true);
        if (!adminCatalogLoadedRef.current) {
          if (Array.isArray(res.categories)) {
            const nextCats = visibilityService.sortByOrder(res.categories.map(applyCategoryAssetFallback));
            setCategories(nextCats);
            visibilityService.saveCategories(nextCats);
          }
          if (Array.isArray(res.brands)) {
            const nextBrands = visibilityService.sortByOrder(res.brands);
            setBrands(nextBrands);
            visibilityService.saveBrands(nextBrands);
          }
        }
        if (Array.isArray(res.products)) {
          setAllProducts(res.products);
          productService.saveProducts(res.products);
          const { validItems, removedItems, changed } = reconcileCartWithCatalog(cartRef.current, res.products);
          if (changed) {
            setCart(validItems);
            cartService.saveCart(validItems, authUserIdRef.current || null);
            if (removedItems.length > 0 && authUserIdRef.current) {
              for (const stale of removedItems) {
                if (stale?.variantKey) {
                  apiClient.delete(`/api/cart/${encodeURIComponent(stale.variantKey)}`).catch(() => {});
                }
              }
            }
          }
        }
        const mergedSections = visibilityService.mergeHomepageSections(res.settings?.homepage_sections);
        setHomepageSections(mergedSections);
        visibilityService.saveSections(mergedSections);
        if (res.settings?.store_profile && typeof res.settings.store_profile === 'object') {
          setSiteSettings((prev) => ({ ...prev, ...res.settings.store_profile }));
        }
        if (res.settings?.branding && typeof res.settings.branding === 'object') {
          setSiteSettings((prev) => ({
            ...prev,
            ...(res.settings.branding.logoUrl !== undefined ? { logoUrl: res.settings.branding.logoUrl } : {}),
            ...(res.settings.branding.storeName ? { storeName: res.settings.branding.storeName } : {}),
          }));
        }
        if (Array.isArray(res.settings?.hero_slides) && res.settings.hero_slides.length > 0) {
          setSiteSettings((prev) => ({ ...prev, heroSlides: res.settings.hero_slides }));
        } else if (Array.isArray(res.banners) && res.banners.length > 0) {
          const mappedBanners = res.banners.map((b, idx) => ({
            id: b.id || `banner-${idx}`,
            title: b.title || '',
            subtitle: b.subtitle || '',
            image: b.image_url || b.image || '',
            ctaLink: b.cta_link || b.ctaLink || '/shop',
            ctaLabel: b.cta_label || b.ctaLabel || '',
            isActive: b.is_active !== false,
            displayOrder: Number(b.display_order ?? idx + 1),
          }));
          setSiteSettings((prev) => ({ ...prev, heroSlides: mappedBanners }));
        }
      } catch {
        // Backend schema not yet migrated or offline — gracefully keep empty runtime state with static catalog
        if (!cancelled) setBackendReady(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    categoriesRef.current = categories;
  }, [categories]);

  useEffect(() => {
    brandsRef.current = brands;
  }, [brands]);

  useEffect(() => {
    homepageSectionsRef.current = homepageSections;
  }, [homepageSections]);

  const refreshPublicCatalogVisibility = useCallback(async () => {
    try {
      const res = await apiClient.get('/api/catalog');
      if (!res?.ok || !res.schemaReady || adminCatalogLoadedRef.current) return;
      if (Array.isArray(res.categories)) {
        const nextCats = visibilityService.sortByOrder(res.categories.map(applyCategoryAssetFallback));
        setCategories(nextCats);
        visibilityService.saveCategories(nextCats);
      }
      if (Array.isArray(res.brands)) {
        const nextBrands = visibilityService.sortByOrder(res.brands);
        setBrands(nextBrands);
        visibilityService.saveBrands(nextBrands);
      }
      const mergedSections = visibilityService.mergeHomepageSections(res.settings?.homepage_sections);
      setHomepageSections(mergedSections);
      visibilityService.saveSections(mergedSections);
    } catch {
      // Keep current state if transient network failure occurs
    }
  }, []);

  const resetPrivateState = useCallback(() => {
    setCart([]);
    setWishlist([]);
    setRecentIds([]);
    setOrders([]);
    setTransactions([]);
    setCustomers([]);
    setResellers([]);
    setPayments([]);
    setRefunds([]);
    setComplaints([]);
    setNotifications([]);
    setActivityLogs([]);
    setLoginHistory([]);
    setResellerDraft([]);
  }, []);

  const hydratePrivateUserData = useCallback(
    async (targetUser, forceRemote = false) => {
      if (!targetUser?.id) {
        resetPrivateState();
        setCart(cartService.loadCart(null));
        setWishlist(cartService.loadWishlist(null));
        setRecentIds(cartService.loadRecent(null));
        return;
      }

      // Immediately scope in-memory cart/wishlist/recent to the newly authenticated user
      setCart(cartService.loadCart(targetUser.id));
      setWishlist(cartService.loadWishlist(targetUser.id));
      setRecentIds(cartService.loadRecent(targetUser.id));

      if (!backendReady && !forceRemote) return;

      // Authoritative server-side cart fetch (strictly derived from verified JWT auth.uid())
      try {
        const cartRes = await apiClient.get('/api/cart');
        if (cartRes?.ok && Array.isArray(cartRes.items) && cartRes.userId === targetUser.id) {
          setCart(cartRes.items);
          cartService.saveCart(cartRes.items, targetUser.id);
        }
      } catch {
        // Migration 008 not yet applied; keep user-scoped local cache strictly isolated by userId
      }

      // Authoritative server-side wishlist fetch
      try {
        const wishRes = await apiClient.get('/api/wishlist');
        if (wishRes?.ok && Array.isArray(wishRes.productIds)) {
          setWishlist(wishRes.productIds);
          cartService.saveWishlist(wishRes.productIds, targetUser.id);
        }
      } catch {
        // Migration 008 not yet applied; keep user-scoped wishlist cache
      }

      // Fresh signed URLs for private profile media (avatar/cover) via authenticated backend
      try {
        const profileRes = await apiClient.get('/api/profile');
        if (profileRes?.ok && profileRes.profile && authUserIdRef.current === targetUser.id) {
          setUser((prev) => {
            if (!prev || prev.id !== targetUser.id) return prev;
            return authService.updateProfile(prev, {
              avatarUrl: profileRes.profile.avatarUrl ?? prev.avatarUrl,
              coverUrl: profileRes.profile.coverUrl ?? prev.coverUrl,
              avatarPath: profileRes.profile.avatarPath ?? prev.avatarPath,
              coverPath: profileRes.profile.coverPath ?? prev.coverPath,
            });
          });
        }
      } catch {
        // Keep existing profile state when backend profile fetch is unavailable
      }

      // Latest reseller application status (strictly own user, never overrides role or status)
      try {
        const appRes = await apiClient.get('/api/reseller-applications/mine');
        if (appRes?.ok && authUserIdRef.current === targetUser.id) {
          setUser((prev) => {
            if (!prev || prev.id !== targetUser.id) return prev;
            return authService.updateProfile(prev, {
              resellerApplication: appRes.latest || null,
              resellerApplicationStatus: appRes.latest?.status || null,
            });
          });
        }
      } catch {
        // Migration 008 not yet applied
      }

      // Authoritative full categories & brands fetch for Admin (includes inactive entries)
      if (targetUser.role === 'admin' && targetUser.accountStatus !== 'Suspended' && targetUser.status === 'Active') {
        try {
          const [catRes, brandRes] = await Promise.all([
            apiClient.get('/api/admin/categories'),
            apiClient.get('/api/admin/brands'),
          ]);
          if (authUserIdRef.current === targetUser.id) {
            if (catRes?.ok && Array.isArray(catRes.categories)) {
              const fullCats = visibilityService.sortByOrder(catRes.categories.map(applyCategoryAssetFallback));
              adminCatalogLoadedRef.current = true;
              setCategories(fullCats);
              visibilityService.saveCategories(fullCats);
            }
            if (brandRes?.ok && Array.isArray(brandRes.brands)) {
              const fullBrands = visibilityService.sortByOrder(brandRes.brands);
              adminCatalogLoadedRef.current = true;
              setBrands(fullBrands);
              visibilityService.saveBrands(fullBrands);
            }
          }
        } catch (err) {
          console.warn('[TechVault Admin] Failed to hydrate full categories/brands:', err?.message || err);
        }
      }

      // Authoritative orders fetch (all orders for Admin, reseller orders for active reseller, own orders otherwise)
      try {
        const isActiveReseller =
          targetUser.role === 'reseller' &&
          (targetUser.resellerStatus === 'Active' || targetUser.resellerStatus === 'Verified');
        const ordersEndpoint =
          targetUser.role === 'admin'
            ? '/api/admin/orders'
            : isActiveReseller
            ? '/api/reseller/sales'
            : '/api/orders';
        const orderRes = await apiClient.get(ordersEndpoint);
        if (orderRes?.ok && Array.isArray(orderRes.orders) && authUserIdRef.current === targetUser.id) {
          setOrders(orderRes.orders);
        }
      } catch (err) {
        console.warn('[TechVault Orders] Failed to hydrate orders from backend:', err?.message || err);
      }
    },
    [backendReady, resetPrivateState]
  );

  // Re-hydrate authenticated user's cart/wishlist/application when backend becomes ready
  useEffect(() => {
    if (backendReady && user?.id && user?.authProvider === 'supabase') {
      hydratePrivateUserData(user, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [backendReady, user?.id]);

  const applyUnauthenticatedState = useCallback(
    (previousUserId = null) => {
      const idToClear = previousUserId || authUserIdRef.current;
      authUserIdRef.current = null;
      if (idToClear) {
        authService.clearUserCache(idToClear);
      } else {
        authService.clearLegacyAuthStorage();
      }
      setUser(null);
      setAuthError(null);
      resetPrivateState();
      setCart(cartService.loadCart(null));
      setWishlist(cartService.loadWishlist(null));
      setRecentIds(cartService.loadRecent(null));
      if (adminCatalogLoadedRef.current) {
        adminCatalogLoadedRef.current = false;
        refreshPublicCatalogVisibility();
      }
    },
    [resetPrivateState, refreshPublicCatalogVisibility]
  );

  const applyVerifiedUser = useCallback(
    (verifiedUser, { forceHydrate = false } = {}) => {
      const prevId = authUserIdRef.current;
      if (prevId && prevId !== verifiedUser.id) {
        authService.clearUserCache(prevId);
        resetPrivateState();
      }
      authUserIdRef.current = verifiedUser.id;
      setAuthError(null);
      setUser(verifiedUser);
      if (forceHydrate || prevId !== verifiedUser.id) {
        hydratePrivateUserData(verifiedUser, true);
      }
    },
    [resetPrivateState, hydratePrivateUserData]
  );

  /**
   * Re-validates the active Supabase session and fetches the latest role and
   * account_status directly from public.profiles. Safe to call on mount, retry,
   * and direct protected route navigation.
   */
  const refreshAuthProfile = useCallback(
    async ({ silent = false } = {}) => {
      if (!isSupabaseBrowserConfigured()) {
        setAuthLoading(false);
        return { ok: true, user: null };
      }

      const epoch = ++authEpochRef.current;
      if (!silent) {
        setAuthLoading(true);
      }

      try {
        const res = await authService.restoreSession();
        if (epoch !== authEpochRef.current) {
          return { ok: false, stale: true };
        }

        if (!res.ok) {
          // Never default to 'customer' when profile fetch fails
          setUser(null);
          setAuthError({
            code: res.errorCode || 'PROFILE_FETCH_FAILED',
            message: res.error || 'Unable to verify your account role from the database.',
          });
          resetPrivateState();
          setCart(cartService.loadCart(null));
          setWishlist(cartService.loadWishlist(null));
          setRecentIds(cartService.loadRecent(null));
          return res;
        }

        if (!res.user) {
          applyUnauthenticatedState();
          return { ok: true, user: null };
        }

        applyVerifiedUser(res.user);
        return { ok: true, user: res.user };
      } catch (err) {
        if (epoch !== authEpochRef.current) {
          return { ok: false, stale: true };
        }
        const message = err?.message || 'Unable to verify your account role from the database.';
        setUser(null);
        setAuthError({ code: 'PROFILE_FETCH_FAILED', message });
        resetPrivateState();
        return { ok: false, errorCode: 'PROFILE_FETCH_FAILED', error: message };
      } finally {
        if (epoch === authEpochRef.current && !silent) {
          setAuthLoading(false);
        }
      }
    },
    [applyUnauthenticatedState, applyVerifiedUser, resetPrivateState]
  );

  // Restore session deterministically on mount & stay synced with Supabase Auth events
  useEffect(() => {
    refreshAuthProfile({ silent: false });

    const unsubscribe = authService.subscribeAuthChanges(async ({ event, authUser }) => {
      if (event === 'SIGNED_OUT' || !authUser) {
        authEpochRef.current += 1;
        applyUnauthenticatedState();
        setAuthLoading(false);
        return;
      }

      // INITIAL_SESSION is handled by refreshAuthProfile on mount
      if (event === 'INITIAL_SESSION') {
        return;
      }

      const epoch = ++authEpochRef.current;
      const isAccountSwitch = Boolean(authUserIdRef.current && authUserIdRef.current !== authUser.id);
      if (isAccountSwitch) {
        setAuthLoading(true);
        resetPrivateState();
        setUser(null);
      }

      try {
        const res = await authService.fetchSupabaseUserResult(authUser);
        if (epoch !== authEpochRef.current) return;

        if (!res.ok) {
          setUser(null);
          setAuthError({
            code: res.errorCode || 'PROFILE_FETCH_FAILED',
            message: res.error || 'Unable to verify your account role from the database.',
          });
          resetPrivateState();
          setCart(cartService.loadCart(null));
          setWishlist(cartService.loadWishlist(null));
          setRecentIds(cartService.loadRecent(null));
          return;
        }

        applyVerifiedUser(res.user, {
          forceHydrate: event === 'SIGNED_IN' || event === 'USER_UPDATED' || event === 'TOKEN_REFRESHED',
        });
      } catch (err) {
        if (epoch !== authEpochRef.current) return;
        setUser(null);
        setAuthError({
          code: 'PROFILE_FETCH_FAILED',
          message: err?.message || 'Unable to verify your account role from the database.',
        });
        resetPrivateState();
      } finally {
        if (epoch === authEpochRef.current) {
          setAuthLoading(false);
        }
      }
    });

    return unsubscribe;
  }, [refreshAuthProfile, applyUnauthenticatedState, applyVerifiedUser, resetPrivateState]);

  // Derived globally visible storefront data (data-level enforcement, never CSS-only)
  const activeCategories = useMemo(
    () => visibilityService.getActiveCategories(categories),
    [categories]
  );

  const activeBrands = useMemo(
    () => visibilityService.getActiveBrands(brands),
    [brands]
  );

  const products = useMemo(
    () => visibilityService.filterVisibleProducts(allProducts, categories, brands),
    [allProducts, categories, brands]
  );

  const canManageVisibility = visibilityService.canMutateVisibility(user);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ message, type, id: Date.now() });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 2800);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    cartRef.current = cart;
    cartService.saveCart(cart, user?.id || null);
  }, [cart, user?.id]);

  useEffect(() => {
    ordersRef.current = orders;
  }, [orders]);

  useEffect(() => {
    cartService.saveWishlist(wishlist, user?.id || null);
  }, [wishlist, user?.id]);

  useEffect(() => {
    cartService.saveRecent(recentIds, user?.id || null);
  }, [recentIds, user?.id]);

  const addToCart = useCallback(
    (product, options = {}) => {
      if (!product || !product.id) {
        showToast('Unable to add product to cart. Please refresh the catalog and try again.', 'info');
        return;
      }
      const { color, storage, variantId, quantity = 1, openDrawer = false } = options;
      const selectedColor = color || product.colors?.[0] || 'Standard';
      const selectedStorage = storage || product.storage?.[0] || '';
      let resolvedVariantId = variantId || null;
      if (!resolvedVariantId && Array.isArray(product.variants) && product.variants.length > 0) {
        const matched = product.variants.find(
          (v) =>
            v &&
            v.isActive !== false &&
            String(v.color || '').toLowerCase() === String(selectedColor || '').toLowerCase() &&
            String(v.storage || '').toLowerCase() === String(selectedStorage || '').toLowerCase()
        );
        if (matched?.id) resolvedVariantId = matched.id;
      }
      const variantKey = `${product.id}__${selectedColor}__${selectedStorage}`;

      setCart((prev) => {
        const existing = prev.find((i) => i.variantKey === variantKey);
        if (existing) {
          return prev.map((i) =>
            i.variantKey === variantKey
              ? {
                  ...i,
                  variantId: resolvedVariantId || i.variantId || null,
                  quantity: Math.min(i.quantity + quantity, product.stock || 99),
                }
              : i
          );
        }
        return [
          ...prev,
          {
            variantKey,
            variantId: resolvedVariantId,
            id: product.id,
            slug: product.slug,
            name: product.name,
            brand: product.brand,
            category: product.category,
            visualType: product.visualType,
            image: product.image,
            price: product.price,
            originalPrice: product.originalPrice,
            ...(product.resellerPrice !== undefined ? { resellerPrice: product.resellerPrice } : {}),
            stock: product.stock,
            color: selectedColor,
            storage: selectedStorage,
            quantity,
          },
        ];
      });

      if (backendReady && user?.id && user?.authProvider === 'supabase') {
        apiClient
          .post('/api/cart', {
            productId: product.id,
            color: selectedColor,
            storage: selectedStorage,
            quantity,
            ...(resolvedVariantId ? { variantId: resolvedVariantId } : {}),
          })
          .then((res) => {
            const serverVariantId = res?.item?.variantId || null;
            if (serverVariantId) {
              setCart((prev) =>
                prev.map((i) =>
                  i.variantKey === variantKey && i.variantId !== serverVariantId
                    ? { ...i, variantId: serverVariantId }
                    : i
                )
              );
            }
          })
          .catch((err) => {
            console.warn('[TechVault Cart] Failed to sync item to database:', err?.message || err);
          });
      }

      showToast(`Added ${product.name} to cart`, 'success');
      if (openDrawer) setCartDrawerOpen(true);
    },
    [showToast, backendReady, user?.id, user?.authProvider]
  );

  const removeFromCart = useCallback(
    (variantKey) => {
      setCart((prev) => prev.filter((i) => i.variantKey !== variantKey));
      if (backendReady && user?.id && user?.authProvider === 'supabase') {
        apiClient.delete(`/api/cart/${encodeURIComponent(variantKey)}`).catch(() => {});
      }
    },
    [backendReady, user?.id, user?.authProvider]
  );

  const updateCartQuantity = useCallback(
    (variantKey, nextQty) => {
      if (nextQty <= 0) {
        setCart((prev) => prev.filter((i) => i.variantKey !== variantKey));
        if (backendReady && user?.id && user?.authProvider === 'supabase') {
          apiClient.delete(`/api/cart/${encodeURIComponent(variantKey)}`).catch(() => {});
        }
        return;
      }
      setCart((prev) =>
        prev.map((i) => (i.variantKey === variantKey ? { ...i, quantity: nextQty } : i))
      );
      if (backendReady && user?.id && user?.authProvider === 'supabase') {
        apiClient.patch(`/api/cart/${encodeURIComponent(variantKey)}`, { quantity: nextQty }).catch(() => {});
      }
    },
    [backendReady, user?.id, user?.authProvider]
  );

  const clearCart = useCallback(() => {
    setCart([]);
    if (backendReady && user?.id && user?.authProvider === 'supabase') {
      apiClient.delete('/api/cart').catch(() => {});
    }
  }, [backendReady, user?.id, user?.authProvider]);

  const toggleWishlist = useCallback(
    (product) => {
      const id = typeof product === 'string' ? product : product.id;
      const name = typeof product === 'string' ? 'Item' : product.name;
      setWishlist((prev) => {
        const exists = prev.includes(id);
        showToast(exists ? `Removed ${name} from wishlist` : `Saved ${name} to wishlist`, 'info');
        return exists ? prev.filter((item) => item !== id) : [...prev, id];
      });
      if (backendReady && user?.id && user?.authProvider === 'supabase') {
        apiClient.post('/api/wishlist/toggle', { productId: id }).catch(() => {});
      }
    },
    [showToast, backendReady, user?.id, user?.authProvider]
  );

  const recordRecentView = useCallback((productId) => {
    setRecentIds((prev) => [productId, ...prev.filter((id) => id !== productId)].slice(0, 8));
  }, []);

  const logActivity = useCallback(
    (action, target, actorOverride) => {
      const entry = {
        id: `log-${Date.now()}-${Math.floor(Math.random() * 999)}`,
        actor: actorOverride || user?.name || 'System',
        role: user?.role || 'system',
        action,
        target,
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      };
      setActivityLogs((prev) => platformService.saveActivityLogs([entry, ...prev].slice(0, 150)));
    },
    [user]
  );

  const pushNotification = useCallback((title, message, type = 'order') => {
    const item = {
      id: `ntf-${Date.now()}-${Math.floor(Math.random() * 999)}`,
      title,
      message,
      time: 'Just now',
      read: false,
      type,
    };
    setNotifications((prev) => platformService.saveNotifications([item, ...prev].slice(0, 60)));
  }, []);

  const recordLoginEvent = useCallback((loggedUser) => {
    const entry = {
      id: `lgn-${Date.now()}`,
      user: loggedUser.name,
      email: loggedUser.email,
      role: loggedUser.role,
      device: 'Browser Session',
      ip: 'Local Demo',
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
      status: 'Success',
    };
    setLoginHistory((prev) => platformService.saveLoginHistory([entry, ...prev].slice(0, 80)));
  }, []);

  // Auth actions backed exclusively by Supabase Auth + public.profiles
  const login = useCallback(async (email, password) => {
    // Advance auth epoch and wipe any prior account's role & private data immediately
    const epoch = ++authEpochRef.current;
    applyUnauthenticatedState();
    setAuthLoading(true);
    setAuthError(null);

    try {
      const res = await authService.loginAsync(email, password);
      if (epoch !== authEpochRef.current) {
        return { ok: false, stale: true };
      }

      if (!res.ok) {
        if (res.profileError) {
          setAuthError({
            code: res.errorCode || 'PROFILE_FETCH_FAILED',
            message: res.error || 'Unable to verify your account role from the database.',
          });
        }
        return res;
      }

      if (res.user) {
        applyVerifiedUser(res.user, { forceHydrate: true });
        recordLoginEvent(res.user);
        showToast(`Signed in as ${res.user.name}`, 'success');
      }
      return res;
    } finally {
      if (epoch === authEpochRef.current) {
        setAuthLoading(false);
      }
    }
  }, [showToast, recordLoginEvent, applyUnauthenticatedState, applyVerifiedUser]);

  const loginAsRole = useCallback(() => {
    showToast('Demo role switching is disabled. Please sign in with your account.', 'info');
    return { ok: false, error: 'Demo role switching is disabled.' };
  }, [showToast]);

  const register = useCallback(async (payload) => {
    const epoch = ++authEpochRef.current;
    applyUnauthenticatedState();
    setAuthLoading(true);
    setAuthError(null);

    try {
      const res = await authService.registerAsync(payload);
      if (epoch !== authEpochRef.current) {
        return { ok: false, stale: true };
      }

      if (!res.ok) {
        if (res.profileError) {
          setAuthError({
            code: res.errorCode || 'PROFILE_FETCH_FAILED',
            message: res.error || 'Unable to verify your account role from the database.',
          });
        }
        return res;
      }

      if (res.needsEmailConfirmation) {
        showToast(res.message || 'Check your email to confirm your account.', 'success');
        return res;
      }

      if (res.user) {
        applyVerifiedUser(res.user, { forceHydrate: true });
        recordLoginEvent(res.user);
        if (payload.role === 'reseller') {
          pushNotification('New reseller application', `${payload.businessName || res.user.name} submitted a reseller application.`, 'reseller');
          showToast('Account created. Submit your reseller application for admin approval.', 'info');
        } else {
          showToast(`Welcome to TechVault, ${res.user.name}`, 'success');
        }
      }
      return res;
    } finally {
      if (epoch === authEpochRef.current) {
        setAuthLoading(false);
      }
    }
  }, [showToast, recordLoginEvent, pushNotification, applyUnauthenticatedState, applyVerifiedUser]);

  const fetchResellerPrefill = useCallback(async () => {
    if (!user?.id) return null;
    try {
      const res = await apiClient.get('/api/reseller-applications/prefill');
      if (res?.ok) {
        if (res.latest !== undefined) {
          setUser((prev) =>
            prev
              ? authService.updateProfile(prev, {
                  resellerApplication: res.latest || null,
                  resellerApplicationStatus: res.latest?.status || null,
                  ...(res.prefill?.businessName ? { businessName: res.prefill.businessName } : {}),
                  ...(res.prefill?.division ? { division: res.prefill.division } : {}),
                  ...(res.prefill?.city ? { city: res.prefill.city } : {}),
                  ...(res.prefill?.address ? { address: res.prefill.address } : {}),
                  ...(res.prefill?.phone ? { phone: res.prefill.phone } : {}),
                })
              : prev
          );
        }
        return res;
      }
      return { ok: false, error: res?.error || 'Could not load your registered profile.' };
    } catch (err) {
      return { ok: false, error: err?.message || 'Could not load your registered profile.' };
    }
  }, [user?.id]);

  const submitResellerApplication = useCallback(async () => {
    try {
      const res = await apiClient.post('/api/reseller-applications', {});
      if (res?.ok && res.application) {
        setUser((prev) =>
          prev
            ? authService.updateProfile(prev, {
                resellerApplication: res.application,
                resellerApplicationStatus: res.application.status,
              })
            : prev
        );
        pushNotification(
          'New reseller application',
          `${res.application.businessName || res.application.fullName} submitted an application.`,
          'reseller'
        );
        showToast('Application submitted successfully! Status: Pending Approval.', 'success');
        return { ok: true, application: res.application };
      }
      return {
        ok: false,
        error: res?.error || 'Could not submit reseller application.',
        application: res?.application || null,
      };
    } catch (err) {
      const message = err?.message || 'Could not submit reseller application.';
      showToast(message, 'error');
      return { ok: false, error: message };
    }
  }, [pushNotification, showToast]);

  const refreshMyApplication = useCallback(async () => {
    if (!user?.id) return null;
    try {
      const res = await apiClient.get('/api/reseller-applications/mine');
      if (res?.ok) {
        setUser((prev) =>
          prev
            ? authService.updateProfile(prev, {
                resellerApplication: res.latest || null,
                resellerApplicationStatus: res.latest?.status || null,
              })
            : prev
        );
        return res.latest || null;
      }
    } catch {
      // Ignore if migration 008 not yet applied
    }
    return null;
  }, [user?.id]);

  const updateUserProfile = useCallback(async (updates) => {
    const current = user;
    if (!current) return null;

    if (backendReady && current.authProvider === 'supabase') {
      try {
        const res = await apiClient.patch('/api/profile', {
          name: updates.name,
          phone: updates.phone,
          city: updates.city,
          address: updates.address,
          businessName: current.role === 'reseller' ? updates.businessName : undefined,
          bankAccount: current.role === 'reseller' ? updates.bankAccount : undefined,
        });
        if (res?.ok && res.profile) {
          const merged = authService.updateProfile(current, res.profile);
          setUser(merged);
          showToast('Profile updated', 'success');
          return merged;
        }
      } catch (err) {
        showToast(err?.message || 'Could not update profile.', 'error');
        return null;
      }
    }

    const next = authService.updateProfile(current, updates);
    setUser(next);
    if (current.role === 'customer') {
      setCustomers((list) =>
        platformService.saveCustomers(
          list.map((c) => (c.email === current.email || c.id === current.id ? { ...c, ...updates } : c))
        )
      );
    }
    if (current.role === 'reseller') {
      setResellers((list) =>
        platformService.saveResellers(
          list.map((r) => (r.email === current.email || r.id === current.id ? { ...r, ...updates } : r))
        )
      );
    }
    showToast('Profile updated', 'success');
    return next;
  }, [user, backendReady, showToast]);

  const uploadProfileMedia = useCallback(async (kind, dataUrl) => {
    const current = user;
    if (!current) return { ok: false, error: 'Please sign in first.' };

    if (backendReady && current.authProvider === 'supabase') {
      try {
        const res = await apiClient.post('/api/profile/media', { kind, dataUrl });
        if (res?.ok && res.url) {
          const patch =
            kind === 'cover'
              ? { coverUrl: res.url, ...(res.storagePath ? { coverPath: res.storagePath } : {}) }
              : { avatarUrl: res.url, ...(res.storagePath ? { avatarPath: res.storagePath } : {}) };
          const next = authService.updateProfile(current, patch);
          setUser(next);
          showToast(kind === 'cover' ? 'Cover photo updated' : 'Profile photo updated', 'success');
          return { ok: true, url: res.url, storagePath: res.storagePath || '' };
        }
        return { ok: false, error: res?.error || 'Upload failed.' };
      } catch (err) {
        const message = err?.message || 'Upload failed.';
        showToast(message, 'error');
        return { ok: false, error: message };
      }
    }

    const message =
      'Cloud storage backend is not ready yet. Run migration 014_phase_a_core_fixes.sql in Supabase SQL Editor.';
    showToast(message, 'error');
    return { ok: false, error: message };
  }, [user, backendReady, showToast]);

  const removeProfileMedia = useCallback(async (kind) => {
    const current = user;
    if (!current) return { ok: false, error: 'Please sign in first.' };

    if (backendReady && current.authProvider === 'supabase') {
      try {
        const res = await apiClient.delete(`/api/profile/media/${kind}`);
        if (res?.ok) {
          const patch =
            kind === 'cover'
              ? { coverUrl: '', coverPath: '' }
              : { avatarUrl: '', avatarPath: '' };
          const next = authService.updateProfile(current, patch);
          setUser(next);
          showToast(kind === 'cover' ? 'Cover photo removed' : 'Profile photo removed', 'info');
          return { ok: true };
        }
        return { ok: false, error: res?.error || 'Could not remove photo.' };
      } catch (err) {
        const message = err?.message || 'Could not remove photo.';
        showToast(message, 'error');
        return { ok: false, error: message };
      }
    }

    const patch =
      kind === 'cover'
        ? { coverUrl: '', coverPath: '' }
        : { avatarUrl: '', avatarPath: '' };
    const next = authService.updateProfile(current, patch);
    setUser(next);
    showToast(kind === 'cover' ? 'Cover photo removed' : 'Profile photo removed', 'info');
    return { ok: true };
  }, [user, backendReady, showToast]);

  const addCustomerAddress = useCallback((addressObj) => {
    setUser((prev) => {
      if (!prev) return prev;
      const existing = prev.savedAddresses || [];
      const nextAddr = {
        ...addressObj,
        id: `addr-${Date.now()}`,
        isDefault: Boolean(addressObj.isDefault || existing.length === 0),
      };
      const updatedList = nextAddr.isDefault
        ? [...existing.map((a) => ({ ...a, isDefault: false })), nextAddr]
        : [...existing, nextAddr];
      const next = authService.updateProfile(prev, { savedAddresses: updatedList });
      showToast('Address saved', 'success');
      return next;
    });
  }, [showToast]);

  const removeCustomerAddress = useCallback((addressId) => {
    setUser((prev) => {
      if (!prev) return prev;
      const filtered = (prev.savedAddresses || []).filter((a) => a.id !== addressId);
      const next = authService.updateProfile(prev, { savedAddresses: filtered });
      showToast('Address removed', 'info');
      return next;
    });
  }, [showToast]);

  const logout = useCallback(async () => {
    const prevUserId = authUserIdRef.current || user?.id || null;
    authEpochRef.current += 1;
    // Clear browser caches & in-memory state WITHOUT deleting the user's Supabase DB cart!
    await authService.logout(prevUserId);
    applyUnauthenticatedState(prevUserId);
    setAuthLoading(false);
    showToast('Signed out successfully', 'info');
  }, [user?.id, applyUnauthenticatedState, showToast]);

  // Orders & centralized tracking
  const placeCustomerOrder = useCallback(
    async (payload) => {
      if (backendReady) {
        if (!user?.id || user?.authProvider !== 'supabase') {
          const msg = 'Please sign in to place an order.';
          showToast(msg, 'info');
          throw new Error(msg);
        }
        const idempotencyKey = String(payload?.idempotencyKey || '').trim();
        if (!idempotencyKey || idempotencyKey.length < 8 || idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey)) {
          const msg = 'Missing checkout idempotency key. Please refresh and try again.';
          showToast(msg, 'info');
          throw new Error(msg);
        }
        try {
          let verifiedItems = (payload.items || []).map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
            variant: item.variant || 'Standard',
            ...(item.variantId ? { variantId: item.variantId } : {}),
          }));

          // Refresh and validate cart items against the live Supabase catalog before checkout
          const catalogRes = await apiClient.get('/api/catalog');
          if (catalogRes?.ok && catalogRes.schemaReady && Array.isArray(catalogRes.products)) {
            setAllProducts(catalogRes.products);
            productService.saveProducts(catalogRes.products);

            const byId = new Map(
              catalogRes.products
                .filter((p) => p && p.id)
                .map((p) => [String(p.id), p])
            );

            const { validItems, removedItems, changed } = reconcileCartWithCatalog(
              cartRef.current,
              catalogRes.products
            );
            if (changed) {
              setCart(validItems);
              cartService.saveCart(validItems, user?.id || null);
              if (removedItems.length > 0 && user?.id && user?.authProvider === 'supabase') {
                for (const stale of removedItems) {
                  if (stale?.variantKey) {
                    apiClient.delete(`/api/cart/${encodeURIComponent(stale.variantKey)}`).catch(() => {});
                  }
                }
              }
            }

            const missingItems = (payload.items || []).filter(
              (item) => !item?.productId || !byId.has(String(item.productId))
            );
            if (missingItems.length > 0) {
              const names = missingItems
                .map((i) => i.name || i.productId)
                .filter(Boolean)
                .join(', ');
              const msg = `Some items in your cart are no longer available in the live catalog and were removed: ${names}. Please re-add them before checking out.`;
              showToast(msg, 'info');
              throw new Error(msg);
            }

            verifiedItems = (payload.items || []).map((item) => {
              const dbProduct = byId.get(String(item.productId));
              return {
                productId: dbProduct.id,
                quantity: item.quantity,
                variant: item.variant || 'Standard',
                ...(item.variantId ? { variantId: item.variantId } : {}),
              };
            });
          }

          const res = await apiClient.post('/api/orders', {
            customerName: payload.customerName,
            email: payload.email || '',
            phone: payload.phone,
            address: payload.address,
            deliveryMethod: payload.deliveryMethod,
            paymentMethod: payload.paymentMethod,
            couponCode: payload.couponCode || '',
            idempotencyKey,
            items: verifiedItems,
          });
          if (res?.ok && res.order) {
            const isReplay = Boolean(res.idempotentReplay || res.order.idempotent_replay);
            const serverOrder = {
              id: res.order.order_number,
              dbId: res.order.id,
              customerName: res.order.customer_name || payload.customerName,
              email: res.order.customer_email || payload.email || '',
              phone: res.order.customer_phone || payload.phone,
              address: res.order.shipping_address || payload.address,
              deliveryMethod: res.order.delivery_method || payload.deliveryMethod,
              paymentMethod: res.order.payment_method || payload.paymentMethod,
              trackingNumber: res.order.tracking_number,
              courierProvider: res.order.courier_provider,
              status: res.order.order_status,
              paymentStatus: res.order.payment_status,
              subtotal: Number(res.order.subtotal),
              discount: Number(res.order.discount_amount),
              deliveryFee: Number(res.order.delivery_fee),
              total: Number(res.order.total_amount),
              items: verifiedItems,
              date: new Date().toISOString().slice(0, 10),
              type: 'customer',
              idempotentReplay: isReplay,
            };
            setOrders((prev) => {
              const exists = prev.some((o) => o.dbId === serverOrder.dbId || o.id === serverOrder.id);
              const next = exists
                ? prev.map((o) => (o.dbId === serverOrder.dbId || o.id === serverOrder.id ? { ...o, ...serverOrder } : o))
                : [serverOrder, ...prev];
              return orderService.saveOrders(next);
            });
            clearCart();
            if (!isReplay) {
              pushNotification(`New order ${serverOrder.id}`, `${serverOrder.customerName} placed an order worth ৳${Number(serverOrder.total || 0).toLocaleString('en-IN')}.`, 'order');
              showToast(`Order ${serverOrder.id} placed`, 'success');
            }
            return serverOrder;
          }
          throw new Error(res?.error || 'Unable to place order.');
        } catch (err) {
          showToast(err.message || 'Unable to place order. Please verify stock and try again.', 'info');
          throw err;
        }
      }

      const { order, orders: nextOrders } = orderService.createCustomerOrder(payload, orders);
      setOrders(nextOrders);
      setPayments((prev) =>
        platformService.savePayments([
          {
            id: `PAY-${Math.floor(600 + Math.random() * 900)}`,
            orderId: order.id,
            customerName: order.customerName,
            method: order.paymentMethod || 'Cash on Delivery',
            amount: Number(order.total || 0),
            status: order.paymentMethod === 'Cash on Delivery' ? 'Pending' : 'Success',
            date: order.date,
            ref: order.paymentMethod === 'Cash on Delivery' ? 'COD-PENDING' : `REF-${Math.floor(100000 + Math.random() * 900000)}`,
          },
          ...prev,
        ])
      );
      clearCart();
      pushNotification(`New order ${order.id}`, `${order.customerName} placed an order worth ৳${Number(order.total || 0).toLocaleString('en-IN')}.`, 'order');
      showToast(`Order ${order.id} placed`, 'success');
      return order;
    },
    [backendReady, orders, clearCart, showToast, pushNotification, user?.id, user?.authProvider]
  );

  const refreshOrders = useCallback(async () => {
    if (!backendReady || !user?.id || user?.authProvider !== 'supabase') {
      return { ok: true, orders: ordersRef.current };
    }
    const targetUserId = user.id;
    const isActiveReseller =
      user.role === 'reseller' &&
      (user.resellerStatus === 'Active' || user.resellerStatus === 'Verified');
    const endpoint =
      user.role === 'admin'
        ? '/api/admin/orders'
        : isActiveReseller
        ? '/api/reseller/sales'
        : '/api/orders';
    const res = await apiClient.get(endpoint);
    if (!res?.ok || !Array.isArray(res.orders)) {
      throw new Error(res?.error || 'Failed to load orders.');
    }
    if (authUserIdRef.current === targetUserId) {
      setOrders(res.orders);
    }
    return res;
  }, [backendReady, user?.id, user?.authProvider, user?.role, user?.resellerStatus]);

  const updateOrderTracking = useCallback(
    async (orderId, patch = {}) => {
      const actor = user?.name || 'Admin';
      if (backendReady && user?.authProvider === 'supabase' && user?.role === 'admin') {
        try {
          const res = await apiClient.patch(`/api/admin/orders/${encodeURIComponent(orderId)}`, patch);
          if (!res?.ok) {
            throw new Error(res?.error || 'Failed to update order status.');
          }
          await refreshOrders().catch(() => {});
          if (patch.status) {
            logActivity('Updated Order Tracking', `${orderId} → ${patch.status}`);
            pushNotification(`Order ${orderId} updated`, `Status changed to ${patch.status}.`, 'order');
          } else {
            logActivity('Updated Shipment Details', orderId);
          }
          showToast(`Order ${orderId} tracking updated`, 'success');
          return res;
        } catch (err) {
          showToast(err?.message || 'Failed to update order status.', 'info');
          throw err;
        }
      }

      setOrders((prev) => {
        const next = prev.map((o) =>
          o.id === orderId ? applyOrderTrackingUpdate(o, patch, actor) : o
        );
        orderService.saveOrders(next);
        return next;
      });
      if (patch.status) {
        logActivity('Updated Order Tracking', `${orderId} → ${patch.status}`);
        pushNotification(`Order ${orderId} updated`, `Status changed to ${patch.status}.`, 'order');
        if (patch.status === 'Delivered') {
          setTransactions((prev) => {
            const next = prev.map((tx) =>
              tx.orderId === orderId && tx.status === 'Pending' ? { ...tx, status: 'Paid' } : tx
            );
            return resellerService.saveTransactions(next);
          });
        }
      } else {
        logActivity('Updated Shipment Details', orderId);
      }
      showToast(`Order ${orderId} tracking updated`, 'success');
    },
    [backendReady, user, refreshOrders, showToast, logActivity, pushNotification]
  );

  const updateOrderStatus = useCallback(
    (orderId, status) => {
      updateOrderTracking(orderId, { status });
    },
    [updateOrderTracking]
  );

  const addOrderNote = useCallback(
    (orderId, noteText) => {
      const text = (noteText || '').trim();
      if (!text) return;
      const note = {
        id: `note-${Date.now()}`,
        text,
        author: user?.name || 'Admin',
        timestamp: formatShortTimestamp(),
      };
      setOrders((prev) => {
        const next = prev.map((o) =>
          o.id === orderId
            ? { ...o, internalNotes: [note, ...(o.internalNotes || [])] }
            : o
        );
        orderService.saveOrders(next);
        return next;
      });
      logActivity('Added Order Note', orderId);
      showToast('Internal note added', 'success');
    },
    [user, logActivity, showToast]
  );

  const processRefund = useCallback(
    (orderId, amount, reason) => {
      const numAmount = Number(amount || 0);
      const targetOrder = orders.find((o) => o.id === orderId);
      const refund = {
        id: `RFD-${Math.floor(210 + Math.random() * 780)}`,
        orderId,
        customerName: targetOrder?.customerName || 'Customer',
        amount: numAmount,
        reason: reason || 'Customer refund request',
        status: 'Refunded',
        requestedAt: new Date().toISOString().slice(0, 10),
      };
      setRefunds((prev) => platformService.saveRefunds([refund, ...prev]));
      updateOrderTracking(orderId, {
        status: 'Refunded',
        paymentStatus: 'Refunded',
        refundStatus: 'Refunded',
        refundAmount: numAmount,
        trackingNote: `Refund processed (৳${numAmount.toLocaleString('en-IN')}). ${reason || ''}`.trim(),
      });
      logActivity('Processed Refund', `${orderId} (৳${numAmount.toLocaleString('en-IN')})`);
    },
    [orders, updateOrderTracking, logActivity]
  );

  // Reseller draft & order creation
  const addToResellerDraft = useCallback(
    (product, sellingPrice) => {
      const priceToSell = Number(sellingPrice ?? product.price);
      setResellerDraft((prev) => {
        const existing = prev.find((i) => i.id === product.id);
        if (existing) {
          return prev.map((i) =>
            i.id === product.id ? { ...i, quantity: i.quantity + 1, sellingPrice: priceToSell } : i
          );
        }
        return [
          ...prev,
          {
            id: product.id,
            name: product.name,
            brand: product.brand,
            category: product.category,
            price: product.price,
            resellerPrice: product.resellerPrice,
            sellingPrice: priceToSell,
            quantity: 1,
            storage: product.storage,
          },
        ];
      });
      showToast(`Added ${product.name} to reseller order`, 'success');
    },
    [showToast]
  );

  const updateResellerDraftItem = useCallback((id, patch) => {
    setResellerDraft((prev) =>
      prev.map((i) => (i.id === id ? { ...i, ...patch } : i)).filter((i) => i.quantity > 0)
    );
  }, []);

  const removeResellerDraftItem = useCallback((id) => {
    setResellerDraft((prev) => prev.filter((i) => i.id !== id));
  }, []);

  const submitResellerOrder = useCallback(
    async ({ customerName, phone, address, paymentMethod, idempotencyKey }) => {
      if (resellerDraft.length === 0) return null;
      const visibleSet = new Set(products.map((p) => p.id));
      const allowedItems = resellerDraft.filter((i) => visibleSet.has(i.id));
      if (allowedItems.length === 0) {
        showToast('All selected products are currently unavailable.', 'info');
        return null;
      }
      if (allowedItems.length !== resellerDraft.length) {
        setResellerDraft(allowedItems);
        showToast('Some disabled products were removed from your draft.', 'info');
      }

      if (backendReady) {
        const cleanKey = String(idempotencyKey || '').trim();
        if (!cleanKey || cleanKey.length < 8 || cleanKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(cleanKey)) {
          const msg = 'Missing order idempotency key. Please try again.';
          showToast(msg, 'info');
          throw new Error(msg);
        }
        try {
          const res = await apiClient.post('/api/reseller/orders', {
            customerName,
            phone,
            address,
            paymentMethod: paymentMethod || 'Cash on Delivery',
            deliveryMethod: 'Nationwide Insured Courier',
            idempotencyKey: cleanKey,
            items: allowedItems.map((item) => ({
              productId: item.id,
              quantity: Number(item.quantity || 1),
              variant: item.variant || item.storage?.[0] || 'Standard',
              ...(item.variantId ? { variantId: item.variantId } : {}),
              sellingPrice: Number(item.sellingPrice ?? item.price ?? 0),
            })),
          });
          if (!res?.ok || !res.order) {
            throw new Error(res?.error || 'Unable to place reseller order.');
          }

          const isReplay = Boolean(res.idempotentReplay || res.order.idempotent_replay);
          await refreshOrders().catch(() => {});
          setResellerDraft([]);
          const orderNum = res.order.order_number || res.order.id;
          if (!isReplay) {
            showToast(`Reseller order ${orderNum} placed`, 'success');
          }
          return {
            id: orderNum,
            dbId: res.order.id,
            trackingNumber: res.order.tracking_number,
            status: res.order.order_status,
            paymentStatus: res.order.payment_status,
            total: Number(res.order.total_amount || 0),
            type: 'reseller',
            idempotentReplay: isReplay,
          };
        } catch (err) {
          showToast(err?.message || 'Unable to place reseller order.', 'info');
          throw err;
        }
      }

      const newOrder = resellerService.buildResellerOrderPayload({
        customerName,
        phone,
        address,
        paymentMethod,
        items: allowedItems,
        reseller: user,
      });
      const nextOrders = [newOrder, ...orders];
      setOrders(nextOrders);
      orderService.saveOrders(nextOrders);

      const newTxn = {
        id: `TXN-${Math.floor(9030 + Math.random() * 900)}`,
        date: newOrder.date,
        orderId: newOrder.id,
        description: `Pending profit for ${customerName}`,
        amount: newOrder.estimatedProfit,
        status: 'Pending',
      };
      const nextTxns = [newTxn, ...transactions];
      setTransactions(nextTxns);
      resellerService.saveTransactions(nextTxns);

      setResellerDraft([]);
      showToast(`Reseller order ${newOrder.id} created`, 'success');
      return newOrder;
    },
    [backendReady, resellerDraft, products, user, orders, transactions, refreshOrders, showToast]
  );

  const ensureAdminPermission = useCallback(() => {
    if (!visibilityService.canMutateVisibility(user)) {
      showToast('Admin permission required to modify visibility settings.', 'info');
      return false;
    }
    return true;
  }, [user, showToast]);

  // Admin Product CRUD
  const addProduct = useCallback(
    (payload, options = {}) => {
      if (!ensureAdminPermission()) return null;
      const isAuthoritative = Boolean(options.authoritative && payload?.id);
      if (isAuthoritative) {
        const syncedProduct = {
          ...payload,
          id: String(payload.id),
          isActive: payload.isActive !== false,
        };
        setAllProducts((prev) => {
          const next = [syncedProduct, ...prev.filter((p) => p.id !== syncedProduct.id)];
          return productService.saveProducts(next);
        });
        showToast(`Added ${syncedProduct.name}`, 'success');
        return syncedProduct;
      }

      const slug = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const price = Number(payload.price);
      const originalPrice = Number(payload.originalPrice || price);
      const catMatch = categories.find((c) => c.slug === payload.category);
      const newProduct = {
        ...payload,
        id: payload.id || `p-${Date.now()}`,
        slug: payload.slug || slug,
        sku: payload.sku || `TV-${payload.category.slice(0, 3).toUpperCase()}-${Math.floor(200 + Math.random() * 700)}`,
        price,
        originalPrice,
        resellerPrice: Number(payload.resellerPrice || Math.round(price * 0.9)),
        discount: originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0,
        stock: Number(payload.stock ?? 10),
        isActive: payload.isActive !== false,
        rating: payload.rating ?? 4.8,
        reviewCount: payload.reviewCount ?? 0,
        image: payload.image || catMatch?.image || '',
        visualType:
          payload.visualType ||
          (payload.category === 'phones'
            ? 'phone'
            : payload.category === 'laptops'
            ? 'laptop'
            : payload.category === 'tablets'
            ? 'tablet'
            : payload.category === 'smart-watches'
            ? 'watch'
            : payload.category === 'sounds'
            ? 'headphone'
            : payload.category === 'smart-tvs'
            ? 'tv'
            : payload.category === 'monitors'
            ? 'monitor'
            : payload.category === 'home-appliances'
            ? 'purifier'
            : 'charger'),
        colors: Array.isArray(payload.colors) ? payload.colors : ['Black', 'Silver'],
        storage: Array.isArray(payload.storage) ? payload.storage : ['Standard'],
        gallery: Array.isArray(payload.gallery) ? payload.gallery : [],
        specifications: payload.specifications || { Warranty: '1 Year Brand Warranty' },
        reviews: Array.isArray(payload.reviews) ? payload.reviews : [],
      };
      setAllProducts((prev) => {
        const next = [newProduct, ...prev.filter((p) => p.id !== newProduct.id)];
        return productService.saveProducts(next);
      });
      showToast(`Added ${newProduct.name}`, 'success');
      return newProduct;
    },
    [categories, ensureAdminPermission, showToast]
  );

  const updateProduct = useCallback(
    (id, updates) => {
      if (!ensureAdminPermission()) return;
      setAllProducts((prev) => {
        const next = prev.map((p) => {
          if (p.id !== id) return p;
          const price = Number(updates.price ?? p.price);
          const originalPrice = Number(updates.originalPrice ?? p.originalPrice);
          return {
            ...p,
            ...updates,
            price,
            originalPrice,
            resellerPrice: Number(updates.resellerPrice ?? p.resellerPrice),
            stock: Number(updates.stock ?? p.stock),
            discount: originalPrice > price ? Math.round(((originalPrice - price) / originalPrice) * 100) : 0,
            isActive: updates.isActive !== undefined ? Boolean(updates.isActive) : p.isActive !== false,
          };
        });
        return productService.saveProducts(next);
      });
      showToast('Product updated', 'success');
    },
    [ensureAdminPermission, showToast]
  );

  const toggleProductActive = useCallback(
    (id, nextActive) => {
      if (!ensureAdminPermission()) return;
      setAllProducts((prev) => {
        const next = prev.map((p) => (p.id === id ? { ...p, isActive: Boolean(nextActive) } : p));
        return productService.saveProducts(next);
      });
      showToast(nextActive ? 'Product enabled' : 'Product hidden from storefront', nextActive ? 'success' : 'info');
    },
    [ensureAdminPermission, showToast]
  );

  const bulkSetProductsActive = useCallback(
    (ids, nextActive) => {
      if (!ensureAdminPermission() || !ids?.length) return;
      const set = new Set(ids);
      setAllProducts((prev) => {
        const next = prev.map((p) => (set.has(p.id) ? { ...p, isActive: Boolean(nextActive) } : p));
        return productService.saveProducts(next);
      });
      showToast(
        `${ids.length} product(s) ${nextActive ? 'enabled' : 'disabled'}`,
        nextActive ? 'success' : 'info'
      );
    },
    [ensureAdminPermission, showToast]
  );

  const deleteProduct = useCallback(
    (id) => {
      if (!ensureAdminPermission()) return;
      setAllProducts((prev) => {
        const next = prev.filter((p) => p.id !== id);
        return productService.saveProducts(next);
      });
      showToast('Product deleted', 'info');
    },
    [ensureAdminPermission, showToast]
  );

  // Category Visibility & Management (Supabase-backed when backendReady)
  const toggleCategoryActive = useCallback(
    async (slug, nextActive) => {
      if (!ensureAdminPermission()) return;
      const desired = Boolean(nextActive);
      if (backendReady) {
        const prevSnapshot = categoriesRef.current;
        setCategories((prev) =>
          visibilityService.sortByOrder(
            prev.map((c) => (c.slug === slug ? { ...c, isActive: desired } : c))
          )
        );
        try {
          const res = await apiClient.patch(`/api/admin/categories/${encodeURIComponent(slug)}`, {
            isActive: desired,
          });
          if (!res?.ok || !res.category) {
            throw new Error(res?.error || 'Failed to save category visibility.');
          }
          const updated = applyCategoryAssetFallback(res.category);
          setCategories((prev) => {
            const next = visibilityService.sortByOrder(
              prev.map((c) => (c.slug === slug ? { ...c, ...updated } : c))
            );
            visibilityService.saveCategories(next);
            return next;
          });
          showToast(
            desired ? 'Category enabled across website' : 'Category disabled & hidden across website',
            desired ? 'success' : 'info'
          );
        } catch (err) {
          setCategories(prevSnapshot);
          showToast(err?.message || 'Failed to save category visibility to database.', 'info');
        }
        return;
      }
      setCategories((prev) => {
        const next = prev.map((c) => (c.slug === slug ? { ...c, isActive: desired } : c));
        return visibilityService.saveCategories(next);
      });
      showToast(
        desired ? 'Category enabled across website' : 'Category disabled & hidden across website',
        desired ? 'success' : 'info'
      );
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const bulkSetCategoriesActive = useCallback(
    async (slugs, nextActive) => {
      if (!ensureAdminPermission() || !slugs?.length) return;
      const desired = Boolean(nextActive);
      if (backendReady) {
        const prevSnapshot = categoriesRef.current;
        const set = new Set(slugs);
        setCategories((prev) =>
          visibilityService.sortByOrder(
            prev.map((c) => (set.has(c.slug) ? { ...c, isActive: desired } : c))
          )
        );
        try {
          const results = await Promise.allSettled(
            slugs.map((slug) =>
              apiClient.patch(`/api/admin/categories/${encodeURIComponent(slug)}`, {
                isActive: desired,
              })
            )
          );
          const updatedMap = new Map();
          let failedCount = 0;
          results.forEach((result) => {
            if (result.status === 'fulfilled' && result.value?.ok && result.value.category) {
              const cat = applyCategoryAssetFallback(result.value.category);
              updatedMap.set(cat.slug, cat);
            } else {
              failedCount += 1;
            }
          });
          if (updatedMap.size === 0) {
            setCategories(prevSnapshot);
            showToast('Failed to update selected categories in database.', 'info');
            return;
          }
          setCategories((prev) => {
            const next = visibilityService.sortByOrder(
              prev.map((c) => (updatedMap.has(c.slug) ? { ...c, ...updatedMap.get(c.slug) } : c))
            );
            visibilityService.saveCategories(next);
            return next;
          });
          showToast(
            failedCount > 0
              ? `Updated ${updatedMap.size} category(ies); ${failedCount} failed to save.`
              : `${updatedMap.size} categor${updatedMap.size === 1 ? 'y' : 'ies'} ${desired ? 'enabled' : 'disabled'}`,
            failedCount > 0 ? 'info' : desired ? 'success' : 'info'
          );
        } catch (err) {
          setCategories(prevSnapshot);
          showToast(err?.message || 'Failed to update categories in database.', 'info');
        }
        return;
      }
      const set = new Set(slugs);
      setCategories((prev) => {
        const next = prev.map((c) => (set.has(c.slug) ? { ...c, isActive: desired } : c));
        return visibilityService.saveCategories(next);
      });
      showToast(
        `${slugs.length} categor${slugs.length === 1 ? 'y' : 'ies'} ${desired ? 'enabled' : 'disabled'}`,
        desired ? 'success' : 'info'
      );
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const updateCategory = useCallback(
    async (slug, patch) => {
      if (!ensureAdminPermission()) return;
      if (backendReady) {
        const prevSnapshot = categoriesRef.current;
        setCategories((prev) =>
          visibilityService.sortByOrder(prev.map((c) => (c.slug === slug ? { ...c, ...patch } : c)))
        );
        try {
          const payload = {};
          if (patch.name !== undefined) payload.name = patch.name;
          if (patch.description !== undefined) payload.description = patch.description;
          if (patch.icon !== undefined) payload.icon = patch.icon;
          if (patch.bannerTitle !== undefined) payload.bannerTitle = patch.bannerTitle;
          if (patch.bannerSubtitle !== undefined) payload.bannerSubtitle = patch.bannerSubtitle;
          if (patch.isActive !== undefined) payload.isActive = Boolean(patch.isActive);
          if (patch.displayOrder !== undefined) payload.displayOrder = Number(patch.displayOrder);
          const res = await apiClient.patch(`/api/admin/categories/${encodeURIComponent(slug)}`, payload);
          if (!res?.ok || !res.category) {
            throw new Error(res?.error || 'Failed to update category.');
          }
          const updated = applyCategoryAssetFallback(res.category);
          setCategories((prev) => {
            const next = visibilityService.sortByOrder(
              prev.map((c) => (c.slug === slug ? { ...c, ...updated } : c))
            );
            visibilityService.saveCategories(next);
            return next;
          });
          showToast('Category updated', 'success');
        } catch (err) {
          setCategories(prevSnapshot);
          showToast(err?.message || 'Failed to save category changes to database.', 'info');
        }
        return;
      }
      setCategories((prev) => {
        const next = prev.map((c) => (c.slug === slug ? { ...c, ...patch } : c));
        return visibilityService.saveCategories(next);
      });
      showToast('Category updated', 'success');
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const reorderCategory = useCallback(
    async (slug, direction) => {
      if (!ensureAdminPermission()) return;
      const prevSnapshot = categoriesRef.current;
      const sorted = visibilityService.sortByOrder(prevSnapshot);
      const idx = sorted.findIndex((c) => c.slug === slug);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const copy = [...sorted];
      [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
      const reindexed = copy.map((cat, i) => ({ ...cat, displayOrder: i + 1 }));
      const changed = reindexed.filter((cat, i) => sorted[i]?.slug !== cat.slug || sorted[i]?.displayOrder !== cat.displayOrder);
      setCategories(reindexed);
      if (!backendReady) {
        visibilityService.saveCategories(reindexed);
        return;
      }
      try {
        const results = await Promise.all(
          changed.map((cat) =>
            apiClient.patch(`/api/admin/categories/${encodeURIComponent(cat.slug)}`, {
              displayOrder: cat.displayOrder,
            })
          )
        );
        const updatedMap = new Map(
          results
            .filter((r) => r?.ok && r.category)
            .map((r) => {
              const cat = applyCategoryAssetFallback(r.category);
              return [cat.slug, cat];
            })
        );
        setCategories((prev) => {
          const next = visibilityService.sortByOrder(
            prev.map((c) => (updatedMap.has(c.slug) ? { ...c, ...updatedMap.get(c.slug) } : c))
          );
          visibilityService.saveCategories(next);
          return next;
        });
      } catch (err) {
        setCategories(prevSnapshot);
        showToast(err?.message || 'Failed to save category order to database.', 'info');
      }
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const addCategory = useCallback(
    (payload) => {
      if (!ensureAdminPermission()) return null;
      const slug = (payload.slug || payload.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!slug) return null;
      const created = {
        id: slug,
        slug,
        name: payload.name.trim(),
        description: payload.description || 'Curated electronics category.',
        icon: payload.icon || 'Package',
        tint: 'bg-blue-50/80 text-[#0b63ce] border-blue-100',
        image: resolveBundledAsset(payload.image || ''),
        bannerImage: resolveBundledAsset(
          payload.bannerImage || '/src/assets/images/promo_workspace_banner_1798018741393.jpg'
        ),
        bannerTitle: payload.bannerTitle || payload.name.trim(),
        bannerSubtitle: payload.bannerSubtitle || 'Verified products with warranty.',
        subcategories: payload.subcategories || [],
        brands: payload.brands || [],
        highlights: [],
        isActive: payload.isActive !== false,
        displayOrder: categories.length + 1,
      };
      setCategories((prev) => {
        if (prev.some((c) => c.slug === slug)) return prev;
        return visibilityService.saveCategories([...prev, created]);
      });
      showToast(`Category "${created.name}" added`, 'success');
      return created;
    },
    [categories.length, ensureAdminPermission, showToast]
  );

  const deleteCategory = useCallback(
    (slug) => {
      if (!ensureAdminPermission()) return;
      setCategories((prev) => visibilityService.saveCategories(prev.filter((c) => c.slug !== slug)));
      showToast('Category removed (products preserved in database)', 'info');
    },
    [ensureAdminPermission, showToast]
  );

  // Brand Visibility & Management (Supabase-backed when backendReady)
  const toggleBrandActive = useCallback(
    async (id, nextActive) => {
      if (!ensureAdminPermission()) return;
      const desired = Boolean(nextActive);
      if (backendReady) {
        try {
          const res = await apiClient.patch(`/api/admin/brands/${encodeURIComponent(id)}`, {
            isActive: desired,
          });
          if (!res?.ok || !res.brand) {
            throw new Error(res?.error || 'Failed to save brand visibility.');
          }
          setBrands((prev) => {
            const next = visibilityService.sortByOrder(
              prev.map((b) => (b.id === id ? { ...b, ...res.brand } : b))
            );
            visibilityService.saveBrands(next);
            return next;
          });
          showToast(
            desired ? 'Brand enabled across website' : 'Brand disabled & hidden across website',
            desired ? 'success' : 'info'
          );
        } catch (err) {
          showToast(err?.message || 'Failed to save brand visibility to database.', 'error');
        }
        return;
      }
      setBrands((prev) => {
        const next = prev.map((b) => (b.id === id ? { ...b, isActive: desired } : b));
        return visibilityService.saveBrands(next);
      });
      showToast(
        desired ? 'Brand enabled across website' : 'Brand disabled & hidden across website',
        desired ? 'success' : 'info'
      );
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const bulkSetBrandsActive = useCallback(
    async (ids, nextActive) => {
      if (!ensureAdminPermission() || !ids?.length) return;
      const desired = Boolean(nextActive);
      if (backendReady) {
        try {
          const results = await Promise.allSettled(
            ids.map((id) =>
              apiClient.patch(`/api/admin/brands/${encodeURIComponent(id)}`, {
                isActive: desired,
              })
            )
          );
          const updatedMap = new Map();
          let failedCount = 0;
          let firstErrorMessage = '';
          results.forEach((result) => {
            if (result.status === 'fulfilled' && result.value?.ok && result.value.brand) {
              updatedMap.set(result.value.brand.id, result.value.brand);
            } else {
              failedCount += 1;
              if (!firstErrorMessage) {
                firstErrorMessage =
                  result.status === 'rejected'
                    ? result.reason?.message || ''
                    : result.value?.error || '';
              }
            }
          });
          if (updatedMap.size === 0) {
            showToast(
              firstErrorMessage || 'Failed to update selected brands in database.',
              'error'
            );
            return;
          }
          setBrands((prev) => {
            const next = visibilityService.sortByOrder(
              prev.map((b) => (updatedMap.has(b.id) ? { ...b, ...updatedMap.get(b.id) } : b))
            );
            visibilityService.saveBrands(next);
            return next;
          });
          showToast(
            failedCount > 0
              ? `Updated ${updatedMap.size} brand(s); ${failedCount} failed${firstErrorMessage ? `: ${firstErrorMessage}` : '.'}`
              : `${updatedMap.size} brand(s) ${desired ? 'enabled' : 'disabled'}`,
            failedCount > 0 ? 'error' : desired ? 'success' : 'info'
          );
        } catch (err) {
          showToast(err?.message || 'Failed to update brands in database.', 'error');
        }
        return;
      }
      const set = new Set(ids);
      setBrands((prev) => {
        const next = prev.map((b) => (set.has(b.id) ? { ...b, isActive: desired } : b));
        return visibilityService.saveBrands(next);
      });
      showToast(
        `${ids.length} brand(s) ${desired ? 'enabled' : 'disabled'}`,
        desired ? 'success' : 'info'
      );
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const updateBrand = useCallback(
    async (id, patch) => {
      if (!ensureAdminPermission()) return;
      if (backendReady) {
        try {
          const payload = {};
          if (patch.name !== undefined) payload.name = patch.name;
          if (patch.origin !== undefined) payload.origin = patch.origin;
          if (patch.tagline !== undefined) payload.tagline = patch.tagline;
          if (patch.logoUrl !== undefined) payload.logoUrl = patch.logoUrl;
          if (patch.isActive !== undefined) payload.isActive = Boolean(patch.isActive);
          if (patch.displayOrder !== undefined) payload.displayOrder = Number(patch.displayOrder);
          const res = await apiClient.patch(`/api/admin/brands/${encodeURIComponent(id)}`, payload);
          if (!res?.ok || !res.brand) {
            throw new Error(res?.error || 'Failed to update brand.');
          }
          setBrands((prev) => {
            const next = visibilityService.sortByOrder(
              prev.map((b) => (b.id === id ? { ...b, ...res.brand } : b))
            );
            visibilityService.saveBrands(next);
            return next;
          });
          showToast('Brand updated', 'success');
        } catch (err) {
          showToast(err?.message || 'Failed to save brand changes to database.', 'error');
        }
        return;
      }
      setBrands((prev) => {
        const next = prev.map((b) => (b.id === id ? { ...b, ...patch } : b));
        return visibilityService.saveBrands(next);
      });
      showToast('Brand updated', 'success');
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const reorderBrand = useCallback(
    async (id, direction) => {
      if (!ensureAdminPermission()) return;
      const sorted = visibilityService.sortByOrder(brandsRef.current);
      const idx = sorted.findIndex((b) => b.id === id);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const copy = [...sorted];
      [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
      const reindexed = copy.map((brand, i) => ({ ...brand, displayOrder: i + 1 }));
      const changed = reindexed.filter((brand, i) => sorted[i]?.id !== brand.id || sorted[i]?.displayOrder !== brand.displayOrder);
      if (!backendReady) {
        setBrands(reindexed);
        visibilityService.saveBrands(reindexed);
        return;
      }
      try {
        const results = await Promise.all(
          changed.map((brand) =>
            apiClient.patch(`/api/admin/brands/${encodeURIComponent(brand.id)}`, {
              displayOrder: brand.displayOrder,
            })
          )
        );
        const updatedMap = new Map(
          results
            .filter((r) => r?.ok && r.brand)
            .map((r) => [r.brand.id, r.brand])
        );
        setBrands((prev) => {
          const next = visibilityService.sortByOrder(
            prev.map((b) => (updatedMap.has(b.id) ? { ...b, ...updatedMap.get(b.id) } : b))
          );
          visibilityService.saveBrands(next);
          return next;
        });
      } catch (err) {
        showToast(err?.message || 'Failed to save brand order to database.', 'error');
      }
    },
    [backendReady, ensureAdminPermission, showToast]
  );

  const addBrand = useCallback(
    (payload) => {
      if (!ensureAdminPermission()) return null;
      const id = (payload.id || payload.name)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      if (!id) return null;
      const created = {
        id,
        name: payload.name.trim(),
        tagline: payload.tagline || 'Official hardware partner',
        origin: payload.origin || 'Global',
        isActive: payload.isActive !== false,
        displayOrder: brands.length + 1,
      };
      setBrands((prev) => {
        if (prev.some((b) => b.id === id)) return prev;
        return visibilityService.saveBrands([...prev, created]);
      });
      showToast(`Brand "${created.name}" added`, 'success');
      return created;
    },
    [brands.length, ensureAdminPermission, showToast]
  );

  const deleteBrand = useCallback(
    (id) => {
      if (!ensureAdminPermission()) return;
      setBrands((prev) => visibilityService.saveBrands(prev.filter((b) => b.id !== id)));
      showToast('Brand removed (products preserved in database)', 'info');
    },
    [ensureAdminPermission, showToast]
  );

  // Homepage Section Management (persisted to Supabase site_settings.homepage_sections)
  const persistHomepageSections = useCallback(
    async (nextSections, prevSnapshot, successMsg) => {
      const normalized = visibilityService.mergeHomepageSections(nextSections);
      setHomepageSections(normalized);
      if (!backendReady) {
        visibilityService.saveSections(normalized);
        if (successMsg) showToast(successMsg.text, successMsg.tone || 'success');
        return true;
      }
      try {
        const payload = visibilityService.toPersistedHomepageSections(normalized);
        const res = await apiClient.put('/api/admin/settings/homepage_sections', {
          value: payload,
          isPublic: true,
        });
        if (!res?.ok || !res.setting) {
          throw new Error(res?.error || 'Failed to save homepage sections.');
        }
        const saved = visibilityService.mergeHomepageSections(res.setting.value);
        setHomepageSections(saved);
        visibilityService.saveSections(saved);
        if (successMsg) showToast(successMsg.text, successMsg.tone || 'success');
        return true;
      } catch (err) {
        setHomepageSections(prevSnapshot);
        showToast(err?.message || 'Failed to save homepage section settings to database.', 'info');
        return false;
      }
    },
    [backendReady, showToast]
  );

  const toggleSectionActive = useCallback(
    async (id, nextActive) => {
      if (!ensureAdminPermission()) return;
      const desired = Boolean(nextActive);
      const prevSnapshot = homepageSectionsRef.current;
      const next = prevSnapshot.map((s) => (s.id === id ? { ...s, isActive: desired } : s));
      await persistHomepageSections(next, prevSnapshot, {
        text: desired ? 'Homepage section enabled' : 'Homepage section hidden',
        tone: desired ? 'success' : 'info',
      });
    },
    [ensureAdminPermission, persistHomepageSections]
  );

  const updateSection = useCallback(
    async (id, patch) => {
      if (!ensureAdminPermission()) return;
      const prevSnapshot = homepageSectionsRef.current;
      const next = prevSnapshot.map((s) => (s.id === id ? { ...s, ...patch } : s));
      await persistHomepageSections(next, prevSnapshot, {
        text: 'Homepage section updated',
        tone: 'success',
      });
    },
    [ensureAdminPermission, persistHomepageSections]
  );

  const reorderSection = useCallback(
    async (id, direction) => {
      if (!ensureAdminPermission()) return;
      const prevSnapshot = homepageSectionsRef.current;
      const sorted = [...prevSnapshot].sort((a, b) => a.displayOrder - b.displayOrder);
      const idx = sorted.findIndex((s) => s.id === id);
      if (idx === -1) return;
      const swapIdx = direction === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= sorted.length) return;
      const copy = [...sorted];
      [copy[idx], copy[swapIdx]] = [copy[swapIdx], copy[idx]];
      const reindexed = copy.map((sec, i) => ({ ...sec, displayOrder: i + 1 }));
      await persistHomepageSections(reindexed, prevSnapshot);
    },
    [ensureAdminPermission, persistHomepageSections]
  );

  const resetVisibilityDefaults = useCallback(async () => {
    if (!ensureAdminPermission()) return;
    if (!backendReady) {
      const defaults = visibilityService.resetDefaults();
      setCategories(defaults.categories);
      setBrands(defaults.brands);
      setHomepageSections(defaults.sections);
      setAllProducts((prev) => productService.saveProducts(prev.map((p) => ({ ...p, isActive: true }))));
      showToast('All visibility settings restored to defaults', 'success');
      return;
    }

    const prevCats = categoriesRef.current;
    const prevBrands = brandsRef.current;
    const prevSecs = homepageSectionsRef.current;
    const defaultSections = visibilityService.mergeHomepageSections(undefined);
    const resetCats = prevCats.map((c, idx) => ({ ...c, isActive: true, displayOrder: idx + 1 }));
    const resetBrands = prevBrands.map((b, idx) => ({ ...b, isActive: true, displayOrder: idx + 1 }));

    const secOk = await persistHomepageSections(defaultSections, prevSecs);
    const [catResults, brandResults] = await Promise.all([
      Promise.allSettled(
        resetCats.map((c) =>
          apiClient.patch(`/api/admin/categories/${encodeURIComponent(c.slug)}`, {
            isActive: true,
            displayOrder: c.displayOrder,
          })
        )
      ),
      Promise.allSettled(
        resetBrands.map((b) =>
          apiClient.patch(`/api/admin/brands/${encodeURIComponent(b.id)}`, {
            isActive: true,
            displayOrder: b.displayOrder,
          })
        )
      ),
    ]);

    const updatedCats = new Map();
    catResults.forEach((r) => {
      if (r.status === 'fulfilled' && r.value?.ok && r.value.category) {
        const cat = applyCategoryAssetFallback(r.value.category);
        updatedCats.set(cat.slug, cat);
      }
    });
    const updatedBrands = new Map();
    brandResults.forEach((r) => {
      if (r.status === 'fulfilled' && r.value?.ok && r.value.brand) {
        updatedBrands.set(r.value.brand.id, r.value.brand);
      }
    });

    if (updatedCats.size > 0) {
      const nextCats = visibilityService.sortByOrder(
        prevCats.map((c) => (updatedCats.has(c.slug) ? { ...c, ...updatedCats.get(c.slug) } : c))
      );
      setCategories(nextCats);
      visibilityService.saveCategories(nextCats);
    }
    if (updatedBrands.size > 0) {
      const nextBrands = visibilityService.sortByOrder(
        prevBrands.map((b) => (updatedBrands.has(b.id) ? { ...b, ...updatedBrands.get(b.id) } : b))
      );
      setBrands(nextBrands);
      visibilityService.saveBrands(nextBrands);
    }

    const failed =
      (secOk ? 0 : 1) +
      (resetCats.length - updatedCats.size) +
      (resetBrands.length - updatedBrands.size);
    showToast(
      failed > 0
        ? `Restored defaults with ${failed} item(s) failing to save.`
        : 'All visibility settings restored to defaults',
      failed > 0 ? 'info' : 'success'
    );
  }, [backendReady, ensureAdminPermission, persistHomepageSections, showToast]);

  const updateResellerStatus = useCallback(
    (id, status) => {
      setResellers((prev) =>
        platformService.saveResellers(prev.map((r) => (r.id === id ? { ...r, status } : r)))
      );
      logActivity('Updated Reseller Status', `${id} → ${status}`);
      showToast(`Reseller status set to ${status}`, 'success');
    },
    [showToast, logActivity]
  );

  const updateReseller = useCallback(
    (id, patch) => {
      setResellers((prev) =>
        platformService.saveResellers(prev.map((r) => (r.id === id ? { ...r, ...patch } : r)))
      );
      logActivity('Updated Reseller Profile', id);
      showToast('Reseller updated', 'success');
    },
    [showToast, logActivity]
  );

  const settleResellerPayout = useCallback(
    (txnId) => {
      setTransactions((prev) => {
        const next = prev.map((tx) => (tx.id === txnId ? { ...tx, status: 'Paid' } : tx));
        return resellerService.saveTransactions(next);
      });
      logActivity('Settled Reseller Payout', txnId);
      showToast(`Payout ${txnId} marked as Paid`, 'success');
    },
    [showToast, logActivity]
  );

  const updateCustomer = useCallback(
    (id, patch) => {
      setCustomers((prev) =>
        platformService.saveCustomers(prev.map((c) => (c.id === id ? { ...c, ...patch } : c)))
      );
      logActivity('Updated Customer', id);
      showToast('Customer profile updated', 'success');
    },
    [showToast, logActivity]
  );

  const toggleCustomerStatus = useCallback(
    (id) => {
      setCustomers((prev) =>
        platformService.saveCustomers(
          prev.map((c) =>
            c.id === id ? { ...c, status: c.status === 'Active' ? 'Deactivated' : 'Active' } : c
          )
        )
      );
      logActivity('Toggled Customer Status', id);
      showToast('Customer status updated', 'info');
    },
    [showToast, logActivity]
  );

  const addReview = useCallback(
    (payload) => {
      const review = {
        id: `rev-${Date.now()}`,
        date: new Date().toISOString().slice(0, 10),
        status: 'Pending',
        reported: false,
        ...payload,
      };
      setReviews((prev) => platformService.saveReviews([review, ...prev]));
      pushNotification('New product review', `${review.customerName} reviewed ${review.productName}.`, 'review');
      showToast('Review submitted for moderation', 'success');
    },
    [showToast, pushNotification]
  );

  const updateReviewStatus = useCallback(
    (id, status, reported) => {
      setReviews((prev) =>
        platformService.saveReviews(
          prev.map((r) =>
            r.id === id
              ? { ...r, status, reported: reported !== undefined ? reported : r.reported }
              : r
          )
        )
      );
      logActivity('Moderated Review', `${id} → ${status}`);
      showToast(`Review marked ${status}`, 'success');
    },
    [showToast, logActivity]
  );

  const deleteReview = useCallback(
    (id) => {
      setReviews((prev) => platformService.saveReviews(prev.filter((r) => r.id !== id)));
      logActivity('Deleted Review', id);
      showToast('Review deleted', 'info');
    },
    [showToast, logActivity]
  );

  const addCoupon = useCallback(
    (coupon) => {
      const normalized = {
        ...coupon,
        code: coupon.code.trim().toUpperCase(),
        usage: 0,
        status: coupon.status || 'Active',
      };
      setCoupons((prev) => platformService.saveCoupons([normalized, ...prev.filter((c) => c.code !== normalized.code)]));
      logActivity('Created Coupon', normalized.code);
      showToast(`Coupon ${normalized.code} created`, 'success');
    },
    [showToast, logActivity]
  );

  const updateCoupon = useCallback(
    (code, patch) => {
      setCoupons((prev) =>
        platformService.saveCoupons(prev.map((c) => (c.code === code ? { ...c, ...patch } : c)))
      );
      showToast(`Coupon ${code} updated`, 'success');
    },
    [showToast]
  );

  const deleteCoupon = useCallback(
    (code) => {
      setCoupons((prev) => platformService.saveCoupons(prev.filter((c) => c.code !== code)));
      logActivity('Deleted Coupon', code);
      showToast(`Coupon ${code} deleted`, 'info');
    },
    [showToast, logActivity]
  );

  const updateDeliveryConfig = useCallback(
    (patch) => {
      setDeliveryConfig((prev) => platformService.saveDeliveryConfig({ ...prev, ...patch }));
      logActivity('Updated Delivery Configuration', 'Shipping zones & charges');
      showToast('Delivery settings saved', 'success');
    },
    [showToast, logActivity]
  );

  const saveCourier = useCallback(
    (courier) => {
      setCouriers((prev) => {
        const exists = prev.some((c) => c.id === courier.id);
        const next = exists
          ? prev.map((c) => (c.id === courier.id ? { ...c, ...courier } : c))
          : [{ ...courier, id: courier.id || `cur-${Date.now()}` }, ...prev];
        return platformService.saveCouriers(next);
      });
      showToast(`Courier ${courier.name} saved`, 'success');
    },
    [showToast]
  );

  const deleteCourier = useCallback(
    (id) => {
      setCouriers((prev) => platformService.saveCouriers(prev.filter((c) => c.id !== id)));
      showToast('Courier removed', 'info');
    },
    [showToast]
  );

  const updateRefundStatus = useCallback(
    (id, status) => {
      setRefunds((prev) => platformService.saveRefunds(prev.map((r) => (r.id === id ? { ...r, status } : r))));
      logActivity('Updated Refund Status', `${id} → ${status}`);
      showToast(`Refund ${id} marked ${status}`, 'success');
    },
    [showToast, logActivity]
  );

  const submitComplaint = useCallback(
    (payload) => {
      const item = {
        id: `CMP-${Math.floor(310 + Math.random() * 680)}`,
        date: new Date().toISOString().slice(0, 10),
        status: 'Open',
        priority: payload.priority || 'Normal',
        source: payload.source || user?.role || 'customer',
        senderId: user?.id || 'guest',
        senderName: payload.senderName || user?.name || 'Guest User',
        ...payload,
      };
      setComplaints((prev) => platformService.saveComplaints([item, ...prev]));
      pushNotification('New support ticket', `${item.subject} (${item.source})`, 'support');
      showToast(`Support ticket ${item.id} submitted`, 'success');
      return item;
    },
    [user, showToast, pushNotification]
  );

  const updateComplaintStatus = useCallback(
    (id, status) => {
      setComplaints((prev) =>
        platformService.saveComplaints(prev.map((c) => (c.id === id ? { ...c, status } : c)))
      );
      logActivity('Updated Support Ticket', `${id} → ${status}`);
      showToast(`Ticket ${id} marked ${status}`, 'success');
    },
    [showToast, logActivity]
  );

  const updateSiteSettings = useCallback(
    (patch) => {
      setSiteSettings((prev) => {
        const next = {
          ...prev,
          ...patch,
          policies: patch.policies ? { ...prev.policies, ...patch.policies } : prev.policies,
          notificationsConfig: patch.notificationsConfig
            ? { ...prev.notificationsConfig, ...patch.notificationsConfig }
            : prev.notificationsConfig,
        };
        return platformService.saveSiteSettings(next);
      });
      if (patch.maintenanceMode !== undefined) {
        logActivity('Toggled Maintenance Mode', patch.maintenanceMode ? 'Enabled' : 'Disabled');
      } else {
        logActivity('Updated Site Settings', Object.keys(patch).join(', '));
      }
      showToast('Website settings saved', 'success');
    },
    [showToast, logActivity]
  );

  const markNotificationRead = useCallback((id) => {
    setNotifications((prev) =>
      platformService.saveNotifications(prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    );
  }, []);

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => platformService.saveNotifications(prev.map((n) => ({ ...n, read: true }))));
    showToast('All notifications marked read', 'info');
  }, [showToast]);

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <StoreContext.Provider
      value={{
        // Globally filtered storefront datasets
        products,
        activeCategories,
        activeBrands,
        // Raw datasets for Admin Control Center
        allProducts,
        categories,
        brands,
        homepageSections,
        canManageVisibility,
        backendReady,
        // Store state
        cart,
        cartCount,
        wishlist,
        recentIds,
        user,
        authLoading,
        authError,
        refreshAuthProfile,
        orders,
        transactions,
        customers,
        coupons,
        resellers,
        reviews,
        deliveryConfig,
        couriers,
        payments,
        refunds,
        complaints,
        siteSettings,
        notifications,
        activityLogs,
        loginHistory,
        resellerDraft,
        toast,
        cartDrawerOpen,
        setCartDrawerOpen,
        showToast,
        addToCart,
        removeFromCart,
        updateCartQuantity,
        clearCart,
        toggleWishlist,
        recordRecentView,
        login,
        loginAsRole,
        register,
        fetchResellerPrefill,
        submitResellerApplication,
        refreshMyApplication,
        updateUserProfile,
        uploadProfileMedia,
        removeProfileMedia,
        addCustomerAddress,
        removeCustomerAddress,
        logout,
        placeCustomerOrder,
        refreshOrders,
        updateOrderStatus,
        updateOrderTracking,
        addOrderNote,
        processRefund,
        addToResellerDraft,
        updateResellerDraftItem,
        removeResellerDraftItem,
        submitResellerOrder,
        // Admin CRUD & Visibility Management
        addProduct,
        updateProduct,
        deleteProduct,
        toggleProductActive,
        bulkSetProductsActive,
        toggleCategoryActive,
        bulkSetCategoriesActive,
        updateCategory,
        reorderCategory,
        addCategory,
        deleteCategory,
        toggleBrandActive,
        bulkSetBrandsActive,
        updateBrand,
        reorderBrand,
        addBrand,
        deleteBrand,
        toggleSectionActive,
        updateSection,
        reorderSection,
        resetVisibilityDefaults,
        updateResellerStatus,
        updateReseller,
        settleResellerPayout,
        updateCustomer,
        toggleCustomerStatus,
        addReview,
        updateReviewStatus,
        deleteReview,
        addCoupon,
        updateCoupon,
        deleteCoupon,
        updateDeliveryConfig,
        saveCourier,
        deleteCourier,
        updateRefundStatus,
        submitComplaint,
        updateComplaintStatus,
        updateSiteSettings,
        markNotificationRead,
        markAllNotificationsRead,
        logActivity,
      }}
    >
      {children}
    </StoreContext.Provider>
  );
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
