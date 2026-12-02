import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import { BusyError, SandboxManager } from './manager.js';
import { parsePreviewHost, proxyHttp, proxyUpgrade, sendAsleepPage, sendStartingPage } from './proxy.js';
import { verifyTicket } from './ticket.js';

const HELLO_TIMEOUT_MS = 10 * 1000;
const PING_MS = 30 * 1000;
const MAX_MESSAGE_BYTES = 10 * 1024 * 1024;
const MAX_BACKLOG = 200;

/** close codes the app understands */
const CLOSE = { auth: 4401, busy: 4429, failed: 4500 };

/**
 * One server, two jobs, told apart by the host name:
 *  - <previewId>-<port>.<previewDomain>: the live preview of a project
 *  - anything else: the control connection the CreaditorX app opens (/ws)
 */
export function createRunner(config) {
  const manager = new SandboxManager(config);
  const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MESSAGE_BYTES });

  const previewTarget = (req) => {
    const preview = parsePreviewHost(req.headers.host, config.previewDomain);

    if (!preview) {
      return undefined;
    }

    const sandbox = manager.findByPreviewId(preview.previewId);
    const host = sandbox?.ports.get(preview.port);

    return { sandbox, target: host ? { host, port: preview.port } : undefined };
  };

  const server = createServer((req, res) => {
    const preview = previewTarget(req);

    if (preview) {
      if (!preview.sandbox) {
        sendAsleepPage(res);
      } else if (!preview.target) {
        sendStartingPage(res);
      } else {
        proxyHttp(req, res, preview.target);
      }

      return;
    }

    if (req.url === '/healthz') {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: true, running: manager.runningCount }));

      return;
    }

    res.writeHead(404).end();
  });

  server.on('upgrade', (req, socket, head) => {
    const preview = previewTarget(req);

    if (preview) {
      if (preview.target) {
        proxyUpgrade(req, socket, head, preview.target);
      } else {
        socket.destroy();
      }

      return;
    }

    const origin = (req.headers.origin ?? '').toLowerCase();
    const originAllowed = config.allowedOrigins.length === 0 || config.allowedOrigins.includes(origin);

    if (new URL(req.url, 'http://runner').pathname !== '/ws' || !originAllowed) {
      socket.destroy();

      return;
    }

    wss.handleUpgrade(req, socket, head, (connection) => control(connection));
  });

  /** The app's control connection: first message is the ticket, then requests. */
  function control(connection) {
    let sandbox;
    let joining = false;

    // requests that arrive while the sandbox is still being opened wait here
    const backlog = [];

    connection.isAlive = true;
    connection.on('pong', () => (connection.isAlive = true));

    const helloTimer = setTimeout(() => connection.close(CLOSE.auth, 'no ticket'), HELLO_TIMEOUT_MS);

    connection.on('message', async (raw) => {
      let message;

      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }

      if (sandbox) {
        sandbox.handle(connection, message);

        return;
      }

      if (joining) {
        if (backlog.length < MAX_BACKLOG) {
          backlog.push(message);
        }

        return;
      }

      if (message.op !== 'hello') {
        return;
      }

      joining = true;
      clearTimeout(helloTimer);

      let ticket;

      try {
        ticket = await verifyTicket(String(message.ticket ?? ''), config.ticketSecret);
      } catch {
        connection.close(CLOSE.auth, 'bad ticket');

        return;
      }

      try {
        const opened = await manager.open(ticket.userId, ticket.projectId);

        if (connection.readyState !== 1) {
          manager.released(opened.sandbox);

          return;
        }

        await opened.sandbox.attach(connection, { fresh: message.fresh !== false, resumed: opened.resumed });
        sandbox = opened.sandbox;

        for (const queued of backlog.splice(0)) {
          sandbox.handle(connection, queued);
        }
      } catch (error) {
        console.error('Could not open sandbox:', error);
        connection.close(error instanceof BusyError ? CLOSE.busy : CLOSE.failed, 'could not open');
      }
    });

    connection.on('close', () => {
      clearTimeout(helloTimer);

      if (sandbox) {
        sandbox.detach(connection);
        manager.released(sandbox);
      }
    });

    connection.on('error', () => {});
  }

  // drop connections whose browser vanished without saying goodbye
  const pingTimer = setInterval(() => {
    for (const connection of wss.clients) {
      if (!connection.isAlive) {
        connection.terminate();
        continue;
      }

      connection.isAlive = false;
      connection.ping();
    }
  }, PING_MS);

  pingTimer.unref();

  return {
    server,
    manager,
    async close() {
      clearInterval(pingTimer);

      for (const connection of wss.clients) {
        connection.terminate();
      }

      await manager.sleepAll();
      await new Promise((resolve) => server.close(resolve));
    },
  };
}
