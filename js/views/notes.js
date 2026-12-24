import { h, put, plural } from '../dom.js';
import { toothStatus } from '../chart.js';
import { allLectures, taughtOrder, wasRead } from '../logic.js';
import { MAX_SECTION, indexNotes, newSection, noteToSave, searchNotes, sectionsOf, slug, wordsIn } from '../notes.js';
import { getState, save } from '../store.js';
import { noteEditor } from './note-editor.js';
import { byLecture, findLecture, link, markRead, missing, pageHead, readTick, rich, sortSwitch, tip } from './ui.js';

export const notesPage = (course, id, at) => (id ? reading(course, id, at) : list(course));

/* Every lecture, by module, then by topic or by the uni's own lectures, with a search */

const opened = new Map(); // Which modules are folded open, kept while the site is open.
let asked = ''; // The last search, so coming back from a result shows the others again.

// Marks the words that were searched for.
function lit(text, look) {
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
// Keeps a long line short, around the first word that matched.
function snippet(text, look, most = 150) {
  if (text.length <= most) return text;
  const first = Math.min(...look.map((w) => text.toLowerCase().indexOf(w)).filter((i) => i >= 0), text.length);
  const from = first < most - 40 ? 0 : text.lastIndexOf(' ', first - 50) + 1;
  return `${from ? '…' : ''}${text.slice(from, from + most).replace(/\s\S*$/, '')}…`;
}

function list(course) {
  let index = null, timer = null;
  const input = h('input', { type: 'search', id: 'find', value: asked, placeholder: 'For example, sternal angle', autocomplete: 'off', enterkeyhint: 'search',
    oninput: () => { clearTimeout(timer); timer = setTimeout(find, 120); }, onkeydown: (e) => { if (e.key === 'Enter') { find(); input.blur(); } } });
  const said = h('p', { class: 'hint', role: 'status' }), found = h('ul', { class: 'found' });
  const all = h('div', {});
  const lecture = (x, state, name = x.name) => h('li', {}, readTick(x, state), link(`#/notes/${x.id}`, name));
  const topics = (m, state) => m.topics.map((t) => h('section', {}, h('h3', {}, link(`#/topic/${t.id}`, t.name)), h('ul', { class: 'rows' }, t.lectures.map((x) => lecture(x, state)))));
  // A uni lecture that is split over several pages shows them underneath.
  const series = (m, state) => m.series.map((one) => h('section', {}, m.series.length > 1 && h('h3', {}, one.name), h('ul', { class: 'rows' }, one.lectures.map((x) => (x.pages.length === 1 ? lecture(x.pages[0], state, x.heading)
    : h('li', { class: 'split' }, h('p', {}, x.heading), h('ul', {}, x.pages.map((p) => lecture(p, state)))))))));
  function draw() {
    const state = getState();
    put(all, sortSwitch(), course.modules.map((m, i) => {
      const count = m.topics.reduce((sum, t) => sum + t.lectures.length, 0), read = m.topics.reduce((sum, t) => sum + t.lectures.filter((x) => wasRead(x, state)).length, 0);
      const box = h('details', { class: 'notes-module', 'data-colour': m.colour, open: opened.get(m.code) ?? i === 0 },
        h('summary', {}, h('h2', { class: 'key' }, m.name), h('span', { class: 'hint' }, `${read} of ${count} read`)),
        (byLecture() ? series : topics)(m, state));
      box.addEventListener('toggle', () => opened.set(m.code, box.open));
      return box;
    }));
  }
  function find() {
    asked = input.value.trim();
    const look = wordsIn(asked);
    all.hidden = look.length > 0;
    if (!look.length) { said.textContent = ''; put(found); return; }
    index ??= indexNotes(allLectures(course.modules), getState().notes);
    const { hits, total } = searchNotes(index, asked);
    said.textContent = !total ? 'Nothing found. Try fewer words, or a shorter one.' : total > hits.length ? `The best ${hits.length} of ${total} places` : `Found in ${plural(total, 'place')}`;
    put(found, hits.map((x) => h('li', { 'data-colour': x.module.colour }, link(`#/notes/${x.lecture.id}/${x.section.key}`,
      [h('span', { class: 'key' }, x.lecture.name), h('strong', {}, lit(x.section.name, look)), x.line && h('span', { class: 'line' }, lit(snippet(x.line, look), look))]))));
  }
  draw();
  if (asked) find();
  const el = h('div', { class: 'narrow' }, pageHead('Notes', 'Every lecture, in the order it\'s taught. Tap one to read it.'),
    h('div', { class: 'find' }, h('label', { for: 'find' }, 'Search all the notes'), input), said, found, all);
  return { el, title: 'Notes', onData() { index = null; draw(); }, leave: () => clearTimeout(timer) };
}

/* One lecture's notes */

const cell = (x) => (x ? rich(x) : h('span', { class: 'none', 'aria-label': 'Nothing' }, '–'));
// Columns that are lists of their own sit side by side, and on a phone one after the other.
const lists = ({ head, rows }) => h('div', { class: 'side-lists' }, head.map((name, i) => h('div', {}, name && h('h4', {}, rich(name)),
  h('ul', { class: 'points' }, rows.map((r) => r[i]).filter(Boolean).map((x) => h('li', {}, rich(x)))))));
const table = ({ head, rows }, name) => h('div', { class: `table-box${head.length > 2 ? ' wide' : ''}`, role: 'region', 'aria-label': name },
  h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, x)))),
    h('tbody', {}, rows.map(([first, ...rest]) => h('tr', {}, h('th', { scope: 'row' }, h('span', {}, cell(first))), rest.map((x, i) => h('td', { 'data-label': head[i + 1], class: x ? undefined : 'empty' }, h('span', {}, cell(x)))))))));

const part = (p, name) => h('section', { class: 'note-part' },
  p.title && h('h3', {}, p.title),
  p.points && h('ul', { class: 'points' }, p.points.map((x) => h('li', {}, rich(x)))),
  p.steps && h('ol', { class: 'steps' }, p.steps.map((x) => h('li', {}, rich(x)))),
  p.table && (p.table.lists ? lists(p.table) : table(p.table, p.title || name)),
  p.remember && h('p', { class: 'remember' }, h('strong', {}, 'Remember: '), rich(p.remember)));

function reading(course, id, at) {
  const hit = findLecture(course, id);
  if (!hit) return missing();
  const { lecture, topic, module } = hit;
  const every = byLecture() ? taughtOrder(module) : allLectures([module]).map((x) => x.lecture), place = every.indexOf(lecture);
  const el = h('article', { class: 'narrow notes', 'data-colour': module.colour });
  let editor = null, section = null, timer = null, shown = '';

  const store = (item) => save({ notes: { [section.key]: item } });
  const saved = () => getState().notes[section.key];
  function keep() {
    clearTimeout(timer);
    if (!timer) return;
    timer = null;
    const item = noteToSave(section, id, editor.collect(), Date.now());
    editor.said.textContent = item.body.length > MAX_SECTION ? 'This section is full, so the last part isn\'t saved. Start a new one for the rest.' : '';
    if (item.body.length <= MAX_SECTION && item.body !== (saved()?.body || '')) store(item);
  }
  const typed = () => { clearTimeout(timer); timer = setTimeout(keep, 700); };
  const hidden = () => { if (document.visibilityState === 'hidden') keep(); };
  document.addEventListener('visibilitychange', hidden);
  addEventListener('pagehide', keep);

  function close() {
    if (!editor) return;
    keep();
    editor = null;
  }
  function done() {
    const { key } = section;
    close();
    draw();
    el.querySelector(`[data-key="${key}"] .edit`)?.focus({ preventScroll: true });
  }
  function edit(next) {
    if (editor) { close(); draw(); }
    section = next;
    editor = noteEditor(section, { onChange: typed, onDone: done, onRemove: () => {
      clearTimeout(timer); timer = null;
      if (saved() || (section.changed && !section.fresh)) store({ ...noteToSave(section, id, {}, Date.now()), body: '' });
      done();
    } });
    if (next.fresh) el.querySelector('.add-section').before(editor.el); else el.querySelector(`[data-key="${section.key}"]`).replaceWith(editor.el);
    editor.focus();
  }

  function jump(key) {
    const sheet = el.querySelector(`[data-key="${key}"]`) || el.querySelector(`[data-key="${id}--${key}"]`);
    if (!sheet) return;
    sheet.scrollIntoView();
    sheet.querySelector('h2').focus({ preventScroll: true });
  }
  function newer(x) {
    const choose = (item) => { section = x; store(item); draw(); };
    const now = () => noteToSave(x, id, x, Date.now());
    return h('div', { class: 'newer' }, h('p', {}, 'There\'s a newer version of these notes. Swapping to it removes your changes.'),
      h('div', { class: 'small-actions' }, h('button', { class: 'text-button', onclick: () => choose({ ...now(), body: '' }) }, 'Swap to the new one'), h('button', { class: 'text-button', onclick: () => choose(now()) }, 'Keep mine')));
  }
  const show = (x) => h('section', { class: 'sheet lecture', 'data-key': x.key },
    h('div', { class: 'note-head' }, h('h2', { tabindex: '-1' }, x.name), h('button', { class: 'text-button edit', 'aria-label': `Edit ${x.name}`, onclick: () => edit(x) }, 'Edit')),
    x.newer && newer(x),
    x.parts.length ? x.parts.map((p) => part(p, x.name)) : h('p', { class: 'hint' }, 'You cleared this section. Edit it to write something or to bring the original back.'));

  const side = (x, text) => (x ? link(`#/notes/${x.id}`, [h('span', {}, text), x.name]) : h('span', {}));
  const read = h('button', { class: 'button quiet read-button', onclick: () => { markRead(id, !wasRead(lecture, getState())); tellRead(); } });
  const status = h('p', { class: 'topic-status' });
  function tellRead() {
    const yes = wasRead(lecture, getState());
    read.setAttribute('aria-pressed', String(yes));
    read.textContent = yes ? 'Read' : 'Mark as read';
    status.textContent = toothStatus(lecture, getState());
  }

  function draw() {
    const sections = sectionsOf(lecture, getState().notes);
    shown = JSON.stringify(sections);
    tellRead();
    put(el,
      h('header', { class: 'page-head' }, byLecture() ? link('#/notes', 'All lectures', 'back') : link(`#/topic/${topic.id}`, topic.name, 'back'), h('h1', {}, lecture.name), h('p', { class: 'key' }, module.name), status),
      tip('notes', 'Read it once, then test yourself. Testing is what makes it stick. Tap Edit on any part to change it or add to it.'),
      sections.length > 2 && h('details', { class: 'lecture-list' }, h('summary', {}, h('h2', {}, 'What\'s in this lecture')),
        h('ul', {}, sections.map((x) => h('li', {}, h('button', { class: 'text-button', onclick: () => jump(x.key) }, x.name))))),
      sections.map(show),
      h('div', { class: 'add-section' }, h('button', { class: 'text-button', onclick: () => edit(newSection(Date.now())) }, 'Add your own notes')),
      h('section', { class: 'sheet test-yourself' }, h('h2', {}, 'Now test yourself'),
        h('div', { class: 'actions' },
          lecture.cards.length > 0 && link(`#/cards/study/lecture/${id}`, `Learn ${plural(lecture.cards.length, 'card')}`, 'button'),
          lecture.questions.length > 0 && link(`#/quiz/lecture/${id}`, `Answer ${plural(lecture.questions.length, 'question')}`, 'button quiet'), read)),
      h('nav', { class: 'next-lecture', 'aria-label': 'Other lectures' }, side(every[place - 1], 'Before'), side(every[place + 1], 'Next')));
  }
  draw();
  return { el, title: lecture.name,
    start() { if (at) jump(at); },
    // News from another device waits until they've finished typing.
    onData() { tellRead(); if (!editor && JSON.stringify(sectionsOf(lecture, getState().notes)) !== shown) draw(); },
    leave() { close(); document.removeEventListener('visibilitychange', hidden); removeEventListener('pagehide', keep); } };
}
