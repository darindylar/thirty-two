// Every theme, light and dark, keeps its text readable (WCAG AA is 4.5 to 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOOKS } from '../js/look.js';

const css = readFileSync(new URL('../css/themes.css', import.meta.url), 'utf8');
const block = (start) => {
  const at = css.indexOf(`\n${start} {`);
  assert.ok(at >= 0, `themes.css has ${start}`);
  return Object.fromEntries([...css.slice(at, css.indexOf('}', at)).matchAll(/--([\w-]+): (#[0-9a-f]{6})/g)].map((m) => [m[1], m[2]]));
};
const light = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('text is readable in every theme, light and dark', () => {
  const base = block(":root, [data-mode='light']"), bad = [];
  for (const [name] of LOOKS.theme) {
    const day = { ...base, ...block(`[data-theme='${name}']`) };
    const night = { ...day, ...block("[data-mode='dark']"), ...block(`[data-mode='dark'][data-theme='${name}'], [data-mode='dark'] [data-theme='${name}']`) };
    for (const [mode, c] of [['light', day], ['dark', night]]) {
      const pairs = [...['ink', 'muted', 'action', 'bug', 'green', 'new', 'learn'].flatMap((x) => [[x, 'bg'], [x, 'surface']]), ['on-gum', 'gum'], ['green', 'green-soft'], ['bug', 'bug-soft'], ['ink', 'green-soft'], ['ink', 'bug-soft']];
      for (const [x, y] of pairs) if (contrast(c[x], c[y]) < 4.5) bad.push(`${name} ${mode}: ${x} on ${y} is ${contrast(c[x], c[y]).toFixed(2)}`);
    }
  }
  assert.deepEqual(bad, []);
});
