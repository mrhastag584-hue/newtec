/**
 * TechVault Safe Demo Data Cleanup Utility
 * Default mode is DRY RUN (--dry-run): prints exact counts without modifying data.
 * Requires --confirm flag AND SUPABASE_SERVICE_ROLE_KEY in environment to delete.
 *
 * Usage:
 *   npx tsx scripts/cleanup-demo-data.ts             # Dry-run preview
 *   npx tsx scripts/cleanup-demo-data.ts --confirm   # Actually remove matched demo rows
 *
 * Never truncates tables. Never deletes real products, categories, brands, or real users.
 * Explicitly preserves: admin@gmail.com, reseller@gmail.com, customer@gmail.com
 */
import dotenv from 'dotenv';
import { createClient } from '@supabase/supabase-js';

dotenv.config({ path: '.env.local' });
dotenv.config();

const PRESERVED_EMAILS = ['admin@gmail.com', 'reseller@gmail.com', 'customer@gmail.com'];
const DEMO_ORDER_NUMBERS = ['TV-2026-1048', 'TV-2026-1021', 'TV-2026-0994', 'RS-2026-884', 'RS-2026-879'];

const isConfirm = process.argv.includes('--confirm');
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '';
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

if (!supabaseUrl || !serviceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local.');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, serviceKey, { auth: { persistSession: false } });

async function main() {
  console.log(`TechVault Demo Data Cleanup (${isConfirm ? 'LIVE DELETE' : 'DRY RUN PREVIEW'})`);

  const { data: demoProfiles, error: profileErr } = await supabase
    .from('profiles')
    .select('id, email, role')
    .or('email.ilike.%@techvault.demo,email.ilike.%@example.com');

  if (profileErr) {
    console.error('Failed to query profiles:', profileErr.message);
    process.exit(1);
  }

  const removableProfiles = (demoProfiles || []).filter(
    (p) => !PRESERVED_EMAILS.includes(String(p.email).toLowerCase())
  );

  const { data: demoOrders } = await supabase
    .from('orders')
    .select('id, order_number, customer_email')
    .or(
      `order_number.in.(${DEMO_ORDER_NUMBERS.join(',')}),customer_email.ilike.%@techvault.demo,customer_email.ilike.%@example.com`
    );

  const { data: demoTickets } = await supabase
    .from('support_tickets')
    .select('id, ticket_number, sender_email')
    .or('sender_email.ilike.%@techvault.demo,sender_email.ilike.%@example.com');

  const { data: preserved } = await supabase
    .from('profiles')
    .select('email, role, account_status')
    .in('email', PRESERVED_EMAILS);

  console.log('--- Matched Demo Records ---');
  console.log(`Profiles (@techvault.demo / @example.com): ${removableProfiles.length}`);
  console.log(`Orders (legacy demo IDs / emails):        ${(demoOrders || []).length}`);
  console.log(`Support tickets (demo emails):            ${(demoTickets || []).length}`);
  console.log('--- Preserved Accounts ---');
  console.log(preserved || []);

  if (!isConfirm) {
    console.log('\nDRY RUN ONLY — nothing was deleted. Re-run with --confirm after verifying.');
    return;
  }

  if ((demoTickets || []).length > 0) {
    await supabase.from('support_tickets').delete().in('id', demoTickets!.map((t) => t.id));
  }
  if ((demoOrders || []).length > 0) {
    const orderIds = demoOrders!.map((o) => o.id);
    const orderNumbers = demoOrders!.map((o) => o.order_number);
    await supabase.from('wallet_transactions').delete().in('reference_id', orderNumbers);
    await supabase.from('reseller_sales').delete().in('order_id', orderIds);
    await supabase.from('orders').delete().in('id', orderIds);
  }
  if (removableProfiles.length > 0) {
    const profileIds = removableProfiles.map((p) => p.id);
    await supabase.from('reviews').delete().in('user_id', profileIds);
    await supabase.from('profiles').delete().in('id', profileIds);
  }

  console.log('\nCleanup finished. Real products, categories, brands, and preserved accounts were untouched.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
