-- =============================================================================
-- MIGRATION 011: ALLOW FORWARD ORDER STATUS SKIPS IN ADMIN WORKFLOW
-- =============================================================================
-- Why this migration is required:
--   The strict step-by-step transition matrix is enforced directly inside
--   public.transition_order_status_atomic() (migration 003:977–991), which
--   currently blocks forward jumps such as "Order Confirmed" -> "Delivered"
--   or "Processing" -> "Delivered". Migrations 001–010 must remain untouched.
--
-- What changes:
--   - ONLY the v_transition_allowed CASE expression inside
--     public.transition_order_status_atomic().
--   - Allows Admin to move an order directly forward to any later core delivery
--     status without manually stepping through skipped intermediate statuses.
--   - Also allows "Failed Delivery" -> "Delivered" on courier reattempt.
--
-- What is preserved identically from migration 003:
--   - Exact function signature, parameter names, defaults, and return type.
--   - SECURITY DEFINER, set search_path = public, auth, and REVOKE/GRANTs.
--   - Admin-only auth check (auth.uid() is not null and public.is_admin()).
--   - Same-status rejection and unpaid-refund guards.
--   - No backward transitions and no exits from terminal states beyond 003 rules.
--   - Single actual Admin tracking event & activity log (no fabricated history).
--   - Inventory auto-restore on pre-ship cancel & manual restore on Returned.
--   - Idempotent Delivered + Paid reseller commission crediting & reversals.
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

  -- Forward-only order lifecycle state machine (allows skipping intermediate delivery steps).
  -- Backward transitions and terminal state exits remain strictly blocked.
  v_transition_allowed := case v_order.order_status
    when 'Order Placed' then p_next_status in (
      'Order Confirmed', 'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'
    )
    when 'Order Confirmed' then p_next_status in (
      'Processing', 'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'
    )
    when 'Processing' then p_next_status in (
      'Ready to Ship', 'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'
    )
    when 'Ready to Ship' then p_next_status in (
      'Shipped', 'Out for Delivery', 'Delivered', 'Cancelled'
    )
    when 'Shipped' then p_next_status in (
      'Out for Delivery', 'Delivered', 'Failed Delivery', 'Returned'
    )
    when 'Out for Delivery' then p_next_status in (
      'Delivered', 'Failed Delivery', 'Returned'
    )
    when 'Failed Delivery' then p_next_status in (
      'Out for Delivery', 'Delivered', 'Returned', 'Cancelled'
    )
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
