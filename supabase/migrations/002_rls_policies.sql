-- TechVault Production Schema Migration 002: Row Level Security (RLS)
-- Run this SECOND in Supabase SQL Editor (after 001_initial_schema.sql).
-- Uses SECURITY DEFINER helper functions with fixed search_path to avoid recursive RLS lookups.
-- Direct client-side writes to orders, order_items, order_tracking_events, reseller_profiles,
-- reseller_sales, and wallet_transactions are disabled; mutations go strictly through atomic RPCs.

-- =============================================================================
-- 1. NON-RECURSIVE ROLE HELPERS
-- =============================================================================
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
      and p.account_status = 'Active'
  );
$$;

create or replace function public.current_reseller_id()
returns uuid
language sql
stable
security definer
set search_path = public, auth
as $$
  select r.id
  from public.reseller_profiles r
  join public.profiles p on p.id = r.user_id
  where r.user_id = auth.uid()
    and p.role = 'reseller'
    and p.account_status = 'Active'
    and r.reseller_status = 'Active'
  limit 1;
$$;

create or replace function public.is_active_reseller()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.reseller_profiles r
    join public.profiles p on p.id = r.user_id
    where r.user_id = auth.uid()
      and p.role = 'reseller'
      and p.account_status = 'Active'
      and r.reseller_status = 'Active'
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.current_reseller_id() from public;
revoke all on function public.is_active_reseller() from public;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.current_reseller_id() to authenticated;
grant execute on function public.is_active_reseller() to authenticated;

-- =============================================================================
-- 2. ENABLE RLS ON ALL TABLES
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.categories enable row level security;
alter table public.brands enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.delivery_zones enable row level security;
alter table public.couriers enable row level security;
alter table public.coupons enable row level security;
alter table public.reseller_profiles enable row level security;
alter table public.reseller_products enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_tracking_events enable row level security;
alter table public.reseller_sales enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.reviews enable row level security;
alter table public.support_tickets enable row level security;
alter table public.banners enable row level security;
alter table public.site_settings enable row level security;
alter table public.activity_logs enable row level security;

-- =============================================================================
-- 3. PROFILES POLICIES
-- =============================================================================
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_own_or_admin on public.profiles;
create policy profiles_update_own_or_admin on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

drop policy if exists profiles_admin_insert on public.profiles;
create policy profiles_admin_insert on public.profiles
  for insert
  with check (
    public.is_admin()
    or (
      auth.uid() is not null
      and id = auth.uid()
      and role = 'customer'
      and account_status = 'Active'
      and email is not distinct from nullif(lower(trim(coalesce(auth.jwt() ->> 'email', ''))), '')
    )
  );

revoke all on public.profiles from anon;
revoke delete on public.profiles from authenticated;
grant select, insert, update on public.profiles to authenticated;

-- =============================================================================
-- 4. CATALOG POLICIES (Global visibility enforced at DB layer!)
-- =============================================================================
drop policy if exists categories_public_read on public.categories;
create policy categories_public_read on public.categories
  for select using (is_active = true or public.is_admin());

drop policy if exists categories_admin_write on public.categories;
create policy categories_admin_write on public.categories
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists brands_public_read on public.brands;
create policy brands_public_read on public.brands
  for select using (is_active = true or public.is_admin());

drop policy if exists brands_admin_write on public.brands;
create policy brands_admin_write on public.brands
  for all using (public.is_admin()) with check (public.is_admin());

-- Products are visible to public ONLY if product + category + brand are active
drop policy if exists products_public_read on public.products;
create policy products_public_read on public.products
  for select using (
    public.is_admin()
    or (
      is_active = true
      and product_status = 'Active'
      and (category_slug is null or exists (
        select 1 from public.categories c where c.slug = products.category_slug and c.is_active = true
      ))
      and (brand_id is null or exists (
        select 1 from public.brands b where b.id = products.brand_id and b.is_active = true
      ))
    )
  );

drop policy if exists products_admin_write on public.products;
create policy products_admin_write on public.products
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists product_images_public_read on public.product_images;
create policy product_images_public_read on public.product_images
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.products p
      where p.id = product_images.product_id
        and p.is_active = true
        and p.product_status = 'Active'
        and (p.category_slug is null or exists (
          select 1 from public.categories c where c.slug = p.category_slug and c.is_active = true
        ))
        and (p.brand_id is null or exists (
          select 1 from public.brands b where b.id = p.brand_id and b.is_active = true
        ))
    )
  );

drop policy if exists product_images_admin_write on public.product_images;
create policy product_images_admin_write on public.product_images
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists product_variants_public_read on public.product_variants;
create policy product_variants_public_read on public.product_variants
  for select using (
    public.is_admin()
    or (
      is_active = true
      and exists (
        select 1 from public.products p
        where p.id = product_variants.product_id
          and p.is_active = true
          and p.product_status = 'Active'
          and (p.category_slug is null or exists (
            select 1 from public.categories c where c.slug = p.category_slug and c.is_active = true
          ))
          and (p.brand_id is null or exists (
            select 1 from public.brands b where b.id = p.brand_id and b.is_active = true
          ))
      )
    )
  );

drop policy if exists product_variants_admin_write on public.product_variants;
create policy product_variants_admin_write on public.product_variants
  for all using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- 5. DELIVERY, COURIERS & COUPONS
-- =============================================================================
drop policy if exists delivery_zones_public_read on public.delivery_zones;
create policy delivery_zones_public_read on public.delivery_zones
  for select using (is_active = true or public.is_admin());

drop policy if exists delivery_zones_admin_write on public.delivery_zones;
create policy delivery_zones_admin_write on public.delivery_zones
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists couriers_admin_all on public.couriers;
create policy couriers_admin_all on public.couriers
  for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.couriers from anon;

drop policy if exists coupons_active_read on public.coupons;
create policy coupons_active_read on public.coupons
  for select using (status = 'Active' or public.is_admin());

drop policy if exists coupons_admin_write on public.coupons;
create policy coupons_admin_write on public.coupons
  for all using (public.is_admin()) with check (public.is_admin());

-- =============================================================================
-- 6. RESELLER POLICIES
--    Direct client writes to financial tables (reseller_profiles, reseller_sales,
--    wallet_transactions) are revoked for BOTH normal users and client-side Admins.
--    Mutations must go through audited SECURITY DEFINER RPCs.
-- =============================================================================
drop policy if exists reseller_profiles_read on public.reseller_profiles;
create policy reseller_profiles_read on public.reseller_profiles
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists reseller_profiles_admin_write on public.reseller_profiles;
revoke all on public.reseller_profiles from anon;
revoke insert, update, delete on public.reseller_profiles from authenticated;

drop policy if exists reseller_products_read on public.reseller_products;
create policy reseller_products_read on public.reseller_products
  for select using (reseller_id = public.current_reseller_id() or public.is_admin());

drop policy if exists reseller_products_admin_write on public.reseller_products;
create policy reseller_products_admin_write on public.reseller_products
  for all using (public.is_admin()) with check (public.is_admin());
revoke all on public.reseller_products from anon;

drop policy if exists reseller_sales_read on public.reseller_sales;
create policy reseller_sales_read on public.reseller_sales
  for select using (reseller_id = public.current_reseller_id() or public.is_admin());

drop policy if exists reseller_sales_admin_write on public.reseller_sales;
revoke all on public.reseller_sales from anon;
revoke insert, update, delete on public.reseller_sales from authenticated;

drop policy if exists wallet_transactions_read on public.wallet_transactions;
create policy wallet_transactions_read on public.wallet_transactions
  for select using (reseller_id = public.current_reseller_id() or public.is_admin());

drop policy if exists wallet_transactions_admin_insert on public.wallet_transactions;
revoke all on public.wallet_transactions from anon;
revoke insert, update, delete on public.wallet_transactions from authenticated;

-- =============================================================================
-- 7. ORDERS, ITEMS & TRACKING
--    Read access is preserved for owners, active resellers, and active Admins.
--    Direct client writes (including from Admin JWTs) are revoked so all order
--    mutations must execute through atomic SECURITY DEFINER RPCs.
-- =============================================================================
drop policy if exists orders_select_own_or_admin on public.orders;
create policy orders_select_own_or_admin on public.orders
  for select using (
    public.is_admin()
    or user_id = auth.uid()
    or (reseller_id is not null and reseller_id = public.current_reseller_id())
  );

drop policy if exists orders_admin_write on public.orders;
revoke all on public.orders from anon;
revoke insert, update, delete on public.orders from authenticated;

drop policy if exists order_items_select_own_or_admin on public.order_items;
create policy order_items_select_own_or_admin on public.order_items
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
        and (o.user_id = auth.uid() or o.reseller_id = public.current_reseller_id())
    )
  );

drop policy if exists order_items_admin_write on public.order_items;
revoke all on public.order_items from anon;
revoke insert, update, delete on public.order_items from authenticated;

drop policy if exists tracking_events_select_own_or_admin on public.order_tracking_events;
create policy tracking_events_select_own_or_admin on public.order_tracking_events
  for select using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_tracking_events.order_id
        and (o.user_id = auth.uid() or o.reseller_id = public.current_reseller_id())
    )
  );

drop policy if exists tracking_events_admin_write on public.order_tracking_events;
revoke all on public.order_tracking_events from anon;
revoke insert, update, delete on public.order_tracking_events from authenticated;

-- =============================================================================
-- 8. REVIEWS & SUPPORT TICKETS
-- =============================================================================
drop policy if exists reviews_public_approved on public.reviews;
create policy reviews_public_approved on public.reviews
  for select using (review_status = 'Approved' or user_id = auth.uid() or public.is_admin());

drop policy if exists reviews_auth_insert_pending on public.reviews;
create policy reviews_auth_insert_pending on public.reviews
  for insert to authenticated
  with check (
    auth.uid() is not null
    and user_id = auth.uid()
    and review_status = 'Pending'
    and is_reported = false
    and report_reason = ''
    and exists (
      select 1 from public.profiles pr
      where pr.id = auth.uid()
        and pr.account_status = 'Active'
    )
    and exists (
      select 1 from public.products p
      where p.id = reviews.product_id
        and p.is_active = true
        and p.product_status = 'Active'
        and (p.category_slug is null or exists (
          select 1 from public.categories c where c.slug = p.category_slug and c.is_active = true
        ))
        and (p.brand_id is null or exists (
          select 1 from public.brands b where b.id = p.brand_id and b.is_active = true
        ))
    )
  );

drop policy if exists reviews_admin_write on public.reviews;
create policy reviews_admin_write on public.reviews
  for update using (public.is_admin()) with check (public.is_admin());

drop policy if exists reviews_admin_delete on public.reviews;
create policy reviews_admin_delete on public.reviews
  for delete using (public.is_admin());

revoke insert, update, delete on public.reviews from anon;

drop policy if exists support_tickets_read_own_or_admin on public.support_tickets;
create policy support_tickets_read_own_or_admin on public.support_tickets
  for select using (user_id = auth.uid() or public.is_admin());

drop policy if exists support_tickets_insert_any on public.support_tickets;
create policy support_tickets_insert_any on public.support_tickets
  for insert with check (
    public.is_admin()
    or (
      status = 'Open'
      and (
        (auth.uid() is null and user_id is null and source_role = 'guest')
        or (
          auth.uid() is not null
          and user_id = auth.uid()
          and (
            source_role = 'customer'
            or (source_role = 'reseller' and public.is_active_reseller())
          )
        )
      )
    )
  );

drop policy if exists support_tickets_admin_update on public.support_tickets;
create policy support_tickets_admin_update on public.support_tickets
  for update using (public.is_admin()) with check (public.is_admin());

revoke select, update, delete on public.support_tickets from anon;
revoke delete on public.support_tickets from authenticated;

-- =============================================================================
-- 9. BANNERS, SITE SETTINGS & ACTIVITY LOGS
-- =============================================================================
drop policy if exists banners_public_read on public.banners;
create policy banners_public_read on public.banners
  for select using (is_active = true or public.is_admin());

drop policy if exists banners_admin_write on public.banners;
create policy banners_admin_write on public.banners
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists site_settings_public_read on public.site_settings;
create policy site_settings_public_read on public.site_settings
  for select using (is_public = true or public.is_admin());

drop policy if exists site_settings_admin_write on public.site_settings;
create policy site_settings_admin_write on public.site_settings
  for all using (public.is_admin()) with check (public.is_admin());

drop policy if exists activity_logs_admin_read on public.activity_logs;
create policy activity_logs_admin_read on public.activity_logs
  for select to authenticated using (public.is_admin());

drop policy if exists activity_logs_admin_insert on public.activity_logs;
create policy activity_logs_admin_insert on public.activity_logs
  for insert to authenticated
  with check (
    public.is_admin()
    and actor_id = auth.uid()
    and actor_role = 'admin'
  );

revoke all on public.activity_logs from anon;
revoke update, delete on public.activity_logs from authenticated;
grant select, insert on public.activity_logs to authenticated;

-- Explicit least-privilege table grants matching the RLS policies above
grant usage on schema public to anon, authenticated;

grant select on public.categories, public.brands, public.products, public.product_images, public.product_variants, public.delivery_zones, public.coupons, public.banners, public.site_settings, public.reviews to anon, authenticated;
grant insert, update, delete on public.categories, public.brands, public.products, public.product_images, public.product_variants, public.delivery_zones, public.coupons, public.banners, public.site_settings, public.reviews to authenticated;

grant select, insert, update, delete on public.couriers, public.reseller_products to authenticated;
grant select on public.reseller_profiles, public.reseller_sales, public.wallet_transactions, public.orders, public.order_items, public.order_tracking_events to authenticated;

grant insert on public.support_tickets to anon, authenticated;
grant select, update on public.support_tickets to authenticated;

revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
revoke insert, update, delete on public.categories, public.brands, public.products, public.product_images, public.product_variants, public.delivery_zones, public.coupons, public.banners, public.site_settings from anon;
