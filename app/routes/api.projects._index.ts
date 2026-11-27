import { type LoaderFunctionArgs } from '@remix-run/node';
import { forwardToProjectsApi } from '~/lib/.server/projects';

/** GET /api/projects: the signed-in user's projects, newest first. */
export async function loader({ request }: LoaderFunctionArgs) {
  return forwardToProjectsApi(request, '', { method: 'GET' });
}
