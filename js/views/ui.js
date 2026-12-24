// Pieces shared by the pages.
import { h, put } from '../dom.js';
import { mascot } from '../mascot.js';
import * as L from '../logic.js';
import { bestPart, slug } from '../notes.js';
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

// Adds to today's totals: c cards, q questions, n new cards, b brushes. n1251 and more1251 are the new cards met and the extra ones allowed in one module.
export function bump(change) {
  const day = { ...today() };
  for (const [k, v] of Object.entries(change)) day[k] = Math.max(0, (day[k] || 0) + v);
  return { days: { [dayKey(Date.now())]: day } };
}

export function record(q, right) {
  const old = getState().q[q.id] || {};
  save({ q: { [q.id]: { n: (old.n || 0) + 1, r: (old.r || 0) + (right ? 1 : 0), last: right ? 'right' : 'wrong', at: Date.now() } }, ...bump({ q: 1 }) });
}

// Notes, Questions and Cards can be sorted by topic or by the uni's own lectures. It's one choice for all three, saved in their account.
export const byLecture = () => getState().settings.sort === 'lecture';
export function sortSwitch() {
  const now = byLecture() ? 'lecture' : 'topic';
  const choose = (id) => { save({ settings: { sort: id } }); document.querySelector('[name="sort"]:checked')?.focus({ preventScroll: true }); }; // The page was drawn again.
  return h('fieldset', { class: 'segments sort' }, h('legend', {}, 'Sort by'), h('div', {}, [['topic', 'Topic'], ['lecture', 'Lecture']].map(([id, name]) => h('label', {},
    h('input', { type: 'radio', name: 'sort', value: id, checked: id === now, onchange: () => choose(id) }), h('span', {}, h('span', {}, name))))));
}

// A short hint from the tooth. "Got it" hides it for good, on every device.
export function tip(id, text) {
  if (getState().settings.tips?.[id]) return null;
  const el = h('aside', { class: 'tip' }, mascot('happy'), h('p', {}, text),
    h('button', { class: 'text-button', onclick: () => { el.remove(); save({ settings: { tips: { ...getState().settings.tips, [id]: true } } }); } }, 'Got it'));
  return el;
}

export const pageHead = (title, text) => h('header', { class: 'page-head' }, h('h1', { tabindex: '-1' }, title), text && h('p', {}, text));

export const runHead = (back, text, value, max) => h('div', { class: 'run-head' }, link(back, 'Leave', 'back'), h('p', {}, text),
  h('progress', { max, value, 'aria-label': 'Progress' }));

export function options(list, right, { chosen, reveal, onPick }) {
  return h('div', { class: 'options' }, list.map((text, i) => {
    const isRight = i === right, isChosen = i === chosen;
    const mark = reveal && isRight ? 'right' : reveal && isChosen ? 'wrong' : isChosen ? 'chosen' : '';
    const verdict = reveal && (isRight ? (isChosen ? 'Your answer, correct' : 'Correct answer') : isChosen && 'Your answer');
    return h('button', { class: `option ${mark}`, disabled: reveal, 'aria-pressed': reveal ? undefined : String(isChosen), onclick: () => onPick(i) },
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
