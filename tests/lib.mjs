import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
export { assert };
// The ?emulator part keeps every test on the local test database. Without it a test would use the real one.
export const BASE = 'http://localhost:4173/?emulator';
export const launch = () => chromium.launch({ channel: 'chrome', headless: true });
// Everything runs on the local Firebase test database, never the real one.
export const who = () => `t${Date.now()}${Math.floor(Math.random() * 1e6)}@example.com`;
export const pass = 'test-pass-123';
export const synced = (page) => page.waitForFunction(() => document.querySelector('.sync').textContent === 'Saved to your account');
export async function enter(page, email, { create = false, password = pass } = {}) {
  if (create && await page.locator('text=New here?').count()) await page.click('text=New here?');
  await page.fill('#email', email); await page.fill('#password', password);
  await page.click(`button:text-is("${create ? 'Create account' : 'Sign in'}")`);
}
export const inside = (page) => page.waitForSelector('body:not(.signed-out) main h1');
// Opens the site in its own browser profile. By default with a new account; { email } signs in to one that exists; { email: null } stays signed out.
export async function open(browser, options = {}, { email } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...options });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.problems = [];
  page.on('pageerror', (e) => page.problems.push(`error: ${e.message}`));
  // The test database sometimes drops a connection when busy. Firebase reconnects by itself, so only that is ignored.
  const dropped = (m) => /WebChannelConnection RPC .* transport errored/.test(m.text()) || (/Failed to load resource/.test(m.text()) && m.location().url.startsWith('http://127.0.0.1:8080/'));
  page.on('console', (m) => { if (!dropped(m) && ['error', 'warning'].includes(m.type())) page.problems.push(`${m.type()}: ${m.text()}`); });
  await page.goto(BASE);
  await page.waitForSelector('#email');
  if (email === null) return page;
  await enter(page, email || who(), { create: !email });
  await inside(page); await synced(page);
  return page;
}
export const saved = (page) => page.evaluate(async () => (await import('/js/store.js')).getState());
// Changes the saved progress directly, for example to make a card due.
export async function change(page, fn) {
  await page.evaluate(`import('/js/store.js').then((m) => { const s = structuredClone(m.getState()); (${fn})(s); m.save(s); })`);
  await synced(page);
}
export const go = async (page, hash) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(120); };
// Adds own notes to a lecture, and waits for a line to show in them.
export async function write(page, lecture, text) { await go(page, `#/notes/${lecture}`); await page.click('text="Add your own notes"'); await page.keyboard.type(text); await page.click('.done'); await page.waitForSelector('.editing', { state: 'detached' }); }
export const reads = (page, text, timeout = 20000) => page.waitForFunction((t) => [...document.querySelectorAll('.points li:not(.line)')].some((x) => x.textContent === t), text, { timeout });
export const bank = async (page) => page.evaluate(async () => {
  const all = await Promise.all(['1251', '1252', '1253', '1254'].map((c) => fetch(`content/year1/semester1/${c}.json`).then((r) => r.json())));
  return Object.fromEntries(all.flatMap((m) => m.topics.flatMap((t) => t.questions.map((q) => [q.q, q.a]))));
});
export const check = async (name, fn) => { try { await fn(); console.log(`ok    ${name}`); } catch (e) { process.exitCode = 1; console.log(`FAIL  ${name}\n      ${String(e.message).split('\n').slice(0, 60).join('\n      ')}`); } };
