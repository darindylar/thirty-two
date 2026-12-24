// Example progress, for screenshots and layout checks.
import { readFileSync } from 'node:fs';
const D = 86400000;
const topics = ['1252', '1251', '1253', '1254'].flatMap((m) => JSON.parse(readFileSync(new URL(`../content/year1/semester1/${m}.json`, import.meta.url), 'utf8')).topics.map((t) => ({ ...t, m })));
const all = topics.flatMap((t) => t.questions.map((q) => ({ ...q, m: t.m })));
export function seed() {
  const now = Date.now(), day = Math.floor(now / D), key = (n) => new Date(now - n * D).toISOString().slice(0, 10);
  const later = (n) => key(-n), entry = { what: '', day: '', m: '', mins: 0, got: 0, of: 0, note: '', done: '', del: false, at: 1 };
  const right = (id) => [id, { n: 1, r: 1, last: 'right', at: 1 }], wrong = (id) => [id, { n: 1, r: 0, last: 'wrong', at: 1 }];
  const card = (id, s, ivl, due) => [id, { s, step: 0, due, ivl, ease: 2.5, reps: 3, lapses: 0, at: 1 }];
  // A paper made of real questions, some wrong, blank or flagged.
  const items = ['1252', '1252', '1251', '1254', '1253', '1252'].flatMap((m, k) => all.filter((q) => q.m === m).slice(k * 9, k * 9 + 4)).map((q, i) => {
    const o = [...q.x]; o.splice(i % 5, 0, q.a);
    return { id: q.id, l: q.l, m: q.m, q: q.q, o, a: i % 5, c: i % 7 === 6 ? -1 : i % 4 === 3 ? (i + 1) % 5 : i % 5, f: i % 9 === 2, why: q.why };
  });
  const names = { 1252: ['Dental and Biomedical Sciences', 'green'], 1251: ['Clinical Skills and Practice', 'blue'], 1253: ['Personal and Professional Development', 'yellow'], 1254: ['Enquire', 'orange'] };
  const by = {}; for (const i of items) { by[i.m] ??= { r: 0, n: 0 }; by[i.m].n++; if (i.a === i.c) by[i.m].r++; }
  const score = items.filter((i) => i.a === i.c).length;
  const done = (n, ago, less) => ({ n, at: now - ago * D, started: now - ago * D, finished: now - ago * D, done: true, i: 0, left: 0, items, names, by, score: score - less });
  const days = Object.fromEntries(Array.from({ length: 50 }, (_, i) => i + 1).filter((i) => i < 5 || i % 3).map((i) => [key(i), { c: (i * 7) % 19, q: (i * 5) % 13, g: (i * 3) % 4 }]));
  return {
    settings: { name: 'Sam', exams: [{ id: 'a', name: 'Practice exam', date: later(21) }, { id: 'b', name: 'Dental and Biomedical Sciences end-of-year exam', date: later(140) }, { id: 'c', name: 'Old one', date: key(3) }] }, days,
    q: Object.fromEntries([...topics.filter((t, i) => i % 3 !== 2).flatMap((t, i) => t.questions.slice(0, 4 + (i * 7) % 30).map((q) => q.id)).map(right), ...['an-trigem-q1', 'an-trigem-q2', 'soc-1-q1', 'ecg-q3', 'enamel-q2'].map(wrong)]),
    c: Object.fromEntries([...topics.filter((t, i) => i % 3 !== 2).flatMap((t, i) => t.cards.slice(0, 10 + (i * 31) % 160)).map((c) => card(c.id, 'review', 9, day + 5)), card('pop-1-1', 'review', 5, day - 1), card('pop-1-3', 'review', 5, day), card('pop-1-4', 'learn', 0, now - 1000)]),
    conf: { 'mouth-neck': { v: 1, at: 1 }, ...Object.fromEntries(topics.slice(0, 5).flatMap((t) => t.lectures).map((l) => [l.id, { read: true, at: 1 }])) },
    notes: { 'an-trigem--the-key-points': { l: 'an-trigem', body: JSON.stringify({ name: 'The key points', parts: [{ points: ['Changed by me'] }] }), base: 'older', at: 1 } },
    mine: {
      'my-1': { f: 'My own card', b: 'In my own words', place: '1-1', at: 1 },
      'my-q1': { kind: 'q', l: 'enamel', q: 'Which cells make enamel, and what happens to them once the tooth comes through?', a: 'Ameloblasts, and they are lost', x: ['Odontoblasts', 'Cementoblasts'], why: 'So enamel can never grow back.', del: false, at: 2 },
      'my-q2': { kind: 'q', l: 'perio', q: 'My second question?', a: 'Yes', x: ['No'], why: '', del: false, at: 1 },
      'gone-an-trigem-q1': { kind: 'gone', del: false, at: 1 }, 'gone-enamel-q3': { kind: 'gone', del: false, at: 2 },
      'dump-perio': { kind: 'dump', step: 'check', text: 'The gingiva is keratinised.\nThe junctional epithelium sticks to the tooth.', got: ['point-0'], n: 0, of: 0, at: now }, 'dump-blood': { kind: 'dump', step: 'done', text: 'Red cells carry oxygen.', got: ['point-0'], n: 1, of: 9, at: now - 3 * D },
    },
    log: {
      'log-1': { ...entry, kind: 'study', what: 'Went over anatomy in the library with a friend', day: key(0), m: '1252', mins: 95 },
      'log-2': { ...entry, kind: 'study', what: 'Read the week 3 workbook', day: key(8), m: '1251', mins: 45 },
      'log-3': { ...entry, kind: 'mark', what: 'Biomolecules quiz', day: key(2), m: '1252', got: 17, of: 20, note: 'Go over the sugars again.' },
      'log-4': { ...entry, kind: 'practical', what: 'Hand washing', day: key(4), m: '1251', note: 'Missed my thumbs the first time.\nBetter on the second go.' },
      'log-5': { ...entry, kind: 'todo', what: 'Finish the anatomy workbook before the next session', day: later(3), m: '1252' },
      'log-6': { ...entry, kind: 'todo', what: 'Email my tutor' }, 'log-7': { ...entry, kind: 'todo', what: 'Print the lab sheet', day: key(6), done: key(6) }, 'log-8': { del: true, at: 1 },
    },
    mocks: { 1: done(3, 1, 0), 3: done(1, 12, 9), 4: { ...done(2, 6, 4), names: { 1254: names[1254] } }, 2: { ...done(4, 0, 0), done: false, left: 900000, items: items.map((i, n) => ({ ...i, c: n < 9 ? i.c : -1 })) } },
  };
}
