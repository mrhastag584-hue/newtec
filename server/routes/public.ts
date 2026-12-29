import { Router } from 'express';
import { hasSupabaseConfig } from '../env.ts';
import { createAnonClient, isSchemaMissingError } from '../supabase.ts';
import { mapBrandRow, mapCategoryRow, mapProductRow } from '../mappers.ts';

export const publicRouter = Router();

/**
 * Health check reports configuration & live table readiness without leaking keys.
 */
publicRouter.get('/health', async (_req, res) => {
  if (!hasSupabaseConfig()) {
    return res.json({
      ok: true,
      mode: 'demo-fallback',
      supabaseConfigured: false,
      schemaReady: false,
    });
  }

  const supabase = createAnonClient();
  if (!supabase) {
    return res.json({
      ok: true,
      mode: 'demo-fallback',
      supabaseConfigured: false,
      schemaReady: false,
    });
  }

  const { error } = await supabase.from('categories').select('id').limit(1);
  if (error) {
    const schemaMissing = isSchemaMissingError(error);
    return res.json({
      ok: true,
      mode: schemaMissing ? 'migration-required' : 'degraded',
      supabaseConfigured: true,
      schemaReady: false,
      message: schemaMissing
        ? 'Connected to Supabase. Run SQL migrations in supabase/migrations/ to activate live PostgreSQL tables.'
        : 'Supabase responded with an error while checking schema readiness.',
    });
  }

  return res.json({
    ok: true,
    mode: 'supabase-live',
    supabaseConfigured: true,
    schemaReady: true,
  });
});

/**
 * Global public catalog payload (RLS ensures only active categories/brands/products return).
 */
publicRouter.get('/catalog', async (_req, res) => {
  const supabase = createAnonClient();
  if (!supabase) {
    return res.status(503).json({ ok: false, schemaReady: false, error: 'Supabase not configured.' });
  }

  const [catRes, brandRes, prodResWithImages, bannerRes, settingsRes] = await Promise.all([
    supabase.from('categories').select('*').eq('is_active', true).order('display_order', { ascending: true }),
    supabase.from('brands').select('*').eq('is_active', true).order('display_order', { ascending: true }),
    supabase.from('products').select('*, product_images(*)').eq('is_active', true).eq('product_status', 'Active'),
    supabase.from('banners').select('*').eq('is_active', true).order('display_order', { ascending: true }),
    supabase.from('site_settings').select('key, value').eq('is_public', true),
  ]);

  let prodRes = prodResWithImages;
  if (prodRes.error && (prodRes.error.code === '42501' || isSchemaMissingError(prodRes.error))) {
    prodRes = await supabase
      .from('products')
      .select('*')
      .eq('is_active', true)
      .eq('product_status', 'Active');
  }

  const firstErr = catRes.error || brandRes.error || prodRes.error;
  if (firstErr) {
    if (isSchemaMissingError(firstErr)) {
      return res.status(503).json({
        ok: false,
        schemaReady: false,
        error: 'Database schema not migrated yet.',
      });
    }
    return res.status(500).json({ ok: false, error: 'Failed to load catalog.' });
  }

  const categories = (catRes.data || []).map(mapCategoryRow);
  const activeCatSet = new Set(categories.map((c) => c.slug));
  const brands = (brandRes.data || []).map(mapBrandRow);
  const activeBrandSet = new Set(brands.map((b) => b.name.toLowerCase()));

  // Defense-in-depth alongside PostgreSQL RLS; public catalog never exposes resellerPrice
  const products = (prodRes.data || [])
    .map((row) => mapProductRow(row, { includeResellerPrice: false }))
    .filter(
      (p) =>
        p.isActive &&
        activeCatSet.has(p.category) &&
        activeBrandSet.has(p.brand.toLowerCase())
    );

  const settingsMap: Record<string, unknown> = {};
  for (const row of settingsRes.data || []) {
    settingsMap[row.key] = row.value;
  }

  return res.json({
    ok: true,
    schemaReady: true,
    categories,
    brands,
    products,
    banners: bannerRes.data || [],
    settings: settingsMap,
  });
});

publicRouter.get('/categories', async (_req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: 'Supabase not configured.' });
  const { data, error } = await supabase
    .from('categories')
    .select('*')
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to load categories.',
    });
  }
  return res.json({ ok: true, categories: (data || []).map(mapCategoryRow) });
});

publicRouter.get('/brands', async (_req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: 'Supabase not configured.' });
  const { data, error } = await supabase
    .from('brands')
    .select('*')
    .eq('is_active', true)
    .order('display_order', { ascending: true });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to load brands.',
    });
  }
  return res.json({ ok: true, brands: (data || []).map(mapBrandRow) });
});

publicRouter.get('/products', async (req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: 'Supabase not configured.' });

  const category = String(req.query.category || '').trim();
  const brand = String(req.query.brand || '').trim();
  const search = String(req.query.search || '').trim();
  const limit = Math.min(Math.max(1, Number(req.query.limit) || 100), 200);

  let query = supabase
    .from('products')
    .select('*')
    .eq('is_active', true)
    .eq('product_status', 'Active')
    .limit(limit);

  if (category && category !== 'all') query = query.eq('category_slug', category);
  if (brand) query = query.ilike('brand_name', brand);
  if (search) {
    const safeSearch = search.replace(/[%_,()]/g, '');
    if (safeSearch) {
      query = query.or(`name.ilike.%${safeSearch}%,brand_name.ilike.%${safeSearch}%,subcategory.ilike.%${safeSearch}%`);
    }
  }

  const { data, error } = await query;
  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to load products.',
    });
  }

  return res.json({
    ok: true,
    products: (data || []).map((row) => mapProductRow(row, { includeResellerPrice: false })),
  });
});

publicRouter.get('/products/:slug', async (req, res) => {
  const supabase = createAnonClient();
  if (!supabase) return res.status(503).json({ ok: false, error: 'Supabase not configured.' });

  const slug = String(req.params.slug || '').trim();
  if (!slug || slug.length > 180) {
    return res.status(400).json({ ok: false, error: 'Invalid product slug.' });
  }

  let { data, error } = await supabase
    .from('products')
    .select('*, product_images(*)')
    .eq('slug', slug)
    .eq('is_active', true)
    .maybeSingle();

  if (error && (error.code === '42501' || isSchemaMissingError(error))) {
    const fallback = await supabase
      .from('products')
      .select('*')
      .eq('slug', slug)
      .eq('is_active', true)
      .maybeSingle();
    data = fallback.data;
    error = fallback.error;
  }

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      schemaReady: !isSchemaMissingError(error),
      error: 'Failed to load product.',
    });
  }
  if (!data) return res.status(404).json({ ok: false, error: 'Product not found.' });

  const { data: reviews } = await supabase
    .from('reviews')
    .select('id, customer_name, rating, title, comment, created_at')
    .eq('product_id', data.id)
    .eq('review_status', 'Approved')
    .order('created_at', { ascending: false })
    .limit(50);

  return res.json({
    ok: true,
    product: mapProductRow(data, { includeResellerPrice: false }),
    reviews: reviews || [],
  });
});
