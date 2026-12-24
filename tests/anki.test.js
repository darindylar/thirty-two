import test from 'node:test';
import assert from 'node:assert/strict';
import * as A from '../js/anki.js';

const noon = new Date(2027, 0, 10, 12).getTime(), MIN = 60000;
const review = (ivl, ease = 2.5, late = 0) => ({ s: 'review', step: 0, due: A.dayNumber(noon) - late, ivl, ease, reps: 5, lapses: 0, at: 0 });
const waits = (card) => [1, 2, 3, 4].map((r) => A.waitText(card, r, noon));

test('a new card has Anki\'s four waits', () => assert.deepEqual(waits(undefined), ['<1m', '<6m', '<10m', '4d']));
test('Good twice graduates a card to tomorrow', () => {
  const one = A.answer(undefined, A.GOOD, noon);
  assert.equal(one.s, 'learn'); assert.equal(one.due, noon + 10 * MIN);
  const two = A.answer(one, A.GOOD, noon + 10 * MIN);
  assert.equal(two.s, 'review'); assert.equal(two.ivl, 1); assert.equal(two.due, A.dayNumber(noon) + 1);
});
test('reviews grow by ease, with Hard < Good < Easy', () => {
  assert.deepEqual(waits(review(10)).slice(1), ['12d', '25d', '1.1mo']);
  assert.deepEqual(waits(review(1)).slice(1), ['2d', '3d', '4d']);
  assert.equal(A.answer(review(10, 2.5, 10), A.GOOD, noon).ivl, 38, 'half of the late days count for Good');
});
test('ease moves as in Anki and never goes under 1.3', () => {
  assert.deepEqual([1, 2, 3, 4].map((r) => A.answer(review(10), r, noon).ease), [2.3, 2.35, 2.5, 2.65]);
  assert.equal(A.answer(review(10, 1.3), A.AGAIN, noon).ease, 1.3);
});
test('forgetting sends a card back to learning, then to tomorrow', () => {
  const lapse = A.answer(review(30), A.AGAIN, noon);
  assert.equal(lapse.s, 'relearn'); assert.equal(lapse.lapses, 1); assert.equal(lapse.due, noon + 10 * MIN);
  const back = A.answer(lapse, A.GOOD, noon);
  assert.equal(back.s, 'review'); assert.equal(back.ivl, 1);
});
test('the day changes at 4am', () => {
  assert.equal(A.dayKey(new Date(2027, 0, 11, 3, 59).getTime()), '2027-01-10');
  assert.equal(A.dayKey(new Date(2027, 0, 11, 4, 1).getTime()), '2027-01-11');
});
test('the deck keeps to the new-card limit and mixes new cards into reviews', () => {
  const cards = Array.from({ length: 30 }, (_, i) => ({ id: `n${i}` })).concat(Array.from({ length: 6 }, (_, i) => ({ id: `r${i}` })));
  const states = Object.fromEntries(Array.from({ length: 6 }, (_, i) => [`r${i}`, review(5)]));
  const deck = A.sortDeck(cards, states, noon, 3);
  assert.deepEqual(A.counts(deck), { fresh: 3, learning: 0, review: 6 }); assert.equal(deck.held.length, 27);
  assert.deepEqual([0, 1, 2].map((turn) => A.nextCard(deck, states, noon, turn).id[0]), ['r', 'r', 'n']);
  assert.equal(A.sortDeck(cards, states, noon, 0).fresh.length, 0);
});
test('each module has its own new-card limit, and so do the student\'s own cards', () => {
  const cards = ['1251', '1252', undefined].flatMap((m) => Array.from({ length: 5 }, (_, i) => ({ id: `${m}-${i}`, m })));
  const deck = A.sortDeck(cards, {}, noon, (group) => ({ 1251: 2, 1252: 0, mine: 4 })[group]);
  assert.deepEqual(deck.fresh.map((c) => c.id), ['1251-0', '1251-1', 'undefined-0', 'undefined-1', 'undefined-2', 'undefined-3']);
  assert.equal(deck.held.length, 9); assert.equal(A.NEW_PER_DAY, 50);
});
test('a learning card shows early only when nothing else is left, up to 20 minutes ahead', () => {
  const learn = (mins) => ({ s: 'learn', step: 1, due: noon + mins * MIN, ivl: 0, ease: 2.5, reps: 1, lapses: 0, at: 0 });
  const both = A.sortDeck([{ id: 'a' }, { id: 'b' }], { a: learn(10) }, noon, 5);
  assert.equal(A.nextCard(both, { a: learn(10) }, noon).id, 'b');
  for (const [mins, want] of [[10, 'a'], [25, undefined]]) { const st = { a: learn(mins) }; assert.equal(A.nextCard(A.sortDeck([{ id: 'a' }], st, noon, 5), st, noon)?.id, want); }
});
