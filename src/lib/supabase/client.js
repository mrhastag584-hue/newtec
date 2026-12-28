import { createClient } from '@supabase/supabase-js';

const supabaseUrl =
  import.meta.env.NEXT_PUBLIC_SUPABASE_URL ||
  import.meta.env.VITE_SUPABASE_URL ||
  '';

const supabasePublishableKey =
  import.meta.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  '';

let browserClient = null;

export function isSupabaseBrowserConfigured() {
  return Boolean(supabaseUrl && supabasePublishableKey);
}

/**
 * Returns a singleton Supabase browser client configured strictly with the public
 * publishable key (safe with PostgreSQL RLS enabled). Never pass a service role key here.
 */
export function getSupabaseBrowserClient() {
  if (!isSupabaseBrowserConfigured()) return null;
  if (!browserClient) {
    browserClient = createClient(supabaseUrl, supabasePublishableKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  }
  return browserClient;
}
