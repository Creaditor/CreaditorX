import { SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { requireEmbedUser, verifyEmbedToken } from './embed-token';

const SECRET = 'test-secret-that-is-long-enough-for-hs256';
const ORIGIN = 'https://panel.sendmsg.co.il';

async function mint({
  secret = SECRET,
  issuer = 'cdtr-studio',
  audience = 'cdtr-embed',
  subject = 'user-1',
  domainId = 'domain-1',
  allowedOrigins = [ORIGIN] as string[] | undefined,
  expiresIn = 3600,
} = {}) {
  const now = Math.floor(Date.now() / 1000);

  return new SignJWT({ domain_id: domainId, allowed_origins: allowedOrigins })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject(subject)
    .setIssuedAt(now)
    .setExpirationTime(now + expiresIn)
    .sign(new TextEncoder().encode(secret));
}

function request(headers: Record<string, string>) {
  return new Request('http://localhost/api/chat', { method: 'POST', headers });
}

async function statusOf(promise: Promise<unknown>) {
  try {
    await promise;
    return 200;
  } catch (error) {
    if (error instanceof Response) {
      return error.status;
    }

    throw error;
  }
}

describe('embed token login', () => {
  const previous = process.env.EMBED_TOKEN_SECRET;

  beforeEach(() => {
    process.env.EMBED_TOKEN_SECRET = SECRET;
  });

  afterEach(() => {
    process.env.EMBED_TOKEN_SECRET = previous;
  });

  it('accepts a token minted the way the Creaditor API mints it', async () => {
    const user = await verifyEmbedToken(await mint());

    expect(user).toMatchObject({ userId: 'user-1', domainId: 'domain-1', allowedOrigins: [ORIGIN] });
  });

  it('rejects a token signed with another secret', async () => {
    await expect(verifyEmbedToken(await mint({ secret: 'some-other-secret-value-1234567890' }))).rejects.toThrow(
      'Invalid token',
    );
  });

  it('rejects an expired token', async () => {
    await expect(verifyEmbedToken(await mint({ expiresIn: -60 }))).rejects.toThrow('Token expired');
  });

  it('rejects tokens meant for another audience or issuer', async () => {
    await expect(verifyEmbedToken(await mint({ audience: 'something-else' }))).rejects.toThrow('Invalid token');
    await expect(verifyEmbedToken(await mint({ issuer: 'someone-else' }))).rejects.toThrow('Invalid token');
  });

  it('rejects a token without a domain', async () => {
    await expect(verifyEmbedToken(await mint({ domainId: '' }))).rejects.toThrow('missing');
  });

  it('requires a token on the request', async () => {
    expect(await statusOf(requireEmbedUser(request({})))).toBe(401);
  });

  it('allows the request from an allowed site', async () => {
    const token = await mint();

    expect(
      await statusOf(requireEmbedUser(request({ Authorization: `Bearer ${token}`, 'X-Embed-Origin': ORIGIN }))),
    ).toBe(200);
  });

  it('blocks a token used from a site it was not issued for', async () => {
    const token = await mint();

    expect(
      await statusOf(
        requireEmbedUser(request({ Authorization: `Bearer ${token}`, 'X-Embed-Origin': 'https://evil.example' })),
      ),
    ).toBe(403);
    expect(await statusOf(requireEmbedUser(request({ Authorization: `Bearer ${token}` })))).toBe(403);
  });

  it('fails closed when the server has no secret configured', async () => {
    delete process.env.EMBED_TOKEN_SECRET;

    const token = await mint();

    expect(
      await statusOf(requireEmbedUser(request({ Authorization: `Bearer ${token}`, 'X-Embed-Origin': ORIGIN }))),
    ).toBe(503);
  });
});
