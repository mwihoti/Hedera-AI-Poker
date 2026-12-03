import test from 'node:test';
import assert from 'node:assert/strict';
import { claimPendingTx, pendingTxs, queuePendingTx, releasePendingTx, requirePendingTx } from './gameState';

function queue() {
  pendingTxs.clear();
  return queuePendingTx({ gameId: 'g1', from: '0.0.1', to: '0.0.2', amountHbar: 0.5, purpose: 'buy-in' });
}

test('a pending transaction can only be claimed once', () => {
  const tx = queue();
  const claimed = claimPendingTx(tx.txId);
  assert.equal(claimed.status, 'processing');
  assert.throws(() => claimPendingTx(tx.txId), /already being processed/);
});

test('a released transaction can be claimed again after a failed transfer', () => {
  const tx = queue();
  releasePendingTx(claimPendingTx(tx.txId));
  assert.equal(requirePendingTx(tx.txId).status, 'pending');
  assert.doesNotThrow(() => claimPendingTx(tx.txId));
});

test('a confirmed transaction cannot be claimed or released back to pending', () => {
  const tx = queue();
  const claimed = claimPendingTx(tx.txId);
  claimed.status = 'confirmed';
  releasePendingTx(claimed);
  assert.equal(claimed.status, 'confirmed');
  assert.throws(() => claimPendingTx(tx.txId), /already been confirmed/);
});

import { payoutAmount } from './gameState';

test('payout is capped at the HBAR actually deposited', () => {
  // Play-chip bets inflated the in-game pot to 3.5 but only 0.5 HBAR was ever deposited.
  assert.equal(payoutAmount({ pot: 3.5, fundedHbar: 0.5 }), 0.5);
});

test('payout never exceeds the pot and is never negative', () => {
  assert.equal(payoutAmount({ pot: 0.25, fundedHbar: 0.5 }), 0.25);
  assert.equal(payoutAmount({ pot: 1, fundedHbar: 0 }), 0);
  assert.equal(payoutAmount({ pot: -1, fundedHbar: 1 }), 0);
});

import { createGameState, publicTable, redactedGame, games } from './gameState';

function dealtGame(phase: 'preflop' | 'showdown' | 'complete') {
  games.clear();
  const game = createGameState();
  game.phase = phase;
  game.remainingDeck = ['2C', '3C'];
  game.players.forEach((player, index) => {
    player.holeCards = [`${'A23K'[index]}S`, `${'KQJT'[index]}H`] as never;
  });
  return game;
}

test("opponents' hole cards are hidden before showdown, the human's are not", () => {
  const view = redactedGame(dealtGame('preflop'));
  assert.deepEqual(view.players[0].holeCards, ['AS', 'KH']);
  for (const opponent of view.players.slice(1)) {
    assert.deepEqual(opponent.holeCards, []);
  }
});

test('redaction does not mutate the real game state', () => {
  const game = dealtGame('preflop');
  redactedGame(game);
  assert.equal(game.players[1].holeCards.length, 2);
});

test('non-folded opponents are revealed at showdown, folded ones stay hidden', () => {
  const game = dealtGame('showdown');
  game.players[2].folded = true;
  const view = redactedGame(game);
  assert.equal(view.players[1].holeCards.length, 2);
  assert.deepEqual(view.players[2].holeCards, []);
});

test('publicTable never exposes the remaining deck or hidden cards', () => {
  const table = publicTable(dealtGame('preflop'));
  assert.equal('remainingDeck' in table, false);
  assert.deepEqual(table.players[3].holeCards, []);
});

import { enforceGameLimit, paidExecutions } from './gameState';

test('the oldest games and their transactions are evicted past the limit', () => {
  games.clear();
  pendingTxs.clear();
  paidExecutions.clear();
  const first = createGameState();
  const second = createGameState();
  const third = createGameState();
  queuePendingTx({ gameId: first.id, from: '0.0.1', to: '0.0.2', amountHbar: 0.5, purpose: 'buy-in' });
  const kept = queuePendingTx({ gameId: third.id, from: '0.0.1', to: '0.0.2', amountHbar: 0.5, purpose: 'buy-in' });
  assert.equal(enforceGameLimit(2), 1);
  assert.equal(games.has(first.id), false);
  assert.equal(games.has(second.id) && games.has(third.id), true);
  assert.deepEqual([...pendingTxs.keys()], [kept.txId]);
});
