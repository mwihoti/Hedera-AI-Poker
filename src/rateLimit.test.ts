import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { HttpError } from './errors';
import { rateLimit } from './rateLimit';

function run(limiter: ReturnType<typeof rateLimit>, ip: string) {
  const headers: Record<string, string> = {};
  const res = { setHeader: (name: string, value: string) => { headers[name] = value; } } as unknown as Response;
  let error: unknown;
  limiter({ ip } as Request, res, (err?: unknown) => { error = err; });
  return { error, headers };
}

test('allows up to max requests then answers 429 with Retry-After', () => {
  let time = 1_000;
  const limiter = rateLimit({ windowMs: 60_000, max: 3, now: () => time });
  for (let i = 0; i < 3; i += 1) assert.equal(run(limiter, '1.1.1.1').error, undefined);
  const blocked = run(limiter, '1.1.1.1');
  assert.ok(blocked.error instanceof HttpError && blocked.error.status === 429);
  assert.equal(blocked.headers['Retry-After'], '60');
  assert.equal(blocked.headers['RateLimit-Remaining'], '0');
  time += 30_000;
  assert.equal(run(limiter, '1.1.1.1').error instanceof HttpError, true, 'still inside the window');
});

test('the window resets after windowMs', () => {
  let time = 0;
  const limiter = rateLimit({ windowMs: 1_000, max: 1, now: () => time });
  assert.equal(run(limiter, 'a').error, undefined);
  assert.ok(run(limiter, 'a').error instanceof HttpError);
  time = 1_001;
  assert.equal(run(limiter, 'a').error, undefined);
});

test('clients are limited independently', () => {
  const limiter = rateLimit({ windowMs: 60_000, max: 1, now: () => 0 });
  assert.equal(run(limiter, 'a').error, undefined);
  assert.ok(run(limiter, 'a').error instanceof HttpError);
  assert.equal(run(limiter, 'b').error, undefined);
});
