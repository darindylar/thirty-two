// A short burst of tiny teeth and sparkles, for finishing something.
import { h, s } from './dom.js';
import { calm } from './look.js';

const SHAPES = ['M0 -9Q1.5 -1.5 9 0Q1.5 1.5 0 9Q-1.5 1.5 -9 0Q-1.5 -1.5 0 -9Z', 'M0 -6C-3 -8 -8 -7 -8 -2C-8 1 -6 3 -5.500 6C-5 9 -2 9 -2 5C-2 2 2 2 2 5C2 9 5 9 5.500 6C6 3 8 1 8 -2C8 -7 3 -8 0 -6Z'];

export function celebrate() {
  if (calm()) return;
  const bits = Array.from({ length: 26 }, (_, i) => {
    const angle = (-90 + (i / 25 - 0.5) * 150) * (Math.PI / 180), far = 7 + (i * 7) % 9;
    return s('svg', { viewBox: '-10 -10 20 20', class: `bit bit-${i % 4}`, style: `--x:${(Math.cos(angle) * far).toFixed(1)}rem;--y:${(Math.sin(angle) * far).toFixed(1)}rem;--turn:${(i % 2 ? 1 : -1) * (90 + i * 13)}deg;animation-delay:${(i % 5) * 30}ms` }, s('path', { d: SHAPES[i % 2] }));
  });
  const box = h('div', { class: 'confetti', 'aria-hidden': 'true' }, bits);
  document.body.append(box);
  setTimeout(() => box.remove(), 1700);
}
