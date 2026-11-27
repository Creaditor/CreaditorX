import { requestFreshToken } from './embed-bridge.client';
import { authStore } from '~/lib/stores/auth';

function withAuthHeaders(init: RequestInit | undefined, token: string | undefined) {
  const headers = new Headers(init?.headers);
  const { embedOrigin } = authStore.get();

  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  if (embedOrigin) {
    headers.set('X-Embed-Origin', embedOrigin);
  }

  return { ...init, headers };
}

/**
 * Fetch for CreaditorX's own API: adds the embed token, and if the server says the
 * token expired, gets a fresh one from the partner page and retries once.
 */
export async function authFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const response = await fetch(input, withAuthHeaders(init, authStore.get().token));

  if (response.status !== 401) {
    return response;
  }

  const freshToken = await requestFreshToken();

  if (!freshToken) {
    return response;
  }

  return fetch(input, withAuthHeaders(init, freshToken));
}
