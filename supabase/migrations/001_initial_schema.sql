-- TechVault Production Schema Migration 001: Initial Relational Tables
-- Run this FIRST in Supabase SQL Editor (Project -> SQL Editor -> New Query).
-- Uses UUID PKs where appropriate, natural slugs/text codes for catalog compatibility,
-- strict foreign keys, CHECK constraints, UNIQUE constraints, and performance indexes.

create extension if not exists "pgcrypto";

-- =============================================================================
-- 1. PROFILES (extends auth.users)
-- =============================================================================
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text unique,
  full_name text not null default '',
  phone text not null default '',
  avatar_url text not null default '',
  city text not null default 'Dhaka',
  address text not null default '',
  saved_addresses jsonb not null default '[]'::jsonb,
  role text not null default 'customer' check (role in ('customer', 'reseller', 'admin')),
  account_status text not null default 'Active' check (account_status in ('Active', 'Pending Review', 'Suspended', 'Deactivated')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role on public.profiles (role);
create index if not exists idx_profiles_status on public.profiles (account_status);

-- =============================================================================
-- 2. CATEGORIES
-- =============================================================================
create table if not exists public.categories (
  id text primary key,
  slug text not null unique,
  name text not null,
  description text not null default '',
  icon text not null default 'Package',
  tint text not null default 'bg-blue-50/80 text-[#0b63ce] border-blue-100',
  image_url text not null default '',
  banner_image_url text not null default '',
  banner_title text not null default '',
  banner_subtitle text not null default '',
  subcategories jsonb not null default '[]'::jsonb,
  brands jsonb not null default '[]'::jsonb,
  highlights jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_categories_active_order on public.categories (is_active, display_order);

-- =============================================================================
-- 3. BRANDS
-- =============================================================================
create table if not exists public.brands (
  id text primary key,
  name text not null unique,
  tagline text not null default '',
  origin text not null default 'Global',
  logo_url text not null default '',
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_brands_active_order on public.brands (is_active, display_order);

-- =============================================================================
-- 4. PRODUCTS, IMAGES & VARIANTS
-- =============================================================================
create table if not exists public.products (
  id text primary key,
  slug text not null unique,
  sku text not null unique,
  name text not null,
  brand_id text references public.brands (id) on delete set null,
  brand_name text not null,
  category_slug text references public.categories (slug) on delete set null,
  subcategory text not null default '',
  description text not null default '',
  price numeric(12, 2) not null check (price >= 0),
  original_price numeric(12, 2) not null default 0 check (original_price >= 0),
  reseller_price numeric(12, 2) not null default 0 check (reseller_price >= 0),
  discount_percent integer not null default 0 check (discount_percent between 0 and 100),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  rating numeric(3, 2) not null default 4.8 check (rating between 0 and 5),
  review_count integer not null default 0 check (review_count >= 0),
  badge text not null default '',
  visual_type text not null default 'phone',
  image_url text not null default '',
  colors jsonb not null default '[]'::jsonb,
  storage_options jsonb not null default '[]'::jsonb,
  specifications jsonb not null default '{}'::jsonb,
  is_featured boolean not null default false,
  is_trending boolean not null default false,
  is_new_arrival boolean not null default false,
  is_best_selling boolean not null default false,
  is_flash_sale boolean not null default false,
  online_exclusive boolean not null default false,
  is_preorder boolean not null default false,
  is_active boolean not null default true,
  product_status text not null default 'Active' check (product_status in ('Active', 'Draft', 'Out of Stock', 'Archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_products_category_active on public.products (category_slug, is_active);
create index if not exists idx_products_brand_active on public.products (brand_id, is_active);
create index if not exists idx_products_price on public.products (price);
create index if not exists idx_products_flags on public.products (is_featured, is_trending, is_new_arrival, is_best_selling, is_flash_sale);

create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  image_url text not null,
  alt_text text not null default '',
  provider text not null default 'local' check (provider in ('local', 'supabase', 'cloudinary', 'external')),
  public_id text not null default '',
  display_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_images_product on public.product_images (product_id, display_order);

create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  sku text unique,
  color text not null default '',
  storage text not null default '',
  price_override numeric(12, 2) check (price_override is null or price_override >= 0),
  reseller_price_override numeric(12, 2) check (reseller_price_override is null or reseller_price_override >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_product_variants_product on public.product_variants (product_id);

-- =============================================================================
-- 5. COURIERS, DELIVERY ZONES & COUPONS
--    (couriers precedes delivery_zones so default_courier_id FK resolves cleanly)
-- =============================================================================
create table if not exists public.couriers (
  id text primary key,
  name text not null unique,
  phone text not null default '',
  coverage text not null default 'Nationwide',
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  manual_note text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.delivery_zones (
  id text primary key,
  name text not null,
  charge numeric(10, 2) not null default 60 check (charge >= 0),
  eta text not null default '24–72h',
  estimated_days integer not null default 3 check (estimated_days between 0 and 60),
  free_shipping_threshold numeric(12, 2) check (free_shipping_threshold is null or free_shipping_threshold >= 0),
  default_courier_id text references public.couriers (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.coupons (
  code text primary key,
  discount_type text not null check (discount_type in ('fixed', 'percent', 'shipping')),
  value numeric(12, 2) not null check (value >= 0),
  min_spend numeric(12, 2) not null default 0 check (min_spend >= 0),
  max_discount numeric(12, 2) check (max_discount is null or max_discount >= 0),
  usage_count integer not null default 0 check (usage_count >= 0),
  usage_limit integer check (usage_limit is null or usage_limit > 0),
  expires_at date,
  status text not null default 'Active' check (status in ('Active', 'Inactive', 'Expired')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (discount_type <> 'percent' or value <= 100)
);

-- =============================================================================
-- 6. RESELLER PROFILES & ASSIGNMENTS
-- =============================================================================
create table if not exists public.reseller_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references public.profiles (id) on delete cascade,
  reseller_code text not null unique,
  business_name text not null default '',
  phone text not null default '',
  city text not null default 'Dhaka',
  tier text not null default 'Starter' check (tier in ('Starter', 'Silver', 'Gold', 'Enterprise')),
  reseller_status text not null default 'Pending Review' check (reseller_status in ('Pending Review', 'Active', 'Suspended', 'Rejected')),
  total_orders integer not null default 0 check (total_orders >= 0),
  total_sales numeric(14, 2) not null default 0 check (total_sales >= 0),
  total_earnings numeric(14, 2) not null default 0 check (total_earnings >= 0),
  available_balance numeric(14, 2) not null default 0,
  pending_earnings numeric(14, 2) not null default 0,
  payout_method text not null default 'bKash',
  payout_account text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reseller_profiles_status on public.reseller_profiles (reseller_status);

create table if not exists public.reseller_products (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references public.reseller_profiles (id) on delete cascade,
  product_id text not null references public.products (id) on delete cascade,
  custom_wholesale_price numeric(12, 2) check (custom_wholesale_price is null or custom_wholesale_price >= 0),
  is_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (reseller_id, product_id)
);

-- =============================================================================
-- 7. ORDERS, ORDER ITEMS & TRACKING HISTORY
-- =============================================================================
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  order_type text not null default 'customer' check (order_type in ('customer', 'reseller')),
  user_id uuid references public.profiles (id) on delete set null,
  reseller_id uuid references public.reseller_profiles (id) on delete set null,
  delivery_zone_id text references public.delivery_zones (id) on delete set null,
  courier_id text references public.couriers (id) on delete set null,
  idempotency_key text,
  customer_name text not null,
  customer_email text not null default '',
  customer_phone text not null,
  shipping_address text not null,
  delivery_method text not null default '',
  courier_provider text not null default '',
  tracking_number text not null unique,
  estimated_delivery date,
  payment_method text not null default 'Cash on Delivery',
  payment_status text not null default 'Pending' check (payment_status in ('Pending', 'Paid', 'Failed', 'Refund Processing', 'Refunded')),
  order_status text not null default 'Order Placed' check (order_status in (
    'Order Placed',
    'Order Confirmed',
    'Processing',
    'Ready to Ship',
    'Shipped',
    'Out for Delivery',
    'Delivered',
    'Cancelled',
    'Failed Delivery',
    'Returned',
    'Refund Processing',
    'Refunded'
  )),
  refund_status text not null default 'None' check (refund_status in ('None', 'Refund Processing', 'Refunded', 'Rejected')),
  refund_amount numeric(12, 2) not null default 0 check (refund_amount >= 0),
  coupon_code text references public.coupons (code) on delete set null,
  subtotal numeric(12, 2) not null default 0 check (subtotal >= 0),
  discount_amount numeric(12, 2) not null default 0 check (discount_amount >= 0),
  delivery_fee numeric(10, 2) not null default 0 check (delivery_fee >= 0),
  total_amount numeric(12, 2) not null default 0 check (total_amount >= 0),
  reseller_cost_total numeric(12, 2) not null default 0 check (reseller_cost_total >= 0),
  reseller_profit_total numeric(12, 2) not null default 0,
  inventory_restored_at timestamptz,
  inventory_restored_by uuid references public.profiles (id) on delete set null,
  inventory_restored_reason text not null default '',
  internal_notes jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_orders_user on public.orders (user_id, created_at desc);
create index if not exists idx_orders_reseller on public.orders (reseller_id, created_at desc);
create index if not exists idx_orders_status on public.orders (order_status, created_at desc);
create index if not exists idx_orders_number on public.orders (order_number);
create unique index if not exists idx_orders_user_idempotency
  on public.orders (user_id, idempotency_key)
  where user_id is not null and idempotency_key is not null;

create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id text references public.products (id) on delete set null,
  variant_id uuid references public.product_variants (id) on delete set null,
  product_name_snapshot text not null,
  product_sku_snapshot text not null default '',
  variant_snapshot text not null default '',
  quantity integer not null check (quantity > 0),
  unit_price_snapshot numeric(12, 2) not null check (unit_price_snapshot >= 0),
  reseller_price_snapshot numeric(12, 2) not null default 0 check (reseller_price_snapshot >= 0),
  line_total numeric(12, 2) not null check (line_total >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_order_items_order on public.order_items (order_id);
create index if not exists idx_order_items_variant on public.order_items (variant_id) where variant_id is not null;

create table if not exists public.order_tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null,
  actor text not null default 'System',
  note text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_order_tracking_order on public.order_tracking_events (order_id, created_at asc);

-- =============================================================================
-- 8. RESELLER SALES & APPEND-ONLY WALLET LEDGER (Idempotent protection)
-- =============================================================================
create table if not exists public.reseller_sales (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references public.reseller_profiles (id) on delete restrict,
  order_id uuid not null unique references public.orders (id) on delete restrict,
  gross_sale numeric(12, 2) not null check (gross_sale >= 0),
  wholesale_cost numeric(12, 2) not null check (wholesale_cost >= 0),
  earning_amount numeric(12, 2) not null,
  sale_status text not null default 'Pending' check (sale_status in ('Pending', 'Earned', 'Reversed', 'Paid')),
  credited_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reseller_sales_reseller on public.reseller_sales (reseller_id, created_at desc);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  reseller_id uuid not null references public.reseller_profiles (id) on delete restrict,
  reference_id text not null,
  transaction_type text not null check (transaction_type in ('order_earning', 'order_reversal', 'payout', 'bonus', 'adjustment')),
  amount numeric(12, 2) not null check (amount::text not in ('NaN', 'Infinity', '-Infinity')),
  status text not null default 'Completed' check (status in ('Pending', 'Completed', 'Cancelled')),
  description text not null default '',
  created_at timestamptz not null default now(),
  unique (reference_id, transaction_type)
);

create index if not exists idx_wallet_txns_reseller on public.wallet_transactions (reseller_id, created_at desc);

-- =============================================================================
-- 9. REVIEWS & SUPPORT TICKETS
-- =============================================================================
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
  user_id uuid references public.profiles (id) on delete set null,
  customer_name text not null,
  rating integer not null check (rating between 1 and 5),
  title text not null default '',
  comment text not null,
  review_status text not null default 'Pending' check (review_status in ('Pending', 'Approved', 'Rejected')),
  is_reported boolean not null default false,
  report_reason text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_reviews_product_status on public.reviews (product_id, review_status);

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  ticket_number text not null unique,
  user_id uuid references public.profiles (id) on delete set null,
  source_role text not null default 'customer' check (source_role in ('customer', 'reseller', 'guest')),
  sender_name text not null,
  sender_email text not null default '',
  order_number text not null default '',
  subject text not null,
  message text not null,
  priority text not null default 'Normal' check (priority in ('Low', 'Normal', 'High')),
  status text not null default 'Open' check (status in ('Open', 'In Progress', 'Resolved', 'Closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_user on public.support_tickets (user_id, created_at desc);
create index if not exists idx_support_tickets_status on public.support_tickets (status, created_at desc);

-- =============================================================================
-- 10. BANNERS, SITE SETTINGS & ACTIVITY LOGS
-- =============================================================================
create table if not exists public.banners (
  id text primary key,
  title text not null,
  image_url text not null,
  cta_link text not null default '/shop',
  backdrop text not null default 'bg-slate-900',
  theme text not null default 'dark' check (theme in ('light', 'dark')),
  placement text not null default 'hero' check (placement in ('hero', 'promo_duo', 'announcement')),
  is_active boolean not null default true,
  display_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.site_settings (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  is_public boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null default 'System',
  actor_role text not null default 'system',
  action text not null,
  target text not null default '',
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_created on public.activity_logs (created_at desc);
