import { createHash } from 'node:crypto';
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ProcessDriver } from './process-driver.js';
import { Sandbox } from './sandbox.js';

const DAY = 24 * 60 * 60 * 1000;

export class BusyError extends Error {
  constructor() {
    super('All workspaces are in use right now');
  }
}

/**
 * Keeps track of the running sandboxes: who owns which, when they go to sleep,
 * and when files nobody came back for are deleted.
 */
export class SandboxManager {
  #config;
  #byKey = new Map();
  #byPreviewId = new Map();
  #starting = new Map();
  #idleTimers = new Map();

  constructor(config) {
    this.#config = config;
  }

  get runningCount() {
    return this.#byKey.size;
  }

  findByPreviewId(previewId) {
    return this.#byPreviewId.get(previewId);
  }

  previewUrl = (previewId, port) => {
    return `${this.#config.previewScheme}://${previewId}-${port}.${this.#config.previewDomain}`;
  };

  /**
   * The folder name mixes in the user id, so a ticket can only ever reach the
   * holder's own copy of a project, whatever project id it names.
   */
  #keyFor(userId, projectId) {
    return createHash('sha256').update(`${userId}\n${projectId}`).digest('hex').slice(0, 32);
  }

  /** Returns the sandbox for this user's project, starting it if it is asleep. */
  async open(userId, projectId) {
    const key = this.#keyFor(userId, projectId);

    clearTimeout(this.#idleTimers.get(key));
    this.#idleTimers.delete(key);

    const running = this.#byKey.get(key);

    if (running) {
      return { sandbox: running, resumed: true };
    }

    // two tabs opening the same project at once must share one start
    if (!this.#starting.has(key)) {
      this.#starting.set(
        key,
        this.#start(key, userId).finally(() => this.#starting.delete(key)),
      );
    }

    return { sandbox: await this.#starting.get(key), resumed: false };
  }

  async #start(key, userId) {
    // one running project per user: opening another puts the previous one to sleep
    for (const other of [...this.#byKey.values()]) {
      if (other.userId === userId) {
        await this.sleep(other);
      }
    }

    if (this.#byKey.size >= this.#config.maxSandboxes) {
      // make room by putting a project nobody is looking at to sleep
      const unwatched = [...this.#byKey.values()].find((sandbox) => sandbox.connectionCount === 0);

      if (!unwatched) {
        throw new BusyError();
      }

      await this.sleep(unwatched);
    }

    const home = join(this.#config.dataDir, key);

    await mkdir(home, { recursive: true });
    await this.#touch(key);

    const driver = new ProcessDriver({ root: join(home, 'project'), shell: this.#config.shell });
    const sandbox = new Sandbox({ key, userId, driver, previewUrl: this.previewUrl });

    await sandbox.start();

    this.#byKey.set(key, sandbox);
    this.#byPreviewId.set(sandbox.previewId, sandbox);

    return sandbox;
  }

  /** Called when a browser disconnects: with nobody left, the project sleeps after a while. */
  released(sandbox) {
    if (sandbox.connectionCount > 0 || this.#byKey.get(sandbox.key) !== sandbox) {
      return;
    }

    clearTimeout(this.#idleTimers.get(sandbox.key));

    const timer = setTimeout(() => {
      if (sandbox.connectionCount === 0) {
        this.sleep(sandbox).catch(() => {});
      }
    }, this.#config.idleMs);

    timer.unref();
    this.#idleTimers.set(sandbox.key, timer);
  }

  /** Stops everything the project runs. Its files stay on disk. */
  async sleep(sandbox) {
    if (this.#byKey.get(sandbox.key) !== sandbox) {
      return;
    }

    clearTimeout(this.#idleTimers.get(sandbox.key));
    this.#idleTimers.delete(sandbox.key);
    this.#byKey.delete(sandbox.key);
    this.#byPreviewId.delete(sandbox.previewId);

    await sandbox.stop();
    await this.#touch(sandbox.key).catch(() => {});
  }

  async sleepAll() {
    await Promise.all([...this.#byKey.values()].map((sandbox) => this.sleep(sandbox)));
  }

  #touch(key) {
    return writeFile(join(this.#config.dataDir, key, 'meta.json'), JSON.stringify({ lastUsed: Date.now() }));
  }

  /** Deletes the files of projects nobody opened for `retentionDays`. They can be rebuilt from the chat. */
  async sweep(now = Date.now()) {
    const removed = [];
    const entries = await readdir(this.#config.dataDir, { withFileTypes: true }).catch(() => []);

    for (const entry of entries) {
      if (!entry.isDirectory() || !/^[a-f0-9]{32}$/.test(entry.name) || this.#byKey.has(entry.name)) {
        continue;
      }

      const home = join(this.#config.dataDir, entry.name);
      const meta = await readFile(join(home, 'meta.json'), 'utf8')
        .then(JSON.parse)
        .catch(() => ({ lastUsed: 0 }));

      if (now - (meta.lastUsed || 0) > this.#config.retentionDays * DAY) {
        await rm(home, { recursive: true, force: true, maxRetries: 3 });
        removed.push(entry.name);
      }
    }

    return removed;
  }
}
