-- =============================================================================
-- TechVault Migration 014: Phase A Core System Fixes
-- Safe, additive, and idempotent. Does NOT delete or truncate any data.
-- Run in Supabase Dashboard → SQL Editor AFTER verifying migrations 007–012.
--
-- What this migration changes:
--   1. Adds permanent private storage path columns (avatar_path, cover_path) to
--      public.profiles so signed URLs are minted dynamically on read rather than
--      persisting expiring tokens. Keeps profile-media bucket PRIVATE (public=false).
--   2. Updates public.enforce_profile_update_boundaries() (preserving all
--      Migration 007 rules verbatim) to protect avatar_path and cover_path.
--   3. Restores immutable inventory_transactions ('order_deduction') inserts
--      inside public.create_order_atomic(jsonb) while preserving Migration 012's
--      single-deduction variant trigger fix.
--   4. Restores least-privilege SELECT grant on public.product_images to anon
--      (existing RLS policy product_images_public_read remains enforced).
--
-- What this migration intentionally DOES NOT touch:
--   * public.restore_order_inventory_internal() — Failed Delivery remains
--     STRICTLY blocked from automatic/direct stock restoration. Inventory may
--     only be restored after the parcel physically returns and Admin confirms.
--   * Migration 010 withdrawal system (reseller_withdrawal_requests & RPCs).
--   * Migration 013 (not applied here).
-- =============================================================================

-- =============================================================================
-- 1. PRIVATE PROFILE MEDIA STORAGE PATHS (No expiring signed URLs stored in DB)
-- =============================================================================
alter table public.profiles
  add column if not exists avatar_path text not null default '',
  add column if not exists cover_path text not null default '';

-- Confirm profile-media bucket stays private without altering existing limits
update storage.buckets
set public = false
where id = 'profile-media'
  and public is distinct from false;

-- Preserve all Migration 007 boundary checks verbatim + lock avatar_path/cover_path
create or replace function public.enforce_profile_update_boundaries()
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
  -- Profile primary key may never change
  if new.id is distinct from old.id then
    raise exception 'Forbidden: profile id cannot be changed.';
  end if;

  -- Internal email sync triggered strictly after Supabase Auth updates auth.users.email
  if current_setting('app.trusted_auth_sync', true) = 'on' then
    if new.role is distinct from old.role
       or new.account_status is distinct from old.account_status
       or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
       or new.cover_url is distinct from old.cover_url
       or new.avatar_path is distinct from old.avatar_path
       or new.cover_path is distinct from old.cover_path
       or new.saved_addresses is distinct from old.saved_addresses then
      raise exception 'Forbidden: auth email sync may only update email.';
    end if;
    if not exists (
      select 1 from auth.users u
      where u.id = new.id
        and nullif(lower(trim(coalesce(u.email, ''))), '') is not distinct from new.email
    ) then
      raise exception 'Forbidden: synced email does not match auth.users.';
    end if;
    return new;
  end if;

  -- Trusted server-side admin RPC bypass (re-verifies admin, blocks self-edits & personal fields)
  if current_setting('app.trusted_admin_rpc', true) = 'on' then
    if auth.uid() is null or not public.is_admin() then
      raise exception 'Forbidden: authenticated administrator required for trusted admin update.';
    end if;
    if old.id = auth.uid() then
      raise exception 'Forbidden: administrators cannot modify their own role or account status.';
    end if;
    if new.email is distinct from old.email
       or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
       or new.cover_url is distinct from old.cover_url
       or new.avatar_path is distinct from old.avatar_path
       or new.cover_path is distinct from old.cover_path
       or new.saved_addresses is distinct from old.saved_addresses then
      raise exception 'Forbidden: trusted admin RPCs cannot edit personal profile details.';
    end if;
    return new;
  end if;

  -- No user JWT: allow only true SQL Editor / service_role contexts (block anon claims)
  if auth.uid() is null then
    if coalesce(v_claim_role, session_user) in ('service_role', 'postgres', 'supabase_admin') then
      return new;
    end if;
    raise exception 'Forbidden: authentication required to update profiles.';
  end if;

  -- Ordinary profile updates may NEVER modify email or role directly
  if new.email is distinct from old.email then
    raise exception 'Forbidden: email cannot be changed directly. Update your email through Supabase Auth.';
  end if;

  if new.role is distinct from old.role then
    raise exception 'Forbidden: role can only be changed through authorized server-side RPCs.';
  end if;

  -- Any authenticated user (INCLUDING ADMINS) updating their OWN profile:
  -- block account_status changes through ordinary profile updates
  if old.id = auth.uid() then
    if new.account_status is distinct from old.account_status then
      raise exception 'Forbidden: cannot modify your own account status through ordinary profile updates.';
    end if;
    return new;
  end if;

  -- Updating ANOTHER user's profile requires an active authenticated admin
  if not public.is_admin() then
    raise exception 'Forbidden: you can only update your own profile.';
  end if;

  if old.role = 'admin' then
    raise exception 'Forbidden: cannot modify another administrator profile through ordinary updates.';
  end if;

  -- Admin updating ANOTHER user's profile: lock ALL personal profile details read-only
  if new.full_name is distinct from old.full_name
    or new.email is distinct from old.email
    or new.phone is distinct from old.phone
    or new.city is distinct from old.city
    or new.address is distinct from old.address
    or new.avatar_url is distinct from old.avatar_url
    or new.cover_url is distinct from old.cover_url
    or new.avatar_path is distinct from old.avatar_path
    or new.cover_path is distinct from old.cover_path
    or new.saved_addresses is distinct from old.saved_addresses
  then
    raise exception 'Forbidden: admins cannot edit personal profile details of other users.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_profile_update_boundaries() from public, anon, authenticated;

-- =============================================================================
-- 2. ENSURE PUBLIC READ GRANT ON product_images (RLS STILL ENFORCED)
-- =============================================================================
grant select on public.product_images to anon, authenticated;

-- =============================================================================
-- 3. CREATE_ORDER_ATOMIC: RESTORE IMMUTABLE order_deduction LEDGER INSERTS
--    Based strictly on Migration 012 (single-deduction variant trigger fix
--    preserved). Adds previous/new stock capture + idempotent ledger row per
--    order line item.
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
  v_prev_stock integer;
  v_new_stock integer;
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
  v_order_item_id uuid;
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
      v_prev_stock := v_variant.stock_quantity;
      v_new_stock := v_variant.stock_quantity - v_qty;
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
      v_prev_stock := v_product.stock_quantity;
      v_new_stock := v_product.stock_quantity - v_qty;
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

    -- Single authoritative stock deduction (variant trigger syncs parent once)
    if v_variant_matched then
      update public.product_variants
      set stock_quantity = v_new_stock
      where id = v_variant.id;
    else
      update public.products
      set stock_quantity = v_new_stock,
          product_status = case when v_new_stock = 0 then 'Out of Stock' else product_status end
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
    )
    returning id into v_order_item_id;

    -- Immutable inventory audit row matching the exact stock deduction
    insert into public.inventory_transactions (
      product_id, variant_id, order_id, transaction_type,
      previous_stock, new_stock, adjustment_quantity,
      reason, idempotency_key, actor_id, actor_name
    )
    values (
      v_product.id, v_variant_id, v_order_id, 'order_deduction',
      v_prev_stock, v_new_stock, -v_qty,
      format('Stock deducted for order %s (%s)', v_order_number, v_order_type),
      'deduct:' || v_order_id::text || ':' || v_order_item_id::text,
      v_user_id,
      left(v_customer_name, 120)
    )
    on conflict (idempotency_key) where idempotency_key is not null do nothing;

    v_subtotal := v_subtotal + round(v_unit_price * v_qty, 2);
    v_reseller_cost := v_reseller_cost + round(v_reseller_unit_price * v_qty, 2);
    v_item_count := v_item_count + v_qty;
  end loop;

  if v_zone.free_shipping_threshold is not null and v_subtotal >= v_zone.free_shipping_threshold then
    v_delivery_fee := 0;
  else
    v_delivery_fee := v_zone.charge;
  end if;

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
