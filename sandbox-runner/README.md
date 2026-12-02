# CreaditorX sandbox runner

Runs users' projects on our own servers and serves their live previews. It replaces the
in-browser WebContainer, which cannot run inside a partner iframe. The design and the
remaining steps are in [`docs/SANDBOX_PLAN.md`](../docs/SANDBOX_PLAN.md).

> **Status: development only.** The only driver so far is `process`, which runs project
> commands as plain processes on this machine with **no isolation**. It refuses to start
> with `NODE_ENV=production`. The container driver (Docker + gVisor) is the next step.

## Run it locally

```bash
cd sandbox-runner
npx pnpm@9.4.0 install --ignore-workspace
cp .env.example .env      # set SANDBOX_TICKET_SECRET (same value as in CreaditorX's .env)
node src/index.js         # listens on :4100
```

In CreaditorX's `.env` set `SANDBOX_RUNNER_URL=http://localhost:4100` and the same
`SANDBOX_TICKET_SECRET`.

Previews are served on `http://<id>-<port>.localhost:4100`. Browsers resolve `*.localhost`
to this machine by themselves, so no DNS setup is needed. When viewing over SSH, forward
port 4100 as well.

## How it works

- **Tickets.** The CreaditorX server checks who the user is and signs a 5-minute ticket
  naming the user and one project (`app/lib/.server/sandbox-ticket.ts`). The browser opens
  a WebSocket to `/ws` and sends the ticket first. The runner trusts nothing else.
- **One sandbox per project**, stored under `SANDBOX_DATA_DIR/<hash of user + project>`.
  The user id is part of the folder name, so a ticket can only reach its holder's files.
- **Protocol** (JSON over the WebSocket): `writeFile`, `mkdir`, `spawn`, `input`, `resize`,
  `kill` requests; `files`, `output`, `exit` and `port` events.
- **Previews.** When a command prints a local address and something really listens there,
  the port becomes `<id>-<port>.<preview domain>`, proxied to the project including the
  live-reload WebSocket. The id is random and is the only key to the preview.
- **Lifecycle.** A new page load stops what the project was running and keeps its files and
  installed packages; the app then replays the conversation. With no browser connected the
  project sleeps after `SANDBOX_IDLE_MINUTES`. Each user has one running project. Folders
  nobody opened for `SANDBOX_RETENTION_DAYS` are deleted; the chat can rebuild them.

## Tests

```bash
node --test src/runner.test.js
```

## Known limits of the `process` driver

- No isolation, no CPU, memory, disk or network limits.
- Ports are found by reading command output, so a server that prints no address gets no preview.
- If the runner is killed, the programs it started keep running and must be stopped by hand.
- On Windows, commands run through `cmd.exe`, so bash-only syntax in a command fails.
