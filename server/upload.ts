import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { hasCloudinaryConfig, serverEnv } from './env.ts';

const ALLOWED_MIMES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
const STORAGE_BUCKET = 'techvault-media';
const ALLOWED_FOLDERS = new Set(['products', 'hero', 'logo', 'banners', 'general']);

export interface UploadedImageResult {
  url: string;
  provider: 'cloudinary' | 'supabase';
  publicId: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
}

function detectMimeByMagicBytes(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }
  // WEBP: RIFF....WEBP
  if (
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function parseDataUrl(dataUrl: string): { declaredMime: string; buffer: Buffer } {
  const trimmed = String(dataUrl || '').trim();
  const match = /^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/i.exec(trimmed);
  if (!match) {
    throw new Error('Invalid image format. Only JPG, JPEG, PNG, and WEBP images are allowed.');
  }
  const declaredMime = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const cleanB64 = match[2].replace(/\s+/g, '');
  const buffer = Buffer.from(cleanB64, 'base64');
  if (!buffer.length) {
    throw new Error('Uploaded image file is empty.');
  }
  if (buffer.length > MAX_FILE_BYTES) {
    throw new Error('Image exceeds maximum allowed size of 5 MB.');
  }
  const detectedMime = detectMimeByMagicBytes(buffer);
  if (!detectedMime || !(detectedMime in ALLOWED_MIMES)) {
    throw new Error('Uploaded file content does not match a valid JPG, PNG, or WEBP image.');
  }
  if (detectedMime !== declaredMime) {
    // Trust verified magic bytes over declared MIME
    return { declaredMime: detectedMime, buffer };
  }
  return { declaredMime, buffer };
}

function sanitizeFolder(folder?: string): string {
  const normalized = String(folder || 'general').toLowerCase().trim();
  return ALLOWED_FOLDERS.has(normalized) ? normalized : 'general';
}

async function uploadToCloudinary(
  buffer: Buffer,
  mimeType: string,
  folder: string
): Promise<UploadedImageResult> {
  const timestamp = Math.floor(Date.now() / 1000);
  const fullFolder = `techvault/${folder}`;
  const paramsToSign = `folder=${fullFolder}&timestamp=${timestamp}${serverEnv.cloudinaryApiSecret}`;
  const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

  const form = new FormData();
  const b64 = `data:${mimeType};base64,${buffer.toString('base64')}`;
  form.append('file', b64);
  form.append('api_key', serverEnv.cloudinaryApiKey);
  form.append('timestamp', String(timestamp));
  form.append('folder', fullFolder);
  form.append('signature', signature);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(serverEnv.cloudinaryCloudName)}/image/upload`,
    { method: 'POST', body: form }
  );

  const data = (await response.json()) as Record<string, unknown>;
  if (!response.ok || typeof data.secure_url !== 'string') {
    const errMsg =
      typeof (data.error as { message?: string } | undefined)?.message === 'string'
        ? (data.error as { message: string }).message
        : 'Cloudinary upload failed.';
    throw new Error(errMsg);
  }

  return {
    url: data.secure_url,
    provider: 'cloudinary',
    publicId: String(data.public_id || ''),
    mimeType,
    size: buffer.length,
    width: typeof data.width === 'number' ? data.width : undefined,
    height: typeof data.height === 'number' ? data.height : undefined,
  };
}

async function uploadToSupabaseStorage(
  client: SupabaseClient,
  buffer: Buffer,
  mimeType: string,
  folder: string
): Promise<UploadedImageResult> {
  const ext = ALLOWED_MIMES[mimeType] || 'jpg';
  const uniqueName = `${Date.now()}-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  const storagePath = `${folder}/${uniqueName}`;

  const { error } = await client.storage.from(STORAGE_BUCKET).upload(storagePath, buffer, {
    contentType: mimeType,
    cacheControl: '31536000',
    upsert: false,
  });

  if (error) {
    throw new Error(
      error.message.includes('Bucket not found')
        ? 'Storage bucket "techvault-media" not created yet. Run migration 005_part2_storage_and_enhancements.sql in Supabase SQL Editor.'
        : `Storage upload failed: ${error.message}`
    );
  }

  const { data: publicUrlData } = client.storage.from(STORAGE_BUCKET).getPublicUrl(storagePath);
  return {
    url: publicUrlData.publicUrl,
    provider: 'supabase',
    publicId: storagePath,
    mimeType,
    size: buffer.length,
  };
}

/**
 * Validates and uploads an image securely (Cloudinary when configured, else Supabase Storage).
 */
export async function handleAdminImageUpload(
  client: SupabaseClient,
  dataUrl: string,
  folder?: string
): Promise<UploadedImageResult> {
  const { declaredMime, buffer } = parseDataUrl(dataUrl);
  const safeFolder = sanitizeFolder(folder);

  if (hasCloudinaryConfig()) {
    return uploadToCloudinary(buffer, declaredMime, safeFolder);
  }
  return uploadToSupabaseStorage(client, buffer, declaredMime, safeFolder);
}

const PROFILE_BUCKET = 'profile-media';

/**
 * Validates and uploads an authenticated user's own profile photo or cover photo
 * (Cloudinary when configured, else owner-scoped Supabase Storage profile-media bucket).
 */
export async function handleProfileImageUpload(
  client: SupabaseClient,
  userId: string,
  kind: 'avatar' | 'cover',
  dataUrl: string
): Promise<UploadedImageResult> {
  if (!userId || !/^[0-9a-f-]{8,}$/i.test(userId)) {
    throw new Error('Invalid user identifier.');
  }
  const safeKind = kind === 'cover' ? 'cover' : 'avatar';
  const { declaredMime, buffer } = parseDataUrl(dataUrl);

  if (hasCloudinaryConfig()) {
    return uploadToCloudinary(buffer, declaredMime, `profiles/${userId}/${safeKind}`);
  }

  const ext = ALLOWED_MIMES[declaredMime] || 'jpg';
  const uniqueName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;
  const storagePath = `${userId}/${safeKind}/${uniqueName}`;

  const { error } = await client.storage.from(PROFILE_BUCKET).upload(storagePath, buffer, {
    contentType: declaredMime,
    cacheControl: '31536000',
    upsert: false,
  });

  if (error) {
    throw new Error(
      error.message.includes('Bucket not found')
        ? 'Storage bucket "profile-media" not created yet. Run migration 007_profile_media_and_isolation.sql in Supabase SQL Editor.'
        : `Profile image upload failed: ${error.message}`
    );
  }

  const { data: publicUrlData } = client.storage.from(PROFILE_BUCKET).getPublicUrl(storagePath);
  return {
    url: publicUrlData.publicUrl,
    provider: 'supabase',
    publicId: storagePath,
    mimeType: declaredMime,
    size: buffer.length,
  };
}

/**
 * Best-effort delete for user profile media stored in Supabase profile-media bucket.
 */
export async function deleteProfileImageFromUrl(
  client: SupabaseClient,
  userId: string,
  currentUrl?: string
): Promise<void> {
  if (!currentUrl || !userId) return;
  try {
    const marker = `/storage/v1/object/public/${PROFILE_BUCKET}/`;
    const idx = currentUrl.indexOf(marker);
    if (idx === -1) return;
    const relPath = decodeURIComponent(currentUrl.slice(idx + marker.length).split('?')[0]);
    if (!relPath.startsWith(`${userId}/`)) return;
    await client.storage.from(PROFILE_BUCKET).remove([relPath]);
  } catch {
    // Non-blocking storage cleanup
  }
}

/**
 * Best-effort delete from Supabase Storage or Cloudinary when an admin removes an image.
 */
export async function deleteStoredImage(
  client: SupabaseClient,
  provider: string,
  publicId: string
): Promise<void> {
  if (!publicId) return;
  try {
    if (provider === 'supabase') {
      await client.storage.from(STORAGE_BUCKET).remove([publicId]);
    } else if (provider === 'cloudinary' && hasCloudinaryConfig()) {
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = crypto
        .createHash('sha1')
        .update(`public_id=${publicId}&timestamp=${timestamp}${serverEnv.cloudinaryApiSecret}`)
        .digest('hex');
      const form = new FormData();
      form.append('public_id', publicId);
      form.append('api_key', serverEnv.cloudinaryApiKey);
      form.append('timestamp', String(timestamp));
      form.append('signature', signature);
      await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(serverEnv.cloudinaryCloudName)}/image/destroy`,
        { method: 'POST', body: form }
      );
    }
  } catch {
    // Non-blocking storage cleanup
  }
}
