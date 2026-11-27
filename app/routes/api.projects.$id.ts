import { type ActionFunctionArgs, type LoaderFunctionArgs } from '@remix-run/node';
import { forwardToProjectsApi } from '~/lib/.server/projects';

const SAFE_ID = /^[A-Za-z0-9_-]{1,160}$/;

function projectPath(id: string | undefined) {
  if (!id || !SAFE_ID.test(id)) {
    throw Response.json({ error: 'Invalid project id' }, { status: 400 });
  }

  return `/${id}`;
}

/** GET /api/projects/:id — one project with its messages (by id or readable urlId). */
export async function loader({ request, params }: LoaderFunctionArgs) {
  return forwardToProjectsApi(request, projectPath(params.id), { method: 'GET' });
}

/** PUT saves the project, DELETE removes it. */
export async function action({ request, params }: ActionFunctionArgs) {
  const path = projectPath(params.id);

  if (request.method === 'PUT') {
    return forwardToProjectsApi(request, path, { method: 'PUT', body: await request.text() });
  }

  if (request.method === 'DELETE') {
    return forwardToProjectsApi(request, path, { method: 'DELETE' });
  }

  return Response.json({ error: 'Method not allowed' }, { status: 405 });
}
