import { h, plural, tally } from '../dom.js';
import * as L from '../logic.js';
import { getState } from '../store.js';
import { allCards, link, livePage, pageHead, shortDate } from './ui.js';
import { ownCards } from './cards.js';
import { allMocks, percent } from './mocks.js';

const WEEKS = 8;
const big = (value, text) => h('li', {}, h('strong', {}, value), h('span', {}, text));

export function progressPage(course) {
  return livePage('Progress', 'narrow progress', () => {
    const state = getState();
    const topics = L.allTopics(course.modules);
    const cards = [...allCards(course), ...ownCards(course)];
    const kept = cards.filter((c) => state.c[c.id]?.s === 'review').length;
    const mocks = allMocks().filter((m) => m.done).reverse().slice(-10);
    const best = mocks.length ? Math.max(...mocks.map(percent)) : 0;
    const days = L.calendar(state.days, Date.now(), WEEKS);
    const lectures = L.allLectures(course.modules), weak = L.weakest(course.modules, state, 5);
    const streak = L.streak(state.days, Date.now());
    const share = (m) => L.moduleLevel(m, state);
    return [
      pageHead('Progress', 'Everything here saves by itself.'),
      h('ul', { class: 'numbers' },
        big(streak, `${streak === 1 ? 'day' : 'days'} in a row`),
        big(lectures.filter(({ lecture }) => L.wasRead(lecture, state)).length, `of ${lectures.length} lectures read`),
        big(tally(kept), `of ${tally(cards.length)} cards remembered`),
        big(topics.filter(({ topic }) => L.learned(topic, state)).length, `of ${topics.length} topics learned`)),
      h('section', {}, h('h2', {}, 'Modules'), h('ul', { class: 'meters' }, course.modules.map((m) => h('li', { 'data-colour': m.colour },
        h('span', {}, m.name), h('span', {}, `${Math.round(share(m) * 100)}%`), h('progress', { max: 1, value: share(m), 'aria-label': `${m.name} learned` }))))),
      weak.length > 0 && h('section', {}, h('h2', {}, 'Go over these next'), h('p', { class: 'hint' }, 'The lectures with the most questions to fix.'),
        h('ul', { class: 'rows' }, weak.map(({ lecture, module, wrong }) => h('li', { 'data-colour': module.colour }, link(`#/notes/${lecture.id}`, lecture.name, 'key'), h('span', {}, `${wrong} of ${lecture.questions.length} to fix`))))),
      h('section', {}, h('h2', {}, 'Mock scores'),
        mocks.length ? h('ol', { class: 'columns', 'aria-label': 'Mock scores, oldest first' }, mocks.map((m) => h('li', {}, h('a', {
          href: `#/mocks/${m.id}`, 'aria-label': `Mock ${m.n}, ${shortDate(m.finished)}: ${m.score} out of ${m.items.length}`, 'data-tip': `${shortDate(m.finished)}: ${m.score} out of ${m.items.length}` },
          h('span', { class: 'column-space' }, h('strong', { class: 'column-value' }, `${percent(m)}%`), h('span', { class: `column${percent(m) === best ? ' best' : ''}`, style: `height:${Math.max(2, percent(m) * 0.8)}%` })),
          h('span', {}, `Mock ${m.n}`))))) : h('p', { class: 'hint' }, link('#/mocks', 'Take a mock'), ' and your score will show here.')),
      h('section', {}, h('h2', {}, 'Days you revised'), h('p', { class: 'hint' }, `The last ${WEEKS} weeks. Darker means more cards and questions.`),
        h('ol', { class: 'days' }, days.map((d) => {
          const date = new Date(`${d.key}T12:00`).getTime();
          const text = `${shortDate(date)}: ${d.done ? `${plural(d.done, 'answer')}` : 'none'}`;
          return h('li', { class: `${d.future ? 'future' : `level-${d.done === 0 ? 0 : d.done < 10 ? 1 : d.done < 25 ? 2 : 3}`}${d.today ? ' today' : ''}`, 'data-tip': d.future ? undefined : text }, h('span', { class: 'unseen' }, d.future ? '' : text));
        })))];
  });
}
