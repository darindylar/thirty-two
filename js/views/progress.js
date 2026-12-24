import { h, plural, tally } from '../dom.js';
import * as L from '../logic.js';
import { dayNumber, DAY } from '../anki.js';
import { getState } from '../store.js';
import { allCards, big, link, livePage, missing, pageHead, progressTabs, shortDate } from './ui.js';
import { ownCards } from './cards.js';
import { logPage } from './log.js';
import { allMocks, percent } from './mocks.js';

const WEEKS = 8;
export const progressPage = (course, part = '') => (part === '' ? overview(course) : part === 'log' ? logPage(course) : missing());

const longDate = (key) => new Date(`${key}T12:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const until = (days) => (days === 0 ? 'Today' : days === 1 ? 'Tomorrow' : `${days} days`);

// This week next to last week.
function weeks(state, now) {
  const a = L.weekTotals(state, now), b = L.weekTotals(state, now, 1);
  const rows = [['Days revised', 'days'], ['Cards', 'c'], ['Questions', 'q'], ['Games', 'g'], ['New cards met', 'n'], ['Study time logged', 'mins', (x) => (x ? L.lasted(x) : 0)]];
  return h('table', { class: 'weeks' }, h('thead', {}, h('tr', {}, h('td', {}), h('th', { scope: 'col' }, 'This week'), h('th', { scope: 'col' }, 'Last week'))),
    h('tbody', {}, rows.map(([name, key, text = tally]) => h('tr', {}, h('th', { scope: 'row' }, name), h('td', {}, text(a[key])), h('td', {}, text(b[key]))))));
}

const STAGES = [['well', 'Known well'], ['kept', 'Remembered'], ['learning', 'Learning'], ['unmet', 'Not met yet']];
function stages(cards, state) {
  const n = L.cardStages(cards, state);
  return [h('div', { class: 'stages', 'aria-hidden': 'true' }, STAGES.map(([id]) => n[id] > 0 && h('span', { class: `stage ${id}`, style: `flex-grow:${n[id]}` }))),
    h('ul', { class: 'stage-key' }, STAGES.map(([id, name]) => h('li', {}, h('span', { class: `stage ${id}`, 'aria-hidden': 'true' }), h('span', {}, name), h('strong', {}, tally(n[id])))))];
}

function upcoming(cards, state, now) {
  const list = L.comingBack(cards, state, now), most = Math.max(...list);
  if (!most) return h('p', { class: 'hint' }, 'Learn some cards and you\'ll see here when they come back.');
  return h('ol', { class: 'columns', 'aria-label': 'Cards coming back each day' }, list.map((n, i) => h('li', {}, h('div', { class: 'column-box' },
    h('span', { class: 'column-space short' }, h('strong', { class: 'column-value' }, tally(n)), n > 0 && h('span', { class: 'column', style: `height:${Math.max(3, (n / most) * 75)}%` })),
    h('span', {}, i ? new Date((dayNumber(now) + i) * DAY).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }) : 'Today')))));
}

const overview = (course) => livePage('Progress', 'narrow progress', () => {
  const state = getState(), now = Date.now();
  const topics = L.allTopics(course.modules);
  const cards = [...allCards(course), ...ownCards(course)];
  const kept = cards.filter((c) => state.c[c.id]?.s === 'review').length;
  const mocks = allMocks().filter((m) => m.done).reverse().slice(-10);
  const best = mocks.length ? Math.max(...mocks.map(percent)) : 0;
  const days = L.calendar(state.days, now, WEEKS);
  const lectures = L.allLectures(course.modules), weak = L.weakest(course.modules, state, 5);
  const streak = L.streak(state.days, now), longest = L.bestStreak(state.days), revised = L.daysRevised(state.days);
  const given = L.answers(L.allQuestions(course.modules), state), exams = L.examsAhead(state.settings, now);
  const share = (m) => L.moduleLevel(m, state), right = ({ n, r }) => `${Math.round((r / n) * 100)}%`;
  const inModule = (m) => {
    const list = L.allLectures([m]), a = L.answers(L.allQuestions([m]), state), mins = L.minutes(L.logged(state.log, 'study').filter((x) => x.m === m.code));
    return [`${list.filter(({ lecture }) => L.wasRead(lecture, state)).length} of ${list.length} lectures read`, a.n > 0 && `${right(a)} of answers right`, mins > 0 && `${L.lasted(mins)} logged`].filter(Boolean).join(', ');
  };
  return [
    progressTabs(''),
    pageHead('Progress', 'Everything here saves by itself.'),
    h('ul', { class: 'numbers' },
      big(streak, `${streak === 1 ? 'day' : 'days'} in a row`),
      big(longest, `${longest === 1 ? 'day' : 'days'} is your best run`),
      big(revised, `${revised === 1 ? 'day' : 'days'} revised in all`),
      big(lectures.filter(({ lecture }) => L.wasRead(lecture, state)).length, `of ${lectures.length} lectures read`),
      big(topics.filter(({ topic }) => L.learned(topic, state)).length, `of ${topics.length} topics learned`),
      big(tally(kept), `of ${tally(cards.length)} cards remembered`),
      big(tally(given.n), `${given.n === 1 ? 'question' : 'questions'} answered`),
      big(given.n ? right(given) : '0%', 'of answers right')),
    h('section', {}, h('h2', {}, 'Your exams'),
      exams.length > 0 && h('ul', { class: 'rows countdown' }, exams.map((x) => h('li', {}, h('span', {}, h('strong', {}, x.name || 'Exam'), h('span', {}, longDate(x.date))), h('strong', {}, until(x.days))))),
      h('p', { class: 'hint' }, link('#/settings', exams.length ? 'Change your exam dates' : 'Add your exam dates'), !exams.length && ' to count down to them here.')),
    h('section', {}, h('h2', {}, 'This week'), weeks(state, now), h('p', { class: 'hint' }, 'Studied away from the site? ', link('#/progress/log', 'Add it to your log'), '.')),
    h('section', {}, h('h2', {}, 'Modules'), h('ul', { class: 'meters' }, course.modules.map((m) => h('li', { 'data-colour': m.colour },
      h('span', {}, m.name), h('span', {}, `${Math.round(share(m) * 100)}%`), h('progress', { max: 1, value: share(m), 'aria-label': `${m.name} learned` }), h('span', { class: 'hint' }, inModule(m)))))),
    weak.length > 0 && h('section', {}, h('h2', {}, 'Go over these next'), h('p', { class: 'hint' }, 'The lectures with the most questions to fix.'),
      h('ul', { class: 'rows' }, weak.map(({ lecture, module, wrong }) => h('li', { 'data-colour': module.colour }, link(`#/notes/${lecture.id}`, lecture.name, 'key'), h('span', {}, `${wrong} of ${lecture.questions.length} to fix`))))),
    h('section', {}, h('h2', {}, 'Your cards'), stages(cards, state), h('p', { class: 'hint' }, `Known well means it comes back after ${L.KNOWN_WELL / 7} weeks or more.`)),
    h('section', {}, h('h2', {}, 'Cards coming back'), upcoming(cards, state, now)),
    h('section', {}, h('h2', {}, 'Mock scores'),
      mocks.length ? h('ol', { class: 'columns', 'aria-label': 'Mock scores, oldest first' }, mocks.map((m) => h('li', {}, h('a', {
        href: `#/mocks/${m.id}`, 'aria-label': `Mock ${m.n}, ${shortDate(m.finished)}: ${m.score} out of ${m.items.length}`, 'data-tip': `${shortDate(m.finished)}: ${m.score} out of ${m.items.length}` },
        h('span', { class: 'column-space' }, h('strong', { class: 'column-value' }, `${percent(m)}%`), h('span', { class: `column${percent(m) === best ? ' best' : ''}`, style: `height:${Math.max(2, percent(m) * 0.8)}%` })),
        h('span', {}, `Mock ${m.n}`))))) : h('p', { class: 'hint' }, link('#/mocks', 'Take a mock'), ' and your score will show here.')),
    h('section', {}, h('h2', {}, 'Days you revised'), h('p', { class: 'hint' }, `The last ${WEEKS} weeks. Darker means you did more.`),
      h('ol', { class: 'days' }, days.map((d) => {
        const date = new Date(`${d.key}T12:00`).getTime();
        const text = `${shortDate(date)}: ${d.done ? `${plural(d.done, 'answer')}` : 'none'}`;
        return h('li', { class: `${d.future ? 'future' : `level-${d.done === 0 ? 0 : d.done < 10 ? 1 : d.done < 25 ? 2 : 3}`}${d.today ? ' today' : ''}`, 'data-tip': d.future ? undefined : text }, h('span', { class: 'unseen' }, d.future ? '' : text));
      })))];
});
