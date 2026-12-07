import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';

// Runs against the default local storage driver (STORAGE_DRIVER=local) writing to a temp dir,
// so this exercises the real upload middleware, controller and StorageService — no mocks.
const uploadDir = await mkdtemp(path.join(tmpdir(), 'uploads-test-'));
process.env.STORAGE_DRIVER = 'local';
process.env.LOCAL_UPLOAD_DIR = uploadDir;

// A real 1x1 PNG — uploads are checked by their actual bytes, not just the Content-Type.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

// Imported dynamically so the env overrides above are in place before config loads.
let app: typeof import('../../src/app.js').app;
let loginAs: typeof import('../helpers/auth.js').loginAs;

before(async () => {
  ({ app } = await import('../../src/app.js'));
  ({ loginAs } = await import('../helpers/auth.js'));
});

after(async () => {
  await rm(uploadDir, { recursive: true, force: true });
});

describe('File upload API', () => {
  it('uploads a single file', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app)
      .post('/api/v1/files')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', PNG, {
        filename: 'photo.png',
        contentType: 'image/png',
      });

    assert.strictEqual(res.status, 201);
    assert.ok(res.body.data.file.key);
    assert.ok(res.body.data.file.url.includes(`/api/v1/files/content/${res.body.data.file.key}`));

    const path = new URL(res.body.data.file.url).pathname;
    const anonymous = await request(app).get(path);
    assert.strictEqual(anonymous.status, 401);

    const download = await request(app).get(path).set('Authorization', `Bearer ${token}`);
    assert.strictEqual(download.status, 200);
    assert.deepStrictEqual(download.body, PNG);
    assert.strictEqual(res.body.data.file.originalName, 'photo.png');
  });

  it('uploads multiple files', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app)
      .post('/api/v1/files/multiple')
      .set('Authorization', `Bearer ${token}`)
      .attach('files', PNG, { filename: 'a.png', contentType: 'image/png' })
      .attach('files', PNG, { filename: 'b.png', contentType: 'image/png' });

    assert.strictEqual(res.status, 201);
    assert.strictEqual(res.body.data.files.length, 2);
  });

  it('rejects an unsupported file type', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app)
      .post('/api/v1/files')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('not-an-image'), {
        filename: 'doc.txt',
        contentType: 'text/plain',
      });

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'UNSUPPORTED_FILE_TYPE');
  });

  it('rejects a file whose bytes do not match its declared image type', async () => {
    const { token } = await loginAs('employee');

    const res = await request(app)
      .post('/api/v1/files')
      .set('Authorization', `Bearer ${token}`)
      .attach('file', Buffer.from('#!/bin/sh\necho pwned'), {
        filename: 'evil.png',
        contentType: 'image/png',
      });

    assert.strictEqual(res.status, 400);
    assert.strictEqual(res.body.code, 'UNSUPPORTED_FILE_TYPE');
  });

  it('returns 404 for a missing file and rejects path traversal', async () => {
    const { token } = await loginAs('employee');
    const get = (p: string) => request(app).get(p).set('Authorization', `Bearer ${token}`);

    const missing = await get('/api/v1/files/content/uploads/nope.png');
    assert.strictEqual(missing.status, 404);
    assert.strictEqual(missing.body.code, 'FILE_NOT_FOUND');

    const traversal = await get('/api/v1/files/content/..%2F..%2Fpackage.json');
    assert.strictEqual(traversal.status, 404);
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .post('/api/v1/files')
      .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' });

    assert.strictEqual(res.status, 401);
  });
});
