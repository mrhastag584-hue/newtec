import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { serverEnv } from './server/env.ts';
import { publicRouter } from './server/routes/public.ts';
import { ordersRouter } from './server/routes/orders.ts';
import { profileRouter } from './server/routes/profile.ts';
import { cartRouter } from './server/routes/cart.ts';
import { wishlistRouter } from './server/routes/wishlist.ts';
import { resellerApplicationsRouter } from './server/routes/resellerApplications.ts';
import { resellerRouter } from './server/routes/reseller.ts';
import { adminRouter } from './server/routes/admin.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Baseline security headers (no wildcard CORS on authenticated APIs)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-XSS-Protection', '0');
    next();
  });

  // Allow base64 image uploads (up to 5 MB raw -> ~7 MB encoded) strictly on upload routes
  app.use('/api/admin/uploads', express.json({ limit: '8mb' }));
  app.use('/api/profile/media', express.json({ limit: '8mb' }));
  app.use(express.json({ limit: '1mb' }));

  // Never allow shared/browser caching on authenticated user-specific APIs
  app.use(['/api/profile', '/api/cart', '/api/wishlist', '/api/reseller-applications', '/api/reseller', '/api/admin'], (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });

  // Mount Node.js backend API routes
  app.use('/api', publicRouter);
  app.use('/api', ordersRouter);
  app.use('/api/profile', profileRouter);
  app.use('/api/cart', cartRouter);
  app.use('/api/wishlist', wishlistRouter);
  app.use('/api/reseller-applications', resellerApplicationsRouter);
  app.use('/api/reseller', resellerRouter);
  app.use('/api/admin', adminRouter);

  // Catch unknown /api routes cleanly
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API route not found.' });
  });

  if (!serverEnv.isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(serverEnv.port, '0.0.0.0', () => {
    console.log(`TechVault server listening on http://localhost:${serverEnv.port} (${serverEnv.nodeEnv})`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TechVault server:', err);
  process.exit(1);
});
