import { Router } from 'express';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireAuth } from '../auth.ts';
import { formatZodError } from '../validation.ts';
import { isSchemaMissingError } from '../supabase.ts';

export const cartRouter = Router();

cartRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

const addCartItemSchema = z.object({
  productId: z.string().trim().min(1).max(160),
  variantId: z.string().uuid().optional().nullable(),
  color: z.string().trim().max(80).optional(),
  storage: z.string().trim().max(80).optional(),
  quantity: z.number().int().min(1).max(999).default(1),
});

const updateCartQtySchema = z.object({
  quantity: z.number().int().min(0).max(999),
});

function buildVariantKey(productId: string, color: string, storage: string) {
  return `${productId}__${color || 'Standard'}__${storage || ''}`;
}

function normalizeVariantPart(val?: string | null): string {
  return String(val || '').trim().toLowerCase();
}

async function resolveCartVariantIds(
  client: SupabaseClient,
  items: Array<ReturnType<typeof mapJoinedCartRow>>
) {
  const productIds = [...new Set(items.map((i) => i.id).filter(Boolean))];
  if (productIds.length === 0) return items;

  const { data: variants, error } = await client
    .from('product_variants')
    .select('id, product_id, color, storage, stock_quantity, price_override, is_active')
    .in('product_id', productIds)
    .eq('is_active', true);

  if (error || !Array.isArray(variants) || variants.length === 0) {
    return items;
  }

  return items.map((item) => {
    const prodVariants = variants.filter((v) => String(v.product_id) === item.id);
    if (prodVariants.length === 0) return item;
    const targetColor = normalizeVariantPart(item.color);
    const targetStorage = normalizeVariantPart(item.storage);
    const matched = prodVariants.find((v) => {
      const vColor = normalizeVariantPart(v.color);
      const vStorage = normalizeVariantPart(v.storage);
      return vColor === targetColor && vStorage === targetStorage;
    });
    if (!matched) return item;
    return {
      ...item,
      variantId: String(matched.id),
      stock: Number(matched.stock_quantity ?? item.stock),
      ...(matched.price_override !== null && matched.price_override !== undefined
        ? { price: Number(matched.price_override) }
        : {}),
    };
  });
}

function mapJoinedCartRow(row: Record<string, unknown>) {
  const product = (row.products || {}) as Record<string, unknown>;
  const color = String(row.selected_color || 'Standard');
  const storage = String(row.selected_storage || '');
  const productId = String(row.product_id || '');
  return {
    cartItemId: String(row.id || ''),
    variantKey: String(row.variant_key || buildVariantKey(productId, color, storage)),
    id: productId,
    variantId: null as string | null,
    slug: String(product.slug || productId),
    name: String(product.name || 'Product'),
    brand: String(product.brand_name || product.brand || ''),
    category: String(product.category_slug || ''),
    image: String(product.image_url || ''),
    price: Number(product.price || 0),
    originalPrice: Number(product.original_price || product.price || 0),
    stock: Number(product.stock_quantity ?? product.stock ?? 0),
    color,
    storage,
    quantity: Number(row.quantity || 1),
    isActive: product.is_active !== false,
  };
}

// GET /api/cart — always derived strictly from verified req.auth.userId
cartRouter.get('/', async (req, res) => {
  const auth = req.auth!;
  const { data, error } = await auth.client
    .from('cart_items')
    .select(
      'id, user_id, product_id, variant_key, selected_color, selected_storage, quantity, created_at, updated_at, products(id, slug, name, brand_name, category_slug, image_url, price, original_price, stock_quantity, is_active)'
    )
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: true });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error)
        ? 'Cart table not migrated yet. Run migration 008_cart_isolation_and_reseller_applications.sql.'
        : 'Failed to load cart.',
    });
  }

  const mapped = (data || []).map((row) => mapJoinedCartRow(row as unknown as Record<string, unknown>));
  const enriched = await resolveCartVariantIds(auth.client, mapped);

  return res.json({
    ok: true,
    userId: auth.userId,
    items: enriched,
  });
});

// POST /api/cart — upsert item strictly under verified req.auth.userId (ignores any userId in body)
cartRouter.post('/', async (req, res) => {
  const parsed = addCartItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  let color = parsed.data.color || 'Standard';
  let storage = parsed.data.storage || '';
  let validatedVariantId: string | null = null;

  if (parsed.data.variantId) {
    const { data: variantRow, error: vErr } = await auth.client
      .from('product_variants')
      .select('id, product_id, color, storage, is_active')
      .eq('id', parsed.data.variantId)
      .eq('product_id', parsed.data.productId)
      .eq('is_active', true)
      .maybeSingle();

    if (vErr) {
      return res.status(500).json({ ok: false, error: 'Failed to validate selected variant.' });
    }
    if (!variantRow) {
      return res.status(400).json({ ok: false, error: 'Selected variant is unavailable for this product.' });
    }
    validatedVariantId = String(variantRow.id);
    if (variantRow.color) color = String(variantRow.color);
    if (variantRow.storage !== null && variantRow.storage !== undefined) {
      storage = String(variantRow.storage);
    }
  }

  const variantKey = buildVariantKey(parsed.data.productId, color, storage);

  const { data: existing } = await auth.client
    .from('cart_items')
    .select('id, quantity')
    .eq('user_id', auth.userId)
    .eq('product_id', parsed.data.productId)
    .eq('variant_key', variantKey)
    .maybeSingle();

  if (existing) {
    const nextQty = Math.min(Number(existing.quantity || 0) + parsed.data.quantity, 999);
    const { data, error } = await auth.client
      .from('cart_items')
      .update({ quantity: nextQty })
      .eq('id', existing.id)
      .eq('user_id', auth.userId)
      .select(
        'id, user_id, product_id, variant_key, selected_color, selected_storage, quantity, products(id, slug, name, brand_name, category_slug, image_url, price, original_price, stock_quantity, is_active)'
      )
      .single();

    if (error) {
      return res.status(isSchemaMissingError(error) ? 503 : 400).json({
        ok: false,
        error: error.message || 'Failed to update cart item.',
      });
    }
    const baseItem = mapJoinedCartRow(data as unknown as Record<string, unknown>);
    const [item] = await resolveCartVariantIds(auth.client, [
      validatedVariantId ? { ...baseItem, variantId: validatedVariantId } : baseItem,
    ]);
    return res.json({ ok: true, item });
  }

  const { data, error } = await auth.client
    .from('cart_items')
    .insert({
      user_id: auth.userId,
      product_id: parsed.data.productId,
      variant_key: variantKey,
      selected_color: color,
      selected_storage: storage,
      quantity: parsed.data.quantity,
    })
    .select(
      'id, user_id, product_id, variant_key, selected_color, selected_storage, quantity, products(id, slug, name, brand_name, category_slug, image_url, price, original_price, stock_quantity, is_active)'
    )
    .single();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: isSchemaMissingError(error)
        ? 'Cart table not migrated yet. Run migration 008.'
        : error.message || 'Failed to add item to cart.',
    });
  }

  const baseItem = mapJoinedCartRow(data as unknown as Record<string, unknown>);
  const [item] = await resolveCartVariantIds(auth.client, [
    validatedVariantId ? { ...baseItem, variantId: validatedVariantId } : baseItem,
  ]);
  return res.status(201).json({ ok: true, item });
});

// PATCH /api/cart/:variantKey — update quantity strictly for own row
cartRouter.patch('/:variantKey', async (req, res) => {
  const parsed = updateCartQtySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  const variantKey = decodeURIComponent(String(req.params.variantKey || '').trim());
  if (!variantKey) {
    return res.status(400).json({ ok: false, error: 'Variant key required.' });
  }

  if (parsed.data.quantity <= 0) {
    await auth.client
      .from('cart_items')
      .delete()
      .eq('user_id', auth.userId)
      .eq('variant_key', variantKey);
    return res.json({ ok: true, removed: true });
  }

  const { data, error } = await auth.client
    .from('cart_items')
    .update({ quantity: parsed.data.quantity })
    .eq('user_id', auth.userId)
    .eq('variant_key', variantKey)
    .select('id, variant_key, quantity')
    .maybeSingle();

  if (error) return res.status(400).json({ ok: false, error: error.message });
  if (!data) return res.status(404).json({ ok: false, error: 'Cart item not found.' });
  return res.json({ ok: true, item: data });
});

// DELETE /api/cart/:variantKey — delete strictly own row
cartRouter.delete('/:variantKey', async (req, res) => {
  const auth = req.auth!;
  const variantKey = decodeURIComponent(String(req.params.variantKey || '').trim());
  const { error } = await auth.client
    .from('cart_items')
    .delete()
    .eq('user_id', auth.userId)
    .eq('variant_key', variantKey);

  if (error) return res.status(400).json({ ok: false, error: error.message });
  return res.json({ ok: true });
});

// DELETE /api/cart — clear strictly own cart
cartRouter.delete('/', async (req, res) => {
  const auth = req.auth!;
  const { error } = await auth.client
    .from('cart_items')
    .delete()
    .eq('user_id', auth.userId);

  if (error) return res.status(400).json({ ok: false, error: error.message });
  return res.json({ ok: true });
});
