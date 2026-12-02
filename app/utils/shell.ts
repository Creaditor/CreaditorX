import type { SandboxClient } from '~/lib/sandbox';
import type { ITerminal } from '~/types/terminal';

/** Opens an interactive terminal in the project's sandbox and wires it to the on-screen one. */
export async function newShellProcess(sandbox: SandboxClient, terminal: ITerminal) {
  // fallback size in case the terminal is not visible yet
  const process = await sandbox.spawn('', {
    terminal: {
      cols: terminal.cols ?? 80,
      rows: terminal.rows ?? 15,
    },
  });

  process.onOutput((data) => terminal.write(data));
  terminal.onData((data) => process.write(data));

  return process;
}
