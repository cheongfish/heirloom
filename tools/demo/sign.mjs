// Open the dashboard task in a window like xdg-open would, read the tabs, judge every step, sign, close.
// A step asked in 줄 짚기 is answered with the right line, read from the task's explain.json under
// $HEIRLOOM_HOME (a demo shortcut, not how a person finds it).
// Each screenshot is saved as <outDir>/<nnn>-<hold seconds>-<label>.png; build-gif.py reads the hold
// from the name (1 means 0.9 s).
// The selectors below follow the dashboard's judge screen as of 2026-12-10 (SEED tabs and switch, judgment
// bar). Update them when that screen changes.
// usage: PLAYWRIGHT_CORE=... CHROMIUM=... HEIRLOOM_HOME=... node sign.mjs <task url> <out dir>
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [, , url, outDir] = process.argv;
const taskId = /** @type {string} */ (new URL(url).pathname.split('/').at(-1));
/** @type {{ steps: { id: string, anchors?: { file: string, changed: number[] }[] }[] }} */
const explain = JSON.parse(await readFile(path.join(/** @type {string} */ (process.env.HEIRLOOM_HOME), 'tasks', taskId, 'explain.json'), 'utf8'));
const CDP_PORT = Number(process.env.DEMO_CDP_PORT ?? 9334);
/** @type {any} */
const pw = await import(pathToFileURL(path.join(/** @type {string} */ (process.env.PLAYWRIGHT_CORE), 'index.mjs')).href);
const { chromium } = pw.default ?? pw;
const proc = spawn(/** @type {string} */ (process.env.CHROMIUM), ['--headless=new', `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${outDir}/../profile`, '--no-first-run', '--window-size=1280,800', '--force-device-scale-factor=1', url], { stdio: 'ignore' });
/** @type {any} */
let browser;
for (let i = 0; i < 50 && !browser; i++) { try { browser = await chromium.connectOverCDP(`http://127.0.0.1:${CDP_PORT}`); } catch { await new Promise((r) => setTimeout(r, 200)); } }
const ctx = browser.contexts()[0];
/** @type {any} */
let page;
for (let i = 0; i < 50 && !page; i++) { page = ctx.pages().find((/** @type {any} */ p) => p.url().includes('/t/')); if (!page) await new Promise((r) => setTimeout(r, 200)); }
await page.setViewportSize({ width: 1280, height: 800 });
let n = 0;
const shot = async (/** @type {string} */ label, hold = 1) => { await page.waitForTimeout(250); await page.screenshot({ path: `${outDir}/${String(++n).padStart(3, '0')}-${hold}-${label}.png` }); };
/** @type {string[]} */
const errors = [];
page.on('pageerror', (/** @type {Error} */ e) => errors.push(e.message));
await page.locator('.hl-x-nav').waitFor({ timeout: 60_000 });
await shot('open', 2);
const tab = (/** @type {string} */ name) => page.locator('.hl-x-nav').getByRole('tab', { name: new RegExp(`^${name}`) });
const after = page.getByRole('radio', { name: '수정 후', exact: true });
if (await after.count()) { await after.click(); await shot('after', 3); }
await tab('이해 점검').click();
const panel = page.locator('.hl-x-panel');
/** @type {Set<string>} */
const seen = new Set();
for (let guard = 0; guard < 16; guard++) {
  const pick = panel.locator('.hl-x-pick');
  if (await pick.count()) {
    // 줄 짚기: show the changed lines, then click the first changed line of the step's answer.
    await shot('pick', 2);
    const id = /** @type {string} */ (await pick.getAttribute('aria-labelledby')).replace(/^pick-/, '');
    const anchor = explain.steps.find((s) => s.id === id)?.anchors?.[0];
    if (!anchor) throw new Error(`no 줄 짚기 answer for step ${id}`);
    const line = pick.locator(`.hl-x-pick-ln[data-key="pick:${anchor.file}:${anchor.changed[0]}"]`);
    await line.hover();
    await shot('pick-hover', 1);
    await line.click();
    await panel.locator('.hl-x-pick-result').waitFor();
    continue;
  }
  const step = panel.locator('.hl-x-step:not(.hl-x-extra)');
  const label = (await step.count()) ? await step.first().getAttribute('aria-label') : null;
  if (label && !seen.has(label)) {
    // linger on the step's text and code before judging it
    seen.add(label);
    await shot('step', 2);
  }
  const pending = panel.getByRole('button', { name: '이해함', exact: true });
  const checked = panel.getByRole('button', { name: '확인함', exact: true });
  const target = (await pending.count()) && (await pending.first().getAttribute('aria-pressed')) !== 'true' ? pending.first() : (await checked.count()) && (await checked.first().getAttribute('aria-pressed')) !== 'true' ? checked.first() : null;
  if (!target) {
    // move to the next unjudged step via the step buttons, if any
    let moved = false;
    for (const b of await page.getByRole('button', { name: /^\d+단계|^설명 안 된 줄 \d+/ }).all()) {
      const t = await b.innerText();
      if (!/✓/.test(t) && (await b.getAttribute('aria-current')) !== 'step') { await b.click(); moved = true; break; }
    }
    if (!moved) break;
    continue;
  }
  await target.click();
  await shot('judge', 1);
}
if (!(await page.locator('#judge-submit').isEnabled())) {
  console.log('save disabled:', await page.locator('#judge-save-why').textContent());
}
if (await tab('결정 기록').count()) { await tab('결정 기록').click(); await shot('records', 2); }
await page.locator('#judge-submit').click();
const dialog = page.locator('dialog.hl-dialog');
await dialog.waitFor({ timeout: 30_000 });
await shot('close-offer', 3);
const closed = page.waitForEvent('close', { timeout: 3000 }).then(() => true, () => false);
await dialog.getByRole('button', { name: '닫기' }).click();
console.log('closed:', await closed, 'errors:', errors);
await browser.close().catch(() => {});
proc.kill();
