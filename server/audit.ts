import type { Request } from 'express';

const REDACTED_KEYS = new Set([
  'password',
  'token',
  'access_token',
  'refresh_token',
  'secret',
  'apikey',
  'api_key',
  'authorization',
  'service_role_key',
]);

function sanitizeMetadata(input: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!input || typeof input !== 'object') return {};
  const clean: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) continue;
    if (typeof value === 'string' && value.length > 500) {
      clean[key] = value.slice(0, 500);
    } else if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      clean[key] = value;
    } else if (Array.isArray(value)) {
      clean[key] = value.slice(0, 20);
    }
  }
  return clean;
}

/**
 * Append-only admin audit log helper (reuses public.activity_logs).
 * Never logs passwords, tokens, API keys, or sensitive credentials.
 * Fails silently if table/columns aren't migrated yet so primary operations aren't broken.
 */
export async function logAdminAction(
  req: Request,
  action: string,
  target: string,
  description: string,
  metadata?: Record<string, unknown>,
  targetType?: string,
  targetId?: string
): Promise<void> {
  const auth = req.auth;
  if (!auth?.client || !auth.userId) return;

  try {
    const safeMeta = sanitizeMetadata(metadata);
    const { error } = await auth.client.from('activity_logs').insert({
      actor_id: auth.userId,
      actor_name: auth.fullName || auth.email || 'Admin',
      actor_role: auth.role || 'admin',
      action: action.slice(0, 120),
      target: target.slice(0, 200),
      description: description.slice(0, 500),
      target_type: (targetType || '').slice(0, 60),
      target_id: (targetId || '').slice(0, 120),
      metadata: safeMeta,
    });

    if (error && String(error.message || '').includes('column')) {
      // Fallback for pre-005 schema where description/target_type/target_id don't exist yet
      await auth.client.from('activity_logs').insert({
        actor_id: auth.userId,
        actor_name: auth.fullName || auth.email || 'Admin',
        actor_role: auth.role || 'admin',
        action: action.slice(0, 120),
        target: target.slice(0, 200),
        metadata: { ...safeMeta, description: description.slice(0, 500) },
      });
    }
  } catch {
    // Non-blocking audit logging
  }
}
