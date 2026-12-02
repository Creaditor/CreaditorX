import { spawn as spawnChild, execFile } from 'node:child_process';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { delimiter, dirname, relative, resolve, sep } from 'node:path';
import { watch } from 'chokidar';

/** the path the app (and the AI) sees, wherever the files really live */
export const WORK_DIR = '/home/project';

const IGNORED = new Set(['node_modules', '.git']);
const MAX_FILE_BYTES = 1024 * 1024;
const MAX_SNAPSHOT_ENTRIES = 5000;

// never hand our own secrets to project code
const SECRET_ENV = /SECRET|TOKEN|API_KEY|PASSWORD|MONGODB|REDIS/i;

let ptyModule;

async function loadPty() {
  if (ptyModule === undefined) {
    try {
      ptyModule = await import('node-pty');
    } catch {
      ptyModule = null;
    }
  }

  return ptyModule;
}

function isBinary(buffer) {
  if (buffer.subarray(0, 8000).includes(0)) {
    return true;
  }

  try {
    new TextDecoder('utf8', { fatal: true }).decode(buffer);

    return false;
  } catch {
    return true;
  }
}

function killTree(pid) {
  if (!pid) {
    return;
  }

  if (process.platform === 'win32') {
    execFile('taskkill', ['/pid', String(pid), '/T', '/F'], () => {});

    return;
  }

  try {
    // negative pid: the whole process group (the child is started detached)
    process.kill(-pid, 'SIGTERM');
    setTimeout(() => {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        // already gone
      }
    }, 2000).unref();
  } catch {
    // already gone
  }
}

/**
 * DEVELOPMENT ONLY. Runs project commands as plain processes in a folder on this
 * machine, with no isolation. It exists so the whole product can be built and demoed
 * on a computer without Docker. Production uses a container driver with the same shape.
 */
export class ProcessDriver {
  #root;
  #shell;
  #env;
  #watcher;

  constructor({ root, shell }) {
    this.#root = resolve(root);
    this.#shell = shell;

    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !SECRET_ENV.test(name)));

    this.#env = {
      ...env,
      PATH: [dirname(process.execPath), env.PATH ?? env.Path ?? ''].join(delimiter),
      npm_config_yes: 'true',
      BROWSER: 'none',
      NODE_ENV: 'development',
    };
    delete this.#env.Path;
    delete this.#env.PORT;
  }

  /** addresses where a server started by the project can be reached from the runner */
  get hosts() {
    return ['127.0.0.1', '::1'];
  }

  async start() {
    await mkdir(this.#root, { recursive: true });
  }

  async stop() {
    await this.#watcher?.close();
    this.#watcher = undefined;
  }

  /** Turns a project path (relative, or under /home/project) into a real path inside the project folder. */
  #real(path) {
    let rel = String(path).replaceAll('\\', '/');

    if (rel === WORK_DIR || rel.startsWith(`${WORK_DIR}/`)) {
      rel = rel.slice(WORK_DIR.length);
    }

    const real = resolve(this.#root, `./${rel}`);

    if (real !== this.#root && !real.startsWith(this.#root + sep)) {
      throw new Error(`Path is outside the project: ${path}`);
    }

    return real;
  }

  #virtual(realPath) {
    const rel = relative(this.#root, realPath).split(sep).join('/');

    return rel ? `${WORK_DIR}/${rel}` : WORK_DIR;
  }

  async writeFile(path, content) {
    const real = this.#real(path);

    if (real === this.#root) {
      throw new Error('Not a file path');
    }

    await mkdir(dirname(real), { recursive: true });
    await writeFile(real, content);
  }

  async mkdir(path) {
    await mkdir(this.#real(path), { recursive: true });
  }

  /**
   * Starts a command, or an interactive terminal when `terminal` is given.
   * Returns { onData, onExit, write, resize, kill }.
   */
  async spawn(command, { terminal } = {}) {
    if (terminal) {
      return this.#spawnTerminal(terminal);
    }

    const child = spawnChild(this.#shell, this.#shellArgs(command), {
      cwd: this.#root,
      env: this.#env,
      windowsHide: true,
      windowsVerbatimArguments: this.#isCmd,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const dataListeners = [];
    const exitListeners = [];
    let exited = false;

    const emit = (chunk) => dataListeners.forEach((listener) => listener(chunk.toString('utf8')));
    const finish = (code) => {
      if (!exited) {
        exited = true;
        exitListeners.forEach((listener) => listener(code));
      }
    };

    child.stdout.on('data', emit);
    child.stderr.on('data', emit);
    child.on('error', (error) => {
      emit(`${error.message}\n`);
      finish(127);
    });
    child.on('close', (code, signal) => finish(code ?? (signal ? 143 : 1)));

    return {
      onData: (listener) => dataListeners.push(listener),
      onExit: (listener) => exitListeners.push(listener),
      write: () => {},
      resize: () => {},
      kill: () => killTree(child.pid),
    };
  }

  get #isCmd() {
    return /(^|[\\/])cmd(\.exe)?$/i.test(this.#shell);
  }

  /**
   * On Windows the commands go through cmd.exe: with Git Bash in between, the programs
   * a command starts lose their link to it and can no longer be found to stop them.
   */
  #shellArgs(command) {
    if (!this.#isCmd) {
      return ['-c', command];
    }

    const oneLine = command
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .join(' && ');

    return ['/d', '/s', '/c', `"${oneLine}"`];
  }

  async #spawnTerminal({ cols, rows }) {
    const pty = await loadPty();

    if (!pty) {
      return {
        onData: (listener) => setTimeout(() => listener('The terminal is not available on this server.\r\n')),
        onExit: (listener) => setTimeout(() => listener(1), 10),
        write: () => {},
        resize: () => {},
        kill: () => {},
      };
    }

    const term = pty.spawn(this.#shell, [], {
      name: 'xterm-256color',
      cols: cols || 80,
      rows: rows || 15,
      cwd: this.#root,
      env: this.#env,
    });

    return {
      onData: (listener) => term.onData(listener),
      onExit: (listener) => term.onExit(({ exitCode }) => listener(exitCode)),
      write: (data) => term.write(data),
      resize: (newCols, newRows) => {
        try {
          term.resize(Math.max(2, newCols), Math.max(1, newRows));
        } catch {
          // the terminal already exited
        }
      },
      kill: () => {
        try {
          term.kill();
        } catch {
          // already exited
        }
      },
    };
  }

  async #describeFile(type, realPath) {
    const event = { type, path: this.#virtual(realPath), content: '', binary: false };

    try {
      const info = await stat(realPath);

      if (info.size > MAX_FILE_BYTES) {
        event.binary = true;

        return event;
      }

      const buffer = await readFile(realPath);

      if (isBinary(buffer)) {
        event.binary = true;
      } else {
        event.content = buffer.toString('utf8');
      }
    } catch {
      // deleted again before we could read it; the unlink event follows
      return undefined;
    }

    return event;
  }

  /** Every folder and file currently in the project (without node_modules and .git). */
  async snapshot() {
    const events = [];

    const walk = async (dir) => {
      const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);

      for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
        if (IGNORED.has(entry.name) || events.length >= MAX_SNAPSHOT_ENTRIES) {
          continue;
        }

        const realPath = resolve(dir, entry.name);

        if (entry.isDirectory()) {
          events.push({ type: 'add_dir', path: this.#virtual(realPath) });
          await walk(realPath);
        } else if (entry.isFile()) {
          const event = await this.#describeFile('add_file', realPath);

          if (event) {
            events.push(event);
          }
        }
      }
    };

    await walk(this.#root);

    return events;
  }

  /** Calls `listener(event)` for every change in the project from now on. */
  watch(listener) {
    const ignored = (path) => {
      const rel = relative(this.#root, path);

      return rel.split(sep).some((part) => IGNORED.has(part));
    };

    this.#watcher = watch(this.#root, { ignored, ignoreInitial: true });

    const fileEvent = (type) => async (path) => {
      const event = await this.#describeFile(type, path);

      if (event) {
        listener(event);
      }
    };

    this.#watcher
      .on('add', fileEvent('add_file'))
      .on('change', fileEvent('change'))
      .on('unlink', (path) => listener({ type: 'remove_file', path: this.#virtual(path) }))
      .on('addDir', (path) => {
        if (resolve(path) !== this.#root) {
          listener({ type: 'add_dir', path: this.#virtual(path) });
        }
      })
      .on('unlinkDir', (path) => listener({ type: 'remove_dir', path: this.#virtual(path) }))
      .on('error', () => {});

    return new Promise((done) => this.#watcher.once('ready', done));
  }
}
