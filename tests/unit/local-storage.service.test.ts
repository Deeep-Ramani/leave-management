import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LocalStorageService } from '../../src/modules/file/storage/local-storage.service.js';

describe('LocalStorageService', () => {
  let dir: string;
  let storage: LocalStorageService;

  before(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'local-storage-'));
    storage = new LocalStorageService(dir, 'http://localhost:5200');
  });

  after(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('stores a file under folder/uuid-sanitizedName and returns a URL', async () => {
    const buffer = Buffer.from('hello');
    const { key, url } = await storage.upload({
      buffer,
      originalName: 'my photo (1).png',
      mimeType: 'image/png',
    });

    assert.match(key, /^uploads\/[0-9a-f-]{36}-my_photo__1_\.png$/);
    assert.strictEqual(url, `http://localhost:5200/api/v1/files/content/${key}`);
    assert.deepStrictEqual(await readFile(path.join(dir, key)), buffer);
  });

  it('honours a custom folder', async () => {
    const { key } = await storage.upload(
      { buffer: Buffer.from('x'), originalName: 'a.txt', mimeType: 'text/plain' },
      'avatars',
    );
    assert.ok(key.startsWith('avatars/'));
  });

  it('deletes a file and tolerates a missing one', async () => {
    const { key } = await storage.upload({
      buffer: Buffer.from('x'),
      originalName: 'a.txt',
      mimeType: 'text/plain',
    });
    await storage.delete(key);
    await assert.rejects(access(path.join(dir, key)));
    await assert.doesNotReject(storage.delete(key));
  });

  it('rejects keys that escape the upload root', async () => {
    await assert.rejects(storage.delete('../outside.txt'), /Invalid storage key/);
    await assert.rejects(storage.getUrl('../../etc/passwd'), /Invalid storage key/);
    await assert.rejects(storage.delete('/etc/passwd'), /Invalid storage key/);
  });
});
