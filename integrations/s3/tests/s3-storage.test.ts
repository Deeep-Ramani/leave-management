import { describe, it, mock, before } from 'node:test';
import assert from 'node:assert/strict';

// The AWS SDK is mocked, so this exercises only the adapter's own logic.
const sendMock = mock.fn(async (_command: unknown) => ({}));
const commands: { type: string; input: Record<string, unknown> }[] = [];

const clientConfigs: Record<string, unknown>[] = [];

class FakeS3Client {
  send = sendMock;
  constructor(config: Record<string, unknown>) {
    clientConfigs.push(config);
  }
}
const fakeCommand = (type: string) =>
  class {
    constructor(public input: Record<string, unknown>) {
      commands.push({ type, input });
    }
  };

mock.module('@aws-sdk/client-s3', {
  namedExports: {
    S3Client: FakeS3Client,
    PutObjectCommand: fakeCommand('put'),
    GetObjectCommand: fakeCommand('get'),
    DeleteObjectCommand: fakeCommand('delete'),
  },
});
mock.module('@aws-sdk/s3-request-presigner', {
  namedExports: {
    getSignedUrl: mock.fn(async () => 'https://example-bucket.s3.amazonaws.com/signed-url'),
  },
});

// Imported after the mocks are registered (a static import would load the real SDK first).
let S3StorageService: typeof import('../../src/modules/file/storage/s3-storage.service.js').S3StorageService;

before(async () => {
  ({ S3StorageService } = await import('../../src/modules/file/storage/s3-storage.service.js'));
});

describe('S3StorageService', () => {
  it('uploads with a folder/uuid-name key and returns a signed URL', async () => {
    const { key, url } = await new S3StorageService().upload({
      buffer: Buffer.from('x'),
      originalName: 'my photo.png',
      mimeType: 'image/png',
    });

    assert.match(key, /^uploads\/[0-9a-f-]{36}-my_photo\.png$/);
    assert.strictEqual(url, 'https://example-bucket.s3.amazonaws.com/signed-url');
    assert.strictEqual(commands.find(c => c.type === 'put')?.input.Key, key);
  });

  it('uses static credentials only when both keys are set, and omits them otherwise', async () => {
    new S3StorageService();
    assert.ok(clientConfigs.at(-1)?.credentials);

    const { env } = await import('../../src/config/env.js');
    const saved = { ...env };
    Object.assign(env, {
      CLOUD_STORAGE_ACCESS_KEY: undefined,
      CLOUD_STORAGE_SECRET_KEY: undefined,
    });
    try {
      new S3StorageService();
      assert.strictEqual('credentials' in (clientConfigs.at(-1) ?? {}), false);
    } finally {
      Object.assign(env, saved);
    }
  });

  it('uses a custom endpoint with path-style addressing when configured', async () => {
    const { env } = await import('../../src/config/env.js');
    Object.assign(env, { CLOUD_STORAGE_ENDPOINT: 'http://localhost:9000' });
    try {
      new S3StorageService();
      assert.strictEqual(clientConfigs.at(-1)?.endpoint, 'http://localhost:9000');
      assert.strictEqual(clientConfigs.at(-1)?.forcePathStyle, true);
    } finally {
      Object.assign(env, { CLOUD_STORAGE_ENDPOINT: undefined });
    }
  });

  it('signs GET URLs with an attachment Content-Disposition and a clean filename', async () => {
    await new S3StorageService().getUrl(
      'uploads/11111111-2222-3333-4444-555555555555-my_photo.png',
    );
    const get = commands.filter(c => c.type === 'get').at(-1);
    assert.strictEqual(
      get?.input.ResponseContentDisposition,
      'attachment; filename="my_photo.png"',
    );
  });

  it('deletes by key', async () => {
    await new S3StorageService().delete('uploads/abc.png');
    assert.strictEqual(commands.find(c => c.type === 'delete')?.input.Key, 'uploads/abc.png');
  });
});
