import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Resolve an active delivery_zone_id server-side from public.delivery_zones.
 * Honors explicit zoneId if valid, otherwise matches deliveryMethod label against
 * active zones without hardcoding shipping fees.
 */
export async function resolveDeliveryZoneId(
  client: SupabaseClient,
  requestedZoneId?: string,
  deliveryMethod?: string
): Promise<string | null> {
  const { data: zones, error } = await client
    .from('delivery_zones')
    .select('id, name, is_active')
    .eq('is_active', true);

  if (error || !Array.isArray(zones) || zones.length === 0) {
    return requestedZoneId?.trim() || null;
  }

  if (requestedZoneId && requestedZoneId.trim()) {
    const exact = zones.find((z) => String(z.id).toLowerCase() === requestedZoneId.trim().toLowerCase());
    if (exact) return exact.id;
  }

  const label = String(deliveryMethod || '').trim().toLowerCase();
  if (label) {
    const exactName = zones.find((z) => String(z.name || '').trim().toLowerCase() === label);
    if (exactName) return exactName.id;

    if (label.includes('sub')) {
      const sub = zones.find((z) => String(z.id).toLowerCase().includes('sub') || String(z.name || '').toLowerCase().includes('sub'));
      if (sub) return sub.id;
    } else if (label.includes('outside') || label.includes('nationwide') || label.includes('district')) {
      const out = zones.find((z) => String(z.id).toLowerCase().includes('outside') || String(z.name || '').toLowerCase().includes('outside'));
      if (out) return out.id;
    } else if (label.includes('dhaka') || label.includes('express') || label.includes('same day')) {
      const dhaka = zones.find((z) => String(z.id).toLowerCase().includes('dhaka') || String(z.name || '').toLowerCase().includes('dhaka'));
      if (dhaka) return dhaka.id;
    }
  }

  return zones[0].id;
}
