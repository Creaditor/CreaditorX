import { env } from 'node:process';
import { jwtVerify } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createSandboxAccess, isValidProjectId, SandboxNotConfiguredError } from './sandbox-ticket';

describe('sandbox ticket', () => {
  const clear = () => {
    delete env.SANDBOX_RUNNER_URL;
    delete env.SANDBOX_TICKET_SECRET;
  };

  // a developer's own .env must not leak into the tests
  beforeEach(clear);
  afterEach(clear);

  it('refuses to issue tickets when the runner is not configured', async () => {
    await expect(createSandboxAccess('user-1', 'project-1')).rejects.toBeInstanceOf(SandboxNotConfiguredError);
  });

  it('names the user and the project, and expires within minutes', async () => {
    env.SANDBOX_RUNNER_URL = 'https://runner.example.com/';
    env.SANDBOX_TICKET_SECRET = 'secret';

    const { url, ticket } = await createSandboxAccess('user-1', 'project-1');

    expect(url).toBe('wss://runner.example.com/ws');

    const { payload } = await jwtVerify(ticket, new TextEncoder().encode('secret'), { audience: 'cx-sandbox' });

    expect(payload.sub).toBe('user-1');
    expect(payload.pid).toBe('project-1');
    expect(payload.exp! - payload.iat!).toBeLessThanOrEqual(5 * 60);
  });

  it('uses a plain WebSocket for a plain http runner (local development)', async () => {
    env.SANDBOX_RUNNER_URL = 'http://localhost:4100';
    env.SANDBOX_TICKET_SECRET = 'secret';

    expect((await createSandboxAccess('u', 'p')).url).toBe('ws://localhost:4100/ws');
  });

  it('accepts only id-like project ids', () => {
    expect(isValidProjectId('3f0c5e0a-8a43-4b1f-9a55-0d6a5c1e2b7f')).toBe(true);
    expect(isValidProjectId('../etc')).toBe(false);
    expect(isValidProjectId('')).toBe(false);
    expect(isValidProjectId(42)).toBe(false);
  });
});
