-- =============================================================================
-- TechVault Migration 007: Profile Cover Photo, Private Storage & Strict Role/Email Isolation
-- Run in Supabase Dashboard → SQL Editor AFTER migrations 001–006.
-- =============================================================================

-- 1. Add cover_url column for Customer, Reseller, and Admin profile cover photos
alter table public.profiles
  add column if not exists cover_url text not null default '';

-- 2. Dedicated PRIVATE profile-media bucket (5 MB max, JPG/PNG/WEBP)
--    Access is authenticated via Storage RLS + signed URLs only.
--    Public product/website media remains in the separate public techvault-media bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-media',
  'profile-media',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- 3. Strict private Storage RLS policies for profile-media bucket
--    Path format MUST be: {auth.uid()}/{avatar|cover}/{filename}
--    * Owners can upload, read, update, and delete ONLY their own folder.
--    * Active admins can read customer profile images where required (signed URLs).
--    * Anonymous users and other authenticated users CANNOT read or modify another user's media.
drop policy if exists profile_media_public_read on storage.objects;
drop policy if exists profile_media_owner_or_admin_read on storage.objects;
create policy profile_media_owner_or_admin_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'profile-media'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or public.is_admin()
    )
  );

drop policy if exists profile_media_owner_insert on storage.objects;
create policy profile_media_owner_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-media'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] in ('avatar', 'cover')
  );

drop policy if exists profile_media_owner_update on storage.objects;
create policy profile_media_owner_update on storage.objects
  for update to authenticated
  using (
    bucket_id = 'profile-media'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] in ('avatar', 'cover')
  )
  with check (
    bucket_id = 'profile-media'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] in ('avatar', 'cover')
  );

drop policy if exists profile_media_owner_delete on storage.objects;
create policy profile_media_owner_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-media'
    and array_length(storage.foldername(name), 1) = 2
    and (storage.foldername(name))[1] = auth.uid()::text
    and (storage.foldername(name))[2] in ('avatar', 'cover')
  );

-- 4. Ensure auth.users email changes synchronize to public.profiles.email safely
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

-- 5. Enforce strict profile ownership, email immutability & read-only admin rule
--    * Ordinary profile updates may NEVER change profiles.email or profiles.role.
--      Only the auth.users sync trigger sets transaction-local app.trusted_auth_sync = 'on'.
--    * Owners (auth.uid() = id), including admins, may update their own permitted details
--      (full_name, phone, city, address, avatar_url, cover_url, saved_addresses), but may
--      NEVER modify their own role, account_status, or email.
--    * Authorized SECURITY DEFINER admin RPCs set transaction-local
--      app.trusted_admin_rpc = 'on' after verifying auth.uid() and public.is_admin();
--      the trigger re-verifies admin identity, blocks self-edits, and locks all personal fields.
--    * Admins may READ customer profiles and moderate another non-admin user's account_status,
--      but may NEVER edit another user's role or personal details through ordinary updates.
--    * Privileged SQL Editor / service_role sessions (no user JWT) remain supported.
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

-- 6. Keep profiles RLS explicit
drop policy if exists profiles_select_own_or_admin on public.profiles;
create policy profiles_select_own_or_admin on public.profiles
  for select using (id = auth.uid() or public.is_admin());

drop policy if exists profiles_update_own_or_admin on public.profiles;
create policy profiles_update_own_or_admin on public.profiles
  for update using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());
