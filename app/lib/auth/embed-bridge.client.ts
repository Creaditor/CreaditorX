import { EMBED_MESSAGE, normalizeOrigin, readTokenClaims } from './embed-protocol';
import { authStore } from '~/lib/stores/auth';
import { createScopedLogger } from '~/utils/logger';

const logger = createScopedLogger('EmbedAuth');

/** ask for a fresh token this long before the current one expires */
const REFRESH_BEFORE_EXPIRY_MS = 2 * 60 * 1000;

/** how long to wait for the partner page to answer before giving up */
const CONNECT_TIMEOUT_MS = 15 * 1000;

let started = false;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
let pendingRefresh: Promise<string | undefined> | undefined;
let resolvePending: ((token: string | undefined) => void) | undefined;

function isEmbedded() {
  try {
    return window.self !== window.top;
  } catch {
    // cross-origin parent: we are definitely in an iframe
    return true;
  }
}

function postToParent(type: string, data: Record<string, unknown> = {}) {
  const { embedOrigin } = authStore.get();

  /**
   * Before the first token we do not know the parent's origin yet. These messages carry
   * no secrets, so '*' is safe; once known, we only talk to the verified origin.
   */
  window.parent.postMessage({ type, ...data }, embedOrigin ?? '*');
}

function scheduleRefresh(expiresAt: number) {
  clearTimeout(refreshTimer);

  const delay = Math.max(expiresAt * 1000 - Date.now() - REFRESH_BEFORE_EXPIRY_MS, 5_000);

  refreshTimer = setTimeout(() => {
    void requestFreshToken();
  }, delay);
}

function settlePending(token: string | undefined) {
  resolvePending?.(token);
  resolvePending = undefined;
  pendingRefresh = undefined;
}

function handleMessage(event: MessageEvent) {
  // only the page that embeds us may hand us a token
  if (event.source !== window.parent || !event.data || typeof event.data !== 'object') {
    return;
  }

  const { type } = event.data as { type?: string };

  if (type === EMBED_MESSAGE.TOKEN) {
    const token = (event.data as { token?: unknown }).token;
    const claims = typeof token === 'string' ? readTokenClaims(token) : null;

    if (typeof token !== 'string' || !claims) {
      logger.warn('Ignoring malformed token');
      return;
    }

    const origin = normalizeOrigin(event.origin);
    const allowed = (claims.allowed_origins ?? []).map(normalizeOrigin);

    // the browser guarantees event.origin, so a token leaked to another site is useless there
    if (allowed.length > 0 && !allowed.includes(origin)) {
      logger.warn(`Token is not allowed on ${origin}`);
      authStore.set({ status: 'error', error: 'This site is not allowed to open CreaditorX.' });
      settlePending(undefined);

      return;
    }

    authStore.set({
      status: 'ready',
      token,
      embedOrigin: origin,
      userId: claims.sub,
      expiresAt: claims.exp,
    });

    scheduleRefresh(claims.exp);
    settlePending(token);

    return;
  }

  if (type === EMBED_MESSAGE.TOKEN_ERROR) {
    const message = (event.data as { message?: unknown }).message;

    authStore.set({
      status: 'error',
      error: typeof message === 'string' && message ? message : 'We could not sign you in.',
    });
    settlePending(undefined);
  }
}

/**
 * Asks the partner page for a new token. Concurrent callers share one request.
 * Resolves with the new token, or undefined if none arrives in time.
 */
export function requestFreshToken(): Promise<string | undefined> {
  if (pendingRefresh) {
    return pendingRefresh;
  }

  pendingRefresh = new Promise((resolve) => {
    resolvePending = resolve;

    setTimeout(() => {
      // only time out this request, not a newer one started after it finished
      if (resolvePending === resolve) {
        settlePending(undefined);
      }
    }, CONNECT_TIMEOUT_MS);
  });

  postToParent(EMBED_MESSAGE.TOKEN_REQUEST, { forceRefresh: true });

  return pendingRefresh;
}

/** Starts listening for tokens from the embedding page. Safe to call more than once. */
export function startEmbedBridge() {
  if (started) {
    return;
  }

  started = true;

  if (!isEmbedded()) {
    authStore.set({ status: 'standalone' });
    return;
  }

  window.addEventListener('message', handleMessage);

  pendingRefresh = new Promise((resolve) => {
    resolvePending = resolve;
  });

  setTimeout(() => {
    if (authStore.get().status === 'connecting') {
      authStore.set({ status: 'error', error: 'We could not connect to your account. Please reload the page.' });
      settlePending(undefined);
    }
  }, CONNECT_TIMEOUT_MS);

  postToParent(EMBED_MESSAGE.READY);
}
