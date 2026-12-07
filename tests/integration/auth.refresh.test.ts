import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';

const register = (email: string) =>
  request(app)
    .post('/api/v1/auth/register')
    .send({ name: 'Refresh', email, password: 'password123' });

const refresh = (refreshToken: string) =>
  request(app).post('/api/v1/auth/refresh').send({ refreshToken });

describe('POST /api/v1/auth/refresh', () => {
  it('rotates: returns a new pair, and the new refresh token works', async () => {
    const registered = await register('refresh@example.com');
    const first = registered.body.data.refreshToken as string;

    const res = await refresh(first);
    assert.strictEqual(res.status, 200);
    assert.ok(res.body.data.accessToken);
    assert.notStrictEqual(res.body.data.refreshToken, first);

    const again = await refresh(res.body.data.refreshToken as string);
    assert.strictEqual(again.status, 200);
  });

  it('detects reuse of a rotated token and revokes the whole session family', async () => {
    const registered = await register('reuse@example.com');
    const original = registered.body.data.refreshToken as string;

    const rotated = await refresh(original);
    const latest = rotated.body.data.refreshToken as string;

    // An attacker replays the old token...
    const replay = await refresh(original);
    assert.strictEqual(replay.status, 401);
    assert.strictEqual(replay.body.code, 'REFRESH_TOKEN_REUSED');

    // ...so even the legitimate latest token is now dead.
    const victim = await refresh(latest);
    assert.strictEqual(victim.status, 401);
    assert.strictEqual(victim.body.code, 'REFRESH_TOKEN_REUSED');
  });

  it('rejects an unknown refresh token', async () => {
    const res = await refresh('not-a-real-token');
    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'INVALID_REFRESH_TOKEN');
  });

  it('rejects an access token used in place of a refresh token', async () => {
    const registered = await register('refresh2@example.com');
    const res = await refresh(registered.body.data.accessToken as string);

    assert.strictEqual(res.status, 401);
    assert.strictEqual(res.body.code, 'INVALID_REFRESH_TOKEN');
  });
});
