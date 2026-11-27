import { useLoaderData, useNavigate } from '@remix-run/react';
import type { Message } from 'ai';
import { atom } from 'nanostores';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'react-toastify';
import { useI18n } from '~/lib/i18n';
import { workbenchStore } from '~/lib/stores/workbench';
import { createScopedLogger } from '~/utils/logger';
import { getProject, newProjectId, saveProject } from './db';

const logger = createScopedLogger('ChatHistory');

export interface ChatHistoryItem {
  id: string;
  urlId?: string;
  description?: string;
  messages: Message[];
  timestamp: string;
}

const persistenceEnabled = !import.meta.env.VITE_DISABLE_PERSISTENCE;

/** while the AI is still writing, save at most this often */
const SAVE_INTERVAL_MS = 3000;

export const chatId = atom<string | undefined>(undefined);
export const description = atom<string | undefined>(undefined);

/** Readable link id from the AI's project id, e.g. "Hair Salon!" -> "Hair-Salon". */
function toUrlId(value: string | undefined) {
  const slug = (value ?? '')
    .replace(/[^A-Za-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);

  return slug || undefined;
}

export function useChatHistory() {
  const navigate = useNavigate();
  const { t, localizeHref } = useI18n();
  const { id: mixedId } = useLoaderData<{ id?: string }>();

  const [initialMessages, setInitialMessages] = useState<Message[]>([]);
  const [ready, setReady] = useState<boolean>(false);

  const urlIdRef = useRef<string | undefined>();
  const saver = useRef({
    pending: undefined as Message[] | undefined,
    inFlight: false,
    timer: undefined as ReturnType<typeof setTimeout> | undefined,
    warned: false,
  });

  useEffect(() => {
    if (!persistenceEnabled || !mixedId) {
      return;
    }

    getProject(mixedId)
      .then((project) => {
        if (project && project.messages.length > 0) {
          setInitialMessages(project.messages);
          urlIdRef.current = project.urlId;
          description.set(project.description);
          chatId.set(project.id);
        } else {
          navigate(localizeHref('/'), { replace: true });
        }

        setReady(true);
      })
      .catch((error) => {
        logger.error(error);
        toast.error(t('chat.loadFailed'));
        navigate(localizeHref('/'), { replace: true });
        setReady(true);
      });
  }, []);

  /** Sends the latest messages; one save at a time, the newest messages always win. */
  async function flush() {
    const state = saver.current;

    clearTimeout(state.timer);
    state.timer = undefined;

    if (state.inFlight || !state.pending) {
      return;
    }

    const messages = state.pending;
    state.pending = undefined;
    state.inFlight = true;

    try {
      const { firstArtifact } = workbenchStore;

      if (!chatId.get()) {
        chatId.set(newProjectId());
      }

      if (!description.get() && firstArtifact?.title) {
        description.set(firstArtifact.title);
      }

      const wantedUrlId = urlIdRef.current ?? toUrlId(firstArtifact?.id);
      const saved = await saveProject(chatId.get() as string, messages, wantedUrlId, description.get());

      // the server may number the link ("salon-2") if the user already has a "salon"
      const finalId = saved.urlId ?? chatId.get();

      if (saved.urlId) {
        urlIdRef.current = saved.urlId;
      }

      if (finalId && !window.location.pathname.endsWith(`/chat/${finalId}`)) {
        navigateChat(finalId);
      }
    } catch (error) {
      logger.error(error);

      if (!state.warned) {
        state.warned = true;
        toast.error(t('chat.historyUnavailable'));
      }
    } finally {
      state.inFlight = false;

      // messages that arrived during the save
      if (state.pending) {
        void flush();
      }
    }
  }

  return {
    ready: !mixedId || ready,
    initialMessages,

    /**
     * Called whenever the conversation changes. While the AI is writing (`final` false)
     * saves are batched; the final state is saved right away.
     */
    storeMessageHistory: async (messages: Message[], { final = true }: { final?: boolean } = {}) => {
      if (!persistenceEnabled || messages.length === 0) {
        return;
      }

      const state = saver.current;
      state.pending = messages;

      if (final) {
        await flush();
      } else if (!state.timer) {
        state.timer = setTimeout(() => void flush(), SAVE_INTERVAL_MS);
      }
    },
  };
}

function navigateChat(nextId: string) {
  /**
   * FIXME: Using the intended navigate function causes a rerender for <Chat /> that breaks the app.
   *
   * `navigate(`/chat/${nextId}`, { replace: true });`
   */
  const url = new URL(window.location.href);
  url.pathname = `/chat/${nextId}`;

  window.history.replaceState({}, '', url);
}
