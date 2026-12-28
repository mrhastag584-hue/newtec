import crypto from 'node:crypto';
import { Router } from 'express';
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

/**
 * Create a customer order via atomic PostgreSQL RPC.
 * Client prices, totals, discounts, and payment confirmation are strictly ignored.
 */
ordersRouter.post('/orders', orderLimiter, optionalAuth, async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const client = req.auth?.client || createAnonClient();
  if (!client) {
    return res.status(503).json({ ok: false, error: 'Supabase not configured.' });
  }

  const headerIdem = String(req.headers['idempotency-key'] || '').trim();
  const idempotencyKey =
    parsed.data.idempotencyKey ||
    (headerIdem.length >= 8 && headerIdem.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(headerIdem)
      ? headerIdem
      : `ord-${crypto.randomUUID()}`);

  const deliveryZoneId = await resolveDeliveryZoneId(
    client,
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
    customer_email: parsed.data.email || req.auth?.email || '',
    customer_phone: parsed.data.phone,
    shipping_address: parsed.data.address,
    delivery_method: parsed.data.deliveryMethod,
    payment_method: parsed.data.paymentMethod,
    coupon_code: parsed.data.couponCode || '',
    items: parsed.data.items.map((item) => ({
      product_id: item.productId,
      ...(item.variantId ? { variant_id: item.variantId } : {}),
      quantity: item.quantity,
      variant: item.variant || 'Standard',
    })),
  };

  const { data, error } = await client.rpc('create_order_atomic', { p_payload: payload });
  if (error) {
    if (isSchemaMissingError(error)) {
      return res.status(503).json({ ok: false, schemaReady: false, error: 'Database schema not migrated yet.' });
    }
    return res.status(400).json({ ok: false, error: error.message || 'Order creation failed.' });
  }

  return res.status(201).json({ ok: true, order: data });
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

  return res.json({ ok: true, orders: (data || []).map(mapOrderRow) });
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

  return res.json({ ok: true, order: mapOrderRow(data) });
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
