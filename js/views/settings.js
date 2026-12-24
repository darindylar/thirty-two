import { h, put, plural } from '../dom.js';
import * as L from '../logic.js';
import { groupOf } from '../anki.js';
import { getState, getStatus, save, restore, explain } from '../store.js';
import { LOOKS, calm, isStart, tidyLook } from '../look.js';
import { hop, mascot } from '../mascot.js';
import { everyCard, perDay } from './cards.js';
import { download as saveFile, pageHead } from './ui.js';

function accountSection(cloud) {
  const message = h('p', { class: 'form-message', role: 'status' });
  const signOut = async () => {
    message.textContent = 'One moment';
    try { await cloud.signOutHere(); }
    catch (e) { message.textContent = e?.code === 'offline-sign-out' ? 'You need a connection to sign out, so nothing unsaved is lost.' : explain(e); }
  };
  return [h('h2', {}, 'Your account'), h('p', {}, `Signed in as ${getStatus().user.email}. Everything saves to this account.`),
    h('button', { class: 'button quiet', onclick: signOut }, 'Sign out'), message];
}

// Colours, background, the tooth's outfit and so on. Every choice shows straight away.
function lookSection() {
  const stage = h('div', { class: 'look-stage' });
  const reset = h('button', { class: 'text-button', onclick: () => save({ settings: { look: tidyLook() } }) }, 'Back to the original look');
  const still = h('p', { class: 'hint' }, 'Your device asks for less movement, so they stay off here.');
  const group = (part, title, cls, picture) => h('fieldset', { class: cls }, h('legend', {}, title), h('div', {}, LOOKS[part].map(([id, name]) => h('label', {},
    h('input', { type: 'radio', name: `look-${part}`, value: id, onchange: () => save({ settings: { look: { ...tidyLook(getState().settings.look), [part]: id } } }) }),
    h('span', {}, picture?.(id), h('span', {}, name))))));
  const el = h('section', { class: 'look' }, h('h2', {}, 'Make it yours'), h('p', {}, 'Your choices show on all your devices.'), stage,
    group('theme', 'Colour', 'swatches', (id) => h('span', { class: 'swatch', 'data-theme': id, 'aria-hidden': 'true' }, h('span'))),
    group('mode', 'Light or dark', 'segments'),
    group('backdrop', 'Background', 'swatches', (id) => h('span', { class: 'swatch pattern', 'data-pattern': id, 'aria-hidden': 'true' })),
    group('wear', 'Your tooth wears', 'swatches', (id) => h('span', { class: 'swatch wearing', 'aria-hidden': 'true' }, mascot('happy', { wear: id }))),
    group('size', 'Text size', 'segments'), group('motion', 'Animations', 'segments'), still, reset);
  let shown = null;
  function draw() {
    const look = tidyLook(getState().settings.look), text = JSON.stringify(look);
    if (text === shown) return;
    for (const [part, id] of Object.entries(look)) el.querySelector(`[name="look-${part}"][value="${id}"]`).checked = true;
    put(stage, mascot('proud', { wear: look.wear }));
    if (shown) hop(stage.firstChild);
    reset.hidden = isStart(look);
    still.hidden = look.motion === 'off' || !calm();
    shown = text;
  }
  draw();
  return { el, draw };
}

// How many new cards to meet each day, and how long that takes. They can pick a number or write their own.
const PACES = [20, 50, 75, 100], MOST = 500;
function paceSection(course) {
  const said = h('p', { class: 'hint', role: 'status' });
  let own = false, last = null; // Whether their own number is on show, and the number it was drawn for.
  const choose = (n) => { last = n; save({ settings: { pace: n } }); draw(); };
  const option = (value, name, onchange) => h('label', {}, h('input', { type: 'radio', name: 'pace', value, onchange }), h('span', {}, h('span', {}, name)));
  const pick = h('fieldset', { class: 'segments' }, h('legend', {}, 'New cards a day for each module'), h('div', {},
    PACES.map((n) => option(n, n, () => { own = false; choose(n); })), option('own', 'My own', () => { own = true; draw(); number.focus(); number.select(); })));
  const number = h('input', { id: 'pace-own', type: 'number', inputmode: 'numeric', min: 1, max: MOST, step: 1, onchange: () => {
    const n = Number(number.value);
    if (Number.isInteger(n) && n >= 1 && n <= MOST) choose(n); else said.textContent = `Write a whole number from 1 to ${MOST}.`;
  } });
  const box = h('div', { class: 'own-number' }, h('label', { for: 'pace-own' }, 'Your own number'), number);
  function draw() {
    if (perDay() !== last) { last = perDay(); own = !PACES.includes(last); }
    const { c } = getState(), left = {};
    for (const x of everyCard(course)) if (!c[x.id]?.s || c[x.id].s === 'new') left[groupOf(x)] = (left[groupOf(x)] || 0) + 1;
    const all = Object.values(left).reduce((a, b) => a + b, 0), most = Math.max(...Object.values(left)); // The biggest module takes the longest.
    pick.querySelector(`[value="${own ? 'own' : perDay()}"]`).checked = true;
    box.hidden = !own;
    if (number !== document.activeElement) number.value = perDay();
    said.textContent = all ? `${plural(all, 'card')} not met yet. At ${perDay()} a day for each module, that takes about ${plural(Math.ceil(most / perDay() / 7), 'week')}. Key cards come first. Each new card also comes back for a few reviews.` : 'You\'ve met every card.';
  }
  draw();
  return { el: h('section', { class: 'look' }, h('h2', {}, 'Your pace'), pick, box, said), draw };
}

// Any number of exams, each with a date and a name if they like.
function examSection() {
  const list = h('div', { class: 'exams' }), said = h('p', { class: 'form-message', role: 'status' });
  const blank = () => ({ id: `exam-${Date.now().toString(36)}`, name: '', date: '' }), filled = () => rows.filter((x) => x.name || x.date);
  const saved = () => L.examsOf(getState().settings);
  let rows = [];
  const keep = (text) => { save({ settings: { exams: filled() } }); said.textContent = text; };
  function draw() {
    put(list, rows.map((x, i) => {
      const at = i ? `-${i + 1}` : '', nth = rows.length > 1 ? `, exam ${i + 1}` : '';
      const input = (key, props) => h('input', { ...props, value: x[key], onchange: (e) => { x[key] = e.target.value.trim(); keep('Saved'); remove.hidden = !worth(); } });
      const worth = () => rows.length > 1 || x.name || x.date;
      const remove = h('button', { class: 'text-button', 'aria-label': `Remove exam ${i + 1}`, hidden: !worth(), onclick: () => {
        rows.splice(i, 1);
        if (!rows.length) rows.push(blank());
        keep('Exam removed');
        draw();
        add.focus();
      } }, 'Remove');
      return h('div', { class: 'exam' },
        h('div', {}, h('label', { for: `exam-name${at}` }, 'Which exam?', h('span', { class: 'unseen' }, nth)), input('name', { id: `exam-name${at}`, maxlength: 60, autocomplete: 'off', placeholder: 'For example, practice exam' })),
        h('div', {}, h('label', { for: `exam${at}` }, 'Date', h('span', { class: 'unseen' }, nth)), input('date', { id: `exam${at}`, type: 'date' })),
        remove);
    }));
  }
  const add = h('button', { class: 'button quiet', onclick: () => { rows.push(blank()); draw(); said.textContent = ''; list.lastChild.querySelector('input').focus(); } }, 'Add another exam');
  // A change from another device waits until they've finished typing.
  function refresh() {
    if (list.contains(document.activeElement) || (rows.length && L.same(saved(), filled()))) return;
    rows = saved().map((x) => ({ ...x }));
    if (!rows.length) rows.push(blank());
    draw();
  }
  refresh();
  return { el: h('section', {}, h('h2', {}, 'Your exams'), h('p', {}, 'Home counts down to the next one, and Progress shows them all.'), list, add, said), draw: refresh };
}

export function settings(cloud, course) {
  const look = lookSection(), pace = paceSection(course), exams = examSection();
  const el = h('div', { class: 'narrow settings' });
  function draw() {
    const { settings: now } = getState();
    const said = h('p', { class: 'form-message', role: 'status' });
    const name = h('input', { id: 'name', value: now.name || '', autocomplete: 'given-name', maxlength: 40, onchange: () => { save({ settings: { name: name.value.trim() } }); said.textContent = 'Saved'; } });
    const backupSaid = h('p', { class: 'form-message', role: 'status' });
    const file = h('input', { id: 'backup', type: 'file', accept: '.json,application/json', onchange: async () => {
      const data = file.files[0] && L.readBackup(await file.files[0].text());
      if (file.files[0]) backupSaid.textContent = data ? 'Backup restored. Newer progress was kept.' : 'That file isn\'t a backup from this site.';
      if (data) restore(data);
      file.value = '';
    } });
    put(el,
      pageHead('Settings'),
      h('section', {}, ...accountSection(cloud)),
      h('section', {}, h('h2', {}, 'About you'), h('label', { for: 'name' }, 'First name'), name, said),
      exams.el,
      pace.el,
      look.el,
      h('section', {}, h('h2', {}, 'Backup'), h('p', {}, 'Download a copy of your progress and notes to keep somewhere safe.'),
        h('button', { class: 'button quiet', onclick: download }, 'Download my data'), h('label', { for: 'backup' }, 'Restore from a backup'), file, backupSaid),
      h('section', {}, h('h2', {}, 'Tips'), h('p', {}, 'Bring back the little hints you\'ve hidden.'),
        h('button', { class: 'button quiet', onclick: (e) => { save({ settings: { tips: {} } }); e.currentTarget.textContent = 'Tips are back'; } }, 'Show the tips again')));
  }
  function download() {
    const saved = new Date().toISOString();
    saveFile(JSON.stringify({ app: 'thirty-two', saved, state: getState() }), `revision-backup-${saved.slice(0, 10)}.json`, 'application/json');
  }
  draw();
  return { el, title: 'Settings', onData() {
    look.draw();
    pace.draw();
    exams.draw();
    const name = el.querySelector('#name');
    if (name !== document.activeElement) name.value = getState().settings.name || '';
  } };
}
