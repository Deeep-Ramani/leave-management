import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app } from '../../src/app.js';

describe('Rate limiting', () => {
  it('returns 429 after exceeding the auth rate limit (10 requests / 15 min, shared by register/login/refresh)', async () => {
    let lastStatus = 200;

    for (let i = 0; i < 11; i += 1) {
      const res = await request(app)
        .post('/api/v1/auth/login')
        .send({ email: 'rate-limit@example.com', password: 'wrong-password' });
      lastStatus = res.status;
    }

    assert.strictEqual(lastStatus, 429);
  });
});
