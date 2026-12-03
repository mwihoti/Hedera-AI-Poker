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
