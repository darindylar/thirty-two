import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../js/logic.js';

const modules = ['1252', '1251', '1253', '1254'].map((c) => L.prepare(JSON.parse(readFileSync(new URL(`../content/year1/semester1/${c}.json`, import.meta.url), 'utf8'))));
const now = new Date(2027, 0, 10, 12).getTime();
const lectures = L.allLectures(modules).map((x) => x.lecture), named = (id) => lectures.find((l) => l.id === id);
const know = (x, state) => { x.questions.forEach((q) => { state.q[q.id] = { last: 'right', at: 1 }; }); x.cards.forEach((c) => { state.c[c.id] = { s: 'review', ivl: 4 }; }); };

test('every card and question belongs to one lecture', () => {
  for (const part of ['cards', 'questions']) assert.equal(lectures.reduce((n, l) => n + l[part].length, 0), L.allTopics(modules).reduce((n, { topic }) => n + topic[part].length, 0), part);
});
test('sorting by lecture finds every page, card and question, under the uni\'s own numbers', () => {
  const anatomy = L.allSeries(modules).find((x) => x.id === 'anatomy'), two = anatomy.lectures[1];
  assert.deepEqual(anatomy.lectures.slice(0, 6).map((x) => x.label), [1, 2, 3, 4, 5, 6].map((n) => `Lecture ${n}`));
  assert.deepEqual([two.title, two.pages.map((p) => p.id)], ['Anatomy lecture 2', ['an-airway', 'an-chest', 'an-heart']]);
  assert.equal(two.questions.length, two.pages.reduce((n, p) => n + p.questions.length, 0)); assert.ok(two.cards[0].k && two.cards.length > two.questions.length);
  for (const m of modules) {
    const pages = L.allLectures([m]).map((x) => x.lecture); assert.deepEqual(L.taughtOrder(m).map((p) => p.id).sort(), pages.map((p) => p.id).sort(), m.name);
    for (const part of ['cards', 'questions']) for (const x of m.series.flatMap((one) => [one, ...one.lectures])) assert.equal(new Set(x[part].map((c) => c.id)).size, x[part].length, `${x.title} asks each of its ${part} once`);
  }
});
test('questions they delete or write change every list at once, and can be undone', () => {
  const lecture = named('an-chest'), topic = L.allTopics(modules).find((x) => x.topic.lectures.includes(lecture)).topic, two = L.allSeries(modules).find((x) => x.id === 'anatomy').lectures[1];
  const before = [lecture, topic, two].map((x) => x.questions.length), first = lecture.questions[0];
  const own = { kind: 'q', l: 'an-chest', q: 'Mine?', a: 'Yes', x: ['No'], why: '', del: false, at: 2 }, gone = (del) => ({ [`gone-${first.id}`]: { kind: 'gone', del, at: 1 } });
  L.tailor(modules, gone(false));
  assert.deepEqual([lecture, topic, two].map((x) => x.questions.length), before.map((n) => n - 1)); assert.ok(!L.allQuestions(modules).includes(first));
  assert.deepEqual(L.deleted(modules, gone(false)), [first]);
  L.tailor(modules, { ...gone(true), 'my-q1': own, 'my-q2': { ...own, del: true }, 'my-1': { f: 'a', b: 'b', place: '1-1', at: 1 } });
  assert.deepEqual([lecture, topic, two].map((x) => x.questions.length), before.map((n) => n + 1)); assert.deepEqual(L.deleted(modules, gone(true)), []);
  assert.deepEqual(lecture.questions.at(-1), { id: 'my-q1', l: 'an-chest', q: 'Mine?', a: 'Yes', x: ['No'], why: '', mine: true });
  assert.ok(!L.buildMock(modules, L.emptyState(), 5000, 60, now).items.some((x) => x.id === 'my-q1'), 'a mock only uses the site\'s own');
  L.tailor(modules, {}); assert.deepEqual([lecture, topic, two].map((x) => x.questions.length), before); assert.equal(lecture.questions[0], first);
});
test('questions they deleted can be found again, their own too', () => {
  const own = { kind: 'q', l: 'an-chest', q: 'Mine?', a: 'Yes', x: ['No'], why: '', del: true, at: 5 }, id = modules[0].topics[0].given[0].id;
  assert.deepEqual(L.deleted(modules, { 'my-q1': own, 'my-q2': { ...own, l: 'not-there' }, 'my-q3': { ...own, del: false }, [`gone-${id}`]: { kind: 'gone', del: false, at: 9 } }).map((x) => x.id), [id, 'my-q1']);
  assert.deepEqual(L.written({ 'my-q1': own, 'my-q3': { ...own, del: false } }).map((x) => x.id), ['my-q3']);
});
test('only what changed is added to a day\'s totals', () => {
  assert.deepEqual(L.dayChanges({ a: { c: 2, q: 5 } }, { a: { c: 3, q: 5 }, b: { g: 1 } }), { a: { c: 1 }, b: { g: 1 } });
  assert.deepEqual(L.dayChanges({ a: { c: 2 } }, { a: { c: 1 } }), { a: { c: -1 } }); assert.deepEqual(L.dayChanges({ a: { c: 2 } }, { a: { c: 2 } }), {}); assert.deepEqual(L.dayChanges({}, undefined), {});
});
test('the focus timer reads as one line a day, whatever device it ran on', () => {
  const x = (id, day, mins) => ({ id, day, mins }), rows = L.joinFocus([x('focus-1-a', '1', 25), x('log-1', '1', 10), x('focus-1-b', '1', 15), x('focus-0-a', '0', 5)]);
  assert.deepEqual(rows.map((r) => [r.id, r.mins, r.ids]), [['focus-1-a', 40, ['focus-1-a', 'focus-1-b']], ['log-1', 10, undefined], ['focus-0-a', 5, ['focus-0-a']]]);
});
test('a game counts as revising for the day', () => {
  const days = { '2027-01-10': { g: 1 }, '2027-01-09': { q: 2 }, '2027-01-08': { n: 3 } };
  assert.equal(L.streak(days, now), 2); assert.equal(L.weekTotals({ days, log: {} }, now).g, 1);
});
test('a topic is learned when its questions are right and its cards are remembered', () => {
  const t = modules[0].topics[0], state = L.emptyState();
  assert.equal(L.level(t, state), 0); assert.equal(L.started(t, state), false);
  know(t, state); assert.equal(L.level(t, state), 1); assert.ok(L.learned(t, state)); assert.equal(L.level(t.lectures[0], state), 1);
  state.q[t.questions[0].id].last = 'wrong';
  assert.equal(L.mistakes(t, state).length, 1);
});
test('the lecture to do next: first the biggest module, then carry on, then the next one, and shaky topics jump the queue', () => {
  const state = L.emptyState(), next = () => L.suggest(modules, state).lecture.id;
  assert.equal(next(), 'carbs');
  state.q['carbs-q1'] = { last: 'right', at: 1 }; const one = modules.slice(0, 1);
  assert.equal(L.suggest(one, state).lecture.id, 'carbs', 'carries on with what is started');
  know(named('carbs'), state); assert.equal(L.suggest(one, state).lecture.id, 'lipids');
  state.conf['ethics-trust'] = { v: 1 }; assert.equal(next(), 'ppd-trust');
  for (const l of lectures) know(l, state); assert.ok(L.suggest(modules, state), 'still suggests something when all is learned');
});
test('new cards come from every module, key cards first, and from started lectures first', () => {
  const state = L.emptyState(), of = (cards) => new Set(cards.map((c) => modules.findIndex((m) => m.topics.some((t) => t.cards.includes(c)))));
  const order = L.newOrder(modules, state); assert.equal(order.length, lectures.reduce((n, l) => n + l.cards.length, 0)); assert.equal(of(order.slice(0, 20)).size, 4);
  const keys = order.filter((c) => c.k).length; assert.ok(keys > 1000 && order.slice(0, keys).every((c) => c.k), 'every key card comes before the others');
  const turns = order.slice(0, 40).map((c) => c.m); for (const m of ['1251', '1252', '1253', '1254']) assert.equal(turns.filter((x) => x === m).length, 10, 'modules take turns');
  const fair = L.newOrder(modules, state, true).slice(0, 40).filter((c) => c.m === '1252').length; assert.ok(fair > 20, 'the brush gives the biggest module more turns');
  const pop = named('pop-3').cards; state.c[pop[0].id] = { s: 'review', ivl: 1 }; const own = pop.filter((c) => c.k).length;
  const next = L.newOrder(modules, state); assert.ok(next.slice(0, own).every((c) => c.l === 'pop-3')); assert.ok(next.slice(keys, keys + pop.length - own).every((c) => c.l === 'pop-3'));
});
test('every lecture has key cards, and they come first in its deck', () => {
  for (const l of lectures) { const n = l.cards.filter((c) => c.k).length; assert.ok(n > 0, l.id); assert.ok(l.cards.slice(0, n).every((c) => c.k), l.id); }
});
test('a quiz asks unseen questions first, then mistakes, then the ones answered longest ago', () => {
  const list = named('blood').questions, state = L.emptyState();
  list.slice(0, 5).forEach((q, i) => { state.q[q.id] = { last: i === 0 ? 'wrong' : 'right', at: 100 - i }; });
  const ids = L.questionSet(list, state, 12).map((q) => q.id);
  assert.equal(ids.length, 12); assert.ok(!ids.slice(0, 10).some((id) => state.q[id])); assert.deepEqual(ids.slice(10), [list[0].id, list[4].id]);
});
test('a full mock is 80 questions, split like the real paper by credits', () => {
  assert.deepEqual(L.mockCounts(modules, 80), { 1251: 14, 1252: 40, 1253: 13, 1254: 13 });
  assert.equal(L.mockSize(modules, 40), 40); assert.equal(L.mockSize([modules[3]], 50), 50);
});
test('new mocks use questions not seen in earlier mocks first, and keep their own copy', () => {
  const state = L.emptyState();
  const one = L.buildMock(modules, state, 80, 120, now); state.mocks.a = one;
  const two = L.buildMock(modules, state, 80, 120, now + 1);
  const ids = new Set(one.items.map((i) => i.id));
  assert.equal(one.n, 1); assert.equal(two.n, 2); assert.equal(one.time, 120 * 60000); assert.equal(one.left, one.time);
  assert.equal(two.items.filter((i) => ids.has(i.id)).length, 0);
  for (const i of one.items) { assert.equal(i.o.length, 5); assert.ok(i.a >= 0 && i.q && i.why && i.l && i.c === -1); }
  assert.ok(JSON.stringify(one).length < 100000, 'fits well inside one saved document');
});
test('Progress lists the lectures with the biggest share of mistakes', () => {
  const state = L.emptyState(); for (const id of ['ecg-q1', 'ecg-q2', 'blood-q1']) state.q[id] = { last: 'wrong', at: 1 }; state.q['carbs-q1'] = { last: 'right', at: 1 };
  assert.deepEqual(L.weakest(modules, state, 5).map((x) => [x.lecture.id, x.wrong]), [['ecg', 2], ['blood', 1]]);
});
test('marking counts right answers for each module', () => {
  const mock = L.buildMock(modules, L.emptyState(), 20, 30, now);
  mock.items.forEach((i, n) => { i.c = n % 2 ? i.a : -1; });
  const { score, by } = L.markMock(mock);
  assert.equal(score, Math.floor(mock.items.length / 2));
  assert.equal(Object.values(by).reduce((s, m) => s + m.n, 0), mock.items.length);
});
test('the streak survives until the end of today and breaks on a missed day', () => {
  const day = { c: 1 };
  assert.equal(L.streak({ '2027-01-09': day, '2027-01-08': day }, now), 2);
  assert.equal(L.streak({ '2027-01-10': day, '2027-01-09': day, '2027-01-07': day }, now), 2);
  assert.equal(L.streak({ '2027-01-08': day }, now), 0);
});
test('the calendar starts on a Monday and marks today', () => {
  const days = L.calendar({}, now, 2); // 10 January 2027 is a Sunday
  assert.equal(days.length, 14); assert.equal(days[0].key, '2026-12-28'); assert.equal(days.findIndex((d) => d.today), 13);
});
test('the daily brush has 5 different questions, mistakes included', () => {
  const state = L.emptyState(); state.q['an-trigem-q1'] = { last: 'wrong', at: 1 };
  const list = L.dailyQuestions(modules, state);
  assert.equal(new Set(list.map((q) => q.id)).size, 5); assert.ok(list.some((q) => q.id === 'an-trigem-q1'));
});
test('the next exam comes first, and a date saved the old way still counts', () => {
  const ahead = (s) => L.examsAhead(s, now).map((x) => [x.name, x.days]);
  assert.deepEqual(ahead({ examDate: '2027-01-14' }), [['', 4]]); assert.deepEqual(ahead({}), []);
  assert.deepEqual(ahead({ examDate: '2027-01-14', exams: [{ name: 'B', date: '2027-02-10' }, { name: 'Gone', date: '2027-01-09' }, { name: 'A', date: '2027-01-10' }, { name: 'No date', date: '' }] }), [['A', 0], ['B', 31]]);
  assert.deepEqual(ahead({ examDate: '2027-01-14', exams: [] }), [], 'removed for good');
});
test('weeks, best run and card stages are counted right', () => { // now is Sunday 10 January 2027
  const state = L.emptyState(); state.days = { '2026-12-31': { c: 1 }, '2027-01-01': { q: 1 }, '2027-01-03': { c: 5, n: 2 }, '2027-01-04': { c: 7, n: 3 }, '2027-01-10': { q: 4 } };
  state.log = { a: { kind: 'study', day: '2027-01-10', mins: 50, at: 1 }, b: { kind: 'study', day: '2027-01-03', mins: 20, at: 1 }, c: { del: true, kind: 'study', day: '2027-01-10', mins: 99, at: 1 } };
  assert.deepEqual(L.weekTotals(state, now), { days: 2, c: 7, q: 4, g: 0, n: 3, mins: 50 }); assert.deepEqual(L.weekTotals(state, now, 1), { days: 3, c: 6, q: 1, g: 0, n: 2, mins: 20 });
  assert.equal(L.bestStreak(state.days), 2); assert.equal(L.daysRevised(state.days), 5); assert.equal(L.bestStreak({}), 0);
  const cards = ['a', 'b', 'c', 'd'].map((id) => ({ id })), today = Math.floor(Date.UTC(2027, 0, 10) / 864e5); state.c = { a: { s: 'review', ivl: 30, due: today + 2 }, b: { s: 'review', ivl: 3, due: today - 9 }, c: { s: 'learning', due: now } };
  assert.deepEqual(L.cardStages(cards, state), { unmet: 1, learning: 1, kept: 1, well: 1 }); assert.deepEqual(L.comingBack(cards, state, now), [2, 0, 1, 0, 0, 0, 0]);
});
test('the log: newest first, jobs by date, marks averaged, deleted ones left out', () => {
  const log = { a: { kind: 'mark', day: '2027-01-02', got: 17, of: 20, at: 1 }, b: { kind: 'mark', day: '2027-01-05', got: 1, of: 2, at: 2 }, c: { kind: 'todo', day: '', at: 3 }, d: { kind: 'todo', day: '2027-02-01', at: 4 }, e: { kind: 'todo', day: '', done: '2027-01-09', at: 5 }, f: { del: true, at: 6 } };
  assert.deepEqual(L.toDo(log).map((x) => x.id), ['d', 'c']); assert.equal(L.averageMark(log), 68); assert.equal(L.averageMark({}), null); assert.deepEqual(L.logged(log, 'mark').map((x) => x.id), ['b', 'a']);
  assert.deepEqual([0, 45, 60, 95].map(L.lasted), ['0m', '45m', '1h', '1h 35m']);
  const joined = L.mergeStates({ ...L.emptyState(), log: { a: { what: 'old', at: 1 } } }, { ...L.emptyState(), log: { a: { del: true, at: 2 }, b: { what: 'new', at: 1 } } }); assert.deepEqual(joined.log, { a: { del: true, at: 2 }, b: { what: 'new', at: 1 } });
});
test('joining progress: the newest item wins and days add up; a backup never doubles days', () => {
  const a = { q: { x: { at: 1, last: 'wrong' } }, days: { d: { c: 2 } }, settings: { name: 'A' } }, b = { q: { x: { at: 2, last: 'right' } }, days: { d: { c: 3, q: 1 } }, settings: { name: 'B', examDate: 'e' } };
  const m = L.mergeStates(a, b);
  assert.equal(m.q.x.last, 'right'); assert.deepEqual(m.days.d, { c: 5, q: 1 }); assert.deepEqual(m.settings, { name: 'A', examDate: 'e' });
  assert.deepEqual(L.mergeStates(a, b, { addDays: false }).days.d, { c: 3, q: 1 });
});
test('backups from elsewhere are refused', () => {
  assert.equal(L.readBackup('nope'), null); assert.equal(L.readBackup('{"app":"other","state":{}}'), null);
  assert.deepEqual(L.readBackup('{"app":"thirty-two","state":{"q":[],"c":{"a":1},"evil":{}}}'), { ...L.emptyState(), c: { a: 1 } });
});
test('exam countdown uses calendar days', () => { assert.equal(L.daysUntil('2027-01-14', now), 4); assert.equal(L.daysUntil('soon', now), null); });
test('a change that never reached the account goes back in unless the account has a newer one', () => {
  const account = { c: { a: { at: 5, ivl: 1 }, b: { at: 9, ivl: 9 } }, days: { d: { c: 4, q: 1 } }, settings: { name: 'Old' } };
  const held = { c: { a: { at: 5, ivl: 2 }, b: { at: 8, ivl: 1 }, n: { at: 1 } }, days: { d: { c: 3, q: 2 } }, settings: { name: 'New' } };
  assert.deepEqual(L.lateChanges(account, held), { c: { a: { at: 5, ivl: 2 }, n: { at: 1 } }, days: { d: { c: 4, q: 2 } }, settings: { name: 'New' } });
});
test('matching ignores field order but not values', () => {
  assert.ok(L.same({ a: 1, b: [1, { c: 2 }] }, { b: [1, { c: 2 }], a: 1 }));
  for (const [a, b] of [[{ a: 1 }, { a: 2 }], [{ a: 1 }, {}], [{ a: undefined }, { b: undefined }], [[1], { 0: 1 }], [null, {}]]) assert.equal(L.same(a, b), false);
});

test('name that tooth: every tooth gets its right number, with five different answers', async () => {
  const { toothQuestions } = await import('../js/diagram.js');
  const all = toothQuestions(32), first = { UR: 1, UL: 2, LL: 3, LR: 4 };
  assert.equal(new Set(all.map((q) => q.id)).size, 32);
  for (const q of all) {
    const side = q.id.slice(6, 8), n = q.id.slice(8);
    assert.ok([`${side}${n}`, `${first[side]}${n}`].includes(q.a), q.id);
    assert.equal(new Set([q.a, ...q.x]).size, 5, q.id);
    assert.ok(q.why.includes(`${side}${n} in Palmer, ${first[side]}${n} in FDI`));
  }
});
