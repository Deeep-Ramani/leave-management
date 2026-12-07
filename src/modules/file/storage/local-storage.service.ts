import { randomUUID } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../../config/env.js';
import type { StorageService, UploadableFile, UploadResult } from './storage.service.interface.js';

/** Authenticated route that serves local files (see file.routes.ts). */
export const LOCAL_DOWNLOAD_PATH = '/api/v1/files/content';

const sanitizeFileName = (name: string): string => name.replace(/[^a-zA-Z0-9._-]/g, '_');

/** Stores files on local disk; they are served only through the authenticated download route. Keys use the same `folder/uuid-name` shape as the S3 adapter. */
export class LocalStorageService implements StorageService {
  private readonly root: string;

  constructor(
    rootDir: string = env.LOCAL_UPLOAD_DIR,
    private readonly baseUrl: string = env.APP_URL,
  ) {
    this.root = path.resolve(rootDir);
  }

  /** Resolves a key to an absolute path, rejecting anything that escapes the upload root. */
  resolvePath(key: string): string {
    const target = path.resolve(this.root, key);
    if (!target.startsWith(this.root + path.sep)) {
      throw new Error('Invalid storage key');
    }
    return target;
  }

  async upload(file: UploadableFile, folder = 'uploads'): Promise<UploadResult> {
    const key = `${sanitizeFileName(folder)}/${randomUUID()}-${sanitizeFileName(file.originalName)}`;
    const target = this.resolvePath(key);

    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, file.buffer);

    return { key, url: await this.getUrl(key) };
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolvePath(key), { force: true });
  }

  async getUrl(key: string): Promise<string> {
    this.resolvePath(key);
    const encoded = key.split('/').map(encodeURIComponent).join('/');
    return `${this.baseUrl}${LOCAL_DOWNLOAD_PATH}/${encoded}`;
  }
}
