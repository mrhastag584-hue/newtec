/* eslint-disable @typescript-eslint/no-explicit-any */

export function mapCategoryRow(row: any) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description || '',
    icon: row.icon || 'Package',
    tint: row.tint || 'bg-blue-50/80 text-[#0b63ce] border-blue-100',
    image: row.image_url || '',
    bannerImage: row.banner_image_url || '',
    bannerTitle: row.banner_title || row.name,
    bannerSubtitle: row.banner_subtitle || '',
    subcategories: Array.isArray(row.subcategories) ? row.subcategories : [],
    brands: Array.isArray(row.brands) ? row.brands : [],
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order ?? 0),
  };
}

export function mapBrandRow(row: any) {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline || '',
    origin: row.origin || 'Global',
    logoUrl: row.logo_url || '',
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order ?? 0),
  };
}

export interface MapProductOptions {
  includeResellerPrice?: boolean;
}

export function mapProductRow(row: any, options: MapProductOptions = {}) {
  const includeResellerPrice = options.includeResellerPrice === true;
  const price = Number(row.price || 0);
  const originalPrice = Number(row.original_price || price);
  const resellerPrice = Number(row.reseller_price || Math.round(price * 0.9));
  const discount =
    row.discount_percent !== undefined
      ? Number(row.discount_percent)
      : originalPrice > price
      ? Math.round(((originalPrice - price) / originalPrice) * 100)
      : 0;

  const rawImages = Array.isArray(row.product_images)
    ? [...row.product_images].sort((a: any, b: any) => {
        const primaryDiff = Number(Boolean(b?.is_primary)) - Number(Boolean(a?.is_primary));
        if (primaryDiff !== 0) return primaryDiff;
        return Number(a?.display_order ?? 0) - Number(b?.display_order ?? 0);
      })
    : [];

  const gallery = rawImages
    .filter((img: any) => img && typeof img.image_url === 'string' && img.image_url.trim() !== '')
    .map((img: any, idx: number) => ({
      id: img.id || `img-${idx}`,
      type: 'photo',
      src: img.image_url,
      url: img.image_url,
      label: img.alt_text || (idx === 0 ? 'Main View' : `View ${idx + 1}`),
      altText: img.alt_text || row.name || 'Product image',
      isPrimary: Boolean(img.is_primary ?? idx === 0),
      displayOrder: Number(img.display_order ?? idx),
      provider: img.provider || 'supabase',
      publicId: img.public_id || '',
    }));

  const primaryImage =
    row.image_url ||
    gallery.find((g) => g.isPrimary)?.src ||
    gallery[0]?.src ||
    '';

  const mapped: Record<string, any> = {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    brand: row.brand_name || row.brand || '',
    category: row.category_slug || row.category || '',
    subcategory: row.subcategory || '',
    description: row.description || '',
    price,
    originalPrice,
    discount,
    stock: Number(row.stock_quantity ?? row.stock ?? 0),
    rating: Number(row.rating ?? 4.8),
    reviewCount: Number(row.review_count ?? 0),
    badge: row.badge || '',
    visualType: row.visual_type || 'phone',
    image: primaryImage,
    ...(gallery.length > 0 ? { gallery } : {}),
    colors: Array.isArray(row.colors) ? row.colors : ['Black'],
    storage: Array.isArray(row.storage_options) ? row.storage_options : ['Standard'],
    specifications:
      row.specifications && typeof row.specifications === 'object' ? row.specifications : {},
    featured: Boolean(row.is_featured),
    trending: Boolean(row.is_trending),
    newArrival: Boolean(row.is_new_arrival),
    bestSelling: Boolean(row.is_best_selling),
    flashSale: Boolean(row.is_flash_sale),
    onlineExclusive: Boolean(row.online_exclusive),
    preOrder: Boolean(row.is_preorder),
    isActive: row.is_active !== false,
    productStatus: row.product_status || 'Active',
    updatedAt: row.updated_at || row.created_at || null,
  };

  if (includeResellerPrice) {
    mapped.resellerPrice = resellerPrice;
  }

  return mapped;
}

export interface MapOrderOptions {
  includeResellerFinancials?: boolean;
}

export function mapOrderRow(row: any, options: MapOrderOptions = {}) {
  const isResellerOrder = (row.order_type || 'customer') === 'reseller';
  const showResellerFinancials =
    options.includeResellerFinancials === true && isResellerOrder;

  const items = Array.isArray(row.order_items)
    ? row.order_items.map((item: any) => {
        const mappedItem: Record<string, any> = {
          id: item.id,
          productId: item.product_id,
          variantId: item.variant_id || null,
          name: item.product_name_snapshot,
          sku: item.product_sku_snapshot,
          variant: item.variant_snapshot || 'Standard',
          quantity: Number(item.quantity || 1),
          returnedQuantity: Number(item.returned_quantity || 0),
          unitPrice: Number(item.unit_price_snapshot || 0),
          lineTotal: Number(item.line_total || 0),
        };
        if (showResellerFinancials) {
          mappedItem.resellerPrice = Number(item.reseller_price_snapshot || 0);
        }
        return mappedItem;
      })
    : [];

  const trackingHistory = Array.isArray(row.order_tracking_events)
    ? [...row.order_tracking_events]
        .sort((a: any, b: any) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        .map((ev: any) => ({
          id: ev.id,
          status: ev.status,
          timestamp: ev.created_at ? new Date(ev.created_at).toISOString().replace('T', ' ').slice(0, 16) : '',
          actor: ev.actor || 'System',
          note: ev.note || '',
        }))
    : [];

  const mapped: Record<string, any> = {
    id: row.order_number || row.id,
    dbId: row.id,
    type: row.order_type || 'customer',
    customerId: row.user_id,
    resellerId: row.reseller_id,
    customerName: row.customer_name,
    email: row.customer_email || '',
    phone: row.customer_phone,
    address: row.shipping_address,
    date: row.created_at ? String(row.created_at).slice(0, 10) : new Date().toISOString().slice(0, 10),
    deliveryMethod: row.delivery_method || 'Express Dhaka Courier',
    courierProvider: row.courier_provider || 'Pathao Courier',
    trackingNumber: row.tracking_number,
    estimatedDelivery: row.estimated_delivery || '',
    paymentMethod: row.payment_method || 'Cash on Delivery',
    paymentStatus: row.payment_status || 'Pending',
    status: row.order_status || 'Order Placed',
    shipmentStatus: row.order_status || 'Order Placed',
    refundStatus: row.refund_status || 'None',
    refundAmount: Number(row.refund_amount || 0),
    subtotal: Number(row.subtotal || 0),
    discount: Number(row.discount_amount || 0),
    deliveryFee: Number(row.delivery_fee || 0),
    total: Number(row.total_amount || 0),
    internalNotes: Array.isArray(row.internal_notes) ? row.internal_notes : [],
    inventoryRestoredAt: row.inventory_restored_at || null,
    items,
    trackingHistory,
  };

  if (showResellerFinancials) {
    mapped.resellerCostTotal = Number(row.reseller_cost_total || 0);
    mapped.sellingPriceTotal = Number(row.subtotal || 0);
    mapped.estimatedProfit = Number(row.reseller_profit_total || 0);
  }

  return mapped;
}

export function mapWalletTransactionRow(row: any) {
  return {
    id: row.id,
    resellerId: row.reseller_id,
    referenceId: row.reference_id || '',
    type: row.transaction_type || '',
    amount: Number(row.amount || 0),
    status: row.status || '',
    description: row.description || '',
    createdAt: row.created_at || null,
  };
}

export function mapWithdrawalRow(row: any) {
  const reseller = row.reseller_profiles || null;
  const profile = reseller?.profiles || null;
  return {
    id: row.id,
    withdrawalCode: row.withdrawal_code || row.id,
    resellerId: row.reseller_id,
    resellerName: reseller?.business_name || profile?.full_name || '',
    resellerEmail: profile?.email || '',
    resellerCode: reseller?.reseller_code || '',
    amount: Number(row.amount || 0),
    payoutMethod: row.payout_method || 'bKash',
    payoutAccount: row.payout_account || '',
    status: row.status || 'requested',
    requestNote: row.request_note || '',
    adminNote: row.admin_note || '',
    paymentReference: row.payment_reference || '',
    requestedAt: row.requested_at || null,
    approvedAt: row.approved_at || null,
    rejectedAt: row.rejected_at || null,
    paidAt: row.paid_at || null,
    updatedAt: row.updated_at || row.requested_at || null,
  };
}

export function mapWithdrawalRequestRow(row: any) {
  const reseller = Array.isArray(row.reseller_profiles) ? row.reseller_profiles[0] : row.reseller_profiles || null;
  const profile = reseller ? (Array.isArray(reseller.profiles) ? reseller.profiles[0] : reseller.profiles || null) : null;
  return {
    id: row.id,
    withdrawalNumber: row.withdrawal_number || row.id,
    resellerId: row.reseller_id,
    userId: row.user_id,
    resellerName: profile?.full_name || reseller?.business_name || '',
    businessName: reseller?.business_name || profile?.full_name || '',
    resellerCode: reseller?.reseller_code || '',
    resellerEmail: profile?.email || '',
    resellerPhone: reseller?.phone || profile?.phone || '',
    amount: Number(row.amount || 0),
    status: row.status || 'Pending',
    payoutMethod: row.payout_method || 'bKash',
    payoutAccount: row.payout_account || '',
    note: row.note || '',
    paymentReference: row.payment_reference || '',
    adminNote: row.admin_note || '',
    rejectionReason: row.rejection_reason || '',
    processedBy: row.processed_by || null,
    processedAt: row.processed_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || row.created_at || null,
  };
}

export function mapResellerSaleRow(row: any) {
  const order = row.orders || null;
  const earningAmount = Number(row.earning_amount || 0);
  return {
    id: row.id,
    resellerId: row.reseller_id,
    orderId: row.order_id,
    orderNumber: order?.order_number || row.order_id,
    orderStatus: order?.order_status || '',
    paymentStatus: order?.payment_status || '',
    grossSale: Number(row.gross_sale || 0),
    wholesaleCost: Number(row.wholesale_cost || 0),
    earningAmount,
    saleStatus: row.sale_status || 'Pending',
    creditedAt: row.credited_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || row.created_at || null,
  };
}

export function mapInventoryTransactionRow(row: any) {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.products?.name || row.product_id,
    productSku: row.products?.sku || '',
    variantId: row.variant_id || null,
    variantSku: row.product_variants?.sku || '',
    variantLabel: [row.product_variants?.color, row.product_variants?.storage].filter(Boolean).join(' / ') || '',
    orderId: row.order_id || null,
    transactionType: row.transaction_type || 'manual_adjustment',
    previousStock: Number(row.previous_stock ?? 0),
    newStock: Number(row.new_stock ?? 0),
    adjustmentQuantity: Number(row.adjustment_quantity ?? 0),
    reason: row.reason || '',
    actorId: row.actor_id || null,
    actorName: row.actor_name || 'System',
    createdAt: row.created_at || null,
  };
}
