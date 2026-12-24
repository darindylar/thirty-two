// The focus timer. It floats in the corner of every page. The hourglass at the top opens it, and brings it back once it's hidden.
import { clock, h, plural, put, s } from '../dom.js';
import { mascot } from '../mascot.js';
import { dayKey } from '../anki.js';
import * as F from '../focus.js';
import { getState, getStatus, save } from '../store.js';
import { link } from './ui.js';

const ring = (...inside) => s('svg', { viewBox: '0 0 100 100', class: 'ring', 'aria-hidden': 'true' },
  s('circle', { class: 'ring-track', cx: 50, cy: 50, r: 44 }), s('circle', { class: 'ring-fill', cx: 50, cy: 50, r: 44, pathLength: 100, 'stroke-dasharray': '100 100' }), ...inside);

export function focusTimer(toggle) {
  let t = F.fresh(), whose = null, open = false, ticker = null, sounds = null, ending = false, face = '', note = '', bye = null;
  // Their choices are saved in the account. The time itself stays on this device, so it carries on through a reload.
  const wants = () => ({ mins: 25, sound: true, hidden: false, ...getState().settings.focus });
  const choose = (change) => save({ settings: { focus: { ...wants(), ...change } } });
  const place = () => F.timerKey(whose);
  const doneToday = () => F.finished(getState().log, dayKey(Date.now()));
  const recall = () => { try { t = F.readTimer(localStorage.getItem(place())) || t; } catch { /* Storage is blocked. It still runs on this page. */ } };
  function set(next) {
    t = { ...next, dev: t.dev || Math.random().toString(36).slice(2, 7) }; // "dev" stands for this device in the log.
    try { localStorage.setItem(place(), JSON.stringify(t)); } catch { /* As above. */ }
    draw();
  }

  /* What it looks like */
  const icon = s('path', {}), small = ring(icon), large = ring();
  const go = h('button', { class: 'focus-go', type: 'button', onclick: press }, small);
  const time = h('strong', {}), name = h('span', {});
  const pill = h('button', { class: 'focus-open', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'focus-panel', onclick: () => show(!open) }, time, name, h('span', { class: 'unseen' }, ' timer'));
  const face1 = h('div', { class: 'focus-face' }), bigTime = h('strong', { class: 'focus-time' }), line = h('p', { class: 'hint' });
  const main = h('button', { class: 'button', type: 'button', onclick: press }), stop = h('button', { class: 'button quiet', type: 'button', onclick: finishEarly });
  const teeth = h('p', { class: 'focus-teeth' });
  const lengths = h('fieldset', { class: 'segments' }, h('legend', {}, 'How many minutes?'), h('div', {}, Object.keys(F.BREAKS).map((n) => h('label', {},
    h('input', { type: 'radio', name: 'focus-mins', value: n, onchange: () => { note = ''; choose({ mins: Number(n) }); set(F.fresh(Number(n))); } }), h('span', {}, h('span', {}, n))))));
  const sound = h('input', { type: 'checkbox', id: 'focus-sound', onchange: () => { choose({ sound: sound.checked }); if (sound.checked) { wake(); chime(); } } });
  const panel = h('div', { class: 'focus-panel', id: 'focus-panel', hidden: true },
    h('div', { class: 'focus-ring' }, large, face1, bigTime), line, h('div', { class: 'actions' }, main, stop), teeth, lengths,
    h('div', { class: 'focus-foot' }, h('label', { class: 'check', for: 'focus-sound' }, sound, 'Sound'), h('button', { class: 'text-button', type: 'button', onclick: () => hide(true) }, 'Hide the timer')));
  const news = h('div', { class: 'focus-panel focus-news', hidden: true }), gone = h('p', { class: 'focus-panel focus-gone', hidden: true }, 'Timer hidden. The hourglass at the top brings it back.'), said = h('p', { class: 'unseen', role: 'status' });
  const el = h('aside', { class: 'focus', 'aria-label': 'Focus timer', hidden: true }, h('div', { class: 'focus-pill' }, go, pill), panel, news, gone, said);
  // Keys pressed here are for the timer, not for the card or question behind it.
  el.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape' && open) { show(false); pill.focus(); } });
  document.addEventListener('pointerdown', (e) => { if (open && !el.contains(e.target) && !toggle.contains(e.target)) show(false); });
  toggle.addEventListener('click', () => { if (wants().hidden) hide(false); show(!open); });
  // After a reload, a browser wants a tap or a key before it plays any sound.
  for (const on of ['click', 'keydown']) document.addEventListener(on, () => { if (F.running(t)) wake(); }, true);

  function show(yes) { open = yes; note = ''; if (yes && t.done) set({ ...t, done: '' }); else draw(); }
  function hide(yes) {
    open = false;
    if (t.done) t = { ...t, done: '' };
    clearTimeout(bye);
    bye = yes ? setTimeout(() => { bye = null; draw(); }, 6000) : null; // Long enough to read where it went.
    choose({ hidden: yes });
    set(t);
    said.textContent = yes ? gone.textContent : 'Timer showing';
    if (yes) toggle.focus({ preventScroll: true });
  }

  /* What the buttons do */
  function press() {
    if (F.running(t)) return set(F.pause(t, Date.now()));
    const inside = el.contains(document.activeElement);
    wake();
    said.textContent = note = '';
    open = false; // Out of the way, so they can get on with it.
    set(F.start(t, Date.now()));
    if (inside) go.focus({ preventScroll: true });
  }
  function finishEarly() {
    const mins = F.worked(t, Date.now());
    if (t.phase === 'focus') note = mins ? `${plural(mins, 'minute')} added to your log.` : 'Stopped. That was under a minute.';
    log(mins, Date.now());
    set(F.fresh(wants().mins));
    said.textContent = note;
    main.focus({ preventScroll: true });
  }
  // Focus time goes into My log by itself. Each device has its own line for the day, so one never writes over another's.
  function log(mins, at, whole) {
    if (mins < 1) return;
    const day = dayKey(at), id = `focus-${day}-${t.dev}`, there = getState().log[id], old = there && !there.del ? there : { mins: 0, n: 0 };
    save({ log: { [id]: { kind: 'study', what: 'Focus timer', day, mins: old.mins + mins, n: old.n + (whole ? 1 : 0), del: false, at: Date.now() } } });
  }

  /* When the time runs out. With the site open twice, only one of them may write it down. */
  async function finish() {
    if (ending) return;
    ending = true;
    try { await (navigator.locks ? navigator.locks.request(place(), end) : end()); } finally { ending = false; }
  }
  function end() {
    recall();
    if (!F.due(t, Date.now())) return draw();
    if (t.phase === 'focus') log(t.len / F.MINUTE, t.end, true);
    open = false;
    set(F.next(t, doneToday(), wants().mins));
    chime();
  }

  // Two soft notes. A browser only allows sound after a tap, so the first Start gets it ready.
  function wake() {
    if (!wants().sound || sounds) return;
    try { sounds = new (window.AudioContext || window.webkitAudioContext)(); sounds.resume().catch(() => {}); quiet(); } catch { /* No sound here. */ }
  }
  // Puts the sound to sleep between uses, to save the battery.
  let sleep = null;
  function quiet() { clearTimeout(sleep); sleep = setTimeout(() => sounds.suspend().catch(() => {}), 2000); }
  function chime() {
    if (!wants().sound || !sounds) return;
    sounds.resume().then(() => [[659, 0], [880, 0.22]].forEach(([note, wait]) => {
      const at = sounds.currentTime + wait, tone = sounds.createOscillator(), volume = sounds.createGain();
      tone.frequency.value = note;
      volume.gain.setValueAtTime(0, at);
      volume.gain.linearRampToValueAtTime(0.16, at + 0.03);
      volume.gain.exponentialRampToValueAtTime(0.001, at + 1.1);
      tone.connect(volume).connect(sounds.destination);
      tone.start(at);
      tone.stop(at + 1.2);
    })).then(quiet).catch(() => {});
  }

  /* Drawing. The buttons stay the same ones, so the keyboard never loses its place. */
  function tick() {
    const now = Date.now(), left = F.leftOf(t, now), text = clock(left);
    if (F.due(t, now) && getStatus().ready) finish();
    if (time.textContent === text) return;
    time.textContent = bigTime.textContent = text;
    for (const x of [small, large]) x.querySelector('.ring-fill').setAttribute('stroke-dashoffset', (100 - (left / t.len) * 100).toFixed(2));
  }
  function draw() {
    const { mins, sound: loud, hidden } = wants(), on = F.running(t), begun = F.begun(t), rest = t.phase === 'rest', finished = doneToday(), away = hidden && !t.done;
    el.hidden = away && !bye;
    go.parentNode.hidden = away;
    gone.hidden = !away || !bye;
    document.body.classList.toggle('timing', !away);
    document.body.classList.toggle('telling', Boolean(t.done));
    toggle.classList.toggle('off', away);
    toggle.setAttribute('aria-expanded', String(open && !t.done));
    el.classList.toggle('resting', rest);
    panel.hidden = !open || Boolean(t.done);
    pill.setAttribute('aria-expanded', String(!panel.hidden));
    name.textContent = begun && !on ? 'Paused' : rest ? 'Break' : 'Focus';
    icon.setAttribute('d', on ? 'M41 35V65M59 35V65' : 'M42 33L69 50L42 67Z');
    const action = on ? 'Pause' : begun ? 'Carry on' : rest ? 'Start break' : 'Start';
    main.textContent = action;
    go.setAttribute('aria-label', `${action}${begun || rest ? '' : ' the focus timer'}`);
    stop.textContent = rest ? 'Skip the break' : 'Stop';
    stop.hidden = !begun && !rest;
    lengths.hidden = begun || rest;
    lengths.querySelector(`[value="${mins}"]`).checked = true;
    sound.checked = loud;
    const after = F.breakFor(t.len / F.MINUTE, finished + 1);
    line.textContent = note || (rest ? (on ? 'Rest your eyes for a bit.' : 'Time for a break.') : on ? `Then you get a ${after} minute break.` : begun ? 'Carry on when you\'re ready.' : 'Work until the time\'s up, then take a break.');
    const mood = rest ? 'sleepy' : 'happy', round = finished % F.ROUND || (finished && rest ? F.ROUND : 0);
    if (face !== mood) { face = mood; put(face1, mascot(mood)); }
    put(teeth, Array.from({ length: F.ROUND }, (_, i) => h('span', { class: `tick${i < round ? ' on' : ''}`, 'aria-hidden': 'true' })), h('span', { class: 'hint' }, finished ? `${finished} done today` : 'Do 4 for a longer break'));
    tell();
    clearInterval(ticker);
    time.textContent = '';
    tick();
    if (F.running(t)) ticker = setInterval(tick, 250);
  }
  // A small note when the time is up. It never takes over the page.
  let told = '';
  function tell() {
    if (told === t.done) return;
    told = t.done;
    news.hidden = !t.done;
    if (!t.done) return;
    const work = t.done === 'focus', mins = t.len / F.MINUTE, title = work ? 'Time for a break!' : 'Break\'s over';
    const later = () => set(work ? F.fresh(wants().mins) : { ...t, done: '' });
    put(news, mascot(work ? 'proud' : 'happy'), h('div', {}, h('p', { class: 'feedback-head' }, title), h('p', {}, work ? ['Well done. It\'s in ', link('#/progress/log', 'your log'), '.'] : 'Ready to go again?')),
      h('div', { class: 'actions' }, h('button', { class: 'button small', type: 'button', onclick: press }, work ? `Take ${mins} minutes` : `Focus for ${mins} minutes`), h('button', { class: 'text-button', type: 'button', onclick: later }, work ? 'Skip it' : 'Not now')));
    said.textContent = title;
  }

  addEventListener('storage', (e) => { if (whose && e.key === place()) { recall(); draw(); } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && whose) tick(); });
  document.body.append(el);

  // Called whenever something in the account changes.
  return () => {
    const { user, ready } = getStatus(), id = ready ? user.id : null;
    if (id !== whose) { whose = id; t = F.fresh(wants().mins); open = false; note = ''; if (id) recall(); }
    if (!whose) { clearInterval(ticker); el.hidden = true; document.body.classList.remove('timing', 'telling'); return; }
    if (!F.begun(t) && t.phase === 'focus' && t.len !== wants().mins * F.MINUTE) t = { ...F.fresh(wants().mins, t.done), dev: t.dev };
    draw();
  };
}
