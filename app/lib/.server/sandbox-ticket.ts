import { env } from 'node:process';
import { SignJWT } from 'jose';

/**
 * The sandbox runner (sandbox-runner/) does not know our users. After CreaditorX has
 * checked who is asking, it signs a short-lived ticket naming that user and one project;
 * the browser presents it to the runner. Keep in sync with sandbox-runner/src/ticket.js.
 */

const AUDIENCE = 'cx-sandbox';
const TICKET_TTL_SECONDS = 5 * 60;

export class SandboxNotConfiguredError extends Error {}

export interface SandboxAccess {
  /** WebSocket address of the runner's control connection */
  url: string;
  ticket: string;
}

/** Project ids are made by the app (a UUID); refuse anything that does not look like an id. */
export function isValidProjectId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
}

export async function createSandboxAccess(userId: string, projectId: string): Promise<SandboxAccess> {
  const runnerUrl = env.SANDBOX_RUNNER_URL?.replace(/\/+$/, '');
  const secret = env.SANDBOX_TICKET_SECRET;

  if (!runnerUrl || !secret) {
    throw new SandboxNotConfiguredError('Set SANDBOX_RUNNER_URL and SANDBOX_TICKET_SECRET');
  }

  const ticket = await new SignJWT({ pid: projectId })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + TICKET_TTL_SECONDS)
    .sign(new TextEncoder().encode(secret));

  return { url: `${runnerUrl.replace(/^http/, 'ws')}/ws`, ticket };
}
