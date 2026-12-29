import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Router } from 'express';
import { requireAuth, requireRole } from '../auth.ts';
import {
  bannerUpsertSchema,
  brandPatchSchema,
  categoryPatchSchema,
  couponSchema,
  formatZodError,
  homepageSectionsSettingSchema,
  imageUploadSchema,
  inventoryAdjustSchema,
  inventoryConfigSchema,
  partialReturnSchema,
  productImageAttachSchema,
  productPatchSchema,
  productUpsertSchema,
  resellerProductAssignSchema,
  updateOrderTrackingSchema,
  variantSaveSchema,
  walletAdjustmentSchema,
  withdrawalReviewSchema,
} from '../validation.ts';
import {
  mapBrandRow,
  mapCategoryRow,
  mapInventoryTransactionRow,
  mapOrderRow,
  mapProductRow,
  mapResellerSaleRow,
  mapWalletTransactionRow,
  mapWithdrawalRequestRow,
} from '../mappers.ts';
import { isPermissionDeniedError, isSchemaMissingError } from '../supabase.ts';
import { logAdminAction } from '../audit.ts';
import { deleteStoredImage, handleAdminImageUpload, resolveProfileMediaUrls } from '../upload.ts';

export const adminRouter = Router();

// Every admin route requires a verified Supabase session with role === 'admin'
adminRouter.use(requireAuth, requireRole('admin'));

function sanitizeSearch(raw: unknown): string {
  return String(raw || '')
    .trim()
    .replace(/[%_,()]/g, '')
    .slice(0, 100);
}

async function getLowStockThreshold(client: SupabaseClient): Promise<number> {
  const { data } = await client
    .from('site_settings')
    .select('value')
    .eq('key', 'inventory_config')
    .maybeSingle();
  const raw = Number((data?.value as Record<string, unknown> | null)?.lowStockThreshold);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 10_000) {
    return Math.floor(raw);
  }
  return 10;
}

async function getWalletConfig(client: SupabaseClient) {
  const { data } = await client
    .from('site_settings')
    .select('value')
    .eq('key', 'reseller_wallet_config')
    .maybeSingle();
  const val = (data?.value as Record<string, unknown> | null) || {};
  const days = Number(val.returnPeriodDays);
  const minAmt = Number(val.minWithdrawalAmount);
  return {
    commissionSettlementMode: String(val.commissionSettlementMode || 'option_b_reserved'),
    returnPeriodDays: Number.isFinite(days) && days >= 0 && days <= 365 ? Math.floor(days) : 7,
    minWithdrawalAmount: Number.isFinite(minAmt) && minAmt >= 0 ? minAmt : 100,
  };
}

async function resolveOrderDbId(client: SupabaseClient, orderIdOrNumber: string): Promise<string | null> {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderIdOrNumber);
  if (isUuid) return orderIdOrNumber;
  const { data: found } = await client
    .from('orders')
    .select('id')
    .eq('order_number', orderIdOrNumber)
    .maybeSingle();
  return found?.id || null;
}

// ---- OVERVIEW ----
adminRouter.get('/overview', async (req, res) => {
  const client = req.auth!.client;
  const [ordersRes, productsRes, usersRes, resellersRes, reviewsRes, ticketsRes, lowStockThreshold] = await Promise.all([
    client.from('orders').select('order_status, total_amount, delivery_fee, refund_amount'),
    client.from('products').select('id, stock_quantity, is_active'),
    client.from('profiles').select('id, role'),
    client.from('reseller_profiles').select('id, reseller_status, total_earnings'),
    client.from('reviews').select('id, review_status'),
    client.from('support_tickets').select('id, status'),
    getLowStockThreshold(client),
  ]);

  const firstErr = ordersRes.error || productsRes.error;
  if (firstErr) {
    return res.status(isSchemaMissingError(firstErr) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(firstErr) ? 'Database schema not migrated yet.' : 'Failed to load overview.',
    });
  }

  const orders = ordersRes.data || [];
  const totalRevenue = orders
    .filter((o) => !['Cancelled', 'Refunded'].includes(o.order_status))
    .reduce((s, o) => s + Number(o.total_amount || 0), 0);

  return res.json({
    ok: true,
    metrics: {
      totalRevenue,
      totalOrders: orders.length,
      deliveredOrders: orders.filter((o) => o.order_status === 'Delivered').length,
      pendingOrders: orders.filter((o) => ['Order Placed', 'Order Confirmed', 'Processing'].includes(o.order_status)).length,
      totalProducts: (productsRes.data || []).length,
      lowStockThreshold,
      lowStockProducts: (productsRes.data || []).filter((p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= lowStockThreshold).length,
      outOfStockProducts: (productsRes.data || []).filter((p) => Number(p.stock_quantity) <= 0).length,
      totalCustomers: (usersRes.data || []).filter((u) => u.role === 'customer').length,
      totalResellers: (resellersRes.data || []).length,
      pendingReviews: (reviewsRes.data || []).filter((r) => r.review_status === 'Pending').length,
      openTickets: (ticketsRes.data || []).filter((t) => t.status === 'Open').length,
    },
  });
});

// ---- SECURE ADMIN IMAGE UPLOADS (Cloudinary or Supabase Storage) ----
adminRouter.post('/uploads', async (req, res) => {
  const parsed = imageUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  try {
    const uploaded = await handleAdminImageUpload(
      req.auth!.client,
      parsed.data.dataUrl,
      parsed.data.folder
    );
    await logAdminAction(
      req,
      'upload_media',
      uploaded.publicId || parsed.data.folder,
      `Uploaded ${parsed.data.folder} image (${uploaded.provider}, ${Math.round(uploaded.size / 1024)} KB)`,
      { folder: parsed.data.folder, provider: uploaded.provider, mimeType: uploaded.mimeType, size: uploaded.size },
      'media',
      uploaded.publicId
    );
    return res.status(201).json({ ok: true, image: uploaded });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Image upload failed.',
    });
  }
});

// ---- PRODUCTS (With Server-Side Pagination — 10 per page default) ----
adminRouter.get('/products', async (req, res) => {
  const hasPaging = req.query.page !== undefined || req.query.pageSize !== undefined;
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const pageSize = Math.min(Math.max(1, Math.floor(Number(req.query.pageSize) || 10)), 100);
  const search = sanitizeSearch(req.query.search);
  const filter = String(req.query.filter || 'all').trim().toLowerCase();

  let query = req.auth!.client
    .from('products')
    .select('*, product_images(*)', { count: 'exact' })
    .order('created_at', { ascending: false });

  const lowStockThreshold = await getLowStockThreshold(req.auth!.client);

  if (search) {
    query = query.or(`name.ilike.%${search}%,brand_name.ilike.%${search}%,sku.ilike.%${search}%,category_slug.ilike.%${search}%`);
  }
  if (filter === 'visible') query = query.eq('is_active', true);
  if (filter === 'hidden') query = query.eq('is_active', false);
  if (filter === 'in_stock') query = query.gt('stock_quantity', 0);
  if (filter === 'low') query = query.gt('stock_quantity', 0).lte('stock_quantity', lowStockThreshold);
  if (filter === 'out') query = query.lte('stock_quantity', 0);

  if (hasPaging) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);
  }

  const { data, error, count } = await query;
  if (error) {
    console.error('[TechVault Admin Products] Failed to load products:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      page,
      pageSize,
      filter,
    });
    const schemaMissing = isSchemaMissingError(error);
    const permissionDenied = isPermissionDeniedError(error);
    const status = schemaMissing ? 503 : permissionDenied ? 403 : 500;
    return res.status(status).json({
      ok: false,
      schemaReady: !schemaMissing,
      error: schemaMissing
        ? 'Products schema is missing required table or column. Run migration 012.'
        : permissionDenied
        ? 'Database permission denied while loading products.'
        : 'Failed to load products.',
    });
  }

  const total = count ?? (data || []).length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const products = (data || []).map((row) => {
    const mapped = mapProductRow(row, { includeResellerPrice: true });
    const images = Array.isArray(row.product_images)
      ? [...row.product_images].sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0))
      : [];
    return { ...mapped, images };
  });

  return res.json({
    ok: true,
    products,
    items: products,
    total,
    page,
    pageSize,
    totalPages,
  });
});

adminRouter.post('/products', async (req, res) => {
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const p = parsed.data;
  const slug = (p.slug || p.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `product-${Date.now()}`;
  const id = p.id || `p-${Date.now()}`;
  const originalPrice = p.originalPrice ?? p.price;
  const discountPercent =
    originalPrice > p.price ? Math.round(((originalPrice - p.price) / originalPrice) * 100) : 0;

  const insertPayload: Record<string, unknown> = {
    id,
    slug,
    sku: p.sku || `TV-${p.category.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
    name: p.name,
    brand_id: p.brand.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    brand_name: p.brand,
    category_slug: p.category,
    subcategory: p.subcategory || '',
    description: p.description || '',
    price: p.price,
    original_price: originalPrice,
    reseller_price: p.resellerPrice ?? Math.round(p.price * 0.9),
    discount_percent: discountPercent,
    stock_quantity: p.stock,
    badge: p.badge || '',
    visual_type: p.visualType || 'phone',
    image_url: p.image || '',
    colors: p.colors || ['Black', 'Silver'],
    storage_options: p.storage || ['Standard'],
    specifications: p.specifications || {},
    is_active: p.isActive !== false,
    is_featured: Boolean(p.featured),
    is_trending: Boolean(p.trending),
    is_new_arrival: Boolean(p.newArrival),
    is_best_selling: Boolean(p.bestSelling),
    is_flash_sale: Boolean(p.flashSale),
    online_exclusive: Boolean(p.onlineExclusive),
    is_preorder: Boolean(p.preOrder),
    product_status: p.stock > 0 ? 'Active' : 'Out of Stock',
  };

  const { data, error } = await req.auth!.client
    .from('products')
    .insert(insertPayload)
    .select('*')
    .single();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({ ok: false, error: error.message });
  }

  // Attach uploaded gallery images if provided in request
  const galleryInput = Array.isArray(req.body?.images) ? req.body.images : [];
  if (galleryInput.length > 0) {
    const validRows = galleryInput
      .slice(0, 12)
      .map((img: Record<string, unknown>, idx: number) => ({
        product_id: data.id,
        image_url: String(img.url || img.imageUrl || ''),
        alt_text: String(img.altText || p.name).slice(0, 200),
        provider: ['local', 'supabase', 'cloudinary', 'external'].includes(String(img.provider))
          ? String(img.provider)
          : 'supabase',
        public_id: String(img.publicId || '').slice(0, 300),
        display_order: idx,
        is_primary: Boolean(img.isPrimary) || (idx === 0 && !galleryInput.some((g: Record<string, unknown>) => g.isPrimary)),
        mime_type: String(img.mimeType || '').slice(0, 60),
        file_size: Math.max(0, Math.floor(Number(img.size || img.fileSize || 0))),
        uploaded_by: req.auth!.userId,
      }))
      .filter((r: { image_url: string }) => r.image_url.length > 4);

    if (validRows.length > 0) {
      const { error: imgErr } = await req.auth!.client.from('product_images').insert(validRows);
      if (!imgErr) {
        const primary = validRows.find((r: { is_primary: boolean }) => r.is_primary) || validRows[0];
        if (primary && !data.image_url) {
          await req.auth!.client.from('products').update({ image_url: primary.image_url }).eq('id', data.id);
          data.image_url = primary.image_url;
        }
      }
    }
  }

  await logAdminAction(
    req,
    'create_product',
    data.name,
    `Created product "${data.name}" (price: ${p.price}, stock: ${p.stock})`,
    { productId: data.id, price: p.price, resellerPrice: data.reseller_price, stock: p.stock },
    'product',
    data.id
  );

  return res.status(201).json({ ok: true, product: mapProductRow(data, { includeResellerPrice: true }) });
});

adminRouter.patch('/products/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id) return res.status(400).json({ ok: false, error: 'Product ID is required.' });

  const parsed = productPatchSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const p = parsed.data;

  const { data: existing, error: fetchErr } = await req.auth!.client
    .from('products')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (fetchErr) {
    return res.status(isSchemaMissingError(fetchErr) ? 503 : 500).json({ ok: false, error: 'Failed to load product.' });
  }
  if (!existing) {
    return res.status(404).json({ ok: false, error: 'Product not found.' });
  }

  const patch: Record<string, unknown> = {};
  if (p.name !== undefined) patch.name = p.name;
  if (p.slug !== undefined) {
    const safeSlug = p.slug.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    if (!safeSlug) return res.status(400).json({ ok: false, error: 'Invalid product slug.' });
    patch.slug = safeSlug;
  }
  if (p.sku !== undefined) patch.sku = p.sku;
  if (p.price !== undefined) patch.price = p.price;
  if (p.originalPrice !== undefined) patch.original_price = p.originalPrice;
  if (p.resellerPrice !== undefined) patch.reseller_price = p.resellerPrice;
  if (p.isActive !== undefined) patch.is_active = p.isActive;
  if (p.productStatus !== undefined) patch.product_status = p.productStatus;
  if (p.category !== undefined) patch.category_slug = p.category;
  if (p.subcategory !== undefined) patch.subcategory = p.subcategory;
  if (p.brand !== undefined) {
    patch.brand_name = p.brand;
    patch.brand_id = p.brand.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  }
  if (p.badge !== undefined) patch.badge = p.badge;
  if (p.visualType !== undefined) patch.visual_type = p.visualType;
  if (p.description !== undefined) patch.description = p.description;
  if (p.image !== undefined) patch.image_url = p.image;
  if (p.colors !== undefined) patch.colors = p.colors;
  if (p.storage !== undefined) patch.storage_options = p.storage;
  if (p.specifications !== undefined) patch.specifications = p.specifications;
  if (p.featured !== undefined) patch.is_featured = p.featured;
  if (p.trending !== undefined) patch.is_trending = p.trending;
  if (p.newArrival !== undefined) patch.is_new_arrival = p.newArrival;
  if (p.bestSelling !== undefined) patch.is_best_selling = p.bestSelling;
  if (p.flashSale !== undefined) patch.is_flash_sale = p.flashSale;
  if (p.onlineExclusive !== undefined) patch.online_exclusive = p.onlineExclusive;
  if (p.preOrder !== undefined) patch.is_preorder = p.preOrder;

  if (p.price !== undefined || p.originalPrice !== undefined) {
    const nextPrice = p.price !== undefined ? p.price : Number(existing.price || 0);
    const nextOriginalPrice =
      p.originalPrice !== undefined ? p.originalPrice : Number(existing.original_price ?? nextPrice);
    patch.discount_percent =
      nextOriginalPrice > nextPrice
        ? Math.round(((nextOriginalPrice - nextPrice) / nextOriginalPrice) * 100)
        : 0;
  }

  // Route stock changes through audited adjust_inventory_atomic RPC so variant
  // synchronization and inventory_transactions history are never bypassed.
  const hasStockEdit = p.stock !== undefined;
  if (hasStockEdit) {
    const reason = (p.stockReason || 'Updated via product editor').trim().slice(0, 300);
    const { error: stockErr } = await req.auth!.client.rpc('adjust_inventory_atomic', {
      p_product_id: id,
      p_variant_id: null,
      p_new_stock: p.stock,
      p_reason: reason,
    });
    if (stockErr) {
      return res.status(400).json({ ok: false, error: stockErr.message || 'Stock adjustment failed.' });
    }
  }

  let data = existing;
  if (Object.keys(patch).length > 0) {
    const updateRes = await req.auth!.client.from('products').update(patch).eq('id', id).select('*').single();
    if (updateRes.error) return res.status(400).json({ ok: false, error: updateRes.error.message });
    data = updateRes.data;
  } else if (hasStockEdit) {
    const refetchRes = await req.auth!.client.from('products').select('*').eq('id', id).single();
    if (refetchRes.error) return res.status(404).json({ ok: false, error: refetchRes.error.message });
    data = refetchRes.data;
  }

  const changedFields = [...Object.keys(patch), ...(hasStockEdit ? ['stock_quantity'] : [])];
  await logAdminAction(
    req,
    'update_product',
    data.name,
    `Updated product "${data.name}" fields: ${changedFields.join(', ') || 'none'}`,
    { productId: id, changedFields, price: data.price, stock: data.stock_quantity },
    'product',
    id
  );

  return res.json({ ok: true, product: mapProductRow(data, { includeResellerPrice: true }) });
});

// ---- INVENTORY MANAGEMENT (Authoritative Stock, Variants, Reserved Units & Audit Ledger) ----
adminRouter.get('/inventory/config', async (req, res) => {
  const threshold = await getLowStockThreshold(req.auth!.client);
  return res.json({ ok: true, config: { lowStockThreshold: threshold } });
});

adminRouter.put('/inventory/config', async (req, res) => {
  const parsed = inventoryConfigSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const { data, error } = await req.auth!.client
    .from('site_settings')
    .upsert({
      key: 'inventory_config',
      value: { lowStockThreshold: parsed.data.lowStockThreshold },
      is_public: false,
    })
    .select('*')
    .single();

  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'update_inventory_config',
    'inventory_config',
    `Updated low-stock threshold to ${parsed.data.lowStockThreshold}`,
    { lowStockThreshold: parsed.data.lowStockThreshold },
    'setting',
    'inventory_config'
  );

  return res.json({ ok: true, config: data.value });
});

adminRouter.get('/inventory', async (req, res) => {
  const client = req.auth!.client;
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const pageSize = Math.min(Math.max(1, Math.floor(Number(req.query.pageSize) || 12)), 100);
  const search = sanitizeSearch(req.query.search).toLowerCase();
  const filter = String(req.query.filter || 'all').trim().toLowerCase();

  const [productsRes, variantsRes, openOrdersRes, lowStockThreshold] = await Promise.all([
    client
      .from('products')
      .select('id, sku, name, brand_name, category_slug, stock_quantity, price, reseller_price, image_url, is_active, product_status, updated_at, created_at')
      .order('updated_at', { ascending: false }),
    client
      .from('product_variants')
      .select('id, product_id, sku, color, storage, price_override, reseller_price_override, stock_quantity, is_active, created_at')
      .order('created_at', { ascending: true }),
    client
      .from('orders')
      .select('id, order_status, order_items(product_id, variant_id, quantity, returned_quantity)')
      .in('order_status', ['Order Placed', 'Order Confirmed', 'Processing', 'Ready to Ship']),
    getLowStockThreshold(client),
  ]);

  const firstErr = productsRes.error || variantsRes.error || openOrdersRes.error;
  if (firstErr) {
    const failedQuery = productsRes.error
      ? 'products'
      : variantsRes.error
      ? 'product_variants'
      : 'open_orders_reserved';
    console.error('[TechVault Admin Inventory] Failed to load inventory:', {
      failedQuery,
      code: firstErr.code,
      message: firstErr.message,
      details: firstErr.details,
      hint: firstErr.hint,
    });
    const schemaMissing = isSchemaMissingError(firstErr);
    const permissionDenied = isPermissionDeniedError(firstErr);
    const status = schemaMissing ? 503 : permissionDenied ? 403 : 500;
    return res.status(status).json({
      ok: false,
      schemaReady: !schemaMissing,
      error: schemaMissing
        ? 'Inventory schema is missing required table or column. Run migration 012.'
        : permissionDenied
        ? `Database permission denied while reading ${failedQuery}.`
        : 'Failed to load inventory.',
    });
  }

  // Compute reserved units from active unshipped orders (no duplicate stored column)
  const reservedByProduct = new Map<string, number>();
  const reservedByVariant = new Map<string, number>();
  for (const ord of openOrdersRes.data || []) {
    const items = Array.isArray(ord.order_items) ? ord.order_items : [];
    for (const item of items) {
      const remaining = Math.max(0, Number(item.quantity || 0) - Number(item.returned_quantity || 0));
      if (remaining <= 0) continue;
      if (item.product_id) {
        reservedByProduct.set(item.product_id, (reservedByProduct.get(item.product_id) || 0) + remaining);
      }
      if (item.variant_id) {
        reservedByVariant.set(item.variant_id, (reservedByVariant.get(item.variant_id) || 0) + remaining);
      }
    }
  }

  const variantsByProduct = new Map<string, Array<Record<string, unknown>>>();
  for (const v of variantsRes.data || []) {
    const vReserved = reservedByVariant.get(v.id) || 0;
    const vStock = Number(v.stock_quantity ?? 0);
    const list = variantsByProduct.get(v.product_id) || [];
    list.push({
      id: v.id,
      productId: v.product_id,
      sku: v.sku || '',
      color: v.color || '',
      storage: v.storage || '',
      label: [v.color, v.storage].filter(Boolean).join(' / ') || v.sku || 'Variant',
      priceOverride: v.price_override !== null ? Number(v.price_override) : null,
      resellerPriceOverride: v.reseller_price_override !== null ? Number(v.reseller_price_override) : null,
      stock: vStock,
      reservedStock: vReserved,
      availableStock: Math.max(0, vStock),
      isActive: v.is_active !== false,
      status: vStock <= 0 ? 'Out of Stock' : vStock <= lowStockThreshold ? 'Low Stock' : 'In Stock',
    });
    variantsByProduct.set(v.product_id, list);
  }

  const allItems = (productsRes.data || []).map((p) => {
    const allVariants = variantsByProduct.get(p.id) || [];
    const activeVariants = allVariants.filter((v) => v.isActive !== false);
    const hasVariants = activeVariants.length > 0;
    const currentStock = hasVariants
      ? activeVariants.reduce((sum, v) => sum + Number(v.stock || 0), 0)
      : Number(p.stock_quantity ?? 0);
    const reservedStock = reservedByProduct.get(p.id) || 0;
    const availableStock = Math.max(0, currentStock);
    const stockStatus =
      currentStock <= 0 ? 'Out of Stock' : currentStock <= lowStockThreshold ? 'Low Stock' : 'In Stock';

    return {
      id: p.id,
      sku: p.sku || '',
      name: p.name,
      brand: p.brand_name || '',
      category: p.category_slug || '',
      image: p.image_url || '',
      price: Number(p.price || 0),
      resellerPrice: Number(p.reseller_price || 0),
      isActive: p.is_active !== false,
      productStatus: p.product_status || 'Active',
      hasVariants,
      variantCount: allVariants.length,
      activeVariantCount: activeVariants.length,
      variants: allVariants,
      currentStock,
      reservedStock,
      availableStock,
      stockStatus,
      lowStock: currentStock > 0 && currentStock <= lowStockThreshold,
      outOfStock: currentStock <= 0,
      lastStockUpdate: p.updated_at || p.created_at || null,
    };
  });

  const summary = {
    totalProducts: allItems.length,
    inStockCount: allItems.filter((i) => i.currentStock > 0).length,
    lowStockCount: allItems.filter((i) => i.lowStock).length,
    outOfStockCount: allItems.filter((i) => i.outOfStock).length,
    variantProductCount: allItems.filter((i) => i.hasVariants).length,
    totalUnitsOnHand: allItems.reduce((s, i) => s + i.currentStock, 0),
    totalReservedUnits: allItems.reduce((s, i) => s + i.reservedStock, 0),
  };

  let filtered = allItems;
  if (search) {
    filtered = filtered.filter((i) => {
      const variantMatch = i.variants.some(
        (v) =>
          String(v.sku || '').toLowerCase().includes(search) ||
          String(v.label || '').toLowerCase().includes(search)
      );
      return (
        i.name.toLowerCase().includes(search) ||
        i.sku.toLowerCase().includes(search) ||
        i.brand.toLowerCase().includes(search) ||
        i.category.toLowerCase().includes(search) ||
        variantMatch
      );
    });
  }

  if (filter === 'in_stock') filtered = filtered.filter((i) => i.currentStock > 0);
  else if (filter === 'low') filtered = filtered.filter((i) => i.lowStock);
  else if (filter === 'out') filtered = filtered.filter((i) => i.outOfStock);
  else if (filter === 'variants') filtered = filtered.filter((i) => i.hasVariants);
  else if (filter === 'visible') filtered = filtered.filter((i) => i.isActive);
  else if (filter === 'hidden') filtered = filtered.filter((i) => !i.isActive);

  const total = filtered.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(page, totalPages);
  const start = (safePage - 1) * pageSize;

  return res.json({
    ok: true,
    lowStockThreshold,
    summary,
    items: filtered.slice(start, start + pageSize),
    total,
    page: safePage,
    pageSize,
    totalPages,
  });
});

adminRouter.post('/inventory/adjust', async (req, res) => {
  const parsed = inventoryAdjustSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const { data, error } = await req.auth!.client.rpc('adjust_inventory_atomic', {
    p_product_id: parsed.data.productId,
    p_variant_id: parsed.data.variantId || null,
    p_new_stock: parsed.data.newStock,
    p_reason: parsed.data.reason,
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to adjust inventory.',
    });
  }

  return res.json({ ok: true, result: data });
});

adminRouter.post('/inventory/variants', async (req, res) => {
  const parsed = variantSaveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const { data, error } = await req.auth!.client.rpc('save_product_variant_atomic', {
    p_product_id: parsed.data.productId,
    p_variant_id: parsed.data.variantId || null,
    p_sku: parsed.data.sku || null,
    p_color: parsed.data.color || '',
    p_storage: parsed.data.storage || '',
    p_price_override: parsed.data.priceOverride ?? null,
    p_reseller_price_override: parsed.data.resellerPriceOverride ?? null,
    p_stock_quantity: parsed.data.stockQuantity,
    p_is_active: parsed.data.isActive !== false,
    p_reason: parsed.data.reason || 'Variant created/updated by admin',
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to save variant.',
    });
  }

  return res.status(parsed.data.variantId ? 200 : 201).json({ ok: true, result: data });
});

adminRouter.patch('/inventory/variants/:variantId', async (req, res) => {
  const variantId = String(req.params.variantId || '').trim();
  const parsed = variantSaveSchema.safeParse({ ...req.body, variantId });
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const { data, error } = await req.auth!.client.rpc('save_product_variant_atomic', {
    p_product_id: parsed.data.productId,
    p_variant_id: variantId,
    p_sku: parsed.data.sku || null,
    p_color: parsed.data.color || '',
    p_storage: parsed.data.storage || '',
    p_price_override: parsed.data.priceOverride ?? null,
    p_reseller_price_override: parsed.data.resellerPriceOverride ?? null,
    p_stock_quantity: parsed.data.stockQuantity,
    p_is_active: parsed.data.isActive !== false,
    p_reason: parsed.data.reason || 'Variant updated by admin',
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to update variant.',
    });
  }

  return res.json({ ok: true, result: data });
});

adminRouter.get('/inventory/history', async (req, res) => {
  const productId = String(req.query.productId || '').trim();
  const variantId = String(req.query.variantId || '').trim();
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 300);

  let query = req.auth!.client
    .from('inventory_transactions')
    .select('*, products(name, sku), product_variants(sku, color, storage)')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (productId) query = query.eq('product_id', productId);
  if (variantId) query = query.eq('variant_id', variantId);

  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error)
        ? 'Inventory history table not migrated yet. Run migration 012.'
        : 'Failed to load inventory history.',
    });
  }

  return res.json({ ok: true, transactions: (data || []).map(mapInventoryTransactionRow) });
});

adminRouter.delete('/products/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  const { data: existing } = await req.auth!.client
    .from('products')
    .select('id, name, product_images(provider, public_id)')
    .eq('id', id)
    .maybeSingle();

  const { error } = await req.auth!.client.from('products').delete().eq('id', id);
  if (error) return res.status(400).json({ ok: false, error: error.message });

  if (existing && Array.isArray(existing.product_images)) {
    for (const img of existing.product_images) {
      if (img.public_id) {
        await deleteStoredImage(req.auth!.client, img.provider, img.public_id);
      }
    }
  }

  await logAdminAction(
    req,
    'delete_product',
    existing?.name || id,
    `Deleted product "${existing?.name || id}"`,
    { productId: id },
    'product',
    id
  );

  return res.json({ ok: true });
});

// ---- PRODUCT IMAGES GALLERY CRUD ----
adminRouter.get('/products/:id/images', async (req, res) => {
  const productId = String(req.params.id || '').trim();
  const { data, error } = await req.auth!.client
    .from('product_images')
    .select('*')
    .eq('product_id', productId)
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ ok: false, error: 'Failed to load product images.' });
  return res.json({ ok: true, images: data || [] });
});

adminRouter.post('/products/:id/images', async (req, res) => {
  const productId = String(req.params.id || '').trim();
  const parsed = productImageAttachSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const { count } = await req.auth!.client
    .from('product_images')
    .select('id', { count: 'exact', head: true })
    .eq('product_id', productId);

  const shouldBePrimary = parsed.data.isPrimary || (count || 0) === 0;
  if (shouldBePrimary) {
    await req.auth!.client
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', productId);
  }

  const { data, error } = await req.auth!.client
    .from('product_images')
    .insert({
      product_id: productId,
      image_url: parsed.data.url,
      alt_text: parsed.data.altText,
      provider: parsed.data.provider,
      public_id: parsed.data.publicId,
      is_primary: shouldBePrimary,
      mime_type: parsed.data.mimeType,
      file_size: parsed.data.fileSize,
      display_order: count || 0,
      uploaded_by: req.auth!.userId,
    })
    .select('*')
    .single();

  if (error) return res.status(400).json({ ok: false, error: error.message });

  if (shouldBePrimary) {
    await req.auth!.client
      .from('products')
      .update({ image_url: parsed.data.url })
      .eq('id', productId);
  }

  await logAdminAction(
    req,
    'add_product_image',
    productId,
    `Added image to product ${productId}${shouldBePrimary ? ' (set as primary)' : ''}`,
    { imageId: data.id, provider: parsed.data.provider, isPrimary: shouldBePrimary },
    'product_image',
    data.id
  );

  return res.status(201).json({ ok: true, image: data });
});

adminRouter.patch('/products/:id/images/:imageId/primary', async (req, res) => {
  const productId = String(req.params.id || '').trim();
  const imageId = String(req.params.imageId || '').trim();

  await req.auth!.client
    .from('product_images')
    .update({ is_primary: false })
    .eq('product_id', productId);

  const { data, error } = await req.auth!.client
    .from('product_images')
    .update({ is_primary: true })
    .eq('id', imageId)
    .eq('product_id', productId)
    .select('*')
    .single();

  if (error) return res.status(400).json({ ok: false, error: error.message });

  await req.auth!.client
    .from('products')
    .update({ image_url: data.image_url })
    .eq('id', productId);

  await logAdminAction(
    req,
    'set_primary_product_image',
    productId,
    `Set primary image for product ${productId}`,
    { imageId },
    'product_image',
    imageId
  );

  return res.json({ ok: true, image: data });
});

adminRouter.delete('/products/:id/images/:imageId', async (req, res) => {
  const productId = String(req.params.id || '').trim();
  const imageId = String(req.params.imageId || '').trim();

  const { data: existing } = await req.auth!.client
    .from('product_images')
    .select('*')
    .eq('id', imageId)
    .eq('product_id', productId)
    .maybeSingle();

  if (!existing) return res.status(404).json({ ok: false, error: 'Image not found.' });

  const { error } = await req.auth!.client
    .from('product_images')
    .delete()
    .eq('id', imageId)
    .eq('product_id', productId);

  if (error) return res.status(400).json({ ok: false, error: error.message });

  if (existing.public_id) {
    await deleteStoredImage(req.auth!.client, existing.provider, existing.public_id);
  }

  // Promote next remaining image if deleted image was primary
  if (existing.is_primary) {
    const { data: nextImg } = await req.auth!.client
      .from('product_images')
      .select('*')
      .eq('product_id', productId)
      .order('display_order', { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextImg) {
      await req.auth!.client.from('product_images').update({ is_primary: true }).eq('id', nextImg.id);
      await req.auth!.client.from('products').update({ image_url: nextImg.image_url }).eq('id', productId);
    } else {
      await req.auth!.client.from('products').update({ image_url: '' }).eq('id', productId);
    }
  }

  await logAdminAction(
    req,
    'delete_product_image',
    productId,
    `Deleted image from product ${productId}`,
    { imageId },
    'product_image',
    imageId
  );

  return res.json({ ok: true });
});

// ---- CATEGORIES ----
adminRouter.get('/categories', async (req, res) => {
  const { data, error } = await req.auth!.client
    .from('categories')
    .select('*')
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ ok: false, error: 'Failed to load categories.' });
  return res.json({ ok: true, categories: (data || []).map(mapCategoryRow) });
});

adminRouter.patch('/categories/:slug', async (req, res) => {
  const parsed = categoryPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const patch: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.description !== undefined) patch.description = parsed.data.description;
  if (parsed.data.icon !== undefined) patch.icon = parsed.data.icon;
  if (parsed.data.image !== undefined) patch.image_url = parsed.data.image;
  if (parsed.data.bannerImage !== undefined) patch.banner_image_url = parsed.data.bannerImage;
  if (parsed.data.bannerTitle !== undefined) patch.banner_title = parsed.data.bannerTitle;
  if (parsed.data.bannerSubtitle !== undefined) patch.banner_subtitle = parsed.data.bannerSubtitle;
  if (parsed.data.isActive !== undefined) patch.is_active = parsed.data.isActive;
  if (parsed.data.displayOrder !== undefined) patch.display_order = parsed.data.displayOrder;

  const { data, error } = await req.auth!.client
    .from('categories')
    .update(patch)
    .eq('slug', String(req.params.slug))
    .select('*')
    .single();

  if (error) {
    return res.status(error.code === 'PGRST116' ? 404 : 400).json({
      ok: false,
      error: error.code === 'PGRST116' ? 'Category not found.' : error.message,
    });
  }

  await logAdminAction(
    req,
    'update_category',
    data.name,
    `Updated category "${data.name}" (${Object.keys(patch).join(', ')})`,
    { slug: data.slug, changedFields: Object.keys(patch) },
    'category',
    data.slug
  );

  return res.json({ ok: true, category: mapCategoryRow(data) });
});

// ---- BRANDS ----
adminRouter.get('/brands', async (req, res) => {
  const { data, error } = await req.auth!.client
    .from('brands')
    .select('*')
    .order('display_order', { ascending: true });
  if (error) return res.status(500).json({ ok: false, error: 'Failed to load brands.' });
  return res.json({ ok: true, brands: (data || []).map(mapBrandRow) });
});

adminRouter.patch('/brands/:id', async (req, res) => {
  const parsed = brandPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const patch: Record<string, unknown> = {};
  if (parsed.data.name !== undefined) patch.name = parsed.data.name;
  if (parsed.data.tagline !== undefined) patch.tagline = parsed.data.tagline;
  if (parsed.data.origin !== undefined) patch.origin = parsed.data.origin;
  if (parsed.data.logoUrl !== undefined) patch.logo_url = parsed.data.logoUrl;
  if (parsed.data.isActive !== undefined) patch.is_active = parsed.data.isActive;
  if (parsed.data.displayOrder !== undefined) patch.display_order = parsed.data.displayOrder;

  if (Object.keys(patch).length === 0) {
    return res.status(400).json({ ok: false, error: 'No valid brand fields provided to update.' });
  }

  const { data, error } = await req.auth!.client
    .from('brands')
    .update(patch)
    .eq('id', String(req.params.id))
    .select('*')
    .single();

  if (error) {
    if (error.code === 'PGRST116') {
      return res.status(404).json({ ok: false, error: 'Brand not found.' });
    }
    if (isPermissionDeniedError(error)) {
      return res.status(403).json({
        ok: false,
        error:
          'Permission denied for table brands. Grant UPDATE on public.brands to the authenticated role while keeping the admin-only RLS policy enabled.',
      });
    }
    return res.status(400).json({ ok: false, error: error.message });
  }

  await logAdminAction(
    req,
    'update_brand',
    data.name,
    `Updated brand "${data.name}" (${Object.keys(patch).join(', ')})`,
    { brandId: data.id, changedFields: Object.keys(patch) },
    'brand',
    data.id
  );

  return res.json({ ok: true, brand: mapBrandRow(data) });
});

// ---- ORDERS & TRACKING (Atomic RPC) ----
adminRouter.get('/orders', async (req, res) => {
  const { data, error } = await req.auth!.client
    .from('orders')
    .select('*, order_items(*), order_tracking_events(*)')
    .order('created_at', { ascending: false })
    .limit(500);

  if (error) {
    console.error('[TechVault Admin Orders] Failed to load orders:', {
      code: error.code || null,
      message: error.message || null,
    });
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to load orders.',
    });
  }
  return res.json({
    ok: true,
    orders: (data || []).map((row) => mapOrderRow(row, { includeResellerFinancials: true })),
  });
});

adminRouter.patch('/orders/:id', async (req, res) => {
  const parsed = updateOrderTrackingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const orderIdOrNumber = String(req.params.id || '').trim();
  const dbId = await resolveOrderDbId(req.auth!.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: 'Order not found.' });

  const { data, error } = await req.auth!.client.rpc('transition_order_status_atomic', {
    p_order_id: dbId,
    p_next_status: parsed.data.status || 'Processing',
    p_courier_provider: parsed.data.courierProvider || null,
    p_tracking_number: parsed.data.trackingNumber || null,
    p_note: parsed.data.trackingNote || '',
    p_payment_confirmed: Boolean(parsed.data.paymentConfirmed),
    p_restore_inventory: Boolean(parsed.data.restoreInventory),
  });

  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'update_order_status',
    orderIdOrNumber,
    `Updated order ${orderIdOrNumber} status to "${parsed.data.status || 'Processing'}"`,
    {
      status: parsed.data.status,
      courierProvider: parsed.data.courierProvider || null,
      trackingNumber: parsed.data.trackingNumber || null,
      paymentConfirmed: Boolean(parsed.data.paymentConfirmed),
      restoreInventory: Boolean(parsed.data.restoreInventory),
    },
    'order',
    dbId
  );

  return res.json({ ok: true, result: data });
});

adminRouter.post('/orders/:id/confirm-payment', async (req, res) => {
  const orderIdOrNumber = String(req.params.id || '').trim();
  const dbId = await resolveOrderDbId(req.auth!.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: 'Order not found.' });

  const note = String(req.body?.note || '').trim().slice(0, 300);
  const { data, error } = await req.auth!.client.rpc('confirm_order_payment_atomic', {
    p_order_id: dbId,
    p_note: note,
  });

  if (error) return res.status(400).json({ ok: false, error: error.message || 'Payment confirmation failed.' });
  return res.json({ ok: true, result: data });
});

adminRouter.post('/orders/:id/restore-inventory', async (req, res) => {
  const orderIdOrNumber = String(req.params.id || '').trim();
  const dbId = await resolveOrderDbId(req.auth!.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: 'Order not found.' });

  const { data: orderRow, error: orderErr } = await req.auth!.client
    .from('orders')
    .select('id, order_status, inventory_restored_at')
    .eq('id', dbId)
    .maybeSingle();

  if (orderErr || !orderRow) {
    return res.status(404).json({ ok: false, error: 'Order not found.' });
  }
  if (orderRow.order_status === 'Failed Delivery') {
    return res.status(400).json({
      ok: false,
      error:
        'Stock cannot be automatically restored for Failed Delivery orders. Confirm the parcel physically returned to the warehouse, mark the order as Returned, and then restore stock.',
    });
  }
  if (orderRow.inventory_restored_at) {
    return res.status(400).json({
      ok: false,
      error: 'Inventory has already been restored for this order.',
    });
  }

  const reason = String(req.body?.reason || '').trim().slice(0, 300);
  const { data, error } = await req.auth!.client.rpc('restore_order_inventory_atomic', {
    p_order_id: dbId,
    p_reason: reason,
  });

  if (error) return res.status(400).json({ ok: false, error: error.message || 'Inventory restore failed.' });
  return res.json({ ok: true, result: data });
});

adminRouter.post('/orders/:id/return', async (req, res) => {
  const parsed = partialReturnSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const orderIdOrNumber = String(req.params.id || '').trim();
  const dbId = await resolveOrderDbId(req.auth!.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: 'Order not found.' });

  const idempotencyKey = parsed.data.idempotencyKey || `ret-${crypto.randomUUID()}`;
  const rpcItems = parsed.data.items.map((item) => ({
    ...(item.orderItemId ? { order_item_id: item.orderItemId } : {}),
    ...(item.productId ? { product_id: item.productId } : {}),
    ...(item.variantId ? { variant_id: item.variantId } : {}),
    quantity: item.quantity,
  }));

  const { data, error } = await req.auth!.client.rpc('process_order_return_atomic', {
    p_order_id: dbId,
    p_idempotency_key: idempotencyKey,
    p_items: rpcItems,
    p_restore_inventory: parsed.data.restoreInventory !== false,
    p_reason: parsed.data.reason,
  });

  if (error) return res.status(400).json({ ok: false, error: error.message || 'Return processing failed.' });
  return res.json({ ok: true, result: data });
});

// ---- CUSTOMERS & USERS (Secure Backend Partial Case-Insensitive Search) ----
async function runCustomerQuery(
  req: import('express').Request,
  includePathColumns: boolean
) {
  const q = sanitizeSearch(req.query.q);
  const status = String(req.query.status || 'all').trim();
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 200);
  const cols = includePathColumns
    ? 'id, email, full_name, phone, city, address, avatar_url, cover_url, avatar_path, cover_path, role, account_status, created_at'
    : 'id, email, full_name, phone, city, address, avatar_url, cover_url, role, account_status, created_at';

  let query = req.auth!.client
    .from('profiles')
    .select(cols)
    .order('created_at', { ascending: false })
    .limit(limit);

  if (req.query.role) {
    const roleFilter = String(req.query.role).trim();
    if (['customer', 'reseller', 'admin'].includes(roleFilter)) {
      query = query.eq('role', roleFilter);
    }
  }
  if (status && status !== 'all') {
    query = query.eq('account_status', status);
  }
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,city.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`);
  }
  return query;
}

async function queryCustomers(req: import('express').Request, res: import('express').Response) {
  let result = await runCustomerQuery(req, true);
  if (result.error && (result.error.code === '42703' || /avatar_path|cover_path/i.test(result.error.message || ''))) {
    result = await runCustomerQuery(req, false);
  }
  const { data, error } = result;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to search customers.',
    });
  }
  const rows = await Promise.all(
    (data || []).map(async (row) => {
      const media = await resolveProfileMediaUrls(req.auth!.client, row as unknown as Record<string, unknown>);
      return {
        ...(row as unknown as Record<string, unknown>),
        avatar_url: media.avatarUrl,
        cover_url: media.coverUrl,
      };
    })
  );
  return res.json({ ok: true, users: rows, customers: rows });
}

adminRouter.get('/users', queryCustomers);
adminRouter.get('/customers', (req, res) => {
  if (!req.query.role) req.query.role = 'customer';
  return queryCustomers(req, res);
});

// Admins are strictly forbidden from modifying customer/user personal profile details
const denyProfileEdit = (req: import('express').Request, res: import('express').Response) => {
  if (String(req.params.id || '') !== req.auth!.userId) {
    return res.status(403).json({
      ok: false,
      error: 'Forbidden: administrators cannot edit customer personal profile details.',
    });
  }
  return res.status(400).json({
    ok: false,
    error: 'Use /api/profile to update your own profile.',
  });
};
adminRouter.patch('/customers/:id', denyProfileEdit);
adminRouter.put('/customers/:id', denyProfileEdit);
adminRouter.patch('/users/:id', denyProfileEdit);
adminRouter.put('/users/:id', denyProfileEdit);

adminRouter.patch('/customers/:id/status', async (req, res) => {
  const status = String(req.body?.status || '').trim();
  if (!['Active', 'Pending Review', 'Suspended', 'Deactivated'].includes(status)) {
    return res.status(400).json({ ok: false, error: 'Invalid account status.' });
  }
  const id = String(req.params.id || '').trim();
  const { data, error } = await req.auth!.client
    .from('profiles')
    .update({ account_status: status })
    .eq('id', id)
    .select('id, email, full_name, phone, city, role, account_status')
    .single();
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'update_customer_status',
    data.email || id,
    `Changed customer "${data.full_name || data.email}" status to ${status}`,
    { userId: id, status },
    'customer',
    id
  );
  return res.json({ ok: true, customer: data });
});

// ---- RESELLERS (Secure Backend Partial Case-Insensitive Search) ----
adminRouter.get('/resellers', async (req, res) => {
  const q = sanitizeSearch(req.query.q);
  const status = String(req.query.status || 'all').trim();

  const buildResellerQuery = (includePathCol: boolean) => {
    let query = req.auth!.client
      .from('reseller_profiles')
      .select(
        includePathCol
          ? '*, profiles(email, full_name, phone, city, avatar_url, avatar_path)'
          : '*, profiles(email, full_name, phone, city, avatar_url)'
      )
      .order('created_at', { ascending: false })
      .limit(200);
    if (status && status !== 'all') {
      query = query.eq('reseller_status', status);
    }
    return query;
  };

  let result = await buildResellerQuery(true);
  if (result.error && (result.error.code === '42703' || /avatar_path/i.test(result.error.message || ''))) {
    result = await buildResellerQuery(false);
  }
  const { data, error } = result;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to load resellers.',
    });
  }

  let rows = data || [];
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) => {
      const p = (r.profiles || {}) as Record<string, string | undefined>;
      return [
        r.business_name,
        r.phone,
        r.city,
        r.reseller_code,
        p.full_name,
        p.email,
        p.phone,
        p.city,
      ]
        .filter(Boolean)
        .some((val) => String(val).toLowerCase().includes(needle));
    });
  }

  const hydratedRows = await Promise.all(
    rows.map(async (r) => {
      const p = r.profiles as Record<string, unknown> | null | undefined;
      if (!p) return r;
      const media = await resolveProfileMediaUrls(req.auth!.client, p);
      return { ...r, profiles: { ...p, avatar_url: media.avatarUrl } };
    })
  );

  return res.json({ ok: true, resellers: hydratedRows });
});

adminRouter.patch('/resellers/:id', async (req, res) => {
  const allowedStatus = ['Pending Review', 'Active', 'Suspended', 'Rejected'];
  const status = String(req.body?.status || '').trim();
  if (!allowedStatus.includes(status)) {
    return res.status(400).json({ ok: false, error: 'Invalid reseller status.' });
  }

  const resellerId = String(req.params.id || '').trim();
  const note = String(req.body?.note || '').trim().slice(0, 300);

  const { data, error } = await req.auth!.client.rpc('update_reseller_status_atomic', {
    p_reseller_id: resellerId,
    p_status: status,
    p_note: note,
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to update reseller status.',
    });
  }

  return res.json({ ok: true, reseller: data });
});

// ---- RESELLER WALLET CONFIG, RELEASES, ADJUSTMENTS & WITHDRAWALS ----
adminRouter.get('/wallet/config', async (req, res) => {
  const config = await getWalletConfig(req.auth!.client);
  return res.json({
    ok: true,
    schemaVersion: '010',
    features: {
      withdrawalsEnabled: true,
      reservedCommissionEnabled: false,
      twoStepPayoutConfirmationEnabled: false,
    },
    config,
  });
});

adminRouter.put('/wallet/config', async (_req, res) => {
  return res.status(503).json({
    ok: false,
    schemaReady: false,
    error: 'Return-window and withdrawal policy settings are not enabled on migrations 001–008.',
  });
});

adminRouter.post('/wallet/release-matured', async (_req, res) => {
  return res.status(503).json({
    ok: false,
    schemaReady: false,
    error: 'Reserved commission release requires a future wallet migration and is not enabled on migrations 001–008.',
  });
});

function roundMoney(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

function maskPayoutAccount(raw: unknown): string {
  const val = String(raw || '').trim();
  if (!val) return '';
  if (val.length <= 4) return '****';
  if (val.length <= 7) {
    return `${val.slice(0, 2)}${'*'.repeat(val.length - 4)}${val.slice(-2)}`;
  }
  const hiddenCount = Math.min(6, Math.max(3, val.length - 7));
  return `${val.slice(0, 3)}${'*'.repeat(hiddenCount)}${val.slice(-4)}`;
}

function extractRefundReason(internalNotes: unknown): string {
  if (!Array.isArray(internalNotes)) return '';
  for (let i = internalNotes.length - 1; i >= 0; i -= 1) {
    const entry = internalNotes[i];
    const text =
      typeof entry === 'string'
        ? entry
        : entry && typeof entry === 'object'
        ? String((entry as Record<string, unknown>).text ?? (entry as Record<string, unknown>).note ?? (entry as Record<string, unknown>).message ?? '')
        : '';
    const trimmed = text.trim();
    if (trimmed && /refund|return/i.test(trimmed)) {
      return trimmed.slice(0, 240);
    }
  }
  return '';
}

function formatWalletTypeLabel(txType: string): string {
  switch (txType) {
    case 'order_earning':
      return 'Commission Earned';
    case 'order_reversal':
      return 'Commission Reversal';
    case 'withdrawal_reserve':
      return 'Withdrawal Reserve';
    case 'withdrawal_release':
      return 'Withdrawal Release';
    case 'payout':
      return 'Reseller Payout';
    case 'bonus':
      return 'Bonus';
    case 'adjustment':
      return 'Adjustment';
    default:
      return txType
        ? txType.replace(/_/g, ' ').replace(/\b\w/g, (ch) => ch.toUpperCase())
        : 'Wallet Transaction';
  }
}

async function fetchPagedRows<T>(
  buildQuery: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { code?: string; message?: string; details?: string; hint?: string } | null }>,
  pageSize = 1000,
  maxPages = 10
): Promise<{ rows: T[]; truncated: boolean; error: { code?: string; message?: string; details?: string; hint?: string } | null }> {
  const rows: T[] = [];
  let truncated = false;
  for (let page = 0; page < maxPages; page += 1) {
    const from = page * pageSize;
    const to = from + pageSize - 1;
    const { data, error } = await buildQuery(from, to);
    if (error) {
      return { rows: [], truncated: false, error };
    }
    const chunk = Array.isArray(data) ? data : [];
    rows.push(...chunk);
    if (chunk.length < pageSize) {
      return { rows, truncated: false, error: null };
    }
    if (page === maxPages - 1) {
      truncated = true;
    }
  }
  return { rows, truncated, error: null };
}

// ---- ADMIN FINANCE (Read-Only Live Ledger, Refunds, Commissions & Payouts) ----
adminRouter.get('/finance', async (req, res) => {
  const client = req.auth!.client;

  const [ordersRes, resellersRes, salesRes, txnsRes, withdrawalsRes] = await Promise.all([
    fetchPagedRows<Record<string, unknown>>((from, to) =>
      client
        .from('orders')
        .select(
          'id, order_number, order_type, customer_name, payment_method, payment_status, order_status, refund_status, refund_amount, delivery_fee, total_amount, reseller_id, internal_notes, created_at, updated_at'
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    ),
    fetchPagedRows<Record<string, unknown>>((from, to) =>
      client
        .from('reseller_profiles')
        .select('id, user_id, reseller_code, business_name, phone, profiles(full_name, email)')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    ),
    fetchPagedRows<Record<string, unknown>>((from, to) =>
      client
        .from('reseller_sales')
        .select(
          'id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status, total_amount)'
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    ),
    fetchPagedRows<Record<string, unknown>>((from, to) =>
      client
        .from('wallet_transactions')
        .select('id, reseller_id, reference_id, transaction_type, amount, status, description, created_at')
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    ),
    fetchPagedRows<Record<string, unknown>>((from, to) =>
      client
        .from('reseller_withdrawal_requests')
        .select(
          'id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, payment_reference, processed_by, processed_at, created_at, updated_at'
        )
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(from, to)
    ),
  ]);

  const queryErrors = [
    { query: 'orders', error: ordersRes.error },
    { query: 'reseller_profiles', error: resellersRes.error },
    { query: 'reseller_sales', error: salesRes.error },
    { query: 'wallet_transactions', error: txnsRes.error },
    { query: 'reseller_withdrawal_requests', error: withdrawalsRes.error },
  ].filter((entry) => entry.error);

  if (queryErrors.length > 0) {
    const first = queryErrors[0];
    console.error('[TechVault Admin Finance] Failed to load finance data:', {
      failingQueries: queryErrors.map((e) => ({
        query: e.query,
        code: e.error?.code,
        message: e.error?.message,
        details: e.error?.details,
        hint: e.error?.hint,
      })),
    });
    const schemaMissing = queryErrors.some((e) => isSchemaMissingError(e.error));
    return res.status(schemaMissing ? 503 : 500).json({
      ok: false,
      schemaReady: !schemaMissing,
      error: schemaMissing
        ? `Required database schema missing on ${first.query}. Ensure migrations 001–010 are applied.`
        : 'Failed to load finance dashboard data.',
    });
  }

  // Build lookup maps to avoid N+1 queries and ensure deterministic joins
  const resellerMap = new Map<
    string,
    { id: string; resellerCode: string; resellerName: string; businessName: string }
  >();
  for (const row of resellersRes.rows) {
    const id = String(row.id || '');
    if (!id) continue;
    const rawProfile = row.profiles;
    const profile = Array.isArray(rawProfile)
      ? (rawProfile[0] as Record<string, unknown> | undefined)
      : (rawProfile as Record<string, unknown> | null);
    const fullName = String(profile?.full_name || '').trim();
    const businessName = String(row.business_name || '').trim();
    const resellerCode = String(row.reseller_code || '').trim();
    resellerMap.set(id, {
      id,
      resellerCode,
      resellerName: fullName || businessName || resellerCode || 'Reseller',
      businessName: businessName || fullName || '',
    });
  }

  const withdrawalByNumber = new Map<string, Record<string, unknown>>();
  const seenWithdrawalIds = new Set<string>();
  const payouts: Array<{
    id: string;
    withdrawalNumber: string;
    resellerId: string;
    resellerCode: string;
    resellerName: string;
    amount: number;
    payoutMethod: string;
    payoutAccountMasked: string;
    status: string;
    paymentReference: string;
    processedAt: string | null;
    createdAt: string | null;
  }> = [];

  let pendingWithdrawalCount = 0;
  let pendingWithdrawalAmount = 0;
  let totalPaidWithdrawals = 0;
  let paidWithdrawalCount = 0;
  let rejectedWithdrawalCount = 0;

  for (const row of withdrawalsRes.rows) {
    const id = String(row.id || '');
    if (!id || seenWithdrawalIds.has(id)) continue;
    seenWithdrawalIds.add(id);

    const withdrawalNumber = String(row.withdrawal_number || id);
    withdrawalByNumber.set(withdrawalNumber, row);

    const resellerId = String(row.reseller_id || '');
    const reseller = resellerMap.get(resellerId);
    const amount = roundMoney(row.amount);
    const status = String(row.status || 'Pending');

    if (status === 'Pending') {
      pendingWithdrawalCount += 1;
      pendingWithdrawalAmount = roundMoney(pendingWithdrawalAmount + amount);
    } else if (status === 'Paid') {
      paidWithdrawalCount += 1;
      totalPaidWithdrawals = roundMoney(totalPaidWithdrawals + amount);
    } else if (status === 'Rejected') {
      rejectedWithdrawalCount += 1;
    }

    payouts.push({
      id,
      withdrawalNumber,
      resellerId,
      resellerCode: reseller?.resellerCode || '',
      resellerName: reseller?.resellerName || 'Reseller',
      amount,
      payoutMethod: String(row.payout_method || ''),
      payoutAccountMasked: maskPayoutAccount(row.payout_account),
      status,
      paymentReference: String(row.payment_reference || ''),
      processedAt: row.processed_at ? String(row.processed_at) : null,
      createdAt: row.created_at ? String(row.created_at) : null,
    });
  }

  // Deduplicate orders and compute KPIs + payment ledger + refund queue
  const seenOrderIds = new Set<string>();
  const seenLedgerKeys = new Set<string>();

  let collectedRevenue = 0;
  let paidOrderCount = 0;
  let outstandingPayments = 0;
  let pendingOrderCount = 0;
  let totalRefunds = 0;
  let refundCompletedCount = 0;
  let refundProcessingCount = 0;
  let deliveryRevenue = 0;

  const ledger: Array<{
    id: string;
    source: 'order' | 'wallet';
    date: string | null;
    transactionType: string;
    typeLabel: string;
    referenceId: string;
    orderId: string | null;
    withdrawalId: string | null;
    partyName: string;
    partyRole: 'customer' | 'reseller_order' | 'reseller';
    description: string;
    amount: number;
    status: string;
    paymentStatus: string;
    paymentMethod: string;
    paymentReference: string;
  }> = [];

  const refunds: Array<{
    id: string;
    orderId: string;
    customerName: string;
    orderAmount: number;
    refundAmount: number;
    refundStatus: string;
    reason: string;
    paymentMethod: string;
    updatedAt: string | null;
    refundReference: string;
  }> = [];

  for (const row of ordersRes.rows) {
    const id = String(row.id || '');
    if (!id || seenOrderIds.has(id)) continue;
    seenOrderIds.add(id);

    const orderNumber = String(row.order_number || id);
    const orderType = String(row.order_type || 'customer');
    const paymentStatus = String(row.payment_status || 'Pending');
    const orderStatus = String(row.order_status || 'Order Placed');
    const refundStatus = String(row.refund_status || 'None');
    const totalAmount = roundMoney(row.total_amount);
    const deliveryFee = roundMoney(row.delivery_fee);
    const refundAmount = roundMoney(row.refund_amount);
    const customerName = String(row.customer_name || '—').trim() || '—';
    const paymentMethod = String(row.payment_method || '').trim();
    const createdAt = row.created_at ? String(row.created_at) : null;
    const updatedAt = row.updated_at ? String(row.updated_at) : createdAt;

    deliveryRevenue = roundMoney(deliveryRevenue + deliveryFee);

    if (paymentStatus === 'Paid') {
      collectedRevenue = roundMoney(collectedRevenue + totalAmount);
      paidOrderCount += 1;
    } else if (paymentStatus === 'Pending') {
      outstandingPayments = roundMoney(outstandingPayments + totalAmount);
      pendingOrderCount += 1;
    }

    if (refundStatus !== 'None') {
      if (refundStatus === 'Refunded') {
        totalRefunds = roundMoney(totalRefunds + refundAmount);
        refundCompletedCount += 1;
      } else if (refundStatus === 'Refund Processing') {
        refundProcessingCount += 1;
      }
      refunds.push({
        id: `REF-${orderNumber}`,
        orderId: orderNumber,
        customerName,
        orderAmount: totalAmount,
        refundAmount,
        refundStatus,
        reason: extractRefundReason(row.internal_notes),
        paymentMethod: paymentMethod || '—',
        updatedAt,
        refundReference: '',
      });
    }

    const ledgerKey = `order:${id}`;
    if (!seenLedgerKeys.has(ledgerKey)) {
      seenLedgerKeys.add(ledgerKey);
      const displayStatus = paymentStatus === 'Paid' ? 'Success' : paymentStatus;
      ledger.push({
        id: `PAY-${orderNumber}`,
        source: 'order',
        date: paymentStatus === 'Paid' ? updatedAt : createdAt,
        transactionType: 'order_payment',
        typeLabel: orderType === 'reseller' ? 'Reseller Order Payment' : 'Order Payment',
        referenceId: orderNumber,
        orderId: orderNumber,
        withdrawalId: null,
        partyName: customerName,
        partyRole: orderType === 'reseller' ? 'reseller_order' : 'customer',
        description: `${orderType === 'reseller' ? 'Reseller' : 'Customer'} order payment (${orderStatus})`,
        amount: totalAmount,
        status: displayStatus,
        paymentStatus,
        paymentMethod: paymentMethod || '—',
        paymentReference: '',
      });
    }
  }

  // Add wallet_transactions to ledger (never added to customer collectedRevenue)
  for (const row of txnsRes.rows) {
    const id = String(row.id || '');
    if (!id) continue;
    const ledgerKey = `wallet:${id}`;
    if (seenLedgerKeys.has(ledgerKey)) continue;
    seenLedgerKeys.add(ledgerKey);

    const resellerId = String(row.reseller_id || '');
    const reseller = resellerMap.get(resellerId);
    const txType = String(row.transaction_type || '').trim();
    const referenceId = String(row.reference_id || '').trim();
    const isOrderTx = txType === 'order_earning' || txType === 'order_reversal';
    const isWithdrawalTx =
      txType === 'withdrawal_reserve' || txType === 'withdrawal_release' || txType === 'payout';
    const wdRow = isWithdrawalTx ? withdrawalByNumber.get(referenceId) : undefined;

    ledger.push({
      id: `WTX-${id.slice(0, 8).toUpperCase()}`,
      source: 'wallet',
      date: row.created_at ? String(row.created_at) : null,
      transactionType: txType || 'adjustment',
      typeLabel: formatWalletTypeLabel(txType),
      referenceId,
      orderId: isOrderTx && referenceId ? referenceId : null,
      withdrawalId: isWithdrawalTx && referenceId ? referenceId : null,
      partyName: reseller?.resellerName || 'Reseller',
      partyRole: 'reseller',
      description: String(row.description || formatWalletTypeLabel(txType)).trim(),
      amount: roundMoney(row.amount),
      status: String(row.status || 'Completed'),
      paymentStatus: '',
      paymentMethod: wdRow ? String(wdRow.payout_method || '') : '',
      paymentReference: wdRow ? String(wdRow.payment_reference || '') : '',
    });
  }

  ledger.sort((a, b) => {
    const timeA = a.date ? new Date(a.date).getTime() : 0;
    const timeB = b.date ? new Date(b.date).getTime() : 0;
    const safeA = Number.isFinite(timeA) ? timeA : 0;
    const safeB = Number.isFinite(timeB) ? timeB : 0;
    if (safeB !== safeA) return safeB - safeA;
    return b.id.localeCompare(a.id);
  });

  // Reseller commissions from public.reseller_sales (strictly separated from withdrawals)
  const seenSaleIds = new Set<string>();
  const commissions: Array<{
    id: string;
    resellerId: string;
    resellerCode: string;
    resellerName: string;
    orderId: string;
    orderValue: number;
    grossSale: number;
    wholesaleCost: number;
    commissionAmount: number;
    status: string;
    earningDate: string | null;
    createdAt: string | null;
    orderStatus: string;
    paymentStatus: string;
  }> = [];

  let totalEarnedCommissions = 0;
  let totalPendingCommissions = 0;
  let totalReversedCommissions = 0;

  for (const row of salesRes.rows) {
    const id = String(row.id || '');
    if (!id || seenSaleIds.has(id)) continue;
    seenSaleIds.add(id);

    const resellerId = String(row.reseller_id || '');
    const reseller = resellerMap.get(resellerId);
    const rawOrder = row.orders;
    const order = Array.isArray(rawOrder)
      ? (rawOrder[0] as Record<string, unknown> | undefined)
      : (rawOrder as Record<string, unknown> | null);
    const grossSale = roundMoney(row.gross_sale);
    const wholesaleCost = roundMoney(row.wholesale_cost);
    const commissionAmount = roundMoney(row.earning_amount);
    const status = String(row.sale_status || 'Pending');
    const orderValue = roundMoney(order?.total_amount ?? grossSale);

    if (status === 'Earned' || status === 'Paid') {
      totalEarnedCommissions = roundMoney(totalEarnedCommissions + commissionAmount);
    } else if (status === 'Pending' || status === 'Reserved') {
      totalPendingCommissions = roundMoney(totalPendingCommissions + commissionAmount);
    } else if (status === 'Reversed') {
      totalReversedCommissions = roundMoney(totalReversedCommissions + Math.abs(commissionAmount));
    }

    commissions.push({
      id,
      resellerId,
      resellerCode: reseller?.resellerCode || '',
      resellerName: reseller?.resellerName || 'Reseller',
      orderId: String(order?.order_number || row.order_id || ''),
      orderValue,
      grossSale,
      wholesaleCost,
      commissionAmount,
      status,
      earningDate: row.credited_at ? String(row.credited_at) : row.created_at ? String(row.created_at) : null,
      createdAt: row.created_at ? String(row.created_at) : null,
      orderStatus: String(order?.order_status || ''),
      paymentStatus: String(order?.payment_status || ''),
    });
  }

  return res.json({
    ok: true,
    summary: {
      collectedRevenue,
      paidOrderCount,
      outstandingPayments,
      pendingOrderCount,
      totalRefunds,
      refundCompletedCount,
      refundProcessingCount,
      pendingWithdrawals: pendingWithdrawalCount,
      pendingWithdrawalAmount,
      paidWithdrawalCount,
      totalPaidWithdrawals,
      rejectedWithdrawalCount,
      deliveryRevenue,
      totalEarnedCommissions,
      totalPendingCommissions,
      totalReversedCommissions,
    },
    pendingWithdrawalCount,
    ledger,
    refunds,
    commissions,
    payouts,
    meta: {
      truncated: {
        orders: ordersRes.truncated,
        resellers: resellersRes.truncated,
        sales: salesRes.truncated,
        walletTransactions: txnsRes.truncated,
        withdrawals: withdrawalsRes.truncated,
      },
      generatedAt: new Date().toISOString(),
    },
  });
});

adminRouter.get('/withdrawals', async (req, res) => {
  const status = String(req.query.status || 'all').trim();
  const resellerId = String(req.query.resellerId || '').trim();

  let query = req.auth!.client
    .from('reseller_withdrawal_requests')
    .select(
      'id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at, reseller_profiles(id, reseller_code, business_name, phone, profiles(full_name, email, phone))'
    )
    .order('created_at', { ascending: false })
    .limit(300);

  if (['Pending', 'Paid', 'Rejected'].includes(status)) {
    query = query.eq('status', status);
  }
  if (resellerId) {
    query = query.eq('reseller_id', resellerId);
  }

  const { data, error } = await query;
  if (error) {
    console.error('[TechVault Admin Withdrawals] Failed to load withdrawals:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      withdrawalsEnabled: !isSchemaMissingError(error),
      error: isSchemaMissingError(error)
        ? 'Withdrawal requests table missing. Apply migration 010_reseller_withdrawal_system.sql.'
        : 'Failed to load withdrawal requests.',
    });
  }

  return res.json({
    ok: true,
    withdrawalsEnabled: true,
    withdrawals: (data || []).map(mapWithdrawalRequestRow),
  });
});

adminRouter.post('/withdrawals/:id/review', async (req, res) => {
  const withdrawalId = String(req.params.id || '').trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(withdrawalId)) {
    return res.status(400).json({ ok: false, error: 'Valid withdrawal UUID is required.' });
  }

  const parsed = withdrawalReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const { action, paymentReference, adminNote, rejectionReason } = parsed.data;
  const rpcName = action === 'mark_paid'
    ? 'admin_mark_withdrawal_paid_atomic'
    : 'admin_reject_withdrawal_atomic';
  const rpcArgs = action === 'mark_paid'
    ? {
        p_withdrawal_id: withdrawalId,
        p_payment_reference: paymentReference || '',
        p_admin_note: adminNote || '',
      }
    : {
        p_withdrawal_id: withdrawalId,
        p_rejection_reason: rejectionReason.trim(),
        p_admin_note: adminNote || '',
      };

  const { data, error } = await req.auth!.client.rpc(rpcName, rpcArgs);
  if (error) {
    console.error('[TechVault Admin Withdrawal Review] RPC error:', {
      withdrawalId,
      action,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: error.message || 'Failed to process withdrawal request.',
    });
  }

  const result = data || {};
  return res.json({
    ok: true,
    idempotentReplay: Boolean(result.idempotent_replay),
    withdrawal: result.request ? mapWithdrawalRequestRow(result.request) : null,
    availableBalance: Number(result.availableBalance ?? 0),
    reservedBalance: Number(result.reservedBalance ?? 0),
    withdrawnTotal: Number(result.withdrawnTotal ?? 0),
  });
});

// ---- RESELLER PRODUCT ASSIGNMENTS (public.reseller_products) ----
adminRouter.get('/resellers/:id/products', async (req, res) => {
  const resellerId = String(req.params.id || '').trim();
  if (!resellerId) return res.status(400).json({ ok: false, error: 'Reseller ID required.' });

  const client = req.auth!.client;
  const [resellerRes, productsRes, assignmentsRes] = await Promise.all([
    client.from('reseller_profiles').select('id').eq('id', resellerId).maybeSingle(),
    client
      .from('products')
      .select('id, name, sku, brand_name, category_slug, image_url, price, reseller_price, stock_quantity, is_active, product_status')
      .eq('is_active', true)
      .order('created_at', { ascending: false }),
    client
      .from('reseller_products')
      .select('id, product_id, custom_wholesale_price, is_enabled, created_at')
      .eq('reseller_id', resellerId),
  ]);

  if (resellerRes.error) {
    return res.status(isSchemaMissingError(resellerRes.error) ? 503 : 400).json({
      ok: false,
      error: resellerRes.error.message || 'Failed to verify reseller.',
    });
  }
  if (!resellerRes.data) {
    return res.status(404).json({ ok: false, error: 'Reseller profile not found.' });
  }

  const firstErr = productsRes.error || assignmentsRes.error;
  if (firstErr) {
    return res.status(isSchemaMissingError(firstErr) ? 503 : 500).json({
      ok: false,
      error: firstErr.message || 'Failed to load reseller product assignments.',
    });
  }

  const assignByProduct = new Map<string, {
    id: string;
    isEnabled: boolean;
    customWholesalePrice: number | null;
    createdAt: string | null;
  }>();
  for (const row of assignmentsRes.data || []) {
    assignByProduct.set(String(row.product_id), {
      id: String(row.id),
      isEnabled: row.is_enabled !== false,
      customWholesalePrice:
        row.custom_wholesale_price !== null && row.custom_wholesale_price !== undefined
          ? Number(row.custom_wholesale_price)
          : null,
      createdAt: row.created_at || null,
    });
  }

  const items = (productsRes.data || []).map((p) => {
    const price = Number(p.price || 0);
    const resellerPrice = Number(p.reseller_price || Math.round(price * 0.9));
    return {
      id: p.id,
      name: p.name,
      sku: p.sku || '',
      brand: p.brand_name || '',
      category: p.category_slug || '',
      image: p.image_url || '',
      price,
      resellerPrice,
      stock: Number(p.stock_quantity ?? 0),
      isActive: p.is_active !== false,
      productStatus: p.product_status || 'Active',
      assignment: assignByProduct.get(String(p.id)) || null,
    };
  });

  return res.json({ ok: true, resellerId, products: items });
});

adminRouter.put('/resellers/:id/products/:productId', async (req, res) => {
  const resellerId = String(req.params.id || '').trim();
  const productId = String(req.params.productId || '').trim();
  if (!resellerId || !productId) {
    return res.status(400).json({ ok: false, error: 'Reseller ID and Product ID are required.' });
  }

  const parsed = resellerProductAssignSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const client = req.auth!.client;
  const [resellerRes, productRes] = await Promise.all([
    client.from('reseller_profiles').select('id, business_name').eq('id', resellerId).maybeSingle(),
    client.from('products').select('id, name').eq('id', productId).maybeSingle(),
  ]);

  if (!resellerRes.data) return res.status(404).json({ ok: false, error: 'Reseller profile not found.' });
  if (!productRes.data) return res.status(404).json({ ok: false, error: 'Product not found.' });

  const customPrice =
    parsed.data.customWholesalePrice === undefined || parsed.data.customWholesalePrice === null
      ? null
      : Number(parsed.data.customWholesalePrice);

  const { data, error } = await client
    .from('reseller_products')
    .upsert(
      {
        reseller_id: resellerId,
        product_id: productId,
        is_enabled: parsed.data.isEnabled !== false,
        custom_wholesale_price: customPrice,
      },
      { onConflict: 'reseller_id,product_id' }
    )
    .select('id, reseller_id, product_id, custom_wholesale_price, is_enabled, created_at')
    .single();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to save product assignment.',
    });
  }

  await logAdminAction(
    req,
    'assign_reseller_product',
    `${resellerRes.data.business_name || resellerId} → ${productRes.data.name}`,
    `Updated reseller product assignment (enabled: ${data.is_enabled}, custom_wholesale_price: ${data.custom_wholesale_price ?? 'default'})`,
    {
      resellerId,
      productId,
      isEnabled: data.is_enabled,
      customWholesalePrice: data.custom_wholesale_price,
    },
    'reseller_product',
    data.id
  );

  return res.json({
    ok: true,
    assignment: {
      id: data.id,
      resellerId: data.reseller_id,
      productId: data.product_id,
      isEnabled: data.is_enabled !== false,
      customWholesalePrice:
        data.custom_wholesale_price !== null && data.custom_wholesale_price !== undefined
          ? Number(data.custom_wholesale_price)
          : null,
      createdAt: data.created_at || null,
    },
  });
});

adminRouter.delete('/resellers/:id/products/:productId', async (req, res) => {
  const resellerId = String(req.params.id || '').trim();
  const productId = String(req.params.productId || '').trim();
  if (!resellerId || !productId) {
    return res.status(400).json({ ok: false, error: 'Reseller ID and Product ID are required.' });
  }

  const client = req.auth!.client;
  const { error } = await client
    .from('reseller_products')
    .delete()
    .eq('reseller_id', resellerId)
    .eq('product_id', productId);

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to remove product assignment.',
    });
  }

  await logAdminAction(
    req,
    'unassign_reseller_product',
    `${resellerId} → ${productId}`,
    `Removed product "${productId}" assignment from reseller "${resellerId}"`,
    { resellerId, productId },
    'reseller_product',
    productId
  );

  return res.json({ ok: true });
});

adminRouter.get('/resellers/:id/wallet', async (req, res) => {
  const resellerId = String(req.params.id || '').trim();
  if (!resellerId) {
    return res.status(400).json({ ok: false, error: 'Reseller ID required.' });
  }
  const client = req.auth!.client;

  const [profileRes, salesRes, txnsRes, withdrawalsRes] = await Promise.all([
    client
      .from('reseller_profiles')
      .select(
        'id, reseller_code, business_name, available_balance, pending_earnings, total_earnings, reserved_balance, withdrawn_total, total_sales, total_orders, payout_method, payout_account, profiles(full_name, email, phone, city)'
      )
      .eq('id', resellerId)
      .maybeSingle(),
    client
      .from('reseller_sales')
      .select(
        'id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status)'
      )
      .eq('reseller_id', resellerId)
      .order('created_at', { ascending: false })
      .limit(200),
    client
      .from('wallet_transactions')
      .select('id, reseller_id, reference_id, transaction_type, amount, status, description, created_at')
      .eq('reseller_id', resellerId)
      .order('created_at', { ascending: false })
      .limit(300),
    client
      .from('reseller_withdrawal_requests')
      .select(
        'id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at'
      )
      .eq('reseller_id', resellerId)
      .order('created_at', { ascending: false })
      .limit(200),
  ]);

  const queryErrors = [
    { query: 'reseller_profiles', error: profileRes.error },
    { query: 'reseller_sales', error: salesRes.error },
    { query: 'wallet_transactions', error: txnsRes.error },
    { query: 'reseller_withdrawal_requests', error: withdrawalsRes.error },
  ].filter((entry) => entry.error);

  if (queryErrors.length > 0) {
    const first = queryErrors[0];
    console.error('[TechVault Admin Reseller Wallet] Failed to load wallet:', {
      resellerId,
      failingQueries: queryErrors.map((e) => ({
        query: e.query,
        code: e.error?.code,
        message: e.error?.message,
        details: e.error?.details,
        hint: e.error?.hint,
      })),
    });
    return res.status(isSchemaMissingError(first.error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(first.error),
      error: isSchemaMissingError(first.error)
        ? `Migration 010 schema missing on ${first.query}. Apply 010_reseller_withdrawal_system.sql first.`
        : 'Failed to load reseller wallet.',
    });
  }

  if (!profileRes.data) {
    return res.status(404).json({ ok: false, error: 'Reseller not found.' });
  }

  const p = profileRes.data;
  const profileRow = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
  return res.json({
    ok: true,
    schemaVersion: '010',
    wallet: {
      resellerId: p.id,
      resellerCode: p.reseller_code || '',
      businessName: p.business_name || profileRow?.full_name || '',
      email: profileRow?.email || '',
      availableBalance: Number(p.available_balance || 0),
      pendingEarnings: Number(p.pending_earnings || 0),
      totalEarnings: Number(p.total_earnings || 0),
      reservedBalance: Number(p.reserved_balance || 0),
      withdrawnTotal: Number(p.withdrawn_total || 0),
      totalSales: Number(p.total_sales || 0),
      totalOrders: Number(p.total_orders || 0),
      payoutMethod: p.payout_method || 'bKash',
      payoutAccount: p.payout_account || '',
    },
    features: {
      withdrawalsEnabled: true,
      reservedCommissionEnabled: false,
      twoStepPayoutConfirmationEnabled: false,
    },
    sales: (salesRes.data || []).map(mapResellerSaleRow),
    withdrawals: (withdrawalsRes.data || []).map(mapWithdrawalRequestRow),
    transactions: (txnsRes.data || []).map(mapWalletTransactionRow),
  });
});

adminRouter.post('/resellers/:id/wallet-adjustment', async (req, res) => {
  if (String(req.body?.transactionType || '').trim().toLowerCase() === 'payout') {
    return res.status(400).json({
      ok: false,
      error: 'Direct manual payouts are disabled. Use the reseller withdrawal request and Mark Paid workflow.',
    });
  }

  const parsed = walletAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });

  const resellerId = String(req.params.id || '').trim();
  if (!resellerId) {
    return res.status(400).json({ ok: false, error: 'Reseller ID required.' });
  }

  const transactionType = parsed.data.transactionType || 'adjustment';
  const rawRef = (parsed.data.referenceId || parsed.data.idempotencyKey || '').trim();
  const referenceId = rawRef || `${transactionType.toUpperCase()}-${crypto.randomUUID()}`;
  const description = (parsed.data.description || parsed.data.reason || '').trim();

  const { data, error } = await req.auth!.client.rpc('record_reseller_wallet_adjustment_atomic', {
    p_reseller_id: resellerId,
    p_reference_id: referenceId,
    p_transaction_type: transactionType,
    p_amount: parsed.data.amount,
    p_description: description,
  });

  if (error) {
    console.error('[TechVault Admin Wallet Adjustment] RPC error:', {
      resellerId,
      transactionType,
      referenceId,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Wallet adjustment failed.',
    });
  }

  return res.status(201).json({
    ok: true,
    result: data,
    referenceId,
    transactionType,
  });
});

// ---- RESELLER APPLICATIONS (Admin Review Queue + Atomic Approval RPC) ----
adminRouter.get('/reseller-applications', async (req, res) => {
  const q = sanitizeSearch(req.query.q);
  const status = String(req.query.status || 'all').trim().toLowerCase();

  let query = req.auth!.client
    .from('reseller_applications')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(200);

  if (status && ['pending', 'approved', 'rejected'].includes(status)) {
    query = query.eq('application_status', status);
  }
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,business_name.ilike.%${q}%`);
  }

  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error)
        ? 'Reseller applications table not migrated yet. Run migration 008.'
        : 'Failed to load reseller applications.',
    });
  }

  return res.json({
    ok: true,
    applications: (data || []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      fullName: row.full_name || '',
      businessName: row.business_name || '',
      email: row.email || '',
      phone: row.phone || '',
      division: row.division || '',
      city: row.city || '',
      address: row.address || '',
      status: row.application_status || 'pending',
      adminNote: row.admin_note || '',
      reviewedBy: row.reviewed_by || null,
      reviewedAt: row.reviewed_at || null,
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || '',
    })),
  });
});

adminRouter.post('/reseller-applications/:id/review', async (req, res) => {
  const appId = String(req.params.id || '').trim();
  const decision = String(req.body?.decision || '').trim().toLowerCase();
  const note = String(req.body?.adminNote || '').trim().slice(0, 500);

  if (!['approved', 'rejected'].includes(decision)) {
    return res.status(400).json({ ok: false, error: 'Decision must be "approved" or "rejected".' });
  }

  const { data, error } = await req.auth!.client.rpc('review_reseller_application', {
    p_application_id: appId,
    p_decision: decision,
    p_admin_note: note,
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to review reseller application.',
    });
  }

  return res.json({ ok: true, result: data });
});

// ---- PROTECTED ADMIN ROLE GRANT (Existing Authorized Admin Only + Audit Log) ----
adminRouter.post('/users/:id/grant-admin', async (req, res) => {
  const targetUserId = String(req.params.id || '').trim();
  const note = String(req.body?.note || '').trim().slice(0, 300);

  if (!/^[0-9a-f-]{8,}$/i.test(targetUserId)) {
    return res.status(400).json({ ok: false, error: 'Valid user UUID required.' });
  }

  const { data, error } = await req.auth!.client.rpc('grant_admin_role', {
    p_target_user_id: targetUserId,
    p_note: note,
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to grant admin role.',
    });
  }

  return res.json({ ok: true, result: data });
});

// ---- HERO BANNERS CRUD ----
adminRouter.get('/banners', async (req, res) => {
  const placement = String(req.query.placement || '').trim();
  let query = req.auth!.client
    .from('banners')
    .select('*')
    .order('display_order', { ascending: true });
  if (placement) query = query.eq('placement', placement);
  const { data, error } = await query;
  if (error) return res.status(500).json({ ok: false, error: 'Failed to load banners.' });
  return res.json({ ok: true, banners: data || [] });
});

adminRouter.post('/banners', async (req, res) => {
  const parsed = bannerUpsertSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const b = parsed.data;
  const id = b.id || `hero-${Date.now()}`;

  const { data, error } = await req.auth!.client
    .from('banners')
    .upsert({
      id,
      title: b.title,
      image_url: b.imageUrl,
      cta_link: b.ctaLink,
      backdrop: b.backdrop,
      theme: b.theme,
      placement: b.placement,
      is_active: b.isActive,
      display_order: b.displayOrder,
    })
    .select('*')
    .single();
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'upsert_banner',
    data.title,
    `Saved hero banner "${data.title}" (active: ${data.is_active})`,
    { bannerId: data.id, displayOrder: data.display_order },
    'banner',
    data.id
  );

  return res.status(201).json({ ok: true, banner: data });
});

adminRouter.patch('/banners/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  const body = req.body || {};
  const patch: Record<string, unknown> = {};
  if (typeof body.title === 'string') patch.title = body.title.trim();
  if (typeof body.imageUrl === 'string') patch.image_url = body.imageUrl.trim();
  if (typeof body.ctaLink === 'string') patch.cta_link = body.ctaLink.trim();
  if (typeof body.backdrop === 'string') patch.backdrop = body.backdrop.trim();
  if (body.theme === 'light' || body.theme === 'dark') patch.theme = body.theme;
  if (body.isActive !== undefined) patch.is_active = Boolean(body.isActive);
  if (body.displayOrder !== undefined) patch.display_order = Math.max(0, Math.floor(Number(body.displayOrder)));

  const { data, error } = await req.auth!.client
    .from('banners')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'update_banner',
    data.title || id,
    `Updated banner "${data.title || id}" (${Object.keys(patch).join(', ')})`,
    { bannerId: id, changedFields: Object.keys(patch) },
    'banner',
    id
  );

  return res.json({ ok: true, banner: data });
});

adminRouter.delete('/banners/:id', async (req, res) => {
  const id = String(req.params.id || '').trim();
  const { error } = await req.auth!.client.from('banners').delete().eq('id', id);
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(req, 'delete_banner', id, `Deleted banner ${id}`, { bannerId: id }, 'banner', id);
  return res.json({ ok: true });
});

// ---- REVIEWS, COUPONS, SETTINGS & LOGS ----
adminRouter.get('/reviews', async (req, res) => {
  const { data, error } = await req.auth!.client.from('reviews').select('*').order('created_at', { ascending: false });
  if (error) return res.status(500).json({ ok: false, error: 'Failed to load reviews.' });
  return res.json({ ok: true, reviews: data || [] });
});

adminRouter.patch('/reviews/:id', async (req, res) => {
  const status = String(req.body?.status || '').trim();
  if (!['Pending', 'Approved', 'Rejected'].includes(status)) {
    return res.status(400).json({ ok: false, error: 'Invalid review status.' });
  }
  const { data, error } = await req.auth!.client
    .from('reviews')
    .update({ review_status: status })
    .eq('id', String(req.params.id))
    .select('*')
    .single();
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'moderate_review',
    data.product_id || data.id,
    `Set review status to "${status}"`,
    { reviewId: data.id, status },
    'review',
    data.id
  );

  return res.json({ ok: true, review: data });
});

adminRouter.post('/coupons', async (req, res) => {
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const c = parsed.data;
  const { data, error } = await req.auth!.client
    .from('coupons')
    .upsert({
      code: c.code.toUpperCase(),
      discount_type: c.discountType,
      value: c.value,
      min_spend: c.minSpend,
      max_discount: c.maxDiscount ?? null,
      usage_limit: c.usageLimit ?? null,
      expires_at: c.expiresAt || null,
      status: c.status,
    })
    .select('*')
    .single();
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'upsert_coupon',
    data.code,
    `Saved coupon "${data.code}" (${data.discount_type} ${data.value})`,
    { code: data.code, status: data.status },
    'coupon',
    data.code
  );

  return res.status(201).json({ ok: true, coupon: data });
});

adminRouter.put('/settings/:key', async (req, res) => {
  const key = String(req.params.key || '').trim();
  if (!key || !/^[a-z0-9_]{2,60}$/i.test(key)) {
    return res.status(400).json({ ok: false, error: 'Invalid setting key.' });
  }
  let settingValue: unknown = req.body?.value ?? {};
  let isPublic = Boolean(req.body?.isPublic ?? true);

  if (key === 'homepage_sections') {
    const parsedSections = homepageSectionsSettingSchema.safeParse(req.body?.value);
    if (!parsedSections.success) {
      return res.status(400).json({ ok: false, error: formatZodError(parsedSections.error) });
    }
    const seenIds = new Set<string>();
    const deduped = parsedSections.data.filter((sec) => {
      if (seenIds.has(sec.id)) return false;
      seenIds.add(sec.id);
      return true;
    });
    settingValue = deduped.sort((a, b) => a.displayOrder - b.displayOrder);
    isPublic = true;
  }

  const { data, error } = await req.auth!.client
    .from('site_settings')
    .upsert({
      key,
      value: settingValue,
      is_public: isPublic,
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();
  if (error) return res.status(400).json({ ok: false, error: error.message });

  await logAdminAction(
    req,
    'update_site_setting',
    key,
    `Updated site setting "${key}"`,
    { key, isPublic: data.is_public },
    'setting',
    key
  );

  return res.json({ ok: true, setting: data });
});

adminRouter.get('/logs', async (req, res) => {
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 200), 500);
  const { data, error } = await req.auth!.client
    .from('activity_logs')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) return res.status(500).json({ ok: false, error: 'Failed to load logs.' });
  return res.json({ ok: true, logs: data || [] });
});
