import { env } from 'node:process';
import { requireEmbedUser } from '~/lib/.server/auth/embed-token';

/**
 * Projects are stored in the Creaditor API (POST/GET /v1/creaditorx/projects), so they
 * follow the user across devices and belong to the same Creaditor user as every other
 * product. This server checks the user's embed token first, then forwards the request
 * with that same token; the API checks it again and scopes everything to that user.
 */
function getApiBase() {
  const base = env.CREADITOR_API_URL?.trim().replace(/\/+$/, '');

  if (!base) {
    throw Response.json(
      { error: 'Project saving is not configured on this server (CREADITOR_API_URL)' },
      { status: 503 },
    );
  }

  return base;
}

export async function forwardToProjectsApi(request: Request, path: string, init: { method: string; body?: string }) {
  await requireEmbedUser(request);

  const url = `${getApiBase()}/v1/creaditorx/projects${path}`;

  let response: globalThis.Response;

  try {
    response = await fetch(url, {
      method: init.method,
      headers: {
        Authorization: request.headers.get('Authorization') ?? '',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
      body: init.body,
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    console.error('Creaditor API unreachable', error);
    return Response.json({ error: 'Could not reach the project storage' }, { status: 502 });
  }

  // pass the API's answer through, without hop-by-hop headers
  return new Response(response.status === 204 ? null : await response.text(), {
    status: response.status,
    headers: { 'Content-Type': response.headers.get('Content-Type') ?? 'application/json' },
  });
}
