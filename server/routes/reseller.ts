import { Router } from 'express';
import { requireAuth, requireRole, requireActiveReseller } from '../auth.ts';
import { createOrderSchema, formatZodError, withdrawalRequestCreateSchema } from '../validation.ts';
import { isSchemaMissingError } from '../supabase.ts';
import {
  mapOrderRow,
  mapProductRow,
  mapResellerSaleRow,
  mapWalletTransactionRow,
  mapWithdrawalRequestRow,
} from '../mappers.ts';
import { resolveDeliveryZoneId } from '../deliveryZone.ts';
import { extractValidIdempotencyKey, resolveOrderItemsWithVariants } from './orders.ts';

export const resellerRouter = Router();

resellerRouter.use(requireAuth, requireRole('reseller'));

resellerRouter.get('/profile', async (req, res) => {
  const auth = req.auth!;
  const { data, error } = await auth.client
    .from('reseller_profiles')
    .select('*')
    .eq('user_id', auth.userId)
    .maybeSingle();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: 'Failed to load reseller profile.',
    });
  }
  if (!data) {
    return res.status(404).json({ ok: false, error: 'Reseller profile not found.' });
  }
  return res.json({ ok: true, profile: data });
});

resellerRouter.get('/products', requireActiveReseller, async (req, res) => {
  const auth = req.auth!;
  if (!auth.resellerId) {
    return res.json({ ok: true, products: [] });
  }

  const { data: assignments, error: assignErr } = await auth.client
    .from('reseller_products')
    .select('product_id, custom_wholesale_price, is_enabled')
    .eq('reseller_id', auth.resellerId)
    .eq('is_enabled', true);

  if (assignErr) {
    return res.status(isSchemaMissingError(assignErr) ? 503 : 500).json({
      ok: false,
      error: 'Failed to load assigned reseller products.',
    });
  }

  if (!assignments || assignments.length === 0) {
    return res.json({ ok: true, products: [] });
  }

  const assignedMap = new Map<string, { customPrice: number | null }>();
  const productIds: string[] = [];
  for (const row of assignments) {
    const pid = String(row.product_id || '').trim();
    if (!pid) continue;
    productIds.push(pid);
    assignedMap.set(pid, {
      customPrice:
        row.custom_wholesale_price !== null && row.custom_wholesale_price !== undefined
          ? Number(row.custom_wholesale_price)
          : null,
    });
  }

  if (productIds.length === 0) {
    return res.json({ ok: true, products: [] });
  }

  const { data, error } = await auth.client
    .from('products')
    .select('*')
    .in('id', productIds)
    .eq('is_active', true)
    .eq('product_status', 'Active');

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: 'Failed to load reseller catalog.',
    });
  }

  const products = (data || []).map((row) => {
    const mapped = mapProductRow(row, { includeResellerPrice: true });
    const entry = assignedMap.get(row.id);
    if (entry && entry.customPrice !== null) {
      mapped.resellerPrice = entry.customPrice;
    }
    return mapped;
  });

  return res.json({ ok: true, products });
});

resellerRouter.get('/sales', requireActiveReseller, async (req, res) => {
  const auth = req.auth!;
  let ordersQuery = auth.client
    .from('orders')
    .select('*, order_items(*), order_tracking_events(*)')
    .eq('order_type', 'reseller')
    .order('created_at', { ascending: false });

  if (auth.resellerId) {
    ordersQuery = ordersQuery.eq('reseller_id', auth.resellerId);
  }

  const { data, error } = await ordersQuery;
  if (error) {
    return res.status(500).json({ ok: false, error: 'Failed to load reseller orders.' });
  }
  return res.json({
    ok: true,
    orders: (data || []).map((row) => mapOrderRow(row, { includeResellerFinancials: true })),
  });
});

resellerRouter.get('/wallet', requireActiveReseller, async (req, res) => {
  const auth = req.auth!;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: 'Reseller profile required.' });
  }

  const [profileRes, salesRes, txnsRes, withdrawalsRes] = await Promise.all([
    auth.client
      .from('reseller_profiles')
      .select(
        'id, reseller_code, business_name, available_balance, pending_earnings, total_earnings, reserved_balance, withdrawn_total, total_sales, total_orders, payout_method, payout_account'
      )
      .eq('id', auth.resellerId)
      .maybeSingle(),
    auth.client
      .from('reseller_sales')
      .select(
        'id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status)'
      )
      .eq('reseller_id', auth.resellerId)
      .order('created_at', { ascending: false })
      .limit(300),
    auth.client
      .from('wallet_transactions')
      .select('id, reseller_id, reference_id, transaction_type, amount, status, description, created_at')
      .eq('reseller_id', auth.resellerId)
      .order('created_at', { ascending: false })
      .limit(500),
    auth.client
      .from('reseller_withdrawal_requests')
      .select(
        'id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at'
      )
      .eq('reseller_id', auth.resellerId)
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
    console.error('[TechVault Reseller Wallet] Failed to load wallet:', {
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
    return res.status(404).json({ ok: false, error: 'Reseller profile not found.' });
  }

  const p = profileRes.data;
  return res.json({
    ok: true,
    schemaVersion: '010',
    wallet: {
      resellerId: p.id,
      resellerCode: p.reseller_code || '',
      businessName: p.business_name || '',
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

resellerRouter.get('/withdrawals', requireActiveReseller, async (req, res) => {
  const auth = req.auth!;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: 'Reseller profile required.' });
  }

  const { data, error } = await auth.client
    .from('reseller_withdrawal_requests')
    .select(
      'id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at'
    )
    .eq('reseller_id', auth.resellerId)
    .order('created_at', { ascending: false })
    .limit(200);

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error)
        ? 'Withdrawal requests table missing. Apply migration 010_reseller_withdrawal_system.sql.'
        : 'Failed to load withdrawal requests.',
    });
  }

  return res.json({
    ok: true,
    withdrawals: (data || []).map(mapWithdrawalRequestRow),
  });
});

resellerRouter.post('/withdrawals', requireActiveReseller, async (req, res) => {
  const parsed = withdrawalRequestCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: 'Reseller profile required.' });
  }

  // Never trust client-submitted reseller_id or user_id; RPC derives identity from auth.uid().
  const { data, error } = await auth.client.rpc('create_reseller_withdrawal_request_atomic', {
    p_amount: parsed.data.amount,
    p_payout_method: parsed.data.payoutMethod,
    p_payout_account: parsed.data.payoutAccount,
    p_note: parsed.data.note || '',
    p_idempotency_key: parsed.data.idempotencyKey,
  });

  if (error) {
    console.error('[TechVault Reseller Withdrawal] RPC error:', {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: error.message || 'Failed to submit withdrawal request.',
    });
  }

  const result = data || {};
  return res.status(result.idempotent_replay ? 200 : 201).json({
    ok: true,
    idempotentReplay: Boolean(result.idempotent_replay),
    withdrawal: result.request ? mapWithdrawalRequestRow(result.request) : null,
    availableBalance: Number(result.availableBalance ?? 0),
    reservedBalance: Number(result.reservedBalance ?? 0),
    withdrawnTotal: Number(result.withdrawnTotal ?? 0),
  });
});

resellerRouter.get('/earnings', requireActiveReseller, async (req, res) => {
  const auth = req.auth!;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: 'Reseller profile required.' });
  }

  const [profileRes, salesRes, txnsRes] = await Promise.all([
    auth.client
      .from('reseller_profiles')
      .select('available_balance, pending_earnings, total_earnings, total_sales, total_orders')
      .eq('id', auth.resellerId)
      .maybeSingle(),
    auth.client
      .from('reseller_sales')
      .select(
        'id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status)'
      )
      .eq('reseller_id', auth.resellerId)
      .order('created_at', { ascending: false }),
    auth.client
      .from('wallet_transactions')
      .select('id, reseller_id, reference_id, transaction_type, amount, status, description, created_at')
      .eq('reseller_id', auth.resellerId)
      .order('created_at', { ascending: false }),
  ]);

  if (profileRes.error || salesRes.error || txnsRes.error) {
    const firstErr = profileRes.error || salesRes.error || txnsRes.error;
    console.error('[TechVault Reseller Earnings] Failed to load earnings:', {
      code: firstErr?.code,
      message: firstErr?.message,
      details: firstErr?.details,
      hint: firstErr?.hint,
    });
    return res.status(isSchemaMissingError(firstErr) ? 503 : 500).json({
      ok: false,
      error: 'Failed to load earnings.',
    });
  }

  const p = profileRes.data;
  return res.json({
    ok: true,
    schemaVersion: '001_008',
    balances: p
      ? {
          availableBalance: Number(p.available_balance || 0),
          pendingEarnings: Number(p.pending_earnings || 0),
          totalEarnings: Number(p.total_earnings || 0),
          totalSales: Number(p.total_sales || 0),
          totalOrders: Number(p.total_orders || 0),
        }
      : null,
    sales: (salesRes.data || []).map(mapResellerSaleRow),
    transactions: (txnsRes.data || []).map(mapWalletTransactionRow),
  });
});

resellerRouter.post('/orders', requireActiveReseller, async (req, res) => {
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

  const resolvedItems = await resolveOrderItemsWithVariants(auth.client, parsed.data.items, {
    includeSellingPrice: true,
  });
  if (!resolvedItems.ok) {
    return res.status(resolvedItems.status).json({ ok: false, error: resolvedItems.error });
  }

  const deliveryZoneId = await resolveDeliveryZoneId(
    auth.client,
    parsed.data.deliveryZoneId,
    parsed.data.deliveryMethod || 'Nationwide Insured Courier'
  );
  if (!deliveryZoneId) {
    return res.status(400).json({ ok: false, error: 'No active delivery zone found for the selected delivery method.' });
  }

  const payload = {
    order_type: 'reseller',
    idempotency_key: idempotencyKey,
    delivery_zone_id: deliveryZoneId,
    customer_name: parsed.data.customerName,
    customer_email: parsed.data.email || '',
    customer_phone: parsed.data.phone,
    shipping_address: parsed.data.address,
    delivery_method: parsed.data.deliveryMethod || 'Nationwide Insured Courier',
    payment_method: parsed.data.paymentMethod || 'Cash on Delivery',
    items: resolvedItems.items,
  };

  const { data, error } = await auth.client.rpc('create_order_atomic', { p_payload: payload });
  if (error) {
    return res.status(400).json({ ok: false, error: error.message || 'Reseller order failed.' });
  }

  const isReplay = Boolean((data as Record<string, unknown> | null)?.idempotent_replay);
  return res.status(isReplay ? 200 : 201).json({
    ok: true,
    idempotentReplay: isReplay,
    order: data,
  });
});
