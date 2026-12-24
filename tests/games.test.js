import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { NO_ORDER, SETS, alike, belongs, blanksIn, mixUp, pairsIn, tooClose } from '../js/games.js';
import { allLectures, prepare } from '../js/logic.js';

const modules = ['1251', '1252', '1253', '1254'].map((code) => prepare(JSON.parse(readFileSync(new URL(`../content/year1/semester1/${code}.json`, import.meta.url), 'utf8'))));
const lectures = allLectures(modules).map((x) => x.lecture);
const every = (game) => lectures.flatMap(SETS[game]);
const lecture = (...parts) => ({ id: 'x', name: 'X', parts });

test('lists without a real order are never asked, and each of them is still in the notes', () => {
  for (const name of NO_ORDER) {
    const [id, title] = name.split(/\/(.*)/), part = lectures.find((x) => x.id === id)?.parts.find((p) => p.title === title);
    assert.ok(part?.steps, `${name} isn't a numbered list in the notes any more`);
    assert.ok(!SETS.steps(lectures.find((x) => x.id === id)).some((x) => x.title === title), name);
  }
  for (const id of ['b2a-1', 'b2a-2', 'enq-intro']) assert.equal(SETS.steps(lectures.find((x) => x.id === id)).length, 0);
});

test('mixed-up steps are never in the right order already', () => {
  const steps = ['a', 'b', 'c'];
  for (const random of [() => 0.99999, () => 0, Math.random]) {
    const out = mixUp(steps, random);
    assert.notDeepEqual(out, steps);
    assert.deepEqual([...out].sort(), steps);
  }
  for (const { steps: real, id } of every('steps')) assert.equal(new Set(real).size, real.length, `${id} says the same thing twice`);
});

test('every set has its own id, so each one is remembered separately', () => {
  const ids = ['steps', 'table', 'pairs'].flatMap(every).map((x) => x.id);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.every((id) => /^[a-z0-9-]+--(steps|table|pairs)-[a-z0-9-]+$/.test(id)));
});

test('long tables are cut into pieces, with nothing lost', () => {
  const rows = Array.from({ length: 13 }, (_, i) => [`n${i}`, `m${i}`]), sets = SETS.table(lecture({ title: 'Long', table: { head: ['A', 'B'], rows } }));
  assert.deepEqual(sets.map((x) => x.rows.length), [4, 5, 4]);
  assert.deepEqual(sets.flatMap((x) => x.rows), rows);
  assert.deepEqual(sets.map((x) => x.id), ['x--table-long-1', 'x--table-long-2', 'x--table-long-3']);
});

test('every real table leaves enough boxes to fill, and never the first column', () => {
  for (const set of every('table')) for (let i = 0; i < 5; i++) {
    const blanks = blanksIn(set);
    assert.ok(blanks.length >= 3 && blanks.length <= 5, `${set.id}: ${blanks.length}`);
    assert.ok(blanks.every((x) => x.text.trim() && set.rows[x.r][x.c] === x.text), set.id);
    assert.equal(new Set(blanks.map((x) => `${x.r}-${x.c}`)).size, blanks.length, set.id);
    if (set.lists) assert.ok(new Set(blanks.map((x) => x.c)).size > 1, `${set.id} only empties one list`);
    else assert.ok(blanks.every((x) => x.c > 0) && new Set(blanks.map((x) => x.text)).size >= 2, set.id);
  }
});

test('words go where they are right, whichever box they came from', () => {
  const box = (r, c, text) => ({ r, c, text });
  assert.ok(belongs({ lists: false }, box(0, 1, 'Yes'), box(3, 1, '**yes**')));
  assert.ok(!belongs({ lists: false }, box(0, 1, 'Yes'), box(3, 1, 'No')));
  assert.ok(belongs({ lists: true }, box(0, 1, 'Rice'), box(3, 1, 'Bread')), 'in a list, the row means nothing');
  assert.ok(!belongs({ lists: true }, box(0, 0, 'Rice'), box(3, 1, 'Bread')));
  assert.ok(alike(' Two  words', 'two **words**'));
});

test('pairs have at least three different answers and no empty ones', () => {
  for (const set of every('pairs')) for (let i = 0; i < 5; i++) {
    const { heads, pairs } = pairsIn(set);
    assert.equal(heads.length, 2);
    assert.ok(pairs.length >= 3 && pairs.length <= 6 && pairs.flat().every((x) => x.trim()), set.id);
    assert.ok(new Set(pairs.map((x) => x[1])).size >= 3, set.id);
    assert.ok(!pairs.some((x, n) => pairs.some((y, m) => m < n && alike(x[0], y[0]))), `${set.id} asks the same name twice`);
  }
});

test('when a name has two rows, there is still only one right answer', () => {
  const rows = [['Alpha', 'One', 'Red'], ['Beta', 'Two', 'Blue'], ['Beta', 'Three', 'Green'], ['Gamma', 'Four', 'Pink']], set = SETS.table(lecture({ title: 'Twice', table: { head: ['Name', 'Number', 'Colour'], rows } }))[0];
  const check = (id, all, blanks) => { for (const x of blanks) assert.ok(!blanks.some((y) => y !== x && y.r === x.r) || all.filter((row) => alike(row[0], all[x.r][0])).length === 1, id); };
  for (let i = 0; i < 30; i++) check('made up', rows, blanksIn(set));
  for (const real of every('table')) if (!real.lists) for (let i = 0; i < 5; i++) check(real.id, real.rows, blanksIn(real));
});

test('no table in the notes has a second heading stuck inside it', () => {
  const bold = (x) => x.startsWith('**');
  for (const x of lectures) for (const p of x.parts) if (p.table && !p.table.lists) p.table.rows.forEach((row, i, all) => {
    const inside = i > 0 && i < all.length - 1 && !row.some(bold) && all.filter((y) => bold(y[0])).length === all.length - 1;
    assert.ok(!inside, `${x.id}, ${p.title}: ${row.join(' | ')}`);
  });
});

test('every lecture has tables to fill and pairs to match, and most have steps to sort', () => {
  const having = (game) => lectures.filter((x) => SETS[game](x).length).length;
  assert.equal(having('table'), lectures.length);
  assert.equal(having('pairs'), lectures.length);
  assert.ok(having('steps') > lectures.length / 2);
});

test('answers that say nearly the same thing are not asked together', () => {
  assert.ok(tooClose('No teeth', '**No teeth** are numbed'));
  assert.ok(!tooClose('No teeth', '**no teeth**'), 'the same answer is right in both places');
  assert.ok(!tooClose('Yes', 'Eyes') && !tooClose('', 'Lip') && !tooClose('Upper lip', 'Lower lip'));
  const rows = [['A', 'No teeth'], ['B', 'No teeth are numbed'], ['C', 'The lip'], ['D', 'The chin'], ['E', 'The cheek']], one = lecture({ title: 'Close', table: { head: ['Block', 'Numbs'], rows } });
  for (let i = 0; i < 30; i++) {
    for (const texts of [pairsIn(SETS.pairs(one)[0]).pairs.map((x) => x[1]), blanksIn(SETS.table(one)[0]).map((x) => x.text)]) {
      assert.equal(texts.length, 4);
      assert.ok(!texts.some((x) => texts.some((y) => tooClose(x, y))));
    }
  }
  for (const set of every('table')) if (!set.lists) for (let i = 0; i < 5; i++) {
    const texts = blanksIn(set).map((x) => x.text);
    if (texts.length > 3) assert.ok(!texts.some((x) => texts.some((y) => tooClose(x, y))), set.id);
  }
});
