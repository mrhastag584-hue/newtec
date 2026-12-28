-- =============================================================================
-- TechVault Migration 013: Product Section Management & Direct Product Discounts
-- =============================================================================
-- Safe, standalone, additive, idempotent.
-- Built strictly on migrations 001–012.
--
-- What this migration DOES:
--   1. Adds public.products.homepage_sections (jsonb array of section IDs) with
--      CHECK constraint and GIN index, and idempotently backfills it from the
--      existing boolean flags (is_flash_sale, is_trending, is_new_arrival,
--      is_best_selling, is_featured). Excludes non-product section `tech_blogs`.
--   2. Adds direct-discount tracking columns to public.products:
--        - direct_discount_active boolean not null default false
--        - direct_discount_percent numeric(5, 2) not null default 0
--        - direct_discount_base_price numeric(12, 2)
--        - direct_discount_expires_at timestamptz
--      with safe CHECK constraints preventing invalid percentages or negatives.
--   3. Creates admin-only atomic RPCs:
--        - public.apply_product_discounts_atomic(text[], numeric, timestamptz)
--        - public.remove_product_discounts_atomic(text[])
--      Both preserve original base prices, prevent compounding/double-applying
--      discounts, validate percentages server-side, never modify reseller_price
--      or coupons, and write public.activity_logs audit records.
--   4. Reloads PostgREST schema cache.
--
-- What this migration intentionally does NOT touch:
--   - public.create_order_atomic()
--   - public.restore_order_inventory_internal() / _atomic()
--   - public.adjust_inventory_atomic() / save_product_variant_atomic()
--   - public.coupons (independent coupon system untouched)
--   - public.reseller_profiles / reseller_sales / wallet_transactions
--   - public.reseller_withdrawal_requests (Migration 010 untouched)
--   - products.reseller_price (wholesale reseller pricing untouched)
--   - Previously executed migrations 001–012
-- =============================================================================

-- =============================================================================
-- 1. PRODUCT HOMEPAGE SECTION ASSIGNMENTS
-- =============================================================================
alter table public.products
  add column if not exists homepage_sections jsonb not null default '[]'::jsonb;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_products_homepage_sections_array'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint chk_products_homepage_sections_array
      check (jsonb_typeof(homepage_sections) = 'array');
  end if;
end;
$$;

create index if not exists idx_products_homepage_sections_gin
  on public.products using gin (homepage_sections);

-- Idempotent one-time backfill for products that have legacy flags set
-- and no explicit homepage_sections recorded yet.
update public.products
set homepage_sections = (
  select coalesce(jsonb_agg(section_id), '[]'::jsonb)
  from (
    select 'special_offers' as section_id where is_flash_sale = true
    union all
    select 'trending_products' as section_id where is_trending = true
    union all
    select 'new_arrivals' as section_id where is_new_arrival = true
    union all
    select 'best_selling' as section_id where is_best_selling = true
    union all
    select 'featured_products' as section_id where is_featured = true
  ) s
)
where homepage_sections = '[]'::jsonb
  and (
    is_flash_sale = true
    or is_trending = true
    or is_new_arrival = true
    or is_best_selling = true
    or is_featured = true
  );

-- =============================================================================
-- 2. DIRECT PRODUCT DISCOUNT COLUMNS (INDEPENDENT OF COUPONS)
-- =============================================================================
alter table public.products
  add column if not exists direct_discount_active boolean not null default false,
  add column if not exists direct_discount_percent numeric(5, 2) not null default 0,
  add column if not exists direct_discount_base_price numeric(12, 2),
  add column if not exists direct_discount_expires_at timestamptz;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_products_direct_discount_percent'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint chk_products_direct_discount_percent
      check (direct_discount_percent >= 0 and direct_discount_percent <= 99.99);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_products_direct_discount_base_price'
      and conrelid = 'public.products'::regclass
  ) then
    alter table public.products
      add constraint chk_products_direct_discount_base_price
      check (direct_discount_base_price is null or direct_discount_base_price >= 0);
  end if;
end;
$$;

create index if not exists idx_products_direct_discount_active
  on public.products (direct_discount_active)
  where direct_discount_active = true;

-- =============================================================================
-- 3. ADMIN RPC: APPLY / UPDATE DIRECT PERCENTAGE DISCOUNT (SINGLE OR BULK)
--    Always calculates from the preserved base price to prevent compounding.
--    Skips products that already have the exact same active discount & expiry.
--    Never alters reseller_price, coupons, or inventory.
-- =============================================================================
create or replace function public.apply_product_discounts_atomic(
  p_product_ids text[],
  p_discount_percent numeric,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_pct numeric(5, 2);
  v_pid text;
  v_prod public.products%rowtype;
  v_base_price numeric(12, 2);
  v_discount_amount numeric(12, 2);
  v_final_price numeric(12, 2);
  v_updated jsonb := '[]'::jsonb;
  v_skipped_ids text[] := array[]::text[];
  v_updated_count integer := 0;
  v_skipped_count integer := 0;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_product_ids is null or coalesce(array_length(p_product_ids, 1), 0) = 0 then
    raise exception 'At least one product ID is required.';
  end if;

  if array_length(p_product_ids, 1) > 200 then
    raise exception 'Cannot apply discount to more than 200 products at once.';
  end if;

  if p_discount_percent is null or p_discount_percent <= 0 or p_discount_percent >= 100 then
    raise exception 'Discount percentage must be greater than 0 and less than 100.';
  end if;

  v_pct := round(p_discount_percent::numeric, 2);

  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'Discount expiry must be in the future.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  -- Deterministic lock order to prevent deadlocks
  for v_pid in
    select distinct trim(pid)
    from unnest(p_product_ids) as pid
    where pid is not null and trim(pid) <> ''
    order by trim(pid)
  loop
    select * into v_prod
    from public.products
    where id = v_pid
    for update;

    if not found then
      v_skipped_ids := array_append(v_skipped_ids, v_pid);
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    -- Prevent applying the exact same discount twice
    if v_prod.direct_discount_active = true
       and v_prod.direct_discount_percent = v_pct
       and v_prod.direct_discount_expires_at is not distinct from p_expires_at then
      v_skipped_ids := array_append(v_skipped_ids, v_pid);
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    -- Always preserve and compute from the original base price (never compound)
    if v_prod.direct_discount_active = true and v_prod.direct_discount_base_price is not null then
      v_base_price := v_prod.direct_discount_base_price;
    else
      v_base_price := v_prod.price;
    end if;

    if v_base_price <= 0 then
      v_skipped_ids := array_append(v_skipped_ids, v_pid);
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    v_discount_amount := round(v_base_price * (v_pct / 100.0), 2);
    v_final_price := greatest(0, round(v_base_price - v_discount_amount, 2));

    update public.products
    set direct_discount_active = true,
        direct_discount_percent = v_pct,
        direct_discount_base_price = v_base_price,
        direct_discount_expires_at = p_expires_at,
        original_price = v_base_price,
        price = v_final_price,
        discount_percent = least(99, greatest(0, round(v_pct)::integer)),
        updated_at = now()
    where id = v_pid
    returning * into v_prod;

    v_updated_count := v_updated_count + 1;
    v_updated := v_updated || jsonb_build_object(
      'id', v_prod.id,
      'basePrice', v_base_price,
      'discountPercent', v_pct,
      'discountAmount', v_discount_amount,
      'finalPrice', v_final_price,
      'expiresAt', p_expires_at
    );
  end loop;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    v_actor_name,
    'admin',
    'apply_direct_discount',
    format('%s product(s)', v_updated_count),
    jsonb_build_object(
      'discountPercent', v_pct,
      'expiresAt', p_expires_at,
      'updatedCount', v_updated_count,
      'skippedCount', v_skipped_count,
      'skippedIds', v_skipped_ids
    )
  );

  return jsonb_build_object(
    'ok', true,
    'updatedCount', v_updated_count,
    'skippedCount', v_skipped_count,
    'skippedIds', v_skipped_ids,
    'discountPercent', v_pct,
    'updated', v_updated
  );
end;
$$;

revoke all on function public.apply_product_discounts_atomic(text[], numeric, timestamptz) from public;
revoke execute on function public.apply_product_discounts_atomic(text[], numeric, timestamptz) from anon;
grant execute on function public.apply_product_discounts_atomic(text[], numeric, timestamptz) to authenticated;

-- =============================================================================
-- 4. ADMIN RPC: REMOVE DIRECT PRODUCT DISCOUNT (SINGLE OR BULK)
--    Restores the preserved original base price without modifying reseller_price.
-- =============================================================================
create or replace function public.remove_product_discounts_atomic(
  p_product_ids text[]
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_pid text;
  v_prod public.products%rowtype;
  v_restored_price numeric(12, 2);
  v_updated_count integer := 0;
  v_skipped_count integer := 0;
  v_updated jsonb := '[]'::jsonb;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_product_ids is null or coalesce(array_length(p_product_ids, 1), 0) = 0 then
    raise exception 'At least one product ID is required.';
  end if;

  if array_length(p_product_ids, 1) > 200 then
    raise exception 'Cannot remove discount from more than 200 products at once.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  for v_pid in
    select distinct trim(pid)
    from unnest(p_product_ids) as pid
    where pid is not null and trim(pid) <> ''
    order by trim(pid)
  loop
    select * into v_prod
    from public.products
    where id = v_pid
    for update;

    if not found or (v_prod.direct_discount_active = false and coalesce(v_prod.discount_percent, 0) = 0) then
      v_skipped_count := v_skipped_count + 1;
      continue;
    end if;

    v_restored_price := coalesce(
      v_prod.direct_discount_base_price,
      nullif(v_prod.original_price, 0),
      v_prod.price
    );

    update public.products
    set direct_discount_active = false,
        direct_discount_percent = 0,
        direct_discount_base_price = null,
        direct_discount_expires_at = null,
        price = v_restored_price,
        original_price = v_restored_price,
        discount_percent = 0,
        updated_at = now()
    where id = v_pid
    returning * into v_prod;

    v_updated_count := v_updated_count + 1;
    v_updated := v_updated || jsonb_build_object(
      'id', v_prod.id,
      'restoredPrice', v_restored_price
    );
  end loop;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    v_actor_name,
    'admin',
    'remove_direct_discount',
    format('%s product(s)', v_updated_count),
    jsonb_build_object(
      'updatedCount', v_updated_count,
      'skippedCount', v_skipped_count
    )
  );

  return jsonb_build_object(
    'ok', true,
    'updatedCount', v_updated_count,
    'skippedCount', v_skipped_count,
    'updated', v_updated
  );
end;
$$;

revoke all on function public.remove_product_discounts_atomic(text[]) from public;
revoke execute on function public.remove_product_discounts_atomic(text[]) from anon;
grant execute on function public.remove_product_discounts_atomic(text[]) to authenticated;

-- =============================================================================
-- 5. RELOAD POSTGREST SCHEMA CACHE
-- =============================================================================
notify pgrst, 'reload schema';
