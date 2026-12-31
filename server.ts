import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'node:path';
import cors from 'cors';
import { initializeSeedData, isServerlessEnv, getStorageMode } from './server/dataStore.js';
import { getDocumentStorageMode } from './server/documentStorage.js';
import { getFacebookImportStatus } from './server/mediaImporter.js';
import authRoutes from './server/routes/auth.routes.js';
import publicRoutes from './server/routes/public.routes.js';
import announcementsRoutes from './server/routes/announcements.routes.js';
import adminRoutes from './server/routes/admin.routes.js';
import adminAnnouncementsRoutes from './server/routes/adminAnnouncements.routes.js';

const isServerless = isServerlessEnv();

// Only initialize local JSON seed files outside serverless/Blob environments
if (!isServerless) {
  initializeSeedData().catch((err) => console.error('Seed error:', err));
}

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

const allowedOrigins = new Set(
  [
    process.env.APP_URL?.trim(),
    'https://jcsmayar.vercel.app',
    'https://jcs-repo-2026.vercel.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
  ].filter((o): o is string => Boolean(o))
);

// Middlewares
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin || allowedOrigins.has(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    }
  })
);
app.use(express.json({ limit: '12mb' }));
app.use(express.urlencoded({ extended: true, limit: '12mb' }));

// Return clean JSON error on malformed or oversized JSON bodies
app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
  if (err && typeof err === 'object') {
    const e = err as { type?: string; status?: number };
    if (e.type === 'entity.too.large' || e.status === 413) {
      return res.status(413).json({ success: false, message: 'Request payload is too large.' });
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ success: false, message: 'Invalid JSON request body.' });
    }
  }
  return next(err);
});

// Healthcheck (never exposes secrets)
app.get('/api/health', async (_req: Request, res: Response) => {
  res.set('Cache-Control', 'no-store');
  const facebookImport = await getFacebookImportStatus();
  res.json({
    success: true,
    status: 'ok',
    college: 'Jamal College of Sciences, Mayar',
    storage: getStorageMode(),
    documentStorage: getDocumentStorageMode(),
    facebookImport
  });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api', announcementsRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin', adminAnnouncementsRoutes);

// JSON 404 handler for unmatched API routes
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ success: false, message: 'API route not found' });
});

// Vite development middleware vs production static serving (local/VPS only)
async function setupViteOrStatic() {
  if (isServerless) {
    return;
  }

  if (process.env.NODE_ENV !== 'production') {
    // Dynamic import so dev-only 'vite' package is never loaded on Vercel serverless
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    const adsTxtPath = path.join(distPath, 'ads.txt');

    app.get('/ads.txt', (_req: Request, res: Response) => {
      res.type('text/plain; charset=utf-8');
      res.sendFile(adsTxtPath, (err) => {
        if (err) {
          res.status(404).send('Not found');
        }
      });
    });

    app.use(express.static(distPath));

    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

// Express JSON error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('Unhandled server error:', err instanceof Error ? err.message : 'Unknown error');
  if (res.headersSent) return;
  res.status(500).json({ success: false, message: 'Internal server error.' });
});

if (!isServerless) {
  setupViteOrStatic().catch((err) => console.error('Vite/Static setup error:', err));

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`Jamal College of Sciences, Mayar Server Running!`);
    console.log(`Host: http://0.0.0.0:${PORT} (storage: ${getStorageMode()})`);
    console.log(`====================================================`);
  });
}

export default app;
