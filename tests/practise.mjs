// The focus timer, their own and deleted questions, the games and the brain dump, used the way a student would.
import { launch, open, go, check, assert, saved, synced, change, enter, inside, pass, who, BASE } from './lib.mjs';
const browser = await launch();
const shown = (page, what) => page.locator(what).isVisible();
// Moves the running timer on until this many seconds are left. The page has to be loaded again to see it.
const skipTo = (page, seconds) => page.evaluate((s) => { const key = Object.keys(localStorage).find((k) => k.startsWith('thirty-two:focus:')), t = JSON.parse(localStorage[key]); localStorage[key] = JSON.stringify({ ...t, end: Date.now() + s * 1000 }); }, seconds);
const settled = async (page) => { await inside(page); await synced(page); };
const focusLog = async (page) => Object.entries((await saved(page)).log).filter(([id]) => id.startsWith('focus-')).map(([, x]) => x);
const secondsOn = async (page) => { const [m, s] = (await page.textContent('.focus-open strong')).split(':').map(Number); return m * 60 + s; };
await Promise.all([
  check('timer: is on every page, starts, pauses and carries on, also after a reload', async () => {
    const page = await open(browser);
    for (const hash of ['#/', '#/notes', '#/cards', '#/questions', '#/progress', '#/settings']) { await go(page, hash); assert.ok(await shown(page, '.focus-pill'), hash); }
    assert.equal(await page.textContent('.focus-open strong'), '25:00');
    await page.click('.focus-go'); await page.waitForFunction(() => document.querySelector('.focus-open strong').textContent !== '25:00');
    await page.click('.focus-go'); const stopped = await secondsOn(page); assert.match(await page.textContent('.focus-open'), /Paused/);
    await page.waitForTimeout(1300); assert.equal(await secondsOn(page), stopped, 'paused means paused');
    await page.reload(); await settled(page); assert.equal(await secondsOn(page), stopped); assert.match(await page.textContent('.focus-open'), /Paused/);
    await page.click('.focus-go'); await page.waitForTimeout(300); await page.reload(); await settled(page);
    await page.waitForFunction((s) => { const [m, x] = document.querySelector('.focus-open strong').textContent.split(':').map(Number); return m * 60 + x < s; }, stopped);
    assert.deepEqual(page.problems, []);
  }),
  check('timer: when it runs out it says so, adds the time to My log and offers a break', async () => {
    const page = await open(browser);
    await page.click('.focus-open'); await page.check('.focus-panel [name=focus-mins][value="15"]', { force: true }); await page.click('.focus-panel .button:text-is("Start")');
    await skipTo(page, 1); await page.reload(); await settled(page); await page.waitForSelector('.focus-news:has-text("Time for a break!")');
    let [entry, ...more] = await focusLog(page); assert.equal(more.length, 0); assert.equal(entry.mins, 15); assert.equal(entry.kind, 'study');
    await page.click('text="Take 5 minutes"'); await skipTo(page, 1); await page.reload(); await settled(page); await page.waitForSelector('.focus-news:has-text("Break\'s over")');
    await page.click('text="Focus for 15 minutes"'); await skipTo(page, -100); await page.reload(); await settled(page); await page.waitForSelector('.focus-news:has-text("Time for a break!")');
    [entry, ...more] = await focusLog(page); assert.equal(more.length, 0, 'one line for each day'); assert.equal(entry.mins, 30); assert.equal(entry.n, 2);
    await page.click('text="Skip it"'); assert.equal(await shown(page, '.focus-news'), false); assert.equal(await page.textContent('.focus-open strong'), '15:00');
    await page.click('.focus-open'); await page.waitForSelector('.focus-teeth:has-text("2 done today")'); await page.keyboard.press('Escape');
    await go(page, '#/progress/log'); const row = page.locator('.log li:has-text("Focus timer")'); assert.match(await row.textContent(), /30m/); assert.equal(await row.locator('text="Edit"').count(), 0, 'the timer looks after its own line');
    await row.locator('text="Delete"').click(); assert.equal(await row.count(), 0); await page.click('text="Undo"'); assert.match(await row.textContent(), /30m/); assert.deepEqual(page.problems, []);
  }),
  check('timer: stopping early keeps the whole minutes, and hiding it lasts until it is brought back', async () => {
    const page = await open(browser), email = who();
    await page.click('.focus-go'); await skipTo(page, 25 * 60 - 190); await page.reload(); await settled(page);
    await page.click('.focus-open'); await page.click('.focus-panel .button:text-is("Stop")'); assert.equal((await focusLog(page))[0].mins, 3); await page.waitForSelector('#focus-panel:has-text("3 minutes added to your log.")');
    await page.click('text="Hide the timer"'); assert.equal(await shown(page, '.focus-pill'), false); assert.ok(await shown(page, '.focus-gone'), 'it says how to bring it back'); await synced(page); await page.reload(); await settled(page); assert.equal(await shown(page, '.focus-pill'), false);
    await page.click('.hourglass'); assert.ok(await shown(page, '.focus-pill')); assert.ok(await shown(page, '#focus-panel')); await page.click('.hourglass'); assert.equal(await shown(page, '#focus-panel'), false); assert.ok(await shown(page, '.focus-pill'));
    await page.click('.focus-open'); assert.ok(await shown(page, '#focus-panel')); await page.keyboard.press('Tab'); assert.ok(await page.evaluate(() => document.querySelector('#focus-panel').contains(document.activeElement)), 'Tab goes into the panel'); await page.keyboard.press('Escape'); assert.equal(await shown(page, '#focus-panel'), false);
    // The next person on this device gets their own timer.
    await page.click('.focus-go'); await synced(page); await go(page, '#/settings'); await page.click('text="Sign out"'); await page.waitForSelector('body.signed-out'); await page.waitForSelector('text=New here?'); assert.equal(await shown(page, '.focus-pill'), false); assert.deepEqual(await page.evaluate(() => [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => k.startsWith('thirty-two'))), []);
    await enter(page, email, { create: true }); await settled(page); assert.equal(await page.textContent('.focus-open strong'), '25:00'); assert.deepEqual(page.problems, []);
  }),
  check('timer: two devices at once both count, and the day\'s totals are added up', async () => {
    const email = who(), a = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await settled(a); const b = await open(browser, {}, { email });
    await a.click('.focus-go'); await skipTo(a, 1); await a.context().setOffline(true); await b.click('.focus-go'); await skipTo(b, 1); await b.reload(); await settled(b); await b.waitForSelector('.focus-news');
    const answer = async (page) => { await go(page, '#/quiz/lecture/enamel'); await page.locator('.option').first().click(); await page.click('.feedback .button'); };
    await answer(b); await answer(b); await synced(b); await answer(a); await a.context().setOffline(false);
    // The first one hasn't heard about the second one's work when its own time runs out.
    await a.evaluate(() => { const key = Object.keys(localStorage).find((k) => k.startsWith('thirty-two:focus:')); dispatchEvent(new StorageEvent('storage', { key })); }); await a.waitForSelector('.focus-news');
    for (const page of [a, b]) { await page.waitForFunction(async () => { const s = (await import('/js/store.js')).getState(); return Object.values(s.days)[0]?.q === 3 && Object.keys(s.log).length === 2; }, null, { timeout: 30000 }); await go(page, '#/progress/log'); await page.waitForSelector('.log li:has-text("Focus timer"):has-text("50m")'); assert.equal(await page.locator('.log li').count(), 1); }
  }),
  check('questions: one can be deleted in a quiz, undone, and brought back later', async () => {
    const page = await open(browser); await go(page, '#/quiz/lecture/enamel'); const first = await page.textContent('.stem');
    await page.click('text="Delete this question"'); await page.waitForSelector('text=Deleted. It\'s kept in "Write your own".'); assert.ok(await page.locator('.option').first().isDisabled());
    await page.click('text="Undo"'); assert.ok(await page.locator('.option').first().isEnabled());
    await page.locator('.option').first().click(); await page.click('text="Delete this question"'); await page.click('.feedback .button'); assert.notEqual(await page.textContent('.stem'), first);
    await go(page, '#/questions'); await page.waitForSelector('.choice:has-text("1 deleted")'); await synced(page); await page.reload(); await settled(page);
    const all = await page.evaluate(async () => (await (await fetch('content/year1/semester1/1252.json')).json()).topics.flatMap((t) => t.questions).filter((q) => q.l === 'enamel').length);
    const asked = new Set(); await go(page, '#/quiz/lecture/enamel');
    while (!await page.locator('.finish').count()) { asked.add(await page.textContent('.stem')); await page.locator('.option').first().click(); await page.click('.feedback .button'); }
    assert.ok(!asked.has(first)); assert.equal(asked.size, Math.min(all - 1, asked.size));
    await go(page, '#/questions/mine'); await page.click('text="Questions you deleted (1)"'); await page.click('text="Bring it back"'); await page.waitForSelector('.deleted :text("It\'s back.")'); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Undo', 'the keyboard keeps its place');
    await go(page, '#/questions'); await go(page, '#/questions/mine'); assert.equal(await page.locator('.deleted').count(), 0);
    assert.equal(Object.values((await saved(page)).mine).filter((x) => x.kind === 'gone' && !x.del).length, 0); assert.deepEqual(page.problems, []);
  }),
  check('questions: their own can be written, answered, changed and deleted, on every device', async () => {
    const email = who(), page = await open(browser, {}, { email: null }); await enter(page, email, { create: true }); await settled(page); await go(page, '#/questions/mine');
    const fill = async (q, a, x) => { await page.fill('#own-q', q); await page.fill('#own-a', a); await page.fill('#own-x1', x); };
    await page.selectOption('#own-lecture', 'enamel'); await fill('Is <b>this</b> mine?', 'Yes', 'yes '); await go(page, '#/notes/enamel'); await go(page, '#/questions/mine'); assert.equal(await page.inputValue('#own-q'), 'Is <b>this</b> mine?', 'half a question is still there'); assert.equal(await page.inputValue('#own-lecture'), 'enamel'); await page.click('text="Add question"'); await page.waitForSelector('text=Two of the answers are the same');
    await page.fill('#own-x1', 'No'); await page.fill('#own-why', 'I wrote it.'); await page.click('text="Add question"'); await page.waitForSelector('text="Question added"'); await page.waitForSelector('text="1 question so far"');
    assert.equal(await page.inputValue('#own-lecture'), 'enamel'); assert.equal(await page.inputValue('#own-q'), '');
    await page.click('text="Answer them"'); assert.equal(await page.textContent('.stem'), 'Is <b>this</b> mine?'); await page.click('.option:has-text("Yes")'); await page.waitForSelector('.feedback.right:has-text("I wrote it.")'); await page.click('.feedback .button'); await page.waitForSelector('.finish');
    await synced(page); const other = await open(browser, {}, { email }); await go(other, '#/questions/mine'); await other.waitForSelector('text="Is <b>this</b> mine?"');
    await other.click('.review >> text="Edit"'); assert.equal(await other.inputValue('#own-x1'), 'No'); await other.fill('#own-q', 'Changed on my laptop?'); await other.click('text="Save changes"'); await other.waitForSelector('text="Question changed"');
    await page.goto(`${BASE}#/questions/mine`); await page.waitForSelector('text="Changed on my laptop?"');
    await page.click('.review >> text="Delete"'); await page.waitForSelector('.review li:has-text("Changed on my laptop?"):has-text("Deleted.")'); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Undo');
    await page.keyboard.press('Enter'); await page.waitForSelector('text="1 question so far"'); assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Edit'); await page.click('.review >> text="Delete"');
    await other.waitForSelector('text="1 question so far"', { state: 'detached' }); await synced(page); await go(page, '#/questions'); await go(page, '#/questions/mine'); await page.click('text="Questions you deleted (1)"'); await page.waitForSelector('.deleted :text("Changed on my laptop?")'); await go(other, '#/questions'); await other.waitForSelector('.choice[href="#/questions/mine"]:has-text("1 deleted")'); assert.deepEqual([...page.problems, ...other.problems], []);
  }),
  check('questions: a very long word doesn\'t push the page wider than a phone', async () => {
    const page = await open(browser, { viewport: { width: 360, height: 740 } }), long = 'https://example.com/' + 'a'.repeat(180); await go(page, '#/questions/mine'); await page.selectOption('#own-lecture', 'enamel');
    for (const [id, text] of [['q', long], ['a', long + 'b'], ['x1', long + 'c'], ['why', long]]) await page.fill(`#own-${id}`, text); await page.click('text="Add question"'); await page.waitForSelector('text="1 question so far"');
    const fits = async (what) => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), what);
    await fits('the list'); await page.click('text="Answer them"'); await fits('the question'); await page.locator('.option').first().click(); await fits('the answer'); await page.click('.feedback .button'); await page.waitForSelector('.finish'); await fits('the end'); assert.deepEqual(page.problems, []);
  }),
  check('games: each one can be found from Questions and from a lecture, and a round counts towards progress', async () => {
    const page = await open(browser);
    for (const [game, name, tap] of [['steps', 'Put it in order', '.option:enabled'], ['table', 'Fill in the table', '.word:enabled']]) {
      await go(page, '#/questions'); await page.click(`.choice:has-text("${name}")`); await page.selectOption('#which', 'enamel'); await page.click('text="Start"');
      for (let i = 0; i < 400 && !await page.locator('.finish').count(); i++) await page.locator(await page.locator('.feedback .button').count() ? '.feedback .button' : tap).first().click();
      await page.waitForSelector('.finish'); assert.ok(Object.keys((await saved(page)).q).some((id) => id.startsWith(`enamel--${game}-`))); assert.equal(await page.getAttribute('.finish .quiet', 'href'), '#/notes/enamel');
    }
    await go(page, '#/notes/enamel'); await page.click('.game-links >> text="Matching pairs"'); await page.waitForSelector('.pairs'); const left = page.locator('.pairs > div').first().locator('button');
    await left.first().click(); assert.equal(await left.first().getAttribute('aria-pressed'), 'true'); await left.nth(1).click(); assert.equal(await left.nth(1).getAttribute('aria-pressed'), 'true');
    await go(page, '#/play/pairs/mix'); await page.waitForSelector('.pairs'); await go(page, '#/play/steps/nothing'); await page.waitForSelector('text=That page isn\'t here');
    const day = Object.values((await saved(page)).days)[0]; assert.ok(day.g >= 2, 'the sets are counted'); assert.deepEqual(page.problems, []);
  }),
  check('brain dump: what they write is safe, they tick what they had, and the result is kept', async () => {
    const page = await open(browser); await go(page, '#/notes/enamel'); await page.click('.game-links >> text="Brain dump"');
    await page.click('text="Check it"'); await page.waitForSelector('text=Write something first'); await page.fill('#dump', 'Ameloblasts make <i>enamel</i>'); await go(page, '#/'); await go(page, '#/play/dump/enamel'); assert.equal(await page.inputValue('#dump'), 'Ameloblasts make <i>enamel</i>');
    await page.click('text="Check it"'); await page.waitForSelector('h1:text-is("Tick what you had")'); await page.waitForSelector('text="Ameloblasts make <i>enamel</i>"'); const all = await page.locator('.ticks input').count(); assert.ok(all > 3);
    await page.locator('.ticks input').nth(0).check(); await page.locator('.ticks input').nth(2).check(); await synced(page); await page.reload(); await settled(page); assert.equal(await page.locator('.ticks input:checked').count(), 2);
    await page.click('text="Write some more"'); await page.locator('#dump').press('End'); await page.keyboard.type(' and more'); await page.click('text="Check it"'); await page.waitForSelector('.ticks');
    assert.equal(await page.locator('.ticks input:checked').count(), 2, 'ticks stay when they go back to write some more');
    await page.click('text="Done"'); await page.waitForSelector(`h1:text-is("You had 2 of ${all}")`); assert.equal(await page.locator('.missed .chip').count() > 0, true); await synced(page); await page.reload(); await settled(page); await page.waitForSelector(`h1:text-is("You had 2 of ${all}")`); await page.locator('.missed .chip').last().click(); await page.waitForSelector('.lecture, .note-head'); await page.goBack(); await page.waitForSelector(`h1:text-is("You had 2 of ${all}")`);
    await page.click('text="Do it again"'); await page.waitForSelector(`text=you had 2 of ${all}`); assert.equal(await page.inputValue('#dump'), ''); await page.fill('#dump', 'Again'); await go(page, '#/'); await go(page, '#/play/dump/enamel'); await page.click('text="Check it"'); await page.waitForSelector('.ticks'); assert.equal(await page.locator('.ticks input:checked').count(), 0, 'a new one starts with nothing ticked'); assert.deepEqual(page.problems, []);
  }),
  check('brain dump: one left open follows what is done on another device, and it copes with cleared notes', async () => {
    const email = who(), a = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await settled(a); const b = await open(browser, {}, { email }); await go(a, '#/play/dump/enamel'); await go(b, '#/play/dump/enamel');
    await b.fill('#dump', 'From my phone'); await b.click('text="Check it"'); await a.waitForSelector('.wrote:has-text("From my phone")'); await b.locator('.ticks input').first().check(); await a.waitForFunction(() => document.querySelectorAll('.ticks input:checked').length === 1);
    await b.click('text="Done"'); await a.waitForSelector('h1:has-text("You had 1 of")'); await synced(b);
    const { first, rest } = await a.evaluate(async () => { const { sectionsOf } = await import('/js/notes.js'), l = (await (await fetch('content/year1/semester1/1252.json')).json()).topics.flatMap((t) => t.lectures).find((x) => x.id === 'enamel'), all = sectionsOf(l, {}); return { first: all[0], rest: all.slice(1) }; });
    const clear = (x) => a.evaluate(async ([key, base, name]) => { (await import('/js/store.js')).save({ notes: { [key]: { l: 'enamel', body: JSON.stringify({ name, parts: [] }), base, at: Date.now() } } }); }, [x.key, x.base, x.name]);
    await clear(first); await go(a, '#/'); await go(a, '#/play/dump/enamel'); await a.click('text="Do it again"'); await a.fill('#dump', 'x'); await a.click('text="Check it"'); assert.equal(await a.locator('.ticks input').count(), rest.length); assert.equal(await a.locator('text="The key points"').count(), 0);
    for (const x of rest) await clear(x); await go(a, '#/'); await go(a, '#/play/dump/enamel'); await a.waitForSelector('text=There are no notes to check it against'); assert.deepEqual([...a.problems, ...b.problems], []);
  }),
]);
await browser.close();
