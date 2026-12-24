// How the site looks for this person. Saved in their settings, so it follows them to every device.
// The first choice in each list is the one everyone starts on. Colours are in css/themes.css.
export const LOOKS = {
  theme: [['mint', 'Mint'], ['bubblegum', 'Bubblegum'], ['sky', 'Sky'], ['lavender', 'Lavender'], ['peach', 'Peach'], ['lemon', 'Lemon']],
  mode: [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']],
  backdrop: [['plain', 'Plain'], ['spots', 'Spots'], ['stars', 'Stars'], ['teeth', 'Teeth']],
  wear: [['none', 'Nothing'], ['bow', 'Bow'], ['flower', 'Flower'], ['crown', 'Crown'], ['glasses', 'Glasses']],
  size: [['normal', 'Normal'], ['bigger', 'Bigger'], ['biggest', 'Biggest']],
  motion: [['on', 'On'], ['off', 'Off']],
};
const KEY = 'thirty-two:look'; // A copy on this device, so index.html can use the right colours before anything loads.

// Fills in anything missing or unknown with the starting choice.
export const tidyLook = (look) => Object.fromEntries(Object.entries(LOOKS).map(([part, choices]) => [part, choices.some(([id]) => id === look?.[part]) ? look[part] : choices[0][0]]));
export const isStart = (look) => Object.entries(tidyLook(look)).every(([part, id]) => LOOKS[part][0][0] === id);

let dark = null, now = tidyLook(), fading = null;
const root = () => document.documentElement;

function apply() {
  const { mode, ...rest } = now;
  Object.assign(root().dataset, rest, { mode: mode === 'auto' ? (dark.matches ? 'dark' : 'light') : mode });
  document.querySelector('meta[name="theme-color"]').content = getComputedStyle(root()).getPropertyValue('--bg').trim();
}

export function setLook(look) {
  if (!dark) { dark = matchMedia('(prefers-color-scheme: dark)'); dark.addEventListener('change', apply); }
  const next = tidyLook(look);
  if (JSON.stringify(next) !== JSON.stringify(now)) {
    // Colours fade across instead of jumping.
    clearTimeout(fading);
    root().classList.add('changing');
    fading = setTimeout(() => root().classList.remove('changing'), 400);
  }
  now = next;
  apply();
  try { if (isStart(now)) localStorage.removeItem(KEY); else localStorage.setItem(KEY, JSON.stringify(now)); } catch { /* Storage is blocked. The account still has it. */ }
}
export function forgetLook() { try { localStorage.removeItem(KEY); } catch { /* Nothing was stored. */ } }
export const calm = () => root().dataset.motion === 'off' || matchMedia('(prefers-reduced-motion: reduce)').matches;
