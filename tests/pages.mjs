// Every page at phone, tablet and laptop size: nothing overflows, nothing errors. Saves screenshots.
import { mkdirSync } from 'node:fs';
import { launch, open, go, check, assert, change, inside } from './lib.mjs';
const out = process.argv[2]; mkdirSync(out, { recursive: true });
const sizes = { phone: { width: 375, height: 812, }, small: { width: 320, height: 640 }, tablet: { width: 820, height: 1180 }, laptop: { width: 1366, height: 768 } };
const routes = { home: '#/', brush: '#/brush', topic: '#/topic/mouth-neck', topic2: '#/topic/staying-safe', questions: '#/questions', quiz: '#/quiz/topic/mouth-neck', label: '#/quiz/label', teeth: '#/quiz/teeth', notes: '#/notes', reading: '#/notes/an-trigem', reading2: '#/notes/perio', reading3: '#/notes/blood', cards: '#/cards', study: '#/cards/study/all', mine: '#/cards/mine', export: '#/cards/export', mocks: '#/mocks', paper: '#/mocks/2', review: '#/mocks/1', own: '#/questions/mine', 'game-start': '#/play/steps', steps: '#/play/steps/enamel', table: '#/play/table/oral-2', lists: '#/play/table/perio', pairs: '#/play/pairs/an-trigem', dump: '#/play/dump/blood', 'dump-check': '#/play/dump/perio', log: '#/progress/log', progress: '#/progress', settings: '#/settings', missing: '#/nope' };
import { seed } from './seed.mjs';
const browser = await launch();
// The things that go wrong on some screens: too wide, tab names or tables cut off, buttons too small to tap.
const faults = (page) => page.evaluate(() => {
  const bad = [], over = document.documentElement.scrollWidth - innerWidth;
  if (over > 0) bad.push(`${over}px too wide`);
  const tabs = [...document.querySelectorAll('.tabs a')].filter((a) => a.querySelector('span').getBoundingClientRect().width > a.getBoundingClientRect().width).map((a) => a.textContent);
  if (tabs.length) bad.push(`tab names don't fit: ${tabs}`);
  const bar = document.querySelector('.bar'); if (bar.scrollWidth > bar.clientWidth) bad.push('the top bar overflows');
  const cut = [...document.querySelectorAll('.table-box')].filter((b) => b.scrollWidth > b.clientWidth).length;
  if (cut) bad.push(`${cut} tables cut off`);
  const tiny = [...document.querySelectorAll('main button, main .button, main .chip, main select, .focus button, .place-row a, .tabs a, .gear, main summary, .look label:has(input[type=radio]), .segments label')].filter((b) => { const x = b.getBoundingClientRect(); return x.width && (x.height < 40 || x.width < 40); }).map((b) => b.textContent.slice(0, 20));
  if (tiny.length) bad.push(`small buttons: ${tiny}`);
  return bad;
});
// Notes, questions and cards sorted by lecture, with everything folded open.
const sorted = { 'notes-by-lecture': '#/notes', 'questions-by-lecture': '#/questions', 'cards-by-lecture': '#/cards' };
async function unfold(page) {
  await page.evaluate(() => document.querySelectorAll('.notes-module').forEach((x) => { x.open = true; }));
  for (const id of ['1252', 'anatomy', '1251']) if (await page.locator(`.toggle[data-id="${id}"][aria-expanded=false]`).count()) await page.click(`.toggle[data-id="${id}"]`);
}
// A search with one answer open, and each kind of log entry being written.
const typed = { 'cards-found': ['#/cards', 'enamel'], 'questions-found': ['#/questions', 'dentine'], 'notes-found': ['#/notes', 'nerve'] };
async function look(page, words) { await page.fill('#find', words); await page.waitForSelector('.found li'); if (await page.locator('.found summary').count()) await page.locator('.found summary').first().click(); }
// Every page on every common screen, at the normal and the biggest text size.
const screens = [[320, 568], [360, 740], [390, 844], [430, 932], [844, 390], [600, 960], [744, 1133], [768, 1024], [820, 1180], [1024, 768], [1180, 820], [1280, 720], [1536, 864], [1920, 1080]];
const sweep = ['normal', 'biggest'].map((size) => check(`every page fits ${screens.length} screen sizes with ${size} text`, async () => {
  const page = await open(browser), bad = [];
  await change(page, `(s) => { Object.assign(s, ${JSON.stringify(seed())}); s.settings.look = { size: '${size}', wear: 'bow', backdrop: 'teeth' }; }`);
  for (const [r, hash] of Object.entries({ ...routes, editing: '#/notes/blood' })) {
    await go(page, hash); if (r === 'editing') await page.locator('.lecture:has(table) .edit').first().click();
    for (const [width, height] of screens) { await page.setViewportSize({ width, height }); bad.push(...(await faults(page)).map((x) => `${r} at ${width}: ${x}`)); }
  }
  await change(page, "(s) => { s.settings.sort = 'lecture'; }");
  for (const [r, hash] of Object.entries(sorted)) {
    await go(page, hash); await unfold(page);
    for (const [width, height] of screens) { await page.setViewportSize({ width, height }); bad.push(...(await faults(page)).map((x) => `${r} at ${width}: ${x}`)); }
  }
  for (const [r, [hash, words]] of Object.entries(typed)) {
    await go(page, hash); await look(page, words);
    for (const [width, height] of screens) { await page.setViewportSize({ width, height }); bad.push(...(await faults(page)).map((x) => `${r} at ${width}: ${x}`)); }
  }
  await go(page, '#/progress/log');
  for (const kind of ['Study time', 'Mark', 'Practical', 'To do']) {
    await page.getByLabel(kind, { exact: true }).check();
    for (const [width, height] of screens) { await page.setViewportSize({ width, height }); bad.push(...(await faults(page)).map((x) => `logging ${kind} at ${width}: ${x}`)); }
  }
  await go(page, '#/settings'); await page.getByLabel('My own', { exact: true }).check(); assert.ok(await page.isVisible('#pace-own'));
  for (const [width, height] of screens) { await page.setViewportSize({ width, height }); bad.push(...(await faults(page)).map((x) => `own number at ${width}: ${x}`)); }
  assert.deepEqual([...bad, ...page.problems], []);
}));
const themes = ['bubblegum', 'sky', 'lavender', 'peach', 'lemon'].map((theme, i) => check(`theme pictures: ${theme}`, async () => {
  const page = await open(browser, { viewport: [sizes.phone, sizes.laptop][i % 2] });
  for (const mode of ['light', 'dark']) {
    await change(page, `(s) => { Object.assign(s, ${JSON.stringify(seed())}); s.settings.look = { theme: '${theme}', mode: '${mode}', backdrop: '${['spots', 'stars', 'teeth'][i % 3]}', wear: '${['bow', 'flower', 'crown', 'glasses', 'bow'][i]}' }; }`);
    await page.waitForTimeout(700); await page.screenshot({ path: `${out}/theme-${theme}-${mode}.png` });
  }
  assert.deepEqual(page.problems, []);
}));
await Promise.all([...sweep, ...themes, ...[...Object.entries(sizes).map(([n, v]) => [n, v, 'light']), ['phone-dark', sizes.phone, 'dark'], ['laptop-dark', sizes.laptop, 'dark']].map(([name, viewport, colorScheme]) => check(`pages at ${name}`, async () => {
  const page = await open(browser, { viewport, colorScheme });
  await change(page, `(s) => Object.assign(s, ${JSON.stringify(seed())})`);
  await page.reload(); await inside(page);
  const bad = [];
  const out0 = await open(browser, { viewport, colorScheme }, { email: null });
  for (const step of ['welcome', 'create']) {
    if (step === 'create') await out0.click('text=New here?');
    if (await out0.evaluate(() => document.documentElement.scrollWidth - innerWidth) > 0) bad.push(`${step} is too wide`);
    await out0.screenshot({ path: `${out}/${name}-${step}.png` });
  }
  bad.push(...out0.problems);
  for (const [r, hash] of Object.entries(routes)) {
    await go(page, hash);
    bad.push(...(await faults(page)).map((x) => `${r}: ${x}`));
    if (['notes', 'reading', 'progress'].includes(r)) await page.waitForTimeout(500); // Let the movement finish for the picture.
    if (name !== 'small') await page.screenshot({ path: `${out}/${name}-${r}.png`, fullPage: ['home', 'topic', 'reading', 'questions', 'notes', 'mocks', 'cards', 'settings', 'progress', 'own', 'table', 'lists', 'dump-check'].includes(r) });
    if (r === 'quiz') { await page.click('.option'); await page.screenshot({ path: `${out}/${name}-quiz-answered.png` }); }
    if (r === 'study') { await page.click('text=Show answer'); await page.screenshot({ path: `${out}/${name}-study-open.png` }); }
    if (r === 'settings') await page.locator('.look:has(.look-stage)').screenshot({ path: `${out}/${name}-look.png` });
    if (r === 'reading3') { await page.locator('.lecture:has(table) .edit').first().click(); await page.waitForTimeout(250); await page.screenshot({ path: `${out}/${name}-editing.png`, fullPage: true }); }
    if (r === 'home') {
      await page.locator('.tooth[data-topic="mouth-neck"]').click();
      const box = await page.evaluate(() => { const c = document.querySelector('.upper .mouth-centre').getBoundingClientRect(); return [...document.querySelectorAll('.upper .tooth')].filter((t) => { const b = t.getBoundingClientRect(); return b.left < c.right - 6 && b.right > c.left + 6 && b.top < c.bottom - 6 && b.bottom > c.top + 6; }).length; });
      if (box) bad.push(`chart text overlaps ${box} teeth`);
      if (name !== 'small') await page.locator('.mouth').screenshot({ path: `${out}/${name}-chart-picked.png` });
    }
  }
  await change(page, "(s) => { s.settings.sort = 'lecture'; }");
  for (const [r, hash] of Object.entries(sorted)) {
    await go(page, hash); await unfold(page); bad.push(...(await faults(page)).map((x) => `${r}: ${x}`)); await page.waitForTimeout(500);
    await page.screenshot({ path: `${out}/${name}-${r}.png`, fullPage: true });
  }
  bad.push(...page.problems);
  assert.deepEqual(bad, []);
}))]);
await browser.close();
