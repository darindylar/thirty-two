// What the student writes down themselves: study time, marks, practicals and things to do.
import { h, plural, put } from '../dom.js';
import * as L from '../logic.js';
import { dayKey } from '../anki.js';
import { getState, save } from '../store.js';
import { big, pageHead, progressTabs, shortDate, tip } from './ui.js';

const KINDS = {
  study: { name: 'Study time', what: 'What did you do?', example: 'read over my anatomy notes', day: 'When?', add: 'Add to my log' },
  mark: { name: 'Mark', what: 'What was it?', example: 'anatomy quiz', day: 'When?', note: 'Any feedback to remember?', add: 'Add to my log' },
  practical: { name: 'Practical', what: 'What did you practise?', example: 'charting teeth', day: 'When?', note: 'How did it go?', add: 'Add to my log' },
  todo: { name: 'To do', what: 'What needs doing?', example: 'finish the workbook', day: 'By when? Leave it empty if there\'s no date.', add: 'Add to my list' },
};
const SHOWN = 15;
const dateText = (key) => shortDate(new Date(`${key}T12:00`));
const dueText = (key) => {
  const days = L.daysUntil(key, Date.now());
  return `${dateText(key)}, ${days < 0 ? `${plural(-days, 'day')} late` : days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`}`;
};

export function logPage(course) {
  const moduleName = (code) => course.modules.find((m) => m.code === code)?.name;
  let kind = null, editing = null, shown = SHOWN;
  const said = h('p', { class: 'form-message', role: 'status' });
  const write = (id, item) => save({ log: { [id]: { ...item, at: Date.now() } } });

  /* The form. It opens when they pick what they're logging, and asks for what fits. */
  const what = h('input', { id: 'what', maxlength: 120, required: true, autocomplete: 'off' });
  const mins = h('input', { id: 'mins', type: 'number', inputmode: 'numeric', min: 1, max: 1440, step: 1, required: true });
  const got = h('input', { id: 'got', type: 'number', inputmode: 'decimal', min: 0, step: 'any', required: true });
  const of = h('input', { id: 'of', type: 'number', inputmode: 'decimal', min: 1, step: 'any', required: true });
  const day = h('input', { id: 'day', type: 'date' });
  const module = h('select', { id: 'module' }, h('option', { value: '' }, 'No module in particular'), course.modules.map((m) => h('option', { value: m.code }, m.name)));
  const note = h('textarea', { id: 'note', rows: 3, maxlength: 2000 });
  const field = (label, input) => h('div', { class: 'field' }, h('label', { for: input.id }, label), input);
  const fields = h('div', { class: 'fields' });
  const submit = h('button', { class: 'button', type: 'submit' });
  const cancel = h('button', { class: 'text-button', type: 'button', onclick: () => { close(); said.textContent = ''; } }, 'Cancel');
  const buttons = h('div', { class: 'actions' }, submit, cancel);
  const kinds = h('fieldset', { class: 'segments' }, h('legend', {}, 'What are you logging?'), h('div', {}, Object.entries(KINDS).map(([id, x]) => h('label', {},
    h('input', { type: 'radio', name: 'kind', value: id, onchange: () => { if (!editing && (!kind || kind === 'todo' || id === 'todo')) day.value = id === 'todo' ? '' : dayKey(Date.now()); said.textContent = ''; ask(id); } }), h('span', {}, h('span', {}, x.name))))));
  const form = h('form', { class: 'sheet log-form', onsubmit: (e) => {
    e.preventDefault();
    const text = what.value.trim(), mark = kind === 'mark';
    if (!text) { said.textContent = 'Write what it was first.'; what.focus(); return; }
    if (mark && Number(got.value) > Number(of.value)) { said.textContent = 'Your mark can\'t be more than the total.'; got.focus(); return; }
    const today = dayKey(Date.now());
    // Every field is written each time, so changing an entry never leaves an old one behind.
    write(editing?.id || `log-${Date.now().toString(36)}`, { kind, what: text, day: day.value || (kind === 'todo' ? '' : today), m: module.value,
      mins: kind === 'study' ? Math.round(Number(mins.value)) : 0, got: mark ? Number(got.value) : 0, of: mark ? Number(of.value) : 0,
      note: KINDS[kind].note ? note.value.trim() : '', done: (kind === 'todo' && editing?.done) || '', del: false });
    said.textContent = editing ? 'Changed' : 'Added';
    close();
  } }, kinds, fields, buttons, said);

  function ask(id) {
    kind = id;
    const x = KINDS[id];
    kinds.querySelector(`[value="${id}"]`).checked = true;
    what.placeholder = `For example, ${x.example}`;
    submit.textContent = editing ? 'Save changes' : x.add;
    buttons.hidden = false;
    put(fields, field(x.what, what),
      id === 'study' && field('How many minutes?', mins),
      id === 'mark' && h('div', { class: 'pair' }, field('Your mark', got), field('Out of', of)),
      field(x.day, day), field('Which module?', module), x.note && field(x.note, note));
  }
  function close() {
    kind = editing = null;
    for (const x of [what, mins, got, note, module]) x.value = '';
    of.value = 100;
    kinds.querySelectorAll('input').forEach((x) => { x.checked = false; });
    put(fields);
    buttons.hidden = true;
    kinds.querySelector('input').focus({ preventScroll: true });
  }
  function edit(x) {
    editing = x;
    what.value = x.what; day.value = x.day; module.value = moduleName(x.m) ? x.m : ''; note.value = x.note || '';
    mins.value = x.mins || ''; got.value = x.kind === 'mark' ? x.got : ''; of.value = x.of || 100;
    said.textContent = '';
    ask(x.kind);
    form.scrollIntoView({ block: 'nearest' });
    what.focus();
  }

  /* What's been logged so far */
  const out = h('div', { class: 'logged' });
  const remove = (x) => {
    if (editing?.id === x.id) close();
    const old = (x.ids || [x.id]).map((id) => [id, getState().log[id]]);
    for (const [id] of old) write(id, { del: true, what: '', note: '' });
    put(said, 'Deleted ', h('button', { class: 'text-button', type: 'button', onclick: () => { for (const [id, item] of old) write(id, { ...item, del: false }); said.textContent = 'It\'s back'; } }, 'Undo'));
  };
  const finish = (x, done) => { const { id, ...item } = x; write(id, { ...item, done }); out.querySelector('.tick-button')?.focus({ preventScroll: true }); };
  const actions = (x) => h('div', { class: 'small-actions' },
    x.done ? h('button', { class: 'text-button', 'aria-label': `Put ${x.what} back on your list`, onclick: () => finish(x, '') }, 'Not done yet') : !x.ids && h('button', { class: 'text-button', 'aria-label': `Edit ${x.what}`, onclick: () => edit(x) }, 'Edit'),
    h('button', { class: 'text-button', 'aria-label': `Delete ${x.what}`, onclick: () => remove(x) }, 'Delete'));
  const facts = (x) => [
    x.kind === 'study' ? L.lasted(x.mins) : x.kind === 'mark' ? `${x.got} out of ${x.of}` : x.kind === 'practical' ? 'Practical' : 'Done',
    dateText(x.done || x.day), moduleName(x.m)].filter(Boolean).join(', ');

  function draw() {
    const { log } = getState(), now = Date.now();
    const todo = L.toDo(log), past = L.joinFocus(L.logged(log)).filter((x) => x.kind !== 'todo' || x.done), mark = L.averageMark(log);
    const all = L.minutes(L.logged(log, 'study'));
    put(out,
      (todo.length > 0 || past.length > 0) && h('ul', { class: 'numbers' },
        big(L.lasted(L.weekTotals(getState(), now).mins), 'studied this week'), big(L.lasted(all), 'studied in all'),
        big(mark === null ? 'None yet' : `${mark}%`, 'average mark'), big(todo.length, `${todo.length === 1 ? 'thing' : 'things'} to do`)),
      todo.length > 0 && h('section', {}, h('h2', {}, 'To do'), h('ul', { class: 'log to-do' }, todo.map((x) => h('li', {},
        h('button', { class: 'tick-button', 'aria-label': `Tick off ${x.what}`, onclick: () => { finish(x, dayKey(Date.now())); said.textContent = `Ticked off: ${x.what}`; } }, h('span', { class: 'tick' })),
        h('div', {}, h('p', { class: 'review-a' }, x.what), (x.day || moduleName(x.m)) && h('p', { class: 'hint' }, [x.day && dueText(x.day), moduleName(x.m)].filter(Boolean).join(', '))), actions(x))))),
      past.length > 0 && h('section', {}, h('h2', {}, 'What you\'ve done'), h('ul', { class: 'log' }, past.slice(0, shown).map((x) => h('li', {},
        h('div', {}, h('p', { class: 'review-a' }, x.what), h('p', { class: 'hint' }, facts(x)), x.note && h('p', { class: 'log-note' }, x.note)), actions(x)))),
        past.length > shown && h('button', { class: 'button quiet', onclick: () => { shown += SHOWN; draw(); } }, 'Show more')));
  }

  close();
  draw();
  return { title: 'My log', onData: draw, el: h('div', { class: 'narrow progress' }, progressTabs('log'),
    pageHead('My log', 'What you do away from this site goes here. The focus timer adds its time by itself.'), form,
    tip('log', 'Study time you add here counts in your week on the Progress page. Your marks and to-do list stay here too, on all your devices.'), out) };
}
