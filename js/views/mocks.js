import { h, put, plural, clock } from '../dom.js';
import { mascot } from '../mascot.js';
import * as L from '../logic.js';
import { getState, save } from '../store.js';
import { bump, link, missing, notesFor, options, pageHead, shortDate, tip } from './ui.js';

export const allMocks = () => Object.entries(getState().mocks).filter(([, m]) => m.items && !m.del).map(([id, m]) => ({ id, ...m })).sort((a, b) => b.started - a.started);
export const percent = (m) => Math.round((m.score / m.items.length) * 100);
// A mock on one module says which.
const about = (m) => { const names = Object.values(m.names); return `Mock ${m.n}${names.length === 1 ? `: ${names[0][0]}` : ''}`; };
const howLong = (minutes) => (minutes % 60 ? plural(minutes, 'minute') : plural(minutes / 60, 'hour'));

export function mocksPage(course, id) {
  if (!id) return list(course);
  const mock = getState().mocks[id];
  if (!mock?.items || mock.del) return missing();
  return mock.done ? review(course, id, mock) : paper(id, mock);
}

function begin(mock) {
  const id = String(mock.started);
  save({ mocks: { [id]: mock } });
  location.hash = `#/mocks/${id}`;
}

/* All mocks */

function list(course) {
  let sure = null;
  const el = h('div', { class: 'narrow' });
  const draw = () => {
    const mocks = allMocks(), going = mocks.filter((m) => !m.done), past = mocks.filter((m) => m.done);
    const { questions, minutes } = course.mock, single = course.moduleMock;
    // The same pace as the real paper, whatever the length. Sizes there aren't enough questions for are left out.
    const sizes = [...new Map([['Quick', 0.25], ['Half', 0.5], ['Full', 1]].map(([name, part]) => { const n = L.mockSize(course.modules, questions * part); return [n, [name, n, questions * part, minutes * part]]; })).values()].filter(([, n]) => n > 0);
    const start = (modules, wanted, time) => begin(L.buildMock(modules, getState(), wanted, time, Date.now()));
    const choice = (name, n, wanted, time, modules, cls = '', colour) => h('button', { class: `choice${cls}`, 'data-colour': colour, onclick: () => start(modules, wanted, time) },
      h('strong', { class: colour && 'key' }, name), h('span', {}, `${plural(n, 'question')}, ${howLong(Math.round((n / wanted) * time))}`));
    put(el, pageHead('Mocks', 'Timed like the real thing. Answers stay hidden until you finish.'),
      going.length > 0 && h('ul', { class: 'rows going' }, going.map((m) => h('li', {}, h('div', {}, h('strong', {}, about(m)), h('span', {}, `${m.items.filter((i) => i.c >= 0).length} of ${m.items.length} answered, ${clock(m.left)} left`)),
        sure === m.id
          ? h('div', { class: 'small-actions' }, h('button', { class: 'text-button', onclick: () => { sure = null; save({ mocks: { [m.id]: { del: true, at: Date.now() } } }); } }, 'Yes, delete it'), h('button', { class: 'text-button', onclick: () => { sure = null; draw(); } }, 'Keep it'))
          : h('div', { class: 'small-actions' }, h('button', { class: 'text-button', 'aria-label': `Delete mock ${m.n}`, onclick: () => { sure = m.id; draw(); } }, 'Delete'), link(`#/mocks/${m.id}`, 'Carry on', 'button small'))))),
      h('h2', {}, 'Start a new one'),
      sizes.length ? h('div', { class: 'choices' }, sizes.map(([name, n, wanted, time]) => choice(name, n, wanted, time, course.modules, name === 'Full' ? ' main' : '')))
        : h('p', {}, 'Mocks open once every module has questions.'),
      sizes.length > 0 && single && h('details', { class: 'more-mocks' }, h('summary', {}, 'Or just one module'),
        h('div', { class: 'choices two' }, course.modules.map((m) => choice(m.name, L.mockSize([m], single.questions), single.questions, single.minutes, [m], '', m.colour)))),
      course.exams.length > 0 && h('details', { class: 'more-mocks' }, h('summary', {}, 'What the real exams are like'),
        h('div', { class: 'sheet' }, course.exams.map((e) => [h('h3', {}, e.name), h('ul', { class: 'points' }, e.lines.map((x) => h('li', {}, x)))]))),
      tip('mocks', 'Take as many as you like. Each one uses questions you haven\'t had in a mock before, until they run out. The clock pauses if you leave.'),
      h('h2', {}, 'Finished mocks'),
      past.length ? h('ul', { class: 'rows' }, past.map((m) => h('li', {}, link(`#/mocks/${m.id}`, about(m)), h('span', {}, `${shortDate(m.finished)}, ${m.score} out of ${m.items.length}`)))) : h('p', { class: 'hint' }, 'Finished mocks stay here, with every answer marked.'));
  };
  draw();
  return { el, title: 'Mocks', onData: draw };
}

/* Taking one */

function paper(id, saved) {
  const el = h('div', { class: 'narrow' });
  const mock = structuredClone(saved);
  let sure = false, last = performance.now(), timer = null, over = false;

  // Saves a moment after the last change, and always before leaving.
  const flush = () => { clearTimeout(timer); timer = null; if (!over) save({ mocks: { [id]: { ...structuredClone(mock), at: Date.now() } } }); };
  const keep = () => { clearTimeout(timer); timer = setTimeout(flush, 800); };
  const hidden = () => { if (document.visibilityState === 'hidden') flush(); };
  document.addEventListener('visibilitychange', hidden);
  addEventListener('pagehide', flush);

  const ticker = setInterval(() => {
    const now = performance.now();
    mock.left -= now - last;
    last = now;
    if (mock.left <= 0) return finish();
    const t = el.querySelector('.timer');
    t.textContent = clock(mock.left);
    t.classList.toggle('low', mock.left < 300000);
  }, 1000);

  function stop() {
    clearInterval(ticker); clearTimeout(timer);
    document.removeEventListener('visibilitychange', hidden);
    removeEventListener('pagehide', flush);
  }
  function finish() {
    over = true;
    stop();
    const at = Date.now(), old = getState().q, q = {};
    const answered = mock.items.filter((i) => i.c >= 0);
    for (const i of answered) q[i.id] = { n: (old[i.id]?.n || 0) + 1, r: (old[i.id]?.r || 0) + (i.c === i.a ? 1 : 0), last: i.c === i.a ? 'right' : 'wrong', at };
    save({ q, mocks: { [id]: { ...mock, left: Math.max(0, mock.left), done: true, finished: at, at, ...L.markMock(mock) } }, ...bump({ q: answered.length }) });
    dispatchEvent(new HashChangeEvent('hashchange')); // The same address now shows the marked paper.
  }
  function move(to) { mock.i = to; sure = false; keep(); draw(); scrollTo(0, 0); el.querySelector('.stem')?.focus(); }

  function draw() {
    const item = mock.items[mock.i];
    const blank = mock.items.filter((i) => i.c < 0).length;
    put(el,
      h('div', { class: 'run-head' }, link('#/mocks', 'Pause and leave', 'back'), h('p', {}, `Question ${mock.i + 1} of ${mock.items.length}`), h('p', { class: 'timer', role: 'timer' }, clock(mock.left))),
      h('h1', { class: 'stem', tabindex: '-1' }, item.q),
      options(item.o, item.a, { chosen: item.c, reveal: false, onPick: (i) => { item.c = item.c === i ? -1 : i; keep(); draw(); el.querySelectorAll('.option')[i].focus(); } }),
      h('div', { class: 'actions' },
        h('button', { class: 'button quiet', disabled: mock.i === 0, onclick: () => move(mock.i - 1) }, 'Back'),
        h('button', { class: 'button quiet flag', 'aria-pressed': String(item.f), onclick: () => { item.f = !item.f; keep(); draw(); el.querySelector('.flag').focus(); } }, item.f ? 'Flagged' : 'Flag'),
        mock.i < mock.items.length - 1 && h('button', { class: 'button', onclick: () => move(mock.i + 1) }, 'Next')),
      h('nav', { class: 'grid', 'aria-label': 'Jump to a question' }, mock.items.map((i, n) => h('button', {
        class: `${i.c >= 0 ? 'answered' : ''} ${i.f ? 'flagged' : ''}`, 'aria-current': n === mock.i ? 'true' : undefined,
        'aria-label': `Question ${n + 1}${i.c >= 0 ? ', answered' : ''}${i.f ? ', flagged' : ''}`, onclick: () => move(n) }, n + 1))),
      sure
        ? h('div', { class: 'sheet confirm', role: 'alert' }, h('p', {}, blank ? `${plural(blank, 'question')} not answered yet. Finish anyway?` : 'Finish and see your score?'),
          h('div', { class: 'actions' }, h('button', { class: 'button', onclick: finish }, 'Finish'), h('button', { class: 'button quiet', onclick: () => { sure = false; draw(); } }, 'Keep going')))
        : h('button', { class: 'button quiet', onclick: () => { sure = true; draw(); el.querySelector('.confirm .button').focus(); } }, 'Finish the mock'));
  }
  draw();
  return { el, title: `Mock ${mock.n}`, leave() { stop(); flush(); } };
}

/* Looking back at one */

function review(course, id, mock) {
  const el = h('div', { class: 'narrow' });
  const result = (i) => (i.c < 0 ? 'blank' : i.c === i.a ? 'right' : 'wrong');
  const words = { blank: 'Not answered', right: 'Correct', wrong: 'Wrong' };
  const filters = { all: ['All', () => true], wrong: ['To go over', (i) => i.c !== i.a], flagged: ['Flagged', (i) => i.f] };
  let show = 'all';
  const again = () => {
    const items = mock.items.map((i) => { const o = L.shuffle(i.o); return { ...i, o, a: o.indexOf(i.o[i.a]), c: -1, f: false }; });
    const now = Date.now();
    const time = mock.time || Math.round((items.length / course.mock.questions) * course.mock.minutes) * 60000;
    begin({ n: Math.max(...allMocks().map((m) => m.n)) + 1, at: now, started: now, done: false, i: 0, time, left: time, items: L.shuffle(items), names: mock.names });
  };
  function draw() {
    const shown = mock.items.map((i, n) => [i, n]).filter(([i]) => filters[show][1](i));
    put(el, link('#/mocks', 'All mocks', 'back'),
      h('div', { class: 'score' }, mascot(percent(mock) >= 50 ? 'proud' : 'happy'), pageHead(`${mock.score} out of ${mock.items.length}`, `${about(mock)}, ${shortDate(mock.finished)}. That's ${percent(mock)}%.`)),
      h('ul', { class: 'rows' }, Object.entries(mock.by).map(([code, b]) => h('li', { 'data-colour': mock.names[code][1] }, h('span', { class: 'key' }, mock.names[code][0]), h('span', {}, `${b.r} out of ${b.n}`)))),
      h('div', { class: 'actions' }, mock.items.some((i) => i.c >= 0 && i.c !== i.a) && link('#/quiz/mistakes', 'Fix your mistakes', 'button'), h('button', { class: 'button quiet', onclick: again }, 'Take it again')),
      h('h2', {}, 'Your answers'),
      h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' }, Object.entries(filters).map(([key, [name, test]]) => h('button', { class: 'place', 'aria-pressed': String(key === show), 'data-filter': key, onclick: () => { show = key; draw(); el.querySelector(`[data-filter="${key}"]`).focus(); } }, `${name} (${mock.items.filter(test).length})`))),
      h('nav', { class: 'grid marked', 'aria-label': 'Jump to a question' }, shown.map(([i, n]) => h('button', { class: result(i), 'aria-label': `Question ${n + 1}, ${words[result(i)].toLowerCase()}`, onclick: () => { const q = el.querySelector(`#answer-${n}`); q.scrollIntoView(); q.focus({ preventScroll: true }); } }, n + 1))),
      shown.length === 0 && h('p', { class: 'hint' }, 'Nothing here.'),
      shown.map(([i, n]) => h('section', { class: `answer ${result(i)}`, id: `answer-${n}`, tabindex: '-1' },
        h('p', { class: 'answer-head' }, h('span', {}, `Question ${n + 1}`), h('strong', {}, words[result(i)])),
        h('h3', {}, i.q), options(i.o, i.a, { chosen: i.c, reveal: true, onPick() {} }), h('p', { class: 'why' }, i.why), i.c !== i.a && notesFor(course, { ...i, a: i.o[i.a] }))));
  }
  draw();
  return { el, title: `Mock ${mock.n}` };
}
