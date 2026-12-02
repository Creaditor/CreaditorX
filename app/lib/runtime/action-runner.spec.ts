import { describe, expect, it } from 'vitest';
import { ActionRunner } from './action-runner';
import type { ActionCallbackData } from './message-parser';
import type { SandboxClient } from '~/lib/sandbox';
import type { BoltAction } from '~/types/actions';

/** A sandbox that records what happens, where every file write takes a moment. */
function fakeSandbox() {
  const log: string[] = [];

  const sandbox = {
    fs: {
      mkdir: async () => undefined,
      writeFile: async (path: string, content: string) => {
        await new Promise((resolve) => setTimeout(resolve, 20));
        log.push(`write ${path}: ${content}`);
      },
    },
    spawn: async (command: string) => {
      log.push(`run ${command}`);

      return {
        // like a dev server: it never ends
        exit: new Promise<number>(() => undefined),
        onOutput: () => undefined,
        write: () => undefined,
        resize: () => undefined,
        kill: () => undefined,
      };
    },
  } as unknown as SandboxClient;

  return { sandbox, log };
}

let nextId = 0;

function submit(runner: ActionRunner, action: BoltAction) {
  const data: ActionCallbackData = { artifactId: 'a', messageId: 'm', actionId: String(nextId++), action };

  runner.addAction(data);
  runner.runAction(data);
}

const file = (filePath: string, content: string): BoltAction => ({ type: 'file', filePath, content });
const shell = (content: string): BoltAction => ({ type: 'shell', content });

describe('ActionRunner', () => {
  it('replays a conversation in order, so the newest version of a file wins', async () => {
    const { sandbox, log } = fakeSandbox();

    // a reopened project: both messages are submitted at once
    const first = new ActionRunner(sandbox);

    submit(first, file('package.json', '{}'));
    submit(first, file('index.html', 'version 1'));
    submit(first, shell('npm install && npm run dev'));

    const second = new ActionRunner(sandbox, first);

    submit(second, file('index.html', 'version 2'));

    await expect.poll(() => log.length).toBe(4);

    expect(log).toEqual([
      'write package.json: {}',
      'write index.html: version 1',
      'run npm install && npm run dev',
      'write index.html: version 2',
    ]);
  });

  it('does not wait for the dev server of an earlier message', async () => {
    const { sandbox, log } = fakeSandbox();
    const first = new ActionRunner(sandbox);

    submit(first, shell('npm run dev'));

    const second = new ActionRunner(sandbox, first);

    submit(second, file('index.html', 'new'));

    const third = new ActionRunner(sandbox, second);

    submit(third, file('style.css', 'body {}'));

    await expect.poll(() => log).toEqual(['run npm run dev', 'write index.html: new', 'write style.css: body {}']);
  });
});
