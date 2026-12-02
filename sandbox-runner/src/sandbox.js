import { randomBytes } from 'node:crypto';
import { extractPorts, findListeningHost } from './ports.js';
import { WORK_DIR } from './process-driver.js';

const PORT_WAIT_MS = 60 * 1000;
const PORT_RETRY_MS = 300;
const PORT_HEALTH_MS = 3000;
const MAX_PROCESSES = 16;

/**
 * One running project: its files, its processes, the ports its servers listen on,
 * and the browser connections currently looking at it.
 */
export class Sandbox {
  /** random and unguessable: it is the only thing protecting the preview address */
  previewId = randomBytes(16).toString('hex');

  /** port -> host where it answers */
  ports = new Map();

  #driver;
  #previewUrl;
  #connections = new Set();
  #processes = new Map();
  #pendingPorts = new Set();
  #nextPid = 1;
  #healthTimer;
  #stopped = false;

  constructor({ key, userId, driver, previewUrl }) {
    this.key = key;
    this.userId = userId;
    this.#driver = driver;
    this.#previewUrl = previewUrl;
  }

  get connectionCount() {
    return this.#connections.size;
  }

  async start() {
    await this.#driver.start();
    await this.#driver.watch((event) => this.#broadcast({ ev: 'files', events: [event] }));

    this.#healthTimer = setInterval(() => this.#checkPorts(), PORT_HEALTH_MS);
    this.#healthTimer.unref();
  }

  async stop() {
    this.#stopped = true;
    clearInterval(this.#healthTimer);
    this.#killAll();

    for (const connection of this.#connections) {
      connection.close(4001, 'sandbox stopped');
    }

    this.#connections.clear();
    this.ports.clear();
    await this.#driver.stop();
  }

  /**
   * A browser joins. `fresh` means a new page load: the app is about to rebuild the
   * project from the conversation, so anything still running from before is stopped
   * (files and installed packages stay, which is what makes reopening fast).
   */
  async attach(connection, { fresh, resumed }) {
    if (fresh) {
      this.#killAll();
      this.#closeAllPorts();
    }

    this.#connections.add(connection);

    this.#send(connection, { ev: 'ready', workdir: WORK_DIR, resumed });
    this.#send(connection, { ev: 'files', events: await this.#driver.snapshot() });

    for (const port of this.ports.keys()) {
      this.#send(connection, { ev: 'port', type: 'open', port, url: this.#previewUrl(this.previewId, port) });
    }
  }

  detach(connection) {
    this.#connections.delete(connection);
  }

  /** Handles one request from the browser and answers it. */
  async handle(connection, message) {
    const { id, op } = message;

    try {
      const result = await this.#run(op, message);

      this.#send(connection, { id, ok: true, ...result });
    } catch (error) {
      this.#send(connection, { id, ok: false, error: error.message });
    }
  }

  async #run(op, message) {
    switch (op) {
      case 'writeFile': {
        await this.#driver.writeFile(requireString(message.path, 'path'), String(message.content ?? ''));

        return {};
      }
      case 'mkdir': {
        await this.#driver.mkdir(requireString(message.path, 'path'));

        return {};
      }
      case 'spawn': {
        return { pid: await this.#spawn(message) };
      }
      case 'input': {
        this.#processes.get(message.pid)?.write(String(message.data ?? ''));

        return {};
      }
      case 'resize': {
        this.#processes.get(message.pid)?.resize(Number(message.cols), Number(message.rows));

        return {};
      }
      case 'kill': {
        this.#processes.get(message.pid)?.kill();

        return {};
      }
      default: {
        throw new Error(`Unknown request: ${op}`);
      }
    }
  }

  async #spawn({ command, terminal }) {
    if (this.#processes.size >= MAX_PROCESSES) {
      throw new Error('Too many things are running in this project');
    }

    if (!terminal) {
      requireString(command, 'command');
    }

    const pid = this.#nextPid++;
    const handle = await this.#driver.spawn(command, { terminal });

    this.#processes.set(pid, handle);

    handle.onData((data) => {
      this.#broadcast({ ev: 'output', pid, data });

      for (const port of extractPorts(data)) {
        this.#waitForPort(port);
      }
    });

    handle.onExit((code) => {
      this.#processes.delete(pid);
      this.#broadcast({ ev: 'exit', pid, code });
      this.#checkPorts();
    });

    return pid;
  }

  /** A process mentioned a local address; announce it once something really answers there. */
  async #waitForPort(port) {
    if (this.ports.has(port) || this.#pendingPorts.has(port)) {
      return;
    }

    this.#pendingPorts.add(port);

    const deadline = Date.now() + PORT_WAIT_MS;

    try {
      while (Date.now() < deadline && !this.#stopped && this.#processes.size > 0) {
        const host = await findListeningHost(this.#driver.hosts, port);

        if (host) {
          this.ports.set(port, host);
          this.#broadcast({ ev: 'port', type: 'open', port, url: this.#previewUrl(this.previewId, port) });

          return;
        }

        await new Promise((resolve) => setTimeout(resolve, PORT_RETRY_MS));
      }
    } finally {
      this.#pendingPorts.delete(port);
    }
  }

  async #checkPorts() {
    for (const port of [...this.ports.keys()]) {
      const host = await findListeningHost(this.#driver.hosts, port);

      if (host) {
        this.ports.set(port, host);
      } else if (this.ports.delete(port)) {
        this.#broadcast({ ev: 'port', type: 'close', port });
      }
    }
  }

  #closeAllPorts() {
    for (const port of this.ports.keys()) {
      this.#broadcast({ ev: 'port', type: 'close', port });
    }

    this.ports.clear();
  }

  #killAll() {
    for (const handle of this.#processes.values()) {
      handle.kill();
    }
  }

  #broadcast(message) {
    for (const connection of this.#connections) {
      this.#send(connection, message);
    }
  }

  #send(connection, message) {
    if (connection.readyState === 1) {
      connection.send(JSON.stringify(message));
    }
  }
}

function requireString(value, name) {
  if (typeof value !== 'string' || !value) {
    throw new Error(`Missing ${name}`);
  }

  return value;
}
