// Questions the student writes, and the ones they've deleted. Both are kept in their account, never in the content files.
import { h, plural, put } from '../dom.js';
import * as L from '../logic.js';
import { getState, getStatus, save } from '../store.js';
import { lectureSelect, link, pageHead } from './ui.js';

const saveOwn = (q, del) => save({ mine: { [q.id]: { kind: 'q', l: q.l, q: q.q, a: q.a, x: q.x, why: q.why, del, at: Date.now() } } });
// Both kinds are only marked as deleted, so they can come back.
export const setGone = (q, gone) => (q.mine ? saveOwn(q, gone) : save({ mine: { [`gone-${q.id}`]: { kind: 'gone', del: !gone, at: Date.now() } } }));

// "Delete this question". It turns into an Undo once it's pressed.
export function dropper(q, { gone = false, onChange } = {}) {
  const el = h('p', { class: 'drop', role: 'status' });
  const set = (yes) => { gone = yes; setGone(q, yes); draw(); onChange?.(yes); el.querySelector('button')?.focus({ preventScroll: true }); };
  const draw = () => put(el, gone && 'Deleted. It\'s kept in "Write your own". ', h('button', { class: 'text-button', type: 'button', onclick: () => set(!gone) }, gone ? 'Undo' : 'Delete this question'));
  draw();
  return el;
}

export function ownPage(course) {
  const el = h('div', { class: 'narrow' }), said = h('p', { class: 'form-message', role: 'status' });
  const list = h('div', {});
  let editing = null;
  // Something half written is still here when they come back from another page.
  const place = `thirty-two:draft:${getStatus().user?.id}`;
  const remember = (draft) => { try { if (draft) sessionStorage.setItem(place, JSON.stringify(draft)); else sessionStorage.removeItem(place); } catch { /* Storage is blocked. */ } };
  const recall = () => { try { return JSON.parse(sessionStorage.getItem(place)); } catch { return null; } };
  const where = lectureSelect(course, { id: 'own-lecture', first: 'Choose a lecture', required: true });
  const q = h('textarea', { id: 'own-q', rows: 2, maxlength: 1000, required: true });
  const a = h('input', { id: 'own-a', maxlength: 300, required: true, autocomplete: 'off' });
  const wrong = [1, 2, 3, 4].map((n) => h('input', { id: `own-x${n}`, maxlength: 300, required: n === 1, autocomplete: 'off', 'aria-label': `Wrong answer ${n}` }));
  const why = h('textarea', { id: 'own-why', rows: 2, maxlength: 2000 });
  const submit = h('button', { class: 'button', type: 'submit' }), cancel = h('button', { class: 'text-button', type: 'button', onclick: () => { const id = editing; clear(); said.textContent = ''; list.querySelector(`[data-q="${id}"] button`)?.focus(); } }, 'Cancel');
  const field = (label, ...inputs) => h('div', { class: 'field' }, h('label', { for: inputs[0].id }, label), inputs);
  const no = (text) => { said.textContent = text; said.scrollIntoView({ block: 'nearest' }); };
  const form = h('form', { class: 'sheet own-form', oninput: () => remember({ id: editing, l: where.value, q: q.value, a: a.value, x: wrong.map((w) => w.value), why: why.value }), onsubmit: (e) => {
    e.preventDefault();
    const item = { l: where.value, q: q.value.trim(), a: a.value.trim(), x: wrong.map((w) => w.value.trim()).filter(Boolean), why: why.value.trim() };
    const answers = [item.a, ...item.x].map((x) => x.toLowerCase());
    if (!item.l || !item.q || !item.a || !item.x.length) return no('It needs a lecture, a question, the right answer and one wrong answer.');
    if (new Set(answers).size < answers.length) return no('Two of the answers are the same. Change one of them.');
    saveOwn({ id: editing || `my-q${Date.now().toString(36)}`, ...item }, false);
    const again = editing ? 'Question changed' : 'Question added';
    clear();
    where.value = item.l; // The next one is often about the same lecture.
    said.textContent = again;
    q.focus();
  } }, field('Which lecture is it for?', where), field('Your question', q), field('The right answer', a),
    h('div', { class: 'field' }, h('label', { for: 'own-x1' }, 'Wrong answers', h('span', { class: 'hint' }, ' (one is enough)')), wrong),
    h('div', { class: 'field' }, h('label', { for: 'own-why' }, 'Why is it right?', h('span', { class: 'hint' }, ' (if you like)')), why),
    h('div', { class: 'actions' }, submit, cancel), said);

  function clear() {
    editing = null;
    form.reset();
    remember(null);
    where.value = '';
    submit.textContent = 'Add question';
    cancel.hidden = true;
  }
  function fill(x, id) {
    editing = id;
    where.value = x.l; q.value = x.q; a.value = x.a; why.value = x.why;
    wrong.forEach((w, i) => { w.value = x.x[i] || ''; });
    submit.textContent = id ? 'Save changes' : 'Add question';
    cancel.hidden = !id;
  }
  function edit(x) {
    remember(null);
    fill(x, x.id);
    said.textContent = '';
    form.scrollIntoView({ block: 'start' });
    q.focus({ preventScroll: true });
  }
  const names = new Map(L.allLectures(course.modules).map(({ lecture: x, module }) => [x.id, [x.name, module.colour]]));
  const row = (x, ...inside) => h('li', { 'data-colour': names.get(x.l)[1], 'data-q': x.id }, h('p', { class: 'key hint' }, names.get(x.l)[0]), h('p', { class: 'review-a' }, x.q), h('p', {}, x.a), h('div', { class: 'small-actions' }, inside));
  const button = (text, label, onclick) => h('button', { class: 'text-button', type: 'button', 'aria-label': label, onclick }, text);
  // A question they delete or bring back keeps its place until they leave the page, with a way to undo it right there.
  const dropped = new Set(), back = new Map();
  function drop(x, gone) {
    if (editing === x.id) clear();
    dropped[gone ? 'add' : 'delete'](x.id);
    back.delete(x.id);
    setGone(x, gone);
  }
  function restore(x, yes) {
    if (yes) back.set(x.id, x); else back.delete(x.id);
    dropped.delete(x.id);
    setGone(x, !yes);
  }
  let foldOpen = false, drawn = '', order = [];
  function draw() {
    const saved = getState().mine, now = JSON.stringify(Object.entries(saved).filter(([, x]) => x.kind === 'q' || x.kind === 'gone'));
    if (now === drawn) return;
    drawn = now;
    const known = (x) => names.has(x.l), live = L.written(saved).filter(known), mine = [...live, ...L.written(saved, true).filter((x) => known(x) && dropped.has(x.id))].sort((x, y) => (x.id < y.id ? 1 : -1));
    const gone = L.deleted(course.modules, saved).filter((x) => !dropped.has(x.id)), out = new Map(gone.map((x) => [x.id, x]));
    order = [...order.filter((id) => out.has(id) || back.has(id)), ...gone.map((x) => x.id).filter((id) => !order.includes(id))];
    const fold = order.length > 0 && h('details', { class: 'deleted', open: foldOpen }, h('summary', {}, gone.length ? `Questions you deleted (${gone.length})` : 'Questions you deleted'),
      h('ul', { class: 'review' }, order.map((id) => (out.has(id)
        ? row(out.get(id), button('Bring it back', `Bring back ${out.get(id).q}`, () => restore(out.get(id), true)))
        : row(back.get(id), h('span', {}, 'It\'s back.'), button('Undo', 'It\'s back. Undo', () => restore(back.get(id), false)))))));
    if (fold) fold.addEventListener('toggle', () => { foldOpen = fold.open; });
    // The keyboard stays on the row it was on.
    const at = list.contains(document.activeElement) && document.activeElement, id = at && at.closest('[data-q]')?.dataset.q, inFold = at && Boolean(at.closest('.deleted'));
    put(list,
      mine.length > 0 && h('section', {}, live.length > 0 && [h('h2', {}, plural(live.length, 'question'), ' so far'), h('div', { class: 'actions' }, link('#/quiz/mine', 'Answer them', 'button quiet'))],
        h('ul', { class: 'review' }, mine.map((x) => (dropped.has(x.id) && saved[x.id].del
          ? row(x, h('span', {}, 'Deleted.'), button('Undo', 'Deleted. Undo', () => drop(x, false)))
          : row(x, button('Edit', `Edit ${x.q}`, () => edit(x)), button('Delete', `Delete ${x.q}`, () => drop(x, true))))))),
      fold);
    if (at) (id ? list.querySelector(`${inFold ? '.deleted' : 'section'} [data-q="${id}"] button`) : at.tagName === 'SUMMARY' && list.querySelector('summary'))?.focus({ preventScroll: true });
  }
  const draft = recall();
  clear();
  if (Array.isArray(draft?.x)) { fill(draft, L.written(getState().mine).some((x) => x.id === draft.id) ? draft.id : null); remember(draft); }
  draw();
  put(el, link('#/questions', 'All questions', 'back'), pageHead('Write your own', 'Your questions join that lecture\'s quiz. Writing them is good revision too.'), form, list);
  return { el, title: 'Write your own', onData: draw };
}
