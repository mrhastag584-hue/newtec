import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth.ts';
import { formatZodError } from '../validation.ts';
import { isSchemaMissingError } from '../supabase.ts';

export const wishlistRouter = Router();

wishlistRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

const toggleSchema = z.object({
  productId: z.string().trim().min(1).max(160),
});

wishlistRouter.get('/', async (req, res) => {
  const auth = req.auth!;
  const { data, error } = await auth.client
    .from('wishlists')
    .select('product_id')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? 'Wishlist table not migrated yet.' : 'Failed to load wishlist.',
    });
  }
  return res.json({ ok: true, productIds: (data || []).map((row) => String(row.product_id)) });
});

wishlistRouter.post('/toggle', async (req, res) => {
  const parsed = toggleSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }
  const auth = req.auth!;
  const { productId } = parsed.data;

  const { data: existing } = await auth.client
    .from('wishlists')
    .select('id')
    .eq('user_id', auth.userId)
    .eq('product_id', productId)
    .maybeSingle();

  if (existing) {
    await auth.client.from('wishlists').delete().eq('id', existing.id).eq('user_id', auth.userId);
    return res.json({ ok: true, saved: false, productId });
  }

  const { error } = await auth.client.from('wishlists').insert({
    user_id: auth.userId,
    product_id: productId,
  });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error: error.message || 'Could not update wishlist.',
    });
  }
  return res.status(201).json({ ok: true, saved: true, productId });
});
