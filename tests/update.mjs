// Publishes pretend updates to a browser that already holds the old version, with the live site's own rule that files may be reused for ten minutes.
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { launch, check, assert } from './lib.mjs';
const types = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', svg: 'image/svg+xml', wasm: 'application/wasm', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };
const browser = await launch();
// One pretend live site. publish(n) changes a file and the number in sw.js.
async function site() {
  let version = 1;
  const server = createServer((req, res) => {
    const path = req.url.split('?')[0].replace(/\/$/, '/index.html'), file = new URL(`..${path}`, import.meta.url);
    if (!existsSync(file)) return res.writeHead(404).end();
    let body = readFileSync(file);
    if (path === '/js/logic.js') body = Buffer.from(`${body}\nexport const VERSION = ${version};`);
    if (path === '/sw.js') body = Buffer.from(String(body).replace(/thirty-two-\d+/, `thirty-two-test${version}`));
    const tag = `"${createHash('sha1').update(body).digest('hex')}"`, head = { 'Content-Type': types[path.split('.').pop()] || 'text/plain', 'Cache-Control': 'max-age=600', ETag: tag };
    return req.headers['if-none-match'] === tag ? res.writeHead(304, head).end() : res.writeHead(200, head).end(body);
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  const page = await (await browser.newContext()).newPage(); page.setDefaultTimeout(15000); page.loads = 0; page.on('load', () => { page.loads++; });
  const ready = () => page.waitForSelector('#email');
  const runs = async () => { await ready(); return page.evaluate(async () => (await import(new URL('js/logic.js', document.baseURI).href)).VERSION); };
  const becomes = async (n) => { for (let i = 0; i < 100; i++) { if (await runs().catch(() => 0) === n) return; await page.waitForTimeout(100); } assert.fail(`still not on version ${n}`); };
  await page.goto(`http://localhost:${server.address().port}/?emulator`); await ready();
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated'); await page.reload(); await ready(); await page.waitForTimeout(500);
  assert.equal(page.loads, 2, 'a first visit is not reloaded'); assert.equal(await runs(), 1);
  return { page, runs, becomes, publish: (n) => { version = n; }, end: () => server.close() };
}
await Promise.all([
  check('an update shows on the very next visit', async () => {
    const { page, becomes, publish, runs, end } = await site();
    publish(2); await page.reload(); await becomes(2); await page.waitForTimeout(1500); const { loads } = page; await page.waitForTimeout(1500); assert.equal(page.loads, loads, 'it settles down'); assert.equal(await runs(), 2);
    publish(3); await page.reload(); await becomes(3); end();
  }),
  check('a page left open moves on by itself when nobody is using it', async () => {
    const { page, becomes, publish, end } = await site();
    publish(2); await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await becomes(2); end();
  }),
  check('someone in the middle of something is not interrupted, and gets it when they change page', async () => {
    const { page, becomes, publish, runs, end } = await site();
    await page.fill('#email', 'half typed'); await page.press('#email', 'End'); publish(2); await page.evaluate(() => { window.moved = new Promise((done) => { navigator.serviceWorker.addEventListener('controllerchange', done); }); document.dispatchEvent(new Event('visibilitychange')); return window.moved.then(() => true); });
    await page.waitForTimeout(500); assert.equal(await runs(), 1); assert.equal(await page.inputValue('#email'), 'half typed');
    await page.evaluate(() => { location.hash = '#/cards'; }); await becomes(2); end();
  }),
]);
await browser.close();
process.exit();
