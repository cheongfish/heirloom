// Allow the probe commands a task is waiting on, as the person would in the dashboard: open the
// task, press 허락하고 실행, confirm 실행. Takes no screenshots; the GIF does not show this.
// usage: PLAYWRIGHT_CORE=... CHROMIUM=... node permit.mjs <task url>
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [, , url] = process.argv;
/** @type {any} */
const pw = await import(pathToFileURL(path.join(/** @type {string} */ (process.env.PLAYWRIGHT_CORE), 'index.mjs')).href);
const { chromium } = pw.default ?? pw;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM, headless: true });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await page.goto(url);
await page.getByRole('button', { name: '허락하고 실행', exact: true }).click({ timeout: 60_000 });
await page.locator('dialog.hl-dialog').getByRole('button', { name: '실행', exact: true }).click();
await page.getByRole('button', { name: '허락하고 실행', exact: true }).waitFor({ state: 'detached', timeout: 60_000 });
console.log('allowed');
await browser.close();
