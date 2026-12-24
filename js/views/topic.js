import { h, put, plural } from '../dom.js';
import { toothStatus } from '../chart.js';
import * as L from '../logic.js';
import { getState, save } from '../store.js';
import { sectionsOf } from '../notes.js';
import { findTopic, link, missing, readTick, rich } from './ui.js';

export function topicPage(course, id) {
  const hit = findTopic(course, id);
  if (!hit) return missing();
  const { topic, module } = hit;

  const row = (lecture, state) => h('li', {}, readTick(lecture, state),
    h('div', { class: 'lecture-name' }, link(`#/notes/${lecture.id}`, lecture.name), h('span', {}, toothStatus(lecture, state))),
    h('div', { class: 'lecture-links' },
      lecture.cards.length > 0 && link(`#/cards/study/lecture/${lecture.id}`, 'Cards', 'chip'),
      lecture.questions.length > 0 && link(`#/quiz/lecture/${lecture.id}`, 'Quiz', 'chip')));
  const keyPoints = (lecture, state) => [h('h3', {}, lecture.name),
    h('ul', { class: 'points' }, (sectionsOf(lecture, state.notes)[0].parts.flatMap((p) => p.points || [])).map((x) => h('li', {}, rich(x))))];

  const status = h('p', { class: 'topic-status' });
  const meter = h('progress', { max: 1, 'aria-label': 'Learned' });
  const lectures = h('ul', { class: 'lectures' }), points = h('div', {});
  const quick = h('details', { class: 'sheet quick' }, h('summary', {}, h('h2', {}, 'Quick recap'), h('span', { class: 'hint' }, 'The key points of every lecture, for the night before')), points);
  const conf = h('fieldset', { class: 'confidence' }, h('legend', {}, 'How sure do you feel?'),
    ['Shaky', 'Getting there', 'Confident'].map((text, i) => h('label', {}, h('input', { type: 'radio', name: 'conf', value: i + 1, onchange: () => save({ conf: { [id]: { v: i + 1, at: Date.now() } } }) }), h('span', {}, text))),
    h('p', { class: 'hint' }, 'Shaky topics are suggested first on Home.'));

  function draw() {
    const state = getState();
    status.textContent = toothStatus(topic, state);
    meter.value = L.level(topic, state);
    put(lectures, topic.lectures.map((x) => row(x, state)));
    put(points, topic.lectures.flatMap((x) => keyPoints(x, state)));
    conf.querySelectorAll('input').forEach((r) => { r.checked = Number(r.value) === state.conf[id]?.v; });
  }
  draw();

  const some = Math.min(L.QUIZ_SIZE, topic.questions.length);
  const el = h('article', { class: 'topic', 'data-colour': module.colour },
    h('header', { class: 'page-head' }, link('#/', 'All topics', 'back'), h('h1', {}, topic.name), h('p', { class: 'key' }, module.name), meter, status),
    h('div', { class: 'topic-main' },
      h('section', { class: 'sheet' }, h('h2', {}, 'Lectures'), h('p', { class: 'hint' }, 'Tap a name to read its notes, then learn its cards and take its quiz.'), lectures),
      h('section', { class: 'topic-side' },
        topic.lectures.length > 1 && h('div', { class: 'sheet whole' }, h('h2', {}, 'The whole topic'),
          topic.cards.length > 0 && link(`#/cards/study/topic/${id}`, `Study ${plural(topic.cards.length, 'card')}`, 'button'),
          topic.questions.length > 0 && link(`#/quiz/topic/${id}`, `Quiz: ${plural(some, 'question')}`, 'button quiet')),
        conf)),
    quick);
  return { el, title: topic.name, onData: draw };
}
