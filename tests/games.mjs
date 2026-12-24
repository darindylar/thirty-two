// Plays every game with every lecture to the end, on the smallest phone and on a tablet: nothing gets stuck, errors or runs off the side.
import { launch, open, go, check, assert, saved } from './lib.mjs';
const browser = await launch();
// Runs in the page. Tries what's there until it's right, the way someone who knew nothing would.
const autoplay = async (game) => {
  const wait = () => new Promise((r) => { setTimeout(r, 0); }), bad = [], el = (s) => document.querySelector(`main ${s}`), all = (s) => [...document.querySelectorAll(`main ${s}`)];
  const fits = (title) => {
    if (document.documentElement.scrollWidth > innerWidth) bad.push(`${title}: ${document.documentElement.scrollWidth - innerWidth}px too wide`);
    for (const x of all('.game *')) if (x.scrollWidth > x.clientWidth + 1 && x.clientWidth && getComputedStyle(x).display !== 'inline') { bad.push(`${title}: "${x.textContent.slice(0, 40)}" doesn't fit`); break; }
    if (all('.game').some((x) => /\*\*|undefined|null/.test(x.textContent))) bad.push(`${title}: odd words`);
  };
  let sets = 0;
  for (let turns = 0; !el('.finish'); turns++) {
    if (turns > 900) { bad.push(`stuck on ${el('.stem')?.textContent}`); break; }
    const next = el('.feedback .button');
    if (next) { sets++; next.click(); await wait(); continue; }
    if (!el('.game')) { bad.push('nothing to play'); break; }
    fits(el('.stem').textContent);
    if (game === 'pairs') {
      const [left, right] = all('.pairs > div').map((x) => [...x.querySelectorAll('button')]), before = right.length;
      for (let i = 0; i < before; i++) { if (i === 0) left[0].click(); all('.pairs > div:last-child button')[i].click(); if (all('.pairs > div:last-child button').length !== before) break; }
      if (all('.pairs > div:last-child button').length === before) { bad.push(`no pair for ${left[0].textContent}`); break; }
    } else {
      const choices = all(game === 'steps' ? '.option:enabled' : '.word:enabled');
      if (!choices.length) { bad.push(`nothing left to tap in ${el('.stem').textContent}`); break; }
      choices[0].click();
    }
  }
  return { sets, bad };
};
const sizes = { small: { width: 320, height: 640 }, tablet: { width: 768, height: 1024 } };
await Promise.all(Object.entries(sizes).flatMap(([size, viewport]) => ['steps', 'table', 'pairs'].map((game) => check(`${game}: every lecture can be played on a ${size} screen`, async () => {
  const page = await open(browser, { viewport, reducedMotion: 'reduce' }), bad = [];
  const list = await page.evaluate(async (g) => {
    const { SETS } = await import('/js/games.js');
    const all = await Promise.all(['1251', '1252', '1253', '1254'].map((c) => fetch(`content/year1/semester1/${c}.json`).then((r) => r.json())));
    return all.flatMap((m) => m.topics.flatMap((t) => t.lectures)).map((x) => [x.id, SETS[g](x).length]).filter(([, n]) => n);
  }, game);
  let played = 0;
  for (const [id, n] of list) for (let rounds = Math.ceil(n / 5); rounds > 0; rounds--) {
    await go(page, '#/questions'); await go(page, `#/play/${game}/${id}`);
    const result = await page.evaluate(autoplay, game);
    played += result.sets; bad.push(...result.bad.map((x) => `${id}, ${x}`));
  }
  const kept = Object.keys((await saved(page)).q).filter((x) => x.includes(`--${game}-`)).length, total = list.reduce((sum, [, n]) => sum + n, 0);
  assert.equal(kept, total, 'every set turns up in the end'); assert.ok(played >= total);
  assert.deepEqual([...bad, ...page.problems], []);
}))));
await browser.close();
