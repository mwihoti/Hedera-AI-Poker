import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { createErrorHandler } from './errorHandler';
import { HttpError } from './errors';

function handle(error: unknown, options: { production?: boolean } = {}) {
  const logged: unknown[][] = [];
  const handler = createErrorHandler({ ...options, log: (...args) => logged.push(args) });
  let status = 0;
  let body: { error?: string } = {};
  const res = {
    headersSent: false,
    status(code: number) { status = code; return this; },
    json(payload: { error?: string }) { body = payload; return this; },
  } as unknown as Response;
  handler(error, {} as Request, res, () => undefined);
  return { status, body, logged };
}

test('HttpError keeps its status and message', () => {
  assert.deepEqual(handle(new HttpError(404, 'nope')), { status: 404, body: { error: 'nope' }, logged: [] });
});

test('validation errors are 400 with a readable summary', () => {
  const parsed = z.object({ playerAccountId: z.string().regex(/^0\.0\.\d+$/) }).safeParse({ playerAccountId: 'x' });
  assert.equal(parsed.success, false);
  const result = handle(parsed.error);
  assert.equal(result.status, 400);
  assert.match(result.body.error ?? '', /playerAccountId/);
});

test('body-parser style client errors keep their 4xx status', () => {
  const tooLarge = Object.assign(new Error('request entity too large'), { status: 413 });
  assert.equal(handle(tooLarge).status, 413);
  const badJson = Object.assign(new SyntaxError('Unexpected token'), { status: 400 });
  assert.deepEqual(handle(badJson).body, { error: 'Bad request' });
});

test('unexpected errors are 500, logged, and hidden in production', () => {
  const secret = new Error('POT_PRIVATE_KEY is required in .env');
  const production = handle(secret, { production: true });
  assert.equal(production.status, 500);
  assert.equal(production.body.error, 'Internal server error');
  assert.equal(production.logged.length, 1);
  assert.equal(handle(secret, { production: false }).body.error, secret.message);
});
