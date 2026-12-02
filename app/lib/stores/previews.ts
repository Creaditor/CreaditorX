import { atom } from 'nanostores';
import type { SandboxClient } from '~/lib/sandbox';

export interface PreviewInfo {
  port: number;
  ready: boolean;
  baseUrl: string;
}

export class PreviewsStore {
  #availablePreviews = new Map<number, PreviewInfo>();
  #sandbox: SandboxClient;

  previews = atom<PreviewInfo[]>([]);

  constructor(sandbox: SandboxClient) {
    this.#sandbox = sandbox;

    this.#init();
  }

  #init() {
    this.#sandbox.onPort(({ port, type, url = '' }) => {
      let previewInfo = this.#availablePreviews.get(port);

      if (type === 'close') {
        if (previewInfo) {
          this.#availablePreviews.delete(port);
          this.previews.set(this.previews.get().filter((preview) => preview.port !== port));
        }

        return;
      }

      const previews = this.previews.get();

      if (!previewInfo) {
        previewInfo = { port, ready: true, baseUrl: url };
        this.#availablePreviews.set(port, previewInfo);
        previews.push(previewInfo);
      }

      previewInfo.ready = true;
      previewInfo.baseUrl = url;

      this.previews.set([...previews]);
    });
  }
}
