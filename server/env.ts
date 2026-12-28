import dotenv from 'dotenv';

// Load .env.local first (if present), then .env
dotenv.config({ path: '.env.local' });
dotenv.config();

export const serverEnv = {
  port: Number(process.env.PORT) || 3000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd: process.env.NODE_ENV === 'production',
  supabaseUrl:
    process.env.SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    '',
  supabasePublishableKey:
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    '',
  // Server-only optional secret key for privileged bootstrap/maintenance scripts
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  cloudinaryCloudName: process.env.CLOUDINARY_CLOUD_NAME || '',
  cloudinaryApiKey: process.env.CLOUDINARY_API_KEY || '',
  cloudinaryApiSecret: process.env.CLOUDINARY_API_SECRET || '',
  appUrl: process.env.APP_URL || '',
};

export function hasSupabaseConfig(): boolean {
  return Boolean(serverEnv.supabaseUrl && serverEnv.supabasePublishableKey);
}

export function hasCloudinaryConfig(): boolean {
  return Boolean(
    serverEnv.cloudinaryCloudName &&
    serverEnv.cloudinaryApiKey &&
    serverEnv.cloudinaryApiSecret
  );
}
