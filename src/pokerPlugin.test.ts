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

import { createDeck, shuffle } from './pokerPlugin';

test('shuffle keeps all 52 unique cards and does not mutate its input', () => {
  const deck = createDeck();
  const before = [...deck];
  const shuffled = shuffle(deck);
  assert.deepEqual(deck, before);
  assert.equal(shuffled.length, 52);
  assert.equal(new Set(shuffled).size, 52);
  assert.notDeepEqual(shuffled, deck);
});

test('shuffle does not use Math.random', () => {
  const original = Math.random;
  Math.random = () => {
    throw new Error('Math.random must not be used for shuffling');
  };
  try {
    shuffle(createDeck());
  } finally {
    Math.random = original;
  }
});

test('every card can land in the first position', () => {
  const seen = new Set<string>();
  for (let run = 0; run < 3000 && seen.size < 52; run += 1) {
    seen.add(shuffle(createDeck())[0]);
  }
  assert.equal(seen.size, 52);
});
