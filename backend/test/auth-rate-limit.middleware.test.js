import test from 'node:test';
import assert from 'node:assert/strict';
import { createIpRateLimiter } from '../src/middlewares/auth-rate-limit.middleware.js';

const response = () => {
  const result = { headers: {}, statusCode: 200, body: null };
  return {
    result,
    setHeader(name, value) {
      result.headers[name] = value;
      return this;
    },
    status(code) {
      result.statusCode = code;
      return this;
    },
    json(body) {
      result.body = body;
      return this;
    },
  };
};

test('IP rate limiter rejects requests over the limit and resets after the window', () => {
  let timestamp = 10_000;
  const limiter = createIpRateLimiter({ limit: 2, windowMs: 60_000, now: () => timestamp });
  let nextCalls = 0;

  limiter({ ip: '203.0.113.1' }, response(), () => { nextCalls += 1; });
  limiter({ ip: '203.0.113.1' }, response(), () => { nextCalls += 1; });
  const blockedResponse = response();
  limiter({ ip: '203.0.113.1' }, blockedResponse, () => { nextCalls += 1; });

  assert.equal(nextCalls, 2);
  assert.equal(blockedResponse.result.statusCode, 429);
  assert.equal(blockedResponse.result.headers['Retry-After'], '60');

  timestamp += 60_000;
  limiter({ ip: '203.0.113.1' }, response(), () => { nextCalls += 1; });
  assert.equal(nextCalls, 3);
});
