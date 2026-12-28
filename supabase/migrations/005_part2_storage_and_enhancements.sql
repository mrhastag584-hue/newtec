-- TechVault Production Schema Migration 005: Part 2 Storage, Image Metadata, Search & Audit Hardening
-- Run AFTER 001_initial_schema.sql, 002_rls_policies.sql, 003_functions_and_triggers.sql, and 004_seed_catalog.sql.
-- Safe to run multiple times (idempotent).

-- =============================================================================
-- 1. PRODUCT IMAGES: PRIMARY FLAG & UPLOAD METADATA
-- =============================================================================
alter table public.product_images
  add column if not exists is_primary boolean not null default false,
  add column if not exists mime_type text not null default '',
  add column if not exists file_size integer not null default 0 check (file_size >= 0),
  add column if not exists uploaded_by uuid references public.profiles (id) on delete set null;

-- Enforce at most one primary image per product
create unique index if not exists idx_product_images_one_primary
  on public.product_images (product_id)
  where is_primary = true;

-- Backfill first image of each product as primary if none marked yet
with ranked as (
  select id, product_id, row_number() over (partition by product_id order by display_order asc, created_at asc) as rn
  from public.product_images
),
without_primary as (
  select distinct r.product_id
  from ranked r
  where not exists (
    select 1 from public.product_images pi
    where pi.product_id = r.product_id and pi.is_primary = true
  )
)
update public.product_images pi
set is_primary = true
from ranked r
join without_primary wp on wp.product_id = r.product_id
where pi.id = r.id and r.rn = 1;

-- =============================================================================
-- 2. ADMIN AUDIT LOGS (Reuses existing public.activity_logs table)
-- =============================================================================
alter table public.activity_logs
  add column if not exists description text not null default '',
  add column if not exists target_type text not null default '',
  add column if not exists target_id text not null default '';

create index if not exists idx_activity_logs_action on public.activity_logs (action, created_at desc);
create index if not exists idx_activity_logs_actor on public.activity_logs (actor_id, created_at desc);

-- Strictly append-only for admins: block UPDATE and DELETE via RLS (no update/delete policies).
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

-- =============================================================================
-- 3. CUSTOMER & RESELLER SEARCH INDEXES (Case-insensitive partial ILIKE)
-- =============================================================================
create extension if not exists "pg_trgm";

create index if not exists idx_profiles_full_name_trgm on public.profiles using gin (full_name gin_trgm_ops);
create index if not exists idx_profiles_email_trgm on public.profiles using gin (email gin_trgm_ops);
create index if not exists idx_profiles_phone_trgm on public.profiles using gin (phone gin_trgm_ops);
create index if not exists idx_profiles_city_trgm on public.profiles using gin (city gin_trgm_ops);

create index if not exists idx_reseller_business_trgm on public.reseller_profiles using gin (business_name gin_trgm_ops);
create index if not exists idx_reseller_phone_trgm on public.reseller_profiles using gin (phone gin_trgm_ops);
create index if not exists idx_reseller_city_trgm on public.reseller_profiles using gin (city gin_trgm_ops);

-- =============================================================================
-- 4. BANNERS: ENSURE DISPLAY ORDER INDEX & PUBLIC SETTINGS DEFAULT FOR LOGO
-- =============================================================================
create index if not exists idx_banners_placement_active_order
  on public.banners (placement, is_active, display_order);

insert into public.site_settings (key, value, is_public)
values (
  'branding',
  jsonb_build_object('logoUrl', '', 'logoAlt', 'TechVault', 'storeName', 'TechVault'),
  true
)
on conflict (key) do nothing;

-- =============================================================================
-- 5. SUPABASE STORAGE BUCKET & STRICT ADMIN-ONLY WRITE POLICIES
--    Public can READ uploaded product/hero/logo media.
--    Only verified active Admins (public.is_admin()) can INSERT/UPDATE/DELETE.
-- =============================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'techvault-media',
  'techvault-media',
  true,
  5242880, -- 5 MB limit
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists techvault_media_public_read on storage.objects;
create policy techvault_media_public_read on storage.objects
  for select using (bucket_id = 'techvault-media');

drop policy if exists techvault_media_admin_insert on storage.objects;
create policy techvault_media_admin_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'techvault-media'
    and public.is_admin()
  );

drop policy if exists techvault_media_admin_update on storage.objects;
create policy techvault_media_admin_update on storage.objects
  for update to authenticated
  using (bucket_id = 'techvault-media' and public.is_admin())
  with check (bucket_id = 'techvault-media' and public.is_admin());

drop policy if exists techvault_media_admin_delete on storage.objects;
create policy techvault_media_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'techvault-media' and public.is_admin());

-- =============================================================================
-- 6. SECURITY HARDENING: PROTECT PROFILES ROLE/STATUS FROM SELF-ESCALATION
--    Supersedes 003's trigger cleanly (dropped before recreating). Further
--    hardened with personal-field read-only isolation in Migration 007.
-- =============================================================================
create or replace function public.prevent_self_role_escalation()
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

  -- Allow internal email sync strictly from auth.users trigger
  if current_setting('app.trusted_auth_sync', true) = 'on' then
    if new.role is distinct from old.role
       or new.account_status is distinct from old.account_status
       or new.full_name is distinct from old.full_name
       or new.phone is distinct from old.phone
       or new.city is distinct from old.city
       or new.address is distinct from old.address
       or new.avatar_url is distinct from old.avatar_url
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

  -- Allow trusted admin RPCs (never self-edit, never email or personal info)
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

  -- Ordinary profile updates may NEVER modify email or role directly
  if new.email is distinct from old.email then
    raise exception 'Forbidden: email cannot be changed directly. Use Supabase Auth email change instead.';
  end if;

  if new.role is distinct from old.role then
    raise exception 'Forbidden: role can only be changed through authorized server-side RPCs.';
  end if;

  -- Block any user (including admins) from changing their own account_status
  if old.id = auth.uid() then
    if new.account_status is distinct from old.account_status then
      raise exception 'Forbidden: account_status cannot be modified through ordinary profile updates.';
    end if;
    return new;
  end if;

  if not public.is_admin() then
    raise exception 'Forbidden: you can only update your own profile.';
  end if;

  if old.role = 'admin' then
    raise exception 'Forbidden: cannot modify another administrator profile through ordinary updates.';
  end if;

  if new.full_name is distinct from old.full_name
     or new.email is distinct from old.email
     or new.phone is distinct from old.phone
     or new.city is distinct from old.city
     or new.address is distinct from old.address
     or new.avatar_url is distinct from old.avatar_url
     or new.saved_addresses is distinct from old.saved_addresses then
    raise exception 'Forbidden: admins cannot edit personal profile details of other users.';
  end if;

  return new;
end;
$$;

revoke all on function public.prevent_self_role_escalation() from public, anon, authenticated;

drop trigger if exists trg_prevent_profile_role_escalation on public.profiles;
drop trigger if exists trg_profiles_prevent_escalation on public.profiles;
create trigger trg_profiles_prevent_escalation
  before update on public.profiles
  for each row execute function public.prevent_self_role_escalation();
