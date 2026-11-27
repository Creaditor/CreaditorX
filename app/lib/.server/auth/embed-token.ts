import { env } from 'node:process';
import { errors, jwtVerify } from 'jose';

/**
 * CreaditorX has no login of its own. Users arrive from a Creaditor partner product
 * (SendMsg, ...) that already knows who they are. That product's server asks the
 * Creaditor API (POST /v1/cdtrEmbedToken) for a short-lived embed token and hands it
 * to CreaditorX in the browser. The same token already powers cdtr-studio, so every
 * product shares one set of users.
 *
 * Token format (minted in Creaditor/api src/services/cdtrEmbedToken.service.js):
 *   HS256, iss "cdtr-studio", aud "cdtr-embed", sub = Creaditor user _id,
 *   domain_id = the partner domain, allowed_origins = sites allowed to use it.
 */

const ISSUER = 'cdtr-studio';
const AUDIENCE = 'cdtr-embed';

export interface EmbedUser {
  /** Creaditor user id (Mongo _id) */
  userId: string;

  /** Creaditor partner domain id, for example SendMsg */
  domainId: string;

  /** Websites this token may be used from; empty means not restricted by the issuer */
  allowedOrigins: string[];

  /** Unix seconds */
  expiresAt: number;
}

export class EmbedAuthError extends Error {
  constructor(
    message: string,
    readonly status: 401 | 403 | 503 = 401,
  ) {
    super(message);
  }
}

function getSecret() {
  const secret = env.EMBED_TOKEN_SECRET;

  if (!secret) {
    // fail closed: never serve AI requests without being able to check who is asking
    throw new EmbedAuthError('Embed login is not configured on this server (EMBED_TOKEN_SECRET)', 503);
  }

  return new TextEncoder().encode(secret);
}

export async function verifyEmbedToken(token: string): Promise<EmbedUser> {
  try {
    const { payload } = await jwtVerify(token, getSecret(), {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: AUDIENCE,
      requiredClaims: ['sub', 'exp'],
    });

    const domainId = typeof payload.domain_id === 'string' ? payload.domain_id : '';

    if (!payload.sub || !domainId) {
      throw new EmbedAuthError('Token is missing the user or domain');
    }

    const allowedOrigins = Array.isArray(payload.allowed_origins)
      ? payload.allowed_origins.filter((origin): origin is string => typeof origin === 'string')
      : [];

    return { userId: payload.sub, domainId, allowedOrigins, expiresAt: payload.exp! };
  } catch (error) {
    if (error instanceof EmbedAuthError) {
      throw error;
    }

    if (error instanceof errors.JWTExpired) {
      throw new EmbedAuthError('Token expired');
    }

    throw new EmbedAuthError('Invalid token');
  }
}

function normalizeOrigin(origin: string) {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}

/**
 * Reads the embed token from the request and returns the user it belongs to.
 * Throws a JSON Response (401/403/503) so route actions can simply `await` it.
 */
export async function requireEmbedUser(request: Request): Promise<EmbedUser> {
  try {
    const header = request.headers.get('Authorization') ?? '';
    const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';

    if (!token) {
      throw new EmbedAuthError('Not signed in');
    }

    const user = await verifyEmbedToken(token);

    /**
     * The page hosting CreaditorX tells us which site it is embedded in (the browser
     * verified that origin when the token was delivered). Reject tokens used elsewhere.
     */
    if (user.allowedOrigins.length > 0) {
      const embedOrigin = normalizeOrigin(request.headers.get('X-Embed-Origin') ?? '');
      const allowed = user.allowedOrigins.map(normalizeOrigin);

      if (!embedOrigin || !allowed.includes(embedOrigin)) {
        throw new EmbedAuthError('This token cannot be used from this site', 403);
      }
    }

    return user;
  } catch (error) {
    if (error instanceof EmbedAuthError) {
      throw Response.json({ error: error.message }, { status: error.status });
    }

    throw error;
  }
}
