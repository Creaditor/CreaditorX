import { connect } from 'node:net';

const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;
const LOCAL_URL = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})/g;

/**
 * Dev servers announce themselves ("Local: http://localhost:5173/"). Returns the ports
 * mentioned in a piece of process output. They are only candidates: the caller still
 * checks that something really listens there.
 */
export function extractPorts(text) {
  const ports = new Set();

  for (const match of text.replace(ANSI, '').matchAll(LOCAL_URL)) {
    const port = Number(match[1]);

    if (port > 0 && port < 65536) {
      ports.add(port);
    }
  }

  return [...ports];
}

function canConnect(host, port, timeoutMs = 1000) {
  return new Promise((resolve) => {
    const socket = connect({ host, port });

    const done = (ok) => {
      socket.destroy();
      resolve(ok);
    };

    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * Finds which of the given addresses accepts connections on the port (a dev server
 * bound to "localhost" may listen on IPv4 or IPv6 only). Returns the host or undefined.
 */
export async function findListeningHost(hosts, port) {
  for (const host of hosts) {
    if (await canConnect(host, port)) {
      return host;
    }
  }

  return undefined;
}
