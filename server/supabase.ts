import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { serverEnv, hasSupabaseConfig } from './env.ts';

/**
 * Creates a request-scoped Supabase client using the caller's Bearer JWT
 * so PostgreSQL Row Level Security (RLS) executes with the authenticated user's identity.
 */
export function createAnonClient(): SupabaseClient | null {
  if (!hasSupabaseConfig()) return null;
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function createUserClient(accessToken: string): SupabaseClient | null {
  if (!hasSupabaseConfig() || !accessToken) return null;
  return createClient(serverEnv.supabaseUrl, serverEnv.supabasePublishableKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
  });
}

/**
 * Optional server-only privileged client. Strictly never exposed to browsers.
 */
export function createServiceClient(): SupabaseClient | null {
  if (!serverEnv.supabaseUrl || !serverEnv.supabaseServiceRoleKey) return null;
  return createClient(serverEnv.supabaseUrl, serverEnv.supabaseServiceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function isSchemaMissingError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === '42703' ||
    code === 'PGRST204' ||
    code === 'PGRST205' ||
    msg.includes('could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

export function isPermissionDeniedError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  const code = String(error.code || '');
  const msg = String(error.message || '').toLowerCase();
  return code === '42501' || msg.includes('permission denied');
}
