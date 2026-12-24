// Makes the home-screen icons from icons/icon.svg.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
const svg = readFileSync('icons/icon.svg', 'utf8');
const browser = await chromium.launch({ channel: 'chrome' });
await Promise.all([180, 192, 512].map(async (n) => {
  const page = await browser.newPage({ viewport: { width: n, height: n } });
  await page.setContent(`<style>*{margin:0}svg{display:block;width:${n}px;height:${n}px}</style>${svg}`);
  await page.screenshot({ path: `icons/icon-${n}.png` });
}));
await browser.close();
