-- =============================================================================
-- TechVault Migration 012: Additive Inventory Schema & Permission Repair
-- =============================================================================
-- Safe, standalone, additive, idempotent.
-- Built strictly on migrations 001–008 + already-applied migration 010.
--
-- What this migration DOES:
--   1. Restores SELECT permission for `authenticated` on public.product_variants
--      and public.product_images (RLS remains enabled and enforced; does NOT
--      grant anon access).
--   2. Seeds `inventory_config` in public.site_settings (ON CONFLICT DO NOTHING)
--      and creates public.get_inventory_config().
--   3. Adds public.order_items.returned_quantity INTEGER NOT NULL DEFAULT 0 with
--      CHECK (returned_quantity >= 0 AND returned_quantity <= quantity).
--   4. Creates public.inventory_transactions (immutable ledger) with indexes,
--      RLS, admin-only SELECT policy, explicit GRANT SELECT to `authenticated`,
--      and direct INSERT/UPDATE/DELETE revoked from `anon` and `authenticated`.
--   5. Creates public.order_return_events with index, RLS, own-or-admin SELECT
--      policy, explicit GRANT SELECT to `authenticated`, and direct
--      INSERT/UPDATE/DELETE revoked from `anon` and `authenticated`.
--   6. Creates public.sync_product_stock_from_variants() and trigger
--      trg_sync_product_stock_from_variants on public.product_variants
--      (NO automatic one-time stock backfill UPDATE; sets parent stock to 0
--      when the last active variant is deactivated, deleted, or moved away).
--   7. Replaces public.create_order_atomic(jsonb) strictly adapted from
--      Migration 003 so variant orders decrement ONLY product_variants
--      (letting trg_sync_product_stock_from_variants sync products once) and
--      non-variant orders decrement ONLY products. All other order, coupon,
--      locking, pricing, tracking, and reseller logic is preserved verbatim.
--   8. Creates internal-only public.restore_order_inventory_internal()
--      (idempotent, restores only quantity - returned_quantity, requires
--      Cancelled / Returned / Refunded status; Failed Delivery never restores;
--      raises an exception if a referenced product/variant no longer exists).
--   9. Creates admin-only public.adjust_inventory_atomic() and
--      public.save_product_variant_atomic() with exact audited signatures
--      (rejecting NULL or negative stock quantities).
--  10. Reloads PostgREST schema cache.
--
-- What this migration intentionally does NOT touch:
--   - public.reseller_profiles (wallet balance logic untouched)
--   - public.reseller_sales (commission logic untouched)
--   - public.wallet_transactions (constraints & transaction types untouched)
--   - public.reseller_withdrawal_requests (Migration 010 untouched)
--   - Any Migration 010 RPC or signature
--   - public.transition_order_status_atomic()
--   - public.confirm_order_payment_atomic()
--   - public.record_reseller_wallet_adjustment_atomic()
--   - public.process_order_return_atomic() (Option B-coupled; separate work)
--   - Migration 011 (remains unexecuted / untouched)
-- =============================================================================

-- =============================================================================
-- 1. RESTORE MISSING SELECT GRANTS ON EXISTING CATALOG TABLES (RLS ENFORCED)
-- =============================================================================
-- Note: Existing RLS policies in migration 002 remain enabled and enforced:
--   - product_variants_public_read
--   - product_images_public_read
-- Only `authenticated` is granted SELECT here; `anon` is intentionally omitted.
grant select on public.product_variants to authenticated;
grant select on public.product_images to authenticated;

-- =============================================================================
-- 2. INVENTORY CONFIGURATION SETTING & HELPER
-- =============================================================================
insert into public.site_settings (key, value, is_public)
values (
  'inventory_config',
  jsonb_build_object(
    'lowStockThreshold', 10
  ),
  false
)
on conflict (key) do nothing;

create or replace function public.get_inventory_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_val jsonb;
  v_threshold integer;
begin
  select value into v_val
  from public.site_settings
  where key = 'inventory_config';

  v_threshold := greatest(1, least(10000, coalesce((v_val ->> 'lowStockThreshold')::integer, 10)));

  return jsonb_build_object(
    'lowStockThreshold', v_threshold
  );
end;
$$;

revoke all on function public.get_inventory_config() from public, anon;
grant execute on function public.get_inventory_config() to authenticated;

-- =============================================================================
-- 3. ADD order_items.returned_quantity WITH SAFE CHECK CONSTRAINT
-- =============================================================================
alter table public.order_items
  add column if not exists returned_quantity integer not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_order_items_returned_qty_valid'
      and conrelid = 'public.order_items'::regclass
  ) then
    alter table public.order_items
      add constraint chk_order_items_returned_qty_valid
      check (returned_quantity >= 0 and returned_quantity <= quantity);
  end if;
end;
$$;

-- =============================================================================
-- 4. IMMUTABLE INVENTORY TRANSACTION LEDGER (public.inventory_transactions)
-- =============================================================================
create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete restrict,
  variant_id uuid references public.product_variants (id) on delete set null,
  order_id uuid references public.orders (id) on delete set null,
  transaction_type text not null check (transaction_type in (
    'initial_stock',
    'order_deduction',
    'order_cancellation_restore',
    'order_return_restore',
    'partial_return_restore',
    'manual_adjustment',
    'variant_sync'
  )),
  previous_stock integer not null,
  new_stock integer not null check (new_stock >= 0),
  adjustment_quantity integer not null,
  reason text not null default '',
  idempotency_key text,
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null default 'System',
  created_at timestamptz not null default now()
);

create index if not exists idx_inv_txns_product
  on public.inventory_transactions (product_id, created_at desc);
create index if not exists idx_inv_txns_variant
  on public.inventory_transactions (variant_id, created_at desc)
  where variant_id is not null;
create index if not exists idx_inv_txns_order
  on public.inventory_transactions (order_id)
  where order_id is not null;
create unique index if not exists idx_inv_txns_idempotency
  on public.inventory_transactions (idempotency_key)
  where idempotency_key is not null;

alter table public.inventory_transactions enable row level security;

drop policy if exists inventory_transactions_admin_read on public.inventory_transactions;
create policy inventory_transactions_admin_read on public.inventory_transactions
  for select to authenticated using (public.is_admin());

revoke all on public.inventory_transactions from public, anon, authenticated;
grant select on public.inventory_transactions to authenticated;

-- =============================================================================
-- 5. IDEMPOTENT RETURN EVENTS AUDIT TABLE (public.order_return_events)
-- =============================================================================
create table if not exists public.order_return_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  idempotency_key text not null unique,
  return_type text not null check (return_type in ('partial', 'full', 'exceptional_post_release')),
  items jsonb not null default '[]'::jsonb,
  units_restored integer not null default 0 check (units_restored >= 0),
  commission_reversed numeric(12, 2) not null default 0 check (commission_reversed >= 0),
  reason text not null default '',
  actor_id uuid references public.profiles (id) on delete set null,
  actor_name text not null default 'Admin',
  created_at timestamptz not null default now()
);

create index if not exists idx_order_return_events_order
  on public.order_return_events (order_id, created_at desc);

alter table public.order_return_events enable row level security;

drop policy if exists order_return_events_select_own_or_admin on public.order_return_events;
create policy order_return_events_select_own_or_admin on public.order_return_events
  for select to authenticated
  using (
    public.is_admin()
    or exists (
      select 1 from public.orders o
      where o.id = order_return_events.order_id
        and (o.user_id = auth.uid() or o.reseller_id = public.current_reseller_id())
    )
  );

revoke all on public.order_return_events from public, anon, authenticated;
grant select on public.order_return_events to authenticated;

-- =============================================================================
-- 6. VARIANT -> PARENT PRODUCT STOCK SYNC TRIGGER (NO ONE-TIME BACKFILL)
-- =============================================================================
-- Whenever a product has active variants (or its last active variant is
-- deactivated, deleted, or moved to another product), products.stock_quantity
-- is derived from SUM(active product_variants.stock_quantity), setting stock
-- to 0 when no active variants remain. Products that never had active variants
-- keep their own authoritative products.stock_quantity.
-- Note: Migration 009's one-time backfill UPDATE is intentionally omitted here.
create or replace function public.sync_product_stock_from_variants()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_parent_ids text[];
  v_pid text;
  v_active_count integer;
  v_variant_total integer;
  v_had_active_on_parent boolean;
begin
  if tg_op = 'INSERT' then
    v_parent_ids := array[new.product_id];
  elsif tg_op = 'DELETE' then
    v_parent_ids := array[old.product_id];
  elsif old.product_id is distinct from new.product_id then
    -- Lock and sync both old and new parent products in deterministic order
    if old.product_id < new.product_id then
      v_parent_ids := array[old.product_id, new.product_id];
    else
      v_parent_ids := array[new.product_id, old.product_id];
    end if;
  else
    v_parent_ids := array[new.product_id];
  end if;

  foreach v_pid in array v_parent_ids loop
    if v_pid is null then
      continue;
    end if;

    -- Serialize sync per parent product row
    perform 1 from public.products where id = v_pid for update;
    if not found then
      continue;
    end if;

    select count(*), coalesce(sum(stock_quantity), 0)
    into v_active_count, v_variant_total
    from public.product_variants
    where product_id = v_pid
      and is_active = true;

    v_had_active_on_parent :=
      (tg_op in ('DELETE', 'UPDATE') and old.product_id = v_pid and old.is_active = true);

    -- Sync when active variants exist, OR when the last active variant on this
    -- parent was deactivated, deleted, or moved away (sets parent stock to 0).
    if v_active_count > 0 or v_had_active_on_parent then
      update public.products
      set stock_quantity = v_variant_total,
          product_status = case
            when product_status in ('Draft', 'Archived') then product_status
            when v_variant_total <= 0 then 'Out of Stock'
            when product_status = 'Out of Stock' and is_active = true then 'Active'
            else product_status
          end,
          updated_at = now()
      where id = v_pid;
    end if;
  end loop;

  return coalesce(new, old);
end;
$$;

revoke all on function public.sync_product_stock_from_variants() from public, anon, authenticated;

drop trigger if exists trg_sync_product_stock_from_variants on public.product_variants;
create trigger trg_sync_product_stock_from_variants
  after insert or update of stock_quantity, is_active, product_id or delete on public.product_variants
  for each row execute function public.sync_product_stock_from_variants();

-- =============================================================================
-- 7. ADAPTED create_order_atomic() (FROM MIGRATION 003 — SINGLE STOCK SOURCE)
--    Preserves Migration 003 order creation, validation, auth, advisory locking,
--    delivery zones, coupons, pricing, reseller sale creation, tracking events,
--    signature, return JSON, and grants verbatim.
--    ONLY change vs Migration 003: when an active variant matches, decrement
--    ONLY product_variants.stock_quantity (trg_sync_product_stock_from_variants
--    syncs products.stock_quantity once) and validate stock against the variant.
--    When no variant is used, validate and decrement ONLY products.stock_quantity.
-- =============================================================================
create or replace function public.create_order_atomic(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_idempotency_key text;
  v_existing_order public.orders%rowtype;
  v_existing_item_count integer;
  v_order_type text;
  v_reseller_id uuid := null;
  v_reseller_status text;
  v_delivery_zone_id text;
  v_zone public.delivery_zones%rowtype;
  v_courier_id text := null;
  v_courier_name text := 'Manual Assignment Required';
  v_delivery_method text;
  v_customer_name text;
  v_customer_email text;
  v_profile_email text;
  v_customer_phone text;
  v_address text;
  v_payment_method text;
  v_coupon_code text;
  v_items jsonb;
  v_item jsonb;
  v_product_id text;
  v_product record;
  v_has_variants boolean;
  v_variant_id_raw text;
  v_variant_label text;
  v_variant record;
  v_variant_id uuid;
  v_variant_matched boolean;
  v_qty_raw text;
  v_qty integer;
  v_base_retail_price numeric(12, 2);
  v_base_wholesale_price numeric(12, 2);
  v_unit_price numeric(12, 2);
  v_reseller_unit_price numeric(12, 2);
  v_custom_wholesale numeric(12, 2);
  v_selling_price_raw text;
  v_requested_selling_price numeric(12, 2);
  v_account_status text;
  v_subtotal numeric(12, 2) := 0;
  v_reseller_cost numeric(12, 2) := 0;
  v_discount numeric(12, 2) := 0;
  v_delivery_fee numeric(10, 2) := 0;
  v_total numeric(12, 2) := 0;
  v_coupon record;
  v_order_id uuid;
  v_year text;
  v_order_number text;
  v_tracking_number text;
  v_item_count integer := 0;
  v_suffix text;
  v_attempt integer := 0;
  v_snapshot_variant text;
  v_snapshot_sku text;
  v_sale_id uuid;
begin
  -- Validate JSON payload type BEFORE extracting any keys
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid order payload.';
  end if;

  -- Require authenticated user (no anonymous guest checkout)
  if v_user_id is null then
    raise exception 'Authentication required to place orders.';
  end if;

  v_idempotency_key := trim(coalesce(p_payload ->> 'idempotency_key', ''));
  v_order_type := coalesce(nullif(lower(trim(p_payload ->> 'order_type')), ''), 'customer');
  v_delivery_zone_id := trim(coalesce(p_payload ->> 'delivery_zone_id', ''));
  v_customer_name := left(trim(coalesce(p_payload ->> 'customer_name', '')), 150);
  v_customer_phone := left(trim(coalesce(p_payload ->> 'customer_phone', '')), 40);
  v_address := left(trim(coalesce(p_payload ->> 'shipping_address', '')), 500);
  v_payment_method := left(coalesce(nullif(trim(p_payload ->> 'payment_method'), ''), 'Cash on Delivery'), 60);
  v_coupon_code := upper(trim(coalesce(p_payload ->> 'coupon_code', '')));
  v_items := coalesce(p_payload -> 'items', '[]'::jsonb);

  -- Require valid idempotency key to prevent duplicate orders, stock deduction, or coupon reuse
  if v_idempotency_key = '' or length(v_idempotency_key) < 8 or length(v_idempotency_key) > 128
     or v_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'A valid idempotency_key (8-128 chars: letters, digits, ., _, :, -) is required.';
  end if;

  -- Serialize concurrent retries of the same (user_id, idempotency_key)
  perform pg_advisory_xact_lock(hashtextextended(v_user_id::text || ':' || v_idempotency_key, 0));

  select * into v_existing_order
  from public.orders
  where user_id = v_user_id
    and idempotency_key = v_idempotency_key
  limit 1;

  if found then
    select coalesce(sum(quantity), 0) into v_existing_item_count
    from public.order_items
    where order_id = v_existing_order.id;

    return jsonb_build_object(
      'id', v_existing_order.id,
      'order_number', v_existing_order.order_number,
      'tracking_number', v_existing_order.tracking_number,
      'delivery_zone_id', v_existing_order.delivery_zone_id,
      'courier_id', v_existing_order.courier_id,
      'courier_provider', v_existing_order.courier_provider,
      'order_status', v_existing_order.order_status,
      'payment_status', v_existing_order.payment_status,
      'subtotal', v_existing_order.subtotal,
      'discount_amount', v_existing_order.discount_amount,
      'delivery_fee', v_existing_order.delivery_fee,
      'total_amount', v_existing_order.total_amount,
      'item_count', v_existing_item_count,
      'idempotent_replay', true
    );
  end if;

  select account_status, coalesce(email, '')
  into v_account_status, v_profile_email
  from public.profiles
  where id = v_user_id;

  if v_account_status is distinct from 'Active' then
    raise exception 'Active account required to place orders.';
  end if;

  if v_order_type not in ('customer', 'reseller') then
    raise exception 'Invalid order type.';
  end if;

  -- Never trust client-supplied email for customer orders; use authenticated profile email.
  -- Reseller orders may supply an end-customer email, falling back to the reseller's email.
  if v_order_type = 'customer' then
    v_customer_email := left(v_profile_email, 160);
  else
    v_customer_email := left(coalesce(nullif(lower(trim(p_payload ->> 'customer_email')), ''), v_profile_email), 160);
  end if;

  if v_customer_name = '' or v_customer_phone = '' or v_address = '' then
    raise exception 'Customer name, phone, and shipping address are required.';
  end if;

  if v_delivery_zone_id = '' then
    raise exception 'A valid delivery_zone_id is required.';
  end if;

  select * into v_zone
  from public.delivery_zones
  where id = v_delivery_zone_id
    and is_active = true;

  if not found then
    raise exception 'Selected delivery zone "%" is invalid or inactive.', v_delivery_zone_id;
  end if;

  if v_zone.default_courier_id is not null then
    select c.id, c.name
    into v_courier_id, v_courier_name
    from public.couriers c
    where c.id = v_zone.default_courier_id
      and c.status = 'Active';

    if not found then
      v_courier_id := null;
      v_courier_name := 'Manual Assignment Required';
    end if;
  end if;

  v_delivery_method := left(coalesce(nullif(trim(p_payload ->> 'delivery_method'), ''), v_zone.name), 120);

  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Order must contain at least one item.';
  end if;

  if exists (
    select 1
    from jsonb_array_elements(v_items) as t(elem)
    where jsonb_typeof(t.elem) <> 'object'
  ) then
    raise exception 'Each order item must be a valid JSON object.';
  end if;

  if v_order_type = 'reseller' then
    select r.id, r.reseller_status into v_reseller_id, v_reseller_status
    from public.reseller_profiles r
    join public.profiles p on p.id = r.user_id
    where r.user_id = v_user_id
      and p.role = 'reseller'
      and p.account_status = 'Active';

    if v_reseller_id is null or v_reseller_status <> 'Active' then
      raise exception 'Active approved reseller account required to place reseller orders.';
    end if;
  end if;

  -- Generate dynamic-year, cryptographically random, collision-safe order & tracking numbers
  v_year := to_char(timezone('UTC', now()), 'YYYY');
  loop
    v_attempt := v_attempt + 1;
    if v_attempt > 20 then
      raise exception 'Unable to generate a unique order number. Please retry.';
    end if;
    v_suffix := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    v_order_number := case
      when v_order_type = 'reseller' then 'RS-' || v_year || '-' || v_suffix
      else 'TV-' || v_year || '-' || v_suffix
    end;
    v_tracking_number := 'TRK-TV-' || v_year || '-' || v_suffix;

    exit when not exists (
      select 1 from public.orders
      where order_number = v_order_number or tracking_number = v_tracking_number
    );
  end loop;

  -- Create shell order row first (totals updated below after authoritative DB validation)
  insert into public.orders (
    order_number, order_type, user_id, reseller_id,
    delivery_zone_id, courier_id, idempotency_key,
    customer_name, customer_email, customer_phone, shipping_address,
    delivery_method, courier_provider, tracking_number,
    estimated_delivery, payment_method, payment_status, order_status
  )
  values (
    v_order_number, v_order_type, v_user_id, v_reseller_id,
    v_zone.id, v_courier_id, v_idempotency_key,
    v_customer_name, v_customer_email, v_customer_phone, v_address,
    v_delivery_method, v_courier_name, v_tracking_number,
    current_date + greatest(0, v_zone.estimated_days),
    v_payment_method,
    'Pending',
    'Order Placed'
  )
  returning id into v_order_id;

  -- Lock & validate each product and variant in deterministic order to avoid deadlocks
  for v_item in
    select t.elem
    from jsonb_array_elements(v_items) as t(elem)
    order by trim(coalesce(t.elem ->> 'product_id', '')), trim(coalesce(t.elem ->> 'variant_id', '')), trim(coalesce(t.elem ->> 'variant', ''))
  loop
    if jsonb_typeof(v_item -> 'product_id') is distinct from 'string' then
      raise exception 'Each order item must specify a string product_id.';
    end if;
    v_product_id := trim(coalesce(v_item ->> 'product_id', ''));
    if v_product_id = '' then
      raise exception 'Each order item must specify a product_id.';
    end if;

    if jsonb_typeof(v_item -> 'quantity') not in ('number', 'string') then
      raise exception 'Invalid item quantity type.';
    end if;
    v_qty_raw := trim(coalesce(v_item ->> 'quantity', ''));
    if v_qty_raw !~ '^[0-9]+$' or length(v_qty_raw) > 6 then
      raise exception 'Invalid item quantity.';
    end if;
    v_qty := v_qty_raw::integer;
    if v_qty <= 0 or v_qty > 100 then
      raise exception 'Invalid item quantity.';
    end if;

    select p.*
    into v_product
    from public.products p
    where p.id = v_product_id
    for update;

    if not found then
      raise exception 'Product not found: %', v_product_id;
    end if;

    if not v_product.is_active or v_product.product_status <> 'Active' then
      raise exception 'Product is currently unavailable: %', v_product.name;
    end if;

    if v_product.category_slug is not null and not exists (
      select 1 from public.categories c where c.slug = v_product.category_slug and c.is_active = true
    ) then
      raise exception 'Product category is currently unavailable: %', v_product.name;
    end if;

    if v_product.brand_id is not null and not exists (
      select 1 from public.brands b where b.id = v_product.brand_id and b.is_active = true
    ) then
      raise exception 'Product brand is currently unavailable: %', v_product.name;
    end if;

    -- Strict product variant validation: if active variants exist, a valid selected variant is REQUIRED
    v_variant_matched := false;
    v_variant_id := null;
    v_variant_id_raw := trim(coalesce(v_item ->> 'variant_id', ''));
    v_variant_label := trim(coalesce(v_item ->> 'variant', ''));

    select exists (
      select 1 from public.product_variants pv
      where pv.product_id = v_product.id and pv.is_active = true
    ) into v_has_variants;

    if v_has_variants then
      if v_variant_id_raw <> '' then
        if v_variant_id_raw !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
          raise exception 'Invalid variant identifier for "%".', v_product.name;
        end if;

        select pv.* into v_variant
        from public.product_variants pv
        where pv.id = v_variant_id_raw::uuid
          and pv.product_id = v_product.id
          and pv.is_active = true
        for update;

        if not found then
          raise exception 'Selected variant is unavailable for "%".', v_product.name;
        end if;
        v_variant_matched := true;
      elsif v_variant_label = '' or lower(v_variant_label) = 'standard' then
        raise exception 'A valid variant must be selected for "%".', v_product.name;
      else
        select pv.* into v_variant
        from public.product_variants pv
        where pv.product_id = v_product.id
          and pv.is_active = true
          and (
            lower(trim(both ' ' from concat_ws(' / ', nullif(pv.color, ''), nullif(pv.storage, '')))) = lower(v_variant_label)
            or lower(trim(both ' ' from concat_ws(' ', nullif(pv.color, ''), nullif(pv.storage, '')))) = lower(v_variant_label)
            or (pv.sku is not null and lower(pv.sku) = lower(v_variant_label))
            or (pv.color <> '' and pv.storage = '' and lower(pv.color) = lower(v_variant_label))
            or (pv.storage <> '' and pv.color = '' and lower(pv.storage) = lower(v_variant_label))
          )
        limit 1
        for update;

        if not found then
          raise exception 'Selected variant "%" was not found for "%".', v_variant_label, v_product.name;
        end if;
        v_variant_matched := true;
      end if;
    elsif v_variant_id_raw <> '' then
      raise exception 'Product "%" does not have active variants matching variant_id "%".', v_product.name, v_variant_id_raw;
    end if;

    if v_variant_matched then
      if v_variant.stock_quantity < v_qty then
        raise exception 'Insufficient stock for selected variant of "%" (available: %).',
          v_product.name, v_variant.stock_quantity;
      end if;
      v_variant_id := v_variant.id;
      v_base_retail_price := coalesce(v_variant.price_override, v_product.price);
      v_base_wholesale_price := coalesce(
        v_variant.reseller_price_override,
        case
          when v_product.reseller_price > 0 then v_product.reseller_price
          else round(v_base_retail_price * 0.90, 2)
        end
      );
      v_snapshot_variant := left(
        coalesce(
          nullif(v_variant_label, ''),
          nullif(concat_ws(' / ', nullif(v_variant.color, ''), nullif(v_variant.storage, '')), ''),
          'Variant'
        ),
        120
      );
      v_snapshot_sku := coalesce(nullif(v_variant.sku, ''), v_product.sku);
    else
      if v_product.stock_quantity < v_qty then
        raise exception 'Insufficient stock for % (available: %).', v_product.name, v_product.stock_quantity;
      end if;
      v_base_retail_price := v_product.price;
      v_base_wholesale_price := case
        when v_product.reseller_price > 0 then v_product.reseller_price
        else round(v_base_retail_price * 0.90, 2)
      end;
      v_snapshot_variant := left(coalesce(nullif(v_variant_label, ''), 'Standard'), 120);
      v_snapshot_sku := v_product.sku;
    end if;

    -- Authoritative server-side pricing
    if v_order_type = 'reseller' then
      v_custom_wholesale := null;
      select rp.custom_wholesale_price
      into v_custom_wholesale
      from public.reseller_products rp
      where rp.reseller_id = v_reseller_id
        and rp.product_id = v_product.id
        and rp.is_enabled = true;

      if not found then
        raise exception 'Product "%" is not assigned or enabled for this reseller.', v_product.name;
      end if;

      v_reseller_unit_price := coalesce(v_custom_wholesale, v_base_wholesale_price);
      if v_reseller_unit_price < 0 then
        raise exception 'Invalid wholesale price configured for "%".', v_product.name;
      end if;

      v_selling_price_raw := trim(coalesce(v_item ->> 'selling_price', ''));
      if v_selling_price_raw <> '' then
        if v_selling_price_raw !~ '^[0-9]{1,10}(\.[0-9]{1,2})?$' then
          raise exception 'Invalid selling price format for "%".', v_product.name;
        end if;
        v_requested_selling_price := v_selling_price_raw::numeric(12, 2);
        if v_requested_selling_price < v_reseller_unit_price then
          raise exception 'Selling price (%) for "%" cannot be below wholesale cost (%).',
            v_requested_selling_price, v_product.name, v_reseller_unit_price;
        end if;
        v_unit_price := v_requested_selling_price;
      else
        v_unit_price := greatest(v_reseller_unit_price, v_base_retail_price);
      end if;
    else
      v_reseller_unit_price := v_base_wholesale_price;
      v_unit_price := v_base_retail_price;
    end if;

    -- Single authoritative stock deduction:
    -- * Variant product: decrement product_variants ONLY; trigger
    --   trg_sync_product_stock_from_variants updates parent products.stock_quantity once.
    -- * Non-variant product: decrement products.stock_quantity directly.
    if v_variant_matched then
      update public.product_variants
      set stock_quantity = stock_quantity - v_qty
      where id = v_variant.id;
    else
      update public.products
      set stock_quantity = stock_quantity - v_qty,
          product_status = case when stock_quantity - v_qty = 0 then 'Out of Stock' else product_status end
      where id = v_product.id;
    end if;

    insert into public.order_items (
      order_id, product_id, variant_id, product_name_snapshot, product_sku_snapshot,
      variant_snapshot, quantity, unit_price_snapshot, reseller_price_snapshot, line_total
    )
    values (
      v_order_id, v_product.id, v_variant_id, v_product.name, v_snapshot_sku,
      v_snapshot_variant,
      v_qty, v_unit_price, v_reseller_unit_price, round(v_unit_price * v_qty, 2)
    );

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_reseller_cost := v_reseller_cost + round(v_reseller_unit_price * v_qty, 2);
    v_item_count := v_item_count + v_qty;
  end loop;

  -- Authoritative DB delivery fee calculation (no hardcoded text matching)
  if v_zone.free_shipping_threshold is not null and v_subtotal >= v_zone.free_shipping_threshold then
    v_delivery_fee := 0;
  else
    v_delivery_fee := v_zone.charge;
  end if;

  -- Server-side coupon validation (customer orders only)
  if v_order_type = 'customer' and v_coupon_code <> '' then
    select * into v_coupon
    from public.coupons
    where code = v_coupon_code
      and status = 'Active'
      and (expires_at is null or expires_at >= current_date)
      and (usage_limit is null or usage_count < usage_limit)
    for update;

    if found and v_subtotal >= v_coupon.min_spend then
      if v_coupon.discount_type = 'fixed' then
        v_discount := least(v_coupon.value, v_subtotal);
      elsif v_coupon.discount_type = 'percent' then
        v_discount := least(v_subtotal, round(v_subtotal * (least(v_coupon.value, 100) / 100.0), 2));
        if v_coupon.max_discount is not null then
          v_discount := least(v_discount, v_coupon.max_discount);
        end if;
      elsif v_coupon.discount_type = 'shipping' then
        v_delivery_fee := greatest(0, v_delivery_fee - v_coupon.value);
      end if;

      update public.coupons set usage_count = usage_count + 1 where code = v_coupon.code;
    else
      v_coupon_code := '';
    end if;
  else
    v_coupon_code := '';
  end if;

  v_total := greatest(0, v_subtotal - v_discount + v_delivery_fee);

  update public.orders
  set coupon_code = nullif(v_coupon_code, ''),
      subtotal = v_subtotal,
      discount_amount = v_discount,
      delivery_fee = v_delivery_fee,
      total_amount = v_total,
      reseller_cost_total = case when v_order_type = 'reseller' then v_reseller_cost else 0 end,
      reseller_profit_total = case when v_order_type = 'reseller' then greatest(0, v_subtotal - v_reseller_cost) else 0 end
  where id = v_order_id;

  insert into public.order_tracking_events (order_id, status, actor, note)
  values (
    v_order_id,
    'Order Placed',
    case when v_order_type = 'reseller' then 'Reseller' else 'Customer' end,
    'Order verified and created securely.'
  );

  -- Record pending reseller sale idempotently
  if v_order_type = 'reseller' and v_reseller_id is not null then
    v_sale_id := null;
    insert into public.reseller_sales (
      reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status
    )
    values (
      v_reseller_id, v_order_id, v_subtotal, v_reseller_cost, greatest(0, v_subtotal - v_reseller_cost), 'Pending'
    )
    on conflict (order_id) do nothing
    returning id into v_sale_id;

    if v_sale_id is not null then
      update public.reseller_profiles
      set total_orders = total_orders + 1,
          total_sales = total_sales + v_subtotal,
          pending_earnings = pending_earnings + greatest(0, v_subtotal - v_reseller_cost)
      where id = v_reseller_id;
    end if;
  end if;

  return jsonb_build_object(
    'id', v_order_id,
    'order_number', v_order_number,
    'tracking_number', v_tracking_number,
    'delivery_zone_id', v_zone.id,
    'courier_id', v_courier_id,
    'courier_provider', v_courier_name,
    'order_status', 'Order Placed',
    'payment_status', 'Pending',
    'subtotal', v_subtotal,
    'discount_amount', v_discount,
    'delivery_fee', v_delivery_fee,
    'total_amount', v_total,
    'item_count', v_item_count,
    'idempotent_replay', false
  );
end;
$$;

revoke all on function public.create_order_atomic(jsonb) from public;
revoke execute on function public.create_order_atomic(jsonb) from anon;
grant execute on function public.create_order_atomic(jsonb) to authenticated;

-- =============================================================================
-- 8. INTERNAL HELPER: IDEMPOTENT STOCK RESTORATION (INTERNAL-ONLY)
--    Restores only unreturned quantities (quantity - returned_quantity), respects
--    variant vs product authority, rejects Failed Delivery / active orders,
--    aborts if any referenced product or variant no longer exists, and writes
--    idempotent inventory_transactions audit rows.
-- =============================================================================
create or replace function public.restore_order_inventory_internal(
  p_order_id uuid,
  p_actor_id uuid,
  p_actor_name text,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_order public.orders%rowtype;
  v_item record;
  v_qty_to_restore integer;
  v_prev_stock integer;
  v_new_stock integer;
  v_restored_items integer := 0;
  v_restored_units integer := 0;
  v_tx_type text;
  v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'Inventory restored after order cancellation/return.'), 300);
  v_actor text := left(coalesce(nullif(trim(p_actor_name), ''), 'Admin'), 120);
begin
  select * into v_order
  from public.orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Order not found.';
  end if;

  if v_order.inventory_restored_at is not null then
    return jsonb_build_object(
      'restored', false,
      'reason', 'already_restored',
      'restored_at', v_order.inventory_restored_at,
      'restored_items', 0,
      'restored_units', 0
    );
  end if;

  if v_order.order_status not in ('Cancelled', 'Returned', 'Refunded') then
    raise exception 'Inventory can only be restored for Cancelled, Returned, or Refunded orders (current status: %).',
      v_order.order_status;
  end if;

  v_tx_type := case
    when v_order.order_status = 'Cancelled' then 'order_cancellation_restore'
    else 'order_return_restore'
  end;

  for v_item in
    select oi.id, oi.product_id, oi.variant_id, oi.quantity, oi.returned_quantity
    from public.order_items oi
    where oi.order_id = p_order_id
    order by coalesce(oi.product_id, ''), coalesce(oi.variant_id::text, '')
  loop
    v_qty_to_restore := greatest(0, v_item.quantity - v_item.returned_quantity);
    if v_qty_to_restore <= 0 then
      continue;
    end if;

    if v_item.variant_id is not null then
      select stock_quantity into v_prev_stock
      from public.product_variants
      where id = v_item.variant_id
      for update;

      if not found then
        raise exception 'Cannot restore inventory: referenced variant % for order item % no longer exists.',
          v_item.variant_id, v_item.id;
      end if;

      if v_item.product_id is null then
        raise exception 'Cannot restore inventory: referenced product for order item % no longer exists.',
          v_item.id;
      end if;

      v_new_stock := v_prev_stock + v_qty_to_restore;
      -- Trigger trg_sync_product_stock_from_variants atomically updates parent stock
      update public.product_variants
      set stock_quantity = v_new_stock
      where id = v_item.variant_id;

      insert into public.inventory_transactions (
        product_id, variant_id, order_id, transaction_type,
        previous_stock, new_stock, adjustment_quantity,
        reason, idempotency_key, actor_id, actor_name
      )
      values (
        v_item.product_id, v_item.variant_id, p_order_id, v_tx_type,
        v_prev_stock, v_new_stock, v_qty_to_restore,
        v_reason, 'restore:' || p_order_id::text || ':' || v_item.id::text,
        p_actor_id, v_actor
      )
      on conflict (idempotency_key) where idempotency_key is not null do nothing;
    elsif v_item.product_id is not null then
      select stock_quantity into v_prev_stock
      from public.products
      where id = v_item.product_id
      for update;

      if not found then
        raise exception 'Cannot restore inventory: referenced product % for order item % no longer exists.',
          v_item.product_id, v_item.id;
      end if;

      v_new_stock := v_prev_stock + v_qty_to_restore;
      update public.products
      set stock_quantity = v_new_stock,
          product_status = case
            when product_status = 'Out of Stock' and is_active = true then 'Active'
            else product_status
          end,
          updated_at = now()
      where id = v_item.product_id;

      insert into public.inventory_transactions (
        product_id, variant_id, order_id, transaction_type,
        previous_stock, new_stock, adjustment_quantity,
        reason, idempotency_key, actor_id, actor_name
      )
      values (
        v_item.product_id, null, p_order_id, v_tx_type,
        v_prev_stock, v_new_stock, v_qty_to_restore,
        v_reason, 'restore:' || p_order_id::text || ':' || v_item.id::text,
        p_actor_id, v_actor
      )
      on conflict (idempotency_key) where idempotency_key is not null do nothing;
    else
      raise exception 'Cannot restore inventory: referenced product and variant for order item % no longer exist.',
        v_item.id;
    end if;

    update public.order_items
    set returned_quantity = quantity
    where id = v_item.id;

    v_restored_items := v_restored_items + 1;
    v_restored_units := v_restored_units + v_qty_to_restore;
  end loop;

  update public.orders
  set inventory_restored_at = now(),
      inventory_restored_by = p_actor_id,
      inventory_restored_reason = v_reason
  where id = p_order_id;

  insert into public.order_tracking_events (order_id, status, actor, note)
  values (
    p_order_id,
    'Inventory Restored',
    v_actor,
    format('Restored %s unit(s) across %s line item(s). Reason: %s', v_restored_units, v_restored_items, v_reason)
  );

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    p_actor_id,
    v_actor,
    'admin',
    'restore_order_inventory',
    v_order.order_number,
    jsonb_build_object(
      'orderId', p_order_id,
      'restoredItems', v_restored_items,
      'restoredUnits', v_restored_units,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'restored', true,
    'restored_items', v_restored_items,
    'restored_units', v_restored_units
  );
end;
$$;

revoke all on function public.restore_order_inventory_internal(uuid, uuid, text, text) from public, anon, authenticated;

-- =============================================================================
-- 9. ADMIN-ONLY MANUAL INVENTORY ADJUSTMENT & VARIANT MANAGEMENT RPCs
-- =============================================================================
create or replace function public.adjust_inventory_atomic(
  p_product_id text,
  p_variant_id uuid default null,
  p_new_stock integer default null,
  p_reason text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_reason text := left(trim(coalesce(p_reason, '')), 300);
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_has_variants boolean;
  v_prev_stock integer;
  v_delta integer;
  v_txn_id uuid;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_new_stock is null or p_new_stock < 0 or p_new_stock > 1000000 then
    raise exception 'New stock must be an integer between 0 and 1,000,000.';
  end if;

  if v_reason = '' then
    raise exception 'A reason is required for every manual stock adjustment.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_product from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Product not found.';
  end if;

  select exists (
    select 1 from public.product_variants where product_id = p_product_id and is_active = true
  ) into v_has_variants;

  if p_variant_id is not null then
    select * into v_variant
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id
    for update;

    if not found then
      raise exception 'Product variant not found for this product.';
    end if;

    v_prev_stock := v_variant.stock_quantity;
    v_delta := p_new_stock - v_prev_stock;

    if v_delta = 0 then
      return jsonb_build_object('ok', true, 'changed', false, 'previousStock', v_prev_stock, 'newStock', p_new_stock);
    end if;

    -- Trigger syncs parent products.stock_quantity automatically
    update public.product_variants
    set stock_quantity = p_new_stock
    where id = p_variant_id;
  else
    if v_has_variants then
      raise exception 'This product uses active variants. Adjust stock at the variant level so parent stock remains synchronized.';
    end if;

    v_prev_stock := v_product.stock_quantity;
    v_delta := p_new_stock - v_prev_stock;

    if v_delta = 0 then
      return jsonb_build_object('ok', true, 'changed', false, 'previousStock', v_prev_stock, 'newStock', p_new_stock);
    end if;

    update public.products
    set stock_quantity = p_new_stock,
        product_status = case
          when product_status in ('Draft', 'Archived') then product_status
          when p_new_stock <= 0 then 'Out of Stock'
          when product_status = 'Out of Stock' and is_active = true then 'Active'
          else product_status
        end,
        updated_at = now()
    where id = p_product_id;
  end if;

  insert into public.inventory_transactions (
    product_id, variant_id, transaction_type,
    previous_stock, new_stock, adjustment_quantity,
    reason, actor_id, actor_name
  )
  values (
    p_product_id, p_variant_id, 'manual_adjustment',
    v_prev_stock, p_new_stock, v_delta,
    v_reason, v_admin_id, v_actor_name
  )
  returning id into v_txn_id;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id, v_actor_name, 'admin', 'manual_stock_adjustment',
    coalesce(nullif(v_variant.sku, ''), v_product.sku, v_product.name),
    jsonb_build_object(
      'productId', p_product_id,
      'variantId', p_variant_id,
      'previousStock', v_prev_stock,
      'newStock', p_new_stock,
      'delta', v_delta,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'ok', true,
    'changed', true,
    'transactionId', v_txn_id,
    'previousStock', v_prev_stock,
    'newStock', p_new_stock,
    'adjustmentQuantity', v_delta
  );
end;
$$;

revoke all on function public.adjust_inventory_atomic(text, uuid, integer, text) from public;
revoke execute on function public.adjust_inventory_atomic(text, uuid, integer, text) from anon;
grant execute on function public.adjust_inventory_atomic(text, uuid, integer, text) to authenticated;

create or replace function public.save_product_variant_atomic(
  p_product_id text,
  p_variant_id uuid default null,
  p_sku text default null,
  p_color text default '',
  p_storage text default '',
  p_price_override numeric(12, 2) default null,
  p_reseller_price_override numeric(12, 2) default null,
  p_stock_quantity integer default 0,
  p_is_active boolean default true,
  p_reason text default 'Variant created/updated by admin'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_variant public.product_variants%rowtype;
  v_prev_stock integer := 0;
  v_is_new boolean := false;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_stock_quantity is null then
    raise exception 'Stock quantity is required and cannot be null.';
  end if;

  if p_stock_quantity < 0 then
    raise exception 'Stock quantity cannot be negative.';
  end if;

  perform 1 from public.products where id = p_product_id for update;
  if not found then
    raise exception 'Product not found.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  if p_variant_id is null then
    v_is_new := true;
    insert into public.product_variants (
      product_id, sku, color, storage,
      price_override, reseller_price_override, stock_quantity, is_active
    )
    values (
      p_product_id,
      nullif(trim(p_sku), ''),
      left(trim(coalesce(p_color, '')), 60),
      left(trim(coalesce(p_storage, '')), 60),
      p_price_override,
      p_reseller_price_override,
      p_stock_quantity,
      coalesce(p_is_active, true)
    )
    returning * into v_variant;
  else
    select * into v_variant
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id
    for update;

    if not found then
      raise exception 'Variant not found.';
    end if;

    v_prev_stock := v_variant.stock_quantity;

    update public.product_variants
    set sku = coalesce(nullif(trim(p_sku), ''), sku),
        color = left(trim(coalesce(p_color, color)), 60),
        storage = left(trim(coalesce(p_storage, storage)), 60),
        price_override = p_price_override,
        reseller_price_override = p_reseller_price_override,
        stock_quantity = p_stock_quantity,
        is_active = coalesce(p_is_active, is_active)
    where id = p_variant_id
    returning * into v_variant;
  end if;

  if v_is_new or v_prev_stock <> p_stock_quantity then
    insert into public.inventory_transactions (
      product_id, variant_id, transaction_type,
      previous_stock, new_stock, adjustment_quantity,
      reason, actor_id, actor_name
    )
    values (
      p_product_id, v_variant.id,
      case when v_is_new then 'initial_stock' else 'manual_adjustment' end,
      v_prev_stock, p_stock_quantity, p_stock_quantity - v_prev_stock,
      left(coalesce(nullif(trim(p_reason), ''), 'Variant stock saved'), 300),
      v_admin_id, v_actor_name
    );
  end if;

  return jsonb_build_object('ok', true, 'variant', row_to_json(v_variant));
end;
$$;

revoke all on function public.save_product_variant_atomic(text, uuid, text, text, text, numeric, numeric, integer, boolean, text) from public;
revoke execute on function public.save_product_variant_atomic(text, uuid, text, text, text, numeric, numeric, integer, boolean, text) from anon;
grant execute on function public.save_product_variant_atomic(text, uuid, text, text, text, numeric, numeric, integer, boolean, text) to authenticated;

-- =============================================================================
-- 10. RELOAD POSTGREST SCHEMA CACHE
-- =============================================================================
notify pgrst, 'reload schema';
