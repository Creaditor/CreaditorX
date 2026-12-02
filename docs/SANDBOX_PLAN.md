# Sandbox plan: run user projects on our own servers

Status (2026-12-02): steps 1 and 2 are built and work on a development machine **without isolation** (the `process` driver). The container driver, and with it steps 0, 3 (warm containers, npm cache) and 4, still need a Linux server. The decisions at the end are still open.

## Why

Today every project runs inside the user's browser with StackBlitz WebContainer. That has to go:

- It does not start inside the SendMsg iframe (it needs a "cross-origin isolated" page, which an embedded page cannot be). Confirmed in a real browser.
- It is a closed StackBlitz service, not something we host. Its licence terms for commercial use also need checking; replacing it removes the question.
- It cannot produce the built site we will need for publishing (step 4).

## What the user will notice

Nothing new to learn. They chat, the preview appears. Differences:

- It works inside SendMsg.
- Closing the tab and coming back later reopens the project quickly instead of rebuilding it from scratch.
- A project left idle goes to sleep and takes a few seconds to wake up ("Waking up your project...").

## How it works

```
Browser (CreaditorX in the partner iframe)
   |  1. "open sandbox for project X"  (embed token, as today)
   v
CreaditorX server  -- checks the user owns project X, signs a 5-minute ticket
   |
   |  2. browser connects straight to the runner with the ticket (WebSocket)
   v
Sandbox runner (new service, on a dedicated Linux server)
   |-- one locked-down container per open project
   |-- writes files, runs commands, reports file changes and open ports
   '-- preview proxy:  https://<random-id>-<port>.<preview domain>  ->  the container
```

### 1. Sandbox runner (new service)

A small Node.js service in this repo (`sandbox-runner/`, own Dockerfile), the only thing that talks to Docker.

- **One container per open project**, from an image we build: Node 22, npm/pnpm, bash, and a pre-installed starter (Vite + React + Tailwind) so most projects need no install step.
- **Protocol** over one WebSocket: write file, make folder, run command (streamed output, stop, terminal input/resize), file-change events, port open/close events.
- **Preview proxy**: routes `https://<random-id>-<port>.<preview domain>` to the right container, including the live-reload WebSocket. The id is long and random, so the link itself is the key (an iframe cannot send a login).
- **Lifecycle**: sleep after 15 minutes without a connected browser; project files stay on the server's disk for 14 days so reopening is fast. If the files are gone, the project is rebuilt from the saved chat, exactly as happens today on every page load. The Creaditor API stays the source of truth; the sandbox server holds nothing we cannot lose.
- **Two modes**: `docker` for production, and `process` (no isolation, refuses to start in production) so development and demos keep working on the Windows PC, which has no Docker.

### 2. Changes in CreaditorX

The app touches WebContainer through a small surface, so the swap is contained:

| File | Change |
| --- | --- |
| `app/lib/webcontainer/` | Replaced by `app/lib/sandbox/`: a client with the same shape (`fs.writeFile`, `fs.mkdir`, `spawn`, file watcher, port events), plus reconnect |
| `app/lib/runtime/action-runner.ts` | `jsh -c` becomes `bash -lc`; otherwise unchanged |
| `app/lib/stores/files.ts`, `previews.ts`, `terminal.ts`, `app/utils/shell.ts` | Use the new client; drop the jsh-specific terminal handshake |
| `app/lib/.server/llm/prompts.ts` | Rewrite `<system_constraints>`: real Linux, real npm, the pre-installed starter, dev servers must listen on all interfaces |
| `app/lib/.server/security-headers.ts` | Remove the two cross-origin isolation headers (this is what breaks embedding); allow the preview domain |
| New `app/routes/api.sandbox.ts` | Checks project ownership through the Creaditor API, returns runner URL + ticket |
| `app/lib/i18n/en.ts`, `he.ts` | New states: starting, waking up, reconnecting, servers busy |
| `package.json` | Remove `@webcontainer/api` |

New server settings: `SANDBOX_RUNNER_URL`, `SANDBOX_TICKET_SECRET`, `SANDBOX_PREVIEW_DOMAIN`.

### 3. Security

This service runs code written by an AI on behalf of anonymous-to-us end users. Treat all of it as hostile.

- **Dedicated server.** Nothing else lives on it: no API, no database, no secrets except the ticket key.
- **Strong isolation.** Containers run under gVisor (a hardened container runtime from Google that works on an ordinary VPS), as a non-root user, with no extra privileges.
- **Limits per sandbox**: 1 CPU, 1.5 GB memory, 2 GB disk, 256 processes.
- **Limits per user**: one running sandbox; opening a second project puts the first to sleep. A global cap with a friendly "busy, try again in a minute" message.
- **Network**: sandboxes cannot reach our internal network at all. Outbound internet only to an allowlist (npm registry and the Creaditor API). This blocks spam, scanning and mining-pool traffic. Apps that call other services from the visitor's browser are unaffected.
- **Preview on a separate domain** from the app and from creaditor.ai / sendmsg, so project code can never read the user's session.
- **Tickets**: signed, 5 minutes, bound to one user and one project.

### 4. Capacity (estimates, to be measured in step 0)

- A running project with a dev server uses roughly 0.5 to 1 GB of memory.
- A 16 GB / 8 CPU server should hold about 12 to 20 projects open at the same moment. Sleeping projects cost only disk.
- Scaling later means adding servers; the ticket already tells the browser which runner to use.

## Alternatives considered

| Option | Verdict |
| --- | --- |
| Bundle in the browser (Sandpack-style) | No server cost, but no real npm, no build output for publishing. Rejected |
| Hosted sandboxes (E2B cloud, Vercel, Cloudflare) | Fastest to ship, but not on our servers. Rejected by the self-hosting requirement |
| Self-hosted E2B / Firecracker micro-VMs | Strongest isolation, but needs bare-metal or nested virtualisation and far more operations work. Revisit only if gVisor proves insufficient |
| Plain Docker without gVisor | Simpler, weaker. Acceptable for the step 0 test only |

## Steps

| # | What | Result you can see | Rough size |
| --- | --- | --- | --- |
| 0 | Proof on a real Linux server: container + gVisor + preview proxy with live reload inside a nested iframe. Measure start time and memory | A test page that shows a live Vite app from our server inside an iframe | 1-2 days |
| 1 | Runner: protocol, containers, limits, sleep/wake, preview proxy, `process` mode, tests | Runner passes its test suite | ~1 week |
| 2 | CreaditorX swap: new client, prompt, headers, ticket route, i18n | Full chat-to-preview demo over SSH, then inside the SendMsg page | ~1 week |
| 3 | Fast reopen (skip replay when files are still there), warm containers, npm cache | Reopen in seconds | 2-3 days |
| 4 | Hardening: network allowlist, quotas, load test, monitoring, deployment guide | Ready for real users | 3-4 days |

Publishing (step 4 of the product plan) then reuses the sandbox: run the build inside it and upload the output folder to R2.

## Decisions needed

1. **Server.** We deploy with CapRover, so Linux and Docker are already there. The runner can be a normal CapRover app that is given access to Docker and starts the sandbox containers itself. Open point: it should run on a **second server added to CapRover as a worker node**, not on the server that runs the API and database (suggested start: 8 CPU / 16 GB / 160 GB SSD, Ubuntu 24.04). gVisor has to be installed once on that server by someone with root access. To verify in step 0: wildcard preview addresses through CapRover's nginx.
2. **Preview domain.** A separate domain (not creaditor.ai, not a SendMsg domain) with wildcard DNS pointing at that server, for example `*.cxpreview.app`.
3. **Network allowlist.** OK that sandboxes can reach only npm and the Creaditor API?
4. **Limits.** One running project per user, sleep after 15 minutes, files kept 14 days. OK?
5. **Isolation level.** gVisor as recommended?
