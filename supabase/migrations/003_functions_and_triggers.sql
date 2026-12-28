-- TechVault Production Schema Migration 003: Triggers & Atomic RPC Functions
-- Run this THIRD in Supabase SQL Editor (after 002_rls_policies.sql).
-- Enforces role escalation protection, email immutability, DB-backed delivery zones,
-- idempotent order creation, strict variant stock validation & restoration,
-- state-machine order transitions, server-derived actors, and audited reseller RPCs.

-- =============================================================================
-- 1. UPDATED_AT TIMESTAMP TRIGGER
-- =============================================================================
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'profiles', 'categories', 'brands', 'products', 'delivery_zones',
    'couriers', 'coupons', 'reseller_profiles', 'orders',
    'reseller_sales', 'reviews', 'support_tickets', 'banners', 'site_settings'
  ] loop
    execute format('drop trigger if exists trg_%s_updated_at on public.%I', tbl, tbl);
    execute format('create trigger trg_%s_updated_at before update on public.%I for each row execute function public.set_updated_at()', tbl, tbl);
  end loop;
end;
$$;

-- =============================================================================
-- 2. SAFE NEW USER REGISTRATION TRIGGER
-- Always assigns role = 'customer' on public signup so admin and reseller roles
-- can never be forged. Does NOT auto-create reseller_profiles or applications.
-- =============================================================================
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_email text;
  v_name text;
  v_phone text;
begin
  v_email := nullif(lower(trim(coalesce(new.email, ''))), '');
  v_phone := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    nullif(trim(coalesce(new.phone, '')), ''),
    ''
  );
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(split_part(coalesce(v_email, ''), '@', 1), ''),
    nullif(v_phone, ''),
    'Customer'
  );

  insert into public.profiles (id, email, full_name, phone, role, account_status)
  values (new.id, v_email, v_name, v_phone, 'customer', 'Active')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 2b. AUTHORITATIVE AUTH EMAIL SYNC TRIGGER
-- Synchronizes public.profiles.email ONLY after Supabase Auth updates auth.users.email.
-- Direct profile updates to email are blocked by trigger.
-- =============================================================================
create or replace function public.sync_profile_email_from_auth()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_next_email text := nullif(lower(trim(coalesce(new.email, ''))), '');
begin
  if new.email is distinct from old.email then
    perform set_config('app.trusted_auth_sync', 'on', true);
    update public.profiles
    set email = v_next_email,
        updated_at = now()
    where id = new.id
      and email is distinct from v_next_email;
    perform set_config('app.trusted_auth_sync', 'off', true);
  end if;
  return new;
end;
$$;

revoke all on function public.sync_profile_email_from_auth() from public, anon, authenticated;

drop trigger if exists on_auth_user_email_updated on auth.users;
create trigger on_auth_user_email_updated
  after update of email on auth.users
  for each row
  when (old.email is distinct from new.email)
  execute function public.sync_profile_email_from_auth();

-- =============================================================================
-- 3. PREVENT NON-ADMIN ROLE / STATUS ESCALATION & DIRECT EMAIL EDITS
-- =============================================================================
create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_claim_role text := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    nullif((nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role'), '')
  );
begin
  if new.id is distinct from old.id then
    raise exception 'Permission denied: profile id cannot be changed.';
  end if;

  if current_setting('app.trusted_auth_sync', true) = 'on' then
    if new.role is distinct from old.role
       or new.account_status is distinct from old.account_status
       or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
       or new.saved_addresses is distinct from old.saved_addresses then
      raise exception 'Permission denied: auth email sync may only update email.';
    end if;
    if not exists (
      select 1 from auth.users u
      where u.id = new.id
        and nullif(lower(trim(coalesce(u.email, ''))), '') is not distinct from new.email
    ) then
      raise exception 'Permission denied: synced email does not match auth.users.';
    end if;
    return new;
  end if;

  if current_setting('app.trusted_admin_rpc', true) = 'on' then
    if auth.uid() is null or not public.is_admin() then
      raise exception 'Permission denied: authenticated administrator required for trusted admin update.';
    end if;
    if old.id = auth.uid() then
      raise exception 'Permission denied: administrators cannot modify their own role or account status.';
    end if;
    if new.email is distinct from old.email
       or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
       or new.saved_addresses is distinct from old.saved_addresses then
      raise exception 'Permission denied: trusted admin RPCs cannot edit personal profile details.';
    end if;
    return new;
  end if;

  if auth.uid() is null then
    if coalesce(v_claim_role, session_user) in ('service_role', 'postgres', 'supabase_admin') then
      return new;
    end if;
    raise exception 'Permission denied: authentication required to modify profile.';
  end if;

  if new.email is distinct from old.email then
    raise exception 'Permission denied: email cannot be changed directly. Use Supabase Auth email change instead.';
  end if;

  if new.role is distinct from old.role then
    raise exception 'Permission denied: role can only be changed through authorized server-side RPCs.';
  end if;

  if old.id = auth.uid() then
    if new.account_status is distinct from old.account_status then
      raise exception 'Permission denied: cannot modify your own account status through ordinary profile updates.';
    end if;
    return new;
  end if;

  if not public.is_admin() then
    raise exception 'Permission denied: cannot modify another user profile.';
  end if;

  if old.role = 'admin' then
    raise exception 'Permission denied: cannot modify another administrator profile through ordinary updates.';
  end if;

  if new.full_name is distinct from old.full_name
     or new.email is distinct from old.email
     or new.phone is distinct from old.phone
     or new.city is distinct from old.city
     or new.address is distinct from old.address
     or new.avatar_url is distinct from old.avatar_url
     or new.saved_addresses is distinct from old.saved_addresses then
    raise exception 'Permission denied: admins cannot edit personal profile details of other users.';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_profile_role_escalation() from public, anon, authenticated;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
create trigger trg_prevent_profile_role_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

-- =============================================================================
-- 4. INTERNAL IDEMPOTENT INVENTORY RESTORATION HELPER
--    Revoked from public, anon, and authenticated. Invoked strictly by trusted
--    SECURITY DEFINER order RPCs under row lock.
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
  v_restored_items integer := 0;
  v_restored_units integer := 0;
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

  -- Strictly idempotent: never restore inventory more than once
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

  -- Lock and restore in deterministic order matching create_order_atomic()
  -- (public.products FIRST, public.product_variants SECOND) to prevent deadlocks.
  for v_item in
    select oi.product_id, oi.variant_id, oi.quantity
    from public.order_items oi
    where oi.order_id = p_order_id
    order by coalesce(oi.product_id, ''), coalesce(oi.variant_id::text, '')
  loop
    if v_item.product_id is not null then
      perform 1 from public.products where id = v_item.product_id for update;
      if found then
        update public.products
        set stock_quantity = stock_quantity + v_item.quantity,
            product_status = case
              when product_status = 'Out of Stock' and is_active = true then 'Active'
              else product_status
            end
        where id = v_item.product_id;
      end if;
    end if;

    if v_item.variant_id is not null then
      perform 1 from public.product_variants where id = v_item.variant_id for update;
      if found then
        update public.product_variants
        set stock_quantity = stock_quantity + v_item.quantity
        where id = v_item.variant_id;
      end if;
    end if;

    v_restored_items := v_restored_items + 1;
    v_restored_units := v_restored_units + v_item.quantity;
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
-- 5. ATOMIC IDEMPOTENT ORDER CREATION RPC
--    * Requires authenticated active user & valid idempotency_key.
--    * Validates delivery_zone_id against active public.delivery_zones (DB charge,
--      threshold, estimated_days & default_courier_id — no LIKE '%dhaka%').
--    * Requires explicit active variant whenever product has active variants;
--      saves order_items.variant_id and decrements variant + product stock atomically.
--    * Validates reseller assignments and wholesale pricing server-side.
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
      v_base_retail_price := v_product.price;
      v_base_wholesale_price := case
        when v_product.reseller_price > 0 then v_product.reseller_price
        else round(v_base_retail_price * 0.90, 2)
      end;
      v_snapshot_variant := left(coalesce(nullif(v_variant_label, ''), 'Standard'), 120);
      v_snapshot_sku := v_product.sku;
    end if;

    if v_product.stock_quantity < v_qty then
      raise exception 'Insufficient stock for % (available: %).', v_product.name, v_product.stock_quantity;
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

    if v_variant_matched then
      update public.product_variants
      set stock_quantity = stock_quantity - v_qty
      where id = v_variant.id;
    end if;

    update public.products
    set stock_quantity = stock_quantity - v_qty,
        product_status = case when stock_quantity - v_qty = 0 then 'Out of Stock' else product_status end
    where id = v_product.id;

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
-- 6. ATOMIC ADMIN ORDER STATUS STATE MACHINE & EARNING/INVENTORY RPC
--    * Drops all prior overloads (removes client-controlled p_actor!).
--    * Derives tracking event actor strictly from authenticated Admin profile.
--    * Enforces valid state transitions and blocks repeated terminal states.
--    * Restores inventory once on pre-ship cancel or physically verified return.
-- =============================================================================
drop function if exists public.transition_order_status_atomic(uuid, text, text, text, text, text);
drop function if exists public.transition_order_status_atomic(uuid, text, text, text, text, text, boolean);
drop function if exists public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean);

create or replace function public.transition_order_status_atomic(
  p_order_id uuid,
  p_next_status text,
  p_courier_provider text default null,
  p_tracking_number text default null,
  p_note text default '',
  p_payment_confirmed boolean default false,
  p_restore_inventory boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_order public.orders%rowtype;
  v_sale public.reseller_sales%rowtype;
  v_next_payment_status text;
  v_next_refund_status text;
  v_next_courier_id text;
  v_next_courier_provider text;
  v_transition_allowed boolean := false;
  v_restore_result jsonb := jsonb_build_object('restored', false);
  v_note text;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_next_status not in (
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
  ) then
    raise exception 'Invalid order status: %', p_next_status;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_order.order_status = p_next_status then
    raise exception 'Order % is already in status "%".', v_order.order_number, p_next_status;
  end if;

  -- Strict order lifecycle state machine
  v_transition_allowed := case v_order.order_status
    when 'Order Placed' then p_next_status in ('Order Confirmed', 'Processing', 'Cancelled')
    when 'Order Confirmed' then p_next_status in ('Processing', 'Ready to Ship', 'Cancelled')
    when 'Processing' then p_next_status in ('Ready to Ship', 'Cancelled')
    when 'Ready to Ship' then p_next_status in ('Shipped', 'Cancelled')
    when 'Shipped' then p_next_status in ('Out for Delivery', 'Delivered', 'Failed Delivery', 'Returned')
    when 'Out for Delivery' then p_next_status in ('Delivered', 'Failed Delivery', 'Returned')
    when 'Failed Delivery' then p_next_status in ('Out for Delivery', 'Returned', 'Cancelled')
    when 'Delivered' then p_next_status in ('Returned', 'Refund Processing')
    when 'Returned' then p_next_status in ('Refund Processing', 'Refunded')
    when 'Cancelled' then v_order.payment_status in ('Paid', 'Refund Processing') and p_next_status in ('Refund Processing', 'Refunded')
    when 'Refund Processing' then p_next_status = 'Refunded'
    when 'Refunded' then false
    else false
  end;

  if not v_transition_allowed then
    raise exception 'Invalid order transition from "%" to "%".', v_order.order_status, p_next_status;
  end if;

  if p_next_status in ('Refund Processing', 'Refunded')
     and v_order.payment_status not in ('Paid', 'Refund Processing') then
    raise exception 'Cannot move unpaid order (%) to "%". Current payment status: %.',
      v_order.order_number, p_next_status, v_order.payment_status;
  end if;

  v_next_payment_status := case
    when p_next_status = 'Refunded' then 'Refunded'
    when p_next_status = 'Refund Processing' then 'Refund Processing'
    when p_next_status = 'Delivered' and p_payment_confirmed = true and v_order.payment_status = 'Pending' then 'Paid'
    else v_order.payment_status
  end;

  v_next_refund_status := case
    when p_next_status = 'Refunded' then 'Refunded'
    when p_next_status = 'Refund Processing' then 'Refund Processing'
    else v_order.refund_status
  end;

  v_next_courier_id := v_order.courier_id;
  v_next_courier_provider := v_order.courier_provider;
  if nullif(trim(p_courier_provider), '') is not null then
    v_next_courier_provider := trim(p_courier_provider);
    select c.id into v_next_courier_id
    from public.couriers c
    where lower(c.name) = lower(v_next_courier_provider)
    limit 1;
    if not found then
      v_next_courier_id := null;
    end if;
  end if;

  update public.orders
  set order_status = p_next_status,
      courier_id = v_next_courier_id,
      courier_provider = v_next_courier_provider,
      tracking_number = coalesce(nullif(trim(p_tracking_number), ''), tracking_number),
      payment_status = v_next_payment_status,
      refund_status = v_next_refund_status
  where id = p_order_id;

  v_note := coalesce(nullif(trim(p_note), ''), 'Status updated from ' || v_order.order_status || ' to ' || p_next_status || '.');
  if p_next_status = 'Delivered' and v_next_payment_status <> 'Paid' then
    v_note := v_note || ' (Payment remains ' || v_next_payment_status || ' pending confirmation.)';
  elsif p_payment_confirmed = true and v_order.payment_status = 'Pending' and v_next_payment_status = 'Paid' then
    v_note := v_note || ' (Payment/COD collection verified.)';
  end if;

  insert into public.order_tracking_events (order_id, status, actor, note)
  values (p_order_id, p_next_status, v_actor_name, v_note);

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    v_actor_name,
    'admin',
    'update_order_status',
    v_order.order_number,
    jsonb_build_object(
      'orderId', p_order_id,
      'previousStatus', v_order.order_status,
      'nextStatus', p_next_status,
      'paymentStatus', v_next_payment_status,
      'paymentConfirmed', p_payment_confirmed,
      'restoreInventory', p_restore_inventory
    )
  );

  -- Safe, idempotent inventory restoration:
  -- * Auto-restore when cancelled BEFORE shipment.
  -- * Restore on Returned ONLY when Admin confirms physical stock receipt (p_restore_inventory = true).
  if p_next_status = 'Cancelled'
     and v_order.order_status in ('Order Placed', 'Order Confirmed', 'Processing', 'Ready to Ship') then
    v_restore_result := public.restore_order_inventory_internal(
      p_order_id,
      v_admin_id,
      v_actor_name,
      'Order cancelled prior to shipment'
    );
  elsif p_next_status = 'Returned' and p_restore_inventory = true then
    v_restore_result := public.restore_order_inventory_internal(
      p_order_id,
      v_admin_id,
      v_actor_name,
      'Returned order physically verified and restocked'
    );
  end if;

  -- Idempotent reseller wallet handling (credit strictly after Delivered AND Paid)
  if v_order.order_type = 'reseller' and v_order.reseller_id is not null then
    select * into v_sale from public.reseller_sales where order_id = p_order_id for update;
    if found then
      if p_next_status = 'Delivered' and v_next_payment_status = 'Paid' and v_sale.sale_status = 'Pending' then
        insert into public.wallet_transactions (
          reseller_id, reference_id, transaction_type, amount, status, description
        )
        values (
          v_sale.reseller_id, v_order.order_number, 'order_earning', v_sale.earning_amount, 'Completed',
          'Commission earned for delivered & paid order ' || v_order.order_number
        )
        on conflict (reference_id, transaction_type) do nothing;

        if found then
          update public.reseller_sales
          set sale_status = 'Earned', credited_at = now()
          where id = v_sale.id;

          update public.reseller_profiles
          set pending_earnings = greatest(0, pending_earnings - v_sale.earning_amount),
              total_earnings = total_earnings + v_sale.earning_amount,
              available_balance = available_balance + v_sale.earning_amount
          where id = v_sale.reseller_id;
        end if;
      elsif p_next_status in ('Cancelled', 'Returned', 'Refunded') and v_sale.sale_status in ('Pending', 'Earned') then
        if v_sale.sale_status = 'Earned' then
          insert into public.wallet_transactions (
            reseller_id, reference_id, transaction_type, amount, status, description
          )
          values (
            v_sale.reseller_id, v_order.order_number, 'order_reversal', -v_sale.earning_amount, 'Completed',
            'Reversal for ' || p_next_status || ' order ' || v_order.order_number
          )
          on conflict (reference_id, transaction_type) do nothing;

          if found then
            update public.reseller_profiles
            set total_earnings = greatest(0, total_earnings - v_sale.earning_amount),
                available_balance = available_balance - v_sale.earning_amount
            where id = v_sale.reseller_id;
          end if;
        else
          update public.reseller_profiles
          set pending_earnings = greatest(0, pending_earnings - v_sale.earning_amount)
          where id = v_sale.reseller_id;
        end if;

        update public.reseller_sales set sale_status = 'Reversed' where id = v_sale.id;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'id', p_order_id,
    'order_number', v_order.order_number,
    'previous_status', v_order.order_status,
    'order_status', p_next_status,
    'payment_status', v_next_payment_status,
    'inventory_restoration', v_restore_result
  );
end;
$$;

revoke all on function public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean) from public;
revoke execute on function public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean) from anon;
grant execute on function public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean) to authenticated;

-- =============================================================================
-- 7. DEDICATED ADMIN RPC: CONFIRM PAYMENT / COD COLLECTION
--    Marks a Pending order Paid and credits reseller commission if already Delivered.
-- =============================================================================
create or replace function public.confirm_order_payment_atomic(
  p_order_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_order public.orders%rowtype;
  v_sale public.reseller_sales%rowtype;
  v_note text;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_order.payment_status = 'Paid' then
    return jsonb_build_object(
      'id', p_order_id,
      'order_status', v_order.order_status,
      'payment_status', 'Paid',
      'already_paid', true
    );
  end if;

  if v_order.payment_status <> 'Pending' then
    raise exception 'Only Pending payments can be confirmed (current status: %).', v_order.payment_status;
  end if;

  if v_order.order_status in ('Cancelled', 'Returned', 'Refund Processing', 'Refunded') then
    raise exception 'Cannot confirm payment for order in terminal/return status "%".', v_order.order_status;
  end if;

  update public.orders
  set payment_status = 'Paid'
  where id = p_order_id;

  v_note := coalesce(nullif(trim(p_note), ''), 'Payment/COD collection verified by administrator.');
  insert into public.order_tracking_events (order_id, status, actor, note)
  values (p_order_id, 'Payment Confirmed', v_actor_name, v_note);

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    v_actor_name,
    'admin',
    'confirm_order_payment',
    v_order.order_number,
    jsonb_build_object('orderId', p_order_id, 'note', v_note)
  );

  -- Credit reseller commission idempotently if the order is already Delivered
  if v_order.order_type = 'reseller' and v_order.reseller_id is not null and v_order.order_status = 'Delivered' then
    select * into v_sale from public.reseller_sales where order_id = p_order_id for update;
    if found and v_sale.sale_status = 'Pending' then
      insert into public.wallet_transactions (
        reseller_id, reference_id, transaction_type, amount, status, description
      )
      values (
        v_sale.reseller_id, v_order.order_number, 'order_earning', v_sale.earning_amount, 'Completed',
        'Commission earned for delivered & paid order ' || v_order.order_number
      )
      on conflict (reference_id, transaction_type) do nothing;

      if found then
        update public.reseller_sales
        set sale_status = 'Earned', credited_at = now()
        where id = v_sale.id;

        update public.reseller_profiles
        set pending_earnings = greatest(0, pending_earnings - v_sale.earning_amount),
            total_earnings = total_earnings + v_sale.earning_amount,
            available_balance = available_balance + v_sale.earning_amount
        where id = v_sale.reseller_id;
      end if;
    end if;
  end if;

  return jsonb_build_object(
    'id', p_order_id,
    'order_status', v_order.order_status,
    'payment_status', 'Paid',
    'already_paid', false
  );
end;
$$;

revoke all on function public.confirm_order_payment_atomic(uuid, text) from public;
revoke execute on function public.confirm_order_payment_atomic(uuid, text) from anon;
grant execute on function public.confirm_order_payment_atomic(uuid, text) to authenticated;

-- =============================================================================
-- 8. DEDICATED ADMIN RPC: RESTORE ORDER INVENTORY (PHYSICAL RETURN / CANCEL)
-- =============================================================================
create or replace function public.restore_order_inventory_atomic(
  p_order_id uuid,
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
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  return public.restore_order_inventory_internal(p_order_id, v_admin_id, v_actor_name, p_reason);
end;
$$;

revoke all on function public.restore_order_inventory_atomic(uuid, text) from public;
revoke execute on function public.restore_order_inventory_atomic(uuid, text) from anon;
grant execute on function public.restore_order_inventory_atomic(uuid, text) to authenticated;

-- =============================================================================
-- 9. DEDICATED ADMIN RPC: APPEND INTERNAL ORDER NOTE
-- =============================================================================
create or replace function public.add_order_internal_note_atomic(
  p_order_id uuid,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_order public.orders%rowtype;
  v_clean_note text := left(trim(coalesce(p_note, '')), 1000);
  v_entry jsonb;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if v_clean_note = '' then
    raise exception 'Note text cannot be empty.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  v_entry := jsonb_build_object(
    'authorId', v_admin_id,
    'authorName', v_actor_name,
    'note', v_clean_note,
    'createdAt', now()
  );

  update public.orders
  set internal_notes = coalesce(internal_notes, '[]'::jsonb) || jsonb_build_array(v_entry)
  where id = p_order_id;

  return jsonb_build_object('ok', true, 'orderId', p_order_id, 'entry', v_entry);
end;
$$;

revoke all on function public.add_order_internal_note_atomic(uuid, text) from public;
revoke execute on function public.add_order_internal_note_atomic(uuid, text) from anon;
grant execute on function public.add_order_internal_note_atomic(uuid, text) to authenticated;

-- =============================================================================
-- 10. DEDICATED ADMIN RPC: AUDITED RESELLER WALLET LEDGER ADJUSTMENT / PAYOUT
--     Replaces direct Admin inserts into wallet_transactions and updates to balances.
-- =============================================================================
create or replace function public.record_reseller_wallet_adjustment_atomic(
  p_reseller_id uuid,
  p_reference_id text,
  p_transaction_type text,
  p_amount numeric(12, 2),
  p_description text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_reseller public.reseller_profiles%rowtype;
  v_ref text := trim(coalesce(p_reference_id, ''));
  v_type text := lower(trim(coalesce(p_transaction_type, '')));
  v_signed_amount numeric(12, 2);
  v_txn_id uuid;
  v_existing_txn public.wallet_transactions%rowtype;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if v_ref = '' or length(v_ref) > 120 then
    raise exception 'A valid reference_id (1-120 chars) is required.';
  end if;

  if v_type not in ('payout', 'bonus', 'adjustment') then
    raise exception 'Allowed manual transaction types: payout, bonus, adjustment.';
  end if;

  if p_amount is null
     or p_amount::text in ('NaN', 'Infinity', '-Infinity')
     or p_amount = 0
     or abs(p_amount) > 9999999999.99 then
    raise exception 'Transaction amount must be a finite non-zero number within range.';
  end if;

  if v_type = 'payout' then
    v_signed_amount := -abs(p_amount);
  elsif v_type = 'bonus' then
    v_signed_amount := abs(p_amount);
  else
    v_signed_amount := p_amount;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_reseller
  from public.reseller_profiles
  where id = p_reseller_id
  for update;

  if not found then
    raise exception 'Reseller profile not found.';
  end if;

  -- Check existing idempotency key BEFORE payout balance check so legitimate retries succeed
  select * into v_existing_txn
  from public.wallet_transactions wt
  where wt.reference_id = v_ref
    and wt.transaction_type = v_type;

  if found then
    if v_existing_txn.reseller_id <> p_reseller_id then
      raise exception 'Reference ID "%" for type "%" is already used by another reseller.', v_ref, v_type;
    end if;
    if v_existing_txn.amount <> v_signed_amount then
      raise exception 'Reference ID "%" for type "%" already exists with a different amount (% vs %).',
        v_ref, v_type, v_existing_txn.amount, v_signed_amount;
    end if;
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'transactionId', v_existing_txn.id,
      'reference_id', v_ref,
      'amount', v_existing_txn.amount,
      'availableBalance', v_reseller.available_balance
    );
  end if;

  if v_type = 'payout' and (v_reseller.available_balance + v_signed_amount) < 0 then
    raise exception 'Insufficient reseller available balance (%) for payout (%).',
      v_reseller.available_balance, abs(v_signed_amount);
  end if;

  insert into public.wallet_transactions (
    reseller_id, reference_id, transaction_type, amount, status, description
  )
  values (
    p_reseller_id,
    v_ref,
    v_type,
    v_signed_amount,
    'Completed',
    left(coalesce(nullif(trim(p_description), ''), initcap(v_type) || ' recorded by ' || v_actor_name), 300)
  )
  on conflict (reference_id, transaction_type) do nothing
  returning id into v_txn_id;

  if v_txn_id is null then
    select * into v_existing_txn
    from public.wallet_transactions wt
    where wt.reference_id = v_ref
      and wt.transaction_type = v_type;

    if v_existing_txn.reseller_id <> p_reseller_id then
      raise exception 'Reference ID "%" for type "%" is already used by another reseller.', v_ref, v_type;
    end if;
    if v_existing_txn.amount <> v_signed_amount then
      raise exception 'Reference ID "%" for type "%" already exists with a different amount (% vs %).',
        v_ref, v_type, v_existing_txn.amount, v_signed_amount;
    end if;
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'transactionId', v_existing_txn.id,
      'reference_id', v_ref,
      'amount', v_existing_txn.amount,
      'availableBalance', v_reseller.available_balance
    );
  end if;

  update public.reseller_profiles
  set available_balance = available_balance + v_signed_amount,
      total_earnings = case when v_type = 'bonus' then total_earnings + v_signed_amount else total_earnings end
  where id = p_reseller_id;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    v_actor_name,
    'admin',
    'reseller_wallet_' || v_type,
    v_reseller.reseller_code,
    jsonb_build_object(
      'resellerId', p_reseller_id,
      'transactionId', v_txn_id,
      'referenceId', v_ref,
      'amount', v_signed_amount
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'transactionId', v_txn_id,
    'amount', v_signed_amount,
    'availableBalance', v_reseller.available_balance + v_signed_amount
  );
end;
$$;

revoke all on function public.record_reseller_wallet_adjustment_atomic(uuid, text, text, numeric, text) from public;
revoke execute on function public.record_reseller_wallet_adjustment_atomic(uuid, text, text, numeric, text) from anon;
grant execute on function public.record_reseller_wallet_adjustment_atomic(uuid, text, text, numeric, text) to authenticated;

-- =============================================================================
-- 11. DEDICATED ADMIN RPC: UPDATE RESELLER STATUS (NO DIRECT FINANCIAL EDITS)
-- =============================================================================
create or replace function public.update_reseller_status_atomic(
  p_reseller_id uuid,
  p_status text,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_reseller public.reseller_profiles%rowtype;
  v_profile public.profiles%rowtype;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_status not in ('Pending Review', 'Active', 'Suspended', 'Rejected') then
    raise exception 'Invalid reseller status: %', p_status;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_reseller from public.reseller_profiles where id = p_reseller_id for update;
  if not found then
    raise exception 'Reseller profile not found.';
  end if;

  select * into v_profile from public.profiles where id = v_reseller.user_id for update;
  if not found then
    raise exception 'Associated user profile not found.';
  end if;

  if v_profile.role = 'admin' then
    raise exception 'Cannot modify reseller status of an administrator account.';
  end if;

  if p_status = 'Active' and v_profile.account_status <> 'Active' then
    raise exception 'User profile must be Active before activating reseller access.';
  end if;

  update public.reseller_profiles
  set reseller_status = p_status,
      updated_at = now()
  where id = p_reseller_id;

  if p_status = 'Active' and v_profile.role = 'customer' then
    perform set_config('app.trusted_admin_rpc', 'on', true);
    update public.profiles set role = 'reseller', updated_at = now() where id = v_profile.id;
    perform set_config('app.trusted_admin_rpc', 'off', true);
  elsif p_status = 'Rejected' and v_profile.role = 'reseller' then
    perform set_config('app.trusted_admin_rpc', 'on', true);
    update public.profiles set role = 'customer', updated_at = now() where id = v_profile.id;
    perform set_config('app.trusted_admin_rpc', 'off', true);
  end if;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    v_actor_name,
    'admin',
    'update_reseller_status',
    v_reseller.reseller_code,
    jsonb_build_object(
      'resellerId', p_reseller_id,
      'previousStatus', v_reseller.reseller_status,
      'nextStatus', p_status,
      'note', left(trim(coalesce(p_note, '')), 300)
    )
  );

  return jsonb_build_object(
    'ok', true,
    'id', p_reseller_id,
    'reseller_status', p_status
  );
end;
$$;

revoke all on function public.update_reseller_status_atomic(uuid, text, text) from public;
revoke execute on function public.update_reseller_status_atomic(uuid, text, text) from anon;
grant execute on function public.update_reseller_status_atomic(uuid, text, text) to authenticated;

-- =============================================================================
-- 12. DEDICATED RESELLER RPC: UPDATE OWN PAYOUT DETAILS & BUSINESS NAME
-- =============================================================================
create or replace function public.update_own_reseller_payout_atomic(
  p_business_name text default null,
  p_payout_method text default null,
  p_payout_account text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_reseller_id uuid := public.current_reseller_id();
  v_updated public.reseller_profiles%rowtype;
begin
  if auth.uid() is null or v_reseller_id is null then
    raise exception 'Permission denied: active approved reseller account required.';
  end if;

  update public.reseller_profiles
  set business_name = coalesce(nullif(left(trim(p_business_name), 150), ''), business_name),
      payout_method = coalesce(nullif(left(trim(p_payout_method), 60), ''), payout_method),
      payout_account = coalesce(left(trim(p_payout_account), 180), payout_account),
      updated_at = now()
  where id = v_reseller_id
  returning * into v_updated;

  return jsonb_build_object(
    'ok', true,
    'id', v_updated.id,
    'business_name', v_updated.business_name,
    'payout_method', v_updated.payout_method,
    'payout_account', v_updated.payout_account,
    'reseller_code', v_updated.reseller_code,
    'reseller_status', v_updated.reseller_status
  );
end;
$$;

revoke all on function public.update_own_reseller_payout_atomic(text, text, text) from public;
revoke execute on function public.update_own_reseller_payout_atomic(text, text, text) from anon;
grant execute on function public.update_own_reseller_payout_atomic(text, text, text) to authenticated;
