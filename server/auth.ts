import type { Request, Response, NextFunction } from 'express';
import type { SupabaseClient } from '@supabase/supabase-js';
import { createAnonClient, createUserClient } from './supabase.ts';

export type UserRole = 'customer' | 'reseller' | 'admin';

export interface AuthContext {
  userId: string;
  email: string;
  role: UserRole;
  accountStatus: string;
  fullName: string;
  resellerId?: string | null;
  resellerStatus?: string | null;
  userMetadata: {
    fullName: string;
    businessName: string;
    phone: string;
    division: string;
    city: string;
    address: string;
  };
  accessToken: string;
  client: SupabaseClient;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization || '';
  if (!header.toLowerCase().startsWith('bearer ')) return '';
  return header.slice(7).trim();
}

export function parseAuthoritativeRole(raw: unknown): UserRole | null {
  const normalized = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
  if (normalized === 'admin' || normalized === 'reseller' || normalized === 'customer') {
    return normalized;
  }
  return null;
}

type ResolveAuthResult =
  | { ok: true; auth: AuthContext }
  | { ok: false; status: number; error: string };

async function resolveAuthFromToken(token: string): Promise<ResolveAuthResult> {
  if (!token) return { ok: false, status: 401, error: 'Authentication required.' };
  const anon = createAnonClient();
  if (!anon) return { ok: false, status: 503, error: 'Authentication service is not configured.' };

  const { data: userData, error: userErr } = await anon.auth.getUser(token);
  if (userErr || !userData?.user) {
    return { ok: false, status: 401, error: 'Invalid or expired session.' };
  }

  const userClient = createUserClient(token);
  if (!userClient) {
    return { ok: false, status: 503, error: 'Authentication service is not configured.' };
  }

  const { data: profile, error: profileErr } = await userClient
    .from('profiles')
    .select('id, email, full_name, role, account_status')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profileErr) {
    console.warn('[auth] Failed to fetch profile for authenticated user:', profileErr.code || profileErr.message);
    return { ok: false, status: 500, error: 'Failed to load user profile.' };
  }

  if (!profile) {
    return { ok: false, status: 403, error: 'User profile record not found.' };
  }

  const role = parseAuthoritativeRole(profile.role);
  if (!role) {
    return { ok: false, status: 403, error: 'Invalid or missing user role in profile.' };
  }

  const accountStatus = typeof profile.account_status === 'string' ? profile.account_status.trim() : '';
  if (!accountStatus) {
    return { ok: false, status: 403, error: 'Invalid or missing account status in profile.' };
  }

  let resellerId: string | null = null;
  let resellerStatus: string | null = null;

  if (role === 'reseller' || role === 'customer') {
    const { data: reseller } = await userClient
      .from('reseller_profiles')
      .select('id, reseller_status')
      .eq('user_id', userData.user.id)
      .maybeSingle();
    if (reseller) {
      resellerId = reseller.id;
      resellerStatus = reseller.reseller_status;
    }
  }

  const rawMeta = (userData.user.user_metadata || {}) as Record<string, unknown>;
  const safeStr = (val: unknown) => (typeof val === 'string' ? val.trim() : '');

  return {
    ok: true,
    auth: {
      userId: userData.user.id,
      email: userData.user.email || profile.email || '',
      role,
      accountStatus,
      fullName: profile.full_name || safeStr(rawMeta.full_name) || 'User',
      resellerId,
      resellerStatus,
      userMetadata: {
        fullName: safeStr(rawMeta.full_name),
        businessName: safeStr(rawMeta.business_name),
        phone: safeStr(rawMeta.phone),
        division: safeStr(rawMeta.division),
        city: safeStr(rawMeta.city),
        address: safeStr(rawMeta.address),
      },
      accessToken: token,
      client: userClient,
    },
  };
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (token) {
      const result = await resolveAuthFromToken(token);
      if (result.ok && result.auth.accountStatus === 'Active') {
        req.auth = result.auth;
      }
    }
  } catch {
    // Ignore optional auth failures; treat as unauthenticated
  }
  return next();
}

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  try {
    const token = extractBearerToken(req);
    if (!token) {
      return res.status(401).json({ ok: false, error: 'Authentication required.' });
    }
    const result = await resolveAuthFromToken(token);
    if (!result.ok) {
      return res.status(result.status).json({ ok: false, error: result.error });
    }
    if (result.auth.accountStatus !== 'Active') {
      return res.status(403).json({
        ok: false,
        error: `Account is ${result.auth.accountStatus.toLowerCase()} and cannot access this resource.`,
      });
    }
    req.auth = result.auth;
    return next();
  } catch {
    return res.status(401).json({ ok: false, error: 'Unable to verify authentication.' });
  }
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      return res.status(401).json({ ok: false, error: 'Authentication required.' });
    }
    if (!allowedRoles.includes(req.auth.role)) {
      return res.status(403).json({ ok: false, error: 'Forbidden: insufficient permissions.' });
    }
    return next();
  };
}

export async function requireActiveReseller(req: Request, res: Response, next: NextFunction) {
  if (!req.auth) {
    return res.status(401).json({ ok: false, error: 'Authentication required.' });
  }
  if (req.auth.role !== 'reseller') {
    return res.status(403).json({ ok: false, error: 'Forbidden: reseller account required.' });
  }
  const status = req.auth.resellerStatus;
  if (!req.auth.resellerId || (status !== 'Active' && status !== 'Verified')) {
    return res.status(403).json({ ok: false, error: 'Approved active reseller account required.' });
  }
  return next();
}
