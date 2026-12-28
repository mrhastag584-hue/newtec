/**
 * Resolves local `/src/assets/images/*` paths to Vite-bundled asset URLs so
 * studio category and banner images load reliably in both dev and production builds.
 * External URLs, data URIs, and Supabase Storage URLs pass through unchanged.
 */
const BUNDLED_IMAGES = import.meta.glob('/src/assets/images/*.{jpg,jpeg,png,webp}', {
  eager: true,
  import: 'default',
});

export function resolveBundledAsset(path) {
  if (!path || typeof path !== 'string') return '';
  const trimmed = path.trim();
  if (!trimmed) return '';
  if (BUNDLED_IMAGES[trimmed]) {
    return BUNDLED_IMAGES[trimmed];
  }
  return trimmed;
}
