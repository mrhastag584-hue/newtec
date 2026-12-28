# TechVault — Supabase Setup & Admin Bootstrap Guide

> Note: These SQL migrations are version-controlled locally and have **not** been automatically executed on your remote Supabase database because no database password or management token is stored in this workspace. Run them manually in the Supabase SQL Editor in the exact order below.

## Step 1: Run Database Migrations (Supabase SQL Editor)

Open **Supabase Dashboard → SQL Editor → New Query** and run each file in order:

1. `supabase/migrations/001_initial_schema.sql` — creates all normalized tables, constraints, and indexes.
2. `supabase/migrations/002_rls_policies.sql` — enables Row Level Security (RLS) on every table with non-recursive `SECURITY DEFINER` role helpers.
3. `supabase/migrations/003_functions_and_triggers.sql` — adds `updated_at` triggers, safe customer signup trigger, role-escalation guard, `create_order_atomic` RPC, and `transition_order_status_atomic` RPC.
4. `supabase/migrations/004_seed_catalog.sql` — seeds initial categories, brands, delivery zones, couriers, coupons, hero banners, and public store profile settings.
5. `supabase/migrations/005_part2_storage_and_enhancements.sql` — adds `product_images.is_primary` and metadata columns, `activity_logs` audit columns + append-only hardening, `pg_trgm` search indexes, `techvault-media` Storage bucket with admin-only write policies, and role-escalation trigger.
6. *(Optional)* `supabase/migrations/006_cleanup_demo_data.sql` — read-only preview queries + rollback-default transaction to remove only confidently identified `@techvault.demo` / `@example.com` demo rows. Never truncates tables or removes real catalog data.
7. `supabase/migrations/007_profile_media_and_isolation.sql` — adds `profiles.cover_url`, creates owner-only `profile-media` Storage bucket (5 MB JPG/PNG/WEBP, `{auth.uid()}/...` RLS), and enforces DB-level read-only protection on customer personal fields against admin edits.
8. `supabase/migrations/008_cart_isolation_and_reseller_applications.sql` — creates private per-user `cart_items` and `wishlists` tables (`auth.uid() = user_id` RLS), creates `reseller_applications` table with duplicate-pending unique index, adds `business_name` and `division` columns to `public.profiles`, hardens `handle_new_user()` so signups always start as `role = 'customer'` while saving registration details, and adds atomic `review_reseller_application` & `grant_admin_role` RPCs with audit logging.

## Step 2: Seed All Products from `src/data/products.js`

To push the full TechVault catalog (with images, colors, storage options, and specs) into PostgreSQL:

1. Copy your **Service Role Secret Key** from **Supabase Dashboard → Project Settings → API** (never expose this in `VITE_*` or `NEXT_PUBLIC_*`, and never commit it to Git).
2. Run locally in your terminal:
   ```bash
   SUPABASE_URL="https://flxlzwpzdygzpewiboto.supabase.co" \
   SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY" \
   npx tsx scripts/seed-supabase.ts
   ```

## Step 3: Optional — Preview & Clean Legacy Demo Records

To preview obsolete demo rows without deleting anything:
```bash
SUPABASE_URL="https://flxlzwpzdygzpewiboto.supabase.co" \
SUPABASE_SERVICE_ROLE_KEY="YOUR_SERVICE_ROLE_KEY" \
npx tsx scripts/cleanup-demo-data.ts
```
Add `--confirm` only after inspecting the preview counts.

## Step 4: Optional — Configure Cloudinary for Image Uploads

By default, admin uploads (product images, hero slides, website logo) use the secured Supabase Storage bucket `techvault-media` (public read, admin-only write/delete, 5 MB JPG/PNG/WEBP limit).

To use Cloudinary instead, add these server-only variables in `.env.local`:
```env
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

## Step 5: Initial Account Preservation & Role Setup (No Hardcoded Passwords)

Public registration always assigns `role = 'customer'` for security. Set up or preserve these accounts in **Supabase Dashboard → Authentication → Users** (avoid creating duplicates):

- `admin@gmail.com` — Admin role (`role = 'admin'`)
- `reseller@gmail.com` — Approved Reseller (`role = 'reseller'`, `reseller_profiles.reseller_status = 'Active'`)
- `customer@gmail.com` — Customer (`role = 'customer'`)
- *(Optional personal admin)* `ahshasibul6@gmail.com` — Admin role if desired

After registering or inviting users via Supabase Auth, run in **SQL Editor**:
```sql
-- Promote admin account(s)
update public.profiles
set role = 'admin', account_status = 'Active'
where lower(email) in ('admin@gmail.com', 'ahshasibul6@gmail.com');

-- Ensure reseller account is approved (creates profile row only if missing)
update public.profiles
set role = 'reseller', account_status = 'Active'
where lower(email) = 'reseller@gmail.com';

insert into public.reseller_profiles (user_id, reseller_code, business_name, reseller_status)
select p.id, 'RSL-' || upper(substr(replace(p.id::text, '-', ''), 1, 6)), coalesce(nullif(p.full_name, ''), 'TechVault Partner'), 'Active'
from public.profiles p
where lower(p.email) = 'reseller@gmail.com'
on conflict (user_id) do update set reseller_status = 'Active';
```

Verify accounts:
```sql
select id, email, role, account_status
from public.profiles
where lower(email) in ('admin@gmail.com', 'reseller@gmail.com', 'customer@gmail.com', 'ahshasibul6@gmail.com')
order by email;
```

## Step 6: Verify Security, Storage & RLS

- Confirm `techvault-media` bucket exists under **Supabase Dashboard → Storage** with public read enabled and 5 MB limit.
- Confirm **unauthenticated** calls cannot read `orders`, `reseller_sales`, `wallet_transactions`, or `activity_logs`, or upload to `/api/admin/uploads`.
- Confirm **disabled categories/brands/products** (`is_active = false`) disappear from public `/api/catalog` and direct Supabase anon queries.
- Confirm **non-admin** users receive an error if attempting to update `profiles.role`, delete `activity_logs`, or call `transition_order_status_atomic`.
