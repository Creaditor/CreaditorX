/**
 * Local testing only: creates an embed token the same way the Creaditor API does.
 * Usage: node scripts/mint-dev-token.mjs [allowedOrigin] [ttlSeconds]
 * Reads EMBED_TOKEN_SECRET from .env. Production tokens always come from the Creaditor API.
 */
import { randomUUID } from 'node:crypto';
import { SignJWT } from 'jose';

try {
  process.loadEnvFile('.env');
} catch {}

const secret = process.env.EMBED_TOKEN_SECRET;

if (!secret) {
  console.error('Set EMBED_TOKEN_SECRET in .env first');
  process.exit(1);
}

const origin = process.argv[2] ?? 'http://localhost:4000';
const ttl = Number(process.argv[3] ?? 3600);

const token = await new SignJWT({ domain_id: 'dev-domain', allowed_origins: [origin] })
  .setProtectedHeader({ alg: 'HS256' })
  .setIssuer('cdtr-studio')
  .setAudience('cdtr-embed')
  .setSubject('dev-user')
  .setJti(randomUUID())
  .setIssuedAt()
  .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
  .sign(new TextEncoder().encode(secret));

console.log(token);
