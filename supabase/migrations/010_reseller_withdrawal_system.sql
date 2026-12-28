-- =============================================================================
-- MIGRATION 010: RESELLER WITHDRAWAL REQUEST & MANUAL PAYOUT SYSTEM
-- =============================================================================
-- Scope:
--   - Built strictly on migrations 001–008 (NO dependency on migration 009).
--   - Does NOT modify migration 001–008 files.
--   - Does NOT alter order commission earning or reversal logic.
--   - Manual transfer model: Admin sends funds externally via bKash/Nagad/Rocket
--     and then clicks "Mark Paid" with optional TrxID/reference.
--   - Replaces record_reseller_wallet_adjustment_atomic with the exact same
--     signature, defaults, return type, SECURITY DEFINER, search_path, and
--     grants/revokes to reject direct manual payout while preserving 100% of
--     existing bonus and adjustment behavior.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. RESELLER PROFILES: Add reserved_balance and withdrawn_total (idempotent)
-- -----------------------------------------------------------------------------
alter table public.reseller_profiles
  add column if not exists reserved_balance numeric(14, 2) not null default 0,
  add column if not exists withdrawn_total numeric(14, 2) not null default 0;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_reseller_reserved_balance_nonneg'
      and conrelid = 'public.reseller_profiles'::regclass
  ) then
    alter table public.reseller_profiles
      add constraint chk_reseller_reserved_balance_nonneg check (reserved_balance >= 0);
  end if;

  if not exists (
    select 1
    from pg_constraint
    where conname = 'chk_reseller_withdrawn_total_nonneg'
      and conrelid = 'public.reseller_profiles'::regclass
  ) then
    alter table public.reseller_profiles
      add constraint chk_reseller_withdrawn_total_nonneg check (withdrawn_total >= 0);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. WALLET TRANSACTIONS: Strictly safe, fail-closed CHECK constraint update
--    Expected old values (from 001_initial_schema.sql:333):
--      order_earning, order_reversal, payout, bonus, adjustment
--    New values added:
--      withdrawal_reserve, withdrawal_release
-- -----------------------------------------------------------------------------
do $$
declare
  v_attnum smallint;
  v_conname text := 'wallet_transactions_transaction_type_check';
  v_def text;
  v_conkey smallint[];
  v_vals text[];
  v_old_vals text[] := array[
    'adjustment',
    'bonus',
    'order_earning',
    'order_reversal',
    'payout'
  ];
  v_new_vals text[] := array[
    'adjustment',
    'bonus',
    'order_earning',
    'order_reversal',
    'payout',
    'withdrawal_release',
    'withdrawal_reserve'
  ];
  v_extra_count integer;
begin
  select a.attnum into v_attnum
  from pg_attribute a
  where a.attrelid = 'public.wallet_transactions'::regclass
    and a.attname = 'transaction_type'
    and not a.attisdropped;

  if v_attnum is null then
    raise exception 'Column public.wallet_transactions.transaction_type not found.';
  end if;

  -- Fail closed if any OTHER CHECK constraint references transaction_type.
  select count(*) into v_extra_count
  from pg_constraint c
  where c.conrelid = 'public.wallet_transactions'::regclass
    and c.contype = 'c'
    and v_attnum = any(c.conkey)
    and c.conname <> v_conname;

  if v_extra_count > 0 then
    raise exception 'Aborted: found % unexpected CHECK constraint(s) referencing transaction_type besides "%". Inspect pg_constraint manually.',
      v_extra_count, v_conname;
  end if;

  select c.conkey, pg_get_constraintdef(c.oid)
  into v_conkey, v_def
  from pg_constraint c
  where c.conrelid = 'public.wallet_transactions'::regclass
    and c.contype = 'c'
    and c.conname = v_conname;

  if not found then
    raise exception 'Aborted: expected CHECK constraint "%" not found on public.wallet_transactions. Inspect pg_constraint manually.',
      v_conname;
  end if;

  -- Must be strictly single-column on transaction_type (never a combined constraint).
  if v_conkey is distinct from array[v_attnum] then
    raise exception 'Aborted: constraint "%" is not strictly a single-column check on transaction_type (conkey=%).',
      v_conname, v_conkey;
  end if;

  -- Must be a simple list check with no extra predicates.
  if v_def ~* '\m(and|or|not|like|ilike|length)\M' or v_def ~ '<>|!=' then
    raise exception 'Aborted: constraint "%" contains unexpected predicate logic: %',
      v_conname, v_def;
  end if;

  select array_agg(m[1] order by m[1])
  into v_vals
  from regexp_matches(v_def, '''([^'']+)''', 'g') as m;

  -- Idempotent rerun: already migrated to the exact 7 allowed values.
  if coalesce(v_vals, array[]::text[]) = v_new_vals then
    raise notice 'Constraint "%" already matches the 7-value definition; skipping.', v_conname;
    return;
  end if;

  -- First apply: only proceed if it matches the exact 5 original values.
  if coalesce(v_vals, array[]::text[]) is distinct from v_old_vals then
    raise exception 'Aborted: constraint "%" has unexpected values (%); expected % or %.',
      v_conname, v_vals, v_old_vals, v_new_vals;
  end if;

  execute format('alter table public.wallet_transactions drop constraint %I', v_conname);

  alter table public.wallet_transactions
    add constraint wallet_transactions_transaction_type_check
    check (transaction_type in (
      'order_earning',
      'order_reversal',
      'payout',
      'bonus',
      'adjustment',
      'withdrawal_reserve',
      'withdrawal_release'
    ));
end $$;

-- -----------------------------------------------------------------------------
-- 3. TABLE: public.reseller_withdrawal_requests
-- -----------------------------------------------------------------------------
create table if not exists public.reseller_withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  withdrawal_number text not null unique,
  reseller_id uuid not null references public.reseller_profiles (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  amount numeric(14, 2) not null
    check (amount::text not in ('NaN', 'Infinity', '-Infinity') and amount > 0 and amount <= 10000000),
  status text not null default 'Pending'
    check (status in ('Pending', 'Paid', 'Rejected')),
  payout_method text not null
    check (payout_method in ('bKash', 'Nagad', 'Rocket')),
  payout_account text not null
    check (length(trim(payout_account)) between 4 and 120),
  note text not null default ''
    check (length(note) <= 400),
  idempotency_key text not null
    check (length(trim(idempotency_key)) between 8 and 120),
  payment_reference text not null default ''
    check (length(payment_reference) <= 140),
  admin_note text not null default ''
    check (length(admin_note) <= 400),
  rejection_reason text not null default ''
    check (length(rejection_reason) <= 400),
  processed_by uuid references public.profiles (id) on delete set null,
  processed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (reseller_id, idempotency_key),
  constraint chk_wd_rejection_reason_required
    check (status <> 'Rejected' or length(trim(rejection_reason)) >= 3),
  constraint chk_wd_processed_at_required
    check (status not in ('Paid', 'Rejected') or processed_at is not null)
);

create index if not exists idx_reseller_wd_req_reseller
  on public.reseller_withdrawal_requests (reseller_id, created_at desc);
create index if not exists idx_reseller_wd_req_status
  on public.reseller_withdrawal_requests (status, created_at desc);
create index if not exists idx_reseller_wd_req_user
  on public.reseller_withdrawal_requests (user_id, created_at desc);

drop trigger if exists trg_reseller_wd_req_updated_at on public.reseller_withdrawal_requests;
create trigger trg_reseller_wd_req_updated_at
  before update on public.reseller_withdrawal_requests
  for each row execute function public.set_updated_at();

-- Strict RLS & minimal grants: mutations ONLY through SECURITY DEFINER RPCs.
alter table public.reseller_withdrawal_requests enable row level security;

drop policy if exists reseller_wd_req_select_own_or_admin on public.reseller_withdrawal_requests;
create policy reseller_wd_req_select_own_or_admin
  on public.reseller_withdrawal_requests
  for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

revoke all on public.reseller_withdrawal_requests from public, anon, authenticated;
grant select on public.reseller_withdrawal_requests to authenticated;

-- -----------------------------------------------------------------------------
-- 4. RPC A: create_reseller_withdrawal_request_atomic
--    Distinct name (avoids collision with migration 009's unused RPC).
--    Unconstrained p_amount numeric rejects NaN/Infinity/excess decimals BEFORE cast.
--    Uses existing 6-column public.activity_logs convention.
-- -----------------------------------------------------------------------------
create or replace function public.create_reseller_withdrawal_request_atomic(
  p_amount numeric,
  p_payout_method text,
  p_payout_account text,
  p_note text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_actor_name text;
  v_reseller public.reseller_profiles%rowtype;
  v_existing public.reseller_withdrawal_requests%rowtype;
  v_req public.reseller_withdrawal_requests%rowtype;
  v_amount numeric(14, 2);
  v_method text := trim(coalesce(p_payout_method, ''));
  v_account text := trim(coalesce(p_payout_account, ''));
  v_note text := left(trim(coalesce(p_note, '')), 400);
  v_key text := trim(coalesce(p_idempotency_key, ''));
  v_wd_number text;
  v_attempt integer := 0;
  v_txn_id uuid;
  v_constraint text;
begin
  if v_user_id is null then
    raise exception 'Authentication required.';
  end if;

  if not exists (
    select 1
    from public.profiles p
    where p.id = v_user_id
      and p.role = 'reseller'
      and p.account_status = 'Active'
  ) then
    raise exception 'Active reseller account required.';
  end if;

  if p_amount is null or p_amount::text in ('NaN', 'Infinity', '-Infinity') then
    raise exception 'Withdrawal amount must be a valid finite number.';
  end if;

  if p_amount <> round(p_amount, 2) then
    raise exception 'Withdrawal amount must have at most 2 decimal places.';
  end if;

  if p_amount <= 0 or p_amount > 10000000 then
    raise exception 'Withdrawal amount must be greater than 0 and at most 10,000,000.';
  end if;

  v_amount := p_amount::numeric(14, 2);

  if v_method not in ('bKash', 'Nagad', 'Rocket') then
    raise exception 'Payout method must be one of: bKash, Nagad, Rocket.';
  end if;

  if length(v_account) < 4 or length(v_account) > 120 then
    raise exception 'A valid payout account (4-120 characters) is required.';
  end if;

  if length(v_key) < 8 or length(v_key) > 120 then
    raise exception 'A valid idempotency key (8-120 characters) is required.';
  end if;

  -- Lock reseller_profiles row (no existing withdrawal row to lock).
  select * into v_reseller
  from public.reseller_profiles
  where user_id = v_user_id
  for update;

  if not found then
    raise exception 'Reseller profile not found.';
  end if;

  if v_reseller.reseller_status is distinct from 'Active' then
    raise exception 'Only active resellers can submit withdrawal requests.';
  end if;

  -- Idempotency check BEFORE balance check so legitimate retries replay cleanly.
  select * into v_existing
  from public.reseller_withdrawal_requests
  where reseller_id = v_reseller.id
    and idempotency_key = v_key;

  if found then
    if v_existing.amount <> v_amount
       or v_existing.payout_method <> v_method
       or v_existing.payout_account <> v_account then
      raise exception 'Idempotency key already used with different withdrawal details.';
    end if;

    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'request', to_jsonb(v_existing),
      'availableBalance', v_reseller.available_balance,
      'reservedBalance', v_reseller.reserved_balance,
      'withdrawnTotal', v_reseller.withdrawn_total
    );
  end if;

  if v_reseller.available_balance < v_amount then
    raise exception 'Insufficient available balance (%) for withdrawal request (%).',
      v_reseller.available_balance, v_amount;
  end if;

  -- Generate unique withdrawal_number without requiring extra sequence grants.
  loop
    v_attempt := v_attempt + 1;
    v_wd_number := 'WD-' || to_char(now() at time zone 'UTC', 'YYYYMMDD')
      || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
    begin
      insert into public.reseller_withdrawal_requests (
        withdrawal_number, reseller_id, user_id, amount, status,
        payout_method, payout_account, note, idempotency_key
      )
      values (
        v_wd_number, v_reseller.id, v_user_id, v_amount, 'Pending',
        v_method, v_account, v_note, v_key
      )
      returning * into v_req;
      exit;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint is distinct from 'reseller_withdrawal_requests_withdrawal_number_key' then
        raise;
      end if;
      if v_attempt >= 10 then
        raise exception 'Could not allocate a unique withdrawal number.';
      end if;
    end;
  end loop;

  update public.reseller_profiles
  set available_balance = available_balance - v_amount,
      reserved_balance = reserved_balance + v_amount,
      updated_at = now()
  where id = v_reseller.id
  returning * into v_reseller;

  -- Append-only reserve entry; status = Completed because reservation itself completed.
  insert into public.wallet_transactions (
    reseller_id, reference_id, transaction_type, amount, status, description
  )
  values (
    v_reseller.id,
    v_req.withdrawal_number,
    'withdrawal_reserve',
    (-v_amount)::numeric(12, 2),
    'Completed',
    left(format('Reserved for withdrawal request %s (%s: %s)', v_req.withdrawal_number, v_method, v_account), 300)
  )
  on conflict (reference_id, transaction_type) do nothing
  returning id into v_txn_id;

  if v_txn_id is null then
    raise exception 'Duplicate withdrawal reserve ledger entry for %.', v_req.withdrawal_number;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, v_reseller.business_name, 'Reseller')
  into v_actor_name
  from public.profiles
  where id = v_user_id;

  -- Existing 6-column activity_logs convention.
  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_user_id,
    coalesce(v_actor_name, 'Reseller'),
    'reseller',
    'reseller_withdrawal_requested',
    v_req.withdrawal_number,
    jsonb_build_object(
      'resellerId', v_reseller.id,
      'withdrawalId', v_req.id,
      'withdrawalNumber', v_req.withdrawal_number,
      'transactionId', v_txn_id,
      'amount', v_amount,
      'payoutMethod', v_method
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'request', to_jsonb(v_req),
    'availableBalance', v_reseller.available_balance,
    'reservedBalance', v_reseller.reserved_balance,
    'withdrawnTotal', v_reseller.withdrawn_total
  );
end;
$$;

revoke all on function public.create_reseller_withdrawal_request_atomic(numeric, text, text, text, text) from public, anon;
grant execute on function public.create_reseller_withdrawal_request_atomic(numeric, text, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 5. RPC B: admin_mark_withdrawal_paid_atomic
--    Lock order: reseller_withdrawal_requests -> reseller_profiles (deadlock-free).
--    Moves amount from reserved_balance -> withdrawn_total; NEVER changes available_balance.
-- -----------------------------------------------------------------------------
create or replace function public.admin_mark_withdrawal_paid_atomic(
  p_withdrawal_id uuid,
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
  v_req public.reseller_withdrawal_requests%rowtype;
  v_reseller public.reseller_profiles%rowtype;
  v_ref text := left(trim(coalesce(p_payment_reference, '')), 140);
  v_note text := left(trim(coalesce(p_admin_note, '')), 400);
  v_txn_id uuid;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_withdrawal_id is null then
    raise exception 'Withdrawal request ID is required.';
  end if;

  select * into v_req
  from public.reseller_withdrawal_requests
  where id = p_withdrawal_id
  for update;

  if not found then
    raise exception 'Withdrawal request not found.';
  end if;

  select * into v_reseller
  from public.reseller_profiles
  where id = v_req.reseller_id
  for update;

  if not found then
    raise exception 'Reseller profile not found.';
  end if;

  if v_req.status = 'Paid' then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'request', to_jsonb(v_req),
      'availableBalance', v_reseller.available_balance,
      'reservedBalance', v_reseller.reserved_balance,
      'withdrawnTotal', v_reseller.withdrawn_total
    );
  end if;

  if v_req.status <> 'Pending' then
    raise exception 'Cannot mark withdrawal % as Paid because status is %.',
      v_req.withdrawal_number, v_req.status;
  end if;

  if v_reseller.reserved_balance < v_req.amount then
    raise exception 'Reserved balance (%) is lower than withdrawal amount (%).',
      v_reseller.reserved_balance, v_req.amount;
  end if;

  update public.reseller_withdrawal_requests
  set status = 'Paid',
      payment_reference = v_ref,
      admin_note = v_note,
      processed_by = v_admin_id,
      processed_at = now(),
      updated_at = now()
  where id = v_req.id
  returning * into v_req;

  -- Finalize payout: reserved_balance -= amount, withdrawn_total += amount.
  -- available_balance is NOT modified (already deducted when reserved).
  update public.reseller_profiles
  set reserved_balance = reserved_balance - v_req.amount,
      withdrawn_total = withdrawn_total + v_req.amount,
      updated_at = now()
  where id = v_reseller.id
  returning * into v_reseller;

  insert into public.wallet_transactions (
    reseller_id, reference_id, transaction_type, amount, status, description
  )
  values (
    v_reseller.id,
    v_req.withdrawal_number,
    'payout',
    (-v_req.amount)::numeric(12, 2),
    'Completed',
    left(
      format(
        'Withdrawal %s paid via %s (%s)%s',
        v_req.withdrawal_number,
        v_req.payout_method,
        v_req.payout_account,
        case when v_ref <> '' then ' | Ref: ' || v_ref else '' end
      ),
      300
    )
  )
  on conflict (reference_id, transaction_type) do nothing
  returning id into v_txn_id;

  if v_txn_id is null then
    raise exception 'Payout ledger entry already exists for %.', v_req.withdrawal_number;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  -- Existing 6-column activity_logs convention.
  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    coalesce(v_actor_name, 'Admin'),
    'admin',
    'reseller_withdrawal_paid',
    v_req.withdrawal_number,
    jsonb_build_object(
      'resellerId', v_reseller.id,
      'withdrawalId', v_req.id,
      'withdrawalNumber', v_req.withdrawal_number,
      'transactionId', v_txn_id,
      'amount', v_req.amount,
      'paymentReference', v_ref
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'request', to_jsonb(v_req),
    'availableBalance', v_reseller.available_balance,
    'reservedBalance', v_reseller.reserved_balance,
    'withdrawnTotal', v_reseller.withdrawn_total
  );
end;
$$;

revoke all on function public.admin_mark_withdrawal_paid_atomic(uuid, text, text) from public, anon;
grant execute on function public.admin_mark_withdrawal_paid_atomic(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 6. RPC C: admin_reject_withdrawal_atomic
--    Lock order: reseller_withdrawal_requests -> reseller_profiles (deadlock-free).
--    Returns amount from reserved_balance -> available_balance; NEVER touches withdrawn_total.
-- -----------------------------------------------------------------------------
create or replace function public.admin_reject_withdrawal_atomic(
  p_withdrawal_id uuid,
  p_rejection_reason text,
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
  v_req public.reseller_withdrawal_requests%rowtype;
  v_reseller public.reseller_profiles%rowtype;
  v_reason text := left(trim(coalesce(p_rejection_reason, '')), 400);
  v_note text := left(trim(coalesce(p_admin_note, '')), 400);
  v_txn_id uuid;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Permission denied: authenticated administrator access required.';
  end if;

  if p_withdrawal_id is null then
    raise exception 'Withdrawal request ID is required.';
  end if;

  if length(v_reason) < 3 then
    raise exception 'A rejection reason (at least 3 characters) is required.';
  end if;

  select * into v_req
  from public.reseller_withdrawal_requests
  where id = p_withdrawal_id
  for update;

  if not found then
    raise exception 'Withdrawal request not found.';
  end if;

  select * into v_reseller
  from public.reseller_profiles
  where id = v_req.reseller_id
  for update;

  if not found then
    raise exception 'Reseller profile not found.';
  end if;

  if v_req.status = 'Rejected' then
    return jsonb_build_object(
      'ok', true,
      'idempotent_replay', true,
      'request', to_jsonb(v_req),
      'availableBalance', v_reseller.available_balance,
      'reservedBalance', v_reseller.reserved_balance,
      'withdrawnTotal', v_reseller.withdrawn_total
    );
  end if;

  if v_req.status <> 'Pending' then
    raise exception 'Cannot reject withdrawal % because status is %.',
      v_req.withdrawal_number, v_req.status;
  end if;

  if v_reseller.reserved_balance < v_req.amount then
    raise exception 'Reserved balance (%) is lower than withdrawal amount (%).',
      v_reseller.reserved_balance, v_req.amount;
  end if;

  update public.reseller_withdrawal_requests
  set status = 'Rejected',
      rejection_reason = v_reason,
      admin_note = v_note,
      processed_by = v_admin_id,
      processed_at = now(),
      updated_at = now()
  where id = v_req.id
  returning * into v_req;

  -- Refund reserved amount back to available_balance; withdrawn_total unchanged.
  update public.reseller_profiles
  set reserved_balance = reserved_balance - v_req.amount,
      available_balance = available_balance + v_req.amount,
      updated_at = now()
  where id = v_reseller.id
  returning * into v_reseller;

  insert into public.wallet_transactions (
    reseller_id, reference_id, transaction_type, amount, status, description
  )
  values (
    v_reseller.id,
    v_req.withdrawal_number,
    'withdrawal_release',
    v_req.amount::numeric(12, 2),
    'Completed',
    left(format('Released reserve for rejected withdrawal %s: %s', v_req.withdrawal_number, v_reason), 300)
  )
  on conflict (reference_id, transaction_type) do nothing
  returning id into v_txn_id;

  if v_txn_id is null then
    raise exception 'Release ledger entry already exists for %.', v_req.withdrawal_number;
  end if;

  select coalesce(nullif(trim(full_name), ''), email, 'Admin')
  into v_actor_name
  from public.profiles
  where id = v_admin_id;

  -- Existing 6-column activity_logs convention.
  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, metadata)
  values (
    v_admin_id,
    coalesce(v_actor_name, 'Admin'),
    'admin',
    'reseller_withdrawal_rejected',
    v_req.withdrawal_number,
    jsonb_build_object(
      'resellerId', v_reseller.id,
      'withdrawalId', v_req.id,
      'withdrawalNumber', v_req.withdrawal_number,
      'transactionId', v_txn_id,
      'amount', v_req.amount,
      'rejectionReason', v_reason
    )
  );

  return jsonb_build_object(
    'ok', true,
    'idempotent_replay', false,
    'request', to_jsonb(v_req),
    'availableBalance', v_reseller.available_balance,
    'reservedBalance', v_reseller.reserved_balance,
    'withdrawnTotal', v_reseller.withdrawn_total
  );
end;
$$;

revoke all on function public.admin_reject_withdrawal_atomic(uuid, text, text) from public, anon;
grant execute on function public.admin_reject_withdrawal_atomic(uuid, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7. REPLACE record_reseller_wallet_adjustment_atomic (from migration 003)
--    Preserves exact signature, defaults, return type, SECURITY DEFINER,
--    search_path, grants/revokes, and 100% of bonus/adjustment behavior.
--    Rejects direct manual payout transactions.
-- -----------------------------------------------------------------------------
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

  if v_type = 'payout' then
    raise exception 'Direct manual payout is disabled. Use the reseller withdrawal request and Mark Paid workflow.';
  end if;

  if v_type not in ('bonus', 'adjustment') then
    raise exception 'Allowed manual transaction types: bonus, adjustment.';
  end if;

  if p_amount is null
     or p_amount::text in ('NaN', 'Infinity', '-Infinity')
     or p_amount = 0
     or abs(p_amount) > 9999999999.99 then
    raise exception 'Transaction amount must be a finite non-zero number within range.';
  end if;

  if v_type = 'bonus' then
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
