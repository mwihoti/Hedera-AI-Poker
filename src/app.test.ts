import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'http';
import type { AddressInfo } from 'net';
import { createApp } from './app';
import { TOKEN_HEADER, issueGameToken } from './auth';
import { createGameState, games, pendingTxs, queuePendingTx } from './gameState';

let server: Server;
let base: string;

before(async () => {
  server = createApp().listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

after(() => {
  server.close();
});

function seedGame() {
  games.clear();
  pendingTxs.clear();
  const { token, hash } = issueGameToken();
  const game = createGameState(undefined, undefined, hash);
  return { game, token };
}

test('health is public', async () => {
  const response = await fetch(`${base}/health`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
});

test('reading a table without the player token is rejected', async () => {
  const { game } = seedGame();
  const response = await fetch(`${base}/table/${game.id}`);
  assert.equal(response.status, 401);
});

test('a wrong token is rejected and the right token works', async () => {
  const { game, token } = seedGame();
  const wrong = await fetch(`${base}/table/${game.id}`, { headers: { [TOKEN_HEADER]: 'wrong' } });
  assert.equal(wrong.status, 401);
  const ok = await fetch(`${base}/table/${game.id}`, { headers: { [TOKEN_HEADER]: token } });
  assert.equal(ok.status, 200);
  const table = await ok.json();
  assert.equal(table.id, game.id);
  assert.equal('tokenHash' in table, false, 'the token hash must never be sent to clients');
  assert.equal('remainingDeck' in table, false);
});

test("a token for one game cannot open another game", async () => {
  const first = seedGame();
  const { token: otherToken, hash } = issueGameToken();
  const second = createGameState(undefined, undefined, hash);
  const response = await fetch(`${base}/table/${second.id}`, { headers: { [TOKEN_HEADER]: first.token } });
  assert.equal(response.status, 401);
  assert.notEqual(otherToken, first.token);
});

test('confirming a transaction requires the game token', async () => {
  const { game, token } = seedGame();
  const tx = queuePendingTx({ gameId: game.id, from: '0.0.1', to: '0.0.2', amountHbar: 0.5, purpose: 'buy-in' });
  const noToken = await fetch(`${base}/tx/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ txId: tx.txId }),
  });
  assert.equal(noToken.status, 401);
  assert.equal(pendingTxs.get(tx.txId)?.status, 'pending', 'an unauthorized confirm must not touch the transaction');
  assert.ok(token);
});

test('confirming an unknown transaction is a 404', async () => {
  seedGame();
  const response = await fetch(`${base}/tx/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ txId: 'does-not-exist' }),
  });
  assert.equal(response.status, 404);
});

test('POST /game/new is rate limited before it can spend HBAR', async () => {
  const limited = createApp({
    rateLimits: {
      global: { windowMs: 60_000, max: 1000 },
      newGame: { windowMs: 60_000, max: 2 },
      costly: { windowMs: 60_000, max: 1000 },
    },
  }).listen(0);
  await new Promise((resolve) => limited.once('listening', resolve));
  const url = `http://127.0.0.1:${(limited.address() as AddressInfo).port}/game/new`;
  try {
    const statuses: number[] = [];
    for (let i = 0; i < 4; i += 1) statuses.push((await fetch(url, { method: 'POST' })).status);
    // No Hedera credentials in the test env, so the first calls fail with 400; the rest must be 429.
    assert.deepEqual(statuses.slice(2), [429, 429]);
    assert.notEqual(statuses[0], 429);
    const blocked = await fetch(url, { method: 'POST' });
    assert.ok(Number(blocked.headers.get('retry-after')) >= 1);
  } finally {
    limited.close();
  }
});

test('responses carry security headers and no X-Powered-By', async () => {
  const response = await fetch(`${base}/health`);
  assert.match(response.headers.get('content-security-policy') ?? '', /default-src 'self'/);
  assert.equal(response.headers.get('x-content-type-options'), 'nosniff');
  assert.equal(response.headers.get('x-frame-options'), 'DENY');
  assert.equal(response.headers.get('x-powered-by'), null);
  assert.equal(response.headers.get('access-control-allow-origin'), null, 'no CORS by default');
});

test('oversized JSON bodies are rejected', async () => {
  const response = await fetch(`${base}/tx/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ txId: 'x'.repeat(20_000) }),
  });
  assert.equal(response.status, 413);
});

test('malformed JSON is a 400, not a 500', async () => {
  const response = await fetch(`${base}/tx/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{not json',
  });
  assert.equal(response.status, 400);
});

test('a request for an unknown game is a 404', async () => {
  seedGame();
  const response = await fetch(`${base}/table/no-such-game`, { headers: { [TOKEN_HEADER]: 'x' } });
  assert.equal(response.status, 404);
});
