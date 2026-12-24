// The labelling diagram: a tooth cut in half, with one part marked at a time.
import { s } from './dom.js';
import { shuffle } from './logic.js';
import { mouthPicture } from './chart.js';

const PARTS = [
  { name: 'Enamel', at: [118, 92], pin: [34, 60], why: 'Enamel is the hard outer layer of the crown.' },
  { name: 'Dentine', at: [136, 134], pin: [34, 122], why: 'Dentine makes up most of the tooth, under the enamel and cementum.' },
  { name: 'Pulp', at: [160, 170], pin: [286, 104], why: 'The pulp sits in the middle and holds the nerves and blood vessels.' },
  { name: 'Gingiva', at: [222, 176], pin: [286, 162], why: 'The gingiva is the soft tissue around the neck of the tooth.' },
  { name: 'Cementum', at: [133.5, 262], pin: [34, 240], why: 'Cementum is the thin layer that covers the root.' },
  { name: 'Periodontal ligament', at: [188.5, 284], pin: [286, 262], why: 'The periodontal ligament fills the gap between the root and the bone.' },
  { name: 'Alveolar bone', at: [226, 330], pin: [286, 336], why: 'Alveolar bone forms the socket that holds the root.' },
];

export function toothDiagram(marked) {
  const part = PARTS[marked];
  return s('svg', { viewBox: '0 0 320 400', class: 'diagram', role: 'img', 'aria-label': 'A tooth cut in half from top to bottom, with one part marked' },
    s('path', { class: 'd-bone', d: 'M58 214Q90 202 116 214C120 300 136 372 160 374C184 372 200 300 204 214Q230 202 262 214V392H58Z' }),
    s('path', { class: 'd-ligament', d: 'M113 196C118 300 134 372 160 374C186 372 202 300 207 196Z' }),
    s('path', { class: 'd-gingiva', d: 'M58 214C58 186 82 172 108 160Q114 184 116 214Q90 202 58 214ZM262 214C262 186 238 172 212 160Q206 184 204 214Q230 202 262 214Z' }),
    s('path', { class: 'd-cementum', d: 'M112 168C119 280 138 362 160 364C182 362 201 280 208 168Z' }),
    s('path', { class: 'd-dentine', d: 'M116 160C124 280 142 354 160 356C178 354 196 280 204 160C212 130 206 96 196 78Q178 92 160 84Q142 92 124 78C114 96 108 130 116 160Z' }),
    s('path', { class: 'd-enamel', d: 'M112 168C98 132 98 84 116 54Q128 38 144 54Q160 66 176 54Q192 38 204 54C222 84 222 132 208 168C211 134 206 100 194 82Q178 96 160 88Q142 96 126 82C114 100 109 134 112 168Z' }),
    s('path', { class: 'd-pulp', d: 'M146 134Q142 116 150 122Q160 130 170 122Q178 116 174 134C176 176 168 200 165 344Q160 352 155 344C152 200 144 176 146 134Z' }),
    s('line', { class: 'd-lead', x1: part.pin[0], y1: part.pin[1], x2: part.at[0], y2: part.at[1] }),
    s('circle', { class: 'd-dot', cx: part.at[0], cy: part.at[1], r: 4 }),
    s('circle', { class: 'd-pin', cx: part.pin[0], cy: part.pin[1], r: 15 }),
    s('text', { class: 'd-pin-text', x: part.pin[0], y: part.pin[1] + 6, 'text-anchor': 'middle' }, '?'));
}

const TEETH = ['central incisor', 'second incisor', 'canine', 'first premolar', 'second premolar', 'first molar', 'second molar', 'third molar'];
const FDI = { UR: 1, UL: 2, LL: 3, LR: 4 };

// Name that tooth: half in Palmer (UR1), half in FDI (11). The wrong answers are the easy mix-ups: the other side, the other jaw, the tooth next door.
export function toothQuestions(count = 10) {
  const all = Object.keys(FDI).flatMap((side) => TEETH.map((name, i) => ({ side, name, n: i + 1 })));
  return shuffle(all).slice(0, count).map(({ side, name, n }, i) => {
    const palmer = i % 2 === 0, write = (q, x) => (palmer ? `${q}${x}` : `${FDI[q]}${x}`);
    const next = n === 8 ? 7 : n === 1 ? 2 : n + (i % 4 < 2 ? 1 : -1), others = Object.keys(FDI).filter((q) => q !== side);
    const upper = side[0] === 'U', right = side[1] === 'R';
    return { id: `tooth-${side}${n}`, l: 'exam-chart', q: `What is this tooth in ${palmer ? 'Palmer' : 'FDI'} notation?`, a: write(side, n),
      x: [...others.map((q) => write(q, n)), write(side, next)],
      why: `It's the ${upper ? 'upper' : 'lower'} ${right ? 'right' : 'left'} ${name}, number ${n} from the midline: ${side}${n} in Palmer, ${FDI[side]}${n} in FDI.`,
      figure: () => mouthPicture({ upper, right, number: n }) };
  });
}

export function labelQuestions() {
  return shuffle(PARTS.map((part, i) => ({
    id: `label-${i}`, q: 'Which part of the tooth is marked?', a: part.name, why: part.why, figure: () => toothDiagram(i),
    x: shuffle(PARTS.filter((p) => p !== part).map((p) => p.name)).slice(0, 4),
  })));
}
