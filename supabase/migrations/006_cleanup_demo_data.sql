-- TechVault Safe Demo Data Cleanup Script (Migration 006 - OPTIONAL MANUAL RUN)
-- WARNING: Review the PREVIEW SELECT queries BEFORE uncommenting or running DELETEs.
-- This script NEVER truncates tables and NEVER deletes:
--   * Real products, categories, brands, site settings, delivery zones, or couriers
--   * Real customer, reseller, or admin accounts (explicitly preserves admin@gmail.com,
--     reseller@gmail.com, and customer@gmail.com)
--   * Any real orders, sales, or wallet transactions

-- =============================================================================
-- STEP 1: DRY-RUN PREVIEW (SAFE TO RUN — READ ONLY)
-- Run these SELECT queries first to inspect what would be removed.
-- =============================================================================
select 'demo_profiles' as category, count(*) as matched_rows
from public.profiles
where lower(coalesce(email, '')) like '%@techvault.demo';

select 'demo_orders' as category, count(*) as matched_rows
from public.orders
where order_number in ('TV-2026-1048', 'TV-2026-1021', 'TV-2026-0994', 'RS-2026-884', 'RS-2026-879')
   or lower(customer_email) like '%@techvault.demo';

select 'demo_reviews' as category, count(*) as matched_rows
from public.reviews
where user_id in (
  select id from public.profiles
  where lower(coalesce(email, '')) like '%@techvault.demo'
);

select 'demo_support_tickets' as category, count(*) as matched_rows
from public.support_tickets
where lower(sender_email) like '%@techvault.demo'
   or order_number in ('TV-2026-1048', 'TV-2026-1021', 'TV-2026-0994', 'RS-2026-884', 'RS-2026-879');

select 'preserved_real_accounts' as category, email, role, account_status
from public.profiles
where lower(coalesce(email, '')) in ('admin@gmail.com', 'reseller@gmail.com', 'customer@gmail.com')
order by email;

-- =============================================================================
-- STEP 2: SAFE TRANSACTION-WRAPPED CLEANUP (DEFAULTS TO ROLLBACK!)
-- Inspect the output. Only change ROLLBACK to COMMIT after verifying zero real
-- records match the target predicates above.
-- =============================================================================
/*
begin;

-- Optional snapshot backup before deleting demo rows (locked down with RLS)
create table if not exists public._backup_demo_orders as
select * from public.orders
where order_number in ('TV-2026-1048', 'TV-2026-1021', 'TV-2026-0994', 'RS-2026-884', 'RS-2026-879')
   or lower(customer_email) like '%@techvault.demo';

alter table public._backup_demo_orders enable row level security;
revoke all on public._backup_demo_orders from anon, authenticated;

delete from public.support_tickets
where lower(sender_email) like '%@techvault.demo'
   or order_number in ('TV-2026-1048', 'TV-2026-1021', 'TV-2026-0994', 'RS-2026-884', 'RS-2026-879');

delete from public.reviews
where user_id in (
  select id from public.profiles
  where lower(coalesce(email, '')) like '%@techvault.demo'
);

-- Only delete explicitly matched demo wallet/sales rows tied to demo orders
delete from public.wallet_transactions wt
using public._backup_demo_orders bo
where wt.reference_id = bo.order_number;

delete from public.reseller_sales rs
using public._backup_demo_orders bo
where rs.order_id = bo.id;

delete from public.orders o
using public._backup_demo_orders bo
where o.id = bo.id;

-- Remove obsolete @techvault.demo profile rows (never touches @gmail.com or real accounts)
delete from public.profiles
where lower(coalesce(email, '')) like '%@techvault.demo'
  and lower(coalesce(email, '')) not in ('admin@gmail.com', 'reseller@gmail.com', 'customer@gmail.com');

-- Verify preserved accounts remain untouched
select email, role, account_status
from public.profiles
where lower(coalesce(email, '')) in ('admin@gmail.com', 'reseller@gmail.com', 'customer@gmail.com');

-- DEFAULT SAFE MODE: Change to COMMIT; only after reviewing matched rows!
rollback;
*/
