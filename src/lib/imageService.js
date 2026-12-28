/**
 * Reusable image service abstraction prepared for future Cloudinary integration.
 * Keeps existing local/public asset URLs working unchanged while providing a single
 * swap point when Cloudinary credentials are configured.
 */

const CLOUDINARY_CLOUD_NAME = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME || '';

export const imageService = {
  isCloudinaryReady() {
    return Boolean(CLOUDINARY_CLOUD_NAME);
  },

  /**
   * Resolves a product/banner image URL.
   * Passes local assets and full URLs through cleanly; applies Cloudinary transforms
   * only when a Cloudinary public ID is explicitly supplied and configured.
   */
  resolveUrl(source, { width, height, quality = 'auto', format = 'auto' } = {}) {
    if (!source) return '';
    if (
      source.startsWith('/') ||
      source.startsWith('http://') ||
      source.startsWith('https://') ||
      source.startsWith('data:')
    ) {
      return source;
    }

    if (CLOUDINARY_CLOUD_NAME) {
      const transforms = [`f_${format}`, `q_${quality}`];
      if (width) transforms.push(`w_${width}`);
      if (height) transforms.push(`h_${height}`, 'c_limit');
      return `https://res.cloudinary.com/${encodeURIComponent(CLOUDINARY_CLOUD_NAME)}/image/upload/${transforms.join(',')}/${source}`;
    }

    return source;
  },

  /**
   * Future placeholder for signed server-side Cloudinary uploads.
   * Never expose CLOUDINARY_API_SECRET in browser code.
   */
  async uploadImage() {
    throw new Error(
      'Cloudinary upload endpoint is not enabled yet. Configure server-side Cloudinary environment variables to activate image uploads.'
    );
  },
};
