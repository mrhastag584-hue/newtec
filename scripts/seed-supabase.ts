import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { CATEGORIES } from '../src/data/categories.js';
import { BRANDS } from '../src/data/brands.js';
import { PRODUCTS } from '../src/data/products.js';
import { DEFAULT_HOMEPAGE_SECTIONS } from '../src/lib/visibilityService.js';

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!url || !serviceKey) {
  console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.');
  console.error('Usage: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... npx tsx scripts/seed-supabase.ts');
  process.exit(1);
}

const supabase = createClient(url, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});

async function runSeed() {
  console.log('Seeding TechVault catalog into Supabase...');

  const categoryRows = CATEGORIES.map((c, idx) => ({
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description || '',
    icon: c.icon || 'Package',
    tint: c.tint || 'bg-blue-50/80 text-[#0b63ce] border-blue-100',
    image_url: c.image || '',
    banner_image_url: c.bannerImage || '',
    banner_title: c.bannerTitle || c.name,
    banner_subtitle: c.bannerSubtitle || '',
    subcategories: c.subcategories || [],
    brands: c.brands || [],
    highlights: c.highlights || [],
    is_active: true,
    display_order: idx + 1,
  }));

  const { error: catErr } = await supabase.from('categories').upsert(categoryRows, { onConflict: 'id' });
  if (catErr) throw new Error(`Categories seed failed: ${catErr.message}`);
  console.log(`Seeded ${categoryRows.length} categories.`);

  const brandRows = BRANDS.map((b, idx) => ({
    id: b.id,
    name: b.name,
    tagline: b.tagline || '',
    origin: b.origin || 'Global',
    is_active: true,
    display_order: idx + 1,
  }));

  const { error: brandErr } = await supabase.from('brands').upsert(brandRows, { onConflict: 'id' });
  if (brandErr) throw new Error(`Brands seed failed: ${brandErr.message}`);
  console.log(`Seeded ${brandRows.length} brands.`);

  const brandIdByName = new Map(BRANDS.map((b) => [b.name.toLowerCase(), b.id]));

  const productRows = PRODUCTS.map((p) => ({
    id: p.id,
    slug: p.slug,
    sku: p.sku || `TV-${String(p.id).toUpperCase()}`,
    name: p.name,
    brand_id: brandIdByName.get(String(p.brand || '').toLowerCase()) || null,
    brand_name: p.brand,
    category_slug: p.category,
    subcategory: p.subcategory || '',
    description: p.description || '',
    price: Number(p.price || 0),
    original_price: Number(p.originalPrice || p.price || 0),
    reseller_price: Number(p.resellerPrice || Math.round(Number(p.price || 0) * 0.9)),
    discount_percent: Number(p.discount || 0),
    stock_quantity: Number(p.stock || 0),
    rating: Number(p.rating || 4.8),
    review_count: Number(p.reviewCount || 0),
    badge: p.badge || '',
    visual_type: p.visualType || 'phone',
    image_url: p.image || '',
    colors: p.colors || [],
    storage_options: p.storage || [],
    specifications: p.specifications || {},
    is_featured: Boolean(p.featured),
    is_trending: Boolean(p.trending),
    is_new_arrival: Boolean(p.newArrival),
    is_best_selling: Boolean(p.bestSelling),
    is_flash_sale: Boolean(p.flashSale),
    online_exclusive: Boolean(p.onlineExclusive),
    is_preorder: Boolean(p.preOrder),
    is_active: (p as { isActive?: boolean }).isActive !== false,
    product_status: Number(p.stock || 0) > 0 ? 'Active' : 'Out of Stock',
  }));

  const { error: prodErr } = await supabase.from('products').upsert(productRows, { onConflict: 'id' });
  if (prodErr) throw new Error(`Products seed failed: ${prodErr.message}`);
  console.log(`Seeded ${productRows.length} products.`);

  const { error: secErr } = await supabase.from('site_settings').upsert(
    {
      key: 'homepage_sections',
      value: DEFAULT_HOMEPAGE_SECTIONS,
      is_public: true,
    },
    { onConflict: 'key' }
  );
  if (secErr) throw new Error(`Homepage sections seed failed: ${secErr.message}`);
  console.log('Seeded homepage section visibility defaults.');

  console.log('Done.');
}

runSeed().catch((err) => {
  console.error(err);
  process.exit(1);
});
