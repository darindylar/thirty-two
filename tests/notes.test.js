import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bestPart, indexNotes, newSection, noteToSave, partKey, searchNotes, sectionsOf, slug } from '../js/notes.js';
import { allLectures, prepare } from '../js/logic.js';

const lecture = { id: 'nerves', name: 'Nerves', parts: [{ title: 'The key points', points: ['One', '**Two** things'] }, { title: 'T & U', points: ['a'], table: { head: ['x', 'y'], rows: [['1', '2']] } }] };
const key = partKey(lecture, 'T & U');

test('notes show the original until they are changed, and clearing the change brings it back', () => {
  const [first, second] = sectionsOf(lecture, {});
  assert.equal(key, 'nerves--t-u'); assert.equal(second.key, key); assert.equal(first.name, 'The key points'); assert.deepEqual(first.parts, [{ points: lecture.parts[0].points }]); assert.equal(first.changed, false);
  assert.equal(noteToSave(second, 'nerves', second, 5).body, '', 'nothing changed, nothing saved');
  const mine = noteToSave(second, 'nerves', { name: 'T & U', parts: [{ ...second.parts[0], points: ['a', ' mine ', ''] }] }, 5);
  const after = sectionsOf(lecture, { [key]: mine })[1];
  assert.deepEqual(after.parts[0].points, ['a', 'mine']); assert.deepEqual(after.parts[0].table, lecture.parts[1].table); assert.ok(after.changed && !after.newer);
  assert.deepEqual(sectionsOf(lecture, { [key]: { ...mine, body: '' } })[1].parts, second.parts);
});
test('new notes from the site never replace theirs without asking', () => {
  const mine = noteToSave(sectionsOf(lecture, {})[1], 'nerves', { name: 'T & U', parts: [{ points: ['mine'] }] }, 5);
  const updated = { ...lecture, parts: [lecture.parts[0], { title: 'T & U', points: ['new'] }] }, now = sectionsOf(updated, { [key]: mine })[1];
  assert.deepEqual(now.parts, [{ points: ['mine'] }]); assert.ok(now.newer);
  assert.equal(sectionsOf(updated, { [key]: noteToSave(now, 'nerves', now, 6) })[1].newer, false, 'keeping theirs stops asking');
  const gone = sectionsOf({ ...lecture, parts: lecture.parts.slice(0, 1) }, { [key]: mine }); assert.deepEqual(gone[1].parts, [{ points: ['mine'] }], 'kept even if the part goes'); assert.equal(gone[1].name, 'T & U');
});
test('own notes can be added and deleted, and broken ones are skipped', () => {
  const fresh = newSection(9), item = noteToSave(fresh, 'nerves', { name: '', parts: [{ points: ['hello'] }] }, 10);
  const own = sectionsOf(lecture, { [fresh.key]: item })[2]; assert.equal(own.name, 'My notes');
  assert.equal(sectionsOf({ ...lecture, id: 'cells' }, { [fresh.key]: item }).length, 2, 'only on its own lecture');
  assert.equal(sectionsOf(lecture, { [own.key]: noteToSave(own, 'nerves', {}, 11) }).length, 2);
  assert.equal(sectionsOf(lecture, { [key]: { l: 'nerves', body: '{broken' }, z: { l: 'nerves', body: '[1]' } }).length, 2);
});
test('side-by-side lists stay lists after an edit', () => {
  const l = { id: 'x', name: 'X', parts: [{ title: 'Two lists', table: { head: ['a', 'b'], rows: [['1', '2'], ['', '3']], lists: true } }] }, [s] = sectionsOf(l, {});
  assert.equal(s.parts[0].table.lists, true);
  const saved = noteToSave(s, 'x', { name: 'Two lists', parts: [{ table: { ...s.parts[0].table, rows: [['1', '2'], ['', '3'], ['4', '']] } }] }, 1);
  assert.deepEqual(sectionsOf(l, { [s.key]: saved })[0].parts[0].table, { head: ['a', 'b'], rows: [['1', '2'], ['', '3'], ['4', '']], lists: true });
});

const real = allLectures(['1251', '1252', '1253', '1254'].map((c) => prepare(JSON.parse(readFileSync(new URL(`../content/year1/semester1/${c}.json`, import.meta.url), 'utf8')))));
test('every part of the real notes has its own address', () => {
  const keys = real.flatMap(({ lecture: l }) => l.parts.map((p) => partKey(l, p.title))); assert.equal(new Set(keys).size, keys.length); assert.ok(keys.every((k) => /^[a-z0-9-]+--[a-z0-9-]+$/.test(k)));
});
test('searching finds parts with every word, headings first, whatever the capitals and accents', () => {
  const index = indexNotes(real, {});
  for (const [q, id] of [['SA node', 'cvs'], ['STOP codon', 'mol-b'], ['ameloblast', 'enamel']]) { const { hits, total } = searchNotes(index, q); assert.ok(total >= hits.length && hits.some((x) => x.lecture.id === id), `${q}: ${hits.map((x) => x.lecture.id)}`); }
  assert.equal(searchNotes(index, 'zzzz').total, 0); assert.equal(searchNotes(index, ' . ').total, 0);
  const began = performance.now(); searchNotes(index, 'nerve supply of the tongue'); assert.ok(performance.now() - began < 200, 'quick enough to run while typing');
});
test('a missed question links to a part that exists', () => {
  for (const { lecture: l } of real) for (const q of l.questions) { const part = bestPart(l, `${q.a} ${q.q} ${q.why}`); assert.ok(part === null || l.parts.some((p) => p.title === part && slug(part))); }
});
