import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { env } from '../../src/config/env.js';
import { closeRedis, getRedis, isRedisHealthy } from '../../src/config/redis.js';
import { createRedisRateLimitStore } from '../../src/common/middlewares/redis-rate-limit-store.js';
import { app } from '../../src/app.js';

// Needs a reachable Redis at REDIS_URL (CI runs a service container; locally see README).
describe('Redis integration', () => {
  after(async () => {
    await closeRedis();
  });

  it('connects and answers PING', async () => {
    assert.strictEqual(await getRedis().ping(), 'PONG');
    assert.strictEqual(await isRedisHealthy(), true);
  });

  it('the Redis rate-limit store counts hits per key and expires them', async () => {
    const store = createRedisRateLimitStore(`rl:test:${String(Date.now())}:`);
    store.init?.({ windowMs: 60_000 } as never);
    const first = await store.increment('203.0.113.7');
    const second = await store.increment('203.0.113.7');
    assert.strictEqual(first.totalHits, 1);
    assert.strictEqual(second.totalHits, 2);
    assert.ok(second.resetTime && second.resetTime.getTime() > Date.now());
    await store.resetKey('203.0.113.7');
    assert.strictEqual((await store.increment('203.0.113.7')).totalHits, 1);
  });

  it('/health/ready reports Redis as connected when it is in use', async () => {
    assert.strictEqual(env.REDIS_IN_USE, true, 'run with RATE_LIMIT_STORE=redis');
    const res = await request(app).get('/health/ready');
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.body.data.redis, 'connected');
  });
});
