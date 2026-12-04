/**
 * CreaditorX embed script for partner products (SendMsg, ...).
 *
 * See docs/EMBEDDING.md for how to use it. The token is handed to the iframe with
 * postMessage, only to the CreaditorX origin, and never put in a URL.
 */
(function () {
  'use strict';

  var MESSAGE = {
    READY: 'creaditorx:ready',
    TOKEN_REQUEST: 'creaditorx:token-request',
    TOKEN: 'creaditorx:token',
    TOKEN_ERROR: 'creaditorx:token-error',
  };

  function resolveContainer(container) {
    var element = typeof container === 'string' ? document.querySelector(container) : container;

    if (!element) {
      throw new Error('CreaditorX: container not found');
    }

    return element;
  }

  function mount(options) {
    if (!options || !options.url || typeof options.tokenProvider !== 'function') {
      throw new Error('CreaditorX.mount needs { container, url, tokenProvider }');
    }

    var container = resolveContainer(options.container);
    var appUrl = new URL(options.url, window.location.href);
    var appOrigin = appUrl.origin;

    // interface language, e.g. 'he' or 'en'; defaults to the visitor's browser language
    if (options.lang) {
      appUrl.searchParams.set('lang', options.lang);
    }

    /**
     * Optional: the partner's own logo, shown in place of the CreaditorX one, or
     * `logo: false` for no logo. Addresses may be relative to the partner page; they are
     * sent to the iframe as full addresses.
     */
    function absoluteUrl(value) {
      try {
        return value ? new URL(value, window.location.href).href : undefined;
      } catch (error) {
        return undefined;
      }
    }

    var brand;

    if (options.logo === false) {
      // no logo at all, for a page that already shows its own
      brand = { logo: false };
    } else if (options.logo) {
      brand = { logo: absoluteUrl(options.logo), logoDark: absoluteUrl(options.logoDark), name: options.brandName };
    }

    var iframe = document.createElement('iframe');
    iframe.src = appUrl.href;
    iframe.title = options.title || 'CreaditorX';
    iframe.allow = 'clipboard-read; clipboard-write';
    iframe.style.width = '100%';
    iframe.style.height = '100%';
    iframe.style.border = '0';

    function send(message) {
      if (iframe.contentWindow) {
        iframe.contentWindow.postMessage(message, appOrigin);
      }
    }

    function deliverToken(forceRefresh) {
      Promise.resolve()
        .then(() => {
          return options.tokenProvider({ forceRefresh: !!forceRefresh });
        })
        .then((token) => {
          if (typeof token !== 'string' || !token) {
            throw new Error('tokenProvider returned no token');
          }

          send({ type: MESSAGE.TOKEN, token, brand });
        })
        .catch((error) => {
          send({ type: MESSAGE.TOKEN_ERROR });

          if (typeof options.onError === 'function') {
            options.onError(error);
          } else if (window.console) {
            console.error('CreaditorX:', error);
          }
        });
    }

    function onMessage(event) {
      // only listen to our own iframe, served from the expected origin
      if (event.source !== iframe.contentWindow || event.origin !== appOrigin) {
        return;
      }

      var data = event.data || {};

      if (data.type === MESSAGE.READY) {
        deliverToken(false);
      } else if (data.type === MESSAGE.TOKEN_REQUEST) {
        deliverToken(!!data.forceRefresh);
      }
    }

    window.addEventListener('message', onMessage);
    container.appendChild(iframe);

    return {
      iframe,
      destroy() {
        window.removeEventListener('message', onMessage);
        iframe.remove();
      },
    };
  }

  window.CreaditorX = { mount };
})();
