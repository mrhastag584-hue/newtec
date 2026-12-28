// server.ts
import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

// server/env.ts
import dotenv from "dotenv";
dotenv.config({ path: ".env.local" });
dotenv.config();
var serverEnv = {
  port: Number(process.env.PORT) || 3e3,
  nodeEnv: process.env.NODE_ENV || "development",
  isProd: process.env.NODE_ENV === "production",
  supabaseUrl: process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
  supabasePublishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "",
  // Server-only optional secret key for privileged bootstrap/maintenance scripts
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || "",
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || "",
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || "",
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || "",
  appUrl: process.env.APP_URL || ""
};
function hasSupabaseConfig() {
  return Boolean(serverEnv.supabaseUrl && serverEnv.supabasePublishableKey);
}
function hasCloudinaryConfig() {
  return Boolean(
    serverEnv.cloudinaryCloudName && serverEnv.cloudinaryApiKey && serverEnv.cloudinaryApiSecret
  );
}

// server/routes/public.ts
import { Router } from "express";

// server/supabase.ts
import { createClient } from "@supabase/supabase-js";
function createAnonClient() {
  if (!hasSupabaseConfig()) return null;
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}
function createUserClient(accessToken) {
  if (!hasSupabaseConfig() || !accessToken) return null;
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    }
  });
}
function isSchemaMissingError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return code === "42P01" || code === "42703" || code === "PGRST204" || code === "PGRST205" || msg.includes("could not find the table") || msg.includes("schema cache") || msg.includes("does not exist");
}
function isPermissionDeniedError(error) {
  if (!error) return false;
  const code = String(error.code || "");
  const msg = String(error.message || "").toLowerCase();
  return code === "42501" || msg.includes("permission denied");
}

// server/mappers.ts
function mapCategoryRow(row) {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description || "",
    icon: row.icon || "Package",
    tint: row.tint || "bg-blue-50/80 text-[#0b63ce] border-blue-100",
    image: row.image_url || "",
    bannerImage: row.banner_image_url || "",
    bannerTitle: row.banner_title || row.name,
    bannerSubtitle: row.banner_subtitle || "",
    subcategories: Array.isArray(row.subcategories) ? row.subcategories : [],
    brands: Array.isArray(row.brands) ? row.brands : [],
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order ?? 0)
  };
}
function mapBrandRow(row) {
  return {
    id: row.id,
    name: row.name,
    tagline: row.tagline || "",
    origin: row.origin || "Global",
    logoUrl: row.logo_url || "",
    isActive: row.is_active !== false,
    displayOrder: Number(row.display_order ?? 0)
  };
}
function mapProductRow(row) {
  const price = Number(row.price || 0);
  const originalPrice = Number(row.original_price || price);
  const resellerPrice = Number(row.reseller_price || Math.round(price * 0.9));
  const discount = row.discount_percent !== void 0 ? Number(row.discount_percent) : originalPrice > price ? Math.round((originalPrice - price) / originalPrice * 100) : 0;
  return {
    id: row.id,
    slug: row.slug,
    sku: row.sku,
    name: row.name,
    brand: row.brand_name || row.brand || "",
    category: row.category_slug || row.category || "",
    subcategory: row.subcategory || "",
    description: row.description || "",
    price,
    originalPrice,
    resellerPrice,
    discount,
    stock: Number(row.stock_quantity ?? row.stock ?? 0),
    rating: Number(row.rating ?? 4.8),
    reviewCount: Number(row.review_count ?? 0),
    badge: row.badge || "",
    visualType: row.visual_type || "phone",
    image: row.image_url || "",
    colors: Array.isArray(row.colors) ? row.colors : ["Black"],
    storage: Array.isArray(row.storage_options) ? row.storage_options : ["Standard"],
    specifications: row.specifications && typeof row.specifications === "object" ? row.specifications : {},
    featured: Boolean(row.is_featured),
    trending: Boolean(row.is_trending),
    newArrival: Boolean(row.is_new_arrival),
    bestSelling: Boolean(row.is_best_selling),
    flashSale: Boolean(row.is_flash_sale),
    onlineExclusive: Boolean(row.online_exclusive),
    preOrder: Boolean(row.is_preorder),
    isActive: row.is_active !== false,
    productStatus: row.product_status || "Active",
    updatedAt: row.updated_at || row.created_at || null
  };
}
function mapOrderRow(row) {
  const items = Array.isArray(row.order_items) ? row.order_items.map((item) => ({
    id: item.id,
    productId: item.product_id,
    variantId: item.variant_id || null,
    name: item.product_name_snapshot,
    sku: item.product_sku_snapshot,
    variant: item.variant_snapshot || "Standard",
    quantity: Number(item.quantity || 1),
    returnedQuantity: Number(item.returned_quantity || 0),
    unitPrice: Number(item.unit_price_snapshot || 0),
    resellerPrice: Number(item.reseller_price_snapshot || 0),
    lineTotal: Number(item.line_total || 0)
  })) : [];
  const trackingHistory = Array.isArray(row.order_tracking_events) ? [...row.order_tracking_events].sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()).map((ev) => ({
    id: ev.id,
    status: ev.status,
    timestamp: ev.created_at ? new Date(ev.created_at).toISOString().replace("T", " ").slice(0, 16) : "",
    actor: ev.actor || "System",
    note: ev.note || ""
  })) : [];
  return {
    id: row.order_number || row.id,
    dbId: row.id,
    type: row.order_type || "customer",
    customerId: row.user_id,
    resellerId: row.reseller_id,
    customerName: row.customer_name,
    email: row.customer_email || "",
    phone: row.customer_phone,
    address: row.shipping_address,
    date: row.created_at ? String(row.created_at).slice(0, 10) : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
    deliveryMethod: row.delivery_method || "Express Dhaka Courier",
    courierProvider: row.courier_provider || "Pathao Courier",
    trackingNumber: row.tracking_number,
    estimatedDelivery: row.estimated_delivery || "",
    paymentMethod: row.payment_method || "Cash on Delivery",
    paymentStatus: row.payment_status || "Pending",
    status: row.order_status || "Order Placed",
    shipmentStatus: row.order_status || "Order Placed",
    refundStatus: row.refund_status || "None",
    refundAmount: Number(row.refund_amount || 0),
    subtotal: Number(row.subtotal || 0),
    discount: Number(row.discount_amount || 0),
    deliveryFee: Number(row.delivery_fee || 0),
    total: Number(row.total_amount || 0),
    resellerCostTotal: Number(row.reseller_cost_total || 0),
    sellingPriceTotal: row.order_type === "reseller" ? Number(row.subtotal || 0) : 0,
    estimatedProfit: Number(row.reseller_profit_total || 0),
    internalNotes: Array.isArray(row.internal_notes) ? row.internal_notes : [],
    inventoryRestoredAt: row.inventory_restored_at || null,
    items,
    trackingHistory
  };
}
function mapWalletTransactionRow(row) {
  return {
    id: row.id,
    resellerId: row.reseller_id,
    referenceId: row.reference_id || "",
    type: row.transaction_type || "",
    amount: Number(row.amount || 0),
    status: row.status || "",
    description: row.description || "",
    createdAt: row.created_at || null
  };
}
function mapWithdrawalRequestRow(row) {
  const reseller = Array.isArray(row.reseller_profiles) ? row.reseller_profiles[0] : row.reseller_profiles || null;
  const profile = reseller ? Array.isArray(reseller.profiles) ? reseller.profiles[0] : reseller.profiles || null : null;
  return {
    id: row.id,
    withdrawalNumber: row.withdrawal_number || row.id,
    resellerId: row.reseller_id,
    userId: row.user_id,
    resellerName: profile?.full_name || reseller?.business_name || "",
    businessName: reseller?.business_name || profile?.full_name || "",
    resellerCode: reseller?.reseller_code || "",
    resellerEmail: profile?.email || "",
    resellerPhone: reseller?.phone || profile?.phone || "",
    amount: Number(row.amount || 0),
    status: row.status || "Pending",
    payoutMethod: row.payout_method || "bKash",
    payoutAccount: row.payout_account || "",
    note: row.note || "",
    paymentReference: row.payment_reference || "",
    adminNote: row.admin_note || "",
    rejectionReason: row.rejection_reason || "",
    processedBy: row.processed_by || null,
    processedAt: row.processed_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || row.created_at || null
  };
}
function mapResellerSaleRow(row) {
  const order = row.orders || null;
  const earningAmount = Number(row.earning_amount || 0);
  return {
    id: row.id,
    resellerId: row.reseller_id,
    orderId: row.order_id,
    orderNumber: order?.order_number || row.order_id,
    orderStatus: order?.order_status || "",
    paymentStatus: order?.payment_status || "",
    grossSale: Number(row.gross_sale || 0),
    wholesaleCost: Number(row.wholesale_cost || 0),
    earningAmount,
    saleStatus: row.sale_status || "Pending",
    creditedAt: row.credited_at || null,
    createdAt: row.created_at || null,
    updatedAt: row.updated_at || row.created_at || null
  };
}
function mapInventoryTransactionRow(row) {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.products?.name || row.product_id,
    productSku: row.products?.sku || "",
    variantId: row.variant_id || null,
    variantSku: row.product_variants?.sku || "",
    variantLabel: [row.product_variants?.color, row.product_variants?.storage].filter(Boolean).join(" / ") || "",
    orderId: row.order_id || null,
    transactionType: row.transaction_type || "manual_adjustment",
    previousStock: Number(row.previous_stock ?? 0),
    newStock: Number(row.new_stock ?? 0),
    adjustmentQuantity: Number(row.adjustment_quantity ?? 0),
    reason: row.reason || "",
    actorId: row.actor_id || null,
    actorName: row.actor_name || "System",
    createdAt: row.created_at || null
  };
}

// server/routes/public.ts
var publicRouter = Router();
publicRouter.get("/health", async (_req, res) => {
  if (!hasSupabaseConfig()) {
    return res.json({
      ok: true,
      mode: "demo-fallback",
      supabaseConfigured: false,
      schemaReady: false
    });
  }
  const supabase = createAnonClient();
  if (!supabase) {
    return res.json({
      ok: true,
      mode: "demo-fallback",
      supabaseConfigured: false,
      schemaReady: false
    });
  }
  const { error } = await supabase.from("categories").select("id").limit(1);
  if (error) {
    const schemaMissing = isSchemaMissingError(error);
    return res.json({
      ok: true,
      mode: schemaMissing ? "migration-required" : "degraded",
      supabaseConfigured: true,
      schemaReady: false,
      message: schemaMissing ? "Connected to Supabase. Run SQL migrations in supabase/migrations/ to activate live PostgreSQL tables." : "Supabase responded with an error while checking schema readiness."
    });
  }
  return res.json({
    ok: true,
    mode: "supabase-live",
    supabaseConfigured: true,
    schemaReady: true
  });
});
publicRouter.get("/catalog", async (_req, res) => {
  const supabase = createAnonClient();
  if (!supabase) {
    return res.status(503).json({ ok: false, schemaReady: false, error: "Supabase not configured." });
  }
  const [catRes, brandRes, prodRes, bannerRes, settingsRes] = await Promise.all([
    supabase.from("categories").select("*").eq("is_active", true).order("display_order", { ascending: true }),
    supabase.from("brands").select("*").eq("is_active", true).order("display_order", { ascending: true }),
    supabase.from("products").select("*").eq("is_active", true).eq("product_status", "Active"),
    supabase.from("banners").select("*").eq("is_active", true).order("display_order", { ascending: true }),
    supabase.from("site_settings").select("key, value").eq("is_public", true)
  ]);
  const firstErr = catRes.error || brandRes.error || prodRes.error;
  if (firstErr) {
    if (isSchemaMissingError(firstErr)) {
      return res.status(503).json({
        ok: false,
        schemaReady: false,
        error: "Database schema not migrated yet."
      });
    }
    return res.status(500).json({ ok: false, error: "Failed to load catalog." });
  }
  const categories = (catRes.data || []).map(mapCategoryRow);
  const activeCatSet = new Set(categories.map((c) => c.slug));
  const brands = (brandRes.data || []).map(mapBrandRow);
  const activeBrandSet = new Set(brands.map((b) => b.name.toLowerCase()));
  const products = (prodRes.data || []).map(mapProductRow).filter(
    (p) => p.isActive && activeCatSet.has(p.category) && activeBrandSet.has(p.brand.toLowerCase())
  );
  const settingsMap = {};
  for (const row of settingsRes.data || []) {
    settingsMap[row.key] = row.value;
  }
  return res.json({
    ok: true,
    schemaReady: true,
    categories,
    brands,
    products,
    banners: bannerRes.data || [],
    settings: settingsMap
  });
});
publicRouter.get("/categories", async (_req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: "Supabase not configured." });
  const { data, error } = await supabase.from("categories").select("*").eq("is_active", true).order("display_order", { ascending: true });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to load categories."
    });
  }
  return res.json({ ok: true, categories: (data || []).map(mapCategoryRow) });
});
publicRouter.get("/brands", async (_req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: "Supabase not configured." });
  const { data, error } = await supabase.from("brands").select("*").eq("is_active", true).order("display_order", { ascending: true });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to load brands."
    });
  }
  return res.json({ ok: true, brands: (data || []).map(mapBrandRow) });
});
publicRouter.get("/products", async (req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: "Supabase not configured." });
  const category = String(req.query.category || "").trim();
  const brand = String(req.query.brand || "").trim();
  const search = String(req.query.search || "").trim();
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 200);
  let query = supabase.from("products").select("*").eq("is_active", true).eq("product_status", "Active").limit(limit);
  if (category && category !== "all") query = query.eq("category_slug", category);
  if (brand) query = query.ilike("brand_name", brand);
  if (search) {
    const safeSearch = search.replace(/[%_,()]/g, "");
    if (safeSearch) {
      query = query.or(`name.ilike.%${safeSearch}%,brand_name.ilike.%${safeSearch}%,subcategory.ilike.%${safeSearch}%`);
    }
  }
  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to load products."
    });
  }
  return res.json({ ok: true, products: (data || []).map(mapProductRow) });
});
publicRouter.get("/products/:slug", async (req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: "Supabase not configured." });
  const slug = String(req.params.slug || "").trim();
  if (!slug || slug.length > 180) {
    return res.status(400).json({ ok: false, error: "Invalid product slug." });
  }
  const { data, error } = await supabase.from("products").select("*").eq("slug", slug).eq("is_active", true).maybeSingle();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: "Failed to load product."
    });
  }
  if (!data) return res.status(404).json({ ok: false, error: "Product not found." });
  const { data: reviews } = await supabase.from("reviews").select("id, customer_name, rating, title, comment, created_at").eq("product_id", data.id).eq("review_status", "Approved").order("created_at", { ascending: false }).limit(50);
  return res.json({
    ok: true,
    product: mapProductRow(data),
    reviews: reviews || []
  });
});

// server/routes/orders.ts
import crypto from "node:crypto";
import { Router as Router2 } from "express";

// server/auth.ts
function extractBearerToken(req) {
  const header = req.headers.authorization || "";
  if (!header.toLowerCase().startsWith("bearer ")) return "";
  return header.slice(7).trim();
}
function parseAuthoritativeRole(raw) {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (normalized === "admin" || normalized === "reseller" || normalized === "customer") {
    return normalized;
  }
  return null;
}
async function resolveAuthFromToken(token) {
  if (!token) return { ok: false, status: 401, error: "Authentication required." };
  const anon = createAnonClient();
  if (!anon) return { ok: false, status: 503, error: "Authentication service is not configured." };
  const { data: userData, error: userErr } = await anon.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { ok: false, status: 401, error: "Invalid or expired session." };
  }
  const userClient = createUserClient(token);
  if (!userClient) {
    return { ok: false, status: 503, error: "Authentication service is not configured." };
  }
  const { data: profile, error: profileErr } = await userClient.from("profiles").select("id, email, full_name, role, account_status").eq("id", userData.user.id).maybeSingle();
  if (profileErr) {
    console.warn("[auth] Failed to fetch profile for authenticated user:", profileErr.code || profileErr.message);
    return { ok: false, status: 500, error: "Failed to load user profile." };
  }
  if (!profile) {
    return { ok: false, status: 403, error: "User profile record not found." };
  }
  const role = parseAuthoritativeRole(profile.role);
  if (!role) {
    return { ok: false, status: 403, error: "Invalid or missing user role in profile." };
  }
  const accountStatus = typeof profile.account_status === "string" ? profile.account_status.trim() : "";
  if (!accountStatus) {
    return { ok: false, status: 403, error: "Invalid or missing account status in profile." };
  }
  let resellerId = null;
  let resellerStatus = null;
  if (role === "reseller" || role === "customer") {
    const { data: reseller } = await userClient.from("reseller_profiles").select("id, reseller_status").eq("user_id", userData.user.id).maybeSingle();
    if (reseller) {
      resellerId = reseller.id;
      resellerStatus = reseller.reseller_status;
    }
  }
  const rawMeta = userData.user.user_metadata || {};
  const safeStr = (val) => typeof val === "string" ? val.trim() : "";
  return {
    ok: true,
    auth: {
      userId: userData.user.id,
      email: userData.user.email || profile.email || "",
      role,
      accountStatus,
      fullName: profile.full_name || safeStr(rawMeta.full_name) || "User",
      resellerId,
      resellerStatus,
      userMetadata: {
        fullName: safeStr(rawMeta.full_name),
        businessName: safeStr(rawMeta.business_name),
        phone: safeStr(rawMeta.phone),
        division: safeStr(rawMeta.division),
        city: safeStr(rawMeta.city),
        address: safeStr(rawMeta.address)
      },
      accessToken: token,
      client: userClient
    }
  };
}
async function optionalAuth(req, _res, next) {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const result = await resolveAuthFromToken(token);
      if (result.ok && result.auth.accountStatus === "Active") {
        req.auth = result.auth;
      }
    }
  } catch {
  }
  return next();
}
async function requireAuth(req, res, next) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ ok: false, error: "Authentication required." });
    }
    const result = await resolveAuthFromToken(token);
    if (!result.ok) {
      return res.status(result.status).json({ ok: false, error: result.error });
    }
    if (result.auth.accountStatus !== "Active") {
      return res.status(403).json({
        ok: false,
        error: `Account is ${result.auth.accountStatus.toLowerCase()} and cannot access this resource.`
      });
    }
    req.auth = result.auth;
    return next();
  } catch {
    return res.status(401).json({ ok: false, error: "Unable to verify authentication." });
  }
}
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.auth) {
      return res.status(401).json({ ok: false, error: "Authentication required." });
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ ok: false, error: "Forbidden: insufficient permissions." });
    }
    return next();
  };
}
async function requireActiveReseller(req, res, next) {
  if (!req.auth) {
    return res.status(401).json({ ok: false, error: "Authentication required." });
  }
  if (req.auth.role !== "reseller") {
    return res.status(403).json({ ok: false, error: "Forbidden: reseller account required." });
  }
  const status = req.auth.resellerStatus;
  if (!req.auth.resellerId || status !== "Active" && status !== "Verified") {
    return res.status(403).json({ ok: false, error: "Approved active reseller account required." });
  }
  return next();
}

// server/validation.ts
import { z } from "zod";
var orderItemInputSchema = z.object({
  productId: z.string().min(1).max(120),
  variantId: z.string().uuid().optional().nullable(),
  quantity: z.coerce.number().int().min(1).max(100),
  variant: z.string().max(120).optional().default("Standard"),
  sellingPrice: z.coerce.number().min(0).max(5e7).optional()
});
var createOrderSchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160).optional().or(z.literal("")),
  phone: z.string().trim().min(6).max(32),
  address: z.string().trim().min(5).max(400),
  deliveryZoneId: z.string().trim().max(80).optional(),
  deliveryMethod: z.string().trim().min(2).max(120).default("Express Dhaka Courier"),
  paymentMethod: z.string().trim().min(2).max(80).default("Cash on Delivery"),
  couponCode: z.string().trim().max(40).optional().or(z.literal("")),
  idempotencyKey: z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/).optional(),
  items: z.array(orderItemInputSchema).min(1).max(50)
});
var resellerProductAssignSchema = z.object({
  isEnabled: z.boolean().optional().default(true),
  customWholesalePrice: z.coerce.number().min(0).max(5e7).nullable().optional()
});
var orderStatusValues = [
  "Order Placed",
  "Order Confirmed",
  "Processing",
  "Ready to Ship",
  "Shipped",
  "Out for Delivery",
  "Delivered",
  "Cancelled",
  "Failed Delivery",
  "Returned",
  "Refund Processing",
  "Refunded"
];
var updateOrderTrackingSchema = z.object({
  status: z.enum(orderStatusValues).optional(),
  courierProvider: z.string().trim().max(120).optional(),
  trackingNumber: z.string().trim().max(80).optional(),
  trackingNote: z.string().trim().max(500).optional(),
  paymentConfirmed: z.boolean().optional(),
  restoreInventory: z.boolean().optional()
});
var withdrawalRequestSchema = z.object({
  amount: z.coerce.number().positive().max(1e7),
  payoutMethod: z.string().trim().min(2).max(60).optional(),
  payoutAccount: z.string().trim().min(4).max(180).optional(),
  note: z.string().trim().max(300).optional().default(""),
  idempotencyKey: z.string().trim().min(8).max(128).regex(/^[A-Za-z0-9._:-]+$/).optional()
});
var withdrawalRequestCreateSchema = z.object({
  amount: z.coerce.number().refine(
    (v) => Number.isFinite(v) && v > 0 && v <= 1e7,
    { message: "Amount must be a finite number greater than 0 and at most 10,000,000." }
  ).refine(
    (v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6,
    { message: "Amount must have at most 2 decimal places." }
  ),
  payoutMethod: z.enum(["bKash", "Nagad", "Rocket"]),
  payoutAccount: z.string().trim().min(4, "Payout account must be at least 4 characters.").max(120),
  note: z.string().trim().max(400).optional().default(""),
  idempotencyKey: z.string().trim().min(8, "Valid idempotency key is required.").max(120).regex(/^[A-Za-z0-9._:-]+$/, "Invalid idempotency key format.")
});
var withdrawalReviewSchema = z.object({
  action: z.enum(["mark_paid", "reject"]),
  paymentReference: z.string().trim().max(140).optional().default(""),
  adminNote: z.string().trim().max(400).optional().default(""),
  rejectionReason: z.string().trim().max(400).optional().default("")
}).refine((val) => {
  if (val.action === "reject") {
    return val.rejectionReason.trim().length >= 3;
  }
  return true;
}, {
  message: "A rejection reason (at least 3 characters) is required when rejecting a withdrawal.",
  path: ["rejectionReason"]
});
var walletAdjustmentSchema = z.object({
  transactionType: z.enum(["bonus", "adjustment"]).default("adjustment"),
  referenceId: z.string().trim().min(3).max(120).optional(),
  amount: z.coerce.number().refine((v) => Number.isFinite(v) && v !== 0 && Math.abs(v) <= 1e7, {
    message: "Amount must be a finite non-zero number within limit."
  }),
  description: z.string().trim().max(300).optional(),
  reason: z.string().trim().max(300).optional(),
  idempotencyKey: z.string().trim().min(3).max(120).regex(/^[A-Za-z0-9._:-]+$/).optional()
}).refine((val) => {
  const text = (val.description || val.reason || "").trim();
  return text.length >= 3;
}, {
  message: "A description or reason (at least 3 characters) is required.",
  path: ["description"]
});
var walletConfigSchema = z.object({
  returnPeriodDays: z.coerce.number().int().min(0).max(365),
  minWithdrawalAmount: z.coerce.number().min(0).max(1e7),
  commissionSettlementMode: z.enum(["option_b_reserved"]).optional().default("option_b_reserved")
});
var inventoryConfigSchema = z.object({
  lowStockThreshold: z.coerce.number().int().min(1).max(1e4)
});
var inventoryAdjustSchema = z.object({
  productId: z.string().trim().min(1).max(120),
  variantId: z.string().uuid().optional().nullable(),
  newStock: z.coerce.number().int().min(0).max(1e6),
  reason: z.string().trim().min(3).max(300)
});
var variantSaveSchema = z.object({
  productId: z.string().trim().min(1).max(120),
  variantId: z.string().uuid().optional().nullable(),
  sku: z.string().trim().max(80).optional().nullable(),
  color: z.string().trim().max(60).optional().default(""),
  storage: z.string().trim().max(60).optional().default(""),
  priceOverride: z.coerce.number().min(0).max(5e7).optional().nullable(),
  resellerPriceOverride: z.coerce.number().min(0).max(5e7).optional().nullable(),
  stockQuantity: z.coerce.number().int().min(0).max(1e6).default(0),
  isActive: z.boolean().optional().default(true),
  reason: z.string().trim().max(300).optional().default("Variant created/updated by admin")
});
var partialReturnSchema = z.object({
  idempotencyKey: z.string().trim().min(6).max(128).regex(/^[A-Za-z0-9._:-]+$/).optional(),
  restoreInventory: z.boolean().optional().default(true),
  reason: z.string().trim().min(3).max(300),
  items: z.array(
    z.object({
      orderItemId: z.string().uuid().optional(),
      productId: z.string().trim().min(1).max(120).optional(),
      variantId: z.string().uuid().optional().nullable(),
      quantity: z.coerce.number().int().min(1).max(1e3)
    })
  ).min(1).max(50)
});
var productUpsertSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  name: z.string().trim().min(2).max(180),
  slug: z.string().trim().min(2).max(180).optional(),
  sku: z.string().trim().min(2).max(80).optional(),
  brand: z.string().trim().min(1).max(80),
  category: z.string().trim().min(1).max(80),
  subcategory: z.string().trim().max(100).optional().default(""),
  description: z.string().trim().max(4e3).optional().default(""),
  price: z.coerce.number().min(0).max(5e7),
  originalPrice: z.coerce.number().min(0).max(5e7).optional(),
  resellerPrice: z.coerce.number().min(0).max(5e7).optional(),
  stock: z.coerce.number().int().min(0).max(1e5).default(10),
  badge: z.string().trim().max(60).optional().default(""),
  visualType: z.string().trim().max(40).optional().default("phone"),
  image: z.string().trim().max(500).optional().default(""),
  colors: z.array(z.string().max(60)).max(20).optional(),
  storage: z.array(z.string().max(60)).max(20).optional(),
  specifications: z.record(z.string(), z.string()).optional(),
  isActive: z.boolean().optional().default(true),
  featured: z.boolean().optional(),
  trending: z.boolean().optional(),
  newArrival: z.boolean().optional(),
  bestSelling: z.boolean().optional(),
  flashSale: z.boolean().optional(),
  onlineExclusive: z.boolean().optional(),
  preOrder: z.boolean().optional()
});
var categoryPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  description: z.string().trim().max(600).optional(),
  icon: z.string().trim().max(60).optional(),
  image: z.string().trim().max(500).optional(),
  bannerImage: z.string().trim().max(500).optional(),
  bannerTitle: z.string().trim().max(120).optional(),
  bannerSubtitle: z.string().trim().max(260).optional(),
  isActive: z.boolean().optional(),
  displayOrder: z.coerce.number().int().min(0).max(999).optional()
});
var brandPatchSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  tagline: z.string().trim().max(200).optional(),
  origin: z.string().trim().max(80).optional(),
  logoUrl: z.string().trim().max(500).optional(),
  isActive: z.boolean().optional(),
  displayOrder: z.coerce.number().int().min(0).max(999).optional()
});
var reviewCreateSchema = z.object({
  productId: z.string().trim().min(1).max(120),
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().max(160).optional().default(""),
  comment: z.string().trim().min(4).max(2e3)
});
var supportTicketSchema = z.object({
  senderName: z.string().trim().min(2).max(120),
  senderEmail: z.string().trim().email().max(160).optional().or(z.literal("")),
  orderId: z.string().trim().max(60).optional().default(""),
  subject: z.string().trim().min(3).max(180),
  message: z.string().trim().min(5).max(3e3),
  priority: z.enum(["Low", "Normal", "High"]).optional().default("Normal")
});
var couponSchema = z.object({
  code: z.string().trim().min(2).max(40),
  discountType: z.enum(["fixed", "percent", "shipping"]),
  value: z.coerce.number().min(0).max(5e5),
  minSpend: z.coerce.number().min(0).max(5e6).default(0),
  maxDiscount: z.coerce.number().min(0).max(5e5).nullable().optional(),
  usageLimit: z.coerce.number().int().min(1).max(1e6).nullable().optional(),
  expiresAt: z.string().trim().max(32).nullable().optional(),
  status: z.enum(["Active", "Inactive", "Expired"]).default("Active")
});
var imageUploadSchema = z.object({
  dataUrl: z.string().min(32).max(75e5),
  folder: z.enum(["products", "hero", "logo", "banners", "general"]).optional().default("general")
});
var productImageAttachSchema = z.object({
  url: z.string().trim().min(5).max(1e3),
  altText: z.string().trim().max(200).optional().default(""),
  provider: z.enum(["local", "supabase", "cloudinary", "external"]).optional().default("supabase"),
  publicId: z.string().trim().max(300).optional().default(""),
  isPrimary: z.boolean().optional().default(false),
  mimeType: z.string().trim().max(60).optional().default(""),
  fileSize: z.coerce.number().int().min(0).max(1e7).optional().default(0)
});
var bannerUpsertSchema = z.object({
  id: z.string().trim().min(1).max(100).optional(),
  title: z.string().trim().min(1).max(160),
  imageUrl: z.string().trim().min(5).max(1e3),
  ctaLink: z.string().trim().max(300).optional().default("/shop"),
  backdrop: z.string().trim().max(120).optional().default("bg-slate-900"),
  theme: z.enum(["light", "dark"]).optional().default("dark"),
  placement: z.enum(["hero", "promo_duo", "announcement"]).optional().default("hero"),
  isActive: z.boolean().optional().default(true),
  displayOrder: z.coerce.number().int().min(0).max(999).optional().default(0)
});
function formatZodError(error) {
  return error.issues.map((issue) => `${issue.path.join(".") || "input"}: ${issue.message}`).slice(0, 3).join("; ");
}

// server/rateLimit.ts
var buckets = /* @__PURE__ */ new Map();
function createRateLimiter(options) {
  const { windowMs, max, name } = options;
  return (req, res, next) => {
    const forwarded = String(req.headers["x-forwarded-for"] || "").split(",")[0].trim();
    const ip = forwarded || req.ip || "unknown";
    const key = `${name}:${ip}`;
    const now = Date.now();
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      buckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    existing.count += 1;
    if (existing.count > max) {
      const retryAfter = Math.ceil((existing.resetAt - now) / 1e3);
      res.setHeader("Retry-After", String(Math.max(1, retryAfter)));
      return res.status(429).json({
        ok: false,
        error: "Too many requests. Please try again shortly."
      });
    }
    return next();
  };
}

// server/deliveryZone.ts
async function resolveDeliveryZoneId(client, requestedZoneId, deliveryMethod) {
  const { data: zones, error } = await client.from("delivery_zones").select("id, name, is_active").eq("is_active", true);
  if (error || !Array.isArray(zones) || zones.length === 0) {
    return requestedZoneId?.trim() || null;
  }
  if (requestedZoneId && requestedZoneId.trim()) {
    const exact = zones.find((z5) => String(z5.id).toLowerCase() === requestedZoneId.trim().toLowerCase());
    if (exact) return exact.id;
  }
  const label = String(deliveryMethod || "").trim().toLowerCase();
  if (label) {
    const exactName = zones.find((z5) => String(z5.name || "").trim().toLowerCase() === label);
    if (exactName) return exactName.id;
    if (label.includes("sub")) {
      const sub = zones.find((z5) => String(z5.id).toLowerCase().includes("sub") || String(z5.name || "").toLowerCase().includes("sub"));
      if (sub) return sub.id;
    } else if (label.includes("outside") || label.includes("nationwide") || label.includes("district")) {
      const out = zones.find((z5) => String(z5.id).toLowerCase().includes("outside") || String(z5.name || "").toLowerCase().includes("outside"));
      if (out) return out.id;
    } else if (label.includes("dhaka") || label.includes("express") || label.includes("same day")) {
      const dhaka = zones.find((z5) => String(z5.id).toLowerCase().includes("dhaka") || String(z5.name || "").toLowerCase().includes("dhaka"));
      if (dhaka) return dhaka.id;
    }
  }
  return zones[0].id;
}

// server/routes/orders.ts
var ordersRouter = Router2();
var orderLimiter = createRateLimiter({ windowMs: 6e4, max: 15, name: "orders" });
ordersRouter.post("/orders", orderLimiter, optionalAuth, async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const client = req.auth?.client || createAnonClient();
  if (!client) {
    return res.status(503).json({ ok: false, error: "Supabase not configured." });
  }
  const headerIdem = String(req.headers["idempotency-key"] || "").trim();
  const idempotencyKey = parsed.data.idempotencyKey || (headerIdem.length >= 8 && headerIdem.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(headerIdem) ? headerIdem : `ord-${crypto.randomUUID()}`);
  const deliveryZoneId = await resolveDeliveryZoneId(
    client,
    parsed.data.deliveryZoneId,
    parsed.data.deliveryMethod
  );
  if (!deliveryZoneId) {
    return res.status(400).json({ ok: false, error: "No active delivery zone found for the selected delivery method." });
  }
  const payload = {
    order_type: "customer",
    idempotency_key: idempotencyKey,
    delivery_zone_id: deliveryZoneId,
    customer_name: parsed.data.customerName,
    customer_email: parsed.data.email || req.auth?.email || "",
    customer_phone: parsed.data.phone,
    shipping_address: parsed.data.address,
    delivery_method: parsed.data.deliveryMethod,
    payment_method: parsed.data.paymentMethod,
    coupon_code: parsed.data.couponCode || "",
    items: parsed.data.items.map((item) => ({
      product_id: item.productId,
      ...item.variantId ? { variant_id: item.variantId } : {},
      quantity: item.quantity,
      variant: item.variant || "Standard"
    }))
  };
  const { data, error } = await client.rpc("create_order_atomic", { p_payload: payload });
  if (error) {
    if (isSchemaMissingError(error)) {
      return res.status(503).json({ ok: false, schemaReady: false, error: "Database schema not migrated yet." });
    }
    return res.status(400).json({ ok: false, error: error.message || "Order creation failed." });
  }
  return res.status(201).json({ ok: true, order: data });
});
ordersRouter.get("/orders", requireAuth, async (req, res) => {
  const auth = req.auth;
  let query = auth.client.from("orders").select("*, order_items(*), order_tracking_events(*)").order("created_at", { ascending: false }).limit(200);
  if (auth.role !== "admin") {
    query = query.eq("user_id", auth.userId);
  }
  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to fetch orders."
    });
  }
  return res.json({ ok: true, orders: (data || []).map(mapOrderRow) });
});
ordersRouter.get("/orders/:id", requireAuth, async (req, res) => {
  const auth = req.auth;
  const orderId = String(req.params.id || "").trim();
  if (!orderId) return res.status(400).json({ ok: false, error: "Invalid order id." });
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId);
  const { data, error } = await auth.client.from("orders").select("*, order_items(*), order_tracking_events(*)").eq(isUuid ? "id" : "order_number", orderId).maybeSingle();
  if (error) return res.status(500).json({ ok: false, error: "Failed to load order." });
  if (!data) return res.status(404).json({ ok: false, error: "Order not found." });
  const isOwner = data.user_id === auth.userId || auth.resellerId && data.reseller_id === auth.resellerId || auth.role === "admin";
  if (!isOwner) {
    return res.status(403).json({ ok: false, error: "Forbidden." });
  }
  return res.json({ ok: true, order: mapOrderRow(data) });
});
ordersRouter.post("/reviews", requireAuth, async (req, res) => {
  const parsed = reviewCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const { data, error } = await auth.client.from("reviews").insert({
    product_id: parsed.data.productId,
    user_id: auth.userId,
    customer_name: auth.fullName,
    rating: parsed.data.rating,
    title: parsed.data.title || "",
    comment: parsed.data.comment,
    review_status: "Pending"
  }).select("*").single();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to submit review."
    });
  }
  return res.status(201).json({ ok: true, review: data });
});
ordersRouter.post("/support", orderLimiter, optionalAuth, async (req, res) => {
  const parsed = supportTicketSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const client = req.auth?.client || createAnonClient();
  if (!client) return res.status(503).json({ ok: false, error: "Supabase not configured." });
  const ticketNumber = `CMP-${Math.floor(1e5 + Math.random() * 899999)}`;
  const { data, error } = await client.from("support_tickets").insert({
    ticket_number: ticketNumber,
    user_id: req.auth?.userId || null,
    source_role: req.auth?.role === "reseller" ? "reseller" : req.auth ? "customer" : "guest",
    sender_name: parsed.data.senderName,
    sender_email: parsed.data.senderEmail || req.auth?.email || "",
    order_number: parsed.data.orderId || "",
    subject: parsed.data.subject,
    message: parsed.data.message,
    priority: parsed.data.priority,
    status: "Open"
  }).select("*").single();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to create support ticket."
    });
  }
  return res.status(201).json({ ok: true, ticket: data });
});

// server/routes/profile.ts
import { Router as Router3 } from "express";
import { z as z2 } from "zod";

// server/upload.ts
import crypto2 from "node:crypto";
var ALLOWED_MIMES = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp"
};
var MAX_FILE_BYTES = 5 * 1024 * 1024;
var STORAGE_BUCKET = "techvault-media";
var ALLOWED_FOLDERS = /* @__PURE__ */ new Set(["products", "hero", "logo", "banners", "general"]);
function detectMimeByMagicBytes(buf) {
  if (buf.length < 12) return null;
  if (buf[0] === 255 && buf[1] === 216 && buf[2] === 255) return "image/jpeg";
  if (buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71 && buf[4] === 13 && buf[5] === 10 && buf[6] === 26 && buf[7] === 10) {
    return "image/png";
  }
  if (buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP") {
    return "image/webp";
  }
  return null;
}
function parseDataUrl(dataUrl) {
  const trimmed = String(dataUrl || "").trim();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    throw new Error("Invalid image format. Only JPG, JPEG, PNG, and WEBP images are allowed.");
  }
  const declaredMime = match[1].toLowerCase() === "image/jpg" ? "image/jpeg" : match[1].toLowerCase();
  const cleanB64 = match[2].replace(/\s+/g, "");
  const buffer = Buffer.from(cleanB64, "base64");
  if (!buffer.length) {
    throw new Error("Uploaded image file is empty.");
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error("Image exceeds maximum allowed size of 5 MB.");
  }
  const detectedMime = detectMimeByMagicBytes(buffer);
  if (!detectedMime || !(detectedMime in ALLOWED_MIMES)) {
    throw new Error("Uploaded file content does not match a valid JPG, PNG, or WEBP image.");
  }
  if (detectedMime !== declaredMime) {
    return { declaredMime: detectedMime, buffer };
  }
  return { declaredMime, buffer };
}
function sanitizeFolder(folder) {
  const normalized = String(folder || "general").toLowerCase().trim();
  return ALLOWED_FOLDERS.has(normalized) ? normalized : "general";
}
async function uploadToCloudinary(buffer, mimeType, folder) {
  const timestamp = Math.floor(Date.now() / 1e3);
  const fullFolder = `techvault/${folder}`;
  const paramsToSign = `folder=${fullFolder}&timestamp=${timestamp}${serverEnv.cloudinaryApiSecret}`;
  const signature = crypto2.createHash("sha1").update(paramsToSign).digest("hex");
  const form = new FormData();
  const b64 = `data:${mimeType};base64,${buffer.toString("base64")}`;
  form.append("file", b64);
  form.append("api_key", serverEnv.cloudinaryApiKey);
  form.append("timestamp", String(timestamp));
  form.append("folder", fullFolder);
  form.append("signature", signature);
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(serverEnv.cloudinaryCloudName)}/image/upload`,
    { method: "POST", body: form }
  );
  const data = await response.json();
  if (!response.ok || typeof data.secure_url !== "string") {
    const errMsg = typeof data.error?.message === "string" ? data.error.message : "Cloudinary upload failed.";
    throw new Error(errMsg);
  }
  return {
    url: data.secure_url,
    provider: "cloudinary",
    publicId: String(data.public_id || ""),
    mimeType,
    size: buffer.length,
    width: typeof data.width === "number" ? data.width : void 0,
    height: typeof data.height === "number" ? data.height : void 0
  };
}
async function uploadToSupabaseStorage(client, buffer, mimeType, folder) {
  const ext = ALLOWED_MIMES[mimeType] || "jpg";
  const uniqueName = `${Date.now()}-${crypto2.randomBytes(8).toString("hex")}.${ext}`;
  const storagePath = `${folder}/${uniqueName}`;
  const { error } = await client.storage.from(STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: mimeType,
    cacheControl: "31536000",
    upsert: false
  });
  if (error) {
    throw new Error(
      error.message.includes("Bucket not found") ? 'Storage bucket "techvault-media" not created yet. Run migration 005_part2_storage_and_enhancements.sql in Supabase SQL Editor.' : `Storage upload failed: ${error.message}`
    );
  }
  const { data: publicUrlData } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
  return {
    url: publicUrlData.publicUrl,
    provider: "supabase",
    publicId: storagePath,
    mimeType,
    size: buffer.length
  };
}
async function handleAdminImageUpload(client, dataUrl, folder) {
  const { declaredMime, buffer } = parseDataUrl(dataUrl);
  const safeFolder = sanitizeFolder(folder);
  if (hasCloudinaryConfig()) {
    return uploadToCloudinary(buffer, declaredMime, safeFolder);
  }
  return uploadToSupabaseStorage(client, buffer, declaredMime, safeFolder);
}
var PROFILE_BUCKET = "profile-media";
async function handleProfileImageUpload(client, userId, kind, dataUrl) {
  if (!userId || !/^[0-9a-f-]{8,}$/i.test(userId)) {
    throw new Error("Invalid user identifier.");
  }
  const safeKind = kind === "cover" ? "cover" : "avatar";
  const { declaredMime, buffer } = parseDataUrl(dataUrl);
  if (hasCloudinaryConfig()) {
    return uploadToCloudinary(buffer, declaredMime, `profiles/${userId}/${safeKind}`);
  }
  const ext = ALLOWED_MIMES[declaredMime] || "jpg";
  const uniqueName = `${Date.now()}-${crypto2.randomBytes(6).toString("hex")}.${ext}`;
  const storagePath = `${userId}/${safeKind}/${uniqueName}`;
  const { error } = await client.storage.from(PROFILE_BUCKET).upload(storagePath, buffer, {
    contentType: declaredMime,
    cacheControl: "31536000",
    upsert: false
  });
  if (error) {
    throw new Error(
      error.message.includes("Bucket not found") ? 'Storage bucket "profile-media" not created yet. Run migration 007_profile_media_and_isolation.sql in Supabase SQL Editor.' : `Profile image upload failed: ${error.message}`
    );
  }
  const { data: publicUrlData } = client.storage.from(PROFILE_BUCKET).getPublicUrl(storagePath);
  return {
    url: publicUrlData.publicUrl,
    provider: "supabase",
    publicId: storagePath,
    mimeType: declaredMime,
    size: buffer.length
  };
}
async function deleteProfileImageFromUrl(client, userId, currentUrl) {
  if (!currentUrl || !userId) return;
  try {
    const marker = `/storage/v1/object/public/${PROFILE_BUCKET}/`;
    const idx = currentUrl.indexOf(marker);
    if (idx === -1) return;
    const relPath = decodeURIComponent(currentUrl.slice(idx + marker.length).split("?")[0]);
    if (!relPath.startsWith(`${userId}/`)) return;
    await client.storage.from(PROFILE_BUCKET).remove([relPath]);
  } catch {
  }
}
async function deleteStoredImage(client, provider, publicId) {
  if (!publicId) return;
  try {
    if (provider === "supabase") {
      await client.storage.from(STORAGE_BUCKET).remove([publicId]);
    } else if (provider === "cloudinary" && hasCloudinaryConfig()) {
      const timestamp = Math.floor(Date.now() / 1e3);
      const signature = crypto2.createHash("sha1").update(`public_id=${publicId}&timestamp=${timestamp}${serverEnv.cloudinaryApiSecret}`).digest("hex");
      const form = new FormData();
      form.append("public_id", publicId);
      form.append("api_key", serverEnv.cloudinaryApiKey);
      form.append("timestamp", String(timestamp));
      form.append("signature", signature);
      await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(serverEnv.cloudinaryCloudName)}/image/destroy`,
        { method: "POST", body: form }
      );
    }
  } catch {
  }
}

// server/routes/profile.ts
var profileRouter = Router3();
profileRouter.use(requireAuth);
var addressSchema = z2.object({
  id: z2.string().max(120).optional(),
  label: z2.string().trim().min(1).max(60),
  recipient: z2.string().trim().max(120).optional(),
  phone: z2.string().trim().max(40).optional(),
  line1: z2.string().trim().min(1).max(300),
  city: z2.string().trim().max(80).optional(),
  area: z2.string().trim().max(80).optional(),
  isDefault: z2.boolean().optional()
});
var updateOwnProfileSchema = z2.object({
  name: z2.string().trim().min(1).max(120).optional(),
  fullName: z2.string().trim().min(1).max(120).optional(),
  phone: z2.string().trim().max(40).optional(),
  city: z2.string().trim().max(80).optional(),
  address: z2.string().trim().max(400).optional(),
  savedAddresses: z2.array(addressSchema).max(20).optional(),
  businessName: z2.string().trim().max(150).optional(),
  bankAccount: z2.string().trim().max(180).optional()
});
var uploadMediaSchema = z2.object({
  kind: z2.enum(["avatar", "cover"]),
  dataUrl: z2.string().min(20)
});
function formatProfile(profileRow, resellerRow) {
  return {
    id: profileRow.id,
    email: profileRow.email,
    name: profileRow.full_name || "",
    phone: profileRow.phone || "",
    city: profileRow.city || "Dhaka",
    address: profileRow.address || "",
    avatarUrl: profileRow.avatar_url || "",
    coverUrl: profileRow.cover_url || "",
    role: profileRow.role,
    status: profileRow.account_status || "",
    savedAddresses: Array.isArray(profileRow.saved_addresses) ? profileRow.saved_addresses : [],
    joinedDate: String(profileRow.created_at || "").slice(0, 10),
    businessName: resellerRow?.business_name || void 0,
    bankAccount: resellerRow?.payout_account || void 0,
    resellerCode: resellerRow?.reseller_code || void 0,
    resellerStatus: resellerRow?.reseller_status || void 0
  };
}
profileRouter.get("/", async (req, res) => {
  const auth = req.auth;
  const { data: profileRow, error } = await auth.client.from("profiles").select("id, email, full_name, phone, city, address, avatar_url, cover_url, role, account_status, saved_addresses, created_at").eq("id", auth.userId).maybeSingle();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to load profile."
    });
  }
  if (!profileRow) {
    return res.status(404).json({ ok: false, error: "Profile not found." });
  }
  let resellerRow = null;
  if (auth.role === "reseller") {
    const { data } = await auth.client.from("reseller_profiles").select("id, business_name, payout_account, reseller_code, reseller_status").eq("user_id", auth.userId).maybeSingle();
    resellerRow = data || null;
  }
  return res.json({ ok: true, profile: formatProfile(profileRow, resellerRow) });
});
profileRouter.patch("/", async (req, res) => {
  const parsed = updateOwnProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const updates = {};
  const nextName = parsed.data.name ?? parsed.data.fullName;
  if (nextName !== void 0) updates.full_name = nextName;
  if (parsed.data.phone !== void 0) updates.phone = parsed.data.phone;
  if (parsed.data.city !== void 0) updates.city = parsed.data.city;
  if (parsed.data.address !== void 0) updates.address = parsed.data.address;
  if (parsed.data.savedAddresses !== void 0) updates.saved_addresses = parsed.data.savedAddresses;
  let profileRow = null;
  if (Object.keys(updates).length > 0) {
    const { data, error } = await auth.client.from("profiles").update(updates).eq("id", auth.userId).select("id, email, full_name, phone, city, address, avatar_url, cover_url, role, account_status, saved_addresses, created_at").single();
    if (error) {
      return res.status(isSchemaMissingError(error) ? 503 : 400).json({
        ok: false,
        error: isSchemaMissingError(error) ? "Database schema not migrated yet." : error.message
      });
    }
    profileRow = data;
  } else {
    const { data, error } = await auth.client.from("profiles").select("id, email, full_name, phone, city, address, avatar_url, cover_url, role, account_status, saved_addresses, created_at").eq("id", auth.userId).single();
    if (error) return res.status(400).json({ ok: false, error: error.message });
    profileRow = data;
  }
  let resellerRow = null;
  if (auth.role === "reseller") {
    const resellerUpdates = {};
    if (parsed.data.businessName !== void 0) resellerUpdates.business_name = parsed.data.businessName;
    if (parsed.data.bankAccount !== void 0) resellerUpdates.payout_account = parsed.data.bankAccount;
    if (Object.keys(resellerUpdates).length > 0) {
      const { data, error } = await auth.client.from("reseller_profiles").update(resellerUpdates).eq("user_id", auth.userId).select("id, business_name, payout_account, reseller_code, reseller_status").maybeSingle();
      if (!error) resellerRow = data || null;
    } else {
      const { data } = await auth.client.from("reseller_profiles").select("id, business_name, payout_account, reseller_code, reseller_status").eq("user_id", auth.userId).maybeSingle();
      resellerRow = data || null;
    }
  }
  return res.json({ ok: true, profile: formatProfile(profileRow, resellerRow) });
});
profileRouter.post("/media", async (req, res) => {
  const parsed = uploadMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const { kind, dataUrl } = parsed.data;
  const column = kind === "cover" ? "cover_url" : "avatar_url";
  try {
    const { data: existing } = await auth.client.from("profiles").select(column).eq("id", auth.userId).maybeSingle();
    const prevUrl = String(existing?.[column] || "");
    const uploaded = await handleProfileImageUpload(auth.client, auth.userId, kind, dataUrl);
    const { error: updateErr } = await auth.client.from("profiles").update({ [column]: uploaded.url }).eq("id", auth.userId);
    if (updateErr) {
      await deleteProfileImageFromUrl(auth.client, auth.userId, uploaded.url);
      return res.status(isSchemaMissingError(updateErr) ? 503 : 400).json({
        ok: false,
        error: updateErr.message.includes("cover_url") ? 'Column "cover_url" not created yet. Run migration 007_profile_media_and_isolation.sql in Supabase SQL Editor.' : updateErr.message
      });
    }
    if (prevUrl && prevUrl !== uploaded.url) {
      await deleteProfileImageFromUrl(auth.client, auth.userId, prevUrl);
    }
    return res.status(201).json({
      ok: true,
      kind,
      url: uploaded.url,
      provider: uploaded.provider,
      publicId: uploaded.publicId
    });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : "Failed to upload profile media."
    });
  }
});
profileRouter.delete("/media/:kind", async (req, res) => {
  const kind = req.params.kind === "cover" ? "cover" : req.params.kind === "avatar" ? "avatar" : null;
  if (!kind) {
    return res.status(400).json({ ok: false, error: "Media kind must be avatar or cover." });
  }
  const auth = req.auth;
  const column = kind === "cover" ? "cover_url" : "avatar_url";
  const { data: existing } = await auth.client.from("profiles").select(column).eq("id", auth.userId).maybeSingle();
  const prevUrl = String(existing?.[column] || "");
  const { error } = await auth.client.from("profiles").update({ [column]: "" }).eq("id", auth.userId);
  if (error) {
    return res.status(400).json({ ok: false, error: error.message });
  }
  if (prevUrl) {
    await deleteProfileImageFromUrl(auth.client, auth.userId, prevUrl);
  }
  return res.json({ ok: true, kind, url: "" });
});

// server/routes/cart.ts
import { Router as Router4 } from "express";
import { z as z3 } from "zod";
var cartRouter = Router4();
cartRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  next();
});
var addCartItemSchema = z3.object({
  productId: z3.string().trim().min(1).max(160),
  color: z3.string().trim().max(80).optional(),
  storage: z3.string().trim().max(80).optional(),
  quantity: z3.number().int().min(1).max(999).default(1)
});
var updateCartQtySchema = z3.object({
  quantity: z3.number().int().min(0).max(999)
});
function buildVariantKey(productId, color, storage) {
  return `${productId}__${color || "Standard"}__${storage || ""}`;
}
function mapJoinedCartRow(row) {
  const product = row.products || {};
  const color = String(row.selected_color || "Standard");
  const storage = String(row.selected_storage || "");
  const productId = String(row.product_id || "");
  return {
    cartItemId: String(row.id || ""),
    variantKey: String(row.variant_key || buildVariantKey(productId, color, storage)),
    id: productId,
    slug: String(product.slug || productId),
    name: String(product.name || "Product"),
    brand: String(product.brand_name || product.brand || ""),
    category: String(product.category_slug || ""),
    image: String(product.image_url || ""),
    price: Number(product.price || 0),
    originalPrice: Number(product.original_price || product.price || 0),
    resellerPrice: Number(product.reseller_price || 0),
    stock: Number(product.stock_quantity ?? product.stock ?? 0),
    color,
    storage,
    quantity: Number(row.quantity || 1),
    isActive: product.is_active !== false
  };
}
cartRouter.get("/", async (req, res) => {
  const auth = req.auth;
  const { data, error } = await auth.client.from("cart_items").select(
    "id, user_id, product_id, variant_key, selected_color, selected_storage, quantity, created_at, updated_at, products(id, slug, name, brand_name, category_slug, image_url, price, original_price, reseller_price, stock_quantity, is_active)"
  ).eq("user_id", auth.userId).order("created_at", { ascending: true });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Cart table not migrated yet. Run migration 008_cart_isolation_and_reseller_applications.sql." : "Failed to load cart."
    });
  }
  return res.json({
    ok: true,
    userId: auth.userId,
    items: (data || []).map((row) => mapJoinedCartRow(row))
  });
});
cartRouter.post("/", async (req, res) => {
  const parsed = addCartItemSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const color = parsed.data.color || "Standard";
  const storage = parsed.data.storage || "";
  const variantKey = buildVariantKey(parsed.data.productId, color, storage);
  const { data: existing } = await auth.client.from("cart_items").select("id, quantity").eq("user_id", auth.userId).eq("product_id", parsed.data.productId).eq("variant_key", variantKey).maybeSingle();
  if (existing) {
    const nextQty = Math.min(Number(existing.quantity || 0) + parsed.data.quantity, 999);
    const { data: data2, error: error2 } = await auth.client.from("cart_items").update({ quantity: nextQty }).eq("id", existing.id).eq("user_id", auth.userId).select(
      "id, user_id, product_id, variant_key, selected_color, selected_storage, quantity, products(id, slug, name, brand_name, category_slug, image_url, price, original_price, reseller_price, stock_quantity, is_active)"
    ).single();
    if (error2) {
      return res.status(isSchemaMissingError(error2) ? 503 : 400).json({
        ok: false,
        error: error2.message || "Failed to update cart item."
      });
    }
    return res.json({ ok: true, item: mapJoinedCartRow(data2) });
  }
  const { data, error } = await auth.client.from("cart_items").insert({
    user_id: auth.userId,
    product_id: parsed.data.productId,
    variant_key: variantKey,
    selected_color: color,
    selected_storage: storage,
    quantity: parsed.data.quantity
  }).select(
    "id, user_id, product_id, variant_key, selected_color, selected_storage, quantity, products(id, slug, name, brand_name, category_slug, image_url, price, original_price, reseller_price, stock_quantity, is_active)"
  ).single();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Cart table not migrated yet. Run migration 008." : error.message || "Failed to add item to cart."
    });
  }
  return res.status(201).json({ ok: true, item: mapJoinedCartRow(data) });
});
cartRouter.patch("/:variantKey", async (req, res) => {
  const parsed = updateCartQtySchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const variantKey = decodeURIComponent(String(req.params.variantKey || "").trim());
  if (!variantKey) {
    return res.status(400).json({ ok: false, error: "Variant key required." });
  }
  if (parsed.data.quantity <= 0) {
    await auth.client.from("cart_items").delete().eq("user_id", auth.userId).eq("variant_key", variantKey);
    return res.json({ ok: true, removed: true });
  }
  const { data, error } = await auth.client.from("cart_items").update({ quantity: parsed.data.quantity }).eq("user_id", auth.userId).eq("variant_key", variantKey).select("id, variant_key, quantity").maybeSingle();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  if (!data) return res.status(404).json({ ok: false, error: "Cart item not found." });
  return res.json({ ok: true, item: data });
});
cartRouter.delete("/:variantKey", async (req, res) => {
  const auth = req.auth;
  const variantKey = decodeURIComponent(String(req.params.variantKey || "").trim());
  const { error } = await auth.client.from("cart_items").delete().eq("user_id", auth.userId).eq("variant_key", variantKey);
  if (error) return res.status(400).json({ ok: false, error: error.message });
  return res.json({ ok: true });
});
cartRouter.delete("/", async (req, res) => {
  const auth = req.auth;
  const { error } = await auth.client.from("cart_items").delete().eq("user_id", auth.userId);
  if (error) return res.status(400).json({ ok: false, error: error.message });
  return res.json({ ok: true });
});

// server/routes/wishlist.ts
import { Router as Router5 } from "express";
import { z as z4 } from "zod";
var wishlistRouter = Router5();
wishlistRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  next();
});
var toggleSchema = z4.object({
  productId: z4.string().trim().min(1).max(160)
});
wishlistRouter.get("/", async (req, res) => {
  const auth = req.auth;
  const { data, error } = await auth.client.from("wishlists").select("product_id").eq("user_id", auth.userId).order("created_at", { ascending: false });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Wishlist table not migrated yet." : "Failed to load wishlist."
    });
  }
  return res.json({ ok: true, productIds: (data || []).map((row) => String(row.product_id)) });
});
wishlistRouter.post("/toggle", async (req, res) => {
  const parsed = toggleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const { productId } = parsed.data;
  const { data: existing } = await auth.client.from("wishlists").select("id").eq("user_id", auth.userId).eq("product_id", productId).maybeSingle();
  if (existing) {
    await auth.client.from("wishlists").delete().eq("id", existing.id).eq("user_id", auth.userId);
    return res.json({ ok: true, saved: false, productId });
  }
  const { error } = await auth.client.from("wishlists").insert({
    user_id: auth.userId,
    product_id: productId
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Could not update wishlist."
    });
  }
  return res.status(201).json({ ok: true, saved: true, productId });
});

// server/routes/resellerApplications.ts
import { Router as Router6 } from "express";
var resellerApplicationsRouter = Router6();
resellerApplicationsRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
  res.setHeader("Pragma", "no-cache");
  next();
});
function mapApplication(row) {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: String(row.full_name || ""),
    businessName: String(row.business_name || ""),
    email: String(row.email || ""),
    phone: String(row.phone || ""),
    division: String(row.division || ""),
    city: String(row.city || ""),
    address: String(row.address || ""),
    status: String(row.application_status || "pending"),
    adminNote: String(row.admin_note || ""),
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    createdAt: String(row.created_at || ""),
    updatedAt: String(row.updated_at || "")
  };
}
function pickFirst(...values) {
  for (const val of values) {
    if (typeof val === "string" && val.trim().length > 0) {
      return val.trim();
    }
  }
  return "";
}
async function loadAuthenticatedPrefill(auth) {
  let profileRow = null;
  let resellerRow = null;
  let applications = [];
  let schemaReady = true;
  let schemaError = "";
  const [profileRes, resellerRes, appsRes] = await Promise.all([
    auth.client.from("profiles").select("*").eq("id", auth.userId).maybeSingle(),
    auth.client.from("reseller_profiles").select("*").eq("user_id", auth.userId).maybeSingle(),
    auth.client.from("reseller_applications").select("*").eq("user_id", auth.userId).order("created_at", { ascending: false })
  ]);
  let profilesMissing = false;
  let appsMissing = false;
  if (profileRes.error) {
    if (isSchemaMissingError(profileRes.error)) {
      profilesMissing = true;
      schemaReady = false;
    }
  } else {
    profileRow = profileRes.data || null;
  }
  if (!resellerRes.error) {
    resellerRow = resellerRes.data || null;
  }
  if (appsRes.error) {
    if (isSchemaMissingError(appsRes.error)) {
      appsMissing = true;
      schemaReady = false;
    }
  } else {
    applications = (appsRes.data || []).map((r) => mapApplication(r));
  }
  if (profilesMissing) {
    schemaError = "Core database tables (migrations 001\u2013008) are not migrated yet. Run supabase/migrations/001 through 008 in order in Supabase SQL Editor.";
  } else if (appsMissing) {
    schemaError = "Reseller applications table not migrated yet. Run supabase/migrations/008_cart_isolation_and_reseller_applications.sql in Supabase SQL Editor.";
  }
  const latestApp = applications[0] || null;
  const meta = auth.userMetadata;
  let savedAddrLine = "";
  let savedAddrCity = "";
  const savedAddresses = profileRow?.saved_addresses;
  if (Array.isArray(savedAddresses) && savedAddresses.length > 0) {
    const def = savedAddresses.find((a) => a && typeof a === "object" && a.isDefault) || savedAddresses[0];
    savedAddrLine = pickFirst(def?.line1, def?.address);
    savedAddrCity = pickFirst(def?.city);
  }
  const email = pickFirst(auth.email, profileRow?.email, latestApp?.email);
  const fullName = pickFirst(profileRow?.full_name, meta.fullName, latestApp?.fullName, email.split("@")[0]);
  const businessName = pickFirst(
    profileRow?.business_name,
    resellerRow?.business_name,
    meta.businessName,
    latestApp?.businessName
  );
  const phone = pickFirst(profileRow?.phone, resellerRow?.phone, meta.phone, latestApp?.phone);
  const division = pickFirst(profileRow?.division, meta.division, latestApp?.division);
  const city = pickFirst(profileRow?.city, resellerRow?.city, meta.city, savedAddrCity, latestApp?.city);
  const address = pickFirst(profileRow?.address, meta.address, savedAddrLine, latestApp?.address);
  const missingFields = [];
  if (!fullName) missingFields.push("fullName");
  if (!businessName) missingFields.push("businessName");
  if (!phone) missingFields.push("phone");
  if (!division) missingFields.push("division");
  if (!city) missingFields.push("city");
  if (!email) missingFields.push("email");
  if (!address) missingFields.push("address");
  return {
    schemaReady,
    schemaError,
    prefill: {
      fullName,
      businessName,
      phone,
      division,
      city,
      email,
      address,
      missingFields,
      source: {
        hasProfileRow: Boolean(profileRow),
        hasResellerRow: Boolean(resellerRow),
        hasAuthMetadata: Boolean(
          meta.fullName || meta.businessName || meta.phone || meta.division || meta.city || meta.address
        )
      }
    },
    latest: latestApp,
    applications
  };
}
resellerApplicationsRouter.get("/prefill", async (req, res) => {
  const auth = req.auth;
  const result = await loadAuthenticatedPrefill(auth);
  return res.json({
    ok: true,
    ...result
  });
});
resellerApplicationsRouter.get("/mine", async (req, res) => {
  const auth = req.auth;
  const { data, error } = await auth.client.from("reseller_applications").select("*").eq("user_id", auth.userId).order("created_at", { ascending: false });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Reseller applications table not migrated yet. Run migration 008." : "Failed to load reseller application status."
    });
  }
  const list = (data || []).map((r) => mapApplication(r));
  return res.json({
    ok: true,
    latest: list[0] || null,
    applications: list
  });
});
resellerApplicationsRouter.post("/", async (req, res) => {
  const auth = req.auth;
  if (auth.role === "admin") {
    return res.status(400).json({
      ok: false,
      error: "Administrator accounts cannot submit reseller applications."
    });
  }
  if (auth.role === "reseller" && (auth.resellerStatus === "Active" || auth.resellerStatus === "Verified")) {
    return res.status(409).json({
      ok: false,
      error: "Your account is already an approved reseller."
    });
  }
  const state = await loadAuthenticatedPrefill(auth);
  if (!state.schemaReady) {
    return res.status(503).json({
      ok: false,
      error: state.schemaError || "Reseller applications table not migrated yet. Run migration 008 in Supabase SQL Editor."
    });
  }
  if (state.latest && state.latest.status === "pending") {
    return res.status(409).json({
      ok: false,
      error: "You already have a pending reseller application under review.",
      application: state.latest
    });
  }
  const { prefill } = state;
  if (!prefill.fullName || !prefill.phone || !prefill.email) {
    return res.status(400).json({
      ok: false,
      error: "Your account profile is missing required contact details (Full Name, Phone, or Email). Please update your profile first.",
      missingFields: prefill.missingFields
    });
  }
  const { data, error } = await auth.client.from("reseller_applications").insert({
    user_id: auth.userId,
    full_name: prefill.fullName.slice(0, 120),
    business_name: (prefill.businessName || `${prefill.fullName} Tech`).slice(0, 150),
    email: auth.email,
    phone: prefill.phone.slice(0, 40),
    division: prefill.division.slice(0, 80),
    city: (prefill.city || "Dhaka").slice(0, 80),
    address: prefill.address.slice(0, 400),
    application_status: "pending"
  }).select("*").single();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.code === "23505" ? "You already have a pending reseller application under review." : isSchemaMissingError(error) ? "Reseller applications table not migrated yet. Run migration 008 in Supabase SQL Editor." : error.message || "Could not submit reseller application."
    });
  }
  return res.status(201).json({
    ok: true,
    application: mapApplication(data)
  });
});

// server/routes/reseller.ts
import crypto3 from "node:crypto";
import { Router as Router7 } from "express";
var resellerRouter = Router7();
resellerRouter.use(requireAuth, requireRole("reseller"));
resellerRouter.get("/profile", async (req, res) => {
  const auth = req.auth;
  const { data, error } = await auth.client.from("reseller_profiles").select("*").eq("user_id", auth.userId).maybeSingle();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: "Failed to load reseller profile."
    });
  }
  if (!data) {
    return res.status(404).json({ ok: false, error: "Reseller profile not found." });
  }
  return res.json({ ok: true, profile: data });
});
resellerRouter.get("/products", requireActiveReseller, async (req, res) => {
  const auth = req.auth;
  if (!auth.resellerId) {
    return res.json({ ok: true, products: [] });
  }
  const { data: assignments, error: assignErr } = await auth.client.from("reseller_products").select("product_id, custom_wholesale_price, is_enabled").eq("reseller_id", auth.resellerId).eq("is_enabled", true);
  if (assignErr) {
    return res.status(isSchemaMissingError(assignErr) ? 503 : 500).json({
      ok: false,
      error: "Failed to load assigned reseller products."
    });
  }
  if (!assignments || assignments.length === 0) {
    return res.json({ ok: true, products: [] });
  }
  const assignedMap = /* @__PURE__ */ new Map();
  const productIds = [];
  for (const row of assignments) {
    const pid = String(row.product_id || "").trim();
    if (!pid) continue;
    productIds.push(pid);
    assignedMap.set(pid, {
      customPrice: row.custom_wholesale_price !== null && row.custom_wholesale_price !== void 0 ? Number(row.custom_wholesale_price) : null
    });
  }
  if (productIds.length === 0) {
    return res.json({ ok: true, products: [] });
  }
  const { data, error } = await auth.client.from("products").select("*").in("id", productIds).eq("is_active", true).eq("product_status", "Active");
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: "Failed to load reseller catalog."
    });
  }
  const products = (data || []).map((row) => {
    const mapped = mapProductRow(row);
    const entry = assignedMap.get(row.id);
    if (entry && entry.customPrice !== null) {
      mapped.resellerPrice = entry.customPrice;
    }
    return mapped;
  });
  return res.json({ ok: true, products });
});
resellerRouter.get("/sales", requireActiveReseller, async (req, res) => {
  const auth = req.auth;
  let ordersQuery = auth.client.from("orders").select("*, order_items(*), order_tracking_events(*)").eq("order_type", "reseller").order("created_at", { ascending: false });
  if (auth.resellerId) {
    ordersQuery = ordersQuery.eq("reseller_id", auth.resellerId);
  }
  const { data, error } = await ordersQuery;
  if (error) {
    return res.status(500).json({ ok: false, error: "Failed to load reseller orders." });
  }
  return res.json({ ok: true, orders: (data || []).map(mapOrderRow) });
});
resellerRouter.get("/wallet", requireActiveReseller, async (req, res) => {
  const auth = req.auth;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: "Reseller profile required." });
  }
  const [profileRes, salesRes, txnsRes, withdrawalsRes] = await Promise.all([
    auth.client.from("reseller_profiles").select(
      "id, reseller_code, business_name, available_balance, pending_earnings, total_earnings, reserved_balance, withdrawn_total, total_sales, total_orders, payout_method, payout_account"
    ).eq("id", auth.resellerId).maybeSingle(),
    auth.client.from("reseller_sales").select(
      "id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status)"
    ).eq("reseller_id", auth.resellerId).order("created_at", { ascending: false }).limit(300),
    auth.client.from("wallet_transactions").select("id, reseller_id, reference_id, transaction_type, amount, status, description, created_at").eq("reseller_id", auth.resellerId).order("created_at", { ascending: false }).limit(500),
    auth.client.from("reseller_withdrawal_requests").select(
      "id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at"
    ).eq("reseller_id", auth.resellerId).order("created_at", { ascending: false }).limit(200)
  ]);
  const queryErrors = [
    { query: "reseller_profiles", error: profileRes.error },
    { query: "reseller_sales", error: salesRes.error },
    { query: "wallet_transactions", error: txnsRes.error },
    { query: "reseller_withdrawal_requests", error: withdrawalsRes.error }
  ].filter((entry) => entry.error);
  if (queryErrors.length > 0) {
    const first = queryErrors[0];
    console.error("[TechVault Reseller Wallet] Failed to load wallet:", {
      failingQueries: queryErrors.map((e) => ({
        query: e.query,
        code: e.error?.code,
        message: e.error?.message,
        details: e.error?.details,
        hint: e.error?.hint
      }))
    });
    return res.status(isSchemaMissingError(first.error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(first.error),
      error: isSchemaMissingError(first.error) ? `Migration 010 schema missing on ${first.query}. Apply 010_reseller_withdrawal_system.sql first.` : "Failed to load reseller wallet."
    });
  }
  if (!profileRes.data) {
    return res.status(404).json({ ok: false, error: "Reseller profile not found." });
  }
  const p = profileRes.data;
  return res.json({
    ok: true,
    schemaVersion: "010",
    wallet: {
      resellerId: p.id,
      resellerCode: p.reseller_code || "",
      businessName: p.business_name || "",
      availableBalance: Number(p.available_balance || 0),
      pendingEarnings: Number(p.pending_earnings || 0),
      totalEarnings: Number(p.total_earnings || 0),
      reservedBalance: Number(p.reserved_balance || 0),
      withdrawnTotal: Number(p.withdrawn_total || 0),
      totalSales: Number(p.total_sales || 0),
      totalOrders: Number(p.total_orders || 0),
      payoutMethod: p.payout_method || "bKash",
      payoutAccount: p.payout_account || ""
    },
    features: {
      withdrawalsEnabled: true,
      reservedCommissionEnabled: false,
      twoStepPayoutConfirmationEnabled: false
    },
    sales: (salesRes.data || []).map(mapResellerSaleRow),
    withdrawals: (withdrawalsRes.data || []).map(mapWithdrawalRequestRow),
    transactions: (txnsRes.data || []).map(mapWalletTransactionRow)
  });
});
resellerRouter.get("/withdrawals", requireActiveReseller, async (req, res) => {
  const auth = req.auth;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: "Reseller profile required." });
  }
  const { data, error } = await auth.client.from("reseller_withdrawal_requests").select(
    "id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at"
  ).eq("reseller_id", auth.resellerId).order("created_at", { ascending: false }).limit(200);
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Withdrawal requests table missing. Apply migration 010_reseller_withdrawal_system.sql." : "Failed to load withdrawal requests."
    });
  }
  return res.json({
    ok: true,
    withdrawals: (data || []).map(mapWithdrawalRequestRow)
  });
});
resellerRouter.post("/withdrawals", requireActiveReseller, async (req, res) => {
  const parsed = withdrawalRequestCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: "Reseller profile required." });
  }
  const { data, error } = await auth.client.rpc("create_reseller_withdrawal_request_atomic", {
    p_amount: parsed.data.amount,
    p_payout_method: parsed.data.payoutMethod,
    p_payout_account: parsed.data.payoutAccount,
    p_note: parsed.data.note || "",
    p_idempotency_key: parsed.data.idempotencyKey
  });
  if (error) {
    console.error("[TechVault Reseller Withdrawal] RPC error:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: error.message || "Failed to submit withdrawal request."
    });
  }
  const result = data || {};
  return res.status(result.idempotent_replay ? 200 : 201).json({
    ok: true,
    idempotentReplay: Boolean(result.idempotent_replay),
    withdrawal: result.request ? mapWithdrawalRequestRow(result.request) : null,
    availableBalance: Number(result.availableBalance ?? 0),
    reservedBalance: Number(result.reservedBalance ?? 0),
    withdrawnTotal: Number(result.withdrawnTotal ?? 0)
  });
});
resellerRouter.get("/earnings", requireActiveReseller, async (req, res) => {
  const auth = req.auth;
  if (!auth.resellerId) {
    return res.status(403).json({ ok: false, error: "Reseller profile required." });
  }
  const [profileRes, salesRes, txnsRes] = await Promise.all([
    auth.client.from("reseller_profiles").select("available_balance, pending_earnings, total_earnings, total_sales, total_orders").eq("id", auth.resellerId).maybeSingle(),
    auth.client.from("reseller_sales").select(
      "id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status)"
    ).eq("reseller_id", auth.resellerId).order("created_at", { ascending: false }),
    auth.client.from("wallet_transactions").select("id, reseller_id, reference_id, transaction_type, amount, status, description, created_at").eq("reseller_id", auth.resellerId).order("created_at", { ascending: false })
  ]);
  if (profileRes.error || salesRes.error || txnsRes.error) {
    const firstErr = profileRes.error || salesRes.error || txnsRes.error;
    console.error("[TechVault Reseller Earnings] Failed to load earnings:", {
      code: firstErr?.code,
      message: firstErr?.message,
      details: firstErr?.details,
      hint: firstErr?.hint
    });
    return res.status(isSchemaMissingError(firstErr) ? 503 : 500).json({
      ok: false,
      error: "Failed to load earnings."
    });
  }
  const p = profileRes.data;
  return res.json({
    ok: true,
    schemaVersion: "001_008",
    balances: p ? {
      availableBalance: Number(p.available_balance || 0),
      pendingEarnings: Number(p.pending_earnings || 0),
      totalEarnings: Number(p.total_earnings || 0),
      totalSales: Number(p.total_sales || 0),
      totalOrders: Number(p.total_orders || 0)
    } : null,
    sales: (salesRes.data || []).map(mapResellerSaleRow),
    transactions: (txnsRes.data || []).map(mapWalletTransactionRow)
  });
});
resellerRouter.post("/orders", requireActiveReseller, async (req, res) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth;
  const headerIdem = String(req.headers["idempotency-key"] || "").trim();
  const idempotencyKey = parsed.data.idempotencyKey || (headerIdem.length >= 8 && headerIdem.length <= 128 && /^[A-Za-z0-9._:-]+$/.test(headerIdem) ? headerIdem : `rs-ord-${crypto3.randomUUID()}`);
  const deliveryZoneId = await resolveDeliveryZoneId(
    auth.client,
    parsed.data.deliveryZoneId,
    parsed.data.deliveryMethod || "Nationwide Insured Courier"
  );
  if (!deliveryZoneId) {
    return res.status(400).json({ ok: false, error: "No active delivery zone found for the selected delivery method." });
  }
  const payload = {
    order_type: "reseller",
    idempotency_key: idempotencyKey,
    delivery_zone_id: deliveryZoneId,
    customer_name: parsed.data.customerName,
    customer_email: parsed.data.email || "",
    customer_phone: parsed.data.phone,
    shipping_address: parsed.data.address,
    delivery_method: parsed.data.deliveryMethod || "Nationwide Insured Courier",
    payment_method: parsed.data.paymentMethod || "Cash on Delivery",
    items: parsed.data.items.map((item) => ({
      product_id: item.productId,
      ...item.variantId ? { variant_id: item.variantId } : {},
      quantity: item.quantity,
      variant: item.variant || "Standard",
      selling_price: item.sellingPrice
    }))
  };
  const { data, error } = await auth.client.rpc("create_order_atomic", { p_payload: payload });
  if (error) {
    return res.status(400).json({ ok: false, error: error.message || "Reseller order failed." });
  }
  return res.status(201).json({ ok: true, order: data });
});

// server/routes/admin.ts
import crypto4 from "node:crypto";
import { Router as Router8 } from "express";

// server/audit.ts
var REDACTED_KEYS = /* @__PURE__ */ new Set([
  "password",
  "token",
  "access_token",
  "refresh_token",
  "secret",
  "apikey",
  "api_key",
  "authorization",
  "service_role_key"
]);
function sanitizeMetadata(input) {
  if (!input || typeof input !== "object") return {};
  const clean = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) continue;
    if (typeof value === "string" && value.length > 500) {
      clean[key] = value.slice(0, 500);
    } else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean" || value === null) {
      clean[key] = value;
    } else if (Array.isArray(value)) {
      clean[key] = value.slice(0, 20);
    }
  }
  return clean;
}
async function logAdminAction(req, action, target, description, metadata, targetType, targetId) {
  const auth = req.auth;
  if (!auth?.client || !auth.userId) return;
  try {
    const safeMeta = sanitizeMetadata(metadata);
    const { error } = await auth.client.from("activity_logs").insert({
      actor_id: auth.userId,
      actor_name: auth.fullName || auth.email || "Admin",
      actor_role: auth.role || "admin",
      action: action.slice(0, 120),
      target: target.slice(0, 200),
      description: description.slice(0, 500),
      target_type: (targetType || "").slice(0, 60),
      target_id: (targetId || "").slice(0, 120),
      metadata: safeMeta
    });
    if (error && String(error.message || "").includes("column")) {
      await auth.client.from("activity_logs").insert({
        actor_id: auth.userId,
        actor_name: auth.fullName || auth.email || "Admin",
        actor_role: auth.role || "admin",
        action: action.slice(0, 120),
        target: target.slice(0, 200),
        metadata: { ...safeMeta, description: description.slice(0, 500) }
      });
    }
  } catch {
  }
}

// server/routes/admin.ts
var adminRouter = Router8();
adminRouter.use(requireAuth, requireRole("admin"));
function sanitizeSearch(raw) {
  return String(raw || "").trim().replace(/[%_,()]/g, "").slice(0, 100);
}
async function getLowStockThreshold(client) {
  const { data } = await client.from("site_settings").select("value").eq("key", "inventory_config").maybeSingle();
  const raw = Number(data?.value?.lowStockThreshold);
  if (Number.isFinite(raw) && raw >= 1 && raw <= 1e4) {
    return Math.floor(raw);
  }
  return 10;
}
async function getWalletConfig(client) {
  const { data } = await client.from("site_settings").select("value").eq("key", "reseller_wallet_config").maybeSingle();
  const val = data?.value || {};
  const days = Number(val.returnPeriodDays);
  const minAmt = Number(val.minWithdrawalAmount);
  return {
    commissionSettlementMode: String(val.commissionSettlementMode || "option_b_reserved"),
    returnPeriodDays: Number.isFinite(days) && days >= 0 && days <= 365 ? Math.floor(days) : 7,
    minWithdrawalAmount: Number.isFinite(minAmt) && minAmt >= 0 ? minAmt : 100
  };
}
async function resolveOrderDbId(client, orderIdOrNumber) {
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderIdOrNumber);
  if (isUuid) return orderIdOrNumber;
  const { data: found } = await client.from("orders").select("id").eq("order_number", orderIdOrNumber).maybeSingle();
  return found?.id || null;
}
adminRouter.get("/overview", async (req, res) => {
  const client = req.auth.client;
  const [ordersRes, productsRes, usersRes, resellersRes, reviewsRes, ticketsRes, lowStockThreshold] = await Promise.all([
    client.from("orders").select("order_status, total_amount, delivery_fee, refund_amount"),
    client.from("products").select("id, stock_quantity, is_active"),
    client.from("profiles").select("id, role"),
    client.from("reseller_profiles").select("id, reseller_status, total_earnings"),
    client.from("reviews").select("id, review_status"),
    client.from("support_tickets").select("id, status"),
    getLowStockThreshold(client)
  ]);
  const firstErr = ordersRes.error || productsRes.error;
  if (firstErr) {
    return res.status(isSchemaMissingError(firstErr) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(firstErr) ? "Database schema not migrated yet." : "Failed to load overview."
    });
  }
  const orders = ordersRes.data || [];
  const totalRevenue = orders.filter((o) => !["Cancelled", "Refunded"].includes(o.order_status)).reduce((s, o) => s + Number(o.total_amount || 0), 0);
  return res.json({
    ok: true,
    metrics: {
      totalRevenue,
      totalOrders: orders.length,
      deliveredOrders: orders.filter((o) => o.order_status === "Delivered").length,
      pendingOrders: orders.filter((o) => ["Order Placed", "Order Confirmed", "Processing"].includes(o.order_status)).length,
      totalProducts: (productsRes.data || []).length,
      lowStockThreshold,
      lowStockProducts: (productsRes.data || []).filter((p) => Number(p.stock_quantity) > 0 && Number(p.stock_quantity) <= lowStockThreshold).length,
      outOfStockProducts: (productsRes.data || []).filter((p) => Number(p.stock_quantity) <= 0).length,
      totalCustomers: (usersRes.data || []).filter((u) => u.role === "customer").length,
      totalResellers: (resellersRes.data || []).length,
      pendingReviews: (reviewsRes.data || []).filter((r) => r.review_status === "Pending").length,
      openTickets: (ticketsRes.data || []).filter((t) => t.status === "Open").length
    }
  });
});
adminRouter.post("/uploads", async (req, res) => {
  const parsed = imageUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  try {
    const uploaded = await handleAdminImageUpload(
      req.auth.client,
      parsed.data.dataUrl,
      parsed.data.folder
    );
    await logAdminAction(
      req,
      "upload_media",
      uploaded.publicId || parsed.data.folder,
      `Uploaded ${parsed.data.folder} image (${uploaded.provider}, ${Math.round(uploaded.size / 1024)} KB)`,
      { folder: parsed.data.folder, provider: uploaded.provider, mimeType: uploaded.mimeType, size: uploaded.size },
      "media",
      uploaded.publicId
    );
    return res.status(201).json({ ok: true, image: uploaded });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : "Image upload failed."
    });
  }
});
adminRouter.get("/products", async (req, res) => {
  const hasPaging = req.query.page !== void 0 || req.query.pageSize !== void 0;
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const pageSize = Math.min(Math.max(1, Math.floor(Number(req.query.pageSize) || 10)), 100);
  const search = sanitizeSearch(req.query.search);
  const filter = String(req.query.filter || "all").trim().toLowerCase();
  let query = req.auth.client.from("products").select("*, product_images(*)", { count: "exact" }).order("created_at", { ascending: false });
  const lowStockThreshold = await getLowStockThreshold(req.auth.client);
  if (search) {
    query = query.or(`name.ilike.%${search}%,brand_name.ilike.%${search}%,sku.ilike.%${search}%,category_slug.ilike.%${search}%`);
  }
  if (filter === "visible") query = query.eq("is_active", true);
  if (filter === "hidden") query = query.eq("is_active", false);
  if (filter === "in_stock") query = query.gt("stock_quantity", 0);
  if (filter === "low") query = query.gt("stock_quantity", 0).lte("stock_quantity", lowStockThreshold);
  if (filter === "out") query = query.lte("stock_quantity", 0);
  if (hasPaging) {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);
  }
  const { data, error, count } = await query;
  if (error) {
    console.error("[TechVault Admin Products] Failed to load products:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
      page,
      pageSize,
      filter
    });
    const schemaMissing = isSchemaMissingError(error);
    const permissionDenied = isPermissionDeniedError(error);
    const status = schemaMissing ? 503 : permissionDenied ? 403 : 500;
    return res.status(status).json({
      ok: false,
      schemaReady: !schemaMissing,
      error: schemaMissing ? "Products schema is missing required table or column. Run migration 012." : permissionDenied ? "Database permission denied while loading products." : "Failed to load products."
    });
  }
  const total = count ?? (data || []).length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const products = (data || []).map((row) => {
    const mapped = mapProductRow(row);
    const images = Array.isArray(row.product_images) ? [...row.product_images].sort((a, b) => Number(a.display_order || 0) - Number(b.display_order || 0)) : [];
    return { ...mapped, images };
  });
  return res.json({
    ok: true,
    products,
    items: products,
    total,
    page,
    pageSize,
    totalPages
  });
});
adminRouter.post("/products", async (req, res) => {
  const parsed = productUpsertSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const p = parsed.data;
  const slug = (p.slug || p.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `product-${Date.now()}`;
  const id = p.id || `p-${Date.now()}`;
  const originalPrice = p.originalPrice ?? p.price;
  const discountPercent = originalPrice > p.price ? Math.round((originalPrice - p.price) / originalPrice * 100) : 0;
  const insertPayload = {
    id,
    slug,
    sku: p.sku || `TV-${p.category.slice(0, 3).toUpperCase()}-${Math.floor(100 + Math.random() * 900)}`,
    name: p.name,
    brand_id: p.brand.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    brand_name: p.brand,
    category_slug: p.category,
    subcategory: p.subcategory || "",
    description: p.description || "",
    price: p.price,
    original_price: originalPrice,
    reseller_price: p.resellerPrice ?? Math.round(p.price * 0.9),
    discount_percent: discountPercent,
    stock_quantity: p.stock,
    badge: p.badge || "",
    visual_type: p.visualType || "phone",
    image_url: p.image || "",
    colors: p.colors || ["Black", "Silver"],
    storage_options: p.storage || ["Standard"],
    specifications: p.specifications || {},
    is_active: p.isActive !== false,
    is_featured: Boolean(p.featured),
    is_trending: Boolean(p.trending),
    is_new_arrival: Boolean(p.newArrival),
    is_best_selling: Boolean(p.bestSelling),
    is_flash_sale: Boolean(p.flashSale),
    online_exclusive: Boolean(p.onlineExclusive),
    is_preorder: Boolean(p.preOrder),
    product_status: p.stock > 0 ? "Active" : "Out of Stock"
  };
  const { data, error } = await req.auth.client.from("products").insert(insertPayload).select("*").single();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({ ok: false, error: error.message });
  }
  const galleryInput = Array.isArray(req.body?.images) ? req.body.images : [];
  if (galleryInput.length > 0) {
    const validRows = galleryInput.slice(0, 12).map((img, idx) => ({
      product_id: data.id,
      image_url: String(img.url || img.imageUrl || ""),
      alt_text: String(img.altText || p.name).slice(0, 200),
      provider: ["local", "supabase", "cloudinary", "external"].includes(String(img.provider)) ? String(img.provider) : "supabase",
      public_id: String(img.publicId || "").slice(0, 300),
      display_order: idx,
      is_primary: Boolean(img.isPrimary) || idx === 0 && !galleryInput.some((g) => g.isPrimary),
      mime_type: String(img.mimeType || "").slice(0, 60),
      file_size: Math.max(0, Math.floor(Number(img.size || img.fileSize || 0))),
      uploaded_by: req.auth.userId
    })).filter((r) => r.image_url.length > 4);
    if (validRows.length > 0) {
      const { error: imgErr } = await req.auth.client.from("product_images").insert(validRows);
      if (!imgErr) {
        const primary = validRows.find((r) => r.is_primary) || validRows[0];
        if (primary && !data.image_url) {
          await req.auth.client.from("products").update({ image_url: primary.image_url }).eq("id", data.id);
          data.image_url = primary.image_url;
        }
      }
    }
  }
  await logAdminAction(
    req,
    "create_product",
    data.name,
    `Created product "${data.name}" (price: ${p.price}, stock: ${p.stock})`,
    { productId: data.id, price: p.price, resellerPrice: data.reseller_price, stock: p.stock },
    "product",
    data.id
  );
  return res.status(201).json({ ok: true, product: mapProductRow(data) });
});
adminRouter.patch("/products/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  const body = req.body || {};
  const patch = {};
  if (typeof body.name === "string") patch.name = body.name.trim();
  if (body.price !== void 0) patch.price = Math.max(0, Number(body.price));
  if (body.originalPrice !== void 0) patch.original_price = Math.max(0, Number(body.originalPrice));
  if (body.resellerPrice !== void 0) patch.reseller_price = Math.max(0, Number(body.resellerPrice));
  if (body.isActive !== void 0) patch.is_active = Boolean(body.isActive);
  if (typeof body.category === "string") patch.category_slug = body.category;
  if (typeof body.brand === "string") {
    patch.brand_name = body.brand;
    patch.brand_id = body.brand.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  }
  if (typeof body.badge === "string") patch.badge = body.badge;
  if (typeof body.description === "string") patch.description = body.description;
  if (typeof body.image === "string") patch.image_url = body.image;
  const hasStockEdit = body.stock !== void 0;
  if (hasStockEdit) {
    const qty = Math.max(0, Math.floor(Number(body.stock)));
    const reason = String(body.stockReason || "Updated via product editor").trim().slice(0, 300);
    const { error: stockErr } = await req.auth.client.rpc("adjust_inventory_atomic", {
      p_product_id: id,
      p_variant_id: null,
      p_new_stock: qty,
      p_reason: reason
    });
    if (stockErr) {
      return res.status(400).json({ ok: false, error: stockErr.message || "Stock adjustment failed." });
    }
  }
  let data;
  if (Object.keys(patch).length > 0) {
    const updateRes = await req.auth.client.from("products").update(patch).eq("id", id).select("*").single();
    if (updateRes.error) return res.status(400).json({ ok: false, error: updateRes.error.message });
    data = updateRes.data;
  } else {
    const fetchRes = await req.auth.client.from("products").select("*").eq("id", id).single();
    if (fetchRes.error) return res.status(404).json({ ok: false, error: fetchRes.error.message });
    data = fetchRes.data;
  }
  const changedFields = [...Object.keys(patch), ...hasStockEdit ? ["stock_quantity"] : []];
  await logAdminAction(
    req,
    "update_product",
    data.name,
    `Updated product "${data.name}" fields: ${changedFields.join(", ")}`,
    { productId: id, changedFields, price: data.price, stock: data.stock_quantity },
    "product",
    id
  );
  return res.json({ ok: true, product: mapProductRow(data) });
});
adminRouter.get("/inventory/config", async (req, res) => {
  const threshold = await getLowStockThreshold(req.auth.client);
  return res.json({ ok: true, config: { lowStockThreshold: threshold } });
});
adminRouter.put("/inventory/config", async (req, res) => {
  const parsed = inventoryConfigSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const { data, error } = await req.auth.client.from("site_settings").upsert({
    key: "inventory_config",
    value: { lowStockThreshold: parsed.data.lowStockThreshold },
    is_public: false
  }).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_inventory_config",
    "inventory_config",
    `Updated low-stock threshold to ${parsed.data.lowStockThreshold}`,
    { lowStockThreshold: parsed.data.lowStockThreshold },
    "setting",
    "inventory_config"
  );
  return res.json({ ok: true, config: data.value });
});
adminRouter.get("/inventory", async (req, res) => {
  const client = req.auth.client;
  const page = Math.max(1, Math.floor(Number(req.query.page) || 1));
  const pageSize = Math.min(Math.max(1, Math.floor(Number(req.query.pageSize) || 12)), 100);
  const search = sanitizeSearch(req.query.search).toLowerCase();
  const filter = String(req.query.filter || "all").trim().toLowerCase();
  const [productsRes, variantsRes, openOrdersRes, lowStockThreshold] = await Promise.all([
    client.from("products").select("id, sku, name, brand_name, category_slug, stock_quantity, price, reseller_price, image_url, is_active, product_status, updated_at, created_at").order("updated_at", { ascending: false }),
    client.from("product_variants").select("id, product_id, sku, color, storage, price_override, reseller_price_override, stock_quantity, is_active, created_at").order("created_at", { ascending: true }),
    client.from("orders").select("id, order_status, order_items(product_id, variant_id, quantity, returned_quantity)").in("order_status", ["Order Placed", "Order Confirmed", "Processing", "Ready to Ship"]),
    getLowStockThreshold(client)
  ]);
  const firstErr = productsRes.error || variantsRes.error || openOrdersRes.error;
  if (firstErr) {
    const failedQuery = productsRes.error ? "products" : variantsRes.error ? "product_variants" : "open_orders_reserved";
    console.error("[TechVault Admin Inventory] Failed to load inventory:", {
      failedQuery,
      code: firstErr.code,
      message: firstErr.message,
      details: firstErr.details,
      hint: firstErr.hint
    });
    const schemaMissing = isSchemaMissingError(firstErr);
    const permissionDenied = isPermissionDeniedError(firstErr);
    const status = schemaMissing ? 503 : permissionDenied ? 403 : 500;
    return res.status(status).json({
      ok: false,
      schemaReady: !schemaMissing,
      error: schemaMissing ? "Inventory schema is missing required table or column. Run migration 012." : permissionDenied ? `Database permission denied while reading ${failedQuery}.` : "Failed to load inventory."
    });
  }
  const reservedByProduct = /* @__PURE__ */ new Map();
  const reservedByVariant = /* @__PURE__ */ new Map();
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
  const variantsByProduct = /* @__PURE__ */ new Map();
  for (const v of variantsRes.data || []) {
    const vReserved = reservedByVariant.get(v.id) || 0;
    const vStock = Number(v.stock_quantity ?? 0);
    const list = variantsByProduct.get(v.product_id) || [];
    list.push({
      id: v.id,
      productId: v.product_id,
      sku: v.sku || "",
      color: v.color || "",
      storage: v.storage || "",
      label: [v.color, v.storage].filter(Boolean).join(" / ") || v.sku || "Variant",
      priceOverride: v.price_override !== null ? Number(v.price_override) : null,
      resellerPriceOverride: v.reseller_price_override !== null ? Number(v.reseller_price_override) : null,
      stock: vStock,
      reservedStock: vReserved,
      availableStock: Math.max(0, vStock),
      isActive: v.is_active !== false,
      status: vStock <= 0 ? "Out of Stock" : vStock <= lowStockThreshold ? "Low Stock" : "In Stock"
    });
    variantsByProduct.set(v.product_id, list);
  }
  const allItems = (productsRes.data || []).map((p) => {
    const allVariants = variantsByProduct.get(p.id) || [];
    const activeVariants = allVariants.filter((v) => v.isActive !== false);
    const hasVariants = activeVariants.length > 0;
    const currentStock = hasVariants ? activeVariants.reduce((sum, v) => sum + Number(v.stock || 0), 0) : Number(p.stock_quantity ?? 0);
    const reservedStock = reservedByProduct.get(p.id) || 0;
    const availableStock = Math.max(0, currentStock);
    const stockStatus = currentStock <= 0 ? "Out of Stock" : currentStock <= lowStockThreshold ? "Low Stock" : "In Stock";
    return {
      id: p.id,
      sku: p.sku || "",
      name: p.name,
      brand: p.brand_name || "",
      category: p.category_slug || "",
      image: p.image_url || "",
      price: Number(p.price || 0),
      resellerPrice: Number(p.reseller_price || 0),
      isActive: p.is_active !== false,
      productStatus: p.product_status || "Active",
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
      lastStockUpdate: p.updated_at || p.created_at || null
    };
  });
  const summary = {
    totalProducts: allItems.length,
    inStockCount: allItems.filter((i) => i.currentStock > 0).length,
    lowStockCount: allItems.filter((i) => i.lowStock).length,
    outOfStockCount: allItems.filter((i) => i.outOfStock).length,
    variantProductCount: allItems.filter((i) => i.hasVariants).length,
    totalUnitsOnHand: allItems.reduce((s, i) => s + i.currentStock, 0),
    totalReservedUnits: allItems.reduce((s, i) => s + i.reservedStock, 0)
  };
  let filtered = allItems;
  if (search) {
    filtered = filtered.filter((i) => {
      const variantMatch = i.variants.some(
        (v) => String(v.sku || "").toLowerCase().includes(search) || String(v.label || "").toLowerCase().includes(search)
      );
      return i.name.toLowerCase().includes(search) || i.sku.toLowerCase().includes(search) || i.brand.toLowerCase().includes(search) || i.category.toLowerCase().includes(search) || variantMatch;
    });
  }
  if (filter === "in_stock") filtered = filtered.filter((i) => i.currentStock > 0);
  else if (filter === "low") filtered = filtered.filter((i) => i.lowStock);
  else if (filter === "out") filtered = filtered.filter((i) => i.outOfStock);
  else if (filter === "variants") filtered = filtered.filter((i) => i.hasVariants);
  else if (filter === "visible") filtered = filtered.filter((i) => i.isActive);
  else if (filter === "hidden") filtered = filtered.filter((i) => !i.isActive);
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
    totalPages
  });
});
adminRouter.post("/inventory/adjust", async (req, res) => {
  const parsed = inventoryAdjustSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const { data, error } = await req.auth.client.rpc("adjust_inventory_atomic", {
    p_product_id: parsed.data.productId,
    p_variant_id: parsed.data.variantId || null,
    p_new_stock: parsed.data.newStock,
    p_reason: parsed.data.reason
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to adjust inventory."
    });
  }
  return res.json({ ok: true, result: data });
});
adminRouter.post("/inventory/variants", async (req, res) => {
  const parsed = variantSaveSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const { data, error } = await req.auth.client.rpc("save_product_variant_atomic", {
    p_product_id: parsed.data.productId,
    p_variant_id: parsed.data.variantId || null,
    p_sku: parsed.data.sku || null,
    p_color: parsed.data.color || "",
    p_storage: parsed.data.storage || "",
    p_price_override: parsed.data.priceOverride ?? null,
    p_reseller_price_override: parsed.data.resellerPriceOverride ?? null,
    p_stock_quantity: parsed.data.stockQuantity,
    p_is_active: parsed.data.isActive !== false,
    p_reason: parsed.data.reason || "Variant created/updated by admin"
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to save variant."
    });
  }
  return res.status(parsed.data.variantId ? 200 : 201).json({ ok: true, result: data });
});
adminRouter.patch("/inventory/variants/:variantId", async (req, res) => {
  const variantId = String(req.params.variantId || "").trim();
  const parsed = variantSaveSchema.safeParse({ ...req.body, variantId });
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const { data, error } = await req.auth.client.rpc("save_product_variant_atomic", {
    p_product_id: parsed.data.productId,
    p_variant_id: variantId,
    p_sku: parsed.data.sku || null,
    p_color: parsed.data.color || "",
    p_storage: parsed.data.storage || "",
    p_price_override: parsed.data.priceOverride ?? null,
    p_reseller_price_override: parsed.data.resellerPriceOverride ?? null,
    p_stock_quantity: parsed.data.stockQuantity,
    p_is_active: parsed.data.isActive !== false,
    p_reason: parsed.data.reason || "Variant updated by admin"
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to update variant."
    });
  }
  return res.json({ ok: true, result: data });
});
adminRouter.get("/inventory/history", async (req, res) => {
  const productId = String(req.query.productId || "").trim();
  const variantId = String(req.query.variantId || "").trim();
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 300);
  let query = req.auth.client.from("inventory_transactions").select("*, products(name, sku), product_variants(sku, color, storage)").order("created_at", { ascending: false }).limit(limit);
  if (productId) query = query.eq("product_id", productId);
  if (variantId) query = query.eq("variant_id", variantId);
  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Inventory history table not migrated yet. Run migration 012." : "Failed to load inventory history."
    });
  }
  return res.json({ ok: true, transactions: (data || []).map(mapInventoryTransactionRow) });
});
adminRouter.delete("/products/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  const { data: existing } = await req.auth.client.from("products").select("id, name, product_images(provider, public_id)").eq("id", id).maybeSingle();
  const { error } = await req.auth.client.from("products").delete().eq("id", id);
  if (error) return res.status(400).json({ ok: false, error: error.message });
  if (existing && Array.isArray(existing.product_images)) {
    for (const img of existing.product_images) {
      if (img.public_id) {
        await deleteStoredImage(req.auth.client, img.provider, img.public_id);
      }
    }
  }
  await logAdminAction(
    req,
    "delete_product",
    existing?.name || id,
    `Deleted product "${existing?.name || id}"`,
    { productId: id },
    "product",
    id
  );
  return res.json({ ok: true });
});
adminRouter.get("/products/:id/images", async (req, res) => {
  const productId = String(req.params.id || "").trim();
  const { data, error } = await req.auth.client.from("product_images").select("*").eq("product_id", productId).order("display_order", { ascending: true });
  if (error) return res.status(500).json({ ok: false, error: "Failed to load product images." });
  return res.json({ ok: true, images: data || [] });
});
adminRouter.post("/products/:id/images", async (req, res) => {
  const productId = String(req.params.id || "").trim();
  const parsed = productImageAttachSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const { count } = await req.auth.client.from("product_images").select("id", { count: "exact", head: true }).eq("product_id", productId);
  const shouldBePrimary = parsed.data.isPrimary || (count || 0) === 0;
  if (shouldBePrimary) {
    await req.auth.client.from("product_images").update({ is_primary: false }).eq("product_id", productId);
  }
  const { data, error } = await req.auth.client.from("product_images").insert({
    product_id: productId,
    image_url: parsed.data.url,
    alt_text: parsed.data.altText,
    provider: parsed.data.provider,
    public_id: parsed.data.publicId,
    is_primary: shouldBePrimary,
    mime_type: parsed.data.mimeType,
    file_size: parsed.data.fileSize,
    display_order: count || 0,
    uploaded_by: req.auth.userId
  }).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  if (shouldBePrimary) {
    await req.auth.client.from("products").update({ image_url: parsed.data.url }).eq("id", productId);
  }
  await logAdminAction(
    req,
    "add_product_image",
    productId,
    `Added image to product ${productId}${shouldBePrimary ? " (set as primary)" : ""}`,
    { imageId: data.id, provider: parsed.data.provider, isPrimary: shouldBePrimary },
    "product_image",
    data.id
  );
  return res.status(201).json({ ok: true, image: data });
});
adminRouter.patch("/products/:id/images/:imageId/primary", async (req, res) => {
  const productId = String(req.params.id || "").trim();
  const imageId = String(req.params.imageId || "").trim();
  await req.auth.client.from("product_images").update({ is_primary: false }).eq("product_id", productId);
  const { data, error } = await req.auth.client.from("product_images").update({ is_primary: true }).eq("id", imageId).eq("product_id", productId).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await req.auth.client.from("products").update({ image_url: data.image_url }).eq("id", productId);
  await logAdminAction(
    req,
    "set_primary_product_image",
    productId,
    `Set primary image for product ${productId}`,
    { imageId },
    "product_image",
    imageId
  );
  return res.json({ ok: true, image: data });
});
adminRouter.delete("/products/:id/images/:imageId", async (req, res) => {
  const productId = String(req.params.id || "").trim();
  const imageId = String(req.params.imageId || "").trim();
  const { data: existing } = await req.auth.client.from("product_images").select("*").eq("id", imageId).eq("product_id", productId).maybeSingle();
  if (!existing) return res.status(404).json({ ok: false, error: "Image not found." });
  const { error } = await req.auth.client.from("product_images").delete().eq("id", imageId).eq("product_id", productId);
  if (error) return res.status(400).json({ ok: false, error: error.message });
  if (existing.public_id) {
    await deleteStoredImage(req.auth.client, existing.provider, existing.public_id);
  }
  if (existing.is_primary) {
    const { data: nextImg } = await req.auth.client.from("product_images").select("*").eq("product_id", productId).order("display_order", { ascending: true }).limit(1).maybeSingle();
    if (nextImg) {
      await req.auth.client.from("product_images").update({ is_primary: true }).eq("id", nextImg.id);
      await req.auth.client.from("products").update({ image_url: nextImg.image_url }).eq("id", productId);
    } else {
      await req.auth.client.from("products").update({ image_url: "" }).eq("id", productId);
    }
  }
  await logAdminAction(
    req,
    "delete_product_image",
    productId,
    `Deleted image from product ${productId}`,
    { imageId },
    "product_image",
    imageId
  );
  return res.json({ ok: true });
});
adminRouter.get("/categories", async (req, res) => {
  const { data, error } = await req.auth.client.from("categories").select("*").order("display_order", { ascending: true });
  if (error) return res.status(500).json({ ok: false, error: "Failed to load categories." });
  return res.json({ ok: true, categories: (data || []).map(mapCategoryRow) });
});
adminRouter.patch("/categories/:slug", async (req, res) => {
  const parsed = categoryPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const patch = {};
  if (parsed.data.name !== void 0) patch.name = parsed.data.name;
  if (parsed.data.description !== void 0) patch.description = parsed.data.description;
  if (parsed.data.icon !== void 0) patch.icon = parsed.data.icon;
  if (parsed.data.image !== void 0) patch.image_url = parsed.data.image;
  if (parsed.data.bannerImage !== void 0) patch.banner_image_url = parsed.data.bannerImage;
  if (parsed.data.bannerTitle !== void 0) patch.banner_title = parsed.data.bannerTitle;
  if (parsed.data.bannerSubtitle !== void 0) patch.banner_subtitle = parsed.data.bannerSubtitle;
  if (parsed.data.isActive !== void 0) patch.is_active = parsed.data.isActive;
  if (parsed.data.displayOrder !== void 0) patch.display_order = parsed.data.displayOrder;
  const { data, error } = await req.auth.client.from("categories").update(patch).eq("slug", String(req.params.slug)).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_category",
    data.name,
    `Updated category "${data.name}" (${Object.keys(patch).join(", ")})`,
    { slug: data.slug, changedFields: Object.keys(patch) },
    "category",
    data.slug
  );
  return res.json({ ok: true, category: mapCategoryRow(data) });
});
adminRouter.get("/brands", async (req, res) => {
  const { data, error } = await req.auth.client.from("brands").select("*").order("display_order", { ascending: true });
  if (error) return res.status(500).json({ ok: false, error: "Failed to load brands." });
  return res.json({ ok: true, brands: (data || []).map(mapBrandRow) });
});
adminRouter.patch("/brands/:id", async (req, res) => {
  const parsed = brandPatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const patch = {};
  if (parsed.data.name !== void 0) patch.name = parsed.data.name;
  if (parsed.data.tagline !== void 0) patch.tagline = parsed.data.tagline;
  if (parsed.data.origin !== void 0) patch.origin = parsed.data.origin;
  if (parsed.data.logoUrl !== void 0) patch.logo_url = parsed.data.logoUrl;
  if (parsed.data.isActive !== void 0) patch.is_active = parsed.data.isActive;
  if (parsed.data.displayOrder !== void 0) patch.display_order = parsed.data.displayOrder;
  const { data, error } = await req.auth.client.from("brands").update(patch).eq("id", String(req.params.id)).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_brand",
    data.name,
    `Updated brand "${data.name}" (${Object.keys(patch).join(", ")})`,
    { brandId: data.id, changedFields: Object.keys(patch) },
    "brand",
    data.id
  );
  return res.json({ ok: true, brand: mapBrandRow(data) });
});
adminRouter.get("/orders", async (req, res) => {
  const { data, error } = await req.auth.client.from("orders").select("*, order_items(*), order_tracking_events(*)").order("created_at", { ascending: false }).limit(500);
  if (error) {
    const [ordersCheck, itemsCheck, eventsCheck] = await Promise.all([
      req.auth.client.from("orders").select("id").limit(1),
      req.auth.client.from("order_items").select("id").limit(1),
      req.auth.client.from("order_tracking_events").select("id").limit(1)
    ]);
    const pickErr = (err) => err ? {
      ok: false,
      code: err.code || null,
      message: err.message || null,
      details: err.details || null,
      hint: err.hint || null
    } : { ok: true };
    const diagnostic = {
      combinedError: {
        code: error.code || null,
        message: error.message || null,
        details: error.details || null,
        hint: error.hint || null
      },
      tableChecks: {
        orders: pickErr(ordersCheck.error),
        order_items: pickErr(itemsCheck.error),
        order_tracking_events: pickErr(eventsCheck.error)
      }
    };
    console.error("[TechVault Admin Orders] Failed to load orders:", diagnostic);
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to load orders.",
      diagnostic
    });
  }
  return res.json({ ok: true, orders: (data || []).map(mapOrderRow) });
});
adminRouter.patch("/orders/:id", async (req, res) => {
  const parsed = updateOrderTrackingSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const orderIdOrNumber = String(req.params.id || "").trim();
  const dbId = await resolveOrderDbId(req.auth.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: "Order not found." });
  const { data, error } = await req.auth.client.rpc("transition_order_status_atomic", {
    p_order_id: dbId,
    p_next_status: parsed.data.status || "Processing",
    p_courier_provider: parsed.data.courierProvider || null,
    p_tracking_number: parsed.data.trackingNumber || null,
    p_note: parsed.data.trackingNote || "",
    p_payment_confirmed: Boolean(parsed.data.paymentConfirmed),
    p_restore_inventory: Boolean(parsed.data.restoreInventory)
  });
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_order_status",
    orderIdOrNumber,
    `Updated order ${orderIdOrNumber} status to "${parsed.data.status || "Processing"}"`,
    {
      status: parsed.data.status,
      courierProvider: parsed.data.courierProvider || null,
      trackingNumber: parsed.data.trackingNumber || null,
      paymentConfirmed: Boolean(parsed.data.paymentConfirmed),
      restoreInventory: Boolean(parsed.data.restoreInventory)
    },
    "order",
    dbId
  );
  return res.json({ ok: true, result: data });
});
adminRouter.post("/orders/:id/confirm-payment", async (req, res) => {
  const orderIdOrNumber = String(req.params.id || "").trim();
  const dbId = await resolveOrderDbId(req.auth.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: "Order not found." });
  const note = String(req.body?.note || "").trim().slice(0, 300);
  const { data, error } = await req.auth.client.rpc("confirm_order_payment_atomic", {
    p_order_id: dbId,
    p_note: note
  });
  if (error) return res.status(400).json({ ok: false, error: error.message || "Payment confirmation failed." });
  return res.json({ ok: true, result: data });
});
adminRouter.post("/orders/:id/restore-inventory", async (req, res) => {
  const orderIdOrNumber = String(req.params.id || "").trim();
  const dbId = await resolveOrderDbId(req.auth.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: "Order not found." });
  const reason = String(req.body?.reason || "").trim().slice(0, 300);
  const { data, error } = await req.auth.client.rpc("restore_order_inventory_atomic", {
    p_order_id: dbId,
    p_reason: reason
  });
  if (error) return res.status(400).json({ ok: false, error: error.message || "Inventory restore failed." });
  return res.json({ ok: true, result: data });
});
adminRouter.post("/orders/:id/return", async (req, res) => {
  const parsed = partialReturnSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const orderIdOrNumber = String(req.params.id || "").trim();
  const dbId = await resolveOrderDbId(req.auth.client, orderIdOrNumber);
  if (!dbId) return res.status(404).json({ ok: false, error: "Order not found." });
  const idempotencyKey = parsed.data.idempotencyKey || `ret-${crypto4.randomUUID()}`;
  const rpcItems = parsed.data.items.map((item) => ({
    ...item.orderItemId ? { order_item_id: item.orderItemId } : {},
    ...item.productId ? { product_id: item.productId } : {},
    ...item.variantId ? { variant_id: item.variantId } : {},
    quantity: item.quantity
  }));
  const { data, error } = await req.auth.client.rpc("process_order_return_atomic", {
    p_order_id: dbId,
    p_idempotency_key: idempotencyKey,
    p_items: rpcItems,
    p_restore_inventory: parsed.data.restoreInventory !== false,
    p_reason: parsed.data.reason
  });
  if (error) return res.status(400).json({ ok: false, error: error.message || "Return processing failed." });
  return res.json({ ok: true, result: data });
});
async function queryCustomers(req, res) {
  const q = sanitizeSearch(req.query.q);
  const status = String(req.query.status || "all").trim();
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 200);
  let query = req.auth.client.from("profiles").select("id, email, full_name, phone, city, address, avatar_url, cover_url, role, account_status, created_at").order("created_at", { ascending: false }).limit(limit);
  if (req.query.role) {
    const roleFilter = String(req.query.role).trim();
    if (["customer", "reseller", "admin"].includes(roleFilter)) {
      query = query.eq("role", roleFilter);
    }
  }
  if (status && status !== "all") {
    query = query.eq("account_status", status);
  }
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,city.ilike.%${q}%,phone.ilike.%${q}%,email.ilike.%${q}%`);
  }
  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to search customers."
    });
  }
  return res.json({ ok: true, users: data || [], customers: data || [] });
}
adminRouter.get("/users", queryCustomers);
adminRouter.get("/customers", (req, res) => {
  if (!req.query.role) req.query.role = "customer";
  return queryCustomers(req, res);
});
var denyProfileEdit = (req, res) => {
  if (String(req.params.id || "") !== req.auth.userId) {
    return res.status(403).json({
      ok: false,
      error: "Forbidden: administrators cannot edit customer personal profile details."
    });
  }
  return res.status(400).json({
    ok: false,
    error: "Use /api/profile to update your own profile."
  });
};
adminRouter.patch("/customers/:id", denyProfileEdit);
adminRouter.put("/customers/:id", denyProfileEdit);
adminRouter.patch("/users/:id", denyProfileEdit);
adminRouter.put("/users/:id", denyProfileEdit);
adminRouter.patch("/customers/:id/status", async (req, res) => {
  const status = String(req.body?.status || "").trim();
  if (!["Active", "Pending Review", "Suspended", "Deactivated"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid account status." });
  }
  const id = String(req.params.id || "").trim();
  const { data, error } = await req.auth.client.from("profiles").update({ account_status: status }).eq("id", id).select("id, email, full_name, phone, city, role, account_status").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_customer_status",
    data.email || id,
    `Changed customer "${data.full_name || data.email}" status to ${status}`,
    { userId: id, status },
    "customer",
    id
  );
  return res.json({ ok: true, customer: data });
});
adminRouter.get("/resellers", async (req, res) => {
  const q = sanitizeSearch(req.query.q);
  const status = String(req.query.status || "all").trim();
  let query = req.auth.client.from("reseller_profiles").select("*, profiles(email, full_name, phone, city, avatar_url)").order("created_at", { ascending: false }).limit(200);
  if (status && status !== "all") {
    query = query.eq("reseller_status", status);
  }
  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Database schema not migrated yet." : "Failed to load resellers."
    });
  }
  let rows = data || [];
  if (q) {
    const needle = q.toLowerCase();
    rows = rows.filter((r) => {
      const p = r.profiles || {};
      return [
        r.business_name,
        r.phone,
        r.city,
        r.reseller_code,
        p.full_name,
        p.email,
        p.phone,
        p.city
      ].filter(Boolean).some((val) => String(val).toLowerCase().includes(needle));
    });
  }
  return res.json({ ok: true, resellers: rows });
});
adminRouter.patch("/resellers/:id", async (req, res) => {
  const allowedStatus = ["Pending Review", "Active", "Suspended", "Rejected"];
  const status = String(req.body?.status || "").trim();
  if (!allowedStatus.includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid reseller status." });
  }
  const resellerId = String(req.params.id || "").trim();
  const note = String(req.body?.note || "").trim().slice(0, 300);
  const { data, error } = await req.auth.client.rpc("update_reseller_status_atomic", {
    p_reseller_id: resellerId,
    p_status: status,
    p_note: note
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to update reseller status."
    });
  }
  return res.json({ ok: true, reseller: data });
});
adminRouter.get("/wallet/config", async (req, res) => {
  const config = await getWalletConfig(req.auth.client);
  return res.json({
    ok: true,
    schemaVersion: "010",
    features: {
      withdrawalsEnabled: true,
      reservedCommissionEnabled: false,
      twoStepPayoutConfirmationEnabled: false
    },
    config
  });
});
adminRouter.put("/wallet/config", async (_req, res) => {
  return res.status(503).json({
    ok: false,
    schemaReady: false,
    error: "Return-window and withdrawal policy settings are not enabled on migrations 001\u2013008."
  });
});
adminRouter.post("/wallet/release-matured", async (_req, res) => {
  return res.status(503).json({
    ok: false,
    schemaReady: false,
    error: "Reserved commission release requires a future wallet migration and is not enabled on migrations 001\u2013008."
  });
});
function roundMoney(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return 0;
  const rounded = Math.round(num * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}
function maskPayoutAccount(raw) {
  const val = String(raw || "").trim();
  if (!val) return "";
  if (val.length <= 4) return "****";
  if (val.length <= 7) {
    return `${val.slice(0, 2)}${"*".repeat(val.length - 4)}${val.slice(-2)}`;
  }
  const hiddenCount = Math.min(6, Math.max(3, val.length - 7));
  return `${val.slice(0, 3)}${"*".repeat(hiddenCount)}${val.slice(-4)}`;
}
function extractRefundReason(internalNotes) {
  if (!Array.isArray(internalNotes)) return "";
  for (let i = internalNotes.length - 1; i >= 0; i -= 1) {
    const entry = internalNotes[i];
    const text = typeof entry === "string" ? entry : entry && typeof entry === "object" ? String(entry.text ?? entry.note ?? entry.message ?? "") : "";
    const trimmed = text.trim();
    if (trimmed && /refund|return/i.test(trimmed)) {
      return trimmed.slice(0, 240);
    }
  }
  return "";
}
function formatWalletTypeLabel(txType) {
  switch (txType) {
    case "order_earning":
      return "Commission Earned";
    case "order_reversal":
      return "Commission Reversal";
    case "withdrawal_reserve":
      return "Withdrawal Reserve";
    case "withdrawal_release":
      return "Withdrawal Release";
    case "payout":
      return "Reseller Payout";
    case "bonus":
      return "Bonus";
    case "adjustment":
      return "Adjustment";
    default:
      return txType ? txType.replace(/_/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase()) : "Wallet Transaction";
  }
}
async function fetchPagedRows(buildQuery, pageSize = 1e3, maxPages = 10) {
  const rows = [];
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
adminRouter.get("/finance", async (req, res) => {
  const client = req.auth.client;
  const [ordersRes, resellersRes, salesRes, txnsRes, withdrawalsRes] = await Promise.all([
    fetchPagedRows(
      (from, to) => client.from("orders").select(
        "id, order_number, order_type, customer_name, payment_method, payment_status, order_status, refund_status, refund_amount, delivery_fee, total_amount, reseller_id, internal_notes, created_at, updated_at"
      ).order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)
    ),
    fetchPagedRows(
      (from, to) => client.from("reseller_profiles").select("id, user_id, reseller_code, business_name, phone, profiles(full_name, email)").order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)
    ),
    fetchPagedRows(
      (from, to) => client.from("reseller_sales").select(
        "id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status, total_amount)"
      ).order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)
    ),
    fetchPagedRows(
      (from, to) => client.from("wallet_transactions").select("id, reseller_id, reference_id, transaction_type, amount, status, description, created_at").order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)
    ),
    fetchPagedRows(
      (from, to) => client.from("reseller_withdrawal_requests").select(
        "id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, payment_reference, processed_by, processed_at, created_at, updated_at"
      ).order("created_at", { ascending: false }).order("id", { ascending: false }).range(from, to)
    )
  ]);
  const queryErrors = [
    { query: "orders", error: ordersRes.error },
    { query: "reseller_profiles", error: resellersRes.error },
    { query: "reseller_sales", error: salesRes.error },
    { query: "wallet_transactions", error: txnsRes.error },
    { query: "reseller_withdrawal_requests", error: withdrawalsRes.error }
  ].filter((entry) => entry.error);
  if (queryErrors.length > 0) {
    const first = queryErrors[0];
    console.error("[TechVault Admin Finance] Failed to load finance data:", {
      failingQueries: queryErrors.map((e) => ({
        query: e.query,
        code: e.error?.code,
        message: e.error?.message,
        details: e.error?.details,
        hint: e.error?.hint
      }))
    });
    const schemaMissing = queryErrors.some((e) => isSchemaMissingError(e.error));
    return res.status(schemaMissing ? 503 : 500).json({
      ok: false,
      schemaReady: !schemaMissing,
      error: schemaMissing ? `Required database schema missing on ${first.query}. Ensure migrations 001\u2013010 are applied.` : "Failed to load finance dashboard data."
    });
  }
  const resellerMap = /* @__PURE__ */ new Map();
  for (const row of resellersRes.rows) {
    const id = String(row.id || "");
    if (!id) continue;
    const rawProfile = row.profiles;
    const profile = Array.isArray(rawProfile) ? rawProfile[0] : rawProfile;
    const fullName = String(profile?.full_name || "").trim();
    const businessName = String(row.business_name || "").trim();
    const resellerCode = String(row.reseller_code || "").trim();
    resellerMap.set(id, {
      id,
      resellerCode,
      resellerName: fullName || businessName || resellerCode || "Reseller",
      businessName: businessName || fullName || ""
    });
  }
  const withdrawalByNumber = /* @__PURE__ */ new Map();
  const seenWithdrawalIds = /* @__PURE__ */ new Set();
  const payouts = [];
  let pendingWithdrawalCount = 0;
  let pendingWithdrawalAmount = 0;
  let totalPaidWithdrawals = 0;
  let paidWithdrawalCount = 0;
  let rejectedWithdrawalCount = 0;
  for (const row of withdrawalsRes.rows) {
    const id = String(row.id || "");
    if (!id || seenWithdrawalIds.has(id)) continue;
    seenWithdrawalIds.add(id);
    const withdrawalNumber = String(row.withdrawal_number || id);
    withdrawalByNumber.set(withdrawalNumber, row);
    const resellerId = String(row.reseller_id || "");
    const reseller = resellerMap.get(resellerId);
    const amount = roundMoney(row.amount);
    const status = String(row.status || "Pending");
    if (status === "Pending") {
      pendingWithdrawalCount += 1;
      pendingWithdrawalAmount = roundMoney(pendingWithdrawalAmount + amount);
    } else if (status === "Paid") {
      paidWithdrawalCount += 1;
      totalPaidWithdrawals = roundMoney(totalPaidWithdrawals + amount);
    } else if (status === "Rejected") {
      rejectedWithdrawalCount += 1;
    }
    payouts.push({
      id,
      withdrawalNumber,
      resellerId,
      resellerCode: reseller?.resellerCode || "",
      resellerName: reseller?.resellerName || "Reseller",
      amount,
      payoutMethod: String(row.payout_method || ""),
      payoutAccountMasked: maskPayoutAccount(row.payout_account),
      status,
      paymentReference: String(row.payment_reference || ""),
      processedAt: row.processed_at ? String(row.processed_at) : null,
      createdAt: row.created_at ? String(row.created_at) : null
    });
  }
  const seenOrderIds = /* @__PURE__ */ new Set();
  const seenLedgerKeys = /* @__PURE__ */ new Set();
  let collectedRevenue = 0;
  let paidOrderCount = 0;
  let outstandingPayments = 0;
  let pendingOrderCount = 0;
  let totalRefunds = 0;
  let refundCompletedCount = 0;
  let refundProcessingCount = 0;
  let deliveryRevenue = 0;
  const ledger = [];
  const refunds = [];
  for (const row of ordersRes.rows) {
    const id = String(row.id || "");
    if (!id || seenOrderIds.has(id)) continue;
    seenOrderIds.add(id);
    const orderNumber = String(row.order_number || id);
    const orderType = String(row.order_type || "customer");
    const paymentStatus = String(row.payment_status || "Pending");
    const orderStatus = String(row.order_status || "Order Placed");
    const refundStatus = String(row.refund_status || "None");
    const totalAmount = roundMoney(row.total_amount);
    const deliveryFee = roundMoney(row.delivery_fee);
    const refundAmount = roundMoney(row.refund_amount);
    const customerName = String(row.customer_name || "\u2014").trim() || "\u2014";
    const paymentMethod = String(row.payment_method || "").trim();
    const createdAt = row.created_at ? String(row.created_at) : null;
    const updatedAt = row.updated_at ? String(row.updated_at) : createdAt;
    deliveryRevenue = roundMoney(deliveryRevenue + deliveryFee);
    if (paymentStatus === "Paid") {
      collectedRevenue = roundMoney(collectedRevenue + totalAmount);
      paidOrderCount += 1;
    } else if (paymentStatus === "Pending") {
      outstandingPayments = roundMoney(outstandingPayments + totalAmount);
      pendingOrderCount += 1;
    }
    if (refundStatus !== "None") {
      if (refundStatus === "Refunded") {
        totalRefunds = roundMoney(totalRefunds + refundAmount);
        refundCompletedCount += 1;
      } else if (refundStatus === "Refund Processing") {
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
        paymentMethod: paymentMethod || "\u2014",
        updatedAt,
        refundReference: ""
      });
    }
    const ledgerKey = `order:${id}`;
    if (!seenLedgerKeys.has(ledgerKey)) {
      seenLedgerKeys.add(ledgerKey);
      const displayStatus = paymentStatus === "Paid" ? "Success" : paymentStatus;
      ledger.push({
        id: `PAY-${orderNumber}`,
        source: "order",
        date: paymentStatus === "Paid" ? updatedAt : createdAt,
        transactionType: "order_payment",
        typeLabel: orderType === "reseller" ? "Reseller Order Payment" : "Order Payment",
        referenceId: orderNumber,
        orderId: orderNumber,
        withdrawalId: null,
        partyName: customerName,
        partyRole: orderType === "reseller" ? "reseller_order" : "customer",
        description: `${orderType === "reseller" ? "Reseller" : "Customer"} order payment (${orderStatus})`,
        amount: totalAmount,
        status: displayStatus,
        paymentStatus,
        paymentMethod: paymentMethod || "\u2014",
        paymentReference: ""
      });
    }
  }
  for (const row of txnsRes.rows) {
    const id = String(row.id || "");
    if (!id) continue;
    const ledgerKey = `wallet:${id}`;
    if (seenLedgerKeys.has(ledgerKey)) continue;
    seenLedgerKeys.add(ledgerKey);
    const resellerId = String(row.reseller_id || "");
    const reseller = resellerMap.get(resellerId);
    const txType = String(row.transaction_type || "").trim();
    const referenceId = String(row.reference_id || "").trim();
    const isOrderTx = txType === "order_earning" || txType === "order_reversal";
    const isWithdrawalTx = txType === "withdrawal_reserve" || txType === "withdrawal_release" || txType === "payout";
    const wdRow = isWithdrawalTx ? withdrawalByNumber.get(referenceId) : void 0;
    ledger.push({
      id: `WTX-${id.slice(0, 8).toUpperCase()}`,
      source: "wallet",
      date: row.created_at ? String(row.created_at) : null,
      transactionType: txType || "adjustment",
      typeLabel: formatWalletTypeLabel(txType),
      referenceId,
      orderId: isOrderTx && referenceId ? referenceId : null,
      withdrawalId: isWithdrawalTx && referenceId ? referenceId : null,
      partyName: reseller?.resellerName || "Reseller",
      partyRole: "reseller",
      description: String(row.description || formatWalletTypeLabel(txType)).trim(),
      amount: roundMoney(row.amount),
      status: String(row.status || "Completed"),
      paymentStatus: "",
      paymentMethod: wdRow ? String(wdRow.payout_method || "") : "",
      paymentReference: wdRow ? String(wdRow.payment_reference || "") : ""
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
  const seenSaleIds = /* @__PURE__ */ new Set();
  const commissions = [];
  let totalEarnedCommissions = 0;
  let totalPendingCommissions = 0;
  let totalReversedCommissions = 0;
  for (const row of salesRes.rows) {
    const id = String(row.id || "");
    if (!id || seenSaleIds.has(id)) continue;
    seenSaleIds.add(id);
    const resellerId = String(row.reseller_id || "");
    const reseller = resellerMap.get(resellerId);
    const rawOrder = row.orders;
    const order = Array.isArray(rawOrder) ? rawOrder[0] : rawOrder;
    const grossSale = roundMoney(row.gross_sale);
    const wholesaleCost = roundMoney(row.wholesale_cost);
    const commissionAmount = roundMoney(row.earning_amount);
    const status = String(row.sale_status || "Pending");
    const orderValue = roundMoney(order?.total_amount ?? grossSale);
    if (status === "Earned" || status === "Paid") {
      totalEarnedCommissions = roundMoney(totalEarnedCommissions + commissionAmount);
    } else if (status === "Pending" || status === "Reserved") {
      totalPendingCommissions = roundMoney(totalPendingCommissions + commissionAmount);
    } else if (status === "Reversed") {
      totalReversedCommissions = roundMoney(totalReversedCommissions + Math.abs(commissionAmount));
    }
    commissions.push({
      id,
      resellerId,
      resellerCode: reseller?.resellerCode || "",
      resellerName: reseller?.resellerName || "Reseller",
      orderId: String(order?.order_number || row.order_id || ""),
      orderValue,
      grossSale,
      wholesaleCost,
      commissionAmount,
      status,
      earningDate: row.credited_at ? String(row.credited_at) : row.created_at ? String(row.created_at) : null,
      createdAt: row.created_at ? String(row.created_at) : null,
      orderStatus: String(order?.order_status || ""),
      paymentStatus: String(order?.payment_status || "")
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
      totalReversedCommissions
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
        withdrawals: withdrawalsRes.truncated
      },
      generatedAt: (/* @__PURE__ */ new Date()).toISOString()
    }
  });
});
adminRouter.get("/withdrawals", async (req, res) => {
  const status = String(req.query.status || "all").trim();
  const resellerId = String(req.query.resellerId || "").trim();
  let query = req.auth.client.from("reseller_withdrawal_requests").select(
    "id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at, reseller_profiles(id, reseller_code, business_name, phone, profiles(full_name, email, phone))"
  ).order("created_at", { ascending: false }).limit(300);
  if (["Pending", "Paid", "Rejected"].includes(status)) {
    query = query.eq("status", status);
  }
  if (resellerId) {
    query = query.eq("reseller_id", resellerId);
  }
  const { data, error } = await query;
  if (error) {
    console.error("[TechVault Admin Withdrawals] Failed to load withdrawals:", {
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      withdrawalsEnabled: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? "Withdrawal requests table missing. Apply migration 010_reseller_withdrawal_system.sql." : "Failed to load withdrawal requests."
    });
  }
  return res.json({
    ok: true,
    withdrawalsEnabled: true,
    withdrawals: (data || []).map(mapWithdrawalRequestRow)
  });
});
adminRouter.post("/withdrawals/:id/review", async (req, res) => {
  const withdrawalId = String(req.params.id || "").trim();
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(withdrawalId)) {
    return res.status(400).json({ ok: false, error: "Valid withdrawal UUID is required." });
  }
  const parsed = withdrawalReviewSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const { action, paymentReference, adminNote, rejectionReason } = parsed.data;
  const rpcName = action === "mark_paid" ? "admin_mark_withdrawal_paid_atomic" : "admin_reject_withdrawal_atomic";
  const rpcArgs = action === "mark_paid" ? {
    p_withdrawal_id: withdrawalId,
    p_payment_reference: paymentReference || "",
    p_admin_note: adminNote || ""
  } : {
    p_withdrawal_id: withdrawalId,
    p_rejection_reason: rejectionReason.trim(),
    p_admin_note: adminNote || ""
  };
  const { data, error } = await req.auth.client.rpc(rpcName, rpcArgs);
  if (error) {
    console.error("[TechVault Admin Withdrawal Review] RPC error:", {
      withdrawalId,
      action,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: error.message || "Failed to process withdrawal request."
    });
  }
  const result = data || {};
  return res.json({
    ok: true,
    idempotentReplay: Boolean(result.idempotent_replay),
    withdrawal: result.request ? mapWithdrawalRequestRow(result.request) : null,
    availableBalance: Number(result.availableBalance ?? 0),
    reservedBalance: Number(result.reservedBalance ?? 0),
    withdrawnTotal: Number(result.withdrawnTotal ?? 0)
  });
});
adminRouter.get("/resellers/:id/products", async (req, res) => {
  const resellerId = String(req.params.id || "").trim();
  if (!resellerId) return res.status(400).json({ ok: false, error: "Reseller ID required." });
  const client = req.auth.client;
  const [resellerRes, productsRes, assignmentsRes] = await Promise.all([
    client.from("reseller_profiles").select("id").eq("id", resellerId).maybeSingle(),
    client.from("products").select("id, name, sku, brand_name, category_slug, image_url, price, reseller_price, stock_quantity, is_active, product_status").eq("is_active", true).order("created_at", { ascending: false }),
    client.from("reseller_products").select("id, product_id, custom_wholesale_price, is_enabled, created_at").eq("reseller_id", resellerId)
  ]);
  if (resellerRes.error) {
    return res.status(isSchemaMissingError(resellerRes.error) ? 503 : 400).json({
      ok: false,
      error: resellerRes.error.message || "Failed to verify reseller."
    });
  }
  if (!resellerRes.data) {
    return res.status(404).json({ ok: false, error: "Reseller profile not found." });
  }
  const firstErr = productsRes.error || assignmentsRes.error;
  if (firstErr) {
    return res.status(isSchemaMissingError(firstErr) ? 503 : 500).json({
      ok: false,
      error: firstErr.message || "Failed to load reseller product assignments."
    });
  }
  const assignByProduct = /* @__PURE__ */ new Map();
  for (const row of assignmentsRes.data || []) {
    assignByProduct.set(String(row.product_id), {
      id: String(row.id),
      isEnabled: row.is_enabled !== false,
      customWholesalePrice: row.custom_wholesale_price !== null && row.custom_wholesale_price !== void 0 ? Number(row.custom_wholesale_price) : null,
      createdAt: row.created_at || null
    });
  }
  const items = (productsRes.data || []).map((p) => {
    const price = Number(p.price || 0);
    const resellerPrice = Number(p.reseller_price || Math.round(price * 0.9));
    return {
      id: p.id,
      name: p.name,
      sku: p.sku || "",
      brand: p.brand_name || "",
      category: p.category_slug || "",
      image: p.image_url || "",
      price,
      resellerPrice,
      stock: Number(p.stock_quantity ?? 0),
      isActive: p.is_active !== false,
      productStatus: p.product_status || "Active",
      assignment: assignByProduct.get(String(p.id)) || null
    };
  });
  return res.json({ ok: true, resellerId, products: items });
});
adminRouter.put("/resellers/:id/products/:productId", async (req, res) => {
  const resellerId = String(req.params.id || "").trim();
  const productId = String(req.params.productId || "").trim();
  if (!resellerId || !productId) {
    return res.status(400).json({ ok: false, error: "Reseller ID and Product ID are required." });
  }
  const parsed = resellerProductAssignSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const client = req.auth.client;
  const [resellerRes, productRes] = await Promise.all([
    client.from("reseller_profiles").select("id, business_name").eq("id", resellerId).maybeSingle(),
    client.from("products").select("id, name").eq("id", productId).maybeSingle()
  ]);
  if (!resellerRes.data) return res.status(404).json({ ok: false, error: "Reseller profile not found." });
  if (!productRes.data) return res.status(404).json({ ok: false, error: "Product not found." });
  const customPrice = parsed.data.customWholesalePrice === void 0 || parsed.data.customWholesalePrice === null ? null : Number(parsed.data.customWholesalePrice);
  const { data, error } = await client.from("reseller_products").upsert(
    {
      reseller_id: resellerId,
      product_id: productId,
      is_enabled: parsed.data.isEnabled !== false,
      custom_wholesale_price: customPrice
    },
    { onConflict: "reseller_id,product_id" }
  ).select("id, reseller_id, product_id, custom_wholesale_price, is_enabled, created_at").single();
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to save product assignment."
    });
  }
  await logAdminAction(
    req,
    "assign_reseller_product",
    `${resellerRes.data.business_name || resellerId} \u2192 ${productRes.data.name}`,
    `Updated reseller product assignment (enabled: ${data.is_enabled}, custom_wholesale_price: ${data.custom_wholesale_price ?? "default"})`,
    {
      resellerId,
      productId,
      isEnabled: data.is_enabled,
      customWholesalePrice: data.custom_wholesale_price
    },
    "reseller_product",
    data.id
  );
  return res.json({
    ok: true,
    assignment: {
      id: data.id,
      resellerId: data.reseller_id,
      productId: data.product_id,
      isEnabled: data.is_enabled !== false,
      customWholesalePrice: data.custom_wholesale_price !== null && data.custom_wholesale_price !== void 0 ? Number(data.custom_wholesale_price) : null,
      createdAt: data.created_at || null
    }
  });
});
adminRouter.delete("/resellers/:id/products/:productId", async (req, res) => {
  const resellerId = String(req.params.id || "").trim();
  const productId = String(req.params.productId || "").trim();
  if (!resellerId || !productId) {
    return res.status(400).json({ ok: false, error: "Reseller ID and Product ID are required." });
  }
  const client = req.auth.client;
  const { error } = await client.from("reseller_products").delete().eq("reseller_id", resellerId).eq("product_id", productId);
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to remove product assignment."
    });
  }
  await logAdminAction(
    req,
    "unassign_reseller_product",
    `${resellerId} \u2192 ${productId}`,
    `Removed product "${productId}" assignment from reseller "${resellerId}"`,
    { resellerId, productId },
    "reseller_product",
    productId
  );
  return res.json({ ok: true });
});
adminRouter.get("/resellers/:id/wallet", async (req, res) => {
  const resellerId = String(req.params.id || "").trim();
  if (!resellerId) {
    return res.status(400).json({ ok: false, error: "Reseller ID required." });
  }
  const client = req.auth.client;
  const [profileRes, salesRes, txnsRes, withdrawalsRes] = await Promise.all([
    client.from("reseller_profiles").select(
      "id, reseller_code, business_name, available_balance, pending_earnings, total_earnings, reserved_balance, withdrawn_total, total_sales, total_orders, payout_method, payout_account, profiles(full_name, email, phone, city)"
    ).eq("id", resellerId).maybeSingle(),
    client.from("reseller_sales").select(
      "id, reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status, credited_at, created_at, updated_at, orders(order_number, order_status, payment_status)"
    ).eq("reseller_id", resellerId).order("created_at", { ascending: false }).limit(200),
    client.from("wallet_transactions").select("id, reseller_id, reference_id, transaction_type, amount, status, description, created_at").eq("reseller_id", resellerId).order("created_at", { ascending: false }).limit(300),
    client.from("reseller_withdrawal_requests").select(
      "id, withdrawal_number, reseller_id, user_id, amount, status, payout_method, payout_account, note, payment_reference, admin_note, rejection_reason, processed_by, processed_at, created_at, updated_at"
    ).eq("reseller_id", resellerId).order("created_at", { ascending: false }).limit(200)
  ]);
  const queryErrors = [
    { query: "reseller_profiles", error: profileRes.error },
    { query: "reseller_sales", error: salesRes.error },
    { query: "wallet_transactions", error: txnsRes.error },
    { query: "reseller_withdrawal_requests", error: withdrawalsRes.error }
  ].filter((entry) => entry.error);
  if (queryErrors.length > 0) {
    const first = queryErrors[0];
    console.error("[TechVault Admin Reseller Wallet] Failed to load wallet:", {
      resellerId,
      failingQueries: queryErrors.map((e) => ({
        query: e.query,
        code: e.error?.code,
        message: e.error?.message,
        details: e.error?.details,
        hint: e.error?.hint
      }))
    });
    return res.status(isSchemaMissingError(first.error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(first.error),
      error: isSchemaMissingError(first.error) ? `Migration 010 schema missing on ${first.query}. Apply 010_reseller_withdrawal_system.sql first.` : "Failed to load reseller wallet."
    });
  }
  if (!profileRes.data) {
    return res.status(404).json({ ok: false, error: "Reseller not found." });
  }
  const p = profileRes.data;
  const profileRow = Array.isArray(p.profiles) ? p.profiles[0] : p.profiles;
  return res.json({
    ok: true,
    schemaVersion: "010",
    wallet: {
      resellerId: p.id,
      resellerCode: p.reseller_code || "",
      businessName: p.business_name || profileRow?.full_name || "",
      email: profileRow?.email || "",
      availableBalance: Number(p.available_balance || 0),
      pendingEarnings: Number(p.pending_earnings || 0),
      totalEarnings: Number(p.total_earnings || 0),
      reservedBalance: Number(p.reserved_balance || 0),
      withdrawnTotal: Number(p.withdrawn_total || 0),
      totalSales: Number(p.total_sales || 0),
      totalOrders: Number(p.total_orders || 0),
      payoutMethod: p.payout_method || "bKash",
      payoutAccount: p.payout_account || ""
    },
    features: {
      withdrawalsEnabled: true,
      reservedCommissionEnabled: false,
      twoStepPayoutConfirmationEnabled: false
    },
    sales: (salesRes.data || []).map(mapResellerSaleRow),
    withdrawals: (withdrawalsRes.data || []).map(mapWithdrawalRequestRow),
    transactions: (txnsRes.data || []).map(mapWalletTransactionRow)
  });
});
adminRouter.post("/resellers/:id/wallet-adjustment", async (req, res) => {
  if (String(req.body?.transactionType || "").trim().toLowerCase() === "payout") {
    return res.status(400).json({
      ok: false,
      error: "Direct manual payouts are disabled. Use the reseller withdrawal request and Mark Paid workflow."
    });
  }
  const parsed = walletAdjustmentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const resellerId = String(req.params.id || "").trim();
  if (!resellerId) {
    return res.status(400).json({ ok: false, error: "Reseller ID required." });
  }
  const transactionType = parsed.data.transactionType || "adjustment";
  const rawRef = (parsed.data.referenceId || parsed.data.idempotencyKey || "").trim();
  const referenceId = rawRef || `${transactionType.toUpperCase()}-${crypto4.randomUUID()}`;
  const description = (parsed.data.description || parsed.data.reason || "").trim();
  const { data, error } = await req.auth.client.rpc("record_reseller_wallet_adjustment_atomic", {
    p_reseller_id: resellerId,
    p_reference_id: referenceId,
    p_transaction_type: transactionType,
    p_amount: parsed.data.amount,
    p_description: description
  });
  if (error) {
    console.error("[TechVault Admin Wallet Adjustment] RPC error:", {
      resellerId,
      transactionType,
      referenceId,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint
    });
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Wallet adjustment failed."
    });
  }
  return res.status(201).json({
    ok: true,
    result: data,
    referenceId,
    transactionType
  });
});
adminRouter.get("/reseller-applications", async (req, res) => {
  const q = sanitizeSearch(req.query.q);
  const status = String(req.query.status || "all").trim().toLowerCase();
  let query = req.auth.client.from("reseller_applications").select("*").order("created_at", { ascending: false }).limit(200);
  if (status && ["pending", "approved", "rejected"].includes(status)) {
    query = query.eq("application_status", status);
  }
  if (q) {
    query = query.or(`full_name.ilike.%${q}%,email.ilike.%${q}%,phone.ilike.%${q}%,business_name.ilike.%${q}%`);
  }
  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? "Reseller applications table not migrated yet. Run migration 008." : "Failed to load reseller applications."
    });
  }
  return res.json({
    ok: true,
    applications: (data || []).map((row) => ({
      id: row.id,
      userId: row.user_id,
      fullName: row.full_name || "",
      businessName: row.business_name || "",
      email: row.email || "",
      phone: row.phone || "",
      division: row.division || "",
      city: row.city || "",
      address: row.address || "",
      status: row.application_status || "pending",
      adminNote: row.admin_note || "",
      reviewedBy: row.reviewed_by || null,
      reviewedAt: row.reviewed_at || null,
      createdAt: row.created_at || "",
      updatedAt: row.updated_at || ""
    }))
  });
});
adminRouter.post("/reseller-applications/:id/review", async (req, res) => {
  const appId = String(req.params.id || "").trim();
  const decision = String(req.body?.decision || "").trim().toLowerCase();
  const note = String(req.body?.adminNote || "").trim().slice(0, 500);
  if (!["approved", "rejected"].includes(decision)) {
    return res.status(400).json({ ok: false, error: 'Decision must be "approved" or "rejected".' });
  }
  const { data, error } = await req.auth.client.rpc("review_reseller_application", {
    p_application_id: appId,
    p_decision: decision,
    p_admin_note: note
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to review reseller application."
    });
  }
  return res.json({ ok: true, result: data });
});
adminRouter.post("/users/:id/grant-admin", async (req, res) => {
  const targetUserId = String(req.params.id || "").trim();
  const note = String(req.body?.note || "").trim().slice(0, 300);
  if (!/^[0-9a-f-]{8,}$/i.test(targetUserId)) {
    return res.status(400).json({ ok: false, error: "Valid user UUID required." });
  }
  const { data, error } = await req.auth.client.rpc("grant_admin_role", {
    p_target_user_id: targetUserId,
    p_note: note
  });
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || "Failed to grant admin role."
    });
  }
  return res.json({ ok: true, result: data });
});
adminRouter.get("/banners", async (req, res) => {
  const placement = String(req.query.placement || "").trim();
  let query = req.auth.client.from("banners").select("*").order("display_order", { ascending: true });
  if (placement) query = query.eq("placement", placement);
  const { data, error } = await query;
  if (error) return res.status(500).json({ ok: false, error: "Failed to load banners." });
  return res.json({ ok: true, banners: data || [] });
});
adminRouter.post("/banners", async (req, res) => {
  const parsed = bannerUpsertSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const b = parsed.data;
  const id = b.id || `hero-${Date.now()}`;
  const { data, error } = await req.auth.client.from("banners").upsert({
    id,
    title: b.title,
    image_url: b.imageUrl,
    cta_link: b.ctaLink,
    backdrop: b.backdrop,
    theme: b.theme,
    placement: b.placement,
    is_active: b.isActive,
    display_order: b.displayOrder
  }).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "upsert_banner",
    data.title,
    `Saved hero banner "${data.title}" (active: ${data.is_active})`,
    { bannerId: data.id, displayOrder: data.display_order },
    "banner",
    data.id
  );
  return res.status(201).json({ ok: true, banner: data });
});
adminRouter.patch("/banners/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  const body = req.body || {};
  const patch = {};
  if (typeof body.title === "string") patch.title = body.title.trim();
  if (typeof body.imageUrl === "string") patch.image_url = body.imageUrl.trim();
  if (typeof body.ctaLink === "string") patch.cta_link = body.ctaLink.trim();
  if (typeof body.backdrop === "string") patch.backdrop = body.backdrop.trim();
  if (body.theme === "light" || body.theme === "dark") patch.theme = body.theme;
  if (body.isActive !== void 0) patch.is_active = Boolean(body.isActive);
  if (body.displayOrder !== void 0) patch.display_order = Math.max(0, Math.floor(Number(body.displayOrder)));
  const { data, error } = await req.auth.client.from("banners").update(patch).eq("id", id).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_banner",
    data.title || id,
    `Updated banner "${data.title || id}" (${Object.keys(patch).join(", ")})`,
    { bannerId: id, changedFields: Object.keys(patch) },
    "banner",
    id
  );
  return res.json({ ok: true, banner: data });
});
adminRouter.delete("/banners/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  const { error } = await req.auth.client.from("banners").delete().eq("id", id);
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(req, "delete_banner", id, `Deleted banner ${id}`, { bannerId: id }, "banner", id);
  return res.json({ ok: true });
});
adminRouter.get("/reviews", async (req, res) => {
  const { data, error } = await req.auth.client.from("reviews").select("*").order("created_at", { ascending: false });
  if (error) return res.status(500).json({ ok: false, error: "Failed to load reviews." });
  return res.json({ ok: true, reviews: data || [] });
});
adminRouter.patch("/reviews/:id", async (req, res) => {
  const status = String(req.body?.status || "").trim();
  if (!["Pending", "Approved", "Rejected"].includes(status)) {
    return res.status(400).json({ ok: false, error: "Invalid review status." });
  }
  const { data, error } = await req.auth.client.from("reviews").update({ review_status: status }).eq("id", String(req.params.id)).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "moderate_review",
    data.product_id || data.id,
    `Set review status to "${status}"`,
    { reviewId: data.id, status },
    "review",
    data.id
  );
  return res.json({ ok: true, review: data });
});
adminRouter.post("/coupons", async (req, res) => {
  const parsed = couponSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  const c = parsed.data;
  const { data, error } = await req.auth.client.from("coupons").upsert({
    code: c.code.toUpperCase(),
    discount_type: c.discountType,
    value: c.value,
    min_spend: c.minSpend,
    max_discount: c.maxDiscount ?? null,
    usage_limit: c.usageLimit ?? null,
    expires_at: c.expiresAt || null,
    status: c.status
  }).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "upsert_coupon",
    data.code,
    `Saved coupon "${data.code}" (${data.discount_type} ${data.value})`,
    { code: data.code, status: data.status },
    "coupon",
    data.code
  );
  return res.status(201).json({ ok: true, coupon: data });
});
adminRouter.put("/settings/:key", async (req, res) => {
  const key = String(req.params.key || "").trim();
  if (!key || !/^[a-z0-9_]{2,60}$/i.test(key)) {
    return res.status(400).json({ ok: false, error: "Invalid setting key." });
  }
  const { data, error } = await req.auth.client.from("site_settings").upsert({
    key,
    value: req.body?.value ?? {},
    is_public: Boolean(req.body?.isPublic ?? true)
  }).select("*").single();
  if (error) return res.status(400).json({ ok: false, error: error.message });
  await logAdminAction(
    req,
    "update_site_setting",
    key,
    `Updated site setting "${key}"`,
    { key, isPublic: data.is_public },
    "setting",
    key
  );
  return res.json({ ok: true, setting: data });
});
adminRouter.get("/logs", async (req, res) => {
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 200), 500);
  const { data, error } = await req.auth.client.from("activity_logs").select("*").order("created_at", { ascending: false }).limit(limit);
  if (error) return res.status(500).json({ ok: false, error: "Failed to load logs." });
  return res.json({ ok: true, logs: data || [] });
});

// server.ts
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", 1);
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-XSS-Protection", "0");
    next();
  });
  app.use("/api/admin/uploads", express.json({ limit: "8mb" }));
  app.use("/api/profile/media", express.json({ limit: "8mb" }));
  app.use(express.json({ limit: "1mb" }));
  app.use(["/api/profile", "/api/cart", "/api/wishlist", "/api/reseller-applications", "/api/reseller", "/api/admin"], (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    res.setHeader("Pragma", "no-cache");
    next();
  });
  app.use("/api", publicRouter);
  app.use("/api", ordersRouter);
  app.use("/api/profile", profileRouter);
  app.use("/api/cart", cartRouter);
  app.use("/api/wishlist", wishlistRouter);
  app.use("/api/reseller-applications", resellerApplicationsRouter);
  app.use("/api/reseller", resellerRouter);
  app.use("/api/admin", adminRouter);
  app.use("/api", (_req, res) => {
    res.status(404).json({ ok: false, error: "API route not found." });
  });
  if (!serverEnv.isProd) {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== "true" },
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }
  app.listen(serverEnv.port, "0.0.0.0", () => {
    console.log(`TechVault server listening on http://localhost:${serverEnv.port} (${serverEnv.nodeEnv})`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start TechVault server:", err);
  process.exit(1);
});
