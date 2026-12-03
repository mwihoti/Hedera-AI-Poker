import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { Store } from './store';
import type { GameState, PaidExecution, PendingTx } from './gameState';

const game = (id: string): GameState => ({
  id, phase: 'preflop', communityCards: [], remainingDeck: ['2C'], players: [], pot: 0.5,
  fundedHbar: 0.5, activePlayer: 0, log: [], tokenHash: 'abc',
});
const tx = (txId: string, gameId: string): PendingTx => ({
  txId, gameId, from: '0.0.1', to: '0.0.2', amountHbar: 0.5, purpose: 'buy-in', status: 'pending',
});
const execution = (txId: string, gameId: string): PaidExecution => ({
  id: `e-${txId}`, gameId, txId, service: 'premium-report', result: 'ok', createdAt: '2026-01-01T00:00:00Z',
});

test('a saved snapshot round-trips, including game order', () => {
  const store = new Store(':memory:');
  store.save({ games: [game('b'), game('a')], pendingTxs: [tx('t1', 'a')], paidExecutions: [execution('t2', 'b')] });
  const loaded = store.load();
  assert.deepEqual(loaded.games.map((g) => g.id), ['b', 'a']);
  assert.deepEqual(loaded.pendingTxs, [tx('t1', 'a')]);
  assert.deepEqual(loaded.paidExecutions, [execution('t2', 'b')]);
  store.close();
});

test('saving replaces the previous snapshot instead of accumulating', () => {
  const store = new Store(':memory:');
  store.save({ games: [game('a')], pendingTxs: [tx('t1', 'a')], paidExecutions: [] });
  store.save({ games: [game('b')], pendingTxs: [], paidExecutions: [] });
  const loaded = store.load();
  assert.deepEqual(loaded.games.map((g) => g.id), ['b']);
  assert.equal(loaded.pendingTxs.length, 0);
  store.close();
});

test('data survives closing and reopening a file-backed database', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'poker-store-'));
  try {
    const file = path.join(dir, 'nested', 'poker.sqlite');
    const first = new Store(file);
    first.save({ games: [game('persisted')], pendingTxs: [], paidExecutions: [] });
    first.close();
    const second = new Store(file);
    assert.deepEqual(second.load().games.map((g) => g.id), ['persisted']);
    second.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a failed save rolls back and leaves the old snapshot intact', () => {
  const store = new Store(':memory:');
  store.save({ games: [game('keep')], pendingTxs: [], paidExecutions: [] });
  // Duplicate primary keys make the insert fail part-way through the transaction.
  assert.throws(() => store.save({ games: [game('x'), game('x')], pendingTxs: [], paidExecutions: [] }));
  assert.deepEqual(store.load().games.map((g) => g.id), ['keep']);
  store.close();
});
