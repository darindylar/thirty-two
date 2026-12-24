// The tooth character, the small faces on learned teeth, and the sugar bug that marks a mistake.
import { s } from './dom.js';

const BODY = 'M60 14C46 4 16 6 13 36C11 56 21 66 24 84C27 102 31 116 40 116C51 116 48 88 60 88C72 88 69 116 80 116C89 116 93 102 96 84C99 66 109 56 107 36C104 6 74 4 60 14Z';
const MOUTHS = {
  happy: 'M49 55Q60 67 71 55', proud: 'M47 53Q60 74 73 53Z', oops: 'M52 61Q60 54 68 61', sleepy: 'M54 58Q60 62 66 58',
};

// Tap the tooth and it hops.
export function hop(e) {
  const body = (e.currentTarget || e).querySelector('.m-body');
  body.classList.remove('hopping');
  body.getBoundingClientRect(); // Starts the hop again if it's already hopping.
  body.classList.add('hopping');
}

// Something for the tooth to wear, chosen in Settings.
const petal = (turn) => s('ellipse', { class: 'w-pink', cx: 0, cy: -7.5, rx: 5, ry: 6.5, transform: `rotate(${turn})` });
const WEAR = {
  bow: () => s('g', { class: 'm-wear', transform: 'translate(88 9) rotate(18)' },
    s('path', { class: 'w-pink', d: 'M0 0C-7 -13 -23 -13 -21 0C-23 13 -7 13 0 0Z' }), s('path', { class: 'w-pink', d: 'M0 0C7 -13 23 -13 21 0C23 13 7 13 0 0Z' }), s('circle', { class: 'w-pink', r: 5 })),
  flower: () => s('g', { class: 'm-wear', transform: 'translate(89 13) scale(1.2)' }, [0, 72, 144, 216, 288].map(petal), s('circle', { class: 'w-gold', r: 5 })),
  crown: () => s('g', { class: 'm-wear', transform: 'translate(60 9)' }, s('path', { class: 'w-gold', d: 'M-23 5L-27 -17L-12 -7L0 -23L12 -7L27 -17L23 5Q0 11 -23 5Z' }), s('circle', { class: 'w-pink', cy: -3, r: 3.5 })),
  glasses: () => s('g', { class: 'm-wear' }, s('path', { class: 'w-line', d: 'M55 41Q60 37 65 41M31 39L15 35M89 39L105 35' }), s('circle', { class: 'w-lens', cx: 43, cy: 43, r: 12.5 }), s('circle', { class: 'w-lens', cx: 77, cy: 43, r: 12.5 })),
};

export function mascot(mood = 'happy', { brushing = false, wear = document.documentElement.dataset.wear } = {}) {
  const closed = mood === 'sleepy' || mood === 'proud';
  const eye = (x) => (closed
    ? s('path', { class: 'm-line', d: mood === 'proud' ? `M${x - 6} 46Q${x} 38 ${x + 6} 46` : `M${x - 6} 43Q${x} 49 ${x + 6} 43` })
    : s('g', { class: 'm-eye' }, s('ellipse', { cx: x, cy: 43, rx: 5, ry: 6.5 }), s('circle', { class: 'm-glint', cx: x + 1.8, cy: 40.6, r: 1.8 })));
  return s('svg', { viewBox: '-14 -6 150 128', class: `mascot ${mood}${brushing ? ' brushing' : ''}`, 'aria-hidden': 'true', onclick: hop },
    s('g', { class: 'm-body' },
      s('path', { class: 'm-tooth', d: BODY }), s('path', { class: 'm-shine', d: 'M27 32Q28 20 39 17' }),
      eye(43), eye(77),
      s('circle', { class: 'm-cheek', cx: 32, cy: 56, r: 6 }), s('circle', { class: 'm-cheek', cx: 88, cy: 56, r: 6 }),
      s('path', { class: mood === 'proud' ? 'm-grin' : 'm-line', d: MOUTHS[mood] }), Object.hasOwn(WEAR, wear || '') && WEAR[wear]()),
    mood === 'proud' && [[-2, 20, 1], [118, 14, 1.3], [112, 78, 0.8]].map(([x, y, k]) => s('path', { class: 'm-spark', transform: `translate(${x} ${y}) scale(${k})`, d: 'M0 -9Q1.5 -1.5 9 0Q1.5 1.5 0 9Q-1.5 1.5 -9 0Q-1.5 -1.5 0 -9Z' })),
    brushing && s('g', { class: 'm-brush' },
      s('rect', { class: 'm-handle', x: 44, y: 20, width: 92, height: 10, rx: 5 }),
      s('path', { class: 'm-bristle', d: 'M46 30H78V42Q74 39 70 42Q66 39 62 42Q58 39 54 42Q50 39 46 42Z' })));
}

// Drawn around 0,0 for the teeth on the chart.
export const face = () => s('g', { class: 'mini-face' },
  s('circle', { cx: -6, cy: -3, r: 2 }), s('circle', { cx: 6, cy: -3, r: 2 }), s('path', { d: 'M-5 3Q0 8.5 5 3' }));

export const bug = () => s('g', { class: 'bug' },
  s('path', { class: 'bug-legs', d: 'M-9 -5L-13 -8M-10 2H-14M-8 7L-12 11M9 -5L13 -8M10 2H14M8 7L12 11M-3 -9L-5 -13M3 -9L5 -13' }),
  s('circle', { class: 'bug-body', r: 10 }), s('circle', { class: 'bug-eye', cx: -3.6, cy: -2, r: 2.7 }), s('circle', { class: 'bug-eye', cx: 3.6, cy: -2, r: 2.7 }),
  s('circle', { class: 'bug-pupil', cx: -3.2, cy: -1.6, r: 1.2 }), s('circle', { class: 'bug-pupil', cx: 3.2, cy: -1.6, r: 1.2 }),
  s('path', { class: 'bug-mouth', d: 'M-3 4.6Q0 2.6 3 4.6' }));

export const bugIcon = () => s('svg', { viewBox: '-15 -15 30 30', class: 'bug-icon', 'aria-hidden': 'true' }, bug());
