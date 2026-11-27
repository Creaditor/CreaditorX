import { env } from 'node:process';

/**
 * Websites allowed to show CreaditorX inside an iframe, for example
 * `https://panel.sendmsg.co.il`. Comma separated, set in EMBED_ALLOWED_ORIGINS.
 *
 * This is the outer gate (enforced by the browser through CSP frame-ancestors).
 * Each embed token additionally lists the origins it may be used from.
 */
export function getEmbedAllowedOrigins(): string[] {
  return (env.EMBED_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter((origin) => /^https?:\/\/[^\s/]+$/.test(origin));
}
