import { map } from 'nanostores';

/**
 * - connecting: waiting for the partner page to send a token
 * - ready: signed in
 * - standalone: opened directly, not inside a partner product
 * - error: the partner page could not sign the user in
 */
export type AuthStatus = 'connecting' | 'ready' | 'standalone' | 'error';

export interface AuthState {
  status: AuthStatus;

  /** kept in memory only, never written to storage */
  token?: string;

  /** the partner site CreaditorX is embedded in, as verified by the browser */
  embedOrigin?: string;
  userId?: string;
  expiresAt?: number;
  error?: string;
}

export const authStore = map<AuthState>({ status: 'connecting' });
