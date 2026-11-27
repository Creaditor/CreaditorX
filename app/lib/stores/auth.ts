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

  /** why sign-in failed; shown to the user in their language */
  error?: AuthError;
}

/**
 * - timeout: the partner page never answered
 * - notAllowed: the token may not be used on this site
 * - partner: the partner page could not produce a token
 */
export type AuthError = 'timeout' | 'notAllowed' | 'partner';

export const authStore = map<AuthState>({ status: 'connecting' });
