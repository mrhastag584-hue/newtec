import { calculateResellerMetrics, readStorage, writeStorage } from './utils.js';
import { normalizeOrder, formatShortTimestamp } from './orderService.js';

const TXN_KEY = 'techvault_reseller_txns_v1';

export const resellerService = {
  getTransactions() {
    const saved = readStorage(TXN_KEY, null);
    return Array.isArray(saved) ? saved : [];
  },

  saveTransactions(list) {
    writeStorage(TXN_KEY, list);
    return list;
  },

  /**
   * Centralized reseller margin calculation.
   * Ensures catalog, order builder, and admin views use identical numbers.
   */
  getProductMargin(product, customSellingPrice) {
    const retailPrice = Number(product.price || 0);
    const resellerPrice = Number(product.resellerPrice || Math.round(retailPrice * 0.9));
    const sellingPrice = Number(customSellingPrice ?? retailPrice);
    const profit = sellingPrice - resellerPrice;
    const marginPercent = sellingPrice > 0 ? Math.round((profit / sellingPrice) * 1000) / 10 : 0;
    return { retailPrice, resellerPrice, sellingPrice, profit, marginPercent };
  },

  summarizeResellerOrders(resellerOrders = [], transactions = [], wallet = null) {
    const orderSales = resellerOrders.reduce((sum, o) => sum + Number(o.sellingPriceTotal || o.total || 0), 0);
    if (wallet) {
      return {
        totalOrders: Number(wallet.totalOrders ?? resellerOrders.length),
        totalSales: Number(wallet.totalSales ?? orderSales),
        totalEarnings: Number(wallet.totalEarnings || 0),
        paidEarnings: Number(wallet.withdrawnTotal || 0),
        pendingEarnings: Number(wallet.pendingEarnings || 0),
        reservedBalance: Number(wallet.reservedBalance || 0),
        withdrawalHoldBalance: Number(wallet.withdrawalHoldBalance || 0),
        availableBalance: Number(wallet.availableBalance || 0),
      };
    }

    const earningTxns = transactions.filter(
      (t) =>
        t.type !== 'withdrawal_reserve' &&
        t.type !== 'withdrawal_release' &&
        t.type !== 'payout'
    );
    const payoutOnlyTxns = transactions.filter(
      (t) => t.type === 'payout' && ['Paid', 'Completed'].includes(t.status)
    );
    const paidEarnings = payoutOnlyTxns.reduce((sum, t) => sum + Math.abs(Number(t.amount || 0)), 0);
    const settledEarnings = earningTxns
      .filter((t) => ['Paid', 'Completed'].includes(t.status))
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const pendingEarnings = earningTxns
      .filter((t) => t.status === 'Pending')
      .reduce((sum, t) => sum + Number(t.amount || 0), 0);

    return {
      totalOrders: resellerOrders.length,
      totalSales: orderSales,
      totalEarnings: settledEarnings + pendingEarnings,
      paidEarnings,
      pendingEarnings,
      reservedBalance: 0,
      withdrawalHoldBalance: 0,
      availableBalance: Math.max(0, settledEarnings - paidEarnings),
    };
  },

  buildResellerOrderPayload({ customerName, phone, address, paymentMethod, items, reseller }) {
    const metrics = calculateResellerMetrics(items);
    const id = `RS-2026-${Math.floor(890 + Math.random() * 900)}`;
    return normalizeOrder({
      id,
      type: 'reseller',
      resellerId: reseller?.id || '',
      resellerName: reseller?.name || 'Reseller',
      customerName,
      phone,
      address,
      date: new Date().toISOString().slice(0, 10),
      paymentMethod,
      deliveryMethod: 'Nationwide Insured Courier',
      status: 'Order Placed',
      resellerCostTotal: metrics.totalCost,
      sellingPriceTotal: metrics.totalSell,
      estimatedProfit: metrics.totalProfit,
      total: metrics.totalSell,
      items: items.map((item) => ({
        productId: item.id,
        name: item.name,
        variant: item.variant || item.storage?.[0] || 'Standard',
        quantity: item.quantity,
        resellerPrice: item.resellerPrice,
        unitPrice: item.sellingPrice,
      })),
      trackingHistory: [
        {
          id: `hist-${id}-0`,
          status: 'Order Placed',
          timestamp: formatShortTimestamp(),
          actor: reseller?.name || 'Reseller',
          note: 'Order created via Reseller Portal.',
        },
      ],
    });
  },
};
