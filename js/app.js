import { h } from './dom.js';
import { getState, getStatus, save, setStatus, subscribe } from './store.js';
import { home } from './views/home.js';
import { topicPage } from './views/topic.js';
import { questionsPage, quiz, brush } from './views/questions.js';
import { notesPage } from './views/notes.js';
import { cardsPage } from './views/cards.js';
import { mocksPage } from './views/mocks.js';
import { playPage } from './views/play.js';
import { progressPage } from './views/progress.js';
import { settings } from './views/settings.js';
import { missing } from './views/ui.js';
import { prepare, tailor } from './logic.js';
import { setLook } from './look.js';
import { focusTimer } from './views/timer.js';
import { waiting, welcome } from './views/welcome.js';

const main = document.querySelector('main');
const sync = document.querySelector('.sync');
const timer = focusTimer(document.querySelector('.hourglass'));
let site = null;
let course = null; // The year and semester on show, with its modules.
let cloud = null;
let view = null;
let shown = null; // 'waiting', 'welcome' or 'site'.

// Each content file is fetched once, unless it failed.
const files = new Map();
function json(path) {
  if (!files.has(path)) {
    files.set(path, fetch(path).then((res) => { if (!res.ok) throw new Error(`${path}: ${res.status}`); return res.json(); }));
    files.get(path).catch(() => files.delete(path));
  }
  return files.get(path);
}

const findSemester = (year, semester) => {
  const y = site.years.find((x) => x.year === year);
  const found = y?.open && y.semesters.find((x) => x.semester === semester);
  return found?.open ? found : null;
};

// A choice made earlier is kept until site.json moves everyone on to a new starting point.
function chosenPlace() {
  const { place } = getState().settings;
  const start = `${site.start.year}-${site.start.semester}`;
  if (place?.start === start && findSemester(place.year, place.semester)) return place;
  return site.start;
}

const pathOf = ({ year, semester }, code) => `content/year${year}/semester${semester}/${code}.json`;
async function loadCourse({ year, semester }) {
  const plan = findSemester(year, semester);
  const load = (codes) => Promise.all(codes.map((code) => json(pathOf({ year, semester }, code)).then(prepare)));
  const [upper, lower] = await Promise.all([load(plan.upper), load(plan.lower)]);
  course = { year, semester, site, upper, lower, modules: [...upper, ...lower], mock: plan.mock, moduleMock: plan.moduleMock, exams: plan.exams || [], open: openPlace };
  fit();
}

// Puts in the questions they wrote and takes out the ones they deleted, whenever either changes.
let fitted = {};
function fit() {
  const { mine } = getState();
  if (!course || (fitted.course === course && fitted.mine === mine)) return;
  tailor(course.modules, mine);
  fitted = { course, mine };
}

async function openPlace(year, semester) {
  if (!findSemester(year, semester)) return;
  await loadCourse({ year, semester });
  save({ settings: { place: { year, semester, start: `${site.start.year}-${site.start.semester}` } } });
  route();
}

function draw() {
  view.el.classList.add('page');
  main.replaceChildren(view.el);
  document.title = `${view.title} | Thirty-two`;
}

// Each page visited gets a number, so Back returns to where they had scrolled to.
history.scrollRestoration = 'manual';
const scrolls = new Map();
let here = 0, visits = Date.now();
function place() {
  const back = history.state?.visit;
  if (back !== here) scrolls.set(here, scrollY);
  here = back || ++visits;
  if (!back) history.replaceState({ visit: here }, '');
  return back ? scrolls.get(back) || 0 : 0;
}

function route() {
  if (shown !== 'site' || !course) return;
  const top = place();
  const [page = '', ...rest] = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  view?.leave?.();
  const pages = {
    '': () => home(course),
    brush: () => brush(course),
    topic: () => topicPage(course, rest[0]),
    notes: () => notesPage(course, ...rest),
    questions: () => questionsPage(course, ...rest),
    quiz: () => quiz(course, rest[0], rest[1]),
    play: () => playPage(course, ...rest),
    cards: () => cardsPage(course, ...rest),
    mocks: () => mocksPage(course, ...rest),
    progress: () => progressPage(course, ...rest),
    settings: () => settings(cloud, course),
  };
  view = Object.hasOwn(pages, page) ? pages[page]() : missing();
  draw();
  const tab = { topic: '', brush: '', quiz: 'questions', play: 'questions' }[page] ?? page;
  document.querySelectorAll('.bar a').forEach((a) => {
    if (a.getAttribute('href') === `#/${tab}` && !a.matches('.brand')) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  });
  scrollTo(0, top);
  if (!top) view.start?.();
}

function showSync() {
  const { pending, offline, error } = getStatus();
  sync.classList.toggle('problem', Boolean(error));
  sync.replaceChildren(...error ? [error] : !navigator.onLine || (offline && pending) ? ['Offline. Will sync later']
    : pending ? ['Saving'] : ['Saved', h('span', {}, ' to your account')]);
}

// Their colours and other choices. Someone signed out sees the look everyone starts on.
function showLook() {
  const { mode, ready } = getStatus();
  if (mode === 'out') setLook();
  else if (ready) setLook(getState().settings.look);
}

// The site only opens for someone signed in, once their progress has loaded.
async function show() {
  const { mode, ready, error } = getStatus();
  const next = mode === 'out' ? 'welcome' : mode === 'account' && ready ? 'site' : 'waiting';
  if (next !== shown) {
    view?.leave?.();
    shown = next;
    if (next === 'site') {
      try {
        site = await content;
        await loadCourse(chosenPlace());
      } catch (e) {
        console.error(e);
        shown = 'waiting';
        view.problem?.('The questions didn\'t load. Check your connection.');
        return;
      }
      if (shown !== 'site') return;
      document.body.classList.remove('signed-out');
      route();
    } else {
      document.body.classList.add('signed-out');
      view = next === 'welcome' ? welcome(cloud) : waiting();
      draw();
    }
  }
  if (shown === 'waiting' && error) view.problem(error);
}

subscribe((what) => { showLook(); showSync(); timer(); if (what === 'data') { fit(); if (shown === 'site') view?.onData?.(); } else show(); });
addEventListener('hashchange', route);
addEventListener('online', showSync);
addEventListener('offline', showSync);

const content = json('content/site.json');
// The lectures start loading during sign-in. Problems are reported by show().
content.then((all) => { const { upper, lower } = all.years.find((y) => y.year === all.start.year).semesters.find((x) => x.semester === all.start.semester); [...upper, ...lower].forEach((code) => json(pathOf(all.start, code)).catch(() => {})); }).catch(() => {});
show();
try {
  cloud = await import('./cloud.js');
  await cloud.startCloud();
} catch (e) {
  console.error(e);
  setStatus({ error: 'Sign-in didn\'t load. Check your connection.' });
}

// Moves to a new version by itself: straight away if they haven't touched the page yet, or else when they next change page.
if ('serviceWorker' in navigator) {
  const sw = navigator.serviceWorker, first = !sw.controller; // A first visit already has the newest version.
  let touched = false, waiting = false;
  for (const type of ['pointerdown', 'keydown']) addEventListener(type, () => { touched = true; }, { capture: true, passive: true });
  sw.addEventListener('controllerchange', () => { if (first) return; if (touched) waiting = true; else location.reload(); });
  addEventListener('hashchange', () => { if (waiting) location.reload(); });
  // A page left open for days looks for a new version whenever they come back to it.
  sw.register('sw.js').then((reg) => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
}
