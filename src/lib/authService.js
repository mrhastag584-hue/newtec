import { getSupabaseBrowserClient, isSupabaseBrowserConfigured } from './supabase/client.js';

const LEGACY_AUTH_KEY = 'techvault_auth_user_v1';

const VALID_ROLES = new Set(['admin', 'reseller', 'customer']);

const EXTENDED_PROFILE_COLUMNS =
  'id, email, full_name, phone, city, address, avatar_url, cover_url, avatar_path, cover_path, business_name, division, role, account_status, saved_addresses, created_at';
const BASE_PROFILE_COLUMNS =
  'id, email, full_name, phone, city, address, avatar_url, role, account_status, saved_addresses, created_at';
const CORE_PROFILE_COLUMNS = 'id, email, full_name, role, account_status';

export function parseAuthoritativeRole(rawRole) {
  if (typeof rawRole !== 'string') return null;
  const normalized = rawRole.trim().toLowerCase();
  return VALID_ROLES.has(normalized) ? normalized : null;
}

export function parseAccountStatus(rawStatus) {
  if (typeof rawStatus !== 'string') return '';
  return rawStatus.trim();
}

function isMissingColumnError(error) {
  if (!error) return false;
  const code = String(error.code || '');
  const message = String(error.message || '').toLowerCase();
  return (
    code === '42703' ||
    code === 'PGRST204' ||
    (message.includes('column') && message.includes('does not exist'))
  );
}

function clearLegacyAuthStorage() {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(LEGACY_AUTH_KEY);
  } catch {
    // Ignore storage errors in restricted contexts
  }
}

function mapSupabaseProfile(authUser, profileRow, resellerRow = null, applicationRow = null) {
  const role = parseAuthoritativeRole(profileRow?.role);
  const status = parseAccountStatus(profileRow?.account_status);
  const email = profileRow?.email || authUser.email || '';
  const meta = authUser.user_metadata || {};
  const name =
    profileRow?.full_name ||
    meta.full_name ||
    (email ? email.split('@')[0] : '') ||
    'User';

  const mappedApplication = applicationRow
    ? {
        id: applicationRow.id,
        fullName: applicationRow.full_name || name,
        businessName: applicationRow.business_name || '',
        email: applicationRow.email || email,
        phone: applicationRow.phone || '',
        division: applicationRow.division || '',
        city: applicationRow.city || '',
        address: applicationRow.address || '',
        status: applicationRow.application_status || 'pending',
        adminNote: applicationRow.admin_note || '',
        reviewedAt: applicationRow.reviewed_at || null,
        createdAt: applicationRow.created_at || '',
      }
    : null;

  const businessName =
    profileRow?.business_name ||
    resellerRow?.business_name ||
    mappedApplication?.businessName ||
    meta.business_name ||
    '';
  const division =
    profileRow?.division ||
    mappedApplication?.division ||
    meta.division ||
    '';

  return {
    id: authUser.id,
    name,
    email,
    phone: profileRow?.phone || meta.phone || mappedApplication?.phone || '',
    role,
    authProvider: 'supabase',
    businessName: businessName || undefined,
    division,
    resellerId: resellerRow?.id || undefined,
    resellerCode: resellerRow?.reseller_code || undefined,
    resellerStatus: resellerRow?.reseller_status || undefined,
    resellerApplicationStatus: mappedApplication?.status || null,
    resellerApplication: mappedApplication,
    city: profileRow?.city || meta.city || mappedApplication?.city || 'Dhaka',
    address: profileRow?.address || meta.address || mappedApplication?.address || '',
    avatarUrl:
      typeof profileRow?.avatar_url === 'string' &&
      !profileRow.avatar_url.includes('/storage/v1/object/public/profile-media/') &&
      !profileRow.avatar_url.includes('/storage/v1/object/sign/profile-media/')
        ? profileRow.avatar_url
        : '',
    coverUrl:
      typeof profileRow?.cover_url === 'string' &&
      !profileRow.cover_url.includes('/storage/v1/object/public/profile-media/') &&
      !profileRow.cover_url.includes('/storage/v1/object/sign/profile-media/')
        ? profileRow.cover_url
        : '',
    avatarPath: profileRow?.avatar_path || '',
    coverPath: profileRow?.cover_path || '',
    bankAccount: resellerRow?.payout_account || undefined,
    joinedDate: (profileRow?.created_at || authUser.created_at || new Date().toISOString()).slice(0, 10),
    status,
    savedAddresses: Array.isArray(profileRow?.saved_addresses) ? profileRow.saved_addresses : [],
    totalSales: Number(resellerRow?.total_sales || 0),
    totalEarnings: Number(resellerRow?.total_earnings || 0),
    availableBalance: Number(resellerRow?.available_balance || 0),
    pendingPayments: Number(resellerRow?.pending_earnings || 0),
  };
}

async function queryAuthoritativeProfileRow(supabase, userId) {
  const columnSets = [EXTENDED_PROFILE_COLUMNS, BASE_PROFILE_COLUMNS, CORE_PROFILE_COLUMNS];

  for (let i = 0; i < columnSets.length; i += 1) {
    const { data, error } = await supabase
      .from('profiles')
      .select(columnSets[i])
      .eq('id', userId)
      .maybeSingle();

    if (!error) {
      return { data: data || null, error: null };
    }

    // Only retry with narrower column set if an optional column has not been migrated yet
    if (i < columnSets.length - 1 && isMissingColumnError(error)) {
      continue;
    }

    return { data: null, error };
  }

  return { data: null, error: new Error('Unable to load user profile.') };
}

/**
 * Unified Authentication Service backed exclusively by Supabase Auth + public.profiles.
 * Never trusts user_metadata.role, app_metadata.role, localStorage, or hardcoded roles.
 */
export const authService = {
  /**
   * Legacy localStorage auth cache is intentionally never trusted as a source of truth.
   * Always clears any stale persisted user object.
   */
  getCurrentUser() {
    clearLegacyAuthStorage();
    return null;
  },

  clearLegacyAuthStorage,

  getAccountAccessError(user) {
    if (!user) return 'Authentication required.';
    if (user.status !== 'Active') {
      const label = user.status || 'Inactive';
      return `Your account status is "${label}". Only Active accounts can access dashboards. Please contact support.`;
    }
    return '';
  },

  /**
   * Fetches the authoritative application profile strictly from public.profiles.
   * Returns { ok: true, user } or { ok: false, errorCode, error } — never falls back to 'customer'.
   */
  async fetchSupabaseUserResult(authUser) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) {
      return {
        ok: false,
        errorCode: 'NOT_CONFIGURED',
        error: 'Authentication service is not configured. Please check Supabase environment variables.',
      };
    }
    if (!authUser?.id) {
      return {
        ok: false,
        errorCode: 'NO_USER',
        error: 'No authenticated Supabase user found.',
      };
    }

    const { data: profileRow, error: profileErr } = await queryAuthoritativeProfileRow(supabase, authUser.id);

    if (profileErr) {
      const code = String(profileErr.code || '');
      const rawMsg = String(profileErr.message || profileErr);
      const isPermissionDenied =
        code === '42501' || rawMsg.toLowerCase().includes('permission denied');
      console.error('[TechVault Auth] Failed to fetch profile from public.profiles:', rawMsg);
      return {
        ok: false,
        errorCode: isPermissionDenied ? 'PROFILE_PERMISSION_DENIED' : 'PROFILE_FETCH_FAILED',
        error: isPermissionDenied
          ? 'Database permission denied for public.profiles. Grant SELECT, INSERT, UPDATE on public.profiles to the authenticated role in Supabase SQL Editor and try again.'
          : 'Unable to verify your account role from the database. Please try again or contact support.',
        detail: rawMsg,
      };
    }

    if (!profileRow) {
      console.error('[TechVault Auth] No public.profiles row found for user id:', authUser.id);
      return {
        ok: false,
        errorCode: 'PROFILE_NOT_FOUND',
        error:
          'Your account profile record was not found in the database. Please contact support.',
      };
    }

    const role = parseAuthoritativeRole(profileRow.role);
    if (!role) {
      console.error('[TechVault Auth] Invalid role value in public.profiles:', profileRow.role);
      return {
        ok: false,
        errorCode: 'INVALID_ROLE',
        error: 'Your account does not have a valid role assigned. Please contact support.',
      };
    }

    const accountStatus = parseAccountStatus(profileRow.account_status);
    if (!accountStatus) {
      console.error('[TechVault Auth] Missing account_status in public.profiles for user id:', authUser.id);
      return {
        ok: false,
        errorCode: 'INVALID_STATUS',
        error: 'Your account status could not be verified. Please contact support.',
      };
    }

    let resellerRow = null;
    let applicationRow = null;

    if (role === 'reseller' || role === 'customer') {
      const [resellerRes, appRes] = await Promise.all([
        supabase
          .from('reseller_profiles')
          .select('*')
          .eq('user_id', authUser.id)
          .maybeSingle(),
        supabase
          .from('reseller_applications')
          .select('*')
          .eq('user_id', authUser.id)
          .order('created_at', { ascending: false })
          .limit(1),
      ]);

      if (!resellerRes.error && resellerRes.data) {
        resellerRow = resellerRes.data;
      }
      if (!appRes.error && Array.isArray(appRes.data) && appRes.data[0]) {
        applicationRow = appRes.data[0];
      }
    }

    clearLegacyAuthStorage();
    const mapped = mapSupabaseProfile(authUser, profileRow, resellerRow, applicationRow);
    return { ok: true, user: mapped };
  },

  async restoreSession() {
    clearLegacyAuthStorage();

    if (!isSupabaseBrowserConfigured()) {
      return { ok: true, user: null, session: null };
    }

    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.getSession();

    if (error) {
      return {
        ok: false,
        errorCode: 'SESSION_ERROR',
        error: error.message || 'Could not restore your authentication session.',
      };
    }

    const session = data?.session || null;
    if (!session?.user) {
      return { ok: true, user: null, session: null };
    }

    const profileResult = await this.fetchSupabaseUserResult(session.user);
    if (!profileResult.ok) {
      return profileResult;
    }

    return { ok: true, user: profileResult.user, session };
  },

  async loginAsync(email, password) {
    const normalized = (email || '').trim().toLowerCase();
    if (!normalized || !password) {
      return { ok: false, error: 'Email and password are required.' };
    }

    if (!isSupabaseBrowserConfigured()) {
      return {
        ok: false,
        error: 'Authentication service is not configured. Please check Supabase environment variables.',
      };
    }

    clearLegacyAuthStorage();
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: normalized,
      password,
    });

    if (error) {
      return { ok: false, error: error.message || 'Invalid email or password.' };
    }

    if (!data?.user) {
      return { ok: false, error: 'Authentication succeeded, but no user session was returned.' };
    }

    const profileResult = await this.fetchSupabaseUserResult(data.user);
    if (!profileResult.ok) {
      return {
        ok: false,
        errorCode: profileResult.errorCode,
        error: profileResult.error,
        profileError: true,
      };
    }

    const accessError = this.getAccountAccessError(profileResult.user);
    if (accessError) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Ignore remote sign-out failure after rejecting inactive account
      }
      return {
        ok: false,
        errorCode: 'ACCOUNT_INACTIVE',
        error: accessError,
      };
    }

    return { ok: true, user: profileResult.user, provider: 'supabase' };
  },

  async registerAsync({
    name,
    email,
    phone,
    role = 'customer',
    businessName = '',
    division = '',
    city = 'Dhaka',
    address = '',
    password = '',
  }) {
    const normalizedEmail = (email || '').trim().toLowerCase();

    if (!isSupabaseBrowserConfigured()) {
      return {
        ok: false,
        error: 'Registration service is not configured. Please check Supabase environment variables.',
      };
    }

    if (!password || password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }

    clearLegacyAuthStorage();
    const supabase = getSupabaseBrowserClient();
    const { data, error } = await supabase.auth.signUp({
      email: normalizedEmail,
      password,
      options: {
        data: {
          full_name: name,
          phone,
          account_type: role === 'reseller' ? 'reseller' : 'customer',
          business_name: role === 'reseller' ? businessName || `${name} Tech` : '',
          division: role === 'reseller' ? division : '',
          city: city || 'Dhaka',
          address: address || '',
        },
      },
    });

    if (error) {
      return { ok: false, error: error.message || 'Registration failed.' };
    }

    if (data.user) {
      if (!data.session) {
        return {
          ok: true,
          needsEmailConfirmation: true,
          message: 'Account created! Please check your email inbox to confirm your account before signing in.',
          user: null,
        };
      }
      const profileResult = await this.fetchSupabaseUserResult(data.user);
      if (!profileResult.ok) {
        return {
          ok: false,
          errorCode: profileResult.errorCode,
          error: profileResult.error,
          profileError: true,
        };
      }
      return { ok: true, user: profileResult.user, provider: 'supabase' };
    }

    return { ok: false, error: 'Unable to complete registration.' };
  },

  async sendPasswordReset(email) {
    const normalized = (email || '').trim().toLowerCase();
    if (!isSupabaseBrowserConfigured()) {
      return { ok: false, error: 'Password reset service is not configured.' };
    }
    const supabase = getSupabaseBrowserClient();
    const { error } = await supabase.auth.resetPasswordForEmail(normalized, {
      redirectTo: `${window.location.origin}/login`,
    });
    if (error) {
      return { ok: false, error: error.message || 'Could not send reset email.' };
    }
    return { ok: true, simulated: false };
  },

  /**
   * Subscribes to Supabase auth state changes without running database queries
   * synchronously inside the auth lock callback (prevents supabase-js v2 deadlocks).
   */
  subscribeAuthChanges(callback) {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return () => {};
    let active = true;

    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;

      if (event === 'SIGNED_OUT' || !session?.user) {
        clearLegacyAuthStorage();
        callback({ event, session: null, authUser: null });
        return;
      }

      // Defer async profile fetching to avoid blocking Supabase's internal auth lock
      window.setTimeout(() => {
        if (!active) return;
        callback({ event, session, authUser: session.user });
      }, 0);
    });

    return () => {
      active = false;
      data?.subscription?.unsubscribe();
    };
  },

  login() {
    return { ok: false, error: 'Use Supabase authentication to sign in.' };
  },

  loginAsRole() {
    return { ok: false, error: 'Demo role switching is disabled.' };
  },

  /**
   * Merges non-authoritative UI profile updates in memory only.
   * Never persists user/role data to localStorage and never allows overriding role or status.
   */
  updateProfile(currentUser, updates) {
    if (!currentUser) return null;
    const { role: _ignoredRole, status: _ignoredStatus, ...safeUpdates } = updates || {};
    return { ...currentUser, ...safeUpdates };
  },

  clearUserCache(previousUserId = null) {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const USER_SCOPED_KEYS = [
      LEGACY_AUTH_KEY,
      'techvault_cart_v1',
      'techvault_wishlist_v1',
      'techvault_recent_v1',
      'techvault_orders_v1',
      'techvault_customers_v1',
      'techvault_resellers_v1',
      'techvault_reseller_txns_v1',
      'techvault_payments_v1',
      'techvault_refunds_v1',
      'techvault_complaints_v1',
      'techvault_notifications_v1',
      'techvault_activity_logs_v1',
      'techvault_login_history_v1',
    ];
    if (previousUserId) {
      USER_SCOPED_KEYS.push(
        `techvault_cart_u_${previousUserId}`,
        `techvault_wishlist_u_${previousUserId}`,
        `techvault_recent_u_${previousUserId}`
      );
    }
    for (const key of USER_SCOPED_KEYS) {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // Ignore storage errors in restricted iframes
      }
    }
  },

  async logout(previousUserId = null) {
    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      try {
        await supabase.auth.signOut();
      } catch {
        // Continue clearing local session cache even if remote sign out fails
      }
    }
    this.clearUserCache(previousUserId);
  },

  getDemoAccounts() {
    return [];
  },
};
