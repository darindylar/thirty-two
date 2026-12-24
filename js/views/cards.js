import { h, put, plural, tally } from '../dom.js';
import { mascot } from '../mascot.js';
import { celebrate } from '../confetti.js';
import * as A from '../anki.js';
import { allLectures, keyFirst, newOrder } from '../logic.js';
import { indexItems, searchItems } from '../notes.js';
import { getState, save } from '../store.js';
import { bump, byLecture, download, empty, findLecture, findSeries, findTopic, finder, keys, link, lit, missing, notesFor, pageHead, runHead, sortSwitch, tip, today } from './ui.js';

// New cards a day. Each module has its own count, and so do the student's own cards ("mine").
export const perDay = () => getState().settings.pace || A.NEW_PER_DAY;
const room = (group) => perDay() + (today()[`more${group}`] || 0) - (today()[`n${group}`] || 0);
export const newLeft = (group) => Math.max(0, room(group));
// Lets these cards in today, on top of the daily number.
const letIn = (cards) => {
  const extra = {};
  for (const card of cards) { const g = A.groupOf(card); extra[`more${g}`] = (extra[`more${g}`] ?? -room(g)) + 1; }
  return bump(extra);
};

const placeOf = (course) => `${course.year}-${course.semester}`;
// Cards the student wrote. Deleted ones stay as a marker so they go from every device.
export const ownCards = (course) => Object.entries(getState().mine)
  .filter(([, c]) => !c.kind && !c.del && c.place === placeOf(course)).map(([id, c]) => ({ id, f: c.f, b: c.b }));

// Every card, with the student's own first.
export const everyCard = (course, fair) => [...ownCards(course), ...newOrder(course.modules, getState(), fair)];

// "daily" decks keep to each module's new cards for the day. Smaller ones were picked on purpose, so they always give a full set.
function deckFor(course, kind, id) {
  if (kind === 'all') return { title: 'All cards', back: '#/cards', daily: true, cards: () => everyCard(course) };
  if (kind === 'mine') return { title: 'My cards', back: '#/cards', cards: () => ownCards(course) };
  if (kind === 'module') {
    const m = course.modules.find((x) => x.code === id);
    return m && { title: m.name, back: '#/cards', daily: true, cards: () => newOrder([m], getState()) };
  }
  if (kind === 'lecture') {
    const hit = findLecture(course, id);
    return hit && { title: hit.lecture.name, back: `#/topic/${hit.topic.id}`, cards: () => hit.lecture.cards, quiz: hit.lecture.questions.length > 0 && `#/quiz/lecture/${id}` };
  }
  if (kind === 'series') {
    const x = findSeries(course, id);
    return x && { title: x.title, back: '#/cards', cards: () => x.cards, quiz: x.questions.length > 0 && `#/quiz/series/${id}` };
  }
  if (kind === 'find' && id) {
    const found = searchItems(cardIndex(course), id, Infinity).hits.map((x) => x.card);
    return { title: `Cards about "${id}"`, back: '#/cards', cards: () => found };
  }
  const hit = kind === 'topic' && findTopic(course, id);
  return hit ? { title: hit.topic.name, back: `#/topic/${id}`, cards: () => hit.topic.cards } : null;
}

export function cardsPage(course, page = '', kind, id) {
  if (page === '') return deckList(course);
  if (page === 'study') return study(course, kind, id);
  if (page === 'mine') return myCards(course);
  if (page === 'export') return exportPage(course);
  return missing();
}

/* The deck list */

const number = (cls, n, label) => h('td', { class: `${n ? cls : 'zero'}` }, h('span', { class: 'unseen' }, `${label} `), n);

const memory = { asked: '' }; // The last search.
const cardIndex = (course) => indexItems([...ownCards(course).map((card) => ({ card, name: 'My cards' })),
  ...allLectures(course.modules).flatMap(({ lecture, module }) => lecture.cards.map((card) => ({ card, module, name: lecture.name })))]
  .map((x) => ({ ...x, head: x.card.f, body: x.card.b })));

function whenNext(card) {
  if (!card?.s || card.s === 'new') return 'Not met yet';
  if (card.s !== 'review') return 'Still learning';
  const days = card.due - A.dayNumber(Date.now());
  return days <= 0 ? 'Due today' : days === 1 ? 'Comes back tomorrow' : `Comes back in ${days} days`;
}
// A card that was found. The answer stays folded away, so they can test themselves first.
const foundCard = (course) => ({ card, module, name }, look) => h('li', { 'data-colour': module?.colour }, h('details', {},
  h('summary', {}, h('span', { class: module ? 'key' : 'hint' }, name), h('strong', {}, lit(card.f, look))),
  h('div', { class: 'told' }, h('p', {}, lit(card.b, look)), h('p', { class: 'hint' }, whenNext(getState().c[card.id])),
    module ? notesFor(course, { l: card.l, q: card.f, a: card.b, why: '' }) : h('p', { class: 'go-over' }, link('#/cards/mine', 'Change it')))));

function deckList(course) {
  const open = new Set(), head = h('div', {}), page = h('div', {});
  let index = null;
  function draw() {
    const now = Date.now(), { c } = getState();
    const row = (href, name, cards, { colour, cls = '', toggle, most = newLeft } = {}) => {
      const n = A.counts(A.sortDeck(cards, c, now, most));
      return h('tr', { class: cls, 'data-colour': colour }, h('th', { scope: 'row' }, h('span', { class: 'deck-name' }, toggle, link(href, name, colour ? 'key' : ''))),
        number('new', n.fresh, 'New'), number('learn', n.learning, 'Learning'), number('due', n.review, 'Due'));
    };
    const mine = ownCards(course), all = everyCard(course), set = perDay();
    const folder = (id, label) => h('button', { class: 'toggle', 'data-id': id, 'aria-expanded': String(open.has(id)), 'aria-label': label,
      onclick: () => { if (!open.delete(id)) open.add(id); draw(); document.querySelector(`.toggle[data-id="${id}"]`)?.focus(); } });
    // What's inside a module: its topics and their lectures, or the uni's own lectures by series.
    const topics = (m) => m.topics.filter((t) => t.cards.length).map((t) => [
      row(`#/cards/study/topic/${t.id}`, t.name, t.cards, { cls: 'sub', most: set, toggle: folder(t.id, `Lectures in ${t.name}`) }),
      open.has(t.id) && t.lectures.filter((l) => l.cards.length).map((l) => row(`#/cards/study/lecture/${l.id}`, l.name, l.cards, { cls: 'sub deep', most: set }))]);
    const lectures = (one) => one.lectures.filter((x) => x.cards.length).map((x) => row(`#/cards/study/series/${x.id}`, x.heading, x.cards, { cls: 'sub deep', most: set }));
    const series = (m) => (m.series.length === 1 ? lectures(m.series[0]) : m.series.filter((one) => one.cards.length).map((one) => [
      row(`#/cards/study/series/${one.id}`, one.name, one.cards, { cls: 'sub', most: set, toggle: folder(one.id, `Lectures in ${one.name}`) }), open.has(one.id) && lectures(one)]));
    const waiting = Object.values(A.counts(A.sortDeck(all, c, now, newLeft))).reduce((a, b) => a + b, 0);
    put(head, pageHead('Cards', waiting ? 'Think of the answer, flip the card, say how it went.' : 'You\'re all caught up. More cards will come back soon.'));
    put(page,
      h('div', { class: 'actions' }, link('#/cards/study/all', waiting ? `Study ${plural(waiting, 'card')}` : 'Study all cards', 'button big')),
      sortSwitch(),
      h('table', { class: 'decks' }, h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Deck'), ['New', 'Learn', 'Due'].map((x) => h('th', { scope: 'col' }, x)))),
        h('tbody', {}, course.modules.map((m) => [
          row(`#/cards/study/module/${m.code}`, m.name, m.topics.flatMap((t) => t.cards), { colour: m.colour, toggle: folder(m.code, `${byLecture() ? 'Lectures' : 'Topics'} in ${m.name}`) }),
          open.has(m.code) && (byLecture() ? series : topics)(m)]).flat(2),
        mine.length > 0 && row('#/cards/study/mine', 'My cards', mine, { most: set }))),
      tip('cards', `New cards are blue, ones you're still learning are red, and green ones are due for another look. You get ${set} new ones a day from each module, key cards first. Tap a deck to study just that one, or the arrow to see what's inside.`),
      h('div', { class: 'choices two' },
        link('#/cards/mine', [h('strong', {}, 'Make your own'), h('span', {}, mine.length ? `${plural(mine.length, 'card')} so far` : 'Add cards in your own words')], 'choice'),
        link('#/cards/export', [h('strong', {}, 'Take them to Anki'), h('span', {}, 'Download a ready-made deck')], 'choice')));
  }
  draw();
  const search = finder({ label: 'Search all the cards', example: 'enamel', noun: 'card', memory, all: page, show: foundCard(course),
    find: (asked) => searchItems(index ??= cardIndex(course), asked),
    more: (asked) => h('div', { class: 'actions' }, link(`#/cards/study/find/${encodeURIComponent(asked)}`, 'Study these cards', 'button')) });
  return { el: h('div', { class: 'narrow' }, head, search.parts, page), title: 'Cards', onData() { index = null; draw(); }, leave: search.stop };
}

/* Studying */

// Shows cards inside el until nothing is left to do now. limit() gives how many new cards are allowed, as sortDeck takes it.
export function studyRun(el, { title, cards, back, limit, onDone }) {
  let open = false, turn = 0, done = 0, undo = null, card = null, left = 0;
  const deckNow = () => A.sortDeck(cards, getState().c, Date.now(), limit());

  function rate(rating) {
    const now = Date.now(), old = getState().c[card.id];
    const met = !old?.s || old.s === 'new' ? ['n', `n${A.groupOf(card)}`] : [];
    undo = { id: card.id, old: old || A.newCard(), met };
    save({ c: { [card.id]: A.answer(old, rating, now) }, ...bump({ c: 1, ...Object.fromEntries(met.map((k) => [k, 1])) }) });
    turn++; done++;
    move();
  }
  function takeBack() {
    if (!undo) return;
    save({ c: { [undo.id]: { ...undo.old, at: Date.now() } }, ...bump({ c: -1, ...Object.fromEntries(undo.met.map((k) => [k, -1])) }) });
    const again = cards.find((x) => x.id === undo.id);
    undo = null; turn--; done--;
    move(again);
  }
  function move(to) {
    open = false;
    const deck = deckNow();
    card = to || A.nextCard(deck, getState().c, Date.now(), turn);
    if (!card) return onDone({ done, deck });
    draw(deck);
    el.querySelector('.card-front')?.focus();
  }
  function show() { open = true; draw(deckNow()); el.querySelector('.rate.good')?.focus(); }

  function draw(deck) {
    const now = Date.now(), state = getState().c[card.id];
    const n = A.counts(deck);
    left = n.fresh + n.learning + n.review;
    const kind = !state?.s || state.s === 'new' ? 'new' : state.s === 'review' ? 'due' : 'learn';
    const total = (cls, value, label) => h('span', { class: `${cls}${cls === kind ? ' on' : ''}` }, value, h('span', { class: 'unseen' }, ` ${label}`));
    const button = (rating, cls, label) => h('button', { class: `rate ${cls}`, onclick: () => rate(rating) }, h('span', {}, A.waitText(state, rating, now)), h('strong', {}, label));
    put(el, runHead(back, title, done, done + left),
      h('div', { class: `card${open ? ' open' : ''}` }, h('h1', { class: 'card-front', tabindex: '-1' }, card.f), h('div', { 'aria-live': 'polite' }, open && h('p', { class: 'card-back' }, card.b))),
      h('p', { class: 'totals' }, total('new', n.fresh, 'new'), total('learn', n.learning, 'learning'), total('due', n.review, 'due')),
      open ? h('div', { class: 'rates' }, button(A.AGAIN, 'again', 'Again'), button(A.HARD, 'hard', 'Hard'), button(A.GOOD, 'good', 'Good'), button(A.EASY, 'easy', 'Easy'))
        : h('button', { class: 'button big wide', onclick: show }, 'Show answer'),
      undo && h('button', { class: 'text-button undo', onclick: takeBack }, 'Undo last card'),
      open && tip('rating', 'Again: you forgot. Hard: only just. Good: you remembered. Easy: instant. The time above each button is when you\'ll see it next.'));
  }
  move();
  return keys((e) => {
    if (!card) return;
    const press = e.key === ' ' || e.key === 'Enter';
    if (e.key.toLowerCase() === 'z') takeBack();
    else if (!open && press && e.target.tagName !== 'BUTTON' && e.target.tagName !== 'A') { e.preventDefault(); show(); }
    else if (open && /^[1-4]$/.test(e.key)) rate(Number(e.key));
  });
}

function study(course, kind, id) {
  const deck = deckFor(course, kind, id);
  if (!deck) return missing();
  if (!deck.cards().length) return empty(deck.title, 'There are no cards in here yet.', deck.back, 'Go back');
  const el = h('div', { class: 'narrow' });
  let off = () => {};
  function start() {
    off();
    off = () => {};
    let finished = false;
    const before = today().n || 0;
    const limit = deck.daily ? () => newLeft : () => Math.max(0, perDay() - Math.max(0, (today().n || 0) - before));
    const stop = studyRun(el, { title: deck.title, cards: deck.cards(), back: deck.back, limit, onDone: (r) => { finished = true; end(r); } });
    if (finished) stop(); else off = stop;
  }
  const more = (left) => left.held.slice(0, 20);
  function end({ done, deck: left }) {
    off();
    const { c } = getState();
    const now = Date.now(), waits = left.learning.map((x) => c[x.id].due);
    const days = left.later.map((x) => c[x.id].due - A.dayNumber(now));
    const next = waits.length ? `The next one is ready in ${plural(Math.max(1, Math.ceil((Math.min(...waits) - now) / 60000)), 'minute')}.`
      : days.length ? `The next one comes back ${Math.min(...days) === 1 ? 'tomorrow' : `in ${Math.min(...days)} days`}.` : '';
    put(el, h('div', { class: 'finish' }, mascot('proud'),
      pageHead('Deck finished for now', `${done ? `You went through ${plural(done, 'card')}. ` : ''}${next}`),
      left.held.length > 0 && h('p', { class: 'hint' }, `${deck.daily ? 'That\'s today\'s new cards done. ' : ''}${tally(left.held.length)} more ${left.held.length === 1 ? 'is' : 'are'} waiting if you want them.`),
      h('div', { class: 'actions' }, deck.quiz && !left.held.length ? [link(deck.quiz, 'Take the quiz', 'button'), link(deck.back, 'Done', 'button quiet')] : link(deck.back, 'Done', 'button'),
        left.held.length > 0 && h('button', { class: 'button quiet', onclick: () => { if (deck.daily) save(letIn(more(left))); start(); } }, `Learn ${more(left).length} more`))));
    scrollTo(0, 0);
    el.querySelector('h1').focus();
    if (done) celebrate();
  }
  start();
  return { el, title: deck.title, leave: () => off() };
}

/* Cards the student makes */

function myCards(course) {
  const el = h('div', { class: 'narrow' });
  const list = h('ul', { class: 'review' });
  const said = h('p', { class: 'form-message', role: 'status' });
  const front = h('textarea', { id: 'front', rows: 2, maxlength: 1000, required: true });
  const back = h('textarea', { id: 'back', rows: 3, maxlength: 3000, required: true });
  const submit = h('button', { class: 'button', type: 'submit' }, 'Add card');
  let editing = null;
  const form = h('form', { class: 'sheet form', onsubmit: (e) => {
    e.preventDefault();
    const f = front.value.trim(), b = back.value.trim();
    if (!f || !b) { said.textContent = 'Fill in both sides first.'; return; }
    const now = Date.now();
    save({ mine: { [editing || `my-${now.toString(36)}`]: { f, b, place: placeOf(course), at: now } } });
    said.textContent = editing ? 'Card changed' : 'Card added';
    editing = null; submit.textContent = 'Add card';
    form.reset(); front.focus();
  } }, h('label', { for: 'front' }, 'Front'), front, h('label', { for: 'back' }, 'Back'), back, h('div', { class: 'actions' }, submit, said));
  function draw() {
    const mine = ownCards(course).reverse();
    put(list, mine.map((c) => h('li', {}, h('p', { class: 'review-a' }, c.f), h('p', {}, c.b),
      h('div', { class: 'small-actions' },
        h('button', { class: 'text-button', 'aria-label': `Edit ${c.f}`, onclick: () => { editing = c.id; front.value = c.f; back.value = c.b; submit.textContent = 'Save card'; front.focus(); } }, 'Edit'),
        h('button', { class: 'text-button', 'aria-label': `Delete ${c.f}`, onclick: () => { if (editing === c.id) { editing = null; submit.textContent = 'Add card'; form.reset(); } save({ mine: { [c.id]: { del: true, at: Date.now() } } }); said.textContent = 'Card deleted'; } }, 'Delete')))));
  }
  draw();
  el.append(link('#/cards', 'All decks', 'back'), pageHead('Make your own', 'Keep each card to one small fact. Your own words stick best.'), form, list);
  return { el, title: 'Make your own', onData: draw };
}

/* Sending cards to Anki */

function exportPage(course) {
  const said = h('p', { class: 'form-message', role: 'status' });
  const top = `Thirty-two::Year ${course.year} Semester ${course.semester}`;
  const tidy = (name) => name.replaceAll('::', ' ');
  // Anki shows new cards in the order they're packed.
  const packed = () => [
    ...keyFirst(allLectures(course.modules).flatMap(({ lecture, topic, module }) => lecture.cards.map((c) => ({ ...c, deck: [top, ...[module, topic, lecture].map((x) => tidy(x.name))].join('::'), tag: `year${course.year}-semester${course.semester}` })))),
    ...ownCards(course).map((c) => ({ ...c, deck: `${top}::My cards`, tag: 'my-cards' }))];
  const total = packed().length;
  const button = h('button', { class: 'button big', onclick: async () => {
    button.disabled = true;
    said.textContent = 'Making your deck';
    try {
      const { makeDeckFile } = await import('../apkg.js');
      download(await makeDeckFile(packed()), `Thirty-two Year ${course.year} Semester ${course.semester}.apkg`, 'application/octet-stream');
      said.textContent = 'Downloaded. Now open the file.';
    } catch (e) { console.warn(e); said.textContent = 'The deck couldn\'t be made. Check your connection and try again.'; }
    button.disabled = false;
  } }, `Download ${plural(total, 'card')} for Anki`);
  return { title: 'Take them to Anki', el: h('div', { class: 'narrow' }, link('#/cards', 'All decks', 'back'),
    pageHead('Take them to Anki', 'Get every card here as a normal Anki deck, sorted by topic and lecture, with key cards first.'),
    h('div', { class: 'actions' }, button, said),
    h('ol', { class: 'steps sheet' },
      h('li', {}, h('strong', {}, 'Get Anki. '), 'It\'s free on computers from ', h('a', { href: 'https://apps.ankiweb.net', target: '_blank', rel: 'noopener' }, 'apps.ankiweb.net'), '.'),
      h('li', {}, h('strong', {}, 'Open the file you downloaded. '), 'Double-click it, or choose File, then Import, in Anki.'),
      h('li', {}, h('strong', {}, 'Press Import. '), 'The cards appear under "Thirty-two".')),
    h('p', { class: 'hint' }, 'On a phone or tablet, open the file with the Anki app instead. Download again when there are new cards: Anki adds them and keeps your progress there.')) };
}
