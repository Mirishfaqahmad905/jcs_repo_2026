import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import cors from 'cors';
import { initializeSeedData, isServerlessEnv } from './server/dataStore.js';
import authRoutes from './server/routes/auth.routes.js';
import publicRoutes from './server/routes/public.routes.js';
import adminRoutes from './server/routes/admin.routes.js';

const isServerless = isServerlessEnv();

// Only initialize local JSON seed files outside serverless environments
if (!isServerless) {
  initializeSeedData().catch((err) => console.error('Seed error:', err));
}

const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;

// Middlewares
app.use(cors());
app.use(express.json({ limit: '20mb' }));
app.use(express.urlencoded({ extended: true, limit: '20mb' }));

// Healthcheck
app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ status: 'ok', college: 'Jamal College of Sciences, Mayar' });
});

// API Routes
app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);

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
  console.error('Unhandled server error:', err);
  if (res.headersSent) return;
  res.status(500).json({ success: false, message: 'Internal server error' });
});

if (!isServerless) {
  setupViteOrStatic().catch((err) => console.error('Vite/Static setup error:', err));

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`====================================================`);
    console.log(`Jamal College of Sciences, Mayar Server Running!`);
    console.log(`Host: http://0.0.0.0:${PORT}`);
    console.log(`====================================================`);
  });
}

export default app;
