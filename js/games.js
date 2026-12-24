// What the games ask: lists of steps, tables and pairs, all taken from the notes. Pure functions, tested in tests/games.test.js.
import { shuffle } from './logic.js';
import { slug } from './notes.js';

const plain = (text) => text.replaceAll('**', '').toLowerCase().replace(/\s+/g, ' ').trim();
export const alike = (a, b) => plain(a) === plain(b);
const different = (texts) => new Set(texts.map(plain)).size;
// "No teeth" and "No teeth are numbed": not the same, but nobody should have to choose between them.
const words = (text) => ` ${(plain(text).match(/[\p{L}\p{N}%.]+/gu) || []).join(' ')} `;
export const tooClose = (a, b) => !alike(a, b) && [[a, b], [b, a]].some(([x, y]) => words(x).trim() && words(y).includes(words(x)));
const apart = (list, text) => list.reduce((out, x) => (out.some((y) => tooClose(text(x), text(y))) ? out : [...out, x]), []);

// Numbered lists in the notes that don't have a real order, so nobody could be asked to sort them.
export const NO_ORDER = [
  'carbs/Monosaccharides', 'transport/Moving glucose across the gut', 'cell-a/Getting mRNA ready to leave', 'mol-b/Worked example', 'tooth-1/Signals between the tissues',
  'an-chest/Great arteries and veins', 'an-jaw/The temporomandibular joint (TMJ)', 'cementum/Acellular first, then cellular', 'exam-chart/Full periodontal charting',
  'perio/Landmarks in a section through the gingiva', 'perio/Periodontitis', 'ppd-gdc/GDC Standards for the Dental Team', 'ppd-ethics/GDC principles of professionalism', 'wellbeing/Burnout',
  'study-1/Sleep hygiene', 'study-2/From short-term to long-term', 'study-3/Building habits', 'study-3/Your phone', 'study-3/Single-tasking', 'study-4/Before and during a lecture', 'study-4/Spacing your study',
  'soc-hist/What professional status depends on', 'enq-psych/Five approaches to health promotion', 'enq-research/Best evidence for effectiveness',
];
const NO_ORDER_AT_ALL = ['b2a-1', 'b2a-2', 'enq-intro']; // Every numbered list in these lectures.
const sortable = (lecture, p) => p.steps?.length > 2 && !NO_ORDER_AT_ALL.includes(lecture.id) && !NO_ORDER.includes(`${lecture.id}/${p.title}`);

const MOST_ROWS = 6, MOST_BLANKS = 5, FEWEST = 3;
// Cuts a long table into pieces of about the same size.
function pieces(rows) {
  const n = Math.ceil(rows.length / MOST_ROWS), at = (i) => Math.round((i * rows.length) / n);
  return Array.from({ length: n }, (_, i) => rows.slice(at(i), at(i + 1)));
}
const tables = (lecture, kind, fits) => lecture.parts.filter((p) => p.table?.head.length > 1).flatMap((p) => pieces(p.table.rows).map((rows, i, all) => ({
  id: `${lecture.id}--${kind}-${slug(p.title)}${all.length > 1 ? `-${i + 1}` : ''}`, lecture, title: p.title, head: p.table.head, rows, lists: Boolean(p.table.lists) }))).filter(fits);

const cells = ({ rows, lists }) => rows.flatMap((row, r) => row.map((text, c) => ({ r, c, text }))).filter((x) => x.text.trim() && (lists || x.c > 0));
const columnsIn = (list) => new Set(list.map((x) => x.c)).size;
// A name can have two rows ("Alpha-2" twice). Only one of them is asked, so there's never a second right answer. New answers go first.
function oneEach(rows, c) {
  const out = [], has = (row, i) => out.some((x) => alike(x[i], row[i]));
  rows.forEach((row) => { if (row[c].trim() && !has(row, 0) && !has(row, c)) out.push(row); });
  rows.forEach((row) => { if (row[c].trim() && !has(row, 0)) out.push(row); });
  return out;
}
// The columns that can be matched with the first one.
const matching = ({ head, rows }) => head.map((_, c) => c).filter((c) => c > 0 && different(oneEach(rows, c).map((row) => row[c])) >= FEWEST);

// Everything one lecture has for each game.
export const SETS = {
  steps: (lecture) => lecture.parts.filter((p) => sortable(lecture, p)).map((p) => ({ id: `${lecture.id}--steps-${slug(p.title)}`, lecture, title: p.title, steps: p.steps })),
  table: (lecture) => tables(lecture, 'table', (x) => different(cells(x).map((y) => y.text)) >= FEWEST && (!x.lists || columnsIn(cells(x)) > 1)),
  pairs: (lecture) => tables(lecture, 'pairs', (x) => !x.lists && matching(x).length > 0),
};

// The steps in some other order than the right one.
export function mixUp(steps, random = Math.random) {
  const out = shuffle(steps, random);
  return out.every((x, i) => x === steps[i]) ? [...out.slice(1), out[0]] : out;
}

// Which boxes to empty. In a table the first column always stays, because it says what the row is about.
export function blanksIn(set, random = Math.random) {
  const all = shuffle(cells(set), random), few = set.head.length === 2 && !set.lists ? all.length : Math.max(FEWEST, Math.ceil(all.length * 0.6));
  // Two rows with the same name can only be told apart by their other boxes, so those rows lose one box at most.
  const twice = (r) => set.rows.filter((row) => alike(row[0], set.rows[r][0])).length > 1;
  const out = [], clash = (x) => !set.lists && out.some((y) => tooClose(x.text, y.text) || (x.r === y.r && twice(x.r)));
  const take = (x) => { if (out.length < Math.min(MOST_BLANKS, few) && !out.includes(x) && (out.length < FEWEST || !clash(x))) out.push(x); };
  // Boxes that say something different come first. In side-by-side lists, so does one from every list.
  if (set.lists) set.head.forEach((_, c) => { const one = all.find((x) => x.c === c); if (one) take(one); });
  for (const x of all) if (!clash(x) && !out.some((y) => alike(x.text, y.text))) take(x);
  for (const x of all) if (!clash(x)) take(x);
  all.forEach(take);
  return out.sort((a, b) => (set.lists ? a.c - b.c || a.r - b.r : a.r - b.r || a.c - b.c));
}
// Whether some words belong in an empty box. In side-by-side lists, anything from the same list does.
export const belongs = (set, chip, blank) => alike(chip.text, blank.text) || (set.lists && chip.c === blank.c);

// Names from the first column, with what goes with each one in another column.
export function pairsIn(set, random = Math.random) {
  const c = shuffle(matching(set), random)[0], one = oneEach(shuffle(set.rows, random), c), all = set.rows.filter((row) => one.includes(row)), some = apart(one, (row) => row[c]);
  const rows = different(some.map((row) => row[c])) >= FEWEST ? all.filter((row) => some.includes(row)) : all;
  return { heads: [set.head[0], set.head[c]], pairs: rows.map((row) => [row[0], row[c]]) };
}
