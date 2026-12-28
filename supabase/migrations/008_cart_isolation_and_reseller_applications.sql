-- =============================================================================
-- TechVault Migration 008: Strict Cart & Wishlist Isolation, Reseller Applications,
-- Atomic Approval RPC & Protected Admin Role Granting
-- Safe, idempotent (uses IF NOT EXISTS / CREATE OR REPLACE / DROP POLICY IF EXISTS).
-- Does NOT delete or truncate any existing customer, reseller, cart, or order data.
-- Run in Supabase Dashboard → SQL Editor AFTER migrations 001–007.
-- =============================================================================

-- Ensure set_updated_at() helper exists even if run independently after 001–002
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- =============================================================================
-- 1. USER-ISOLATED SHOPPING CART (Source of Truth: auth.uid())
-- =============================================================================
create table if not exists public.cart_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id text not null references public.products (id) on delete cascade,
  variant_key text not null default '',
  selected_color text not null default 'Standard',
  selected_storage text not null default '',
  quantity integer not null default 1 check (quantity > 0 and quantity <= 999),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, product_id, variant_key)
);

create index if not exists idx_cart_items_user_id on public.cart_items (user_id);
create index if not exists idx_cart_items_product_id on public.cart_items (product_id);

drop trigger if exists trg_cart_items_updated_at on public.cart_items;
create trigger trg_cart_items_updated_at
  before update on public.cart_items
  for each row execute function public.set_updated_at();

alter table public.cart_items enable row level security;

drop policy if exists cart_items_select_own on public.cart_items;
create policy cart_items_select_own on public.cart_items
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists cart_items_insert_own on public.cart_items;
create policy cart_items_insert_own on public.cart_items
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.products p
      where p.id = cart_items.product_id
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

drop policy if exists cart_items_update_own on public.cart_items;
create policy cart_items_update_own on public.cart_items
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

drop policy if exists cart_items_delete_own on public.cart_items;
create policy cart_items_delete_own on public.cart_items
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.cart_items from anon;
revoke truncate, references, trigger on public.cart_items from authenticated;
grant select, insert, update, delete on public.cart_items to authenticated;

-- =============================================================================
-- 2. USER-ISOLATED WISHLIST (Source of Truth: auth.uid())
-- =============================================================================
create table if not exists public.wishlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  product_id text not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, product_id)
);

create index if not exists idx_wishlists_user_id on public.wishlists (user_id);

alter table public.wishlists enable row level security;

drop policy if exists wishlists_select_own on public.wishlists;
create policy wishlists_select_own on public.wishlists
  for select to authenticated using (auth.uid() = user_id);

drop policy if exists wishlists_insert_own on public.wishlists;
create policy wishlists_insert_own on public.wishlists
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.products p
      where p.id = wishlists.product_id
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

drop policy if exists wishlists_delete_own on public.wishlists;
create policy wishlists_delete_own on public.wishlists
  for delete to authenticated using (auth.uid() = user_id);

revoke all on public.wishlists from anon;
revoke truncate, references, trigger on public.wishlists from authenticated;
grant select, insert, delete on public.wishlists to authenticated;

-- =============================================================================
-- 3. RESELLER APPLICATIONS WORKFLOW TABLE
-- Applicants remain role = 'customer' until explicitly approved by an admin.
-- =============================================================================
create table if not exists public.reseller_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  full_name text not null,
  business_name text not null default '',
  email text not null,
  phone text not null,
  division text not null default '',
  city text not null default 'Dhaka',
  address text not null default '',
  application_status text not null default 'pending'
    check (application_status in ('pending', 'approved', 'rejected')),
  admin_note text not null default '',
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Prevent duplicate active pending applications from the same user
create unique index if not exists idx_reseller_apps_one_pending
  on public.reseller_applications (user_id)
  where application_status = 'pending';

create index if not exists idx_reseller_apps_user_id on public.reseller_applications (user_id);
create index if not exists idx_reseller_apps_status on public.reseller_applications (application_status);
create index if not exists idx_reseller_apps_created_at on public.reseller_applications (created_at desc);

drop trigger if exists trg_reseller_applications_updated_at on public.reseller_applications;
create trigger trg_reseller_applications_updated_at
  before update on public.reseller_applications
  for each row execute function public.set_updated_at();

alter table public.reseller_applications enable row level security;

drop policy if exists reseller_apps_select_own_or_admin on public.reseller_applications;
create policy reseller_apps_select_own_or_admin on public.reseller_applications
  for select to authenticated using (auth.uid() = user_id or public.is_admin());

drop policy if exists reseller_apps_insert_own_pending on public.reseller_applications;
create policy reseller_apps_insert_own_pending on public.reseller_applications
  for insert to authenticated
  with check (
    auth.uid() = user_id
    and application_status = 'pending'
    and admin_note = ''
    and reviewed_by is null
    and reviewed_at is null
    and nullif(trim(phone), '') is not null
    and exists (
      select 1
      from public.profiles p
      where p.id = auth.uid()
        and p.role = 'customer'
        and p.account_status = 'Active'
        and lower(coalesce(p.email, '')) = lower(coalesce(reseller_applications.email, ''))
    )
  );

-- Force all application decisions through review_reseller_application() RPC
-- so reseller_profiles creation, role promotion, and activity logs stay atomic.
drop policy if exists reseller_apps_update_admin_only on public.reseller_applications;
drop policy if exists reseller_apps_delete_admin_only on public.reseller_applications;
revoke all on public.reseller_applications from anon;
revoke update, delete, truncate, references, trigger on public.reseller_applications from authenticated;

grant select, insert on public.reseller_applications to authenticated;

-- =============================================================================
-- 3b. EXTEND PROFILES WITH BUSINESS NAME & DIVISION (Idempotent, No Duplicates)
-- Ensures registration details are stored directly on public.profiles so the
-- Reseller Application summary never requires re-entering information.
-- =============================================================================
alter table public.profiles
  add column if not exists business_name text not null default '',
  add column if not exists division text not null default '';

-- =============================================================================
-- 4. HARDENED NEW-USER TRIGGER
-- Always registers public users with role = 'customer' and saves registration
-- metadata to public.profiles (including business_name and division) so the
-- Reseller Application page can display pre-filled details.
-- Does NOT automatically insert a reseller_applications record on registration;
-- applications are created only when the authenticated user clicks Submit.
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
  v_business text;
  v_division text;
  v_city text;
  v_address text;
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
  v_business := coalesce(trim(new.raw_user_meta_data ->> 'business_name'), '');
  v_division := coalesce(trim(new.raw_user_meta_data ->> 'division'), '');
  v_city := coalesce(nullif(trim(new.raw_user_meta_data ->> 'city'), ''), 'Dhaka');
  v_address := coalesce(trim(new.raw_user_meta_data ->> 'address'), '');

  -- Always default to customer; admin & approved reseller roles can NEVER be self-selected
  insert into public.profiles (id, email, full_name, phone, business_name, division, city, address, role, account_status)
  values (new.id, v_email, v_name, v_phone, v_business, v_division, v_city, v_address, 'customer', 'Active')
  on conflict (id) do update
    set full_name = coalesce(nullif(public.profiles.full_name, ''), excluded.full_name),
        phone = coalesce(nullif(public.profiles.phone, ''), excluded.phone),
        business_name = coalesce(nullif(public.profiles.business_name, ''), excluded.business_name),
        division = coalesce(nullif(public.profiles.division, ''), excluded.division),
        city = coalesce(nullif(public.profiles.city, ''), excluded.city),
        address = coalesce(nullif(public.profiles.address, ''), excluded.address);

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- =============================================================================
-- 5. ATOMIC RESELLER APPLICATION REVIEW RPC (Admin Only, Duplicate-Safe)
-- =============================================================================
create or replace function public.review_reseller_application(
  p_application_id uuid,
  p_decision text,
  p_admin_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_admin_name text;
  v_app public.reseller_applications%rowtype;
  v_applicant public.profiles%rowtype;
  v_reseller_code text;
  v_reseller_id uuid;
  v_code_attempt integer := 0;
  v_decision text := lower(trim(coalesce(p_decision, '')));
  v_note text := trim(coalesce(p_admin_note, ''));
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Forbidden: only authorized administrators can review reseller applications.';
  end if;

  if v_decision not in ('approved', 'rejected') then
    raise exception 'Invalid decision. Expected "approved" or "rejected".';
  end if;

  select full_name into v_admin_name from public.profiles where id = v_admin_id;

  -- Lock application row to prevent duplicate / concurrent approval
  select * into v_app
  from public.reseller_applications
  where id = p_application_id
  for update;

  if not found then
    raise exception 'Reseller application not found.';
  end if;

  if v_app.application_status <> 'pending' then
    raise exception 'Application has already been % and cannot be processed again.', v_app.application_status;
  end if;

  -- Lock applicant profile to verify eligibility transaction-safely
  select * into v_applicant
  from public.profiles
  where id = v_app.user_id
  for update;

  if not found then
    raise exception 'Applicant profile not found.';
  end if;

  if v_decision = 'approved' then
    -- Strictly require an eligible active customer before creating reseller access
    if v_applicant.role <> 'customer' then
      raise exception 'Only customer accounts can be approved for reseller access (current role: %).', v_applicant.role;
    end if;

    if v_applicant.account_status <> 'Active' then
      raise exception 'Applicant account must be Active before approval (current status: %).', v_applicant.account_status;
    end if;

    update public.reseller_applications
    set application_status = 'approved',
        admin_note = v_note,
        reviewed_by = v_admin_id,
        reviewed_at = now(),
        updated_at = now()
    where id = p_application_id;

    -- Promote user strictly from customer -> reseller inside transaction-local trust flag
    perform set_config('app.trusted_admin_rpc', 'on', true);
    update public.profiles
    set role = 'reseller',
        account_status = 'Active',
        updated_at = now()
    where id = v_app.user_id
      and role = 'customer';
    perform set_config('app.trusted_admin_rpc', 'off', true);

    -- Generate 64-bit random collision-resistant reseller code (TVR-XXXXXXXXXXXXXXXX)
    -- and handle any unique constraint conflict safely with retries.
    loop
      v_code_attempt := v_code_attempt + 1;
      v_reseller_code := 'TVR-' || upper(
        substr(replace(gen_random_uuid()::text, '-', ''), 1, 12)
        || substr(replace(gen_random_uuid()::text, '-', ''), 1, 4)
      );

      begin
        insert into public.reseller_profiles (
          user_id, reseller_code, business_name, phone, city, reseller_status
        )
        values (
          v_app.user_id,
          v_reseller_code,
          coalesce(nullif(v_app.business_name, ''), v_app.full_name || ' Tech'),
          v_app.phone,
          coalesce(nullif(v_app.city, ''), 'Dhaka'),
          'Active'
        )
        on conflict (user_id) do update
          set business_name = coalesce(nullif(excluded.business_name, ''), public.reseller_profiles.business_name),
              phone = coalesce(nullif(excluded.phone, ''), public.reseller_profiles.phone),
              city = coalesce(nullif(excluded.city, ''), public.reseller_profiles.city),
              reseller_status = 'Active',
              updated_at = now()
        returning id into v_reseller_id;
        exit;
      exception when unique_violation then
        if v_code_attempt >= 10 then
          raise exception 'Could not generate a unique reseller code after % attempts.', v_code_attempt;
        end if;
      end;
    end loop;

    insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, description, target_type, target_id, metadata)
    values (
      v_admin_id,
      coalesce(v_admin_name, 'Admin'),
      'admin',
      'approve_reseller_application',
      v_app.email,
      'Approved reseller application for ' || v_app.full_name || ' (' || v_app.email || ')',
      'reseller_application',
      v_app.id::text,
      jsonb_build_object('userId', v_app.user_id, 'resellerId', v_reseller_id, 'note', v_note)
    );
  else
    update public.reseller_applications
    set application_status = 'rejected',
        admin_note = v_note,
        reviewed_by = v_admin_id,
        reviewed_at = now(),
        updated_at = now()
    where id = p_application_id;

    -- Rejection: keep customer role and never alter existing Admin or active Reseller accounts
    if v_applicant.role = 'customer' then
      update public.reseller_profiles
      set reseller_status = 'Rejected',
          updated_at = now()
      where user_id = v_app.user_id
        and reseller_status = 'Pending Review';
    end if;

    insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, description, target_type, target_id, metadata)
    values (
      v_admin_id,
      coalesce(v_admin_name, 'Admin'),
      'admin',
      'reject_reseller_application',
      v_app.email,
      'Rejected reseller application for ' || v_app.full_name || ' (' || v_app.email || ')',
      'reseller_application',
      v_app.id::text,
      jsonb_build_object('userId', v_app.user_id, 'note', v_note)
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'applicationId', p_application_id,
    'userId', v_app.user_id,
    'status', v_decision,
    'resellerId', v_reseller_id
  );
end;
$$;

-- =============================================================================
-- 6. PROTECTED ADMIN ROLE GRANT RPC (Admin Only + Audit Trail)
-- =============================================================================
create or replace function public.grant_admin_role(
  p_target_user_id uuid,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_admin_id uuid := auth.uid();
  v_admin_name text;
  v_target public.profiles%rowtype;
begin
  if v_admin_id is null or not public.is_admin() then
    raise exception 'Forbidden: only authorized administrators can grant admin privileges.';
  end if;

  if p_target_user_id is null then
    raise exception 'Target user ID is required.';
  end if;

  if p_target_user_id = v_admin_id then
    raise exception 'Forbidden: administrators cannot modify their own role.';
  end if;

  select full_name into v_admin_name from public.profiles where id = v_admin_id;

  select * into v_target
  from public.profiles
  where id = p_target_user_id
  for update;

  if not found then
    raise exception 'Target user profile not found.';
  end if;

  if v_target.role = 'admin' then
    raise exception 'User is already an administrator.';
  end if;

  if v_target.account_status <> 'Active' then
    raise exception 'Target account must be Active before granting admin privileges (current status: %).', v_target.account_status;
  end if;

  perform set_config('app.trusted_admin_rpc', 'on', true);
  update public.profiles
  set role = 'admin',
      account_status = 'Active',
      updated_at = now()
  where id = p_target_user_id;
  perform set_config('app.trusted_admin_rpc', 'off', true);

  insert into public.activity_logs (actor_id, actor_name, actor_role, action, target, description, target_type, target_id, metadata)
  values (
    v_admin_id,
    coalesce(v_admin_name, 'Admin'),
    'admin',
    'grant_admin_role',
    v_target.email,
    'Granted administrator role to ' || coalesce(nullif(v_target.full_name, ''), v_target.email),
    'profile',
    v_target.id::text,
    jsonb_build_object('previousRole', v_target.role, 'newRole', 'admin', 'note', trim(coalesce(p_note, '')))
  );

  return jsonb_build_object(
    'ok', true,
    'userId', v_target.id,
    'email', v_target.email,
    'previousRole', v_target.role,
    'newRole', 'admin'
  );
end;
$$;

-- =============================================================================
-- 7. EXTEND PROFILE UPDATE BOUNDARIES (EMAIL IMMUTABILITY + BUSINESS_NAME/DIVISION LOCK)
-- =============================================================================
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
  if new.id is distinct from old.id then
    raise exception 'Forbidden: profile id cannot be changed.';
  end if;

  -- Internal email sync triggered strictly after Supabase Auth updates auth.users.email
  if current_setting('app.trusted_auth_sync', true) = 'on' then
    if new.role is distinct from old.role
       or new.account_status is distinct from old.account_status
       or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.business_name is distinct from old.business_name
       or new.division is distinct from old.division
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
       or new.cover_url is distinct from old.cover_url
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
       or new.business_name is distinct from old.business_name
       or new.division is distinct from old.division
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
       or new.cover_url is distinct from old.cover_url
       or new.saved_addresses is distinct from old.saved_addresses then
      raise exception 'Forbidden: trusted admin RPCs cannot edit personal profile details.';
    end if;
    return new;
  end if;

  if auth.uid() is null then
    if coalesce(v_claim_role, session_user) in ('service_role', 'postgres', 'supabase_admin') then
      return new;
    end if;
    raise exception 'Forbidden: authentication required to update profiles.';
  end if;

  -- Ordinary profile updates may NEVER change profiles.email or profiles.role directly
  if new.email is distinct from old.email then
    raise exception 'Forbidden: email cannot be changed directly. Update your email through Supabase Auth.';
  end if;

  if new.role is distinct from old.role then
    raise exception 'Forbidden: role can only be changed through authorized server-side RPCs.';
  end if;

  -- Block any authenticated user (including admins) from modifying own account_status
  if old.id = auth.uid() then
    if new.account_status is distinct from old.account_status then
      raise exception 'Forbidden: cannot modify your own account status through ordinary profile updates.';
    end if;
    return new;
  end if;

  if not public.is_admin() then
    raise exception 'Forbidden: you can only update your own profile.';
  end if;

  if old.role = 'admin' then
    raise exception 'Forbidden: cannot modify another administrator profile through ordinary updates.';
  end if;

  -- Admin updating another user's profile: lock ALL personal fields read-only
  if new.full_name is distinct from old.full_name
    or new.email is distinct from old.email
    or new.phone is distinct from old.phone
    or new.business_name is distinct from old.business_name
    or new.division is distinct from old.division
    or new.city is distinct from old.city
    or new.address is distinct from old.address
    or new.avatar_url is distinct from old.avatar_url
    or new.cover_url is distinct from old.cover_url
    or new.saved_addresses is distinct from old.saved_addresses
  then
    raise exception 'Forbidden: admins cannot edit personal profile details of other users.';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_profile_update_boundaries() from public, anon, authenticated;

drop trigger if exists trg_profiles_prevent_escalation on public.profiles;
drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
drop trigger if exists trg_profiles_enforce_boundaries on public.profiles;
create trigger trg_profiles_enforce_boundaries
  before update on public.profiles
  for each row execute function public.enforce_profile_update_boundaries();

revoke all on function public.review_reseller_application(uuid, text, text) from public;
revoke execute on function public.review_reseller_application(uuid, text, text) from anon;
grant execute on function public.review_reseller_application(uuid, text, text) to authenticated;

revoke all on function public.grant_admin_role(uuid, text) from public;
revoke execute on function public.grant_admin_role(uuid, text) from anon;
grant execute on function public.grant_admin_role(uuid, text) to authenticated;

-- Notify PostgREST to reload schema cache immediately after migration
notify pgrst, 'reload schema';
