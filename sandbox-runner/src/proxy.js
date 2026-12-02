import { request } from 'node:http';
import { connect } from 'node:net';

/**
 * Preview addresses look like <previewId>-<port>.<previewDomain>.
 * Returns { previewId, port } or undefined when the host is not a preview address.
 */
export function parsePreviewHost(host, previewDomain) {
  const match = /^([a-f0-9]{32})-(\d{2,5})\.(.+)$/.exec((host ?? '').toLowerCase());

  if (!match || match[3] !== previewDomain) {
    return undefined;
  }

  return { previewId: match[1], port: Number(match[2]) };
}

function page(res, status, title, body, { retry = false } = {}) {
  res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
      (retry ? '<meta http-equiv="refresh" content="2">' : '') +
      `<title>${title}</title></head>` +
      `<body style="margin:0;height:100vh;display:grid;place-items:center;font-family:system-ui,sans-serif;color:#555;text-align:center">` +
      `<div><h1 style="font-size:18px;color:#222">${title}</h1><p>${body}</p></div></body></html>`,
  );
}

export function sendAsleepPage(res) {
  page(res, 404, 'This preview is asleep', 'Open the project in CreaditorX to wake it up.');
}

export function sendStartingPage(res) {
  page(res, 502, 'Almost there', 'The app is still starting.', { retry: true });
}

/**
 * Dev servers refuse requests for host names they do not know, so the request is
 * presented as a plain local one.
 */
function forwardedHeaders(req, port) {
  return { ...req.headers, host: `localhost:${port}` };
}

export function proxyHttp(req, res, { host, port }) {
  const upstream = request(
    { host, port, method: req.method, path: req.url, headers: forwardedHeaders(req, port) },
    (upstreamRes) => {
      res.writeHead(upstreamRes.statusCode ?? 502, upstreamRes.headers);
      upstreamRes.pipe(res);
    },
  );

  upstream.on('error', () => {
    if (res.headersSent) {
      res.destroy();
    } else {
      sendStartingPage(res);
    }
  });

  req.pipe(upstream);
}

/** WebSocket (live reload) pass-through: replay the upgrade request, then pipe both ways. */
export function proxyUpgrade(req, socket, head, { host, port }) {
  const upstream = connect({ host, port }, () => {
    const lines = [`${req.method} ${req.url} HTTP/1.1`];

    for (const [name, value] of Object.entries(forwardedHeaders(req, port))) {
      for (const single of Array.isArray(value) ? value : [value]) {
        lines.push(`${name}: ${single}`);
      }
    }

    upstream.write(`${lines.join('\r\n')}\r\n\r\n`);

    if (head?.length) {
      upstream.write(head);
    }

    upstream.pipe(socket);
    socket.pipe(upstream);
  });

  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
}
