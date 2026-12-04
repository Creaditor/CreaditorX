/**
 * Messages exchanged (window.postMessage) between CreaditorX running in an iframe
 * and the partner page that embeds it (see public/embed.js).
 */
export const EMBED_MESSAGE = {
  /** iframe -> parent: CreaditorX loaded and needs a token */
  READY: 'creaditorx:ready',

  /** iframe -> parent: token is about to expire or was rejected, send a new one */
  TOKEN_REQUEST: 'creaditorx:token-request',

  /** parent -> iframe: here is a token */
  TOKEN: 'creaditorx:token',

  /** parent -> iframe: the partner could not produce a token (user signed out, ...) */
  TOKEN_ERROR: 'creaditorx:token-error',
} as const;

export interface EmbedTokenClaims {
  sub: string;
  domain_id: string;
  exp: number;
  allowed_origins?: string[];
}

/**
 * Reads the token payload WITHOUT checking the signature. Only used in the browser to
 * know when it expires and which sites may use it; the server does the real check.
 */
export function readTokenClaims(token: string): EmbedTokenClaims | null {
  try {
    const payload = token.split('.')[1];

    if (!payload) {
      return null;
    }

    const json = atob(payload.replace(/-/g, '+').replace(/_/g, '/'));
    const claims = JSON.parse(json) as Partial<EmbedTokenClaims>;

    if (typeof claims.sub !== 'string' || typeof claims.exp !== 'number') {
      return null;
    }

    return claims as EmbedTokenClaims;
  } catch {
    return null;
  }
}

/**
 * How the partner wants CreaditorX to look inside its product: its own logo instead of
 * ours, or no logo at all. Set by the partner page in
 * `CreaditorX.mount({ logo, logoDark, brandName })`; `logo: false` means no logo.
 */
export interface EmbedBrand {
  /** show no logo at all, for a partner page that already carries its own */
  hidden?: boolean;

  /** address of the logo image */
  logo?: string;

  /** a version of the logo for dark backgrounds; `logo` is used when missing */
  logoDark?: string;

  /** the partner product's name, read out by screen readers */
  name?: string;
}

const MAX_LOGO_URL_LENGTH = 2000;
const MAX_BRAND_NAME_LENGTH = 60;

function readLogoUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_LOGO_URL_LENGTH) {
    return undefined;
  }

  try {
    const url = new URL(value);

    // only real web addresses: never javascript:, data: or anything else
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Checks the branding sent by the partner page. Returns undefined when it asks for
 * nothing usable, in which case CreaditorX shows its own logo.
 */
export function readBrand(value: unknown): EmbedBrand | undefined {
  if (!value || typeof value !== 'object') {
    return undefined;
  }

  const { logo, logoDark, name } = value as Record<string, unknown>;

  if (logo === false) {
    return { hidden: true };
  }

  const logoUrl = readLogoUrl(logo);

  if (!logoUrl) {
    return undefined;
  }

  return {
    logo: logoUrl,
    logoDark: readLogoUrl(logoDark),
    name: typeof name === 'string' ? name.trim().slice(0, MAX_BRAND_NAME_LENGTH) || undefined : undefined,
  };
}

export function normalizeOrigin(origin: string) {
  return origin.trim().replace(/\/+$/, '').toLowerCase();
}
