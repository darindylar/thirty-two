import { h, put, plural } from '../dom.js';
import { mascot, bugIcon } from '../mascot.js';
import { celebrate } from '../confetti.js';
import { labelQuestions, toothQuestions } from '../diagram.js';
import * as L from '../logic.js';
import { sortDeck } from '../anki.js';
import { indexItems, searchItems } from '../notes.js';
import { getState, save } from '../store.js';
import { everyCard, newLeft, studyRun } from './cards.js';
import { dropper, ownPage } from './own.js';
import { gameTiles } from './play.js';
import { LETTERS, bump, byLecture, empty, findLecture, findSeries, findTopic, finder, keys, link, lit, missing, mistakesIn, notesFor, options, pageHead, record, runHead, sortSwitch, tip } from './ui.js';

const MIXED = 10;
const opened = new Set(); // Which modules are folded open, kept while the site is open.

// Questions from the lectures they've started. Before that, from everywhere.
function known(course, state) {
  const all = L.allLectures(course.modules).map((x) => x.lecture), going = all.filter((l) => L.started(l, state)).flatMap((l) => l.questions);
  return going.length >= MIXED ? going : L.allQuestions(course.modules);
}

const memory = { asked: '' }; // The last search.
const questionIndex = (course) => indexItems(L.allLectures(course.modules).flatMap(({ lecture, module }) => lecture.questions.map((q) => ({ q, module, name: lecture.name, head: q.q, body: `${q.a}\n${q.why}` }))));
const LAST = { right: 'You got this right last time', wrong: 'You got this wrong last time' };
// A question that was found. The answer stays folded away, so they can test themselves first.
const foundQuestion = (course) => ({ q, module, name }, look) => h('li', { 'data-colour': module.colour }, h('details', {},
  h('summary', {}, h('span', { class: 'key' }, name), h('strong', {}, lit(q.q, look))),
  h('div', { class: 'told' }, h('p', { class: 'review-a' }, lit(q.a, look)), h('p', {}, lit(q.why, look)), h('p', { class: 'hint' }, LAST[getState().q[q.id]?.last] || 'Not answered yet'), notesFor(course, q), dropper(q))));

export function questionsPage(course, page) {
  if (page === 'mine') return ownPage(course);
  if (page) return missing();
  const all = h('div', {});
  let index = null;
  function draw() {
    const state = getState(), wrong = mistakesIn(course).length, going = known(course, state).length < L.allQuestions(course.modules).length;
    const own = L.allQuestions(course.modules).filter((q) => q.mine).length, gone = L.deleted(course.modules, state.mine).length;
    const right = (questions) => { const n = questions.filter((q) => state.q[q.id]?.last === 'right').length; return n ? `${n} of ${questions.length} right` : plural(questions.length, 'question'); };
    const row = (href, name, questions) => h('li', {}, link(href, name), h('span', {}, right(questions)));
    const topics = (m) => m.topics.filter((t) => t.questions.length).map((t) => row(`#/quiz/topic/${t.id}`, t.name, t.questions));
    const lectures = (one) => one.lectures.filter((x) => x.questions.length).map((x) => row(`#/quiz/series/${x.id}`, x.heading, x.questions));
    const series = (m) => m.series.filter((one) => one.questions.length).map((one) => h('section', {}, h('h4', {}, link(`#/quiz/series/${one.id}`, one.name)), h('ul', { class: 'rows' }, lectures(one))));
    put(all,
      h('div', { class: 'choices two' },
        link('#/quiz/mixed', [h('strong', {}, 'Mixed'), h('span', {}, `${MIXED} questions from ${going ? 'the lectures you\'ve started' : 'everywhere'}`)], 'choice main'),
        link('#/quiz/mistakes', [h('strong', {}, bugIcon(), 'Sugar bugs'), h('span', {}, wrong ? `${plural(wrong, 'mistake')} to fix` : 'No mistakes to fix')], 'choice')),
      h('h2', {}, 'Games'), h('div', { class: 'choices games' }, gameTiles(),
        link('#/quiz/label', [h('strong', {}, 'Label the tooth'), h('span', {}, '7 parts to name')], 'choice'),
        link('#/quiz/teeth', [h('strong', {}, 'Name that tooth'), h('span', {}, 'Palmer and FDI numbers')], 'choice')),
      h('h2', {}, 'Choose what to practise'), sortSwitch(),
      course.modules.map((m) => {
        const box = h('details', { class: 'notes-module', 'data-colour': m.colour, open: opened.has(m.code) },
          h('summary', {}, h('h3', { class: 'key' }, m.name), h('span', { class: 'hint' }, right(m.topics.flatMap((t) => t.questions)))),
          h('ul', { class: 'rows' }, h('li', {}, link(`#/quiz/module/${m.code}`, 'All of it, mixed up'), h('span', {}, `${L.QUIZ_SIZE} at a time`)),
            !byLecture() ? topics(m) : m.series.length === 1 && lectures(m.series[0])),
          byLecture() && m.series.length > 1 && series(m));
        box.addEventListener('toggle', () => { if (box.open) opened.add(m.code); else opened.delete(m.code); });
        return box;
      }),
      h('div', { class: 'choices' }, link('#/questions/mine', [h('strong', {}, 'Write your own'), h('span', {}, own || gone ? [own && `${plural(own, 'question')} so far`, gone && `${gone} deleted`].filter(Boolean).join(', ') : 'Add questions about anything you like')], 'choice')),
      tip('questions', 'Mixed is the best one for remembering. Jumping between topics feels harder, and that\'s why it works.'));
  }
  draw();
  const search = finder({ label: 'Search all the questions', example: 'dentine', noun: 'question', memory, all, show: foundQuestion(course),
    find: (asked) => searchItems(index ??= questionIndex(course), asked),
    more: (asked) => h('div', { class: 'actions' }, link(`#/quiz/find/${encodeURIComponent(asked)}`, 'Answer these questions', 'button')) });
  return { el: h('div', { class: 'narrow' }, pageHead('Questions', 'Pick the best answer. You\'ll see why straight away.'), search.parts, all), title: 'Questions', onData() { index = null; draw(); }, leave: search.stop };
}

const CHEERS = ['Correct!', 'Spotless!', 'Yes, that\'s it!', 'Sparkling!'];

// Asks a list of questions one at a time inside el. onDone gets the ones missed and how many there were, without any they deleted on the way.
export function questionRun(el, { title, questions, back, keep = true, onDone }) {
  const items = questions.map((q) => { const list = L.shuffle([q.a, ...q.x]); return { q, list, right: list.indexOf(q.a) }; });
  let at = 0, chosen = null, row = 0;

  function pick(i) {
    if (chosen !== null || at >= items.length || items[at].gone) return;
    chosen = i;
    const { q, right } = items[at];
    if (i === right) row++; else { row = 0; items[at].missed = true; }
    if (keep) record(q, i === right);
    draw();
    el.querySelector('.feedback .button')?.focus();
  }
  function next() {
    at++; chosen = null;
    if (at >= items.length) { const left = items.filter((x) => !x.gone); return onDone(left.filter((x) => x.missed).map((x) => x.q), left.length); }
    draw();
    el.querySelector('.stem')?.focus();
  }
  function draw() {
    const { q, list, right, gone } = items[at], ok = chosen === right;
    const on = h('button', { class: 'button', onclick: next }, at + 1 < items.length ? 'Next' : 'Finish');
    put(el, runHead(back, `${title}, ${at + 1} of ${items.length}`, at + (chosen !== null ? 1 : 0), items.length),
      h('div', { class: q.figure ? 'with-figure' : '' }, q.figure?.(),
        h('div', {}, h('h1', { class: 'stem', tabindex: '-1' }, q.q),
          options(list, right, { chosen, reveal: chosen !== null, off: gone, onPick: pick }),
          h('div', { 'aria-live': 'polite' }, chosen !== null && h('div', { class: `feedback ${ok ? 'right' : 'wrong'}` },
            mascot(ok ? 'proud' : 'oops'),
            h('div', {}, h('p', { class: 'feedback-head' }, ok ? (row >= 3 ? `${row} in a row!` : CHEERS[at % CHEERS.length]) : `Answer: ${q.a}`), h('p', {}, q.why)), on)),
          keep && dropper(q, { gone, onChange(yes) { items[at].gone = yes; draw(); el.querySelector('.drop button').focus({ preventScroll: true }); } }),
          gone && chosen === null && h('div', { class: 'actions' }, on))));
  }
  draw();
  return keys((e) => {
    if (chosen !== null) return;
    const i = /^[1-5]$/.test(e.key) ? Number(e.key) - 1 : e.key.length === 1 ? LETTERS.indexOf(e.key.toUpperCase()) : -1;
    if (i >= 0 && i < items[at]?.list.length) pick(i);
  });
}

const missedList = (course, missed) => missed.length > 0 && h('ul', { class: 'review' }, missed.map((q) => h('li', {},
  !q.figure && h('p', {}, q.q), h('p', { class: 'review-a' }, q.a), h('p', { class: 'hint' }, q.why), notesFor(course, q))));

export function quiz(course, kind, id) {
  const pick = (questions, count = L.QUIZ_SIZE) => L.questionSet(questions, getState(), count);
  const sets = {
    mixed: () => ['Mixed', pick(known(course, getState()), MIXED), '#/questions'],
    mine: () => ['Your questions', pick(L.allQuestions(course.modules).filter((q) => q.mine)), '#/questions/mine'],
    mistakes: () => ['Sugar bugs', L.shuffle(mistakesIn(course)).slice(0, L.QUIZ_SIZE), '#/questions'],
    label: () => ['Label the tooth', labelQuestions(), '#/questions'],
    teeth: () => ['Name that tooth', toothQuestions(), '#/questions'],
    module: () => { const m = course.modules.find((x) => x.code === id); return m && [m.name, pick(m.topics.flatMap((t) => t.questions)), '#/questions']; },
    topic: () => { const t = findTopic(course, id); return t && [t.topic.name, pick(t.topic.questions), `#/topic/${id}`]; },
    series: () => { const x = findSeries(course, id); return x && [x.title, pick(x.questions), '#/questions']; },
    find: () => id && [`Questions about "${id}"`, pick(searchItems(questionIndex(course), id, Infinity).hits.map((x) => x.q)), '#/questions'],
    lecture: () => { const x = findLecture(course, id); return x && [x.lecture.name, pick(x.lecture.questions), `#/topic/${x.topic.id}`]; },
  };
  const set = Object.hasOwn(sets, kind || '') && sets[kind]();
  if (!set) return missing();
  const [title, questions, back] = set;
  if (!questions.length) {
    return kind === 'mistakes' ? empty('No bugs here', 'Any question you get wrong will wait here until you fix it.', back, 'Back to questions')
      : empty(title, 'There are no questions here yet.', back, 'Go back');
  }
  const el = h('div', { class: 'narrow' });
  let off = () => {};
  function start(list) {
    off();
    off = questionRun(el, { title, questions: L.shuffle(list), back, keep: kind !== 'label' && kind !== 'teeth', onDone: (missed, total) => finish(total, missed) });
  }
  function finish(total, missed) {
    if (!total) { const none = empty('That was all of them', 'You deleted every question in this quiz.', back, 'Go back').el; put(el, none); none.querySelector('h1').focus(); return; }
    put(el, h('div', { class: 'finish' }, mascot(missed.length ? 'happy' : 'proud'),
      pageHead(`${total - missed.length} out of ${total}`, missed.length ? 'Here\'s what to go over.' : 'Every one correct.'),
      missedList(course, missed),
      h('div', { class: 'actions' }, missed.length > 0 && h('button', { class: 'button', onclick: () => start(missed) }, 'Retry these'),
        link(back, 'Done', missed.length ? 'button quiet' : 'button'))));
    scrollTo(0, 0);
    el.querySelector('h1').focus();
    if (!missed.length) celebrate();
  }
  start(questions);
  return { el, title, leave: () => off() };
}

/* Today's brush: a few cards, then a few mixed questions */

const NEW_IN_BRUSH = 10, DUE_IN_BRUSH = 20;

export function brushPlan(course) {
  const state = getState();
  const deck = sortDeck(everyCard(course, true), state.c, Date.now(), newLeft);
  return {
    cards: [...deck.learning, ...deck.review.slice(0, DUE_IN_BRUSH), ...deck.fresh.slice(0, NEW_IN_BRUSH)],
    questions: L.dailyQuestions(course.modules, state),
  };
}

export function brush(course) {
  const plan = brushPlan(course);
  if (!plan.cards.length && !plan.questions.length) return empty('Nothing to brush yet', 'This semester has no questions or cards yet.');
  const el = h('div', { class: 'narrow' });
  let off = () => {};
  const ask = () => {
    off();
    off = () => {};
    if (plan.questions.length) off = questionRun(el, { title: 'Today\'s brush', questions: plan.questions, back: '#/', onDone: finish });
    else finish([]);
  };
  function finish(missed) {
    save(bump({ b: 1 }));
    const days = L.streak(getState().days, Date.now());
    put(el, h('div', { class: 'finish' }, mascot('proud', { brushing: true }),
      pageHead('All clean!', `That's ${plural(days, 'day')} in a row. See you tomorrow.`),
      missed.length > 0 && h('p', { class: 'bug-line' }, bugIcon(), `${plural(missed.length, 'bug')} to clear`), missedList(course, missed),
      h('div', { class: 'actions' }, link('#/', 'Finish', 'button'), missed.length > 0 && link('#/quiz/mistakes', 'Clear bugs now', 'button quiet'))));
    scrollTo(0, 0);
    el.querySelector('h1').focus();
    celebrate();
  }
  if (plan.cards.length) off = studyRun(el, { title: 'Today\'s brush', cards: plan.cards, back: '#/', limit: () => Infinity, onDone: ask });
  else ask();
  return { el, title: 'Today\'s brush', leave: () => off() };
}
