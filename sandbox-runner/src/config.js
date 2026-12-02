import { resolve } from 'node:path';

const MINUTE = 60 * 1000;

function number(value, fallback) {
  const parsed = Number(value);

  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

/**
 * Reads the runner settings from the environment. See README.md for what each one means.
 */
export function loadConfig(env = process.env) {
  const port = number(env.PORT, 4100);
  const driver = env.SANDBOX_DRIVER || 'process';

  if (!env.SANDBOX_TICKET_SECRET) {
    throw new Error('SANDBOX_TICKET_SECRET is required (same value as in CreaditorX)');
  }

  if (driver !== 'process') {
    throw new Error(`Unknown SANDBOX_DRIVER "${driver}". Only "process" exists so far.`);
  }

  if (driver === 'process' && env.NODE_ENV === 'production') {
    // the process driver has no isolation at all: project code runs as the runner's own user
    throw new Error('SANDBOX_DRIVER=process is for development only and refuses to run in production');
  }

  return {
    port,
    driver,
    ticketSecret: env.SANDBOX_TICKET_SECRET,
    dataDir: resolve(env.SANDBOX_DATA_DIR || './data'),

    // previews are served on <id>-<port>.<previewDomain>
    previewDomain: (env.SANDBOX_PREVIEW_DOMAIN || `localhost:${port}`).toLowerCase(),
    previewScheme: env.SANDBOX_PREVIEW_SCHEME || 'http',

    // websites allowed to open the control connection; empty means any (tickets still required)
    allowedOrigins: (env.SANDBOX_ALLOWED_ORIGINS || '')
      .split(',')
      .map((origin) => origin.trim().replace(/\/+$/, '').toLowerCase())
      .filter(Boolean),

    idleMs: number(env.SANDBOX_IDLE_MINUTES, 15) * MINUTE,
    maxSandboxes: number(env.SANDBOX_MAX_RUNNING, 20),
    retentionDays: number(env.SANDBOX_RETENTION_DAYS, 14),
    shell: env.SANDBOX_SHELL || (process.platform === 'win32' ? env.ComSpec || 'cmd.exe' : 'bash'),
  };
}
