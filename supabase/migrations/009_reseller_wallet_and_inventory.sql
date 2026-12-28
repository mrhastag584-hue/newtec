-- =============================================================================
-- TechVault Migration 009: Reseller Wallet (Option B Commission Reservation &
-- Withdrawals) + Synchronized Inventory Management & Audit Ledger
-- Safe, additive, idempotent. Does NOT drop tables or delete existing data.
-- Run in Supabase Dashboard -> SQL Editor AFTER migrations 001-008.
-- =============================================================================

-- =============================================================================
-- 1. CONFIGURABLE ADMIN SETTINGS (Reuses existing public.site_settings)
--    * reseller_wallet_config: returnPeriodDays, minWithdrawalAmount, settlement mode
--    * inventory_config: lowStockThreshold
-- =============================================================================
insert into public.site_settings (key, value, is_public)
values (
  'reseller_wallet_config',
  jsonb_build_object(
    'commissionSettlementMode', 'option_b_reserved',
    'returnPeriodDays', 7,
    'minWithdrawalAmount', 100
  ),
  false
)
on conflict (key) do nothing;

insert into public.site_settings (key, value, is_public)
values (
  'inventory_config',
  jsonb_build_object(
    'lowStockThreshold', 10
  ),
  false
)
on conflict (key) do nothing;

create or replace function public.get_reseller_wallet_config()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_val jsonb;
  v_days integer;
  v_min numeric(12, 2);
begin
  select value into v_val
  from public.site_settings
  where key = 'reseller_wallet_config';

  if v_val is null then
    raise exception 'reseller_wallet_config is missing in site_settings. Configure returnPeriodDays in Admin Settings.';
  end if;

  v_days := greatest(0, least(365, coalesce((v_val ->> 'returnPeriodDays')::integer, 7)));
  v_min := greatest(0, coalesce((v_val ->> 'minWithdrawalAmount')::numeric(12, 2), 100));

  return jsonb_build_object(
    'commissionSettlementMode', coalesce(nullif(v_val ->> 'commissionSettlementMode', ''), 'option_b_reserved'),
    'returnPeriodDays', v_days,
    'minWithdrawalAmount', v_min
  );
end;
$$;

revoke all on function public.get_reseller_wallet_config() from public, anon;
grant execute on function public.get_reseller_wallet_config() to authenticated;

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
-- 2. EXTEND RESELLER WALLET SCHEMA (Additive Only — Preserves Existing Data)
-- =============================================================================
alter table public.reseller_profiles
  add column if not exists reserved_balance numeric(14, 2) not null default 0,
  add column if not exists withdrawal_hold_balance numeric(14, 2) not null default 0,
  add column if not exists withdrawn_total numeric(14, 2) not null default 0;

-- Ensure withdrawal_hold_balance & withdrawn_total never go negative
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_reseller_withdrawal_hold_nonneg'
  ) then
    alter table public.reseller_profiles
      add constraint chk_reseller_withdrawal_hold_nonneg check (withdrawal_hold_balance >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_reseller_withdrawn_total_nonneg'
  ) then
    alter table public.reseller_profiles
      add constraint chk_reseller_withdrawn_total_nonneg check (withdrawn_total >= 0);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'chk_reseller_reserved_balance_nonneg'
  ) then
    alter table public.reseller_profiles
      add constraint chk_reseller_reserved_balance_nonneg check (reserved_balance >= 0);
  end if;
end;
$$;

-- Extend reseller_sales for Option B commission reservation & partial reversals
alter table public.reseller_sales
  add column if not exists delivered_at timestamptz,
  add column if not exists commission_release_at timestamptz,
  add column if not exists released_at timestamptz,
  add column if not exists reversed_amount numeric(12, 2) not null default 0,
  add column if not exists return_period_days_snapshot integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_reseller_sales_reversed_nonneg'
  ) then
    alter table public.reseller_sales
      add constraint chk_reseller_sales_reversed_nonneg check (reversed_amount >= 0);
  end if;
end;
$$;

-- Safely widen reseller_sales.sale_status CHECK constraint to support Reserved & Partially Reversed
do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'reseller_sales'
      and c.contype = 'c'
      and pg_get_constraintdef(c.oid) ilike '%sale_status%'
  loop
    execute format('alter table public.reseller_sales drop constraint %I', v_con);
  end loop;
  alter table public.reseller_sales
    add constraint reseller_sales_sale_status_check
    check (sale_status in ('Pending', 'Reserved', 'Earned', 'Partially Reversed', 'Reversed', 'Paid'));
end;
$$;

create index if not exists idx_reseller_sales_matured_reserved
  on public.reseller_sales (commission_release_at)
  where sale_status = 'Reserved' and commission_release_at is not null;

-- Extend wallet_transactions ledger for full dual-balance impact & auditability
alter table public.wallet_transactions
  add column if not exists order_id uuid references public.orders (id) on delete set null,
  add column if not exists available_balance_impact numeric(12, 2) not null default 0,
  add column if not exists reserved_balance_impact numeric(12, 2) not null default 0,
  add column if not exists idempotency_key text,
  add column if not exists updated_at timestamptz not null default now();

create unique index if not exists idx_wallet_txns_idempotency
  on public.wallet_transactions (idempotency_key)
  where idempotency_key is not null;

create index if not exists idx_wallet_txns_order_id
  on public.wallet_transactions (order_id)
  where order_id is not null;

-- Widen wallet_transactions.transaction_type and status checks (preserving legacy values)
do $$
declare
  v_con text;
begin
  for v_con in
    select c.conname
    from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where n.nspname = 'public'
      and t.relname = 'wallet_transactions'
      and c.contype = 'c'
      and (pg_get_constraintdef(c.oid) ilike '%transaction_type%' or pg_get_constraintdef(c.oid) ilike '%status%')
  loop
    execute format('alter table public.wallet_transactions drop constraint %I', v_con);
  end loop;

  alter table public.wallet_transactions
    add constraint wallet_transactions_type_check
    check (transaction_type in (
      'commission_earned',
      'commission_reserved',
      'commission_released',
      'commission_reversed',
      'withdrawal_requested',
      'withdrawal_approved',
      'withdrawal_rejected',
      'withdrawal_paid',
      'wallet_adjustment',
      'order_earning',
      'order_reversal',
      'payout',
      'bonus',
      'adjustment'
    ));

  alter table public.wallet_transactions
    add constraint wallet_transactions_status_check
    check (status in (
      'Pending',
      'Reserved',
      'Completed',
      'Requested',
      'Approved',
      'Rejected',
      'Paid',
      'Reversed',
      'Failed',
      'Cancelled'
    ));
end;
$$;

drop trigger if exists trg_wallet_transactions_updated_at on public.wallet_transactions;
create trigger trg_wallet_transactions_updated_at
  before update on public.wallet_transactions
  for each row execute function public.set_updated_at();

-- Ledger is strictly append-only from client roles
revoke insert, update, delete on public.wallet_transactions from anon, authenticated;

-- =============================================================================
-- 3. WITHDRAWAL REQUESTS TABLE (Strict RLS — Mutations via RPC Only)
-- =============================================================================
create table if not exists public.reseller_withdrawals (
  id uuid primary key default gen_random_uuid(),
  withdrawal_code text not null unique,
  reseller_id uuid not null references public.reseller_profiles (id) on delete restrict,
  amount numeric(12, 2) not null check (amount > 0),
  payout_method text not null default 'bKash',
  payout_account text not null default '',
  status text not null default 'requested'
    check (status in ('requested', 'approved', 'rejected', 'paid', 'failed')),
  idempotency_key text not null,
  request_note text not null default '',
  admin_note text not null default '',
  payment_reference text not null default '',
  requested_at timestamptz not null default now(),
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz,
  rejected_by uuid references public.profiles (id) on delete set null,
  rejected_at timestamptz,
  paid_by uuid references public.profiles (id) on delete set null,
  paid_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (reseller_id, idempotency_key)
);

create index if not exists idx_reseller_withdrawals_reseller
  on public.reseller_withdrawals (reseller_id, requested_at desc);
create index if not exists idx_reseller_withdrawals_status
  on public.reseller_withdrawals (status, requested_at desc);

drop trigger if exists trg_reseller_withdrawals_updated_at on public.reseller_withdrawals;
create trigger trg_reseller_withdrawals_updated_at
  before update on public.reseller_withdrawals
  for each row execute function public.set_updated_at();

alter table public.reseller_withdrawals enable row level security;

drop policy if exists reseller_withdrawals_select_own_or_admin on public.reseller_withdrawals;
create policy reseller_withdrawals_select_own_or_admin on public.reseller_withdrawals
  for select to authenticated
  using (reseller_id = public.current_reseller_id() or public.is_admin());

revoke insert, update, delete on public.reseller_withdrawals from anon, authenticated;

-- =============================================================================
-- 4. INVENTORY ENHANCEMENTS: PARTIAL RETURN COLUMN, AUDIT LEDGER & SYNC TRIGGER
-- =============================================================================
alter table public.order_items
  add column if not exists returned_quantity integer not null default 0;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'chk_order_items_returned_qty_valid'
  ) then
    alter table public.order_items
      add constraint chk_order_items_returned_qty_valid
      check (returned_quantity >= 0 and returned_quantity <= quantity);
  end if;
end;
$$;

-- Immutable inventory transaction ledger
create table if not exists public.inventory_transactions (
  id uuid primary key default gen_random_uuid(),
  product_id text not null references public.products (id) on delete cascade,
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

create index if not exists idx_inv_txns_product on public.inventory_transactions (product_id, created_at desc);
create index if not exists idx_inv_txns_variant on public.inventory_transactions (variant_id, created_at desc) where variant_id is not null;
create index if not exists idx_inv_txns_order on public.inventory_transactions (order_id) where order_id is not null;
create unique index if not exists idx_inv_txns_idempotency
  on public.inventory_transactions (idempotency_key)
  where idempotency_key is not null;

alter table public.inventory_transactions enable row level security;

drop policy if exists inventory_transactions_admin_read on public.inventory_transactions;
create policy inventory_transactions_admin_read on public.inventory_transactions
  for select to authenticated using (public.is_admin());

revoke insert, update, delete on public.inventory_transactions from anon, authenticated;

-- Idempotent partial/full return events table (prevents duplicate return processing)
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

create index if not exists idx_order_return_events_order on public.order_return_events (order_id, created_at desc);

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

revoke insert, update, delete on public.order_return_events from anon, authenticated;

-- Single authoritative stock synchronization trigger:
-- Whenever a product has active variants, products.stock_quantity is ALWAYS derived
-- from SUM(active product_variants.stock_quantity). Products without active variants
-- keep their own authoritative products.stock_quantity.
create or replace function public.sync_product_stock_from_variants()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_product_id text := coalesce(new.product_id, old.product_id);
  v_active_count integer;
  v_variant_total integer;
begin
  -- Serialize sync per parent product row
  perform 1 from public.products where id = v_product_id for update;
  if not found then
    return coalesce(new, old);
  end if;

  select count(*), coalesce(sum(stock_quantity), 0)
  into v_active_count, v_variant_total
  from public.product_variants
  where product_id = v_product_id
    and is_active = true;

  if v_active_count > 0 then
    update public.products
    set stock_quantity = v_variant_total,
        product_status = case
          when product_status in ('Draft', 'Archived') then product_status
          when v_variant_total <= 0 then 'Out of Stock'
          when product_status = 'Out of Stock' and is_active = true then 'Active'
          else product_status
        end,
        updated_at = now()
    where id = v_product_id;
  end if;

  -- If a variant was moved to another product (rare), resync old parent too
  if tg_op = 'UPDATE' and old.product_id is distinct from new.product_id then
    perform 1 from public.products where id = old.product_id for update;
    if found then
      select count(*), coalesce(sum(stock_quantity), 0)
      into v_active_count, v_variant_total
      from public.product_variants
      where product_id = old.product_id
        and is_active = true;

      if v_active_count > 0 then
        update public.products
        set stock_quantity = v_variant_total,
            product_status = case
              when product_status in ('Draft', 'Archived') then product_status
              when v_variant_total <= 0 then 'Out of Stock'
              when product_status = 'Out of Stock' and is_active = true then 'Active'
              else product_status
            end,
            updated_at = now()
        where id = old.product_id;
      end if;
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

revoke all on function public.sync_product_stock_from_variants() from public, anon, authenticated;

drop trigger if exists trg_sync_product_stock_from_variants on public.product_variants;
create trigger trg_sync_product_stock_from_variants
  after insert or update of stock_quantity, is_active, product_id or delete on public.product_variants
  for each row execute function public.sync_product_stock_from_variants();

-- One-time safe sync for any pre-existing products that already have active variants
update public.products p
set stock_quantity = sub.total_stock,
    product_status = case
      when p.product_status in ('Draft', 'Archived') then p.product_status
      when sub.total_stock <= 0 then 'Out of Stock'
      when p.product_status = 'Out of Stock' and p.is_active = true then 'Active'
      else p.product_status
    end
from (
  select product_id, coalesce(sum(stock_quantity), 0) as total_stock
  from public.product_variants
  where is_active = true
  group by product_id
) sub
where p.id = sub.product_id
  and p.stock_quantity is distinct from sub.total_stock;

-- =============================================================================
-- 5. INTERNAL HELPER: IDEMPOTENT STOCK RESTORATION (SINGLE AUTHORITATIVE SOURCE)
--    Restores only unreturned quantities (quantity - returned_quantity), respects
--    variant vs product authority, and writes inventory_transactions audit rows.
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

      if found then
        v_new_stock := v_prev_stock + v_qty_to_restore;
        -- Trigger trg_sync_product_stock_from_variants atomically updates parent stock
        update public.product_variants
        set stock_quantity = v_new_stock
        where id = v_item.variant_id;

        if v_item.product_id is not null then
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
          on conflict (idempotency_key) do nothing;
        end if;
      end if;
    elsif v_item.product_id is not null then
      select stock_quantity into v_prev_stock
      from public.products
      where id = v_item.product_id
      for update;

      if found then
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
        on conflict (idempotency_key) do nothing;
      end if;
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
-- 6. OPTION B COMMISSION RESERVATION & RELEASE ENGINE
-- =============================================================================
create or replace function public.reserve_reseller_commission_internal(
  p_order_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_order public.orders%rowtype;
  v_sale public.reseller_sales%rowtype;
  v_cfg jsonb;
  v_return_days integer;
  v_release_at timestamptz;
  v_txn_id uuid;
  v_eligible numeric(12, 2);
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.order_type <> 'reseller' or v_order.reseller_id is null then
    return jsonb_build_object('reserved', false, 'reason', 'not_reseller_order');
  end if;

  if v_order.order_status <> 'Delivered' or v_order.payment_status <> 'Paid' then
    return jsonb_build_object('reserved', false, 'reason', 'order_not_delivered_and_paid');
  end if;

  select * into v_sale from public.reseller_sales where order_id = p_order_id for update;
  if not found then
    return jsonb_build_object('reserved', false, 'reason', 'sale_record_missing');
  end if;

  if v_sale.sale_status <> 'Pending' then
    return jsonb_build_object('reserved', false, 'reason', 'already_' || lower(v_sale.sale_status));
  end if;

  v_eligible := greatest(0, v_sale.earning_amount - v_sale.reversed_amount);
  if v_eligible <= 0 then
    update public.reseller_sales
    set sale_status = 'Reversed',
        delivered_at = coalesce(delivered_at, now())
    where id = v_sale.id;
    return jsonb_build_object('reserved', false, 'reason', 'zero_eligible_commission');
  end if;

  v_cfg := public.get_reseller_wallet_config();
  v_return_days := coalesce((v_cfg ->> 'returnPeriodDays')::integer, 7);
  v_release_at := now() + make_interval(days => v_return_days);

  perform 1 from public.reseller_profiles where id = v_sale.reseller_id for update;

  insert into public.wallet_transactions (
    reseller_id, order_id, reference_id, transaction_type, amount, status,
    available_balance_impact, reserved_balance_impact, idempotency_key, description
  )
  values (
    v_sale.reseller_id,
    p_order_id,
    v_order.order_number,
    'commission_reserved',
    v_eligible,
    'Reserved',
    0,
    v_eligible,
    'comm_reserve:' || p_order_id::text,
    format('Commission reserved for delivered order %s (%s-day return window)', v_order.order_number, v_return_days)
  )
  on conflict (reference_id, transaction_type) do nothing
  returning id into v_txn_id;

  if v_txn_id is null then
    return jsonb_build_object('reserved', false, 'reason', 'already_recorded');
  end if;

  update public.reseller_sales
  set sale_status = 'Reserved',
      delivered_at = coalesce(delivered_at, now()),
      commission_release_at = v_release_at,
      return_period_days_snapshot = v_return_days
  where id = v_sale.id;

  update public.reseller_profiles
  set pending_earnings = greatest(0, pending_earnings - v_eligible),
      reserved_balance = reserved_balance + v_eligible
  where id = v_sale.reseller_id;

  return jsonb_build_object(
    'reserved', true,
    'amount', v_eligible,
    'returnPeriodDays', v_return_days,
    'commissionReleaseAt', v_release_at,
    'transactionId', v_txn_id
  );
end;
$$;

revoke all on function public.reserve_reseller_commission_internal(uuid) from public, anon, authenticated;

-- Releases all matured Reserved commissions (return period expired, no active return/refund/dispute)
-- Resellers may trigger release only for their own account; admins may trigger for one or all.
create or replace function public.release_matured_reseller_commissions(
  p_reseller_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_is_admin boolean := public.is_admin();
  v_target_reseller uuid;
  v_sale record;
  v_remaining numeric(12, 2);
  v_txn_id uuid;
  v_released_count integer := 0;
  v_released_total numeric(14, 2) := 0;
begin
  if v_uid is null then
    -- Allow privileged DB / cron / service_role execution without JWT
    if coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), session_user)
       not in ('service_role', 'postgres', 'supabase_admin') then
      raise exception 'Authentication required.';
    end if;
    v_target_reseller := p_reseller_id;
  elsif v_is_admin then
    v_target_reseller := p_reseller_id;
  else
    v_target_reseller := public.current_reseller_id();
    if v_target_reseller is null then
      raise exception 'Permission denied: active reseller or admin required.';
    end if;
    if p_reseller_id is not null and p_reseller_id <> v_target_reseller then
      raise exception 'Permission denied: cannot release another reseller commissions.';
    end if;
  end if;

  for v_sale in
    select rs.id, rs.reseller_id, rs.order_id, rs.earning_amount, rs.reversed_amount,
           o.order_number, o.order_status, o.payment_status, o.refund_status
    from public.reseller_sales rs
    join public.orders o on o.id = rs.order_id
    where rs.sale_status = 'Reserved'
      and rs.commission_release_at is not null
      and rs.commission_release_at <= now()
      and (v_target_reseller is null or rs.reseller_id = v_target_reseller)
      and o.order_status = 'Delivered'
      and o.payment_status = 'Paid'
      and o.refund_status not in ('Refund Processing', 'Refunded')
      and not exists (
        select 1 from public.support_tickets st
        where st.order_number = o.order_number
          and st.status in ('Open', 'In Progress')
      )
    order by rs.commission_release_at asc
    for update of rs skip locked
  loop
    v_remaining := greatest(0, v_sale.earning_amount - v_sale.reversed_amount);
    if v_remaining <= 0 then
      update public.reseller_sales
      set sale_status = 'Reversed',
          released_at = now()
      where id = v_sale.id;
      continue;
    end if;

    perform 1 from public.reseller_profiles where id = v_sale.reseller_id for update;

    insert into public.wallet_transactions (
      reseller_id, order_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_sale.reseller_id,
      v_sale.order_id,
      v_sale.order_number,
      'commission_released',
      v_remaining,
      'Completed',
      v_remaining,
      -v_remaining,
      'comm_release:' || v_sale.order_id::text,
      format('Commission released after return period expired for order %s', v_sale.order_number)
    )
    on conflict (reference_id, transaction_type) do nothing
    returning id into v_txn_id;

    if v_txn_id is not null then
      update public.reseller_sales
      set sale_status = 'Earned',
          credited_at = now(),
          released_at = now()
      where id = v_sale.id;

      update public.reseller_profiles
      set reserved_balance = greatest(0, reserved_balance - v_remaining),
          available_balance = available_balance + v_remaining,
          total_earnings = total_earnings + v_remaining
      where id = v_sale.reseller_id;

      v_released_count := v_released_count + 1;
      v_released_total := v_released_total + v_remaining;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'releasedCount', v_released_count,
    'releasedTotal', v_released_total
  );
end;
$$;

revoke all on function public.release_matured_reseller_commissions(uuid) from public;
revoke execute on function public.release_matured_reseller_commissions(uuid) from anon;
grant execute on function public.release_matured_reseller_commissions(uuid) to authenticated;

-- Internal commission reversal helper supporting Pending, Reserved, and post-release Clawback
create or replace function public.reverse_reseller_commission_internal(
  p_order_id uuid,
  p_amount numeric(12, 2),
  p_reason text,
  p_idempotency_key text,
  p_is_full boolean default false
)
returns numeric
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_order public.orders%rowtype;
  v_sale public.reseller_sales%rowtype;
  v_max_reversible numeric(12, 2);
  v_rev numeric(12, 2);
  v_txn_id uuid;
  v_new_reversed numeric(12, 2);
  v_new_status text;
  v_ref_id text;
  v_tx_type text;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.order_type <> 'reseller' or v_order.reseller_id is null then
    return 0;
  end if;

  select * into v_sale from public.reseller_sales where order_id = p_order_id for update;
  if not found then
    return 0;
  end if;

  if v_sale.sale_status = 'Reversed' then
    return 0;
  end if;

  v_max_reversible := greatest(0, v_sale.earning_amount - v_sale.reversed_amount);
  if p_is_full then
    v_rev := v_max_reversible;
  else
    v_rev := least(greatest(0, coalesce(p_amount, 0)), v_max_reversible);
  end if;

  if v_rev <= 0 then
    return 0;
  end if;

  perform 1 from public.reseller_profiles where id = v_sale.reseller_id for update;

  v_new_reversed := v_sale.reversed_amount + v_rev;
  v_new_status := case
    when v_new_reversed >= v_sale.earning_amount then 'Reversed'
    when v_sale.sale_status = 'Reserved' then 'Reserved'
    when v_sale.sale_status = 'Earned' then 'Partially Reversed'
    else v_sale.sale_status
  end;

  v_ref_id := case
    when p_is_full then v_order.order_number
    else v_order.order_number || ':' || left(md5(p_idempotency_key), 8)
  end;

  if v_sale.sale_status = 'Pending' then
    -- Never entered reserved or available balance: reduce pending_earnings only
    insert into public.wallet_transactions (
      reseller_id, order_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_sale.reseller_id, p_order_id, v_ref_id, 'commission_reversed', -v_rev, 'Reversed',
      0, 0, p_idempotency_key, left(coalesce(nullif(trim(p_reason), ''), 'Pending commission cancelled for ' || v_order.order_number), 300)
    )
    on conflict (idempotency_key) do nothing
    returning id into v_txn_id;

    if v_txn_id is null then
      return 0;
    end if;

    update public.reseller_profiles
    set pending_earnings = greatest(0, pending_earnings - v_rev)
    where id = v_sale.reseller_id;

  elsif v_sale.sale_status = 'Reserved' then
    -- Reversal during Option B return window: reduces reserved_balance cleanly, NEVER touches available_balance
    insert into public.wallet_transactions (
      reseller_id, order_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_sale.reseller_id, p_order_id, v_ref_id, 'commission_reversed', -v_rev, 'Reversed',
      0, -v_rev, p_idempotency_key, left(coalesce(nullif(trim(p_reason), ''), 'Reserved commission reversed for ' || v_order.order_number), 300)
    )
    on conflict (idempotency_key) do nothing
    returning id into v_txn_id;

    if v_txn_id is null then
      return 0;
    end if;

    update public.reseller_profiles
    set reserved_balance = greatest(0, reserved_balance - v_rev)
    where id = v_sale.reseller_id;

  else
    -- Exceptional post-release refund/return (Earned / Partially Reversed / Paid):
    -- Record a wallet_adjustment recovering from available_balance (or future released commissions)
    v_tx_type := 'wallet_adjustment';
    insert into public.wallet_transactions (
      reseller_id, order_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_sale.reseller_id, p_order_id, v_ref_id, v_tx_type, -v_rev, 'Completed',
      -v_rev, 0, p_idempotency_key,
      left('Post-release commission recovery: ' || coalesce(nullif(trim(p_reason), ''), v_order.order_number), 300)
    )
    on conflict (idempotency_key) do nothing
    returning id into v_txn_id;

    if v_txn_id is null then
      return 0;
    end if;

    update public.reseller_profiles
    set available_balance = available_balance - v_rev,
        total_earnings = greatest(0, total_earnings - v_rev)
    where id = v_sale.reseller_id;
  end if;

  update public.reseller_sales
  set reversed_amount = v_new_reversed,
      sale_status = v_new_status
  where id = v_sale.id;

  return v_rev;
end;
$$;

revoke all on function public.reverse_reseller_commission_internal(uuid, numeric, text, text, boolean) from public, anon, authenticated;

-- =============================================================================
-- 7. UPDATE create_order_atomic() TO USE SINGLE AUTHORITATIVE STOCK SOURCE
--    & WRITE inventory_transactions AUDIT RECORDS ON EVERY DEDUCTION
-- =============================================================================
create or replace function public.create_order_atomic(p_payload jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_idempotency_key text := trim(coalesce(p_payload ->> 'idempotency_key', ''));
  v_existing_order public.orders%rowtype;
  v_existing_item_count integer;
  v_order_type text := coalesce(nullif(lower(p_payload ->> 'order_type'), ''), 'customer');
  v_reseller_id uuid := null;
  v_reseller_status text;
  v_delivery_zone_id text := trim(coalesce(p_payload ->> 'delivery_zone_id', ''));
  v_zone public.delivery_zones%rowtype;
  v_courier_id text := null;
  v_courier_name text := 'Manual Assignment Required';
  v_delivery_method text;
  v_customer_name text := trim(coalesce(p_payload ->> 'customer_name', ''));
  v_customer_email text := trim(coalesce(p_payload ->> 'customer_email', ''));
  v_customer_phone text := trim(coalesce(p_payload ->> 'customer_phone', ''));
  v_address text := trim(coalesce(p_payload ->> 'shipping_address', ''));
  v_payment_method text := trim(coalesce(p_payload ->> 'payment_method', 'Cash on Delivery'));
  v_coupon_code text := upper(trim(coalesce(p_payload ->> 'coupon_code', '')));
  v_items jsonb := coalesce(p_payload -> 'items', '[]'::jsonb);
  v_item jsonb;
  v_item_idx integer := 0;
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
  v_actor_name text;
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
begin
  if v_user_id is null then
    raise exception 'Authentication required to place orders.';
  end if;

  if v_idempotency_key = '' or length(v_idempotency_key) < 8 or length(v_idempotency_key) > 128
     or v_idempotency_key !~ '^[A-Za-z0-9._:-]+$' then
    raise exception 'A valid idempotency_key (8-128 chars: letters, digits, ., _, :, -) is required.';
  end if;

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

  select account_status, coalesce(nullif(trim(full_name), ''), email, 'Customer')
  into v_account_status, v_actor_name
  from public.profiles
  where id = v_user_id;

  if v_account_status is distinct from 'Active' then
    raise exception 'Active account required to place orders.';
  end if;

  if v_order_type not in ('customer', 'reseller') then
    raise exception 'Invalid order type.';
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

  v_year := to_char(timezone('UTC', now()), 'YYYY');
  loop
    v_attempt := v_attempt + 1;
    if v_attempt <= 10 then
      v_suffix := lpad((floor(random() * 900000) + 100000)::text, 6, '0');
    else
      v_suffix := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    end if;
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

  -- Lock & validate each product and variant deterministically to prevent overselling & deadlocks
  for v_item in
    select elem
    from jsonb_array_elements(v_items) as elem
    order by trim(coalesce(elem ->> 'product_id', '')), trim(coalesce(elem ->> 'variant_id', '')), trim(coalesce(elem ->> 'variant', ''))
  loop
    v_item_idx := v_item_idx + 1;
    v_product_id := trim(coalesce(v_item ->> 'product_id', ''));
    if v_product_id = '' then
      raise exception 'Each order item must specify a product_id.';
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
            or lower(trim(both ' ' from concat_ws(' · ', nullif(pv.color, ''), nullif(pv.storage, '')))) = lower(v_variant_label)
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
      -- Authoritative stock source = product_variants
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
          nullif(concat_ws(' / ', nullif(trim(coalesce(v_variant.color, '')), ''), nullif(trim(coalesce(v_variant.storage, '')), '')), ''),
          'Variant'
        ),
        120
      );
      v_snapshot_sku := coalesce(nullif(v_variant.sku, ''), v_product.sku);
    else
      -- Authoritative stock source = products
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
        if v_selling_price_raw !~ '^[0-9]+(\.[0-9]{1,2})?$' then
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

    -- Single authoritative deduction:
    -- * Variant product: decrement product_variants ONLY (trigger syncs parent products.stock_quantity).
    -- * Non-variant product: decrement products.stock_quantity directly.
    if v_variant_matched then
      update public.product_variants
      set stock_quantity = v_new_stock
      where id = v_variant.id;
    else
      update public.products
      set stock_quantity = v_new_stock,
          product_status = case when v_new_stock = 0 then 'Out of Stock' else product_status end,
          updated_at = now()
      where id = v_product.id;
    end if;

    insert into public.inventory_transactions (
      product_id, variant_id, order_id, transaction_type,
      previous_stock, new_stock, adjustment_quantity,
      reason, idempotency_key, actor_id, actor_name
    )
    values (
      v_product.id, v_variant_id, v_order_id, 'order_deduction',
      v_prev_stock, v_new_stock, -v_qty,
      format('Order %s (%s)', v_order_number, v_order_type),
      'order_deduct:' || v_order_id::text || ':' || v_item_idx::text,
      v_user_id, v_actor_name
    )
    on conflict (idempotency_key) do nothing;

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
        v_discount := round(v_subtotal * (v_coupon.value / 100.0), 2);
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

  -- Option B: Record pending commission (NOT reserved and NOT withdrawable until delivered & paid)
  if v_order_type = 'reseller' and v_reseller_id is not null then
    insert into public.reseller_sales (
      reseller_id, order_id, gross_sale, wholesale_cost, earning_amount, sale_status
    )
    values (
      v_reseller_id, v_order_id, v_subtotal, v_reseller_cost, greatest(0, v_subtotal - v_reseller_cost), 'Pending'
    )
    on conflict (order_id) do nothing;

    if found then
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
-- 8. UPDATE transition_order_status_atomic() FOR OPTION B COMMISSION RESERVATION
-- =============================================================================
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
  v_next_payment_status text;
  v_next_refund_status text;
  v_next_courier_id text;
  v_next_courier_provider text;
  v_transition_allowed boolean := false;
  v_restore_result jsonb := jsonb_build_object('restored', false);
  v_commission_result jsonb := jsonb_build_object('reserved', false);
  v_reversed_commission numeric(12, 2) := 0;
  v_note text;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_next_status not in (
    'Order Placed', 'Order Confirmed', 'Processing', 'Ready to Ship',
    'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled',
    'Failed Delivery', 'Returned', 'Refund Processing', 'Refunded'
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
    v_admin_id, v_actor_name, 'admin', 'update_order_status', v_order.order_number,
    jsonb_build_object(
      'orderId', p_order_id,
      'previousStatus', v_order.order_status,
      'nextStatus', p_next_status,
      'paymentStatus', v_next_payment_status,
      'paymentConfirmed', p_payment_confirmed,
      'restoreInventory', p_restore_inventory
    )
  );

  -- Safe, idempotent inventory restoration
  if p_next_status = 'Cancelled'
     and v_order.order_status in ('Order Placed', 'Order Confirmed', 'Processing', 'Ready to Ship') then
    v_restore_result := public.restore_order_inventory_internal(
      p_order_id, v_admin_id, v_actor_name, 'Order cancelled prior to shipment'
    );
  elsif p_next_status = 'Returned' and p_restore_inventory = true then
    v_restore_result := public.restore_order_inventory_internal(
      p_order_id, v_admin_id, v_actor_name, 'Returned order physically verified and restocked'
    );
  end if;

  -- Option B reseller commission lifecycle:
  -- * Delivered & Paid -> move to RESERVED balance (held until return period expires)
  -- * Cancelled / Returned / Refunded -> reverse pending, reserved, or post-release clawback
  if v_order.order_type = 'reseller' and v_order.reseller_id is not null then
    if p_next_status = 'Delivered' and v_next_payment_status = 'Paid' then
      v_commission_result := public.reserve_reseller_commission_internal(p_order_id);
    elsif p_next_status in ('Cancelled', 'Returned', 'Refunded') then
      v_reversed_commission := public.reverse_reseller_commission_internal(
        p_order_id,
        null,
        'Commission reversed due to order status: ' || p_next_status,
        'full_reverse:' || p_order_id::text,
        true
      );
    end if;
  end if;

  return jsonb_build_object(
    'id', p_order_id,
    'order_number', v_order.order_number,
    'previous_status', v_order.order_status,
    'order_status', p_next_status,
    'payment_status', v_next_payment_status,
    'inventory_restoration', v_restore_result,
    'commission_reservation', v_commission_result,
    'commission_reversed', v_reversed_commission
  );
end;
$$;

revoke all on function public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean) from public;
revoke execute on function public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean) from anon;
grant execute on function public.transition_order_status_atomic(uuid, text, text, text, text, boolean, boolean) to authenticated;

-- =============================================================================
-- 9. UPDATE confirm_order_payment_atomic() FOR OPTION B RESERVATION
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
  v_commission_result jsonb := jsonb_build_object('reserved', false);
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
    v_admin_id, v_actor_name, 'admin', 'confirm_order_payment', v_order.order_number,
    jsonb_build_object('orderId', p_order_id, 'note', v_note)
  );

  -- Option B: If already Delivered, reserve commission (NOT immediately available)
  if v_order.order_type = 'reseller' and v_order.reseller_id is not null and v_order.order_status = 'Delivered' then
    v_commission_result := public.reserve_reseller_commission_internal(p_order_id);
  end if;

  return jsonb_build_object(
    'id', p_order_id,
    'order_status', v_order.order_status,
    'payment_status', 'Paid',
    'already_paid', false,
    'commission_reservation', v_commission_result
  );
end;
$$;

revoke all on function public.confirm_order_payment_atomic(uuid, text) from public;
revoke execute on function public.confirm_order_payment_atomic(uuid, text) from anon;
grant execute on function public.confirm_order_payment_atomic(uuid, text) to authenticated;

-- =============================================================================
-- 10. PARTIAL & FULL ORDER RETURN RPC (IDEMPOTENT STOCK + COMMISSION REVERSAL)
-- =============================================================================
create or replace function public.process_order_return_atomic(
  p_order_id uuid,
  p_idempotency_key text,
  p_items jsonb,
  p_restore_inventory boolean default true,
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
  v_order public.orders%rowtype;
  v_sale public.reseller_sales%rowtype;
  v_existing public.order_return_events%rowtype;
  v_idem text := trim(coalesce(p_idempotency_key, ''));
  v_reason text := left(coalesce(nullif(trim(p_reason), ''), 'Order return processed by administrator.'), 300);
  v_req record;
  v_oi public.order_items%rowtype;
  v_return_qty integer;
  v_prev_stock integer;
  v_new_stock integer;
  v_units_restored integer := 0;
  v_units_returned_total integer := 0;
  v_commission_to_reverse numeric(12, 2) := 0;
  v_commission_reversed numeric(12, 2) := 0;
  v_item_profit numeric(12, 2);
  v_return_type text;
  v_all_returned boolean;
  v_event_id uuid;
  v_sanitized_items jsonb := '[]'::jsonb;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if v_idem = '' or length(v_idem) < 6 or length(v_idem) > 128 then
    raise exception 'A valid idempotency_key (6-128 chars) is required.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('return:' || p_order_id::text || ':' || v_idem, 0));

  select * into v_existing
  from public.order_return_events
  where idempotency_key = v_idem;

  if found then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'eventId', v_existing.id,
      'unitsRestored', v_existing.units_restored,
      'commissionReversed', v_existing.commission_reversed
    );
  end if;

  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'At least one return line item is required.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found.';
  end if;

  if v_order.order_status not in ('Shipped', 'Out for Delivery', 'Failed Delivery', 'Delivered', 'Returned', 'Refund Processing', 'Refunded') then
    raise exception 'Partial returns are only allowed for shipped/delivered/returned orders (current status: %).', v_order.order_status;
  end if;

  select * into v_sale from public.reseller_sales where order_id = p_order_id for update;

  for v_req in
    select
      nullif(trim(elem ->> 'order_item_id'), '') as order_item_id,
      nullif(trim(elem ->> 'product_id'), '') as product_id,
      nullif(trim(elem ->> 'variant_id'), '') as variant_id,
      trim(coalesce(elem ->> 'quantity', '')) as qty_raw
    from jsonb_array_elements(p_items) as elem
  loop
    if v_req.qty_raw !~ '^[0-9]+$' or length(v_req.qty_raw) > 6 then
      raise exception 'Return quantity must be a positive integer.';
    end if;
    v_return_qty := v_req.qty_raw::integer;
    if v_return_qty <= 0 then
      raise exception 'Return quantity must be a positive integer.';
    end if;

    if v_req.order_item_id is not null then
      if v_req.order_item_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Invalid order_item_id format.';
      end if;
      select * into v_oi
      from public.order_items
      where id = v_req.order_item_id::uuid
        and order_id = p_order_id
      for update;
    elsif v_req.product_id is not null then
      if v_req.variant_id is not null
         and v_req.variant_id !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
        raise exception 'Invalid variant_id format.';
      end if;
      select * into v_oi
      from public.order_items
      where order_id = p_order_id
        and product_id = v_req.product_id
        and (
          (v_req.variant_id is null and variant_id is null)
          or (v_req.variant_id is not null and variant_id = v_req.variant_id::uuid)
        )
      limit 1
      for update;
    else
      raise exception 'Each return item must specify order_item_id or product_id.';
    end if;

    if not found then
      raise exception 'Order line item not found for this order.';
    end if;

    if v_oi.returned_quantity + v_return_qty > v_oi.quantity then
      raise exception 'Return quantity (%) exceeds remaining returnable units (%) for "%".',
        v_return_qty, (v_oi.quantity - v_oi.returned_quantity), v_oi.product_name_snapshot;
    end if;

    update public.order_items
    set returned_quantity = returned_quantity + v_return_qty
    where id = v_oi.id;

    -- Restore stock atomically (single authoritative source)
    if p_restore_inventory then
      if v_oi.variant_id is not null then
        select stock_quantity into v_prev_stock
        from public.product_variants
        where id = v_oi.variant_id
        for update;
        if found then
          v_new_stock := v_prev_stock + v_return_qty;
          update public.product_variants set stock_quantity = v_new_stock where id = v_oi.variant_id;
          if v_oi.product_id is not null then
            insert into public.inventory_transactions (
              product_id, variant_id, order_id, transaction_type,
              previous_stock, new_stock, adjustment_quantity,
              reason, idempotency_key, actor_id, actor_name
            )
            values (
              v_oi.product_id, v_oi.variant_id, p_order_id, 'partial_return_restore',
              v_prev_stock, v_new_stock, v_return_qty,
              v_reason, 'ret:' || v_idem || ':' || v_oi.id::text,
              v_admin_id, v_actor_name
            )
            on conflict (idempotency_key) do nothing;
          end if;
          v_units_restored := v_units_restored + v_return_qty;
        end if;
      elsif v_oi.product_id is not null then
        select stock_quantity into v_prev_stock
        from public.products
        where id = v_oi.product_id
        for update;
        if found then
          v_new_stock := v_prev_stock + v_return_qty;
          update public.products
          set stock_quantity = v_new_stock,
              product_status = case
                when product_status = 'Out of Stock' and is_active = true then 'Active'
                else product_status
              end,
              updated_at = now()
          where id = v_oi.product_id;
          insert into public.inventory_transactions (
            product_id, variant_id, order_id, transaction_type,
            previous_stock, new_stock, adjustment_quantity,
            reason, idempotency_key, actor_id, actor_name
          )
          values (
            v_oi.product_id, null, p_order_id, 'partial_return_restore',
            v_prev_stock, v_new_stock, v_return_qty,
            v_reason, 'ret:' || v_idem || ':' || v_oi.id::text,
            v_admin_id, v_actor_name
          )
          on conflict (idempotency_key) do nothing;
          v_units_restored := v_units_restored + v_return_qty;
        end if;
      end if;
    end if;

    -- Attributable commission for the returned units
    v_item_profit := greatest(0, round((v_oi.unit_price_snapshot - v_oi.reseller_price_snapshot) * v_return_qty, 2));
    v_commission_to_reverse := v_commission_to_reverse + v_item_profit;
    v_units_returned_total := v_units_returned_total + v_return_qty;

    v_sanitized_items := v_sanitized_items || jsonb_build_array(jsonb_build_object(
      'orderItemId', v_oi.id,
      'productId', v_oi.product_id,
      'variantId', v_oi.variant_id,
      'quantity', v_return_qty,
      'commissionAttributable', v_item_profit
    ));
  end loop;

  select not exists (
    select 1 from public.order_items where order_id = p_order_id and returned_quantity < quantity
  ) into v_all_returned;

  v_return_type := case
    when v_sale.id is not null and v_sale.sale_status in ('Earned', 'Partially Reversed', 'Paid') then 'exceptional_post_release'
    when v_all_returned then 'full'
    else 'partial'
  end;

  if v_order.order_type = 'reseller' and v_order.reseller_id is not null and v_commission_to_reverse > 0 then
    v_commission_reversed := public.reverse_reseller_commission_internal(
      p_order_id,
      v_commission_to_reverse,
      format('%s (%s unit(s) returned on %s)', v_reason, v_units_returned_total, v_order.order_number),
      'ret_comm:' || v_idem,
      v_all_returned
    );
  end if;

  if v_all_returned and v_order.order_status not in ('Returned', 'Refund Processing', 'Refunded') then
    update public.orders
    set order_status = 'Returned',
        inventory_restored_at = case when p_restore_inventory then coalesce(inventory_restored_at, now()) else inventory_restored_at end,
        inventory_restored_by = case when p_restore_inventory then coalesce(inventory_restored_by, v_admin_id) else inventory_restored_by end,
        inventory_restored_reason = case when p_restore_inventory then v_reason else inventory_restored_reason end
    where id = p_order_id;
  end if;

  insert into public.order_return_events (
    order_id, idempotency_key, return_type, items,
    units_restored, commission_reversed, reason, actor_id, actor_name
  )
  values (
    p_order_id, v_idem, v_return_type, v_sanitized_items,
    v_units_restored, v_commission_reversed, v_reason, v_admin_id, v_actor_name
  )
  returning id into v_event_id;

  insert into public.order_tracking_events (order_id, status, actor, note)
  values (
    p_order_id,
    case when v_all_returned then 'Returned' else 'Partial Return Processed' end,
    v_actor_name,
    format('Returned %s unit(s) (restocked: %s). Commission reversed: %s. Reason: %s',
      v_units_returned_total, v_units_restored, v_commission_reversed, v_reason)
  );

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id, v_actor_name, 'admin', 'process_order_return', v_order.order_number,
    jsonb_build_object(
      'eventId', v_event_id,
      'returnType', v_return_type,
      'unitsReturned', v_units_returned_total,
      'unitsRestored', v_units_restored,
      'commissionReversed', v_commission_reversed,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'eventId', v_event_id,
    'returnType', v_return_type,
    'allReturned', v_all_returned,
    'unitsReturned', v_units_returned_total,
    'unitsRestored', v_units_restored,
    'commissionReversed', v_commission_reversed
  );
end;
$$;

revoke all on function public.process_order_return_atomic(uuid, text, jsonb, boolean, text) from public;
revoke execute on function public.process_order_return_atomic(uuid, text, jsonb, boolean, text) from anon;
grant execute on function public.process_order_return_atomic(uuid, text, jsonb, boolean, text) to authenticated;

-- =============================================================================
-- 11. WITHDRAWAL WORKFLOW RPCs (RESELLER REQUEST + ADMIN REVIEW/PAYOUT)
-- =============================================================================
create or replace function public.request_reseller_withdrawal_atomic(
  p_amount numeric(12, 2),
  p_idempotency_key text,
  p_payout_method text default null,
  p_payout_account text default null,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_reseller_id uuid := public.current_reseller_id();
  v_reseller public.reseller_profiles%rowtype;
  v_existing public.reseller_withdrawals%rowtype;
  v_idem text := trim(coalesce(p_idempotency_key, ''));
  v_cfg jsonb;
  v_min_withdrawal numeric(12, 2);
  v_method text;
  v_account text;
  v_code text;
  v_attempt integer := 0;
  v_withdrawal_id uuid;
begin
  if auth.uid() is null or v_reseller_id is null then
    raise exception 'Permission denied: active approved reseller account required.';
  end if;

  if v_idem = '' or length(v_idem) < 8 or length(v_idem) > 128 then
    raise exception 'A valid idempotency_key (8-128 chars) is required.';
  end if;

  if p_amount is null or p_amount <= 0 then
    raise exception 'Withdrawal amount must be greater than zero.';
  end if;

  -- Serialize concurrent withdrawal requests for the same reseller
  perform pg_advisory_xact_lock(hashtextextended('withdraw:' || v_reseller_id::text, 0));

  select * into v_existing
  from public.reseller_withdrawals
  where reseller_id = v_reseller_id
    and idempotency_key = v_idem;

  if found then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'withdrawal', row_to_json(v_existing)
    );
  end if;

  -- Release any matured reserved commissions before checking withdrawable balance
  perform public.release_matured_reseller_commissions(v_reseller_id);

  v_cfg := public.get_reseller_wallet_config();
  v_min_withdrawal := coalesce((v_cfg ->> 'minWithdrawalAmount')::numeric(12, 2), 100);

  if p_amount < v_min_withdrawal then
    raise exception 'Minimum withdrawal amount is %.', v_min_withdrawal;
  end if;

  select * into v_reseller
  from public.reseller_profiles
  where id = v_reseller_id
  for update;

  if not found then
    raise exception 'Reseller profile not found.';
  end if;

  if v_reseller.available_balance < p_amount then
    raise exception 'Insufficient available balance (%) for requested withdrawal (%).',
      v_reseller.available_balance, p_amount;
  end if;

  v_method := left(coalesce(nullif(trim(p_payout_method), ''), nullif(trim(v_reseller.payout_method), ''), 'bKash'), 60);
  v_account := left(coalesce(nullif(trim(p_payout_account), ''), trim(v_reseller.payout_account)), 180);

  if v_account = '' then
    raise exception 'Please provide a payout account number/details before requesting a withdrawal.';
  end if;

  loop
    v_attempt := v_attempt + 1;
    v_code := 'WD-' || to_char(timezone('UTC', now()), 'YYYY') || '-' ||
      upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    exit when not exists (select 1 from public.reseller_withdrawals where withdrawal_code = v_code);
    if v_attempt >= 10 then
      raise exception 'Could not generate a unique withdrawal code.';
    end if;
  end loop;

  insert into public.reseller_withdrawals (
    withdrawal_code, reseller_id, amount, payout_method, payout_account,
    status, idempotency_key, request_note
  )
  values (
    v_code, v_reseller_id, round(p_amount, 2), v_method, v_account,
    'requested', v_idem, left(trim(coalesce(p_note, '')), 300)
  )
  returning * into v_existing;

  v_withdrawal_id := v_existing.id;

  -- Lock funds: move from available_balance into withdrawal_hold_balance
  update public.reseller_profiles
  set available_balance = available_balance - round(p_amount, 2),
      withdrawal_hold_balance = withdrawal_hold_balance + round(p_amount, 2),
      updated_at = now()
  where id = v_reseller_id;

  insert into public.wallet_transactions (
    reseller_id, order_id, reference_id, transaction_type, amount, status,
    available_balance_impact, reserved_balance_impact, idempotency_key, description
  )
  values (
    v_reseller_id, null, v_code, 'withdrawal_requested', -round(p_amount, 2), 'Requested',
    -round(p_amount, 2), 0, 'wd_req:' || v_withdrawal_id::text,
    format('Withdrawal requested via %s (%s)', v_method, v_account)
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'withdrawal', row_to_json(v_existing)
  );
end;
$$;

revoke all on function public.request_reseller_withdrawal_atomic(numeric, text, text, text, text) from public;
revoke execute on function public.request_reseller_withdrawal_atomic(numeric, text, text, text, text) from anon;
grant execute on function public.request_reseller_withdrawal_atomic(numeric, text, text, text, text) to authenticated;

create or replace function public.review_reseller_withdrawal_atomic(
  p_withdrawal_id uuid,
  p_action text,
  p_payment_reference text default '',
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_actor_name text;
  v_action text := lower(trim(coalesce(p_action, '')));
  v_ref text := left(trim(coalesce(p_payment_reference, '')), 140);
  v_note text := left(trim(coalesce(p_admin_note, '')), 400);
  v_wd public.reseller_withdrawals%rowtype;
  v_reseller public.reseller_profiles%rowtype;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if v_action not in ('approve', 'reject', 'mark_paid', 'mark_failed') then
    raise exception 'Invalid withdrawal action. Allowed: approve, reject, mark_paid, mark_failed.';
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  select * into v_wd
  from public.reseller_withdrawals
  where id = p_withdrawal_id
  for update;

  if not found then
    raise exception 'Withdrawal request not found.';
  end if;

  select * into v_reseller
  from public.reseller_profiles
  where id = v_wd.reseller_id
  for update;

  if v_action = 'approve' then
    if v_wd.status <> 'requested' then
      raise exception 'Only requested withdrawals can be approved (current status: %).', v_wd.status;
    end if;

    update public.reseller_withdrawals
    set status = 'approved',
        admin_note = case when v_note <> '' then v_note else admin_note end,
        approved_by = v_admin_id,
        approved_at = now()
    where id = p_withdrawal_id
    returning * into v_wd;

    insert into public.wallet_transactions (
      reseller_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_wd.reseller_id, v_wd.withdrawal_code, 'withdrawal_approved', v_wd.amount, 'Approved',
      0, 0, 'wd_app:' || v_wd.id::text,
      coalesce(nullif(v_note, ''), 'Withdrawal approved by ' || v_actor_name)
    )
    on conflict (idempotency_key) do nothing;

  elsif v_action in ('reject', 'mark_failed') then
    if v_wd.status not in ('requested', 'approved') then
      raise exception 'Cannot reject/fail withdrawal in status "%".', v_wd.status;
    end if;

    update public.reseller_withdrawals
    set status = case when v_action = 'reject' then 'rejected' else 'failed' end,
        admin_note = case when v_note <> '' then v_note else admin_note end,
        rejected_by = v_admin_id,
        rejected_at = now()
    where id = p_withdrawal_id
    returning * into v_wd;

    -- Return held withdrawal amount cleanly back to available_balance
    update public.reseller_profiles
    set withdrawal_hold_balance = greatest(0, withdrawal_hold_balance - v_wd.amount),
        available_balance = available_balance + v_wd.amount,
        updated_at = now()
    where id = v_wd.reseller_id;

    insert into public.wallet_transactions (
      reseller_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_wd.reseller_id, v_wd.withdrawal_code, 'withdrawal_rejected', v_wd.amount,
      case when v_action = 'reject' then 'Rejected' else 'Failed' end,
      v_wd.amount, 0, 'wd_rej:' || v_wd.id::text,
      format('Withdrawal %s — returned to available balance. %s',
        case when v_action = 'reject' then 'rejected' else 'failed' end,
        coalesce(nullif(v_note, ''), ''))
    )
    on conflict (idempotency_key) do nothing;

  elsif v_action = 'mark_paid' then
    if v_wd.status <> 'approved' then
      raise exception 'Only approved withdrawals can be marked as paid (current status: %).', v_wd.status;
    end if;

    if v_ref = '' then
      raise exception 'A payment reference / transaction ID is required to mark a withdrawal as paid.';
    end if;

    update public.reseller_withdrawals
    set status = 'paid',
        payment_reference = v_ref,
        admin_note = case when v_note <> '' then v_note else admin_note end,
        paid_by = v_admin_id,
        paid_at = now()
    where id = p_withdrawal_id
    returning * into v_wd;

    update public.reseller_profiles
    set withdrawal_hold_balance = greatest(0, withdrawal_hold_balance - v_wd.amount),
        withdrawn_total = withdrawn_total + v_wd.amount,
        updated_at = now()
    where id = v_wd.reseller_id;

    insert into public.wallet_transactions (
      reseller_id, reference_id, transaction_type, amount, status,
      available_balance_impact, reserved_balance_impact, idempotency_key, description
    )
    values (
      v_wd.reseller_id, v_wd.withdrawal_code, 'withdrawal_paid', -v_wd.amount, 'Paid',
      0, 0, 'wd_paid:' || v_wd.id::text,
      format('Withdrawal paid via %s · Ref: %s', v_wd.payout_method, v_ref)
    )
    on conflict (idempotency_key) do nothing;
  end if;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id, v_actor_name, 'admin', 'reseller_withdrawal_' || v_action, v_wd.withdrawal_code,
    jsonb_build_object(
      'withdrawalId', v_wd.id,
      'resellerId', v_wd.reseller_id,
      'amount', v_wd.amount,
      'status', v_wd.status,
      'paymentReference', v_wd.payment_reference,
      'note', v_note
    )
  );

  return jsonb_build_object('ok', true, 'withdrawal', row_to_json(v_wd));
end;
$$;

revoke all on function public.review_reseller_withdrawal_atomic(uuid, text, text, text) from public;
revoke execute on function public.review_reseller_withdrawal_atomic(uuid, text, text, text) from anon;
grant execute on function public.review_reseller_withdrawal_atomic(uuid, text, text, text) to authenticated;

-- =============================================================================
-- 12. MANUAL INVENTORY ADJUSTMENT & VARIANT MANAGEMENT RPCs (ADMIN ONLY)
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
-- 13. ADMIN AUDITED WALLET ADJUSTMENT RPC (Append-Only Ledger Entry)
-- =============================================================================
create or replace function public.record_reseller_wallet_adjustment_atomic(
  p_reseller_id uuid,
  p_amount numeric(12, 2),
  p_reason text,
  p_idempotency_key text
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
  v_reason text := left(trim(coalesce(p_reason, '')), 300);
  v_idem text := trim(coalesce(p_idempotency_key, ''));
  v_amount numeric(12, 2) := round(coalesce(p_amount, 0), 2);
  v_txn_id uuid;
  v_ref_id text;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if v_amount = 0 then
    raise exception 'Adjustment amount cannot be zero.';
  end if;

  if abs(v_amount) > 10000000 then
    raise exception 'Adjustment amount exceeds maximum single adjustment limit.';
  end if;

  if v_reason = '' then
    raise exception 'A reason is required for every manual wallet adjustment.';
  end if;

  if v_idem = '' or length(v_idem) < 8 or length(v_idem) > 128 then
    raise exception 'A valid idempotency_key (8-128 chars) is required.';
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

  v_ref_id := 'ADJ-' || upper(substr(md5(v_idem), 1, 10));

  insert into public.wallet_transactions (
    reseller_id, reference_id, transaction_type, amount, status,
    available_balance_impact, reserved_balance_impact, idempotency_key, description
  )
  values (
    p_reseller_id, v_ref_id, 'wallet_adjustment', v_amount, 'Completed',
    v_amount, 0, 'admin_adj:' || v_idem,
    format('Manual adjustment by %s: %s', v_actor_name, v_reason)
  )
  on conflict (idempotency_key) do nothing
  returning id into v_txn_id;

  if v_txn_id is null then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'availableBalance', v_reseller.available_balance
    );
  end if;

  update public.reseller_profiles
  set available_balance = available_balance + v_amount,
      total_earnings = case when v_amount > 0 then total_earnings + v_amount else total_earnings end,
      updated_at = now()
  where id = p_reseller_id
  returning * into v_reseller;

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id, v_actor_name, 'admin', 'reseller_wallet_adjustment', v_ref_id,
    jsonb_build_object(
      'resellerId', p_reseller_id,
      'amount', v_amount,
      'reason', v_reason,
      'newAvailableBalance', v_reseller.available_balance
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'transactionId', v_txn_id,
    'referenceId', v_ref_id,
    'availableBalance', v_reseller.available_balance
  );
end;
$$;

revoke all on function public.record_reseller_wallet_adjustment_atomic(uuid, numeric, text, text) from public;
revoke execute on function public.record_reseller_wallet_adjustment_atomic(uuid, numeric, text, text) from anon;
grant execute on function public.record_reseller_wallet_adjustment_atomic(uuid, numeric, text, text) to authenticated;

-- Notify PostgREST to reload schema cache
notify pgrst, 'reload schema';
