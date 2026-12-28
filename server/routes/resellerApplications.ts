import { Router } from 'express';
import { requireAuth, type AuthContext } from '../auth.ts';
import { isSchemaMissingError } from '../supabase.ts';

export const resellerApplicationsRouter = Router();

resellerApplicationsRouter.use(requireAuth, (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.setHeader('Pragma', 'no-cache');
  next();
});

function mapApplication(row: Record<string, unknown>) {
  return {
    id: row.id,
    userId: row.user_id,
    fullName: String(row.full_name || ''),
    businessName: String(row.business_name || ''),
    email: String(row.email || ''),
    phone: String(row.phone || ''),
    division: String(row.division || ''),
    city: String(row.city || ''),
    address: String(row.address || ''),
    status: String(row.application_status || 'pending'),
    adminNote: String(row.admin_note || ''),
    reviewedBy: row.reviewed_by || null,
    reviewedAt: row.reviewed_at || null,
    createdAt: String(row.created_at || ''),
    updatedAt: String(row.updated_at || ''),
  };
}

function pickFirst(...values: unknown[]): string {
  for (const val of values) {
    if (typeof val === 'string' && val.trim().length > 0) {
      return val.trim();
    }
  }
  return '';
}

/**
 * Loads the authenticated user's real registered profile data from:
 * - public.profiles (strictly scoped to auth.uid())
 * - public.reseller_profiles (if any)
 * - public.reseller_applications (latest row for this user)
 * - Supabase Auth user_metadata & email
 * Never accepts user_id or email from the frontend. Never exposes secrets/passwords.
 */
async function loadAuthenticatedPrefill(auth: AuthContext) {
  let profileRow: Record<string, unknown> | null = null;
  let resellerRow: Record<string, unknown> | null = null;
  let applications: ReturnType<typeof mapApplication>[] = [];
  let schemaReady = true;
  let schemaError = '';

  const [profileRes, resellerRes, appsRes] = await Promise.all([
    auth.client.from('profiles').select('*').eq('id', auth.userId).maybeSingle(),
    auth.client.from('reseller_profiles').select('*').eq('user_id', auth.userId).maybeSingle(),
    auth.client
      .from('reseller_applications')
      .select('*')
      .eq('user_id', auth.userId)
      .order('created_at', { ascending: false }),
  ]);

  let profilesMissing = false;
  let appsMissing = false;

  if (profileRes.error) {
    if (isSchemaMissingError(profileRes.error)) {
      profilesMissing = true;
      schemaReady = false;
    }
  } else {
    profileRow = (profileRes.data as Record<string, unknown> | null) || null;
  }

  if (!resellerRes.error) {
    resellerRow = (resellerRes.data as Record<string, unknown> | null) || null;
  }

  if (appsRes.error) {
    if (isSchemaMissingError(appsRes.error)) {
      appsMissing = true;
      schemaReady = false;
    }
  } else {
    applications = (appsRes.data || []).map((r) => mapApplication(r as Record<string, unknown>));
  }

  if (profilesMissing) {
    schemaError =
      'Core database tables (migrations 001–008) are not migrated yet. Run supabase/migrations/001 through 008 in order in Supabase SQL Editor.';
  } else if (appsMissing) {
    schemaError =
      'Reseller applications table not migrated yet. Run supabase/migrations/008_cart_isolation_and_reseller_applications.sql in Supabase SQL Editor.';
  }

  const latestApp = applications[0] || null;
  const meta = auth.userMetadata;

  // Fallback to default saved address line if profiles.address is empty
  let savedAddrLine = '';
  let savedAddrCity = '';
  const savedAddresses = profileRow?.saved_addresses;
  if (Array.isArray(savedAddresses) && savedAddresses.length > 0) {
    const def = (savedAddresses.find((a) => a && typeof a === 'object' && a.isDefault) ||
      savedAddresses[0]) as Record<string, unknown>;
    savedAddrLine = pickFirst(def?.line1, def?.address);
    savedAddrCity = pickFirst(def?.city);
  }

  const email = pickFirst(auth.email, profileRow?.email, latestApp?.email);
  const fullName = pickFirst(profileRow?.full_name, meta.fullName, latestApp?.fullName, email.split('@')[0]);
  const businessName = pickFirst(
    profileRow?.business_name,
    resellerRow?.business_name,
    meta.businessName,
    latestApp?.businessName
  );
  const phone = pickFirst(profileRow?.phone, resellerRow?.phone, meta.phone, latestApp?.phone);
  const division = pickFirst(profileRow?.division, meta.division, latestApp?.division);
  const city = pickFirst(profileRow?.city, resellerRow?.city, meta.city, savedAddrCity, latestApp?.city);
  const address = pickFirst(profileRow?.address, meta.address, savedAddrLine, latestApp?.address);

  const missingFields: string[] = [];
  if (!fullName) missingFields.push('fullName');
  if (!businessName) missingFields.push('businessName');
  if (!phone) missingFields.push('phone');
  if (!division) missingFields.push('division');
  if (!city) missingFields.push('city');
  if (!email) missingFields.push('email');
  if (!address) missingFields.push('address');

  return {
    schemaReady,
    schemaError,
    prefill: {
      fullName,
      businessName,
      phone,
      division,
      city,
      email,
      address,
      missingFields,
      source: {
        hasProfileRow: Boolean(profileRow),
        hasResellerRow: Boolean(resellerRow),
        hasAuthMetadata: Boolean(
          meta.fullName || meta.businessName || meta.phone || meta.division || meta.city || meta.address
        ),
      },
    },
    latest: latestApp,
    applications,
  };
}

// GET /api/reseller-applications/prefill — returns authenticated user's registered data & status
resellerApplicationsRouter.get('/prefill', async (req, res) => {
  const auth = req.auth!;
  const result = await loadAuthenticatedPrefill(auth);
  return res.json({
    ok: true,
    ...result,
  });
});

// GET /api/reseller-applications/mine — strictly authenticated user's own applications
resellerApplicationsRouter.get('/mine', async (req, res) => {
  const auth = req.auth!;
  const { data, error } = await auth.client
    .from('reseller_applications')
    .select('*')
    .eq('user_id', auth.userId)
    .order('created_at', { ascending: false });

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 500).json({
      ok: false,
      error: isSchemaMissingError(error)
        ? 'Reseller applications table not migrated yet. Run migration 008.'
        : 'Failed to load reseller application status.',
    });
  }

  const list = (data || []).map((r) => mapApplication(r as Record<string, unknown>));
  return res.json({
    ok: true,
    latest: list[0] || null,
    applications: list,
  });
});

// POST /api/reseller-applications — creates a pending reseller application strictly from
// the authenticated user's stored Supabase account & profile data (no re-entry required,
// never trusts user_id, email, role, or status from the request body).
resellerApplicationsRouter.post('/', async (req, res) => {
  const auth = req.auth!;
  if (auth.role === 'admin') {
    return res.status(400).json({
      ok: false,
      error: 'Administrator accounts cannot submit reseller applications.',
    });
  }
  if (auth.role === 'reseller' && (auth.resellerStatus === 'Active' || auth.resellerStatus === 'Verified')) {
    return res.status(409).json({
      ok: false,
      error: 'Your account is already an approved reseller.',
    });
  }

  const state = await loadAuthenticatedPrefill(auth);
  if (!state.schemaReady) {
    return res.status(503).json({
      ok: false,
      error:
        state.schemaError ||
        'Reseller applications table not migrated yet. Run migration 008 in Supabase SQL Editor.',
    });
  }

  // Prevent duplicate active pending applications
  if (state.latest && state.latest.status === 'pending') {
    return res.status(409).json({
      ok: false,
      error: 'You already have a pending reseller application under review.',
      application: state.latest,
    });
  }

  const { prefill } = state;
  // Require core identity fields to exist on the authenticated account
  if (!prefill.fullName || !prefill.phone || !prefill.email) {
    return res.status(400).json({
      ok: false,
      error:
        'Your account profile is missing required contact details (Full Name, Phone, or Email). Please update your profile first.',
      missingFields: prefill.missingFields,
    });
  }

  const { data, error } = await auth.client
    .from('reseller_applications')
    .insert({
      user_id: auth.userId,
      full_name: prefill.fullName.slice(0, 120),
      business_name: (prefill.businessName || `${prefill.fullName} Tech`).slice(0, 150),
      email: auth.email,
      phone: prefill.phone.slice(0, 40),
      division: prefill.division.slice(0, 80),
      city: (prefill.city || 'Dhaka').slice(0, 80),
      address: prefill.address.slice(0, 400),
      application_status: 'pending',
    })
    .select('*')
    .single();

  if (error) {
    return res.status(isSchemaMissingError(error) ? 503 : 400).json({
      ok: false,
      error:
        error.code === '23505'
          ? 'You already have a pending reseller application under review.'
          : isSchemaMissingError(error)
          ? 'Reseller applications table not migrated yet. Run migration 008 in Supabase SQL Editor.'
          : error.message || 'Could not submit reseller application.',
    });
  }

  return res.status(201).json({
    ok: true,
    application: mapApplication(data as Record<string, unknown>),
  });
});
