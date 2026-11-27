import type { Message } from 'ai';
import { authFetch } from '~/lib/auth/auth-fetch.client';
import type { ChatHistoryItem } from './useChatHistory';

/**
 * Projects live on the server (Creaditor API, through /api/projects), tied to the
 * signed-in Creaditor user, so they follow the user to any device and browser.
 */

interface ProjectSummary {
  projectId: string;
  urlId?: string;
  description?: string;
  updatedAt: string;
}

interface ProjectWithMessages extends ProjectSummary {
  messages: Message[];
}

export class ProjectStorageError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authFetch(`/api/projects${path}`, init);

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string; message?: string };
    throw new ProjectStorageError(body.error || body.message || response.statusText, response.status);
  }

  return (response.status === 204 ? undefined : await response.json()) as T;
}

function toItem(project: ProjectSummary, messages: Message[] = []): ChatHistoryItem {
  return {
    id: project.projectId,
    urlId: project.urlId,
    description: project.description,
    messages,
    timestamp: project.updatedAt,
  };
}

/** A new, unique project id. */
export function newProjectId() {
  return crypto.randomUUID();
}

/** The user's projects, newest first (without their messages). */
export async function listProjects(): Promise<ChatHistoryItem[]> {
  const { results } = await request<{ results: ProjectSummary[] }>('');

  return results.map((project) => toItem(project));
}

/** One project, by its id or its readable urlId; undefined if it does not exist. */
export async function getProject(ref: string): Promise<ChatHistoryItem | undefined> {
  try {
    const project = await request<ProjectWithMessages>(`/${encodeURIComponent(ref)}`);
    return toItem(project, project.messages);
  } catch (error) {
    if (error instanceof ProjectStorageError && error.status === 404) {
      return undefined;
    }

    throw error;
  }
}

/**
 * Saves a project. Returns the urlId the server settled on: the first wanted urlId,
 * or a numbered one ("salon-2") if the user already has a project with that urlId.
 */
export async function saveProject(
  id: string,
  messages: Message[],
  urlId?: string,
  description?: string,
): Promise<{ urlId?: string }> {
  const project = await request<ProjectSummary>(`/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: messages.map(toStoredMessage), urlId, description }),
  });

  return { urlId: project.urlId };
}

export async function deleteProject(id: string): Promise<void> {
  await request<void>(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

/** Keeps the fields needed to replay a conversation; drops anything not serializable. */
function toStoredMessage({ id, role, content, createdAt }: Message) {
  return { id, role, content, ...(createdAt ? { createdAt: new Date(createdAt).toISOString() } : {}) };
}
