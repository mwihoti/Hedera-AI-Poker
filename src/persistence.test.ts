import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { createApp } from './app';
import { TOKEN_HEADER, issueGameToken } from './auth';
import { claimPendingTx, createGameState, games, pendingTxs, queuePendingTx } from './gameState';
import { closePersistence, initPersistence, persist } from './persistence';

test('state survives a restart and in-flight transfers are parked, not retried', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'poker-restart-'));
  const file = path.join(dir, 'poker.sqlite');
  try {
    // --- first "process": create a game, start (claim) a transfer, persist, then die.
    games.clear();
    pendingTxs.clear();
    initPersistence(file);
    const { token, hash } = issueGameToken();
    const game = createGameState(undefined, undefined, hash);
    const settled = queuePendingTx({ gameId: game.id, from: '0.0.1', to: '0.0.2', amountHbar: 0.5, purpose: 'buy-in' });
    const inFlight = queuePendingTx({ gameId: game.id, from: '0.0.1', to: '0.0.2', amountHbar: 0.1, purpose: 'agent-execution' });
    claimPendingTx(inFlight.txId);
    persist({ strict: true });
    closePersistence();

    // --- "restart": memory is empty, then restored from disk.
    games.clear();
    pendingTxs.clear();
    const restored = initPersistence(file);
    assert.equal(restored.restoredGames, 1);
    assert.equal(restored.parkedTransfers, 1);
    assert.equal(pendingTxs.get(settled.txId)?.status, 'pending');
    assert.equal(pendingTxs.get(inFlight.txId)?.status, 'needs-review');

    // The old token still works against the restored game, over real HTTP.
    const server = createApp().listen(0);
    await new Promise((resolve) => server.once('listening', resolve));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    try {
      const table = await fetch(`${base}/table/${game.id}`, { headers: { [TOKEN_HEADER]: token } });
      assert.equal(table.status, 200);
      // A parked transfer cannot be confirmed again (it could already have been paid).
      const retry = await fetch(`${base}/tx/confirm`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', [TOKEN_HEADER]: token },
        body: JSON.stringify({ txId: inFlight.txId }),
      });
      assert.equal(retry.status, 409);
    } finally {
      server.close();
    }

    // The parked status was itself saved, so a second restart does not forget it.
    closePersistence();
    pendingTxs.clear();
    games.clear();
    initPersistence(file);
    assert.equal(pendingTxs.get(inFlight.txId)?.status, 'needs-review');
  } finally {
    closePersistence();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('persist() is a harmless no-op before the database is initialised', () => {
  closePersistence();
  assert.doesNotThrow(() => persist({ strict: true }));
});
