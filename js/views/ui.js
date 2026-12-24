// Pieces shared by the pages.
import { h, plural, put, tally } from '../dom.js';
import { mascot } from '../mascot.js';
import * as L from '../logic.js';
import { bestPart, slug, wordsIn } from '../notes.js';
import { dayKey } from '../anki.js';
import { getState, save } from '../store.js';

export const LETTERS = 'ABCDE';
export const link = (href, text, cls) => h('a', { href, class: cls }, text);
// Words between ** and ** are key terms. A ** without a partner stays as it is.
export function rich(text) {
  const bits = text.split('**');
  if (bits.length % 2 === 0) bits.push(`${bits.splice(-2).join('**')}`);
  return bits.map((bit, i) => (i % 2 ? h('strong', {}, bit) : bit));
}
export const bare = (text) => text?.replaceAll('**', ''); // For labels, which can't be bold.
export const shortDate = (at) => new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const findTopic = (course, id) => L.allTopics(course.modules).find((e) => e.topic.id === id);
export const findLecture = (course, id) => L.allLectures(course.modules).find((e) => e.lecture.id === id);
// One of the uni's own lectures, or a whole series of them.
export const findSeries = (course, id) => L.allSeries(course.modules).flatMap((x) => [x, ...x.lectures]).find((x) => x.id === id);
export const allCards = (course) => L.allTopics(course.modules).flatMap(({ topic }) => topic.cards);
export const mistakesIn = (course) => L.allTopics(course.modules).flatMap(({ topic }) => L.mistakes(topic, getState()));

// Whether a lecture is ticked off as read.
export const markRead = (id, read = true) => save({ conf: { [id]: { read, at: Date.now() } } });

export const readTick = (lecture, state) => { const read = L.wasRead(lecture, state); return h('span', { class: `tick${read ? ' on' : ''}`, role: 'img', 'aria-label': read ? 'Read' : 'Not read yet' }); };

// Where in the notes to go over a question, as a link.
export function notesFor(course, q) {
  const hit = q.l && findLecture(course, q.l);
  if (!hit) return null;
  const part = bestPart(hit.lecture, `${q.a} ${q.q} ${q.why}`);
  return h('p', { class: 'go-over' }, link(`#/notes/${hit.lecture.id}${part ? `/${slug(part)}` : ''}`, ['Go over it: ', part || hit.lecture.name]));
}

export const today = () => getState().days[dayKey(Date.now())] || {};

// Adds to today's totals: c cards, q questions, g games, f focus sessions, n new cards, b brushes. n1251 and more1251 are the new cards met and the extra ones allowed in one module.
export function bump(change) {
  const day = { ...today() };
  for (const [k, v] of Object.entries(change)) day[k] = Math.max(0, (day[k] || 0) + v);
  return { days: { [dayKey(Date.now())]: day } };
}

function mark(id, right, day) {
  const old = getState().q[id] || {};
  save({ q: { [id]: { n: (old.n || 0) + 1, r: (old.r || 0) + (right ? 1 : 0), last: right ? 'right' : 'wrong', at: Date.now() } }, ...bump(day) });
}
export const record = (q, right) => mark(q.id, right, { q: 1 });
export const played = (id, right) => mark(id, right, { g: 1 }); // One list or table in a game.

// Notes, Questions and Cards can be sorted by topic or by the uni's own lectures. It's one choice for all three, saved in their account.
export const byLecture = () => getState().settings.sort === 'lecture';
export function sortSwitch() {
  const now = byLecture() ? 'lecture' : 'topic';
  const choose = (id) => { save({ settings: { sort: id } }); document.querySelector('[name="sort"]:checked')?.focus({ preventScroll: true }); }; // The page was drawn again.
  return h('fieldset', { class: 'segments sort' }, h('legend', {}, 'Sort by'), h('div', {}, [['topic', 'Topic'], ['lecture', 'Lecture']].map(([id, name]) => h('label', {},
    h('input', { type: 'radio', name: 'sort', value: id, checked: id === now, onchange: () => choose(id) }), h('span', {}, h('span', {}, name))))));
}

// A list to pick one lecture from. "only" leaves out the ones that don't fit.
export const lectureSelect = (course, { value, first, only = () => true, ...props }) => h('select', props, h('option', { value: '' }, first), course.modules.map((m) => {
  const some = (byLecture() ? L.taughtOrder(m) : L.allLectures([m]).map((x) => x.lecture)).filter(only);
  return some.length > 0 && h('optgroup', { label: m.name }, some.map((x) => h('option', { value: x.id, selected: x.id === value }, x.name)));
}));

/* Searching */

// Marks the words that were searched for.
export function lit(text, look) {
  const out = [], low = text.toLowerCase();
  let at = 0;
  while (at < text.length) {
    const next = look.map((w) => [low.indexOf(w, at), w.length]).filter(([i]) => i >= 0).sort((x, y) => x[0] - y[0] || y[1] - x[1])[0];
    if (!next) break;
    out.push(text.slice(at, next[0]), h('mark', {}, text.slice(next[0], next[0] + next[1])));
    at = next[0] + next[1];
  }
  return [...out, text.slice(at)];
}

// A search box and what it finds. "all" is what the page shows when nothing is being searched for.
// find(asked) gives { hits, total }, show(hit, look) draws one of them, and more(asked) goes above them.
// "memory" keeps the last search while the site is open, so coming back from a result shows the others again.
export function finder({ label, example, noun, memory, all, find, show, more }) {
  let timer = null;
  const said = h('p', { class: 'hint', role: 'status' }), above = h('div', {}), found = h('ul', { class: 'found' });
  const input = h('input', { type: 'search', id: 'find', value: memory.asked, placeholder: `For example, ${example}`, autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => { clearTimeout(timer); timer = setTimeout(run, 120); }, onkeydown: (e) => { if (e.key === 'Enter') { run(); input.blur(); } } });
  function run() {
    clearTimeout(timer);
    memory.asked = input.value.trim();
    const look = wordsIn(memory.asked), { hits, total } = look.length ? find(memory.asked) : { hits: [], total: 0 };
    all.hidden = look.length > 0;
    said.textContent = !look.length ? '' : !total ? 'Nothing found. Try fewer words, or a shorter one.'
      : total > hits.length ? `The best ${hits.length} of ${tally(total)} ${noun}s` : `Found ${noun === 'place' ? 'in ' : ''}${plural(total, noun)}`;
    put(above, total > 0 && more?.(memory.asked));
    put(found, hits.map((x) => show(x, look)));
  }
  if (memory.asked) run();
  return { parts: [h('div', { class: 'find' }, h('label', { for: 'find' }, label), input), said, above, found], stop: () => clearTimeout(timer) };
}

// A short hint from the tooth. "Got it" hides it for good, on every device.
export function tip(id, text) {
  if (getState().settings.tips?.[id]) return null;
  const el = h('aside', { class: 'tip' }, mascot('happy'), h('p', {}, text),
    h('button', { class: 'text-button', onclick: () => { el.remove(); save({ settings: { tips: { ...getState().settings.tips, [id]: true } } }); } }, 'Got it'));
  return el;
}

export const pageHead = (title, text) => h('header', { class: 'page-head' }, h('h1', { tabindex: '-1' }, title), text && h('p', {}, text));

// One number with a few words under it, for a list of them.
export const big = (value, text) => h('li', {}, h('strong', {}, value), h('span', {}, text));

export const progressTabs = (now) => h('nav', { class: 'place-row', 'aria-label': 'Progress pages' }, [['', 'Overview'], ['log', 'My log']].map(([id, name]) =>
  h('a', { class: 'place', href: `#/progress${id && `/${id}`}`, 'aria-current': id === now ? 'page' : undefined }, name)));

export const runHead = (back, text, value, max) => h('div', { class: 'run-head' }, link(back, 'Leave', 'back'), h('p', {}, text),
  h('progress', { max, value, 'aria-label': 'Progress' }));

export function options(list, right, { chosen, reveal, off, onPick }) {
  return h('div', { class: 'options' }, list.map((text, i) => {
    const isRight = i === right, isChosen = i === chosen;
    const mark = reveal && isRight ? 'right' : reveal && isChosen ? 'wrong' : isChosen ? 'chosen' : '';
    const verdict = reveal && (isRight ? (isChosen ? 'Your answer, correct' : 'Correct answer') : isChosen && 'Your answer');
    return h('button', { class: `option ${mark}`, disabled: reveal || off, 'aria-pressed': reveal ? undefined : String(isChosen), onclick: () => onPick(i) },
      h('span', { class: 'letter', 'aria-hidden': 'true' }, LETTERS[i]), h('span', {}, text), verdict && h('span', { class: 'verdict' }, verdict));
  }));
}

export function keys(handler) {
  const fn = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    handler(e);
  };
  document.addEventListener('keydown', fn);
  return () => document.removeEventListener('keydown', fn);
}

export function download(data, name, type) {
  const a = h('a', { href: URL.createObjectURL(new Blob([data], { type })), download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000); // iPhones ask first, so the file has to wait.
}

// A page that redraws itself whenever saved data changes.
export function livePage(title, cls, build) {
  const el = h('div', { class: cls });
  const draw = () => put(el, build(draw));
  draw();
  return { el, title, onData: draw };
}

export const empty = (title, text, href = '#/', label = 'Go home') => ({ title, el: h('div', { class: 'finish' }, mascot('oops'), pageHead(title, text), link(href, label, 'button')) });
export const missing = () => empty('That page isn\'t here', 'It may have been renamed or removed.');
