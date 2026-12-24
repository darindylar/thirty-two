// Brain dump: they write all they remember about a lecture, then tick what they had. The latest one for each lecture is kept in their account.
import { dayKey } from '../anki.js';
import { h, put } from '../dom.js';
import { mascot } from '../mascot.js';
import { celebrate } from '../confetti.js';
import { mark, sectionsOf } from '../notes.js';
import { getState, save } from '../store.js';
import { bump, empty, findLecture, link, missing, pageHead, rich, runHead, shortDate } from './ui.js';

const MOST = 4000; // Letters. Every dump is in one saved document, so this keeps it small.

export function dumpPage(course, id) {
  const hit = findLecture(course, id);
  if (!hit) return missing();
  const { lecture, module } = hit, key = `dump-${id}`, back = `#/notes/${id}`;
  // The key points one by one, then every other heading in the lecture. A point is known by its words, so its tick stays with it if the notes change.
  const [first, ...rest] = sectionsOf(lecture, getState().notes), points = first.parts.flatMap((p) => p.points || []).map((text) => ({ key: `p-${mark(text)}`, text }));
  const others = (points.length ? rest : [first, ...rest]).filter((x) => x.parts.length).map((x) => ({ key: x.key, text: x.name, to: x.key }));
  const all = [...points, ...others];
  if (!all.length) return empty('Brain dump', 'There are no notes to check it against. You\'ve cleared them for this lecture.', back, 'Back to the notes');
  const href = (x) => `${back}/${x.to.replace(`${id}--`, '')}`;
  const el = h('div', { class: 'narrow dump', 'data-colour': module.colour });
  let timer = null, box = null, ticked = []; // What they'd ticked already stays ticked if they go back to write some more.

  const saved = () => getState().mine[key];
  let seen = saved()?.at; // The latest one this page knows about.
  const store = (change) => { seen = Date.now(); save({ mine: { [key]: { text: '', step: 'write', got: [], n: 0, of: 0, ...saved(), ...change, kind: 'dump', at: seen } } }); };
  // What they type is saved as they go.
  function keep() {
    clearTimeout(timer);
    if (timer && box) store({ text: box.value, step: 'write', got: ticked });
    timer = null;
  }
  const hidden = () => { if (document.visibilityState === 'hidden') keep(); };
  document.addEventListener('visibilitychange', hidden);
  addEventListener('pagehide', keep);

  const head = (text, value) => [runHead(back, 'Brain dump', value, 3), h('p', { class: 'key hint' }, module.name), h('h1', { class: 'stem', tabindex: '-1' }, text)];
  function show(page) { page(); scrollTo(0, 0); el.querySelector('h1').focus({ preventScroll: true }); }

  function write() {
    const old = saved(), again = old?.step === 'done';
    const said = h('p', { class: 'form-message', role: 'status' });
    ticked = again ? [] : old?.got || [];
    box = h('textarea', { id: 'dump', rows: 10, maxlength: MOST, value: again ? '' : old?.text || '', oninput: () => { clearTimeout(timer); timer = setTimeout(keep, 800); said.textContent = box.value.length >= MOST ? 'That\'s as much as fits in one go. Check it now.' : ''; } });
    put(el, head(lecture.name, 0),
      h('div', { class: 'field' }, h('label', { for: 'dump' }, 'Write down everything you remember'), h('p', { class: 'hint' }, 'Messy is fine. Don\'t look at the notes yet.', again && ` Last time (${shortDate(old.at)}) you had ${old.n} of ${old.of}.`), box),
      h('div', { class: 'actions' }, h('button', { class: 'button big', onclick: () => {
        if (!box.value.trim()) { said.textContent = 'Write something first, even one word.'; box.focus(); return; }
        clearTimeout(timer); timer = null;
        store({ text: box.value, step: 'check', got: ticked });
        show(check);
      } }, 'Check it'), said));
  }

  function check() {
    box = null;
    const got = new Set(saved().got);
    const list = (items) => h('ul', { class: 'ticks' }, items.map((x) => h('li', {}, h('label', { class: 'check' },
      h('input', { type: 'checkbox', checked: got.has(x.key), onchange: (e) => { if (e.target.checked) got.add(x.key); else got.delete(x.key); store({ got: [...got] }); } }), h('span', {}, rich(x.text))))));
    put(el, head('Tick what you had', 1), h('details', { class: 'wrote', open: true }, h('summary', {}, 'What you wrote'), h('p', {}, saved().text)),
      points.length > 0 && h('section', { class: 'sheet' }, h('h2', {}, 'The key points'), list(points)),
      others.length > 0 && h('section', { class: 'sheet' }, h('h2', {}, points.length ? 'Did you mention these too?' : 'Did you mention these?'), list(others)),
      h('div', { class: 'actions' }, h('button', { class: 'button big', onclick: () => { store({ step: 'done', n: all.filter((x) => got.has(x.key)).length, of: all.length }); save(bump({ g: 1 })); show(end); if (all.every((x) => got.has(x.key))) celebrate(); } }, 'Done'),
        h('button', { class: 'text-button', onclick: () => { store({ step: 'write' }); show(write); } }, 'Write some more')));
  }

  function end() {
    box = null;
    const { got, at } = saved(), not = (list) => list.filter((x) => !got.includes(x.key)), missed = not(points), pages = not(others), left = missed.length + pages.length;
    const old = dayKey(at) !== dayKey(Date.now()), again = h('button', { class: `button${old ? '' : ' quiet'}`, onclick: () => show(write) }, 'Do it again'), done = link(back, 'Done', `button${old ? ' quiet' : ''}`);
    put(el, h('div', { class: 'finish' }, mascot(left ? 'happy' : 'proud'),
      pageHead(`You had ${all.length - left} of ${all.length}`, old ? `That was on ${shortDate(at)}. See if you can beat it.` : left ? 'Go over what you missed, then try again tomorrow.' : 'You remembered all of it.'),
      missed.length > 0 && h('ul', { class: 'review' }, missed.map((x) => h('li', {}, h('p', {}, rich(x.text))))),
      left > 0 && h('div', { class: 'missed' }, h('p', { class: 'hint' }, 'Tap one to read it again'), h('div', { class: 'game-links' }, missed.length > 0 && link(back, first.name, 'chip'), pages.map((x) => link(href(x), x.text, 'chip')))),
      h('div', { class: 'actions' }, old ? [again, done] : [done, again])));
  }

  // Carries on where they were, also when they did the last bit on another device.
  const open = () => ({ check, done: end }[saved()?.step] || write)();
  function onData() {
    if (!saved() || saved().at === seen || timer) return;
    seen = saved().at;
    const typing = box && document.activeElement === box, inside = el.contains(document.activeElement);
    open();
    if (typing && box) box.focus({ preventScroll: true }); else if (inside) el.querySelector('h1').focus({ preventScroll: true });
  }
  open();
  return { el, title: 'Brain dump', onData, leave() { keep(); document.removeEventListener('visibilitychange', hidden); removeEventListener('pagehide', keep); } };
}
