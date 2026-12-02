import type { SandboxClient } from '~/lib/sandbox';
import { map, type MapStore } from 'nanostores';
import * as nodePath from 'node:path';
import type { BoltAction } from '~/types/actions';
import { createScopedLogger } from '~/utils/logger';
import { unreachable } from '~/utils/unreachable';
import type { ActionCallbackData } from './message-parser';

const logger = createScopedLogger('ActionRunner');

export type ActionStatus = 'pending' | 'running' | 'complete' | 'aborted' | 'failed';

export type BaseActionState = BoltAction & {
  status: Exclude<ActionStatus, 'failed'>;
  abort: () => void;
  executed: boolean;
  abortSignal: AbortSignal;
};

export type FailedActionState = BoltAction &
  Omit<BaseActionState, 'status'> & {
    status: Extract<ActionStatus, 'failed'>;
    error: string;
  };

export type ActionState = BaseActionState | FailedActionState;

type BaseActionUpdate = Partial<Pick<BaseActionState, 'status' | 'abort' | 'executed'>>;

export type ActionStateUpdate =
  | BaseActionUpdate
  | (Omit<BaseActionUpdate, 'status'> & { status: 'failed'; error: string });

type ActionsMap = MapStore<Record<string, ActionState>>;

/**
 * A message never waits longer than this for the messages before it. It only matters
 * when an earlier message is stuck, for example behind a server started mid-way.
 */
const MAX_WAIT_FOR_PREVIOUS_MS = 2 * 60 * 1000;

export class ActionRunner {
  #sandbox: SandboxClient;
  #currentExecutionPromise: Promise<void>;

  /**
   * Resolves when the next message's actions may start: everything submitted so far
   * is done, except that a trailing shell command only needs to have started (it is
   * usually the dev server, which never ends).
   */
  #handoff: Promise<void>;

  actions: ActionsMap = map({});

  /**
   * @param previous The runner of the message before this one. Its actions go first,
   * so that when a saved conversation is replayed all at once, a newer version of a
   * file can never be overwritten by an older one.
   */
  constructor(sandbox: SandboxClient, previous?: ActionRunner) {
    this.#sandbox = sandbox;

    const turn = previous
      ? Promise.race([previous.#handoff, new Promise<void>((resolve) => setTimeout(resolve, MAX_WAIT_FOR_PREVIOUS_MS))])
      : Promise.resolve();

    this.#currentExecutionPromise = turn;
    this.#handoff = turn;
  }

  addAction(data: ActionCallbackData) {
    const { actionId } = data;

    const actions = this.actions.get();
    const action = actions[actionId];

    if (action) {
      // action already added
      return;
    }

    const abortController = new AbortController();

    this.actions.setKey(actionId, {
      ...data.action,
      status: 'pending',
      executed: false,
      abort: () => {
        abortController.abort();
        this.#updateAction(actionId, { status: 'aborted' });
      },
      abortSignal: abortController.signal,
    });

    this.#currentExecutionPromise.then(() => {
      this.#updateAction(actionId, { status: 'running' });
    });
  }

  async runAction(data: ActionCallbackData) {
    const { actionId } = data;
    const action = this.actions.get()[actionId];

    if (!action) {
      unreachable(`Action ${actionId} not found`);
    }

    if (action.executed) {
      return;
    }

    this.#updateAction(actionId, { ...action, ...data.action, executed: true });

    let markStarted!: () => void;

    const started = new Promise<void>((resolve) => {
      markStarted = resolve;
    });

    this.#currentExecutionPromise = this.#currentExecutionPromise
      .then(() => {
        markStarted();

        return this.#executeAction(actionId);
      })
      .catch((error) => {
        console.error('Action failed:', error);
      });

    this.#handoff = data.action.type === 'shell' ? started : this.#currentExecutionPromise;
  }

  async #executeAction(actionId: string) {
    const action = this.actions.get()[actionId];

    this.#updateAction(actionId, { status: 'running' });

    try {
      switch (action.type) {
        case 'shell': {
          await this.#runShellAction(action);
          break;
        }
        case 'file': {
          await this.#runFileAction(action);
          break;
        }
      }

      this.#updateAction(actionId, { status: action.abortSignal.aborted ? 'aborted' : 'complete' });
    } catch (error) {
      this.#updateAction(actionId, { status: 'failed', error: 'Action failed' });

      // re-throw the error to be caught in the promise chain
      throw error;
    }
  }

  async #runShellAction(action: ActionState) {
    if (action.type !== 'shell') {
      unreachable('Expected shell action');
    }

    const process = await this.#sandbox.spawn(action.content);

    action.abortSignal.addEventListener('abort', () => {
      process.kill();
    });

    process.onOutput((data) => {
      console.log(data);
    });

    const exitCode = await process.exit;

    logger.debug(`Process terminated with code ${exitCode}`);
  }

  async #runFileAction(action: ActionState) {
    if (action.type !== 'file') {
      unreachable('Expected file action');
    }

    let folder = nodePath.dirname(action.filePath);

    // remove trailing slashes
    folder = folder.replace(/\/+$/g, '');

    if (folder !== '.') {
      try {
        await this.#sandbox.fs.mkdir(folder);
        logger.debug('Created folder', folder);
      } catch (error) {
        logger.error('Failed to create folder\n\n', error);
      }
    }

    try {
      await this.#sandbox.fs.writeFile(action.filePath, action.content);
      logger.debug(`File written ${action.filePath}`);
    } catch (error) {
      logger.error('Failed to write file\n\n', error);
    }
  }

  #updateAction(id: string, newState: ActionStateUpdate) {
    const actions = this.actions.get();

    this.actions.setKey(id, { ...actions[id], ...newState });
  }
}
