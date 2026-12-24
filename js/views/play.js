// The games: put steps in order, fill in a table, and match pairs. What they ask comes from js/games.js.
import { h, plural, put } from '../dom.js';
import { mascot } from '../mascot.js';
import { celebrate } from '../confetti.js';
import * as L from '../logic.js';
import { SETS, alike, belongs, blanksIn, mixUp, pairsIn } from '../games.js';
import { slug } from '../notes.js';
import { getState } from '../store.js';
import { dumpPage } from './dump.js';
import { bare, empty, findLecture, lectureSelect, link, missing, pageHead, played, rich, runHead } from './ui.js';

const ROUND = 5; // Lists or tables in one go.
const GAMES = {
  steps: { name: 'Put it in order', short: 'Sort out the mixed-up steps', how: 'The steps are mixed up. Tap them in the order they happen.', play: sortSteps },
  table: { name: 'Fill in the table', short: 'Some boxes have gone empty', how: 'Some boxes in a table are empty. Tap the words that belong in the pink one.', play: fillTable },
  pairs: { name: 'Matching pairs', short: 'Find what goes together', how: 'Tap something on the left, then tap what goes with it on the right.', play: matchPairs },
};
const DUMP = { name: 'Brain dump', short: 'Write all you know, then check', how: 'Pick a lecture and write down everything you remember. Then see what you missed.' };
const ALL = { ...GAMES, dump: DUMP };

export const gameTiles = () => Object.entries(ALL).map(([id, x]) => link(`#/play/${id}`, [h('strong', {}, x.name), h('span', {}, x.short)], 'choice'));
// The games that one lecture has something for.
export const gameLinks = (lecture) => Object.entries(ALL).filter(([id]) => id === 'dump' || SETS[id](lecture).length).map(([id, x]) => link(`#/play/${id}/${lecture.id}`, x.name, 'chip'));

export function playPage(course, game = '', id = '') {
  if (!Object.hasOwn(ALL, game)) return missing();
  if (!id) return startPage(course, game);
  return game === 'dump' ? dumpPage(course, id) : round(course, game, id);
}

// The lecture they marked as read last, which is the best one to test.
function lastRead(course) {
  const { conf } = getState();
  return L.allLectures(course.modules).map((x) => x.lecture.id).filter((id) => conf[id]?.read).sort((a, b) => conf[b].at - conf[a].at)[0];
}

function startPage(course, game) {
  const { name, how } = ALL[game], dump = game === 'dump';
  const which = lectureSelect(course, { id: 'which', value: dump ? lastRead(course) : '', first: dump ? 'Choose a lecture' : 'A mix of lectures', required: dump, only: (x) => dump || SETS[game](x).length > 0 });
  const el = h('div', { class: 'narrow' }, link('#/questions', 'All questions', 'back'), pageHead(name, how),
    h('form', { class: 'sheet start-game', onsubmit: (e) => { e.preventDefault(); location.hash = `#/play/${game}/${which.value || 'mix'}`; } },
      h('div', { class: 'field' }, h('label', { for: 'which' }, 'Which lecture?'), which), h('button', { class: 'button big' }, 'Start')));
  return { el, title: name };
}

// From the lectures they've started. Before that, from everywhere.
function mix(course, game) {
  const all = L.allLectures(course.modules).map((x) => x.lecture), sets = (list) => list.flatMap(SETS[game]);
  const going = sets(all.filter((x) => L.started(x, getState())));
  return going.length >= ROUND ? going : sets(all);
}

function round(course, game, id) {
  const { name, play } = GAMES[game], hit = findLecture(course, id);
  if (!hit && id !== 'mix') return missing();
  const back = hit ? `#/notes/${id}` : '#/questions', sets = hit ? SETS[game](hit.lecture) : mix(course, game);
  if (!sets.length) return empty(name, 'This lecture has nothing for this game.', back, 'Go back');
  const colours = new Map(L.allLectures(course.modules).map(({ lecture, module }) => [lecture.id, module.colour]));
  const el = h('div', { class: 'narrow' });
  let items = [], at = 0, slipped = [];

  function start() { items = L.questionSet(sets, getState(), ROUND); at = 0; slipped = []; show(); }
  function show() {
    const item = items[at], head = runHead(back, `${name}, ${at + 1} of ${items.length}`, at, items.length), end = h('div', { 'aria-live': 'polite' });
    put(el, head, h('p', { class: 'key hint', 'data-colour': colours.get(item.lecture.id) }, item.lecture.name), h('h1', { class: 'stem', tabindex: '-1' }, titled(item)),
      play(item, (slips) => {
        played(item.id, !slips);
        if (slips) slipped.push(item);
        head.querySelector('progress').value = at + 1;
        put(end, h('div', { class: `feedback ${slips ? 'wrong' : 'right'}` }, mascot(slips ? 'happy' : 'proud'),
          h('p', { class: 'feedback-head' }, slips ? `Done, with ${plural(slips, 'mistake')}` : 'No mistakes at all!'),
          h('button', { class: 'button', onclick: next }, at + 1 < items.length ? 'Next' : 'Finish')));
        end.querySelector('.button').focus();
      }), end);
  }
  function next() {
    at++;
    if (at < items.length) show(); else finish();
    scrollTo(0, 0);
    el.querySelector('h1').focus({ preventScroll: true });
  }
  function finish() {
    const n = items.length;
    put(el, h('div', { class: 'finish' }, mascot(slipped.length ? 'happy' : 'proud'),
      pageHead(slipped.length ? `${n - slipped.length} of ${n} right first time` : 'All right first time!', slipped.length ? 'Here\'s what to go over.' : 'You know these well.'),
      slipped.length > 0 && h('ul', { class: 'review' }, slipped.map((x) => h('li', {}, h('p', { class: 'review-a' }, titled(x)), h('p', { class: 'go-over' }, link(`#/notes/${x.lecture.id}/${slug(x.title)}`, `Go over it: ${x.lecture.name}`))))),
      h('div', { class: 'actions' }, h('button', { class: 'button', onclick: () => { start(); el.querySelector('h1').focus(); } }, 'Play again'), link(back, 'Done', 'button quiet'))));
    if (!slipped.length) celebrate();
  }
  start();
  return { el, title: name };
}
// Some headings start with a number, which means nothing away from their page.
const titled = (item) => item.title.replace(/^\d+\. /, '');
const focusOn = (el, what) => el.querySelector(what)?.focus({ preventScroll: true });

/* Each game gets one set and calls done(slips) at the end. */

function sortSteps({ steps }, done) {
  const left = mixUp(steps), sorted = h('ol', { class: 'steps sorted' }), ask = h('p', { class: 'ask', role: 'status' }, 'What comes first?');
  let slips = 0, at = 0;
  const place = (step) => { sorted.append(h('li', {}, rich(step))); at++; };
  const list = h('div', { class: 'options' }, left.map((step) => {
    const button = h('button', { class: 'option', onclick: () => {
      if (step !== steps[at]) { slips++; button.classList.add('wrong'); button.disabled = true; ask.textContent = 'Not that one yet. Try another.'; focusOn(list, ':enabled'); return; }
      place(step);
      button.remove();
      list.querySelectorAll('.wrong').forEach((x) => { x.classList.remove('wrong'); x.disabled = false; });
      if (list.children.length > 1) { ask.textContent = 'What comes next?'; focusOn(list, 'button'); return; }
      place(steps[at]); // Only one is left, so there's nothing to choose.
      ask.remove(); list.remove();
      done(slips);
    } }, h('span', {}, rich(step)));
    return button;
  }));
  return h('div', { class: 'game' }, sorted, ask, list);
}

function fillTable(set, done) {
  const { head, rows, lists } = set, blanks = blanksIn(set), words = L.shuffle(blanks.map(({ text, c }) => ({ text, c })));
  const box = h('div', { class: 'sheet game' }), said = h('p', { class: 'unseen', role: 'status' });
  let now = blanks[0], slips = 0, last = null, tried = [];
  const choose = (blank) => { now = blank; tried = []; };
  function pick(word) {
    if (!belongs(set, word, now)) { slips++; tried.push(word); draw('Not that one. Try another.'); return; }
    now.filled = word.text;
    last = now;
    words.splice(words.indexOf(word), 1);
    choose(blanks.find((x, i) => !x.filled && i > blanks.indexOf(now)) || blanks.find((x) => !x.filled));
    if (now && words.length === 1) { now.filled = words.pop().text; last = now; now = null; } // Only one is left, so there's nothing to choose.
    draw(now ? 'Yes. What goes in the pink box?' : '');
    if (!now) done(slips);
  }
  // What to pick from sits right under the empty box, so nobody has to scroll for it.
  const picks = (text) => h('div', { class: 'picks' }, h('p', { class: 'ask' }, text), h('div', { class: 'words' },
    words.filter((x, i) => words.findIndex((y) => alike(x.text, y.text)) === i).map((x) => { const no = tried.some((y) => alike(x.text, y.text)); return h('button', { class: `word${no ? ' wrong' : ''}`, disabled: no, onclick: () => pick(x) }, rich(x.text)); })));
  const name = (r, c) => bare(lists ? head[c] : `${head[c]}, ${rows[r][0]}`);
  function cell(r, c) {
    const blank = blanks.find((x) => x.r === r && x.c === c);
    if (!blank) return h('span', {}, rows[r][c].trim() ? rich(rows[r][c]) : '–');
    if (blank.filled) return h('span', { class: `filled${blank === last ? ' fresh' : ''}` }, rich(blank.filled));
    return h('button', { class: 'gap', 'aria-pressed': String(blank === now), 'aria-label': `Empty box: ${name(r, c)}`, onclick: () => { choose(blank); draw(); } }, '?');
  }
  function draw(text = 'What goes in the pink box?') {
    said.textContent = text;
    put(box, lists
      ? h('div', { class: 'side-lists' }, head.map((title, c) => h('div', {}, h('h2', {}, rich(title)), h('ul', { class: 'points' }, rows.map((row, r) => row[c].trim() && [h('li', {}, cell(r, c)), now?.r === r && now.c === c && h('li', { class: 'picks-row' }, picks(text))])))))
      : h('div', { class: `table-box${head.length > 2 ? ' wide' : ''}` }, h('table', {}, h('thead', {}, h('tr', {}, head.map((x) => h('th', { scope: 'col' }, rich(x))))),
        h('tbody', {}, rows.map((row, r) => [h('tr', {}, h('th', { scope: 'row' }, h('span', {}, rich(row[0]))), row.slice(1).map((x, i) => h('td', { 'data-label': bare(head[i + 1]), class: x.trim() ? undefined : 'empty' }, cell(r, i + 1)))),
          now?.r === r && h('tr', { class: 'picks-row' }, h('td', { colspan: head.length }, picks(text)))])))));
    if (box.isConnected) focusOn(box, '.word:enabled');
  }
  draw();
  return h('div', {}, said, box);
}

function matchPairs(set, done) {
  const { heads, pairs } = pairsIn(set), sides = [pairs.map((_, i) => i), L.shuffle(pairs.map((_, i) => i))];
  const found = h('ul', { class: 'found-pairs' }), ask = h('p', { class: 'ask', role: 'status' }, 'Tap one on each side.'), board = h('div', { class: 'pairs' });
  const chosen = [null, null];
  let slips = 0, wrong = null;
  const match = (i, j) => alike(pairs[i][1], pairs[j][1]);
  function join(i, j) {
    found.append(h('li', {}, h('strong', {}, rich(pairs[i][0])), h('span', {}, rich(pairs[i][1]))));
    sides[0] = sides[0].filter((x) => x !== i);
    sides[1] = sides[1].filter((x) => x !== j);
    chosen.fill(null);
  }
  function tap(side, i) {
    const other = chosen[1 - side];
    wrong = null;
    if (other === null) { chosen[side] = chosen[side] === i ? null : i; ask.textContent = chosen[side] === null ? 'Tap one on each side.' : 'Now tap what goes with it.'; return draw(side, i); }
    const [a, b] = side ? [other, i] : [i, other];
    if (!match(a, b)) { slips++; wrong = [side, i]; ask.textContent = 'Not a pair. Try another.'; return draw(side, i); }
    join(a, b);
    if (sides[0].length === 1) join(sides[0][0], sides[1][0]);
    if (sides[0].length) { ask.textContent = 'That\'s a pair! Find the next one.'; draw(0, sides[0][0]); return; }
    ask.remove(); board.remove();
    done(slips);
  }
  function draw(side, i) {
    // The headings are a row of their own, so both sides start level.
    put(board, heads.some(Boolean) && heads.map((x) => h('p', { class: 'hint', 'aria-hidden': 'true' }, rich(x))), sides.map((list, s) => h('div', { role: 'group', 'aria-label': bare(heads[s]) || ['Left', 'Right'][s] }, list.map((x) => {
      const no = wrong && wrong[0] === s && wrong[1] === x;
      return h('button', { class: `option${no ? ' wrong' : chosen[s] === x ? ' chosen' : ''}`, 'aria-pressed': String(chosen[s] === x), 'data-at': `${s}-${x}`, onclick: () => tap(s, x) }, h('span', {}, rich(pairs[x][s])));
    }))));
    if (side !== undefined) focusOn(board, `[data-at="${side}-${i}"]`);
  }
  draw();
  return h('div', { class: 'game' }, found, ask, board);
}
