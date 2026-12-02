import { atom } from 'nanostores';
import { authFetch } from '~/lib/auth/auth-fetch.client';
import { WORK_DIR } from '~/utils/constants';
import { createScopedLogger } from '~/utils/logger';

/**
 * The sandbox is where a project's files live and its commands run: a workspace on our
 * own servers (see sandbox-runner/). The app talks to it over one WebSocket.
 * This replaces the in-browser WebContainer, which cannot run inside a partner iframe.
 */

const logger = createScopedLogger('Sandbox');

/**
 * Where the connection to the workspace stands. "idle" means nothing has needed it yet,
 * "asleep" that the project went to sleep while we were away (reloading the page wakes
 * it), and "busy" that every workspace on the server is taken.
 */
export type SandboxStatus = 'idle' | 'connecting' | 'ready' | 'reconnecting' | 'asleep' | 'busy' | 'failed';

export interface SandboxFileEvent {
  type: 'add_dir' | 'remove_dir' | 'add_file' | 'change' | 'remove_file';
  path: string;
  content?: string;
  binary?: boolean;
}

export interface SandboxPortEvent {
  type: 'open' | 'close';
  port: number;
  url?: string;
}

export interface SandboxProcess {
  /** resolves with the exit code when the process ends */
  exit: Promise<number>;
  onOutput: (listener: (data: string) => void) => void;
  write: (data: string) => void;
  resize: (cols: number, rows: number) => void;
  kill: () => void;
}

export interface SpawnOptions {
  /** start an interactive terminal instead of running a command */
  terminal?: { cols: number; rows: number };
}

interface ProcessEntry {
  outputListeners: Array<(data: string) => void>;
  resolveExit: (code: number) => void;
}

interface PendingRequest {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
}

/** close codes sent by the runner (sandbox-runner/src/server.js) */
const CLOSE_STOPPED = 4001;
const CLOSE_AUTH = 4401;
const CLOSE_BUSY = 4429;

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 15000];
const MAX_RECONNECT_ATTEMPTS = 8;
const KILLED_EXIT_CODE = 143;

export const sandboxStatus = atom<SandboxStatus>('idle');

/**
 * The project this page works on. A brand new conversation gets its id here, the first
 * time the sandbox is needed, so files and saved messages agree on it.
 */
async function resolveProjectId(): Promise<string> {
  const { chatId } = await import('~/lib/persistence/useChatHistory');
  const { newProjectId } = await import('~/lib/persistence/db');

  const current = chatId.get();

  if (current) {
    return current;
  }

  if (!/\/chat\/[^/]+/.test(window.location.pathname)) {
    const id = newProjectId();

    chatId.set(id);

    return id;
  }

  // an existing project is still loading; wait for it rather than inventing an id
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(new Error('The project did not load'));
    }, 30000);

    const unsubscribe = chatId.listen((id) => {
      if (id) {
        clearTimeout(timer);
        unsubscribe();
        resolve(id);
      }
    });
  });
}

class SandboxClient {
  readonly workdir = WORK_DIR;

  #socket: WebSocket | undefined;
  #connecting: Promise<void> | undefined;
  #everConnected = false;
  #gaveUp = false;
  #reconnectAttempts = 0;

  #nextRequestId = 1;
  #pending = new Map<number, PendingRequest>();
  #processes = new Map<number, ProcessEntry>();
  #fileListeners: Array<(events: SandboxFileEvent[]) => void> = [];
  #portListeners: Array<(event: SandboxPortEvent) => void> = [];

  fs = {
    writeFile: async (path: string, content: string) => {
      await this.#request('writeFile', { path, content });
    },
    mkdir: async (path: string) => {
      await this.#request('mkdir', { path });
    },
  };

  /** Called with every change to the project's files (and with all of them on connect). */
  onFiles(listener: (events: SandboxFileEvent[]) => void) {
    this.#fileListeners.push(listener);
  }

  /** Called when a server inside the project starts or stops listening. */
  onPort(listener: (event: SandboxPortEvent) => void) {
    this.#portListeners.push(listener);
  }

  /** Runs a shell command in the project folder, or opens a terminal there. */
  async spawn(command: string, options: SpawnOptions = {}): Promise<SandboxProcess> {
    const { pid } = await this.#request<{ pid: number }>('spawn', { command, terminal: options.terminal });

    let resolveExit!: (code: number) => void;

    const exit = new Promise<number>((resolve) => {
      resolveExit = resolve;
    });

    const entry: ProcessEntry = { outputListeners: [], resolveExit };

    this.#processes.set(pid, entry);

    return {
      exit,
      onOutput: (listener) => entry.outputListeners.push(listener),
      write: (data) => this.#send({ op: 'input', pid, data }),
      resize: (cols, rows) => this.#send({ op: 'resize', pid, cols, rows }),
      kill: () => this.#send({ op: 'kill', pid }),
    };
  }

  async #request<T = unknown>(op: string, params: Record<string, unknown>): Promise<T> {
    await this.#connect();

    const id = this.#nextRequestId++;

    return new Promise<T>((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#send({ id, op, ...params });
    });
  }

  #send(message: Record<string, unknown>) {
    if (this.#socket?.readyState === WebSocket.OPEN) {
      this.#socket.send(JSON.stringify(message));
    }
  }

  #connect(): Promise<void> {
    if (this.#gaveUp) {
      return Promise.reject(new Error('The workspace is not available'));
    }

    if (!this.#connecting) {
      sandboxStatus.set(this.#everConnected ? 'reconnecting' : 'connecting');

      this.#connecting = this.#open().catch((error) => {
        this.#connecting = undefined;
        throw error;
      });
    }

    return this.#connecting;
  }

  async #open(): Promise<void> {
    const projectId = await resolveProjectId();

    // a fresh pass for every connection: they only live a few minutes
    const response = await authFetch('/api/sandbox', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectId }),
    });

    if (!response.ok) {
      this.#giveUp('failed');
      throw new Error(`Could not get a workspace pass (${response.status})`);
    }

    const { url, ticket } = (await response.json()) as { url: string; ticket: string };
    const fresh = !this.#everConnected;

    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(url);
      let ready = false;

      this.#socket = socket;

      socket.addEventListener('open', () => {
        socket.send(JSON.stringify({ op: 'hello', ticket, fresh }));
      });

      socket.addEventListener('message', (event) => {
        const message = JSON.parse(String(event.data));

        if (message.ev === 'ready') {
          if (!fresh && !message.resumed) {
            // the project went to sleep while we were disconnected: what was running is gone
            this.#giveUp('asleep');
            socket.close();
            reject(new Error('The project is asleep'));

            return;
          }

          ready = true;
          this.#everConnected = true;
          this.#reconnectAttempts = 0;
          sandboxStatus.set('ready');
          resolve();

          return;
        }

        this.#onMessage(message);
      });

      socket.addEventListener('close', (event) => {
        if (this.#socket === socket) {
          this.#socket = undefined;
        }

        this.#failPending(new Error('The connection to the workspace was lost'));

        if (this.#gaveUp) {
          return;
        }

        if (event.code === CLOSE_BUSY) {
          this.#giveUp('busy');
        } else if (event.code === CLOSE_STOPPED) {
          this.#giveUp('asleep');
        } else if (event.code === CLOSE_AUTH && !ready) {
          this.#giveUp('failed');
        } else if (ready || this.#everConnected) {
          this.#connecting = undefined;
          this.#scheduleReconnect();
        } else {
          this.#giveUp('failed');
        }

        if (!ready) {
          reject(new Error('Could not connect to the workspace'));
        }
      });
    });
  }

  #scheduleReconnect() {
    if (this.#reconnectAttempts >= MAX_RECONNECT_ATTEMPTS) {
      this.#giveUp('failed');

      return;
    }

    const delay = RECONNECT_DELAYS_MS[Math.min(this.#reconnectAttempts, RECONNECT_DELAYS_MS.length - 1)];

    this.#reconnectAttempts++;
    sandboxStatus.set('reconnecting');

    setTimeout(() => {
      this.#connect().catch((error) => {
        logger.warn('Reconnect failed', error);

        if (!this.#gaveUp && !this.#connecting) {
          this.#scheduleReconnect();
        }
      });
    }, delay);
  }

  /** Nothing more will happen on this page load; the user has to reload to continue. */
  #giveUp(status: SandboxStatus) {
    this.#gaveUp = true;
    sandboxStatus.set(status);

    for (const entry of this.#processes.values()) {
      entry.resolveExit(KILLED_EXIT_CODE);
    }

    this.#processes.clear();
  }

  #failPending(error: Error) {
    for (const request of this.#pending.values()) {
      request.reject(error);
    }

    this.#pending.clear();
  }

  #onMessage(message: any) {
    if (typeof message.id === 'number') {
      const request = this.#pending.get(message.id);

      this.#pending.delete(message.id);

      if (message.ok) {
        request?.resolve(message);
      } else {
        request?.reject(new Error(message.error ?? 'Request failed'));
      }

      return;
    }

    switch (message.ev) {
      case 'files': {
        this.#fileListeners.forEach((listener) => listener(message.events));
        break;
      }
      case 'port': {
        this.#portListeners.forEach((listener) => listener(message));
        break;
      }
      case 'output': {
        this.#processes.get(message.pid)?.outputListeners.forEach((listener) => listener(message.data));
        break;
      }
      case 'exit': {
        this.#processes.get(message.pid)?.resolveExit(message.code);
        this.#processes.delete(message.pid);
        break;
      }
    }
  }
}

export type { SandboxClient };

export const sandbox: SandboxClient = import.meta.hot?.data.sandbox ?? new SandboxClient();

if (import.meta.hot) {
  import.meta.hot.data.sandbox = sandbox;
}
