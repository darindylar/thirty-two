// Two devices, one account, on the local Firebase test database. Also checks the privacy rules.
import { launch, open, go, check, assert, who, enter, inside, synced, saved, write, reads } from './lib.mjs';
const browser = await launch();
// Two devices signed in to one new account.
async function pair() { const email = who(), a = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await inside(a); const b = await open(browser, { viewport: { width: 375, height: 812 } }, { email }); return [a, b, email]; }
await Promise.all([
  check('signed out, no page shows anything but the sign-in screen', async () => {
    const a = await open(browser, {}, { email: null });
    for (const hash of ['#/', '#/notes', '#/notes/cell-a', '#/cards', '#/cards/export', '#/questions', '#/quiz/topic/cells', '#/mocks', '#/progress', '#/settings', '#/topic/cells']) {
      await go(a, hash); assert.equal(await a.locator('#email').count(), 1, hash); assert.equal(await a.locator('main').locator('.tooth, .option, .decks, .choice').count(), 0, hash);
      for (const c of ['.tabs', '.gear', '.sync']) assert.equal(await a.locator(c).isVisible(), false, `${c} on ${hash}`);
    }
    await enter(a, who(), { create: true }); await inside(a); await a.waitForSelector('.confidence'); // Carries on to the page that was asked for.
    
  }),
  check('notes and confidence move between two devices, live', async () => {
    const [a, b] = await pair();
    await go(b, '#/notes/cell-a'); await go(a, '#/notes/cell-a'); await a.locator('.edit').first().click(); await a.locator('.editing li.line').first().fill('from laptop'); await reads(b, 'from laptop');
    // While someone is typing, news from the other device waits, and both changes are kept.
    await write(b, 'cell-a', 'from phone'); await synced(b); assert.equal(await a.locator('.editing').count(), 1); await a.click('.done'); await reads(a, 'from phone'); await reads(a, 'from laptop');
    await go(a, '#/settings'); await a.locator('[name=look-theme][value=sky]').check(); await b.waitForFunction(() => document.documentElement.dataset.theme === 'sky');
    await go(b, '#/topic/mouth-neck'); await b.getByLabel('Confident').check(); await go(a, '#/topic/mouth-neck'); await a.waitForFunction(() => document.querySelectorAll('input[name=conf]')[2].checked);
  }),
  check('quick saves one after another are all counted', async () => {
    const a = await open(browser);
    const got = await a.evaluate(async () => {
      const m = await import('/js/store.js'); let back = 0, most = 0;
      m.subscribe(() => { const n = Object.keys(m.getState().q).length; if (n < most) back++; most = Math.max(most, n); });
      for (let i = 0; i < 40; i++) { m.save({ q: { [`r${i}`]: { at: i } }, days: { x: { c: (m.getState().days.x?.c || 0) + 1 } } }); await new Promise((r) => setTimeout(r, (i % 5) * 4)); }
      return { back, total: m.getState().days.x.c };
    });
    assert.deepEqual(got, { back: 0, total: 40 }); await synced(a);
    assert.equal(await a.evaluate(async () => { const m = await import('/js/store.js'); m.save({ q: { z: { at: 1 } } }); let n = 0; m.subscribe((what) => { if (what === 'data') n++; }); await new Promise((r) => setTimeout(r, 1500)); return n; }), 0, 'confirming a save redraws nothing');
    await a.reload(); await inside(a); const after = await saved(a); assert.equal(after.days.x.c, 40); assert.equal(Object.keys(after.q).length, 41);
  }),
  check('an answer given just before the page closes is kept, on this device and the next', async () => {
    const email = who(), a = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await inside(a);
    await go(a, '#/mocks'); await a.locator('.choice').first().click(); await a.waitForSelector('.timer');
    for (let n = 0; n < 5; n++) { await a.locator('.option').nth(n).click(); await a.click('.actions >> text="Next"'); }
    await a.reload(); await a.waitForSelector('text=Question 6 of'); assert.equal(await a.locator('.answered').count(), 5); await synced(a);
    const b = await open(browser, {}, { email }); await go(b, '#/mocks'); await b.waitForSelector('text=/5 of \\d+ answered/');
    await a.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith('thirty-two:unsent')));
  }),
  check('changes made offline on both devices are all kept', async () => {
    const [a, b] = await pair();
    await a.context().setOffline(true); await b.context().setOffline(true);
    await go(a, '#/quiz/topic/cells'); await a.locator('.option').first().click();
    await go(b, '#/quiz/topic/genetics'); await b.locator('.option').first().click();
    await a.waitForFunction(() => /Offline/.test(document.querySelector('.sync').textContent));
    await a.context().setOffline(false); await b.context().setOffline(false);
    for (const p of [a, b]) for (const t of ['cells', 'genetics']) { await go(p, `#/topic/${t}`); await p.waitForFunction(() => !document.querySelector('.page-head').textContent.includes('Not started'), null, { timeout: 25000 }); }
  }),
  check('stays signed in after a reload; signing out locks the site and leaves nothing for the next person', async () => {
    const a = await open(browser);
    await write(a, 'cell-a', 'private'); await synced(a);
    await a.reload(); await reads(a, 'private');
    await go(a, '#/settings'); await a.locator('[name=look-theme][value=peach]').check(); await synced(a); await a.click('text=Sign out'); await a.waitForSelector('#email'); assert.equal(new URL(a.url()).hash, '#/'); assert.equal(await a.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('thirty-two')).length), 0);
    assert.equal(await a.evaluate(() => document.documentElement.dataset.theme), 'mint'); await go(a, '#/notes/cell-a'); assert.equal(await a.locator('.lecture').count(), 0);
    await enter(a, who(), { create: true }); await a.waitForSelector('.lecture'); assert.ok(!(await a.textContent('main')).includes('private'));
  }),
  check('stays signed in with no connection, and work done offline reaches the account', async () => {
    const email = who(), a = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await inside(a);
    await a.evaluate(() => navigator.serviceWorker.ready); await a.waitForTimeout(1000);
    await a.context().setOffline(true); await a.reload(); await a.waitForSelector('.mouth', { timeout: 20000 });
    await write(a, 'cell-a', 'on the train'); await a.waitForTimeout(500);
    await a.reload(); await reads(a, 'on the train', 20000);
    await a.context().setOffline(false); await synced(a).catch(() => a.waitForTimeout(8000));
    const b = await open(browser, {}, { email }); await go(b, '#/notes/cell-a'); await reads(b, 'on the train', 15000);
  }),
  check('wrong password, repeat sign-up, no connection and reset give clear messages', async () => {
    const a = await open(browser, {}, { email: null }), email = who(), b = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await inside(a);
    await enter(b, email, { password: 'wrong-one' }); await b.waitForSelector('text=don\'t match');
    await b.click('text=Forgot your password?'); await b.waitForSelector('text=reset link is on its way');
    await enter(b, email, { create: true }); await b.waitForSelector('text=already an account');
    await b.click('text=I already have an account'); assert.equal(await b.inputValue('#email'), email, 'email is kept');
    await b.context().setOffline(true); await enter(b, email); await b.waitForSelector('text=No connection'); await b.context().setOffline(false);
    await enter(b, email); await inside(b);
  }),
  check('cards, own cards and mocks reach the second device', async () => {
    const [a, b] = await pair();
    await go(a, '#/cards/mine'); await a.fill('#front', 'Shared front'); await a.fill('#back', 'Shared back'); await a.click('button:text-is("Add card")');
    await go(a, '#/cards/study/lecture/enq-intro'); for (let n = 0; n < 4; n++) { await a.click('text=Show answer'); await a.click('.rate.easy'); } await a.waitForSelector('text=Deck finished');
    await go(a, '#/mocks'); await a.click('.choice'); await a.waitForSelector('.timer'); await a.locator('.option').nth(2).click(); await go(a, '#/mocks'); await synced(a);
    await go(b, '#/cards/mine'); await b.waitForSelector('text=Shared front');
    await go(b, '#/cards'); await b.waitForFunction(() => /My cards/.test(document.querySelector('.decks').textContent)); await go(b, '#/cards/study/lecture/enq-intro'); await b.waitForSelector('text=Deck finished');
    await go(b, '#/mocks'); await b.click('text=Carry on'); await b.waitForSelector('.option.chosen');
    await b.click('text=Finish the mock'); await b.click('.confirm .button'); await b.waitForSelector('text=Your answers'); await synced(b);
    await go(a, '#/mocks'); await a.waitForSelector('text=/Mock 1/'); await a.click('.rows a:text-is("Mock 1")'); await a.waitForSelector('text=Your answers');
  }),
  check('the log and exam dates reach the second device, and so does deleting', async () => {
    const [a, b] = await pair();
    await go(a, '#/settings'); await a.fill('#exam-name', 'Practice'); await a.fill('#exam', '2099-01-01'); await a.press('#exam', 'Tab');
    await go(a, '#/progress/log'); await a.getByLabel('To do', { exact: true }).check(); await a.fill('#what', 'Shared job'); await a.click('text="Add to my list"'); await synced(a);
    await go(b, '#/progress/log'); await b.waitForSelector('.to-do >> text=Shared job'); await go(b, '#/progress'); await b.waitForSelector('.countdown >> text=Practice'); await go(b, '#/progress/log');
    await b.click('[aria-label="Delete Shared job"]'); await synced(b); await a.waitForSelector('.to-do', { state: 'detached' });
  }),
  check('it only says saved once a full account has really been saved, and a new device gets all of it', async () => {
    const email = who(), a = await open(browser, {}, { email: null }); await enter(a, email, { create: true }); await inside(a); await synced(a);
    const size = await a.evaluate(async () => {
      const m = await import('/js/store.js');
      const all = (await Promise.all(['1251', '1252', '1253', '1254'].map((c) => fetch(`content/year1/semester1/${c}.json`).then((r) => r.json())))).flatMap((x) => x.topics);
      const card = { s: 'review', step: 0, due: 99999, ivl: 9, ease: 2.5, reps: 3, lapses: 0, at: 1 };
      const items = all.flatMap((t) => t.questions).slice(0, 80).map((q) => ({ id: q.id, q: q.q, o: [q.a, ...q.x], a: 0, c: 0, why: q.why }));
      const c = Object.fromEntries(all.flatMap((t) => t.cards).map((x) => [x.id, card])), mocks = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [i + 1, { n: i + 1, at: 1, done: true, items, names: {}, by: {}, score: 80 }]));
      m.save({ c, mocks }); return [Object.keys(c).length, 20, document.querySelector('.sync').textContent];
    });
    assert.equal(size.pop(), 'Saving'); await synced(a);
    const b = await open(browser, {}, { email }), got = await saved(b); assert.deepEqual([Object.keys(got.c).length, Object.keys(got.mocks).length], size);
  }),
  check('rules: only the owner can read or write, and only the documents the site uses', async () => {
    const { initializeTestEnvironment, assertFails, assertSucceeds } = await import('@firebase/rules-unit-testing');
    const { readFileSync } = await import('node:fs'); const { doc, getDoc, setDoc, getDocs, collection } = await import('firebase/firestore');
    const env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { host: '127.0.0.1', port: 8080, rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') } });
    const me = env.authenticatedContext('me').firestore(), other = env.authenticatedContext('other').firestore(), nobody = env.unauthenticatedContext().firestore();
    const mine = ['data/progress', 'data/mine', 'learn/carbs', 'notes/carbs--the-key-points', 'mocks/1'].map((x) => `users/me/${x}`);
    for (const path of mine) { await assertSucceeds(setDoc(doc(me, path), { a: 1 })); await assertSucceeds(getDoc(doc(me, path))); for (const db of [other, nobody]) { await assertFails(getDoc(doc(db, path))); await assertFails(setDoc(doc(db, path), {})); } }
    for (const kind of ['learn', 'notes', 'mocks']) { await assertSucceeds(getDocs(collection(me, `users/me/${kind}`))); for (const db of [other, nobody]) await assertFails(getDocs(collection(db, `users/me/${kind}`))); }
    for (const path of ['users/me/data/extra', 'users/me/other/1', 'users/me', 'anything/else']) await assertFails(setDoc(doc(me, path), {}));
    await env.cleanup();
  }),
]);
await browser.close();
