import test from 'node:test';
import assert from 'node:assert/strict';
import { evaluateBestHand } from './pokerPlugin';
import type { Card } from './gameState';

const cards = (value: string): Card[] => value.split(' ') as Card[];

test('ranks hand categories correctly', () => {
  assert.equal(evaluateBestHand(cards('AS KS QS JS TS 2D 3C')).handName, 'Royal Flush');
  assert.equal(evaluateBestHand(cards('9H 8H 7H 6H 5H AD 2C')).handName, 'Straight Flush');
  assert.equal(evaluateBestHand(cards('KS KH KD KC 2D 3C 4H')).handName, 'Four of a Kind');
  assert.equal(evaluateBestHand(cards('KS KH KD 2C 2D 7C 9H')).handName, 'Full House');
  assert.equal(evaluateBestHand(cards('AH 9H 7H 4H 2H KD QC')).handName, 'Flush');
  assert.equal(evaluateBestHand(cards('9S 8H 7D 6C 5D AS 2C')).handName, 'Straight');
  assert.equal(evaluateBestHand(cards('QS QH QD 2C 4D 7C 9H')).handName, 'Three of a Kind');
  assert.equal(evaluateBestHand(cards('QS QH 4D 4C 8D 7C 9H')).handName, 'Two Pair');
  assert.equal(evaluateBestHand(cards('QS QH 5D 4C 8D 7C 9H')).handName, 'One Pair');
  assert.equal(evaluateBestHand(cards('AS KH 5D 4C 8D 7C 9H')).handName, 'High Card');
});

test('treats the ace as low in a wheel straight', () => {
  const wheel = evaluateBestHand(cards('AS 2H 3D 4C 5D KC 9H'));
  assert.equal(wheel.handName, 'Straight');
  assert.deepEqual(wheel.score, [4, 5]);
});

test('a higher pair beats a lower pair', () => {
  const high = evaluateBestHand(cards('AS AH 5D 4C 8D 7C 9H'));
  const low = evaluateBestHand(cards('KS KH 5D 4C 8D 7C 9H'));
  assert.ok(high.score[1] > low.score[1]);
});
