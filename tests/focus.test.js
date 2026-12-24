import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../js/focus.js';

const M = F.MINUTE;

test('a new timer waits with all its minutes left', () => {
  const t = F.fresh(25);
  assert.equal(t.phase, 'focus');
  assert.equal(F.leftOf(t, 0), 25 * M);
  assert.ok(!F.running(t) && !F.begun(t) && !F.due(t, 1e12));
});

test('it counts by the clock, so a sleeping phone doesn\'t slow it down', () => {
  const t = F.start(F.fresh(25), 1000);
  assert.ok(F.running(t));
  assert.equal(F.leftOf(t, 1000 + 10 * M), 15 * M);
  assert.equal(F.leftOf(t, 1000 + 99 * M), 0);
  assert.ok(!F.due(t, 1000 + 24 * M) && F.due(t, 1000 + 25 * M));
});

test('pausing keeps what is left, for as long as it takes', () => {
  const t = F.pause(F.start(F.fresh(25), 0), 5 * M);
  assert.ok(!F.running(t) && F.begun(t));
  assert.equal(F.leftOf(t, 500 * M), 20 * M);
  const on = F.start(t, 600 * M);
  assert.equal(F.leftOf(on, 610 * M), 10 * M);
  assert.equal(F.worked(on, 610 * M), 15);
});

test('every fourth break is a longer one', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 8].map((n) => F.breakFor(25, n)), [5, 5, 5, 15, 5, 15]);
  assert.equal(F.breakFor(50, 1), 10);
});

test('focus and breaks take turns', () => {
  const rest = F.next(F.start(F.fresh(25), 0), 1, 25);
  assert.equal(rest.phase, 'rest');
  assert.equal(rest.done, 'focus');
  assert.equal(F.leftOf(rest, 0), 5 * M);
  const again = F.next(rest, 1, 50);
  assert.equal(again.phase, 'focus');
  assert.equal(F.leftOf(again, 0), 50 * M);
});

test('anything odd in storage gives a fresh start', () => {
  for (const bad of [null, '', '{', '[]', '{"phase":"nap"}', '{"phase":"focus","len":"x","left":1,"end":0}']) assert.equal(F.readTimer(bad), null, bad);
  const t = F.start(F.fresh(15), 5);
  assert.deepEqual(F.readTimer(JSON.stringify(t)), t);
});

test('focus times done today are counted from every device, and only today\'s', () => {
  const log = { 'focus-1-a': { day: '1', n: 2 }, 'focus-1-b': { day: '1', n: 1 }, 'focus-0-a': { day: '0', n: 4 }, 'focus-1-c': { day: '1', n: 5, del: true }, 'log-1': { day: '1', n: 9 } };
  assert.equal(F.finished(log, '1'), 3);
  assert.equal(F.finished({}, '1'), 0);
});
