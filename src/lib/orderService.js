import { readStorage, writeStorage } from './utils.js';

const ORDERS_KEY = 'techvault_orders_v1';

/**
 * Single source of truth for order lifecycle across Admin, Reseller, and Customer dashboards.
 * Replace localStorage persistence with Supabase/PostgreSQL in Phase 2.
 */
export const ORDER_STATUS_FLOW = [
  'Order Placed',
  'Order Confirmed',
  'Processing',
  'Ready to Ship',
  'Shipped',
  'Out for Delivery',
  'Delivered',
];

export const EXCEPTION_STATUSES = [
  'Cancelled',
  'Failed Delivery',
  'Returned',
  'Refund Processing',
  'Refunded',
];

export const ALL_ORDER_STATUSES = [...ORDER_STATUS_FLOW, ...EXCEPTION_STATUSES];

export const STATUS_ALIASES = {
  Pending: 'Order Placed',
  Confirmed: 'Order Confirmed',
};

export function canonicalStatus(status = 'Order Placed') {
  return STATUS_ALIASES[status] || status;
}

/**
 * Forward-only order status transition map matching
 * supabase/migrations/011_allow_forward_order_transitions.sql.
 * Backward transitions and terminal state exits are excluded.
 */
export function getAllowedNextStatuses(currentStatus, paymentStatus = 'Pending') {
  const current = canonicalStatus(currentStatus);
  const canRefund = paymentStatus === 'Paid' || paymentStatus === 'Refund Processing';
  switch (current) {
    case 'Order Placed':
      return ['Order Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
    case 'Order Confirmed':
      return ['Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
    case 'Processing':
      return ['Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
    case 'Ready to Ship':
      return ['Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'];
    case 'Shipped':
      return ['Out for Delivery', 'Delivered', 'Failed Delivery', 'Returned'];
    case 'Out for Delivery':
      return ['Delivered', 'Failed Delivery', 'Returned'];
    case 'Failed Delivery':
      return ['Out for Delivery', 'Delivered', 'Returned', 'Cancelled'];
    case 'Delivered':
      return canRefund ? ['Returned', 'Refund Processing'] : ['Returned'];
    case 'Returned':
      return canRefund ? ['Refund Processing', 'Refunded'] : [];
    case 'Cancelled':
      return canRefund ? ['Refund Processing', 'Refunded'] : [];
    case 'Refund Processing':
      return canRefund ? ['Refunded'] : [];
    case 'Refunded':
    default:
      return [];
  }
}

export function formatShortTimestamp(isoOrDate) {
  const dateObj = isoOrDate ? new Date(isoOrDate) : new Date();
  if (Number.isNaN(dateObj.getTime())) return String(isoOrDate || 'Just now');
  return dateObj.toLocaleString('en-US', {
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function estimateDeliveryDate(orderDateStr, deliveryMethod = '') {
  const base = orderDateStr ? new Date(orderDateStr) : new Date();
  if (Number.isNaN(base.getTime())) return '2–4 business days';
  const days = deliveryMethod.toLowerCase().includes('dhaka') ? 2 : 4;
  base.setDate(base.getDate() + days);
  return base.toISOString().slice(0, 10);
}

export function buildTrackingNumber(orderId = '') {
  const suffix = String(orderId).replace(/[^A-Z0-9]/gi, '').slice(-6).toUpperCase() || '0000';
  return `TRK-TV-${suffix}`;
}

export function buildOrderTimeline(order) {
  const current = canonicalStatus(order.status);
  const flowIdx = ORDER_STATUS_FLOW.indexOf(current);
  const isException = EXCEPTION_STATUSES.includes(current);
  const historyMap = new Map();
  (order.trackingHistory || []).forEach((h) => {
    const key = canonicalStatus(h.status);
    historyMap.set(key, h);
  });

  // Derive how far along core flow the order progressed before any exception
  const maxReachedIdx =
    flowIdx >= 0
      ? flowIdx
      : isException
      ? Math.max(
          0,
          ...((order.trackingHistory || [])
            .map((h) => ORDER_STATUS_FLOW.indexOf(canonicalStatus(h.status)))
            .filter((i) => i >= 0))
        )
      : 0;

  return ORDER_STATUS_FLOW.map((stage, idx) => {
    const hist = historyMap.get(stage);
    const done = flowIdx >= 0 ? idx <= flowIdx : idx <= maxReachedIdx;
    const active = flowIdx >= 0 && idx === flowIdx;
    return {
      status: stage,
      label: stage,
      done,
      active,
      date: hist?.timestamp || (done ? (stage === current ? order.date || 'Completed' : 'Skipped') : 'Pending'),
      note: hist?.note || '',
    };
  });
}

export function normalizeOrder(rawOrder) {
  const status = canonicalStatus(rawOrder.status || 'Order Placed');
  const trackingNumber = rawOrder.trackingNumber || buildTrackingNumber(rawOrder.id);
  const courierProvider =
    rawOrder.courierProvider ||
    (rawOrder.deliveryMethod?.toLowerCase().includes('dhaka')
      ? 'Pathao Courier'
      : 'Steadfast Courier');
  const estimatedDelivery =
    rawOrder.estimatedDelivery || estimateDeliveryDate(rawOrder.date, rawOrder.deliveryMethod);
  const paymentStatus =
    rawOrder.paymentStatus ||
    (status === 'Refunded'
      ? 'Refunded'
      : status === 'Cancelled'
      ? 'Failed'
      : status === 'Delivered' || rawOrder.paymentMethod !== 'Cash on Delivery'
      ? 'Paid'
      : 'Pending');
  const refundStatus =
    rawOrder.refundStatus ||
    (status === 'Refunded'
      ? 'Refunded'
      : status === 'Refund Processing'
      ? 'Refund Processing'
      : 'None');

  let trackingHistory = Array.isArray(rawOrder.trackingHistory) && rawOrder.trackingHistory.length > 0
    ? rawOrder.trackingHistory
    : null;

  if (!trackingHistory) {
    const flowIdx = ORDER_STATUS_FLOW.indexOf(status);
    const baseDate = rawOrder.date || new Date().toISOString().slice(0, 10);
    if (flowIdx >= 0) {
      trackingHistory = ORDER_STATUS_FLOW.slice(0, flowIdx + 1).map((stage, i) => ({
        id: `hist-${rawOrder.id}-${i}`,
        status: stage,
        timestamp: `${baseDate} ${String(9 + i * 2).padStart(2, '0')}:15`,
        actor: i === 0 ? 'System' : 'Operations Team',
        note:
          stage === 'Order Placed'
            ? 'Order received and queued for verification.'
            : stage === 'Order Confirmed'
            ? 'Stock & customer contact confirmed.'
            : stage === 'Processing'
            ? 'Device packed and warranty serial recorded.'
            : stage === 'Ready to Ship'
            ? `Label generated for ${courierProvider}.`
            : stage === 'Shipped'
            ? `Handed over to ${courierProvider} (${trackingNumber}).`
            : stage === 'Out for Delivery'
            ? 'Rider assigned for last-mile delivery.'
            : 'Delivered and signed by recipient.',
      }));
    } else {
      trackingHistory = [
        {
          id: `hist-${rawOrder.id}-0`,
          status: 'Order Placed',
          timestamp: `${baseDate} 10:00`,
          actor: 'System',
          note: 'Order received.',
        },
        {
          id: `hist-${rawOrder.id}-1`,
          status,
          timestamp: `${baseDate} 16:30`,
          actor: 'Admin',
          note: rawOrder.trackingNote || `Order marked as ${status}.`,
        },
      ];
    }
  }

  const normalized = {
    ...rawOrder,
    status,
    shipmentStatus: rawOrder.shipmentStatus || status,
    trackingNumber,
    courierProvider,
    estimatedDelivery,
    paymentStatus,
    refundStatus,
    refundAmount: Number(rawOrder.refundAmount || 0),
    deliveryFee: Number(rawOrder.deliveryFee || 0),
    discount: Number(rawOrder.discount || 0),
    internalNotes: Array.isArray(rawOrder.internalNotes) ? rawOrder.internalNotes : [],
    trackingHistory,
  };

  normalized.trackingSteps = buildOrderTimeline(normalized).map((step) => ({
    label: step.label,
    date: step.date,
    done: step.done,
    active: step.active,
    note: step.note,
  }));

  return normalized;
}

export function applyOrderTrackingUpdate(order, patch = {}, actor = 'Admin') {
  const nextStatus = patch.status ? canonicalStatus(patch.status) : canonicalStatus(order.status);
  const nowLabel = formatShortTimestamp();
  const statusChanged = nextStatus !== canonicalStatus(order.status);
  const noteText = (patch.trackingNote || '').trim();

  const shouldLogEvent = statusChanged || Boolean(noteText) || Boolean(patch.courierProvider && patch.courierProvider !== order.courierProvider) || Boolean(patch.trackingNumber && patch.trackingNumber !== order.trackingNumber);

  const nextHistory = shouldLogEvent
    ? [
        ...(order.trackingHistory || []),
        {
          id: `hist-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          status: nextStatus,
          timestamp: nowLabel,
          actor,
          note:
            noteText ||
            (statusChanged
              ? `Status updated from ${order.status} to ${nextStatus}.`
              : `Shipment updated (${patch.courierProvider || order.courierProvider} · ${patch.trackingNumber || order.trackingNumber}).`),
        },
      ]
    : order.trackingHistory || [];

  const merged = {
    ...order,
    ...patch,
    status: nextStatus,
    shipmentStatus: patch.shipmentStatus ? canonicalStatus(patch.shipmentStatus) : nextStatus,
    trackingHistory: nextHistory,
    updatedAt: new Date().toISOString(),
  };

  return normalizeOrder(merged);
}

export const orderService = {
  getAllOrders() {
    const saved = readStorage(ORDERS_KEY, null);
    const baseList = Array.isArray(saved) ? saved : [];
    return baseList.map(normalizeOrder);
  },

  saveOrders(list) {
    writeStorage(ORDERS_KEY, list);
    return list;
  },

  validateCoupon(code, coupons = []) {
    const normalized = (code || '').trim().toUpperCase();
    return (
      coupons.find(
        (c) =>
          c.code.toUpperCase() === normalized &&
          c.status === 'Active' &&
          (!c.expiresAt || c.expiresAt >= new Date().toISOString().slice(0, 10)) &&
          (!c.usageLimit || (c.usage || 0) < c.usageLimit)
      ) || null
    );
  },

  createCustomerOrder(payload, currentOrders) {
    const id = `TV-2026-${Math.floor(1050 + Math.random() * 8900)}`;
    const today = new Date().toISOString().slice(0, 10);
    const order = normalizeOrder({
      id,
      type: 'customer',
      date: today,
      status: 'Order Placed',
      paymentStatus: payload.paymentMethod === 'Cash on Delivery' ? 'Pending' : 'Paid',
      ...payload,
      trackingHistory: [
        {
          id: `hist-${id}-0`,
          status: 'Order Placed',
          timestamp: formatShortTimestamp(),
          actor: 'Customer',
          note: 'Order submitted via TechVault storefront checkout.',
        },
      ],
    });
    const next = [order, ...currentOrders];
    this.saveOrders(next);
    return { order, orders: next };
  },
};
