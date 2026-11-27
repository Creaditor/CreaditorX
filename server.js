/**
 * Production server: serves the built app with Express so CreaditorX runs on any
 * machine or container we own (replaces the old Cloudflare Pages deployment).
 */
import { createRequestHandler } from '@remix-run/express';
import compression from 'compression';
import express from 'express';

// load .env when present. Real deployments should pass variables in the environment
try {
  process.loadEnvFile('.env');
} catch {
  // no .env file, rely on the process environment
}

process.env.NODE_ENV ??= 'production';

const port = Number(process.env.PORT || 3000);
const build = await import('./build/server/index.js');

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', true);
app.use(compression());

// fingerprinted build assets never change, so they can be cached forever
app.use('/assets', express.static('build/client/assets', { immutable: true, maxAge: '1y' }));
app.use(express.static('build/client', { maxAge: '1h' }));

app.get('/healthz', (_req, res) => {
  res.json({ ok: true });
});

app.all('*', createRequestHandler({ build, mode: process.env.NODE_ENV }));

app.listen(port, () => {
  console.log(`CreaditorX listening on http://localhost:${port}`);
});
