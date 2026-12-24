// Pure functions: no page, no network. Tested in tests/logic.test.js.
import { DAY, dayKey, dayNumber } from './anki.js';

export const PARTS = ['settings', 'q', 'c', 'conf', 'notes', 'mine', 'log', 'mocks', 'days'];
export const emptyState = () => Object.fromEntries(PARTS.map((p) => [p, {}]));

export const keyFirst = (cards) => [...cards].sort((a, b) => (b.k || 0) - (a.k || 0));

// Puts key cards first, and gives every lecture its own cards and questions, so a lecture and a topic can be asked the same things.
// "series" are the uni's own lectures, such as Anatomy 1 to 6. One can be split over several lectures of notes, its "pages".
export function prepare(module) {
  for (const topic of module.topics) {
    topic.given ??= topic.questions; // Every question that came with the site. "questions" leaves out the ones they deleted and adds their own.
    topic.cards = keyFirst(topic.cards);
    for (const card of topic.cards) card.m = module.code;
    for (const lecture of topic.lectures) {
      lecture.cards = topic.cards.filter((c) => c.l === lecture.id);
      lecture.questions = topic.questions.filter((q) => q.l === lecture.id);
    }
  }
  const notes = new Map(allLectures([module]).map(({ lecture }) => [lecture.id, lecture]));
  const fill = (x, pages) => Object.assign(x, { pages, cards: keyFirst(pages.flatMap((p) => p.cards)), questions: pages.flatMap((p) => p.questions) });
  for (const one of module.series || []) {
    for (const x of one.lectures) {
      fill(x, x.from.map((id) => notes.get(id)));
      x.heading = x.label ? `${x.label}: ${x.name}` : x.name;
      x.title = x.label ? `${one.name} ${x.label[0].toLowerCase()}${x.label.slice(1)}` : x.name; // Anatomy lecture 2
    }
    fill(one, [...new Set(one.lectures.flatMap((x) => x.pages))]).title = one.name;
  }
  return module;
}

// Leaves out the questions they deleted and adds the ones they wrote, everywhere at once: topics, lectures and series.
export function tailor(modules, mine) {
  const own = written(mine);
  for (const { topic } of allTopics(modules)) {
    const lectures = new Set(topic.lectures.map((l) => l.id));
    topic.questions = [...topic.given.filter((q) => !isGone(q, mine)), ...own.filter((q) => lectures.has(q.l))];
    for (const lecture of topic.lectures) lecture.questions = topic.questions.filter((q) => q.l === lecture.id);
  }
  for (const x of allSeries(modules).flatMap((one) => [one, ...one.lectures])) x.questions = x.pages.flatMap((p) => p.questions);
}
const isGone = (q, mine) => mine[`gone-${q.id}`]?.del === false;
// Their own questions, or the ones of them they've deleted.
export const written = (mine, gone = false) => Object.entries(mine).filter(([, x]) => x.kind === 'q' && Boolean(x.del) === gone).sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, x]) => ({ id, l: x.l, q: x.q, a: x.a, x: x.x, why: x.why || '', mine: true }));
// Every question they've deleted, the latest first.
export const deleted = (modules, mine) => {
  const at = (q) => mine[q.mine ? q.id : `gone-${q.id}`].at, known = new Set(allLectures(modules).map(({ lecture }) => lecture.id));
  return [...allTopics(modules).flatMap(({ topic }) => topic.given).filter((q) => isGone(q, mine)), ...written(mine, true).filter((q) => known.has(q.l))].sort((a, b) => at(b) - at(a));
};

export const allTopics = (modules) => modules.flatMap((module) => module.topics.map((topic) => ({ topic, module })));
export const allLectures = (modules) => allTopics(modules).flatMap(({ topic, module }) => topic.lectures.map((lecture) => ({ lecture, topic, module })));
export const allSeries = (modules) => modules.flatMap((m) => m.series || []);
// A module's notes in the order of the uni's own lectures.
export const taughtOrder = (module) => [...new Set(module.series.flatMap((x) => x.pages))];
export const allQuestions = (modules) => allTopics(modules).flatMap(({ topic }) => topic.questions);

/* Progress. "x" is a topic or a lecture. */

export const LEARNED = 0.9; // From here on it counts as learned.

function cardScore(card) {
  if (!card?.s || card.s === 'new') return 0;
  if (card.s !== 'review') return 0.25;
  return card.ivl >= 3 ? 1 : 0.6;
}
const mean = (list) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const seenCard = (c, state) => cardScore(state.c[c.id]) > 0;

// How much is learned, 0 to 1. Cards and questions count for half each.
export function level(x, state) {
  const halves = [];
  if (x.cards.length) halves.push(mean(x.cards.map((c) => cardScore(state.c[c.id]))));
  if (x.questions.length) halves.push(mean(x.questions.map((q) => (state.q[q.id]?.last === 'right' ? 1 : 0))));
  return mean(halves);
}
export const moduleLevel = (module, state) => mean(module.topics.map((t) => level(t, state)));
export const learned = (x, state) => level(x, state) >= LEARNED;
export const mistakes = (x, state) => x.questions.filter((q) => state.q[q.id]?.last === 'wrong');
export const wasRead = (lecture, state) => Boolean(state.conf[lecture.id]?.read);
export const started = (x, state) => x.questions.some((q) => state.q[q.id]) || x.cards.some((c) => seenCard(c, state)) || (x.lectures || [x]).some((l) => wasRead(l, state));
// Whether anything in it hasn't been looked at yet.
const unseen = (x, state) => x.questions.some((q) => !state.q[q.id]) || x.cards.some((c) => !seenCard(c, state));

// The lecture to do next. Shaky topics come first, then the module that's furthest behind.
// In there: whatever is already started, then the next new one, then the weakest.
export function suggest(modules, state) {
  const full = (x) => x.questions.length > 0 || x.cards.length > 0;
  const pick = (list) => list.find((x) => started(x, state) && unseen(x, state)) || list.find((x) => !started(x, state)) || [...list].sort((a, b) => level(a, state) - level(b, state))[0];
  const topics = allTopics(modules).filter(({ topic }) => full(topic));
  if (!topics.length) return null;
  const shaky = topics.filter(({ topic }) => state.conf[topic.id]?.v === 1 && !learned(topic, state));
  const behind = [...modules].filter((m) => m.topics.some(full)).sort((a, b) => moduleLevel(a, state) - moduleLevel(b, state) || b.credits - a.credits)[0];
  const list = shaky.length ? shaky : topics.filter(({ module }) => module === behind);
  const topic = pick(list.map((x) => x.topic));
  return { lecture: pick(topic.lectures.filter(full)), topic, module: list.find((x) => x.topic === topic).module };
}

// Started lectures that need the most work, for Progress.
export const weakest = (modules, state, count) => allLectures(modules)
  .filter(({ lecture }) => (lecture.questions.some((q) => state.q[q.id])) && !learned(lecture, state))
  .map((x) => ({ ...x, wrong: mistakes(x.lecture, state).length })).filter((x) => x.wrong > 0)
  .sort((a, b) => b.wrong / b.lecture.questions.length - a.wrong / a.lecture.questions.length || b.wrong - a.wrong).slice(0, count);

// The order new cards arrive in: every key card before the others, and in each of those, lectures already started first.
// Modules take turns. "fair" gives bigger modules more turns, so they all finish together.
export function newOrder(modules, state, fair = false) {
  const out = [];
  for (const m of modules) {
    const parts = [[], [], [], []];
    for (const { lecture } of allLectures([m])) for (const card of lecture.cards) parts[(card.k ? 0 : 2) + (started(lecture, state) ? 0 : 1)].push(card);
    parts.forEach((cards, part) => cards.forEach((card, i) => out.push({ card, part, at: fair ? (i + 0.5) / cards.length : i })));
  }
  return out.sort((a, b) => a.part - b.part || a.at - b.at).map((x) => x.card);
}

/* Days */

export const QUESTIONS_A_DAY = 5;
export const QUIZ_SIZE = 20;

// Unseen questions first, then ones to fix, then the ones answered longest ago.
export function questionSet(questions, state, count, random = Math.random) {
  const rank = (q) => { const s = state.q[q.id]; return !s ? 0 : s.last === 'wrong' ? 1 : 1 + s.at; };
  return shuffle(questions, random).sort((a, b) => rank(a) - rank(b)).slice(0, count);
}

// Questions for the daily brush: up to 3 mistakes, then the lectures they've started, then the lecture to do next.
export function dailyQuestions(modules, state, random = Math.random) {
  const wrong = shuffle(allQuestions(modules).filter((q) => state.q[q.id]?.last === 'wrong'), random).slice(0, 3);
  const lectures = allLectures(modules).map((x) => x.lecture), going = lectures.filter((l) => started(l, state));
  const next = suggest(modules, state)?.lecture;
  const out = [...wrong];
  for (const from of [going, next ? [next] : [], lectures]) {
    const left = from.flatMap((l) => l.questions).filter((q) => !out.includes(q));
    out.push(...questionSet(left, state, QUESTIONS_A_DAY - out.length, random));
  }
  return shuffle(out, random);
}

// Cards, questions and games all count.
const done = (day) => (day?.c || 0) + (day?.q || 0) + (day?.g || 0);
const active = (day) => done(day) > 0;

// Days in a row up to today. Today not being done yet doesn't break it.
export function streak(days, now) {
  let at = now, count = 0;
  if (!active(days[dayKey(at)])) at -= DAY;
  while (active(days[dayKey(at)])) { count++; at -= DAY; }
  return count;
}

// The last few weeks, Monday first, ending with this week.
export function calendar(days, now, weeks) {
  const today = dayNumber(now);
  const monday = today - ((today + 3) % 7) - (weeks - 1) * 7;
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const key = new Date((monday + i) * DAY).toISOString().slice(0, 10);
    const day = days[key] || {};
    return { key, done: done(day), active: active(day), today: monday + i === today, future: monday + i > today };
  });
}

// Whole days from today to a yyyy-mm-dd date, by the local calendar.
export function daysUntil(dateText, now) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateText || '')) return null;
  const [y, m, d] = dateText.split('-').map(Number);
  const today = new Date(now);
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) / DAY);
}

// Their exam dates. At first the site kept only one, without a name.
export const examsOf = (settings) => settings.exams || (settings.examDate ? [{ id: 'first', name: '', date: settings.examDate }] : []);
// The ones still to come, soonest first.
export const examsAhead = (settings, now) => examsOf(settings).map((x) => ({ ...x, days: daysUntil(x.date, now) }))
  .filter((x) => x.days !== null && x.days >= 0).sort((a, b) => a.days - b.days);

/* What Progress shows */

const dayOf = (key) => Date.parse(key) / DAY; // The day number of a yyyy-mm-dd date.

// The most days in a row they've ever managed.
export function bestStreak(days) {
  let best = 0, run = 0, last = null;
  for (const at of Object.keys(days).filter((k) => active(days[k])).map(dayOf).sort((a, b) => a - b)) {
    run = at === last + 1 ? run + 1 : 1;
    last = at;
    best = Math.max(best, run);
  }
  return best;
}
export const daysRevised = (days) => Object.values(days).filter(active).length;

// Everything done in one week, Monday to Sunday. back = 1 is last week.
export function weekTotals(state, now, back = 0) {
  const today = dayNumber(now), first = today - ((today + 3) % 7) - back * 7, inWeek = (key) => dayOf(key) >= first && dayOf(key) < first + 7;
  const out = { days: 0, c: 0, q: 0, g: 0, n: 0, mins: 0 };
  for (const [key, day] of Object.entries(state.days)) {
    if (!inWeek(key)) continue;
    if (active(day)) out.days++;
    for (const k of ['c', 'q', 'g', 'n']) out[k] += day[k] || 0;
  }
  out.mins = minutes(logged(state.log, 'study').filter((x) => inWeek(x.day)));
  return out;
}

// How many of every answer they've given were right.
export function answers(questions, state) {
  const seen = questions.map((q) => state.q[q.id]).filter(Boolean), sum = (k) => seen.reduce((n, x) => n + (x[k] || 0), 0);
  return { n: sum('n'), r: sum('r') };
}

// How far along each card is. Like Anki, one that comes back after 3 weeks or more is known well.
export const KNOWN_WELL = 21;
export function cardStages(cards, state) {
  const out = { unmet: 0, learning: 0, kept: 0, well: 0 };
  for (const { id } of cards) {
    const card = state.c[id];
    out[!card?.s || card.s === 'new' ? 'unmet' : card.s !== 'review' ? 'learning' : card.ivl >= KNOWN_WELL ? 'well' : 'kept']++;
  }
  return out;
}

// How many cards come back on each of the next few days. Late ones, and ones still being learned, count for today.
export function comingBack(cards, state, now, count = 7) {
  const today = dayNumber(now), out = Array(count).fill(0);
  for (const { id } of cards) {
    const card = state.c[id];
    if (!card?.s || card.s === 'new') continue;
    const at = card.s === 'review' ? Math.max(0, card.due - today) : 0;
    if (at < count) out[at]++;
  }
  return out;
}

/* The student's own log: study time, marks, practicals and things to do */

// Newest first. Deleted ones stay as a marker, so they go from every device.
export const logged = (log, kind) => Object.entries(log).filter(([, x]) => !x.del && (!kind || x.kind === kind)).map(([id, x]) => ({ ...x, id }))
  .sort((a, b) => (b.done || b.day).localeCompare(a.done || a.day) || b.at - a.at);
// The focus timer keeps one line for each day on each device. They read as one line a day.
export function joinFocus(entries) {
  const days = new Map(), out = [];
  for (const x of entries) {
    const there = x.id.startsWith('focus-') && days.get(x.day);
    if (there) { there.mins += x.mins; there.ids.push(x.id); continue; }
    const one = x.id.startsWith('focus-') ? { ...x, ids: [x.id] } : x;
    if (one !== x) days.set(x.day, one);
    out.push(one);
  }
  return out;
}
export const minutes = (entries) => entries.reduce((sum, x) => sum + (x.mins || 0), 0);
export const lasted = (mins) => (mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}`);
// Things still to do, the soonest first and the ones without a date last.
export const toDo = (log) => logged(log, 'todo').filter((x) => !x.done).sort((a, b) => (a.day || '9').localeCompare(b.day || '9') || a.at - b.at);
export const averageMark = (log) => { const marks = logged(log, 'mark').filter((x) => x.of > 0); return marks.length ? Math.round(mean(marks.map((x) => x.got / x.of)) * 100) : null; };

export function shuffle(list, random = Math.random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/* Mocks */

// A mock is like the real paper, so their own questions stay out of it.
const forMocks = (module) => module.topics.flatMap((t) => t.questions).filter((q) => !q.mine);
// Splits a mock between modules by credits, like the real paper.
// If one module runs out of questions, the paper gets shorter so the split still holds.
export function mockCounts(modules, wanted) {
  const credits = modules.reduce((sum, m) => sum + m.credits, 0);
  const available = (m) => forMocks(m).length;
  const total = Math.min(wanted, ...modules.map((m) => Math.floor((available(m) * credits) / m.credits)));
  const parts = modules.map((m) => ({ code: m.code, exact: (total * m.credits) / credits, max: available(m) }));
  for (const p of parts) p.n = Math.min(Math.floor(p.exact), p.max);
  let left = total - parts.reduce((sum, p) => sum + p.n, 0);
  for (const p of [...parts].sort((a, b) => (b.exact % 1) - (a.exact % 1))) {
    if (left > 0 && p.n < p.max) { p.n++; left--; }
  }
  return Object.fromEntries(parts.map((p) => [p.code, p.n]));
}

export const mockSize = (modules, wanted) => Object.values(mockCounts(modules, wanted)).reduce((a, b) => a + b, 0);

// Each mock keeps its own copy of its questions, so old ones can still be reviewed after the site changes.
export function buildMock(modules, state, wanted, minutes, now, random = Math.random) {
  const used = {};
  for (const mock of Object.values(state.mocks)) for (const item of mock.items || []) used[item.id] = (used[item.id] || 0) + 1;
  const sizes = mockCounts(modules, wanted);
  const items = modules.flatMap((m) =>
    shuffle(forMocks(m), random)
      .sort((a, b) => (used[a.id] || 0) - (used[b.id] || 0)) // questions from earlier mocks come last
      .slice(0, sizes[m.code])
      .map((q) => {
        const options = shuffle([q.a, ...q.x], random);
        return { id: q.id, l: q.l, m: m.code, q: q.q, o: options, a: options.indexOf(q.a), c: -1, f: false, why: q.why };
      }));
  const n = Math.max(0, ...Object.values(state.mocks).map((m) => m.n || 0)) + 1;
  const time = Math.round((items.length / wanted) * minutes) * 60000; // Shorter when there aren't enough questions.
  return { n, at: now, started: now, done: false, i: 0, time, left: time, items: shuffle(items, random),
    names: Object.fromEntries(modules.map((m) => [m.code, [m.name, m.colour]])) };
}

export function markMock(mock) {
  const by = {};
  for (const item of mock.items) {
    by[item.m] ??= { r: 0, n: 0 };
    by[item.m].n++;
    if (item.c === item.a) by[item.m].r++;
  }
  return { by, score: Object.values(by).reduce((sum, m) => sum + m.r, 0) };
}

/* Joining and restoring progress */

// For each item, the most recent one wins. Days are added together when they are
// separate work (signing in), and not when they may be the same work (a backup).
export function mergeStates(account, device, { addDays = true } = {}) {
  const out = structuredClone({ ...emptyState(), ...account });
  for (const part of ['q', 'c', 'conf', 'notes', 'mine', 'log', 'mocks']) {
    for (const [id, item] of Object.entries(device[part] || {})) {
      if (!out[part][id] || (item.at || 0) > (out[part][id].at || 0)) out[part][id] = item;
    }
  }
  for (const [key, day] of Object.entries(device.days || {})) {
    out.days[key] ??= {};
    for (const [k, v] of Object.entries(day)) out.days[key][k] = addDays ? (out.days[key][k] || 0) + v : Math.max(out.days[key][k] || 0, v);
  }
  out.settings = { ...(device.settings || {}), ...(account.settings || {}) };
  return out;
}

// How much each day's totals went up or down. The account adds this on, so work on two devices at once is all counted.
export function dayChanges(before, after = {}) {
  const out = {};
  for (const [key, day] of Object.entries(after)) for (const [k, v] of Object.entries(day)) { const by = v - (before[key]?.[k] || 0); if (by) (out[key] ??= {})[k] = by; }
  return out;
}

// Checks a backup file and keeps only the parts the site understands.
export function readBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { return null; }
  if (data?.app !== 'thirty-two' || typeof data.state !== 'object' || !data.state) return null;
  const out = emptyState();
  for (const part of PARTS) {
    const value = data.state[part];
    if (value && typeof value === 'object' && !Array.isArray(value)) out[part] = value;
  }
  return out;
}

// Changes this device never got confirmed: keep each one unless the account has something newer.
export function lateChanges(account, held) {
  const out = {};
  for (const [part, items] of Object.entries(held)) {
    for (const [id, item] of Object.entries(items)) {
      const there = account[part]?.[id];
      if (there?.at > item?.at) continue;
      const best = part === 'days' && there ? Object.fromEntries([...new Set([...Object.keys(there), ...Object.keys(item)])].map((k) => [k, Math.max(there[k] || 0, item[k] || 0)])) : item;
      (out[part] ??= {})[id] = best;
    }
  }
  return out;
}

// Whether two pieces of saved data match, whatever order their fields are in.
export function same(a, b) {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object' || Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((k) => Object.hasOwn(b, k) && same(a[k], b[k]));
}
