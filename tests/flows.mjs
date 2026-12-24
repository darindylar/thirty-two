// Uses each feature the way a student would, on one device. Saves an Anki deck in the folder given.
import { readFileSync } from 'node:fs';
import { launch, open, go, bank, check, assert, saved, change, write, reads, synced } from './lib.mjs';
const out = process.argv[2] || '.';
const browser = await launch();
const optionIs = async (page, text, same = true) => page.locator('.option').evaluateAll((els, [t, s]) => els.findIndex((e) => (e.children[1].textContent === t) === s), [text, same]);
await Promise.all([
  check('years: opens on Year 1 Semester 1, and the rest stay locked', async () => {
    const page = await open(browser);
    assert.equal(await page.textContent('.place[aria-current]'), 'Year 1'); assert.equal(await page.locator('.semesters [aria-current]').textContent(), 'Semester 1');
    assert.equal(await page.locator('.place[aria-disabled]').count(), 5);
    await page.click('text=Year 3', { force: true }); await page.waitForSelector('text=Year 3 is locked for now.');
    assert.equal(await page.textContent('.place[aria-current]'), 'Year 1'); assert.equal(await page.locator('.tooth').count(), 32);
  }),
  check('years: a new semester opens by editing site.json only, and the choice is remembered', async () => {
    const page = await open(browser, { serviceWorkers: 'block' });
    const site = JSON.parse(readFileSync(new URL('../content/site.json', import.meta.url), 'utf8'));
    site.years[1] = { year: 2, open: true, semesters: [{ semester: 1, open: true, upper: ['9001'], lower: [] }] };
    const mod = JSON.parse(readFileSync(new URL('../content/year1/semester1/1254.json', import.meta.url), 'utf8')); mod.code = '9001'; mod.name = 'Second year test';
    await page.route('**/content/site.json', (r) => r.fulfill({ json: site })); await page.route('**/year2/semester1/9001.json', (r) => r.fulfill({ json: mod }));
    await page.reload(); await page.click('text=Year 2'); await page.waitForSelector('.key:has-text("Second year test")');
    assert.equal(await page.locator('.tooth').count(), mod.topics.length); assert.equal(await page.locator('.arch').count(), 1);
    await page.reload(); await page.waitForSelector('.key:has-text("Second year test")');
  }),
  check('a new student is shown where to start, and each step ticks itself off', async () => {
    const page = await open(browser); const steps = () => page.locator('.start-here li').evaluateAll((x) => x.map((l) => l.className));
    assert.deepEqual(await steps(), ['now', '', '', '']); assert.match(await page.textContent('.brush'), /let's start!/);
    await page.click('.brush .button'); await page.waitForSelector('h1:text-is("Biomolecules A: carbohydrates")');
    await page.click('text="Mark as read"'); await page.waitForSelector('.read-button[aria-pressed=true]'); await go(page, '#/'); assert.deepEqual(await steps(), ['done', 'now', '', '']);
    await page.click('.start-here .now a'); await page.click('text=Show answer'); await page.click('.rate.good'); await go(page, '#/'); assert.deepEqual(await steps(), ['done', 'done', 'now', '']);
    await page.click('.start-here .now a'); await page.locator('.option').first().click(); await go(page, '#/'); assert.deepEqual(await steps(), ['done', 'done', 'done', 'now']);
    await page.click('text="Hide this"'); assert.equal(await page.locator('.start-here').count(), 0); await synced(page); await page.reload(); await page.waitForSelector('.brush'); assert.equal(await page.locator('.start-here').count(), 0); assert.deepEqual(page.problems, []);
  }),
  check('today\'s brush: cards, then 5 questions, then the day is marked', async () => {
    const page = await open(browser); await go(page, '#/brush');
    for (let n = 0; n < 10; n++) { await page.click('text=Show answer'); await page.click('.rate.easy'); }
    for (let n = 0; n < 5; n++) { await page.waitForSelector('.stem'); await page.locator('.option').first().click(); await page.click('.feedback .button'); }
    await page.waitForSelector('text=All clean!'); await go(page, '#/');
    assert.match(await page.textContent('.brush'), /All brushed!.*1 day in a row/); assert.equal(await page.locator('.week .done').count(), 1);
    const { c, n, q, b, ...each } = Object.values((await saved(page)).days)[0]; assert.deepEqual([c, n, q, b], [10, 10, 5, 1]); assert.equal(Object.values(each).reduce((x, y) => x + y), 10, 'each new card counts for its module'); assert.deepEqual(page.problems, []);
  }),
  check('topic: read, learn and quiz each lecture', async () => {
    const page = await open(browser); await go(page, '#/topic/mouth-neck'); assert.equal(await page.locator('.lectures li').count(), 5); assert.match(await page.textContent('.page-head'), /Not started/);
    await page.click('.lectures li:has-text("trigeminal") >> text="Quiz"'); await page.waitForSelector('.option'); await page.locator('.option').first().click(); await go(page, '#/topic/mouth-neck'); assert.ok(!/Not started/.test(await page.textContent('.page-head')));
    await page.click('text=/^Study \\d+ cards/'); await page.waitForSelector('.card-front'); await page.click('.back'); await page.waitForSelector('h1:text-is("Mouth, face and neck")');
    await page.click('text="Quick recap"'); assert.ok(await page.locator('.quick .points li').count() > 10); assert.ok(!(await page.textContent('main')).includes('**')); assert.deepEqual(page.problems, []);
  }),
  check('notes: pick a lecture, jump to a part, mark it read, then carry on to the next one', async () => {
    const page = await open(browser); await page.click('.tabs >> text="Notes"'); await page.waitForSelector('h1:text-is("Notes")');
    assert.equal(await page.locator('.notes-module .rows li').count(), 88); assert.equal(await page.textContent('.tabs [aria-current]'), 'Notes');
    await page.click('summary:has-text("Clinical Skills")'); await page.click('.rows a[href="#/notes/perio"]'); await page.waitForSelector('.lecture'); await page.click('text="Mark as read"');
    await go(page, '#/notes'); await page.waitForSelector('.rows a[href="#/notes/dent-path"]:visible'); assert.match(await page.textContent('summary:has-text("Clinical Skills")'), /1 of 11 read/); // The module stays open.
    await go(page, '#/notes/an-trigem'); await page.waitForSelector('.lecture'); assert.ok(!(await page.textContent('main')).includes('**'));
    await page.click('.lecture-list summary'); const last = page.locator('.lecture-list button').last(), name = await last.textContent(); await last.click(); assert.equal(await page.evaluate(() => document.activeElement.textContent), name);
    assert.ok(await page.evaluate(() => { const y = document.activeElement.getBoundingClientRect().top; return y >= 0 && y < innerHeight; }));
    await page.click('.next-lecture a >> nth=1'); await page.waitForSelector('h1:not(:text("trigeminal"))'); assert.equal(await page.evaluate(() => scrollY), 0, 'a new page starts at the top');
    await page.click('text=/^Answer \\d+ question/'); await page.waitForSelector('.option');
    await go(page, '#/notes/nope'); await page.waitForSelector('text=That page isn\'t here'); assert.deepEqual(page.problems, []);
  }),
  check('notes: search finds words anywhere, and a result opens at the right part', async () => {
    const page = await open(browser); await go(page, '#/notes'); await page.fill('#find', 'sternal angle'); await page.waitForSelector('.found li');
    assert.ok(await page.locator('.notes-module').first().isHidden()); assert.equal((await page.locator('.found mark').first().textContent()).toLowerCase(), 'sternal');
    await page.click('.found a >> nth=0'); await page.waitForSelector('.lecture'); assert.match(await page.evaluate(() => document.activeElement.textContent), /sternal angle/i);
    await page.goBack(); await page.waitForSelector('.found li'); assert.equal(await page.inputValue('#find'), 'sternal angle', 'the search is still there');
    await page.fill('#find', 'zzzz'); await page.waitForSelector('text=Nothing found'); await page.fill('#find', ''); await page.waitForSelector('.notes-module:visible'); assert.equal(await page.locator('.found li').count(), 0);
    await write(page, 'pulp', 'My xylophone memory trick'); await go(page, '#/notes'); await page.fill('#find', 'xylophone'); await page.waitForSelector('.found li:has-text("Pulp")'); assert.deepEqual(page.problems, []);
  }),
  check('notes: the original can be changed, added to, and brought back', async () => {
    const page = await open(browser); await go(page, '#/notes/cell-b'); const top = page.locator('.lecture').first(), before = await top.locator('.points li').allTextContents();
    await top.locator('.edit').click(); assert.equal(await page.locator('.editing li.line').count(), before.length, 'starts from what was there');
    await page.locator('.editing li.line').first().click(); await page.keyboard.press('Control+End'); await page.keyboard.press('End'); await page.keyboard.type(' and more'); await page.keyboard.press('Enter'); await page.keyboard.type('A line of my own');
    await page.click('.done'); assert.deepEqual(await top.locator('.points li').allTextContents(), [`${before[0]} and more`, 'A line of my own', ...before.slice(1)]);
    await go(page, '#/topic/cells'); await page.click('text="Quick recap"'); await reads(page, 'A line of my own'); await synced(page); await page.reload(); await go(page, '#/notes/cell-b'); await reads(page, 'A line of my own');
    // Backspace at the start joins two lines, clearing one removes it.
    await top.locator('.edit').click(); await page.locator('.editing li.line').nth(1).click(); await page.keyboard.press('Home'); await page.keyboard.press('Backspace'); await page.click('.done');
    assert.equal(await top.locator('.points li').first().textContent(), `${before[0]} and moreA line of my own`); assert.equal(await top.locator('.points li').count(), before.length);
    await top.locator('.edit').click(); await page.click('text="Go back to the original"'); await page.click('text="Yes, go back"'); assert.deepEqual(await top.locator('.points li').allTextContents(), before);
    // A table cell, a new row, bold, and a paste.
    const table = page.locator('.lecture:has(table)').first(), name = await table.locator('h2').textContent(), rows = await table.locator('tbody tr').count();
    await table.locator('.edit').click(); await page.click('text="Add a row"'); await page.keyboard.type('Extra'); await page.keyboard.press('Enter'); await page.keyboard.type('My cell');
    await page.click('text="Add a heading"'); await page.keyboard.type('My heading'); await page.keyboard.press('Enter'); await page.click('.bold'); await page.keyboard.type('Key'); await page.click('.bold'); await page.keyboard.type(' word');
    await page.keyboard.press('Enter'); await page.evaluate(() => { const d = new DataTransfer(); d.setData('text/plain', '• first\n• second'); d.setData('text/html', '<h1>first</h1>'); document.activeElement.dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); });
    await page.click('.done'); const after = page.locator(`.lecture:has(h2:text-is("${name}"))`);
    assert.equal(await after.locator('tbody tr').count(), rows + 1); assert.match(await after.locator('tbody tr').last().textContent(), /ExtraMy cell/); assert.equal(await after.locator('h3').last().textContent(), 'My heading');
    const last = after.locator('.note-part').last(); assert.deepEqual(await last.locator('li').allTextContents(), ['Key word', 'first', 'second']); assert.equal(await last.locator('li strong').first().textContent(), 'Key');
    // Own sections, and leaving halfway through typing.
    await page.click('text="Add your own notes"'); await page.keyboard.type('typed then left'); await go(page, '#/'); await go(page, '#/notes/cell-b'); await reads(page, 'typed then left');
    await page.locator('.lecture:has-text("typed then left") .edit').click(); await page.click('text="Delete this section"'); await page.click('text="Yes, delete it"'); assert.ok(!(await page.textContent('main')).includes('typed then left')); assert.deepEqual(page.problems, []);
  }),
  check('settings: colours, outfit, text size and animations show at once and are kept', async () => {
    const page = await open(browser); const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor); const first = await bg();
    await go(page, '#/settings'); assert.ok(await page.locator('text="Back to the original look"').isHidden());
    for (const [part, id] of [['theme', 'lavender'], ['mode', 'dark'], ['backdrop', 'stars'], ['wear', 'crown'], ['size', 'bigger'], ['motion', 'off']]) await page.locator(`[name=look-${part}][value=${id}]`).check();
    assert.equal(await page.locator('.look-stage .m-wear').count(), 1); await synced(page); await page.reload();
    assert.deepEqual(await page.evaluate(() => { const { theme, mode, backdrop, wear, size, motion } = document.documentElement.dataset; return [theme, mode, backdrop, wear, size, motion]; }), ['lavender', 'dark', 'stars', 'crown', 'bigger', 'off'], 'already there before the account loads');
    await page.waitForSelector('.look'); assert.equal(await bg(), 'rgb(38, 31, 48)'); assert.equal(await page.getAttribute('meta[name=theme-color]', 'content'), '#261f30');
    await go(page, '#/'); await page.waitForSelector('.brush .m-wear'); assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.m-eye')).animationName), 'none');
    await go(page, '#/settings'); await page.click('text="Back to the original look"'); await page.waitForTimeout(500); assert.equal(await bg(), first); assert.equal(await page.locator('.look-stage .m-wear').count(), 0); assert.deepEqual(page.problems, []);
  }),
  check('quiz: a wrong answer becomes a bug with a link to its notes, fixing it clears it', async () => {
    const page = await open(browser); const answers = await bank(page);
    await go(page, '#/quiz/lecture/clin-intro'); const count = 4; let stem, right;
    for (let n = 0; n < count; n++) { const q = await page.textContent('.stem'); if (n === 0) { stem = q; right = answers[q]; } await page.locator('.option').nth(await optionIs(page, answers[q], n > 0)).click(); if (n === 0) assert.match(await page.textContent('.feedback'), /Answer: /); await page.click('.feedback .button'); }
    await page.waitForSelector('text=3 out of 4'); await page.click('.go-over a'); await page.waitForSelector('h1:text-is("Introduction to clinical dentistry and the module")');
    await go(page, '#/'); assert.equal(await page.locator('.tooth .bug').count(), 1);
    await page.click('text=Clear 1 bug'); await page.waitForSelector('.stem'); assert.equal(await page.textContent('.stem'), stem);
    await page.keyboard.press(String(await optionIs(page, right) + 1)); await page.waitForSelector('.feedback.right');
    await page.keyboard.press('Enter'); await page.waitForSelector('text=1 out of 1');
    await go(page, '#/'); assert.equal(await page.locator('.tooth .bug').count(), 0); assert.deepEqual(page.problems, []);
  }),
  check('questions: by module and topic, 20 at a time, unseen ones first', async () => {
    const page = await open(browser); await go(page, '#/questions'); await page.click('summary:has-text("Enquire")'); await page.click('text="Health and inequality"'); await page.waitForSelector('text=/1 of 17/');
    await go(page, '#/quiz/topic/heart-blood'); await page.waitForSelector('text=/1 of 20/'); await go(page, '#/quiz/module/1253'); await page.waitForSelector('text=/1 of 20/'); await go(page, '#/quiz/topic/nope'); await page.waitForSelector('text=That page isn\'t here');
  }),
  check('sort by lecture: one choice for notes, questions and cards, with the uni\'s own numbers, kept after a reload', async () => {
    const page = await open(browser), texts = (css) => page.locator(css).allTextContents(), sorted = () => page.locator('[name=sort]:checked').getAttribute('value');
    await go(page, '#/notes'); assert.equal(await sorted(), 'topic'); await page.getByLabel('Lecture', { exact: true }).check();
    assert.equal(await page.evaluate(() => document.activeElement.value), 'lecture', 'the keyboard stays on the switch');
    const box = '.notes-module:has(summary:has-text("Dental and Biomedical Sciences"))'; if (!await page.locator(box).getAttribute('open').then((x) => x !== null)) await page.click(`${box} summary`);
    const anatomy = `${box} section:has(h3:text-is("Anatomy"))`; assert.equal((await texts(`${anatomy} > ul > li`)).length, 8);
    await page.waitForSelector(`${anatomy} >> text="Lecture 1: Anatomical terminology"`); assert.equal(await page.locator(`${anatomy} li.split:has(p:text-is("Lecture 2: Overview of the respiratory and cardiovascular system")) a`).count(), 3);
    await page.click(`${anatomy} >> text="Lecture 1: Anatomical terminology"`); await page.waitForSelector('.reading h1, h1'); await page.click('text="All lectures"'); await page.waitForSelector(anatomy);
    await go(page, '#/questions'); assert.equal(await sorted(), 'lecture'); await page.click('summary:has-text("Dental and Biomedical Sciences")');
    await page.click('text="Lecture 2: Overview of the respiratory and cardiovascular system"'); await page.waitForSelector('text=/Anatomy lecture 2, 1 of \\d+/');
    await go(page, '#/questions'); await page.click('.notes-module h4 >> text="Anatomy"'); await page.waitForSelector('text=/Anatomy, 1 of 20/');
    await go(page, '#/cards'); assert.equal(await sorted(), 'lecture'); await page.click('.toggle[data-id="1252"]'); await page.click('.toggle[data-id="anatomy"]');
    await page.click('.decks >> text="Lecture 1: Anatomical terminology"'); await page.waitForSelector('.card-front'); await page.waitForSelector('text=/Anatomy lecture 1/');
    await go(page, '#/cards'); await page.click('.toggle[data-id="1251"]'); await page.waitForSelector('.decks >> text="Lecture 3: Occupational health and wellbeing, and safety from infection in dentistry"'); // One series, so no extra step.
    await synced(page); await page.reload(); await page.waitForSelector('.decks'); assert.equal(await sorted(), 'lecture'); assert.equal((await saved(page)).settings.sort, 'lecture');
    await page.getByLabel('Topic', { exact: true }).check(); await go(page, '#/notes'); assert.equal(await sorted(), 'topic'); await go(page, '#/quiz/series/nope'); await page.waitForSelector('text=That page is'); assert.deepEqual(page.problems, []);
  }),
  check('notes, confidence, name, exam date and hidden tips survive a reload', async () => {
    const page = await open(browser); await write(page, 'an-trigem', 'V3 <b>mandibular</b>'); await page.click('.tip >> text=Got it'); assert.equal(await page.locator('.tip').count(), 0);
    await go(page, '#/topic/mouth-neck'); await page.getByLabel('Shaky').check();
    await go(page, '#/settings'); await page.fill('#name', 'Sam'); await page.fill('#exam', '2099-01-01'); await page.press('#exam', 'Tab');
    await page.reload(); await go(page, '#/notes/an-trigem'); await reads(page, 'V3 <b>mandibular</b>'); assert.equal(await page.locator('.tip').count(), 0); await go(page, '#/topic/mouth-neck');
    assert.ok(await page.locator('input[name=conf]').first().isChecked());
    await go(page, '#/'); assert.match(await page.textContent('.brush'), /Hi Sam, let's start!.*\d+ days until your exam/);
    assert.equal(await page.getAttribute('.brush .button', 'href'), '#/notes/an-tongue', 'a shaky topic is suggested');
    await page.click('text="Hide this"'); await go(page, '#/settings'); await page.click('text=Show the tips again'); await go(page, '#/'); assert.equal(await page.locator('.start-here').count(), 1); await go(page, '#/notes/an-trigem'); assert.equal(await page.locator('.tip').count(), 1);
    await synced(page); await page.reload(); await page.waitForSelector('.tip'); // Still showing on the next visit.
  }),
  check('cards: Anki buttons, waits, counts, keys and undo, 50 new ones a day for each module and more on request', async () => {
    const page = await open(browser); await go(page, '#/cards');
    assert.equal(await page.textContent('.actions .button'), 'Study 200 cards'); assert.deepEqual(await page.locator('.decks tbody .new').allTextContents(), ['New 50', 'New 50', 'New 50', 'New 50']);
    await page.click('.actions .button'); assert.match(await page.textContent('.totals'), /^200 new0 learning0 due$/);
    const first = await page.textContent('.card-front');
    await page.keyboard.press('Space'); await page.waitForSelector('.rates');
    assert.deepEqual(await page.locator('.rate').allTextContents(), ['<1mAgain', '<6mHard', '<10mGood', '4dEasy']);
    await page.keyboard.press('3'); assert.match(await page.textContent('.totals'), /^199 new1 learning0 due$/);
    await page.keyboard.press('z'); assert.equal(await page.textContent('.card-front'), first); assert.match(await page.textContent('.totals'), /^200 new0 learning/);
    await go(page, '#/cards'); await page.click('.decks >> text="Dental and Biomedical Sciences"'); await page.waitForSelector('.card-front'); assert.match(await page.textContent('.totals'), /^50 new/);
    for (let n = 0; n < 50; n++) { await page.click('text=Show answer'); await page.click('.rate.easy'); }
    await page.waitForSelector('text=Deck finished for now'); assert.match(await page.textContent('.finish'), /[\d,]+ more are waiting/);
    await go(page, '#/cards'); assert.equal(await page.textContent('.actions .button'), 'Study 150 cards', 'the other modules keep their own 50');
    await page.goBack(); await page.click('text=Learn 20 more'); await page.waitForSelector('.card-front'); assert.match(await page.textContent('.totals'), /^20 new/);
    await go(page, '#/cards'); assert.equal(await page.textContent('.actions .button'), 'Study 170 cards');
    assert.deepEqual(page.problems, []);
  }),
  check('cards: a card marked Again comes back, and a due card shows as due', async () => {
    const page = await open(browser);
    await go(page, '#/cards/study/lecture/enq-intro'); await page.click('text=Show answer'); await page.click('.rate.again');
    await page.waitForSelector('.totals .learn'); await synced(page); assert.equal(Object.values((await saved(page)).c)[0].s, 'learn');
    for (let n = 0; n < 3; n++) { await page.click('text=Show answer'); await page.click('.rate.easy'); }
    await page.waitForSelector('.totals .learn.on'); await page.click('text=Show answer'); await page.click('.rate.good'); await page.click('text=Show answer'); await page.click('.rate.good');
    await page.waitForSelector('text=comes back tomorrow');
    await change(page, "(s) => { for (const c of Object.values(s.c)) c.due -= 1; }"); await page.reload(); await page.waitForSelector('.totals .due.on');
  }),
  check('cards: decks open down to lectures, and the daily number can be changed', async () => {
    const page = await open(browser); await go(page, '#/cards'); assert.equal(await page.locator('.decks tbody tr').count(), 4);
    await page.click('.toggle[data-id="1254"]'); await page.click('.toggle[data-id="communities"]'); assert.equal(await page.locator('.decks tbody tr').count(), 12);
    await page.click('.decks >> text="The Enquire module and its assessments"'); await page.waitForSelector('.card-front'); assert.match(await page.textContent('.totals'), /^4 new/);
    await go(page, '#/settings'); await page.locator('[name=pace][value="100"]').check(); await go(page, '#/cards'); assert.equal(await page.textContent('.actions .button'), 'Study 400 cards');
    await synced(page); await page.reload(); await page.waitForSelector('.decks'); assert.equal(await page.textContent('.actions .button'), 'Study 400 cards'); assert.deepEqual(page.problems, []);
  }),
  check('new cards a day: they can write their own number, and a silly one is not saved', async () => {
    const page = await open(browser); await go(page, '#/settings'); assert.equal(await page.isVisible('#pace-own'), false);
    await page.getByLabel('My own', { exact: true }).check(); await page.fill('#pace-own', '35'); await page.press('#pace-own', 'Tab'); await page.waitForSelector('text=/At 35 a day/');
    for (const bad of ['0', '501', '2.5', '']) { await page.fill('#pace-own', bad); await page.press('#pace-own', 'Tab'); await page.waitForSelector('text=Write a whole number from 1 to 500.'); assert.equal((await saved(page)).settings.pace, 35, bad); }
    await go(page, '#/cards'); assert.equal(await page.textContent('.actions .button'), 'Study 140 cards');
    await synced(page); await page.reload(); await page.waitForSelector('.decks'); await go(page, '#/settings'); assert.ok(await page.getByLabel('My own', { exact: true }).isChecked()); assert.equal(await page.inputValue('#pace-own'), '35');
    await page.locator('[name=pace][value="50"]').check(); assert.equal(await page.isVisible('#pace-own'), false); await go(page, '#/cards'); assert.equal(await page.textContent('.actions .button'), 'Study 200 cards'); assert.deepEqual(page.problems, []);
  }),
  check('exams: several dates, the next one counts down, and one can be removed', async () => {
    const page = await open(browser), on = (days) => { const d = new Date(Date.now() + days * 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
    await change(page, `(s) => { s.settings.examDate = '${on(90)}'; }`); await go(page, '#/settings'); assert.equal(await page.inputValue('#exam'), on(90), 'the date saved before is still there');
    for (const [n, name, days] of [[2, 'Practice exam', 12], [3, 'Last one', -4]]) { await page.click('text=Add another exam'); await page.fill(`#exam-name-${n}`, name); await page.fill(`#exam-${n}`, on(days)); await page.press(`#exam-${n}`, 'Tab'); }
    await go(page, '#/'); assert.match(await page.textContent('.brush'), /12 days until Practice exam/);
    await go(page, '#/progress'); assert.deepEqual(await page.locator('.countdown li > :last-child').allTextContents(), ['12 days', '90 days']);
    await synced(page); await page.reload(); await page.waitForSelector('.countdown'); await go(page, '#/settings'); assert.equal(await page.locator('.exam').count(), 3);
    await page.click('[aria-label="Remove exam 2"]'); assert.equal(await page.locator('.exam').count(), 2); await go(page, '#/'); assert.match(await page.textContent('.brush'), /90 days until your exam/);
    await go(page, '#/settings'); await page.click('[aria-label="Remove exam 2"]'); await page.click('[aria-label="Remove exam 1"]'); assert.equal(await page.inputValue('#exam'), ''); await go(page, '#/'); assert.doesNotMatch(await page.textContent('.brush'), /days? until|is today/); assert.deepEqual(page.problems, []);
  }),
  check('my log: study time, marks, practicals and a to-do list can be added, changed, deleted and brought back', async () => {
    const page = await open(browser), kind = (name) => page.getByLabel(name, { exact: true }).check(), numbers = () => page.locator('.numbers strong').allTextContents(); await go(page, '#/progress'); await page.click('text="My log"');
    await kind('Study time'); await page.fill('#what', 'Read <b>chapter 1</b>'); await page.fill('#mins', '95'); await page.selectOption('#module', '1252'); await page.click('text="Add to my log"'); await page.waitForSelector('.log >> text=Read <b>chapter 1</b>'); await page.waitForSelector('text=/1h 35m, .*Dental and Biomedical/');
    await kind('Mark'); await page.fill('#what', 'Quiz'); await page.fill('#got', '21'); await page.fill('#of', '20'); await page.click('text="Add to my log"'); await page.waitForSelector("text=Your mark can't be more than the total."); await page.fill('#got', '17'); await page.fill('#note', 'Sugars'); await page.click('text="Add to my log"'); await page.waitForSelector('text=/17 out of 20/');
    await kind('Practical'); await page.fill('#what', 'Hand washing'); await page.click('text="Add to my log"'); await kind('To do'); assert.equal(await page.inputValue('#day'), ''); await page.fill('#what', 'Email my tutor'); await page.click('text="Add to my list"'); await page.waitForSelector('.to-do >> text=Email my tutor');
    assert.deepEqual(await numbers(), ['1h 35m', '1h 35m', '85%', '1']);
    await page.click('[aria-label="Tick off Email my tutor"]'); assert.equal(await page.locator('.to-do').count(), 0); await page.click('text="Not done yet"'); await page.waitForSelector('.to-do >> text=Email my tutor');
    await page.click('[aria-label="Edit Quiz"]'); assert.equal(await page.inputValue('#note'), 'Sugars'); await page.fill('#got', '10'); await page.click('text="Save changes"'); await page.waitForSelector('text=/10 out of 20/'); assert.equal(await page.locator('.log >> text="Quiz"').count(), 1);
    await page.click('[aria-label="Delete Quiz"]'); assert.equal(await page.locator('.log >> text="Quiz"').count(), 0); await page.click('text="Undo"'); await page.waitForSelector('text=/10 out of 20/'); await page.waitForSelector('text="Sugars"'); await page.click('[aria-label="Delete Hand washing"]');
    await synced(page); await page.reload(); await page.waitForSelector('.log'); assert.deepEqual(await numbers(), ['1h 35m', '1h 35m', '50%', '1']); assert.equal(await page.locator('.log li').count(), 3);
    await go(page, '#/progress'); assert.match(await page.textContent('.weeks'), /Study time logged1h 35m0/); assert.match(await page.textContent('.meters'), /1h 35m logged/); assert.deepEqual(page.problems, []);
  }),
  check('search: cards and questions are found, opened, and practised on their own', async () => {
    const page = await open(browser);
    await go(page, '#/cards'); await page.fill('#find', 'zzzz'); await page.waitForSelector('text=/Nothing found/'); await page.fill('#find', 'peritubular dentine'); await page.waitForSelector('text=/Found \\d+ cards?/');
    const found = await page.locator('.found li').count(); assert.equal(await page.locator('.decks').isVisible().catch(() => false), false); assert.equal(await page.locator('.told').first().isVisible(), false); await page.locator('.found summary').first().click(); assert.ok(await page.locator('.told').first().isVisible());
    await page.click('text="Study these cards"'); await page.waitForSelector('.card-front'); assert.match(await page.textContent('.totals'), new RegExp(`^${found} new`)); await page.goBack(); await page.waitForSelector('.found li'); assert.equal(await page.inputValue('#find'), 'peritubular dentine', 'the search is still there');
    await page.fill('#find', ''); await page.waitForSelector('.decks');
    await go(page, '#/questions'); await page.fill('#find', 'peritubular'); await page.waitForSelector('text=/Found \\d+ questions?/'); const asked = await page.locator('.found summary strong').allTextContents();
    await page.click('text="Answer these questions"'); await page.waitForSelector('.option'); assert.ok(asked.includes((await page.locator('h1').first().textContent()).trim()), 'it asks one that was found');
    await go(page, '#/quiz/find/zzzz'); await page.waitForTimeout(200); await go(page, '#/cards/study/find/zzzz'); await page.waitForTimeout(200); assert.deepEqual(page.problems, []);
  }),
  check('own cards: add, edit, study and delete', async () => {
    const page = await open(browser); await go(page, '#/cards/mine');
    await page.fill('#front', 'Why?'); await page.fill('#back', 'Because <i>so</i>'); await page.click('button:text-is("Add card")'); await page.waitForSelector('text=Because <i>so</i>');
    await page.click('text=Edit'); await page.fill('#back', 'Changed'); await page.click('text=Save card'); await page.waitForSelector('.review >> text=Changed');
    await go(page, '#/cards'); await page.click('text="My cards"'); assert.equal(await page.textContent('.card-front'), 'Why?');
    await go(page, '#/cards/mine'); await page.click('text=Delete'); assert.equal(await page.locator('.review li').count(), 0);
  }),
  check('Anki export downloads, with the student\'s own cards', async () => {
    const page = await open(browser);
    for (const name of ['one', 'two']) {
      if (name === 'two') { await go(page, '#/cards/mine'); await page.fill('#front', 'Mine & <only>'); await page.fill('#back', 'Line one\nLine two'); await page.click('button:text-is("Add card")'); }
      await go(page, '#/cards/export');
      const [d] = await Promise.all([page.waitForEvent('download'), page.click('text=/Download [\\d,]+ cards for Anki/')]);
      assert.equal(d.suggestedFilename(), 'Thirty-two Year 1 Semester 1.apkg'); await d.saveAs(`${out}/${name}.apkg`);
    }
    await page.waitForSelector('text=Now open the file'); assert.deepEqual(page.problems, []);
  }),
  check('label the diagram: 7 parts, scored', async () => {
    const page = await open(browser); await go(page, '#/quiz/label');
    for (let n = 0; n < 7; n++) { await page.waitForSelector('.diagram'); await page.locator('.option').first().click(); await page.click('.feedback .button'); }
    assert.match(await page.textContent('h1'), /\d out of 7/);
  }),
  check('mocks: several at once, resume, marked answers, and look back after a reload', async () => {
    const page = await open(browser); const answers = await bank(page);
    await go(page, '#/mocks'); assert.match(await page.textContent('.choice.main'), /Full80 questions, 2 hours/); await page.locator('.choice').first().click(); await page.waitForSelector('.timer');
    const total = await page.locator('.grid button').count(); let right = 0; assert.equal(total, 20); assert.match(await page.textContent('.timer'), /^(30:00|29:5\d)$/);
    for (let n = 0; n < total; n++) {
      const a = answers[await page.textContent('.stem')];
      if (n % 3 !== 2) { const want = n % 3 === 0; await page.locator('.option').nth(await optionIs(page, a, want)).click(); if (want) right++; }
      if (n === 1) await page.click('button:text-is("Flag")');
      if (n === 4) { await page.reload(); await page.waitForSelector('text=Question 5 of'); assert.equal(await page.locator('.answered').count(), 4, 'answers kept'); }
      if (n < total - 1) await page.click('.actions >> text="Next"');
    }
    const blank = Math.floor(total / 3), wrong = total - right - blank;
    await go(page, '#/mocks'); await page.click('text="Or just one module"'); await page.click('.more-mocks .choice:has-text("Enquire")'); await page.waitForSelector('.timer'); assert.equal(await page.locator('.grid button').count(), 50); assert.match(await page.textContent('.timer'), /^(1:00:00|60:00|59:5\d)$/);
    await go(page, '#/mocks'); assert.equal(await page.locator('.going li').count(), 2, 'two mocks on the go'); assert.match(await page.textContent('.going'), /Mock 2: Enquire/);
    await page.locator('.going li', { hasText: 'Mock 1' }).getByText('Carry on').click();
    await page.click('text=Finish the mock'); assert.match(await page.textContent('.confirm'), new RegExp(`${blank} questions not answered`)); await page.evaluate(() => scrollTo(0, 9999)); await page.click('.confirm .button');
    await page.waitForSelector('text=Your answers'); assert.equal(await page.textContent('h1'), `${right} out of ${total}`); assert.equal(await page.evaluate(() => scrollY), 0, 'the score is in view');
    const id = page.url().split('/').pop(); await page.reload(); await page.waitForSelector('text=Your answers');
    assert.equal(await page.locator('.answer').count(), total); assert.equal(await page.locator('.answer .option.right .verdict').count(), total, 'right answer labelled on every question');
    assert.equal(await page.locator('.answer .option.wrong .verdict').count(), wrong); assert.equal(await page.locator('.marked .blank').count(), blank); assert.equal(await page.locator('.answer .go-over').count(), wrong + blank);
    await page.click('text=/^Flagged/'); assert.equal(await page.locator('.answer').count(), 1); await page.click('text=/^To go over/'); assert.equal(await page.locator('.answer').count(), wrong + blank);
    const m = (await saved(page)).mocks[id]; assert.equal(m.by['1252'].n, total / 2);
    await page.click('text=Take it again'); await page.waitForSelector('.timer'); assert.equal(await page.locator('.grid button').count(), total); assert.equal(await page.locator('.answered').count(), 0);
    await go(page, '#/progress'); assert.equal(await page.locator('.columns li').count(), 1); assert.ok(await page.locator('h2:text-is("Go over these next")').count()); assert.deepEqual(page.problems, []);
  }),
  check('mocks: the clock pauses when you leave, and time running out submits it', async () => {
    const page = await open(browser); await go(page, '#/mocks'); await page.locator('.choice').first().click(); await page.locator('.option').first().click(); await page.waitForTimeout(1500);
    const hash = new URL(page.url()).hash; await go(page, '#/mocks'); const left = Object.values((await saved(page)).mocks)[0].left; await page.waitForTimeout(1500);
    assert.equal(Object.values((await saved(page)).mocks)[0].left, left);
    await change(page, '(s) => { Object.values(s.mocks)[0].left = 500; }'); await page.reload(); await go(page, hash); await page.waitForSelector('text=Your answers');
  }),
  check('mocks: an unfinished one can be deleted', async () => {
    const page = await open(browser); await go(page, '#/mocks'); await page.locator('.choice').first().click(); await page.waitForSelector('.timer'); await go(page, '#/mocks');
    await page.click('.going >> text=Delete'); await page.click('text=Yes, delete it'); assert.equal(await page.locator('.going').count(), 0);
  }),
  check('backup downloads and restores on another device', async () => {
    const page = await open(browser); await write(page, 'cell-a', 'backup me'); await go(page, '#/settings');
    const [d] = await Promise.all([page.waitForEvent('download'), page.click('text=Download my data')]); const file = await d.path();
    const other = await open(browser); await go(other, '#/settings');
    await other.setInputFiles('#backup', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('nope') }); await other.waitForSelector('text=isn\'t a backup');
    await other.setInputFiles('#backup', { name: 'b.json', mimeType: 'application/json', buffer: readFileSync(file) }); await other.waitForSelector('text=Backup restored');
    await go(other, '#/notes/cell-a'); await reads(other, 'backup me');
  }),
  check('opens and works with no connection after one visit', async () => {
    const page = await open(browser);
    await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(800);
    await page.context().setOffline(true); await page.reload(); await page.waitForSelector('.mouth');
    await go(page, '#/quiz/topic/cells'); await page.locator('.option').first().click(); assert.equal(Object.keys((await saved(page)).q).length, 1); await go(page, '#/notes/blood'); await page.waitForSelector('.lecture');
  }),
  check('keyboard: arrow keys move along the teeth, Enter opens', async () => {
    const page = await open(browser);
    await page.locator('.upper .tooth').first().focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('Enter');
    assert.match(await page.textContent('.upper .mouth-topic'), /Cells and transport/);
  }),
]);
await browser.close();
