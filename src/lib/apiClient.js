import { getSupabaseBrowserClient } from './supabase/client.js';

/**
 * Authenticated fetch wrapper for TechVault Node.js backend routes (/api/*).
 * Attaches Supabase access token via Authorization: Bearer header automatically.
 */
export async function apiRequest(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  const supabase = getSupabaseBrowserClient();
  if (supabase) {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data?.session?.access_token;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    } catch {
      // Proceed unauthenticated if session lookup fails
    }
  }

  const response = await fetch(path, {
    cache: 'no-store',
    ...options,
    headers,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  });

  let json = null;
  try {
    json = await response.json();
  } catch {
    json = null;
  }

  if (!response.ok) {
    const err = new Error(json?.error || `Request failed (${response.status})`);
    err.status = response.status;
    err.data = json;
    throw err;
  }

  return json;
}

export const apiClient = {
  get: (path) => apiRequest(path, { method: 'GET' }),
  post: (path, body) => apiRequest(path, { method: 'POST', body }),
  put: (path, body) => apiRequest(path, { method: 'PUT', body }),
  patch: (path, body) => apiRequest(path, { method: 'PATCH', body }),
  delete: (path) => apiRequest(path, { method: 'DELETE' }),
};
