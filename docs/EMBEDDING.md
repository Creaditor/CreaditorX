# Embedding CreaditorX in a partner product

CreaditorX has no login page. It runs inside a Creaditor partner product (SendMsg, ...)
that already knows who the user is, and signs in with the same **Creaditor embed token**
that cdtr-studio uses. All products therefore share one set of users.

## How sign-in works

1. The partner page loads CreaditorX in an iframe using `embed.js`.
2. CreaditorX tells the page it is ready.
3. The page calls its `tokenProvider`, which asks the partner's **own server** for a token.
4. The partner server gets a token from the Creaditor API:
   `POST https://api.creaditor.ai/v1/cdtrEmbedToken` (authenticated as the user), with
   `allowed_origins` set to the partner page's origin.
5. The page hands the token to the iframe with `postMessage`, only to the CreaditorX origin.
6. CreaditorX sends it with every request; its server checks the signature, expiry,
   and that the token is being used from one of its `allowed_origins`.
7. Two minutes before the token expires (or if the server rejects it), CreaditorX asks
   the page for a new one, and step 3 repeats.

The token lives only in memory. It is never written to a URL, cookie, or browser storage.

## Partner page

```html
<div id="creaditorx" style="height: 800px"></div>
<script src="https://YOUR-CREADITORX-HOST/embed.js"></script>
<script>
  CreaditorX.mount({
    container: '#creaditorx',
    url: 'https://YOUR-CREADITORX-HOST/',
    tokenProvider: async ({ forceRefresh }) => {
      // your server endpoint that returns a Creaditor embed token for the signed-in user
      const r = await fetch('/your/mint-endpoint', { method: 'POST', body: JSON.stringify({ forceRefresh }) });
      return (await r.json()).token;
    },
    lang: 'he', // optional: interface language ('en' or 'he'); defaults to the browser language
    onError: (error) => console.error(error), // optional

    // optional: show your product's logo in place of the CreaditorX one
    logo: '/images/your-logo.png',
    logoDark: '/images/your-logo-on-dark.png', // optional: used in dark mode
    brandName: 'Your product', // optional: read out by screen readers
  });
</script>
```

### Your own logo

With `logo`, CreaditorX shows your logo at the top instead of its own. The address may be
relative to your page. Use an image that works about 32 pixels tall and up to 176 wide;
SVG or a PNG at twice that size looks sharp. If your logo is dark, also give `logoDark`
(a light version), because users can switch CreaditorX to dark mode. If the image cannot
be loaded, the CreaditorX logo is shown.

If your page already shows your logo right next to CreaditorX (a side menu, a top bar),
pass `logo: false` and CreaditorX shows no logo at all. SendMsg does this.

### SendMsg

SendMsg already has the server part: `functionMaster.aspx/MintCdtrEmbedToken`, used today by the
Business AI widget (`studioTokenProvider` in `admin.master`). It mints the token with
`allowed_origins` set to the panel's own origin and caches it per session. Reuse it as is:

```js
tokenProvider: async ({ forceRefresh } = {}) => {
  const r = await fetch('/functionMaster.aspx/MintCdtrEmbedToken', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ forceRefresh: !!forceRefresh }),
  });
  if (!r.ok) throw new Error('MintCdtrEmbedToken failed: ' + r.status);
  const { d } = await r.json();
  return d;
},
```

## CreaditorX server settings

| Variable | Meaning |
| --- | --- |
| `EMBED_TOKEN_SECRET` | Same value as `EMBED_TOKEN_SECRET` in the Creaditor API. Without it every AI request is refused. |
| `EMBED_ALLOWED_ORIGINS` | Comma-separated partner sites allowed to show CreaditorX in an iframe, e.g. `https://panel.sendmsg.co.il`. |
| `ANTHROPIC_API_KEY` | Key for the AI. |
| `CREADITOR_API_URL` | Creaditor API address (e.g. `https://api.creaditor.ai`). Projects are saved there, per user, through `/v1/creaditorx/projects`. |

## Local testing

1. Put a test value in `EMBED_TOKEN_SECRET` in `.env`.
2. `node scripts/mint-dev-token.mjs http://localhost:4000` prints a token valid for one hour
   that may be used from `http://localhost:4000`.
3. Serve a page on `http://localhost:4000` that mounts CreaditorX with a `tokenProvider`
   returning that token, and add `http://localhost:4000` to `EMBED_ALLOWED_ORIGINS`.
