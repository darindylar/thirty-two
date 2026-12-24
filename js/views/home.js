import { h, s, plural } from '../dom.js';
import { mascot, bugIcon } from '../mascot.js';
import { mouthChart, toothStatus } from '../chart.js';
import * as L from '../logic.js';
import { getState, save } from '../store.js';
import { brushPlan } from './questions.js';
import { link, livePage, mistakesIn, tip, today } from './ui.js';

const lock = () => s('svg', { viewBox: '0 0 16 16', class: 'lock', 'aria-hidden': 'true' }, s('path', { d: 'M5 7V5a3 3 0 0 1 6 0v2' }), s('rect', { x: 3, y: 7, width: 10, height: 7, rx: 2 }));

function coursePicker(course) {
  const said = h('p', { class: 'locked-note', role: 'status' });
  const year = course.site.years.find((y) => y.year === course.year);
  const choice = (text, open, current, go) => h('button', {
    class: 'place', 'aria-disabled': open ? undefined : 'true', 'aria-current': current ? 'true' : undefined, 'aria-label': open ? text : `${text}, locked`,
    onclick: () => { if (!open) said.textContent = `${text} is locked for now.`; else if (!current) go(); },
  }, text, !open && lock());
  return h('div', { class: 'places' },
    h('div', { class: 'place-row', role: 'group', 'aria-label': 'Year' }, course.site.years.map((y) => choice(`Year ${y.year}`, y.open, y.year === course.year,
      () => course.open(y.year, y.semesters.find((x) => x.open).semester)))),
    h('div', { class: 'place-row semesters', role: 'group', 'aria-label': 'Semester' }, year.semesters.map((x) => choice(`Semester ${x.semester}`, x.open, x.semester === course.semester,
      () => course.open(course.year, x.semester)))),
    said);
}

function week(state) {
  const days = L.calendar(state.days, Date.now(), 1);
  return h('ul', { class: 'week', 'aria-label': 'This week' }, days.map((d, i) => h('li', { class: `${d.active ? 'done' : ''} ${d.today ? 'today' : ''}` },
    h('span', { class: 'week-dot', 'aria-hidden': 'true' }), h('span', { 'aria-hidden': 'true' }, 'MTWTFSS'[i]),
    h('span', { class: 'unseen' }, `${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]}${d.active ? ', revised' : ''}`))));
}

// Counts down to the next exam.
function examLine(settings) {
  const [next] = L.examsAhead(settings, Date.now());
  if (!next) return link('#/settings', 'Add your exam date');
  return next.days === 0 ? `${next.name || 'Your exam'} is today. Good luck!` : `${plural(next.days, 'day')} until ${next.name || 'your exam'}`;
}

// The first few things to do, ticked off as they happen. It goes once they're all done or it's put away.
function startHere(state, next) {
  if (state.settings.tips?.start || !next) return null;
  const { lecture } = next, any = (list) => Object.keys(list).length > 0;
  const steps = [
    ['Read a lecture', 'The notes for every lecture are in Notes.', `#/notes/${lecture.id}`, Object.values(state.conf).some((x) => x.read)],
    ['Learn its cards', 'Flip a card, then say how well you knew it.', `#/cards/study/lecture/${lecture.id}`, any(state.c)],
    ['Take its quiz', 'You see why each answer is right.', `#/quiz/lecture/${lecture.id}`, Object.keys(state.q).some((q) => !q.includes('--'))],
    ['Brush once a day', 'A quick mix of old and new, so it sticks.', '#/brush', Object.values(state.days).some((d) => d.b)],
  ];
  if (steps.every(([, , , done]) => done)) return null;
  const now = steps.findIndex(([, , , done]) => !done);
  return h('section', { class: 'start-here' }, h('h2', {}, 'New here? Do these four things'),
    h('ol', {}, steps.map(([name, text, href, done], i) => h('li', { class: done ? 'done' : i === now ? 'now' : '' }, link(href, [h('strong', {}, name), !done && h('span', {}, text), done && h('span', { class: 'unseen' }, 'Done')])))),
    h('button', { class: 'text-button', onclick: () => save({ settings: { tips: { ...getState().settings.tips, start: true } } }) }, 'Hide this'));
}

export function home(course) {
  return livePage('Home', 'home', () => {
    const state = getState();
    const { name } = state.settings;
    const plan = brushPlan(course);
    const done = Boolean(today().b);
    const run = L.streak(state.days, Date.now());
    const next = L.suggest(course.modules, state);
    const fresh = next && !L.allTopics(course.modules).some(({ topic }) => L.started(topic, state));
    const wrong = mistakesIn(course).length;
    const parts = [plan.cards.length && plural(plan.cards.length, 'card'), plan.questions.length && plural(plan.questions.length, 'question')].filter(Boolean);
    return [
      coursePicker(course),
      startHere(state, next),
      h('div', { class: 'home-main' },
        h('section', { class: 'brush' },
          mascot(done ? 'proud' : 'happy'),
          h('h1', {}, done ? `All brushed${name ? `, ${name}` : ''}!` : `Hi${name ? ` ${name}` : ''}, ${fresh ? 'let\'s start' : 'ready to brush'}${fresh ? '!' : '?'}`),
          h('p', {}, done ? 'That\'s today done. Come back tomorrow, or do another round.' : fresh ? `First up: ${next.lecture.name}.` : `Today: ${parts.join(', then ')}.`),
          fresh ? [link(`#/notes/${next.lecture.id}`, 'Read your first lecture', 'button big'), link('#/brush', 'Or jump into today\'s brush', 'text-button')]
            : link('#/brush', done ? 'Brush again' : 'Start today\'s brush', 'button big'),
          week(state),
          h('p', { class: 'brush-foot' }, run ? `${plural(run, 'day')} in a row` : 'Revise a little each day to fill the week', h('span', {}, examLine(state.settings)))),
        h('section', { class: 'mouth-side', 'aria-label': 'Your topics' },
          mouthChart({ course, state, onOpen: (id) => { location.hash = `#/topic/${id}`; } }),
          tip('home', 'Every tooth is a topic. Tap one to open it. It fills up as you learn, and smiles when you know it all.')),
        h('ul', { class: 'shortcuts' },
          next && h('li', {}, link(`#/notes/${next.lecture.id}`, [h('span', {}, 'Good lecture to do next'), h('strong', { class: 'key', 'data-colour': next.module.colour }, next.lecture.name)])),
          wrong > 0 && h('li', {}, link('#/quiz/mistakes', [h('span', {}, 'Sugar bugs are mistakes to fix'), h('strong', {}, bugIcon(), `Clear ${plural(wrong, 'bug')}`)])))),
      h('details', { class: 'topic-index' }, h('summary', {}, 'See topics as a list'),
        h('div', { class: 'topic-columns' }, course.modules.map((m) => h('div', { class: 'topic-group' },
          h('h2', { class: 'key', 'data-colour': m.colour }, m.name),
          h('ul', {}, m.topics.map((t) => h('li', {}, link(`#/topic/${t.id}`, t.name), L.started(t, state) && h('span', {}, toothStatus(t, state)))))))))];
  });
}
