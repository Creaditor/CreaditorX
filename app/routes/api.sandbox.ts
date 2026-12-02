import { type ActionFunctionArgs } from '@remix-run/node';
import { requireEmbedUser } from '~/lib/.server/auth/embed-token';
import { createSandboxAccess, isValidProjectId, SandboxNotConfiguredError } from '~/lib/.server/sandbox-ticket';

/**
 * POST /api/sandbox { projectId }: where the signed-in user's workspace for that project
 * lives, and a short-lived ticket to connect to it.
 */
export async function action({ request }: ActionFunctionArgs) {
  const user = await requireEmbedUser(request);
  const body = (await request.json().catch(() => ({}))) as { projectId?: unknown };

  if (!isValidProjectId(body.projectId)) {
    return Response.json({ error: 'Invalid project id' }, { status: 400 });
  }

  try {
    return Response.json(await createSandboxAccess(user.userId, body.projectId), {
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof SandboxNotConfiguredError) {
      return Response.json({ error: 'Workspaces are not configured on this server' }, { status: 503 });
    }

    throw error;
  }
}
