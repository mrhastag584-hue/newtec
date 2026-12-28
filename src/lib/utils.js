export function formatBDT(amount) {
  const numeric = Number(amount || 0);
  return `৳${numeric.toLocaleString('en-IN')}`;
}

export function getColorHex(colorName = '') {
  const lower = colorName.toLowerCase();
  if (lower.includes('natural titanium') || lower.includes('titanium gray') || lower.includes('gray') || lower.includes('grey') || lower.includes('hazel')) return '#8f8d88';
  if (lower.includes('desert') || lower.includes('gold') || lower.includes('brass')) return '#c2a67d';
  if (lower.includes('starlight') || lower.includes('cream') || lower.includes('porcelain') || lower.includes('warm white')) return '#ebe6db';
  if (lower.includes('silver') || lower.includes('platinum') || lower.includes('white') || lower.includes('arctic')) return '#e2e8f0';
  if (lower.includes('blue') || lower.includes('navy') || lower.includes('sky') || lower.includes('icy') || lower.includes('slate')) return '#2563eb';
  if (lower.includes('midnight') || lower.includes('black') || lower.includes('obsidian') || lower.includes('graphite') || lower.includes('carbon') || lower.includes('charcoal')) return '#1e293b';
  if (lower.includes('emerald') || lower.includes('green') || lower.includes('olive') || lower.includes('mint')) return '#2f6f5e';
  if (lower.includes('orange') || lower.includes('mars') || lower.includes('clay')) return '#c25934';
  if (lower.includes('pink') || lower.includes('rose') || lower.includes('peony')) return '#d69ca5';
  if (lower.includes('purple') || lower.includes('lavender') || lower.includes('iris')) return '#7c6fa5';
  if (lower.includes('yellow')) return '#d6b44c';
  return '#64748b';
}

export function calculateResellerMetrics(items = []) {
  return items.reduce(
    (acc, item) => {
      const qty = Number(item.quantity || 1);
      const cost = Number(item.resellerPrice || 0) * qty;
      const sell = Number(item.sellingPrice ?? item.price ?? 0) * qty;
      acc.totalCost += cost;
      acc.totalSell += sell;
      acc.totalProfit += sell - cost;
      return acc;
    },
    { totalCost: 0, totalSell: 0, totalProfit: 0 }
  );
}

export function getStatusStyles(status = '') {
  switch (status) {
    case 'Delivered':
    case 'Order Confirmed':
    case 'Paid':
    case 'Verified':
    case 'Active':
    case 'Approved':
    case 'Published':
    case 'Completed':
    case 'Success':
    case 'Resolved':
      return 'text-emerald-700 bg-emerald-50 dark:text-emerald-300 dark:bg-emerald-950/60';
    case 'Shipped':
    case 'Out for Delivery':
    case 'Ready to Ship':
    case 'Processing':
    case 'Order Placed':
    case 'In Progress':
      return 'text-blue-700 bg-blue-50 dark:text-sky-300 dark:bg-sky-950/60';
    case 'Pending':
    case 'Pending Review':
    case 'Refund Processing':
    case 'Open':
    case 'Hidden':
    case 'Inactive':
      return 'text-amber-700 bg-amber-50 dark:text-amber-300 dark:bg-amber-950/60';
    case 'Cancelled':
    case 'Suspended':
    case 'Failed':
    case 'Failed Delivery':
    case 'Returned':
    case 'Rejected':
    case 'Refunded':
    case 'Reported':
    case 'Deactivated':
      return 'text-rose-700 bg-rose-50 dark:text-rose-300 dark:bg-rose-950/60';
    default:
      return 'text-slate-700 bg-slate-100 dark:text-slate-300 dark:bg-slate-800';
  }
}

export function isWhatsAppConfigured(rawNumber = '') {
  const cleaned = String(rawNumber || '').trim();
  if (!cleaned || cleaned === 'WHATSAPP_PHONE_NUMBER') return false;
  return cleaned.replace(/[^0-9]/g, '').length >= 7;
}

export function buildWhatsAppUrl(rawNumber = 'WHATSAPP_PHONE_NUMBER', message = '') {
  const configured = isWhatsAppConfigured(rawNumber);
  const target = configured ? String(rawNumber).replace(/[^0-9]/g, '') : 'WHATSAPP_PHONE_NUMBER';
  const query = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${target}${query}`;
}

export function readStorage(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

export function writeStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota errors in restricted sandboxes
  }
}
