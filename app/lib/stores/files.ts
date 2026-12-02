import { map, type MapStore } from 'nanostores';
import * as nodePath from 'node:path';
import type { SandboxClient, SandboxFileEvent } from '~/lib/sandbox';
import { computeFileModifications } from '~/utils/diff';
import { createScopedLogger } from '~/utils/logger';
import { unreachable } from '~/utils/unreachable';

const logger = createScopedLogger('FilesStore');

export interface File {
  type: 'file';
  content: string;
  isBinary: boolean;
}

export interface Folder {
  type: 'folder';
}

type Dirent = File | Folder;

export type FileMap = Record<string, Dirent | undefined>;

export class FilesStore {
  #sandbox: SandboxClient;

  /**
   * Tracks the number of files without folders.
   */
  #size = 0;

  /**
   * @note Keeps track all modified files with their original content since the last user message.
   * Needs to be reset when the user sends another message and all changes have to be submitted
   * for the model to be aware of the changes.
   */
  #modifiedFiles: Map<string, string> = import.meta.hot?.data.modifiedFiles ?? new Map();

  /**
   * Map of files that matches the state of the sandbox.
   */
  files: MapStore<FileMap> = import.meta.hot?.data.files ?? map({});

  get filesCount() {
    return this.#size;
  }

  constructor(sandbox: SandboxClient) {
    this.#sandbox = sandbox;

    if (import.meta.hot) {
      import.meta.hot.data.files = this.files;
      import.meta.hot.data.modifiedFiles = this.#modifiedFiles;
    }

    this.#sandbox.onFiles((events) => this.#processEvents(events));
  }

  getFile(filePath: string) {
    const dirent = this.files.get()[filePath];

    if (dirent?.type !== 'file') {
      return undefined;
    }

    return dirent;
  }

  getFileModifications() {
    return computeFileModifications(this.files.get(), this.#modifiedFiles);
  }

  resetFileModifications() {
    this.#modifiedFiles.clear();
  }

  async saveFile(filePath: string, content: string) {
    try {
      const relativePath = nodePath.relative(this.#sandbox.workdir, filePath);

      if (!relativePath) {
        throw new Error(`EINVAL: invalid file path, write '${relativePath}'`);
      }

      const oldContent = this.getFile(filePath)?.content;

      if (!oldContent) {
        unreachable('Expected content to be defined');
      }

      await this.#sandbox.fs.writeFile(relativePath, content);

      if (!this.#modifiedFiles.has(filePath)) {
        this.#modifiedFiles.set(filePath, oldContent);
      }

      // we immediately update the file and don't rely on the `change` event coming from the watcher
      this.files.setKey(filePath, { type: 'file', content, isBinary: false });

      logger.info('File updated');
    } catch (error) {
      logger.error('Failed to update file content\n\n', error);

      throw error;
    }
  }

  #processEvents(events: SandboxFileEvent[]) {
    for (const { type, path, content = '', binary = false } of events) {
      // remove any trailing slashes
      const sanitizedPath = path.replace(/\/+$/g, '');

      switch (type) {
        case 'add_dir': {
          this.files.setKey(sanitizedPath, { type: 'folder' });
          break;
        }
        case 'remove_dir': {
          for (const [direntPath, dirent] of Object.entries(this.files.get())) {
            if (direntPath === sanitizedPath || direntPath.startsWith(`${sanitizedPath}/`)) {
              if (dirent?.type === 'file') {
                this.#size--;
              }

              this.files.setKey(direntPath, undefined);
            }
          }

          break;
        }
        case 'add_file':
        case 'change': {
          // after a reconnect the sandbox lists every file again, so only count the new ones
          if (this.files.get()[sanitizedPath]?.type !== 'file') {
            this.#size++;
          }

          // binary files arrive without content: the editor does not show or edit them
          this.files.setKey(sanitizedPath, { type: 'file', content, isBinary: binary });

          break;
        }
        case 'remove_file': {
          if (this.files.get()[sanitizedPath]?.type === 'file') {
            this.#size--;
          }

          this.files.setKey(sanitizedPath, undefined);
          break;
        }
      }
    }
  }
}
