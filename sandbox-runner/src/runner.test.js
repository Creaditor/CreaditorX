import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, mkdir, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { SignJWT } from 'jose';
import WebSocket from 'ws';
import { loadConfig } from './config.js';
import { extractPorts } from './ports.js';
import { parsePreviewHost } from './proxy.js';
import { createRunner } from './server.js';
import { TICKET_AUDIENCE } from './ticket.js';

const SECRET = 'test-secret';
const PREVIEW_DOMAIN = 'preview.test';

let runner;
let dataDir;
let port;

function ticket({ user = 'user-1', project = 'project-1', secret = SECRET, ttl = 60 } = {}) {
  return new SignJWT({ pid: project })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user)
    .setAudience(TICKET_AUDIENCE)
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttl)
    .sign(new TextEncoder().encode(secret));
}

/** A tiny stand-in for the app's side of the connection. */
async function connectClient(hello) {
  const socket = new WebSocket(`ws://localhost:${port}/ws`);
  const messages = [];
  const waiters = [];
  let nextId = 1;

  socket.on('message', (raw) => {
    const message = JSON.parse(raw.toString());

    messages.push(message);

    for (const waiter of [...waiters]) {
      if (waiter.match(message)) {
        waiters.splice(waiters.indexOf(waiter), 1);
        waiter.resolve(message);
      }
    }
  });

  const waitFor = (match, timeoutMs = 20000) => {
    const seen = messages.find(match);

    if (seen) {
      return Promise.resolve(seen);
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Timed out waiting for a message')), timeoutMs);

      waiters.push({ match, resolve: (message) => (clearTimeout(timer), resolve(message)) });
    });
  };

  const closed = new Promise((resolve) => socket.on('close', (code) => resolve(code)));

  await new Promise((resolve, reject) => {
    socket.on('open', resolve);
    socket.on('error', reject);
  });

  socket.send(JSON.stringify({ op: 'hello', ...hello }));

  return {
    socket,
    messages,
    waitFor,
    closed,
    call(op, params = {}) {
      const id = nextId++;

      socket.send(JSON.stringify({ id, op, ...params }));

      return waitFor((message) => message.id === id);
    },
  };
}

function previewGet(previewId, previewPort, path = '/') {
  return new Promise((resolve, reject) => {
    const req = request(
      { host: 'localhost', port, path, headers: { host: `${previewId}-${previewPort}.${PREVIEW_DOMAIN}` } },
      (res) => {
        let body = '';

        res.on('data', (chunk) => (body += chunk));
        res.on('end', () => resolve({ status: res.statusCode, body }));
      },
    );

    req.on('error', reject);
    req.end();
  });
}

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'cx-runner-'));

  const config = loadConfig({
    SANDBOX_TICKET_SECRET: SECRET,
    SANDBOX_DATA_DIR: dataDir,
    SANDBOX_PREVIEW_DOMAIN: PREVIEW_DOMAIN,
  });

  runner = createRunner(config);
  await new Promise((resolve) => runner.server.listen(0, resolve));
  port = runner.server.address().port;
});

after(async () => {
  await runner.close();
  await rm(dataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
});

test('extractPorts finds local addresses, also through terminal colours', () => {
  assert.deepEqual(extractPorts('  ➜  Local:   http://localhost:\x1b[1m5173\x1b[22m/'), [5173]);
  assert.deepEqual(extractPorts('listening on http://127.0.0.1:3000 and http://[::1]:3001'), [3000, 3001]);
  assert.deepEqual(extractPorts('see https://example.com:8080/docs'), []);
});

test('parsePreviewHost accepts only well-formed preview addresses on our domain', () => {
  const id = 'a'.repeat(32);

  assert.deepEqual(parsePreviewHost(`${id}-5173.preview.test`, 'preview.test'), { previewId: id, port: 5173 });
  assert.equal(parsePreviewHost(`${id}-5173.evil.test`, 'preview.test'), undefined);
  assert.equal(parsePreviewHost(`short-5173.preview.test`, 'preview.test'), undefined);
  assert.equal(parsePreviewHost(undefined, 'preview.test'), undefined);
});

test('the process driver refuses to run in production', () => {
  assert.throws(() => loadConfig({ SANDBOX_TICKET_SECRET: SECRET, NODE_ENV: 'production' }), /development only/);
  assert.throws(() => loadConfig({}), /SANDBOX_TICKET_SECRET/);
});

test('a connection without a valid ticket is closed', async () => {
  const forged = await connectClient({ ticket: await ticket({ secret: 'someone-elses-secret' }) });

  assert.equal(await forged.closed, 4401);

  const expired = await connectClient({ ticket: await ticket({ ttl: -60 }) });

  assert.equal(await expired.closed, 4401);
});

test('files, commands and the live preview work end to end', async () => {
  const client = await connectClient({ ticket: await ticket(), fresh: true });
  const ready = await client.waitFor((message) => message.ev === 'ready');

  assert.equal(ready.workdir, '/home/project');
  assert.equal(ready.resumed, false);

  // writing a file is reported back as a file event with its content
  const written = await client.call('writeFile', {
    path: 'src/server.js',
    content: `
      import { createServer } from 'node:http';
      const server = createServer((req, res) => res.end('hello from ' + req.headers.host + req.url));
      server.listen(0, '127.0.0.1', () => console.log('ready on http://localhost:' + server.address().port));
    `,
  });

  assert.equal(written.ok, true);

  const added = await client.waitFor(
    (message) => message.ev === 'files' && message.events.some((event) => event.path === '/home/project/src/server.js'),
  );
  const fileEvent = added.events.find((event) => event.path === '/home/project/src/server.js');

  assert.match(fileEvent.content, /createServer/);
  assert.equal(fileEvent.binary, false);

  // paths may not leave the project
  const escape = await client.call('writeFile', { path: '../../outside.txt', content: 'x' });

  assert.equal(escape.ok, false);
  assert.match(escape.error, /outside the project/);

  // a command's output is streamed, and its exit code reported
  const echo = await client.call('spawn', { command: 'echo one && echo two' });
  const echoExit = await client.waitFor((message) => message.ev === 'exit' && message.pid === echo.pid);
  const echoed = client.messages
    .filter((message) => message.ev === 'output' && message.pid === echo.pid)
    .map((message) => message.data)
    .join('');

  assert.equal(echoExit.code, 0);
  assert.match(echoed, /one\s+two/);

  // a server started by the project becomes a preview address
  const serve = await client.call('spawn', { command: 'node src/server.js' });
  const opened = await client.waitFor((message) => message.ev === 'port' && message.type === 'open');
  const { previewId } = runner.manager.findByPreviewId(new URL(opened.url).hostname.split('-')[0]);

  assert.equal(opened.url, `http://${previewId}-${opened.port}.${PREVIEW_DOMAIN}`);

  const page = await previewGet(previewId, opened.port, '/some/page');

  assert.equal(page.status, 200);
  assert.equal(page.body, `hello from localhost:${opened.port}/some/page`);

  // unknown preview ids, and ports the project did not open, are not proxied
  assert.equal((await previewGet('b'.repeat(32), opened.port)).status, 404);
  assert.equal((await previewGet(previewId, port)).status, 502);

  // a second browser connection (a dropped connection coming back) sees the same project
  const second = await connectClient({ ticket: await ticket(), fresh: false });
  const secondReady = await second.waitFor((message) => message.ev === 'ready');

  assert.equal(secondReady.resumed, true);
  await second.waitFor((message) => message.ev === 'port' && message.type === 'open' && message.port === opened.port);
  await second.waitFor(
    (message) => message.ev === 'files' && message.events.some((event) => event.path === '/home/project/src/server.js'),
  );
  second.socket.close();

  // stopping the server closes the preview
  await client.call('kill', { pid: serve.pid });
  await client.waitFor((message) => message.ev === 'exit' && message.pid === serve.pid);
  await client.waitFor((message) => message.ev === 'port' && message.type === 'close' && message.port === opened.port);

  client.socket.close();
});

test('a new page load stops what was running but keeps the files', async () => {
  const first = await connectClient({ ticket: await ticket({ project: 'reload' }), fresh: true });

  await first.waitFor((message) => message.ev === 'ready');
  await first.call('writeFile', { path: 'keep.txt', content: 'still here' });

  const sleeper = await first.call('spawn', { command: 'node -e "setInterval(() => {}, 1000)"' });

  const second = await connectClient({ ticket: await ticket({ project: 'reload' }), fresh: true });

  await second.waitFor((message) => message.ev === 'ready');
  await first.waitFor((message) => message.ev === 'exit' && message.pid === sleeper.pid);

  const snapshot = await second.waitFor((message) => message.ev === 'files');

  assert.ok(snapshot.events.some((event) => event.path === '/home/project/keep.txt' && event.content === 'still here'));

  first.socket.close();
  second.socket.close();
});

test('stopping a command also stops the programs it started', async () => {
  const client = await connectClient({ ticket: await ticket({ project: 'tree' }), fresh: true });

  // like "npm run dev": the command starts another program, and that one is the server
  await client.call('writeFile', {
    path: 'child.js',
    content: `
      import { createServer } from 'node:http';
      const server = createServer((req, res) => res.end('child'));
      server.listen(0, '127.0.0.1', () => console.log('http://localhost:' + server.address().port));
    `,
  });
  await client.call('writeFile', {
    path: 'parent.js',
    content: `
      import { spawn } from 'node:child_process';
      spawn(process.execPath, ['child.js'], { stdio: 'inherit' });
      setInterval(() => {}, 1000);
    `,
  });

  const parent = await client.call('spawn', { command: 'node parent.js' });
  const opened = await client.waitFor((message) => message.ev === 'port' && message.type === 'open');

  await client.call('kill', { pid: parent.pid });
  await client.waitFor((message) => message.ev === 'exit' && message.pid === parent.pid);
  await client.waitFor((message) => message.ev === 'port' && message.type === 'close' && message.port === opened.port);

  // a terminal can be opened and answers
  const terminal = await client.call('spawn', { command: '', terminal: { cols: 80, rows: 20 } });

  assert.equal(terminal.ok, true);
  await client.call('input', { pid: terminal.pid, data: 'echo term-$((40+2))-%OS%\r' });
  await client.waitFor(
    (message) => message.ev === 'output' && message.pid === terminal.pid && /term-(42|.*Windows_NT)/.test(message.data),
  );
  await client.call('kill', { pid: terminal.pid });

  client.socket.close();
});

test('requests sent right after the ticket are not lost while the project opens', async () => {
  const client = await connectClient({ ticket: await ticket({ project: 'eager' }), fresh: true });

  // no waiting for "ready": this is what the app does when it replays a conversation
  const results = await Promise.all([
    client.call('writeFile', { path: 'a.txt', content: 'a' }),
    client.call('writeFile', { path: 'b.txt', content: 'b' }),
    client.call('spawn', { command: 'echo hi' }),
  ]);

  assert.deepEqual(
    results.map((result) => result.ok),
    [true, true, true],
  );

  client.socket.close();
});

test('users are separated, and each has one running project', async () => {
  const mine = await connectClient({ ticket: await ticket({ user: 'alice', project: 'shop' }), fresh: true });

  await mine.waitFor((message) => message.ev === 'ready');
  await mine.call('writeFile', { path: 'secret.txt', content: 'alice only' });

  // the same project id under another user is a different, empty project
  const theirs = await connectClient({ ticket: await ticket({ user: 'bob', project: 'shop' }), fresh: true });

  await theirs.waitFor((message) => message.ev === 'ready');

  const theirFiles = await theirs.waitFor((message) => message.ev === 'files');

  assert.deepEqual(theirFiles.events, []);

  // alice opening a second project puts her first one to sleep
  const other = await connectClient({ ticket: await ticket({ user: 'alice', project: 'blog' }), fresh: true });

  await other.waitFor((message) => message.ev === 'ready');
  assert.equal(await mine.closed, 4001);

  theirs.socket.close();
  other.socket.close();
});

test('cleanup deletes only project folders nobody opened for a long time', async () => {
  const stale = join(dataDir, 'c'.repeat(32));
  const recent = join(dataDir, 'd'.repeat(32));
  const day = 24 * 60 * 60 * 1000;

  await mkdir(stale, { recursive: true });
  await mkdir(recent, { recursive: true });
  await writeFile(join(stale, 'meta.json'), JSON.stringify({ lastUsed: Date.now() - 15 * day }));
  await writeFile(join(recent, 'meta.json'), JSON.stringify({ lastUsed: Date.now() - 13 * day }));

  const removed = await runner.manager.sweep();

  assert.deepEqual(removed, ['c'.repeat(32)]);
  await assert.rejects(readFile(join(stale, 'meta.json')));
  assert.ok(await readFile(join(recent, 'meta.json')));
});
