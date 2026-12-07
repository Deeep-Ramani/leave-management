import { env } from '../../../config/env.js';
import { LocalStorageService } from './local-storage.service.js';
import type { StorageService } from './storage.service.interface.js';

const loadS3Adapter = async (): Promise<StorageService> => {
  // The S3 adapter is an optional integration (integrations/s3). The specifier is a variable so the
  // core build neither type-checks it nor resolves the AWS SDK unless STORAGE_DRIVER=s3.
  const specifier = './s3-storage.service.js';
  try {
    const module = (await import(specifier)) as { S3StorageService: new () => StorageService };
    return new module.S3StorageService();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code?.startsWith('ERR_MODULE_NOT_FOUND')) {
      throw new Error(
        'STORAGE_DRIVER=s3 but the S3 integration is not installed. ' +
          'Follow integrations/s3/README.md (copy the adapter and `pnpm add` the AWS SDK packages).',
        { cause: error },
      );
    }
    throw error;
  }
};

/** The only place that knows which storage backend is in use (STORAGE_DRIVER). */
const createStorageService = async (): Promise<StorageService> =>
  env.STORAGE_DRIVER === 's3' ? loadS3Adapter() : new LocalStorageService();

export const storageService: StorageService = await createStorageService();
export type { StorageService, UploadableFile, UploadResult } from './storage.service.interface.js';
