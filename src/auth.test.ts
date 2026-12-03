import test from 'node:test';
import assert from 'node:assert/strict';
import type { Request } from 'express';
import { TOKEN_HEADER, assertGameAccess, issueGameToken, tokenMatches } from './auth';
import { HttpError } from './errors';
import type { GameState } from './gameState';

const fakeRequest = (headers: Record<string, string>): Request =>
  ({ header: (name: string) => headers[name.toLowerCase()] }) as unknown as Request;

test('issued tokens are unique, random and stored only as a hash', () => {
  const a = issueGameToken();
  const b = issueGameToken();
  assert.notEqual(a.token, b.token);
  assert.equal(a.token.length, 64);
  assert.notEqual(a.hash, a.token);
});

test('only the matching token is accepted', () => {
  const { token, hash } = issueGameToken();
  assert.equal(tokenMatches({ tokenHash: hash }, token), true);
  assert.equal(tokenMatches({ tokenHash: hash }, `${token}0`), false);
  assert.equal(tokenMatches({ tokenHash: hash }, issueGameToken().token), false);
  assert.equal(tokenMatches({ tokenHash: hash }, undefined), false);
  assert.equal(tokenMatches({ tokenHash: hash }, ''), false);
});

test('a game without a token hash can never be accessed', () => {
  assert.equal(tokenMatches({}, 'anything'), false);
});

test('assertGameAccess answers 401 when the header is missing or wrong', () => {
  const { token, hash } = issueGameToken();
  const game = { tokenHash: hash } as GameState;
  assert.doesNotThrow(() => assertGameAccess(game, fakeRequest({ [TOKEN_HEADER]: token })));
  const bad: Record<string, string>[] = [{}, { [TOKEN_HEADER]: 'nope' }, { [TOKEN_HEADER]: 'x'.repeat(500) }];
  for (const headers of bad) {
    assert.throws(
      () => assertGameAccess(game, fakeRequest(headers)),
      (error) => error instanceof HttpError && error.status === 401,
    );
  }
});
