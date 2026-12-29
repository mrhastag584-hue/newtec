import { Router } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAnonClient, isSchemaMissingError } from '../supabase.ts';
import { optionalAuth, requireAuth } from '../auth.ts';
import {
  createOrderSchema,
  formatZodError,
  reviewCreateSchema,
  supportTicketSchema,
} from '../validation.ts';
import { createRateLimiter } from '../rateLimit.ts';
import { mapOrderRow } from '../mappers.ts';
import { resolveDeliveryZoneId } from '../deliveryZone.ts';

export const ordersRouter = Router();

const orderLimiter = createRateLimiter({ windowMs: 60_000, max: 15, name: 'orders' });
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._:-]+$/;

export function extractValidIdempotencyKey(
  bodyKey: string | undefined,
  headerValue: unknown
): string | null {
  const fromBody = String(bodyKey || '').trim();
  if (fromBody.length >= 8 && fromBody.length <= 128 && IDEMPOTENCY_KEY_RE.test(fromBody)) {
    return fromBody;
  }
  const fromHeader = String(headerValue || '').trim();
  if (fromHeader.length >= 8 && fromHeader.length <= 128 && IDEMPOTENCY_KEY_RE.test(fromHeader)) {
    return fromHeader;
  }
  return null;
}

function normalizeVariantLabel(raw: string): string {
  return String(raw || '')
    .replace(/\u00b7/g, ' / ')
    .replace(/\s*\/\s*/g, ' / ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export function formatVariantLabel(color?: string | null, storage?: string | null): string {
  const parts = [String(color || '').trim(), String(storage || '').trim()].filter(Boolean);
  return parts.join(' / ');
}

interface OrderItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  variant?: string;
  sellingPrice?: number;
}

interface ResolvedOrderItemPayload {
  product_id: string;
  variant_id?: string;
  quantity: number;
  variant: string;
  selling_price?: number;
}

/**
 * Validates and resolves selected product variants against active rows in
 * public.product_variants using the authenticated Supabase client.
 * Never silently downgrades a variant-enabled product to a base product.
 */
export async function resolveOrderItemsWithVariants(
  client: SupabaseClient,
  items: OrderItemInput[],
  options: { includeSellingPrice?: boolean } = {}
): Promise<{ ok: true; items: ResolvedOrderItemPayload[] } | { ok: false; status: number; error: string }> {
  const productIds = [...new Set(items.map((i) => String(i.productId || '').trim()).filter(Boolean))];
  if (productIds.length === 0) {
    return { ok: false, status: 400, error: 'Order must contain at least one valid product.' };
  }

  const { data: variantRows, error: variantErr } = await client
    .from('product_variants')
    .select('id, product_id, sku, color, storage, is_active')
    .in('product_id', productIds)
    .eq('is_active', true);

  if (variantErr) {
    if (isSchemaMissingError(variantErr)) {
      return { ok: false, status: 503, error: 'Product variant schema is not available.' };
    }
    return { ok: false, status: 500, error: 'Failed to validate selected product variants.' };
  }

  const variantsByProduct = new Map<
    string,
    Array<{ id: string; product_id: string; sku: string | null; color: string; storage: string }>
  >();
  for (const row of variantRows || []) {
    const pid = String(row.product_id || '');
    const list = variantsByProduct.get(pid) || [];
    list.push({
      id: String(row.id),
      product_id: pid,
      sku: row.sku ? String(row.sku) : null,
      color: String(row.color || '').trim(),
      storage: String(row.storage || '').trim(),
    });
    variantsByProduct.set(pid, list);
  }

  const resolved: ResolvedOrderItemPayload[] = [];
  for (const item of items) {
    const pid = String(item.productId || '').trim();
    const rawVariantId = item.variantId ? String(item.variantId).trim() : '';
    const rawLabel = String(item.variant || '').trim();
    const activeVariants = variantsByProduct.get(pid) || [];

    const baseEntry: ResolvedOrderItemPayload = {
      product_id: pid,
      quantity: item.quantity,
      variant: rawLabel || 'Standard',
      ...(options.includeSellingPrice && item.sellingPrice !== undefined
        ? { selling_price: item.sellingPrice }
        : {}),
    };

    if (activeVariants.length === 0) {
      if (rawVariantId) {
        return {
          ok: false,
          status: 400,
          error: 'Selected variant is not available for this product.',
        };
      }
      resolved.push(baseEntry);
      continue;
    }

    if (rawVariantId) {
      const matched = activeVariants.find((v) => v.id === rawVariantId);
      if (!matched) {
        return {
          ok: false,
          status: 400,
          error: 'Selected variant does not match this product or is currently unavailable.',
        };
      }
      resolved.push({
        ...baseEntry,
        variant_id: matched.id,
        variant: formatVariantLabel(matched.color, matched.storage) || rawLabel || matched.sku || 'Variant',
      });
      continue;
    }

    const normalized = normalizeVariantLabel(rawLabel);
    if (!normalized || normalized === 'standard') {
      return {
        ok: false,
        status: 400,
        error: 'Please select a valid variant option before placing your order.',
      };
    }

    const matches = activeVariants.filter((v) => {
      const slashLabel = normalizeVariantLabel(formatVariantLabel(v.color, v.storage));
      const spaceLabel = normalizeVariantLabel([v.color, v.storage].filter(Boolean).join(' '));
      const skuLabel = normalizeVariantLabel(v.sku || '');
      const colorOnly = v.color && !v.storage ? normalizeVariantLabel(v.color) : '';
      const storageOnly = v.storage && !v.color ? normalizeVariantLabel(v.storage) : '';
      return (
        normalized === slashLabel ||
        normalized === spaceLabel ||
        (skuLabel && normalized === skuLabel) ||
        (colorOnly && normalized === colorOnly) ||
        (storageOnly && normalized === storageOnly)
      );
    });

    if (matches.length !== 1) {
      return {
        ok: false,
        status: 400,
        error: `Selected variant "${rawLabel}" could not be uniquely matched for this product.`,
      };
    }

    const matched = matches[0];
    resolved.push({
      ...baseEntry,
      variant_id: matched.id,
      variant: formatVariantLabel(matched.color, matched.storage) || rawLabel,
    });
  }

  return { ok: true, items: resolved };
}

/**
 * Create a customer order via atomic PostgreSQL RPC.
 * Authentication is strictly required; client user IDs, prices, totals, discounts,
 * and payment confirmation are strictly ignored.
 */
ordersRouter.post('/orders', orderLimiter, requireAuth, async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  const idempotencyKey = extractValidIdempotencyKey(
    parsed.data.idempotencyKey,
    req.headers['idempotency-key']
  );
  if (!idempotencyKey) {
    return res.status(400).json({
      ok: false,
      error: 'A valid idempotencyKey (8-128 chars) or Idempotency-Key header is required.',
    });
  }

  const resolvedItems = await resolveOrderItemsWithVariants(auth.client, parsed.data.items);
  if (!resolvedItems.ok) {
    return res.status(resolvedItems.status).json({ ok: false, error: resolvedItems.error });
  }

  const deliveryZoneId = await resolveDeliveryZoneId(
    auth.client,
    parsed.data.deliveryZoneId,
    parsed.data.deliveryMethod
  );
  if (!deliveryZoneId) {
    return res.status(400).json({ ok: false, error: 'No active delivery zone found for the selected delivery method.' });
  }

  const payload = {
    order_type: 'customer',
    idempotency_key: idempotencyKey,
    delivery_zone_id: deliveryZoneId,
    customer_name: parsed.data.customerName,
    customer_email: parsed.data.email || auth.email || '',
    customer_phone: parsed.data.phone,
    shipping_address: parsed.data.address,
    delivery_method: parsed.data.deliveryMethod,
    payment_method: parsed.data.paymentMethod,
    coupon_code: parsed.data.couponCode || '',
    items: resolvedItems.items,
  };

  const { data, error } = await auth.client.rpc('create_order_atomic', { p_payload: payload });
  if (error) {
    if (isSchemaMissingError(error)) {
      return res.status(503).json({ ok: false, schemaReady: false, error: 'Database schema not migrated yet.' });
    }
    return res.status(400).json({ ok: false, error: error.message || 'Order creation failed.' });
  }

  const isReplay = Boolean((data as Record<string, unknown> | null)?.idempotent_replay);
  return res.status(isReplay ? 200 : 201).json({
    ok: true,
    idempotentReplay: isReplay,
    order: data,
  });
});

/**
 * List authenticated user's own orders (or all orders for Admin).
 */
ordersRouter.get('/orders', requireAuth, async (req, res) => {
  const auth = req.auth!;
  let query = auth.client
    .from('orders')
    .select('*, order_items(*), order_tracking_events(*)')
    .order('created_at', { ascending: false })
    .limit(200);

  if (auth.role !== 'admin') {
    query = query.eq('user_id', auth.userId);
  }

  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to fetch orders.',
    });
  }

  const canSeeResellerFinancials =
    auth.role === 'admin' ||
    (auth.role === 'reseller' && (auth.resellerStatus === 'Active' || auth.resellerStatus === 'Verified'));

  return res.json({
    ok: true,
    orders: (data || []).map((row) =>
      mapOrderRow(row, { includeResellerFinancials: canSeeResellerFinancials })
    ),
  });
});

/**
 * Fetch a single order with strict ownership check.
 */
ordersRouter.get('/orders/:id', requireAuth, async (req, res) => {
  const auth = req.auth!;
  const orderId = String(req.params.id || '').trim();
  if (!orderId) return res.status(400).json({ ok: false, error: 'Invalid order id.' });

  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
  const { data, error } = await auth.client
    .from('orders')
    .select('*, order_items(*), order_tracking_events(*)')
    .eq(isUuid ? 'id' : 'order_number', orderId)
    .maybeSingle();

  if (error) return res.status(500).json({ ok: false, error: 'Failed to load order.' });
  if (!data) return res.status(404).json({ ok: false, error: 'Order not found.' });

  const isOwner =
    data.user_id === auth.userId ||
    (auth.resellerId && data.reseller_id === auth.resellerId) ||
    auth.role === 'admin';

  if (!isOwner) {
    return res.status(403).json({ ok: false, error: 'Forbidden.' });
  }

  const canSeeResellerFinancials =
    auth.role === 'admin' ||
    (auth.role === 'reseller' && (auth.resellerStatus === 'Active' || auth.resellerStatus === 'Verified'));

  return res.json({
    ok: true,
    order: mapOrderRow(data, { includeResellerFinancials: canSeeResellerFinancials }),
  });
});

/**
 * Submit a product review (forced Pending status for moderation).
 */
ordersRouter.post('/reviews', requireAuth, async (req, res) => {
  const parsed = reviewCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  const { data, error } = await auth.client
    .from('reviews')
    .insert({
      product_id: parsed.data.productId,
      user_id: auth.userId,
      customer_name: auth.fullName,
      rating: parsed.data.rating,
      title: parsed.data.title || '',
      comment: parsed.data.comment,
      review_status: 'Pending',
    })
    .select('*')
    .single();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to submit review.',
    });
  }

  return res.status(201).json({ ok: true, review: data });
});

/**
 * Submit a support ticket / complaint.
 */
ordersRouter.post('/support', orderLimiter, optionalAuth, async (req, res) => {
  const parsed = supportTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const client = req.auth?.client || createAnonClient();
  if (!client) return res.status(503).json({ ok: false, error: 'Supabase not configured.' });

  const ticketNumber = `CMP-${Math.floor(100000 + Math.random() * 899999)}`;
  const { data, error } = await client
    .from('support_tickets')
    .insert({
      ticket_number: ticketNumber,
      user_id: req.auth?.userId || null,
      source_role: req.auth?.role === 'reseller' ? 'reseller' : req.auth ? 'customer' : 'guest',
      sender_name: parsed.data.senderName,
      sender_email: parsed.data.senderEmail || req.auth?.email || '',
      order_number: parsed.data.orderId || '',
      subject: parsed.data.subject,
      message: parsed.data.message,
      priority: parsed.data.priority,
      status: 'Open',
    })
    .select('*')
    .single();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Failed to create support ticket.',
    });
  }

  return res.status(201).json({ ok: true, ticket: data });
});
