import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../auth.ts';
import { formatZodError } from '../validation.ts';
import { isSchemaMissingError } from '../supabase.ts';
import {
  deleteProfileImageByPath,
  deleteProfileImageFromUrl,
  handleProfileImageUpload,
  resolveProfileMediaUrls,
} from '../upload.ts';

export const profileRouter = Router();

profileRouter.use(requireAuth);

const PROFILE_SELECT_WITH_PATHS =
  'id, email, full_name, phone, city, address, avatar_url, cover_url, avatar_path, cover_path, role, account_status, saved_addresses, created_at';
const PROFILE_SELECT_LEGACY =
  'id, email, full_name, phone, city, address, avatar_url, cover_url, role, account_status, saved_addresses, created_at';

function isMissingProfilePathColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  if (error.code === '42703') return true;
  const msg = String(error.message || '').toLowerCase();
  return msg.includes('avatar_path') || msg.includes('cover_path');
}

const addressSchema = z.object({
  id: z.string().max(120).optional(),
  label: z.string().trim().min(1).max(60),
  recipient: z.string().trim().max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  line1: z.string().trim().min(1).max(300),
  city: z.string().trim().max(80).optional(),
  area: z.string().trim().max(80).optional(),
  isDefault: z.boolean().optional(),
});

const updateOwnProfileSchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  fullName: z.string().trim().min(1).max(120).optional(),
  phone: z.string().trim().max(40).optional(),
  city: z.string().trim().max(80).optional(),
  address: z.string().trim().max(400).optional(),
  savedAddresses: z.array(addressSchema).max(20).optional(),
  businessName: z.string().trim().max(150).optional(),
  bankAccount: z.string().trim().max(180).optional(),
});

const uploadMediaSchema = z.object({
  kind: z.enum(['avatar', 'cover']),
  dataUrl: z.string().min(20),
});

async function fetchOwnProfileRow(client: import('@supabase/supabase-js').SupabaseClient, userId: string) {
  let result = await client
    .from('profiles')
    .select(PROFILE_SELECT_WITH_PATHS)
    .eq('id', userId)
    .maybeSingle();

  if (result.error && isMissingProfilePathColumnError(result.error)) {
    result = await client
      .from('profiles')
      .select(PROFILE_SELECT_LEGACY)
      .eq('id', userId)
      .maybeSingle();
  }
  return result;
}

async function formatProfileWithMedia(
  client: import('@supabase/supabase-js').SupabaseClient,
  profileRow: Record<string, unknown>,
  resellerRow?: Record<string, unknown> | null
) {
  const media = await resolveProfileMediaUrls(client, profileRow);
  return {
    id: profileRow.id,
    email: profileRow.email,
    name: profileRow.full_name || '',
    phone: profileRow.phone || '',
    city: profileRow.city || 'Dhaka',
    address: profileRow.address || '',
    avatarUrl: media.avatarUrl,
    coverUrl: media.coverUrl,
    avatarPath: media.avatarPath,
    coverPath: media.coverPath,
    role: profileRow.role,
    status: profileRow.account_status || '',
    savedAddresses: Array.isArray(profileRow.saved_addresses) ? profileRow.saved_addresses : [],
    joinedDate: String(profileRow.created_at || '').slice(0, 10),
    businessName: resellerRow?.business_name || undefined,
    bankAccount: resellerRow?.payout_account || undefined,
    resellerCode: resellerRow?.reseller_code || undefined,
    resellerStatus: resellerRow?.reseller_status || undefined,
  };
}

// GET /api/profile — read strictly the authenticated user's own profile
profileRouter.get('/', async (req, res) => {
  const auth = req.auth!;
  const { data: profileRow, error } = await fetchOwnProfileRow(auth.client, auth.userId);

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error) ? 'Database schema not migrated yet.' : 'Failed to load profile.',
    });
  }
  if (!profileRow) {
    return res.status(404).json({ ok: false, error: 'Profile not found.' });
  }

  let resellerRow: Record<string, unknown> | null = null;
  if (auth.role === 'reseller') {
    const { data } = await auth.client
      .from('reseller_profiles')
      .select('id, business_name, payout_account, reseller_code, reseller_status')
      .eq('user_id', auth.userId)
      .maybeSingle();
    resellerRow = data || null;
  }

  const profile = await formatProfileWithMedia(auth.client, profileRow, resellerRow);
  return res.json({ ok: true, profile });
});

// PATCH /api/profile — update strictly the authenticated user's own permitted fields
profileRouter.patch('/', async (req, res) => {
  const parsed = updateOwnProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  const updates: Record<string, unknown> = {};
  const nextName = parsed.data.name ?? parsed.data.fullName;
  if (nextName !== undefined) updates.full_name = nextName;
  if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
  if (parsed.data.city !== undefined) updates.city = parsed.data.city;
  if (parsed.data.address !== undefined) updates.address = parsed.data.address;
  if (parsed.data.savedAddresses !== undefined) updates.saved_addresses = parsed.data.savedAddresses;

  let profileRow: Record<string, unknown> | null = null;
  if (Object.keys(updates).length > 0) {
    let updateRes = await auth.client
      .from('profiles')
      .update(updates)
      .eq('id', auth.userId)
      .select(PROFILE_SELECT_WITH_PATHS)
      .single();

    if (updateRes.error && isMissingProfilePathColumnError(updateRes.error)) {
      updateRes = await auth.client
        .from('profiles')
        .update(updates)
        .eq('id', auth.userId)
        .select(PROFILE_SELECT_LEGACY)
        .single();
    }

    if (updateRes.error) {
      return res.status(isSchemaMissingError(updateRes.error) ? 503 : 400).json({
        ok: false,
        error: isSchemaMissingError(updateRes.error)
          ? 'Database schema not migrated yet.'
          : updateRes.error.message,
      });
    }
    profileRow = updateRes.data;
  } else {
    const { data, error } = await fetchOwnProfileRow(auth.client, auth.userId);
    if (error) return res.status(400).json({ ok: false, error: error.message });
    profileRow = data;
  }

  if (!profileRow) {
    return res.status(404).json({ ok: false, error: 'Profile not found.' });
  }

  let resellerRow: Record<string, unknown> | null = null;
  if (auth.role === 'reseller') {
    const resellerUpdates: Record<string, unknown> = {};
    if (parsed.data.businessName !== undefined) resellerUpdates.business_name = parsed.data.businessName;
    if (parsed.data.bankAccount !== undefined) resellerUpdates.payout_account = parsed.data.bankAccount;

    if (Object.keys(resellerUpdates).length > 0) {
      const { data, error } = await auth.client
        .from('reseller_profiles')
        .update(resellerUpdates)
        .eq('user_id', auth.userId)
        .select('id, business_name, payout_account, reseller_code, reseller_status')
        .maybeSingle();
      if (!error) resellerRow = data || null;
    } else {
      const { data } = await auth.client
        .from('reseller_profiles')
        .select('id, business_name, payout_account, reseller_code, reseller_status')
        .eq('user_id', auth.userId)
        .maybeSingle();
      resellerRow = data || null;
    }
  }

  const profile = await formatProfileWithMedia(auth.client, profileRow, resellerRow);
  return res.json({ ok: true, profile });
});

// POST /api/profile/media — upload own avatar or cover photo (strictly owner-scoped)
profileRouter.post('/media', async (req, res) => {
  const parsed = uploadMediaSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ ok: false, error: formatZodError(parsed.error) });
  }

  const auth = req.auth!;
  const { kind, dataUrl } = parsed.data;
  const urlColumn = kind === 'cover' ? 'cover_url' : 'avatar_url';
  const pathColumn = kind === 'cover' ? 'cover_path' : 'avatar_path';

  try {
    // Capture previous path/URL so we can clean it up best-effort after replacing
    let existingRes = await auth.client
      .from('profiles')
      .select(`${urlColumn}, ${pathColumn}`)
      .eq('id', auth.userId)
      .maybeSingle();
    if (existingRes.error && isMissingProfilePathColumnError(existingRes.error)) {
      existingRes = await auth.client
        .from('profiles')
        .select(urlColumn)
        .eq('id', auth.userId)
        .maybeSingle();
    }
    const existingRow = (existingRes.data || null) as Record<string, unknown> | null;
    const prevUrl = String(existingRow?.[urlColumn] || '');
    const prevPath = String(existingRow?.[pathColumn] || '');

    const uploaded = await handleProfileImageUpload(auth.client, auth.userId, kind, dataUrl);

    if (uploaded.storagePath) {
      // Private Supabase bucket: store permanent storage path, never an expiring signed URL.
      const { error: updateErr } = await auth.client
        .from('profiles')
        .update({ [pathColumn]: uploaded.storagePath, [urlColumn]: '' })
        .eq('id', auth.userId);

      if (updateErr) {
        await deleteProfileImageByPath(auth.client, auth.userId, uploaded.storagePath);
        if (isMissingProfilePathColumnError(updateErr)) {
          return res.status(503).json({
            ok: false,
            error: `Column "${pathColumn}" not created yet. Run migration 014_phase_a_core_fixes.sql in Supabase SQL Editor.`,
          });
        }
        return res.status(isSchemaMissingError(updateErr) ? 503 : 400).json({
          ok: false,
          error: updateErr.message.includes('cover_url')
            ? 'Column "cover_url" not created yet. Run migration 007_profile_media_and_isolation.sql in Supabase SQL Editor.'
            : updateErr.message,
        });
      }

      if (prevPath && prevPath !== uploaded.storagePath) {
        await deleteProfileImageByPath(auth.client, auth.userId, prevPath);
      } else if (prevUrl) {
        await deleteProfileImageFromUrl(auth.client, auth.userId, prevUrl);
      }
    } else {
      // Permanent public provider (e.g., Cloudinary): persist secure_url and clear private path.
      let updateRes = await auth.client
        .from('profiles')
        .update({ [urlColumn]: uploaded.url, [pathColumn]: '' })
        .eq('id', auth.userId);
      if (updateRes.error && isMissingProfilePathColumnError(updateRes.error)) {
        updateRes = await auth.client
          .from('profiles')
          .update({ [urlColumn]: uploaded.url })
          .eq('id', auth.userId);
      }
      if (updateRes.error) {
        return res.status(isSchemaMissingError(updateRes.error) ? 503 : 400).json({
          ok: false,
          error: updateRes.error.message,
        });
      }
      if (prevPath) {
        await deleteProfileImageByPath(auth.client, auth.userId, prevPath);
      } else if (prevUrl && prevUrl !== uploaded.url) {
        await deleteProfileImageFromUrl(auth.client, auth.userId, prevUrl);
      }
    }

    return res.status(201).json({
      ok: true,
      kind,
      url: uploaded.url,
      storagePath: uploaded.storagePath || '',
      expiresIn: uploaded.expiresIn,
      provider: uploaded.provider,
      publicId: uploaded.publicId,
    });
  } catch (err) {
    return res.status(400).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to upload profile media.',
    });
  }
});

// DELETE /api/profile/media/:kind — remove own avatar or cover photo
profileRouter.delete('/media/:kind', async (req, res) => {
  const kind = req.params.kind === 'cover' ? 'cover' : req.params.kind === 'avatar' ? 'avatar' : null;
  if (!kind) {
    return res.status(400).json({ ok: false, error: 'Media kind must be avatar or cover.' });
  }

  const auth = req.auth!;
  const urlColumn = kind === 'cover' ? 'cover_url' : 'avatar_url';
  const pathColumn = kind === 'cover' ? 'cover_path' : 'avatar_path';

  let existingRes = await auth.client
    .from('profiles')
    .select(`${urlColumn}, ${pathColumn}`)
    .eq('id', auth.userId)
    .maybeSingle();
  if (existingRes.error && isMissingProfilePathColumnError(existingRes.error)) {
    existingRes = await auth.client
      .from('profiles')
      .select(urlColumn)
      .eq('id', auth.userId)
      .maybeSingle();
  }
  const existingRow = (existingRes.data || null) as Record<string, unknown> | null;
  const prevUrl = String(existingRow?.[urlColumn] || '');
  const prevPath = String(existingRow?.[pathColumn] || '');

  let clearRes = await auth.client
    .from('profiles')
    .update({ [urlColumn]: '', [pathColumn]: '' })
    .eq('id', auth.userId);
  if (clearRes.error && isMissingProfilePathColumnError(clearRes.error)) {
    clearRes = await auth.client
      .from('profiles')
      .update({ [urlColumn]: '' })
      .eq('id', auth.userId);
  }

  if (clearRes.error) {
    return res.status(400).json({ ok: false, error: clearRes.error.message });
  }

  if (prevPath) {
    await deleteProfileImageByPath(auth.client, auth.userId, prevPath);
  }
  if (prevUrl) {
    await deleteProfileImageFromUrl(auth.client, auth.userId, prevUrl);
  }

  return res.json({ ok: true, kind, url: '', storagePath: '' });
});
