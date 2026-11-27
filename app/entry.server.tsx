import { PassThrough } from 'node:stream';
import { createReadableStreamFromReadable, type AppLoadContext, type EntryContext } from '@remix-run/node';
import { RemixServer } from '@remix-run/react';
import { isbot } from 'isbot';
import { renderToPipeableStream } from 'react-dom/server';
import { renderHeadToString } from 'remix-island';
import { Head } from './root';
import { applySecurityHeaders } from '~/lib/.server/security-headers';
import { detectLocale, getDirection } from '~/lib/i18n/locales';
import { themeStore } from '~/lib/stores/theme';

const ABORT_DELAY = 30_000;

export default function handleRequest(
  request: Request,
  responseStatusCode: number,
  responseHeaders: Headers,
  remixContext: EntryContext,
  _loadContext: AppLoadContext,
) {
  // bots get the fully rendered page; browsers get it streamed as soon as the shell is ready
  const waitForAll = isbot(request.headers.get('user-agent') || '');
  const locale = detectLocale(new URL(request.url), request.headers.get('Accept-Language'));

  return new Promise<Response>((resolve, reject) => {
    let shellRendered = false;

    const { pipe, abort } = renderToPipeableStream(<RemixServer context={remixContext} url={request.url} />, {
      [waitForAll ? 'onAllReady' : 'onShellReady']() {
        shellRendered = true;

        const head = renderHeadToString({ request, remixContext, Head });
        const body = new PassThrough();

        body.write(
          `<!DOCTYPE html><html lang="${locale}" dir="${getDirection(locale)}" data-theme="${themeStore.value}"><head>${head}</head><body><div id="root" class="w-full h-full">`,
        );

        const tail = new PassThrough();
        tail.on('end', () => body.end('</div></body></html>'));
        tail.pipe(body, { end: false });

        responseHeaders.set('Content-Type', 'text/html; charset=utf-8');
        applySecurityHeaders(responseHeaders);

        resolve(
          new Response(createReadableStreamFromReadable(body), {
            headers: responseHeaders,
            status: responseStatusCode,
          }),
        );

        pipe(tail);
      },
      onShellError(error: unknown) {
        reject(error);
      },
      onError(error: unknown) {
        responseStatusCode = 500;

        // errors after the shell is sent are already reflected in the stream; just log them
        if (shellRendered) {
          console.error(error);
        }
      },
    });

    setTimeout(abort, ABORT_DELAY);
  });
}
