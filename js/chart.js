// The dental chart: one tooth per topic, seen from the biting side.
import { h, s, plural } from './dom.js';
import * as L from './logic.js';
import { face, bug } from './mascot.js';

const W = 360, H = 262, CX = 180, RX = 146, RY = 212;

// Half an arch from the midline outwards: width along the arch, depth across it, shape.
const HALF = [
  [30, 25, 'incisor'], [27, 24, 'incisor'], [30, 30, 'canine'],
  [30, 33, 'premolar'], [30, 33, 'premolar'],
  [41, 40, 'molar'], [39, 39, 'molar'], [36, 36, 'molar'],
];
// Up to 16 topics sit on an arch as real teeth do. Fewer leave gaps at the back; more add molars.
function teethFor(n) {
  const half = (count) => Array.from({ length: count }, (_, i) => HALF[i] || HALF[7]);
  return half(Math.floor(n / 2)).reverse().concat(half(Math.ceil(n / 2)));
}
const FULL = teethFor(16).reduce((sum, t) => sum + t[0], 0);

function shape(kind, w, d) {
  const x = w / 2, y = d / 2;
  if (kind === 'incisor') return `M${-x} ${-y * 0.5}Q${-x} ${-y} ${-x * 0.6} ${-y}L${x * 0.6} ${-y}Q${x} ${-y} ${x} ${-y * 0.5}Q${x * 0.8} ${y} 0 ${y}Q${-x * 0.8} ${y} ${-x} ${-y * 0.5}Z`;
  if (kind === 'canine') return `M0 ${-y}Q${x} ${-y * 0.8} ${x} 0Q${x * 0.8} ${y} 0 ${y}Q${-x * 0.8} ${y} ${-x} 0Q${-x} ${-y * 0.8} 0 ${-y}Z`;
  if (kind === 'premolar') return `M0 ${-y}C${x * 1.15} ${-y} ${x * 1.15} ${y} 0 ${y}C${-x * 1.15} ${y} ${-x * 1.15} ${-y} 0 ${-y}Z`;
  return `M${-x * 0.45} ${-y}Q0 ${-y * 0.84} ${x * 0.45} ${-y}Q${x} ${-y} ${x} ${-y * 0.4}Q${x * 0.88} 0 ${x} ${y * 0.4}Q${x} ${y} ${x * 0.45} ${y}Q0 ${y * 0.84} ${-x * 0.45} ${y}Q${-x} ${y} ${-x} ${y * 0.4}Q${-x * 0.88} 0 ${-x} ${-y * 0.4}Q${-x} ${-y} ${-x * 0.45} ${-y}Z`;
}

function groove(kind, w, d) {
  if (kind === 'molar') return `M${-w * 0.26} 0H${w * 0.26}M0 ${-d * 0.24}V${d * 0.24}`;
  if (kind === 'premolar') return `M${-w * 0.2} 0H${w * 0.2}`;
  return '';
}

// Places the teeth along the upper arch so they sit side by side.
function placesFor(n) {
  const teeth = teethFor(n);
  const points = [];
  for (let i = 0; i <= 1200; i++) {
    const a = Math.PI - (Math.PI * i) / 1200;
    const x = CX + RX * Math.cos(a), y = 238 - RY * Math.sin(a);
    const prev = points.at(-1);
    points.push({ x, y, a, len: prev ? prev.len + Math.hypot(x - prev.x, y - prev.y) : 0 });
  }
  const total = teeth.reduce((sum, t) => sum + t[0], 0);
  const scale = points.at(-1).len / Math.max(total, FULL);
  let along = (points.at(-1).len / scale - total) / 2;
  return teeth.map(([w, d, kind]) => {
    const mid = (along + w / 2) * scale;
    along += w;
    const p = points.find((pt) => pt.len >= mid);
    const nx = Math.cos(p.a) / RX, ny = -Math.sin(p.a) / RY;
    // Local "up" points out of the mouth.
    const turn = (Math.atan2(ny, nx) * 180) / Math.PI + 90;
    return { x: p.x, y: p.y, turn, w: w * scale * 0.93, d, kind };
  });
}

// A whole mouth with one permanent tooth marked, seen as the dentist sees it: the patient's right is on the left.
export function mouthPicture({ upper, right, number }) {
  const at = right ? 8 - number : 7 + number, gap = 12;
  const half = (lower) => s('g', { transform: lower ? `translate(0 ${H + gap})` : undefined }, gums(lower), placesFor(16).map((p, i) => {
    const marked = lower !== upper && i === at, turn = lower ? 180 - p.turn : p.turn, d = shape(p.kind, p.w, p.d);
    return s('g', { transform: `translate(${p.x.toFixed(1)} ${(lower ? H - p.y : p.y).toFixed(1)}) rotate(${turn.toFixed(1)})` },
      s('path', { class: marked ? 'pick-tooth marked' : 'pick-tooth', d }), !marked && s('path', { class: 'tooth-groove', d: groove(p.kind, p.w, p.d) }),
      marked && s('text', { class: 'pick-mark', transform: `rotate(${(-turn).toFixed(1)})`, y: 7, 'text-anchor': 'middle' }, '?'));
  }));
  const say = (x, y, text) => s('text', { class: 'pick-side', x, y, 'text-anchor': 'middle' }, text);
  return s('svg', { viewBox: `-14 -6 ${W + 28} ${2 * H + gap + 26}`, class: 'mouth-picture', role: 'img', 'aria-label': `All 32 teeth. The marked one is ${upper ? 'upper' : 'lower'}, on the patient's ${right ? 'right' : 'left'}, number ${number} from the middle.` },
    half(false), half(true), say(CX, 120, 'Upper'), say(CX, 2 * H + gap - 108, 'Lower'), say(CX - 62, H + 11, 'Patient\'s right'), say(CX + 62, H + 11, 'Patient\'s left'));
}

// How a topic or lecture is going, in a few words.
export function toothStatus(x, state) {
  const wrong = L.mistakes(x, state).length, level = L.level(x, state);
  if (wrong) return `${plural(wrong, 'mistake')} to fix`;
  if (!L.started(x, state)) return 'Not started';
  if (L.learned(x, state)) return 'Learned';
  return level ? `${Math.max(1, Math.round(level * 100))}% learned` : x.lectures ? 'Started' : 'Read';
}

let clipCount = 0;
let greeted = false; // The teeth come in one by one on the first look only.

function gums(lower) {
  const y = lower ? H - 238 : 238;
  return s('path', { class: 'gums', d: `M${CX - RX} ${y}A${RX} ${RY} 0 0 ${lower ? 0 : 1} ${CX + RX} ${y}` });
}

function arch(entries, lower, state, onPick, selected) {
  const places = placesFor(entries.length);
  const teeth = entries.map(({ topic, module }, i) => {
    const p = places[i];
    const y = lower ? H - p.y : p.y;
    const turn = lower ? 180 - p.turn : p.turn;
    const path = shape(p.kind, p.w, p.d);
    const level = L.level(topic, state);
    const clip = `tooth-${clipCount++}`;
    const missed = L.mistakes(topic, state).length > 0;
    const clean = L.learned(topic, state);
    return s('g', {
      class: 'tooth', transform: `translate(${p.x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`,
      'data-colour': module.colour, 'data-topic': topic.id, role: 'button',
      'aria-pressed': String(selected === topic.id), 'aria-label': `${topic.name}. ${toothStatus(topic, state)}.`,
      tabindex: '-1',
      onclick: () => onPick(topic.id),
      onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(topic.id); }
        const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
        if (step) {
          e.preventDefault();
          const all = [...e.currentTarget.parentNode.querySelectorAll('.tooth')];
          const next = all[(i + step + all.length) % all.length];
          all.forEach((t) => t.setAttribute('tabindex', t === next ? '0' : '-1'));
          next.focus();
        }
      },
    },
      s('g', { class: 'tooth-in', style: `--i:${i}` },
      s('clipPath', { id: clip }, s('path', { d: path })),
      s('path', { class: 'tooth-base', d: path }),
      s('g', { 'clip-path': `url(#${clip})` },
        s('rect', { class: 'tooth-fill', x: -p.w / 2, y: p.d / 2 - p.d * level, width: p.w, height: p.d * level })),
      !clean && !missed && s('path', { class: 'tooth-groove', d: groove(p.kind, p.w, p.d) }),
      s('path', { class: 'tooth-line', d: path }),
      // Faces and bugs stay the right way up however the tooth is turned.
      (clean || missed) && s('g', { transform: `rotate(${(-turn).toFixed(1)}) scale(${Math.min(p.w, p.d) / 34})` }, missed ? bug() : face())));
  });
  const active = Math.max(0, entries.findIndex((e) => e.topic.id === selected));
  teeth[active]?.setAttribute('tabindex', '0');
  return s('svg', { viewBox: `-14 ${lower ? -14 : -6} ${W + 28} ${H + 20}`, role: 'group', 'aria-label': lower ? 'Lower teeth' : 'Upper teeth' }, gums(lower), teeth);
}

export function mouthChart({ course, state, onOpen }) {
  const list = (modules) => modules.flatMap((module) => module.topics.map((topic) => ({ topic, module })));
  const upper = list(course.upper), lower = list(course.lower);
  const root = h('div', { class: `mouth${greeted ? '' : ' arriving'}` });
  greeted = true;
  let selected = null;

  const learned = (list) => list.filter((e) => L.learned(e.topic, state)).length;

  function centre(entries, isLower) {
    const hit = entries.find((e) => e.topic.id === selected);
    if (hit) {
      return h('div', { class: 'mouth-centre', 'data-colour': hit.module.colour },
        h('p', { class: 'mouth-topic' }, hit.topic.name),
        h('p', { class: 'mouth-status' }, toothStatus(hit.topic, state)),
        h('button', { class: 'button small', onclick: () => onOpen(hit.topic.id) }, 'Open topic'));
    }
    return h('div', { class: 'mouth-centre' },
      h('div', { class: 'keys' }, (isLower ? course.lower : course.upper).map((m) => h('p', { class: 'key', 'data-colour': m.colour }, m.name))),
      h('p', { class: 'mouth-status' }, `${learned(entries)} of ${entries.length} learned`));
  }

  function draw(focus) {
    root.replaceChildren(...[[upper, false], [lower, true]].filter(([entries]) => entries.length).map(([entries, isLower]) =>
      h('div', { class: `arch ${isLower ? 'lower' : 'upper'}` }, arch(entries, isLower, state, pick, selected), centre(entries, isLower))));
    if (focus) root.querySelector(`[data-topic="${selected}"]`)?.focus();
  }
  function pick(id) { root.classList.remove('arriving'); selected = selected === id ? null : id; draw(selected !== null); }
  draw(false);
  return root;
}
