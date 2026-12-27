// Screenshots of the mock-ups in index.html: node docs/frames/shots.mjs
import { chromium } from 'playwright-core';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const dir = path.dirname(fileURLToPath(import.meta.url));
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || '/usr/bin/chromium', headless: true });
const page = await browser.newPage({ viewport: { width: 1340, height: 900 }, deviceScaleFactor: 1.5 });
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto('file://' + path.join(dir, 'index.html'));
await page.waitForTimeout(600);
for (const id of ['figB', 'figA', 'figD', 'figC']) await page.locator('#' + id).screenshot({ path: path.join(dir, id + '.png') });
await browser.close();
