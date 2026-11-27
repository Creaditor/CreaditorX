import { SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forwardToProjectsApi } from './projects';

const SECRET = 'test-secret-that-is-long-enough-for-hs256';
const ORIGIN = 'https://panel.sendmsg.co.il';

async function token() {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ domain_id: 'domain-1', allowed_origins: [ORIGIN] })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer('cdtr-studio')
    .setAudience('cdtr-embed')
    .setSubject('user-1')
    .setIssuedAt(now)
    .setExpirationTime(now + 3600)
    .sign(new TextEncoder().encode(SECRET));
}

async function statusOf(promise: Promise<Response>) {
  try {
    return (await promise).status;
  } catch (error) {
    if (error instanceof Response) {
      return error.status;
    }

    throw error;
  }
}

describe('project storage forwarding', () => {
  const keys = ['EMBED_TOKEN_SECRET', 'CREADITOR_API_URL'] as const;
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));

  beforeEach(() => {
    process.env.EMBED_TOKEN_SECRET = SECRET;
    process.env.CREADITOR_API_URL = 'https://api.example.test/';
  });

  afterEach(() => {
    // restore key by key: the code under test holds a reference to process.env itself
    for (const key of keys) {
      if (saved[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = saved[key];
      }
    }

    vi.unstubAllGlobals();
  });

  it('refuses requests without a valid sign-in, before calling the API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    const request = new Request('http://localhost/api/projects');

    expect(await statusOf(forwardToProjectsApi(request, '', { method: 'GET' }))).toBe(401);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('forwards the user’s token to the Creaditor API and passes the answer back', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ results: [] }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
      );
    vi.stubGlobal('fetch', fetchMock);

    const userToken = await token();
    const request = new Request('http://localhost/api/projects/p1', {
      method: 'PUT',
      headers: { Authorization: `Bearer ${userToken}`, 'X-Embed-Origin': ORIGIN },
    });

    const response = await forwardToProjectsApi(request, '/p1', { method: 'PUT', body: '{"messages":[]}' });

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.example.test/v1/creaditorx/projects/p1',
      expect.objectContaining({
        method: 'PUT',
        body: '{"messages":[]}',
        headers: expect.objectContaining({ Authorization: `Bearer ${userToken}` }),
      }),
    );
  });

  it('answers 503 when the Creaditor API address is not configured', async () => {
    delete process.env.CREADITOR_API_URL;
    vi.stubGlobal('fetch', vi.fn());

    const request = new Request('http://localhost/api/projects', {
      headers: { Authorization: `Bearer ${await token()}`, 'X-Embed-Origin': ORIGIN },
    });

    expect(await statusOf(forwardToProjectsApi(request, '', { method: 'GET' }))).toBe(503);
  });
});
