// Captures every screen of the fixtures tools/gallery/fixtures.mjs wrote, at 1440 and 1024
// pixels wide, with the real dashboard server. Writes <out>/<shot>@<width>.png, a full-height
// <shot>@<width>-full.png when the page or its panel scrolls, gallery.html showing them all,
// and metrics.json with the horizontal overflow of each shot.
//
//   PLAYWRIGHT_CORE=<playwright-core dir> CHROMIUM=<chrome binary> \
//     node tools/gallery/capture.mjs <fixtures dir> <out dir>
//
// For each width the server runs on HEIRLOOM_PORT (default 17392) with HEIRLOOM_HOME set to a fresh
// copy of <fixtures dir>/home in <out dir>/home, and is stopped by its pid. The last shots save
// (sign a task, discard another) on that copy; the fixtures stay as they were. A port already in use
// is reported, not taken over.

import { spawn } from 'node:child_process';
import { cp, mkdir, open, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const MAIN = path.join(REPO_ROOT, 'skills', 'using-heirloom', 'dashboard', 'main.mjs');
const WIDTHS = [1440, 1024];
const HEIGHT = 900;
const FULL_MAX = 6000;

/**
 * One screen to capture: a URL, then clicks in order.
 * @typedef {object} Shot
 * @property {string} id file name stem
 * @property {string} label
 * @property {string} url path and hash
 * @property {string[]} clicks selectors clicked after the screen is ready
 * @property {'task' | 'page'} kind a task screen fits the window and scrolls its panel; the list scrolls as a page
 * @property {number} [scroll] how far down to scroll the panel after the clicks, from 0 to 1
 * @property {string} [waitFor] a selector to wait for after the clicks
 */

/**
 * @param {import('./fixtures.mjs').FixtureTask[]} tasks
 * @param {Record<string, number>} stepCounts steps and unexplained changes per task waiting for judgment
 * @returns {Shot[]}
 */
function planShots(tasks, stepCounts) {
  /** @type {Shot[]} */
  const shots = [
    { id: 'list', label: '전체 목록', url: '/', clicks: [], kind: 'page' },
    { id: 'list-repo', label: '전체 목록 / 저장소 dup만', url: '/', clicks: ['.hl-repo-filter button >> text="dup"'], waitFor: '.hl-repo-filter button[aria-pressed="true"]:not(:first-child)', kind: 'page' },
  ];
  for (const t of tasks) {
    const url = `/r/-/w/-/t/${t.taskId}`;
    const name = `${t.key} (${t.covers.join('; ')})`;
    if (t.screen === 'permit') {
      shots.push({ id: `${t.key}-permit`, label: `${name} · 탐침 실행 허락`, url: `${url}#permit`, clicks: [], kind: 'task' });
      shots.push({ id: `${t.key}-permit-confirm`, label: `${name} · 탐침 실행 허락 / 실행 확인 창`, url: `${url}#permit`, clicks: ['.hl-x-panel button:has-text("허락하고 실행")'], kind: 'task' });
      shots.push({ id: `${t.key}-overview`, label: `${name} · 개요`, url: `${url}#overview`, clicks: [], kind: 'task' });
      continue;
    }
    if (t.screen === 'finished') {
      shots.push({ id: `${t.key}-approval`, label: `${name} · 판정 내용`, url: `${url}#approval`, clicks: [], kind: 'task' });
      shots.push({ id: `${t.key}-approval-open`, label: `${name} · 판정 내용 / 자세히 펼침`, url: `${url}#approval`, clicks: ['#panel-approval .hl-x-more > summary'], kind: 'task' });
      shots.push({ id: `${t.key}-overview`, label: `${name} · 개요`, url: `${url}#overview`, clicks: [], kind: 'task' });
      continue;
    }
    shots.push({ id: `${t.key}-compare-before`, label: `${name} · 수정 전·후 / 수정 전`, url: `${url}#compare`, clicks: [], kind: 'task' });
    shots.push({ id: `${t.key}-compare-after`, label: `${name} · 수정 전·후 / 수정 후`, url: `${url}#compare`, clicks: ['[data-key="side:after"]'], kind: 'task' });
    if (t.tallCompare) shots.push({ id: `${t.key}-compare-after-scrolled`, label: `${name} · 수정 전·후 / 수정 후, 끝까지 내림`, url: `${url}#compare`, clicks: ['[data-key="side:after"]'], kind: 'task', scroll: 1 });
    if (!shots.some((s) => s.id.endsWith('-save-help'))) {
      shots.push({ id: `${t.key}-save-help`, label: `${name} · 저장 버튼이 비활성인 이유`, url: `${url}#compare`, clicks: ['.hl-x-save'], kind: 'task' });
    }
    const items = t.everyStep ? stepCounts[t.key] : 1;
    for (let i = 0; i < items; i++) {
      shots.push({ id: `${t.key}-steps-${i + 1}`, label: `${name} · 이해 점검 / 항목 ${i + 1}`, url: `${url}#steps`, clicks: [`[data-key="stepnav:${i}"]`], kind: 'task' });
    }
    if (!shots.some((s) => s.id.endsWith('-steps-evidence'))) {
      shots.push({ id: `${t.key}-steps-evidence`, label: `${name} · 이해 점검 / 항목 1, 실행 확인 펼침`, url: `${url}#steps`, clicks: ['[data-key="stepnav:0"]', '.hl-x-evidence > summary'], kind: 'task' });
    }
    if (!shots.some((s) => s.id.endsWith('-steps-understood'))) {
      shots.push({ id: `${t.key}-steps-understood`, label: `${name} · 이해 점검 / 항목 1 이해함 (진행 고리)`, url: `${url}#steps`, clicks: ['[data-key="stepnav:0"]', '.hl-x-pill--ok'], kind: 'task' });
    }
    if (!shots.some((s) => s.id.endsWith('-steps-revert'))) {
      shots.push({ id: `${t.key}-steps-revert`, label: `${name} · 이해 점검 / 항목 1 되돌림 (이유, spec 처리)`, url: `${url}#steps`, clicks: ['[data-key="stepnav:0"]', '.hl-x-pill--back'], kind: 'task' });
    }
    if (t.tall) shots.push({ id: `${t.key}-steps-1-scrolled`, label: `${name} · 이해 점검 / 항목 1, 반쯤 내림`, url: `${url}#steps`, clicks: [], kind: 'task', scroll: 0.5 });
    shots.push({ id: `${t.key}-decision`, label: `${name} · 결정 기록`, url: `${url}#decision`, clicks: [], kind: 'task' });
    shots.push({ id: `${t.key}-info`, label: `${name} · 작업 정보`, url: `${url}#info`, clicks: [], kind: 'task' });
    if (!shots.some((s) => s.id.endsWith('-danger'))) {
      shots.push({ id: `${t.key}-info-open`, label: `${name} · 작업 정보 / 변경 파일과 자세히 펼침`, url: `${url}#info`, clicks: ['.hl-x-files-fold > summary', '.hl-x-more > summary'], kind: 'task' });
      shots.push({ id: `${t.key}-danger`, label: `${name} · 작업 정보 / 위험 영역 펼침`, url: `${url}#info`, clicks: ['.hl-x-danger > summary'], kind: 'task' });
      shots.push({ id: `${t.key}-discard-confirm`, label: `${name} · 작업 정보 / 작업 폐기 확인 창`, url: `${url}#info`, clicks: ['.hl-x-danger > summary', '.hl-x-danger button'], kind: 'task' });
    }
  }
  // Saving shots: the first task signed (the close offer, a snackbar behind it) and the second discarded
  // (the snackbar). Neither task is shown again.
  const [signed, discarded] = tasks.filter((t) => t.screen === 'judge');
  const at = (/** @type {import('./fixtures.mjs').FixtureTask} */ t) => `/r/-/w/-/t/${t.taskId}`;
  const understood = Array.from({ length: stepCounts[signed.key] }, (_, i) => [`[data-key="stepnav:${i}"]`, '.hl-x-pill--ok']).flat();
  shots.push({ id: `${signed.key}-signed`, label: `${signed.key} · 서명하고 저장 후 닫기 제안`, url: `${at(signed)}#steps`, clicks: [...understood, '#judge-submit'], waitFor: 'dialog.hl-dialog', kind: 'task' });
  shots.push({ id: `${discarded.key}-discarded`, label: `${discarded.key} · 작업 폐기 후 알림`, url: `${at(discarded)}#info`, clicks: ['.hl-x-danger > summary', '.hl-x-danger button', 'dialog.hl-dialog button[value="ok"]'], waitFor: '.hl-snackbars .seed-snackbar__root', kind: 'task' });
  return shots;
}

/** @param {string} base */
async function healthy(base) {
  try {
    const res = await fetch(`${base}__heirloom/health`);
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Start the dashboard on a fresh copy of the fixture home in <out>/home; its output is added to
 * <out>/server.log.
 * @param {string} fixtureHome @param {number} port @param {string} out
 */
async function startServer(fixtureHome, port, out) {
  const base = `http://127.0.0.1:${port}/`;
  if (await healthy(base)) throw new Error(`port ${port} is already in use; stop that server or set HEIRLOOM_PORT`);
  const home = path.join(out, 'home');
  await rm(home, { recursive: true, force: true });
  await cp(fixtureHome, home, { recursive: true });
  const log = await open(path.join(out, 'server.log'), 'a');
  const child = spawn(process.execPath, [MAIN], { env: { ...process.env, HEIRLOOM_HOME: home, HEIRLOOM_PORT: String(port) }, stdio: ['ignore', log.fd, log.fd] });
  const exited = new Promise((resolve) => child.once('exit', resolve));
  for (let i = 0; i < 100; i++) {
    if (await healthy(base)) return { base, pid: /** @type {number} */ (child.pid), exited, log };
    if (child.exitCode !== null) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  child.kill('SIGTERM');
  throw new Error(`the dashboard did not start; see ${path.join(out, 'server.log')} and ${path.join(home, 'server', 'server.log')}`);
}

/**
 * Horizontal overflow on the page as shown: how much wider the document is than the viewport,
 * and every element that clips or scrolls content sideways with how many pixels it hides.
 * Runs in the page.
 */
function measureOverflow() {
  const g = /** @type {any} */ (globalThis);
  const doc = g.document;
  /** @param {any} el */
  const describe = (el) => {
    const cls = [...el.classList].slice(0, 3).map((/** @type {string} */ c) => `.${c}`).join('');
    const text = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
    return { el: `${el.tagName.toLowerCase()}${cls}`, text };
  };
  const containers = [];
  for (const el of doc.querySelectorAll('body, body *')) {
    const style = g.getComputedStyle(el);
    if (style.overflowX === 'visible' || style.display === 'none') continue;
    const hidden = el.scrollWidth - el.clientWidth;
    if (hidden <= 1 || el.clientWidth === 0) continue;
    containers.push({ ...describe(el), overflowX: style.overflowX, ellipsis: style.textOverflow === 'ellipsis', clientWidth: el.clientWidth, hidden });
  }
  return { pageOverflow: Math.max(0, doc.documentElement.scrollWidth - g.innerWidth), containers };
}

/** Extra height the page or its panel would need to show everything without scrolling. Runs in the page. */
function verticalExtra() {
  const g = /** @type {any} */ (globalThis);
  const scrollers = [...g.document.querySelectorAll('.hl-x-scroller')];
  const panel = Math.max(0, ...scrollers.map((/** @type {any} */ s) => s.scrollHeight - s.clientHeight));
  return { panel, page: Math.max(0, g.document.documentElement.scrollHeight - g.innerHeight) };
}

/**
 * Resolves once every animation and transition that ends has ended, such as the help bubble's
 * opening, so a shot never catches one midway. Runs in the page.
 */
function animationsSettled() {
  const running = /** @type {any} */ (globalThis).document.getAnimations().filter((/** @type {any} */ a) => a.effect?.getTiming().iterations !== Infinity);
  return Promise.all(running.map((/** @type {any} */ a) => a.finished.catch(() => null))).then(() => running.length);
}

/** What the screen says when it failed to load. Runs in the page. */
function screenError() {
  const text = /** @type {any} */ (globalThis).document.body.innerText;
  return /불러오지 못함|설명 자료가 없음/.test(text) ? text.slice(0, 300) : null;
}

/** @param {string} s */
const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] ?? c);

/** @param {Shot[]} shots @param {any[]} results */
function galleryHtml(shots, results) {
  const byShot = new Map(shots.map((s) => [s.id, results.filter((r) => r.shot === s.id)]));
  const flags = (/** @type {any} */ r) =>
    [
      r.errors.length ? `<li class="bad">error: ${esc(r.errors.join(' | '))}</li>` : '',
      r.pageOverflow ? `<li class="bad">page wider than viewport by ${r.pageOverflow}px</li>` : '',
      ...r.containers.map((/** @type {any} */ c) => `<li>${esc(c.el)} hides ${c.hidden}px (${c.ellipsis ? 'ellipsis' : c.overflowX})${c.text ? ` · ${esc(c.text)}` : ''}</li>`),
    ].join('');
  const figure = (/** @type {any} */ r) =>
    `<figure><figcaption>${r.width}px${r.full ? ` · <a href="${esc(r.full)}">full height</a>` : ''}</figcaption><a href="${esc(r.file)}"><img src="${esc(r.file)}" loading="lazy" alt="${esc(r.shot)} at ${r.width}px"></a><ul>${flags(r)}</ul></figure>`;
  const sections = shots
    .map((s) => `<section id="${esc(s.id)}"><h2>${esc(s.id)}</h2><p>${esc(s.label)}</p><div class="row">${(byShot.get(s.id) ?? []).map(figure).join('')}</div></section>`)
    .join('\n');
  const toc = shots.map((s) => `<a href="#${esc(s.id)}">${esc(s.id)}</a>`).join(' ');
  return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8"><title>Heirloom judge screen gallery</title>
<style>
body { font: 14px/1.4 system-ui, sans-serif; margin: 24px; color: #222; }
nav { margin-bottom: 24px; line-height: 2; } nav a { margin-right: 8px; }
section { border-top: 1px solid #ddd; padding: 16px 0; }
h2 { margin: 0; font-size: 16px; } p { margin: 4px 0 12px; color: #555; }
.row { display: flex; gap: 16px; align-items: flex-start; }
figure { margin: 0; flex: 1440 1 0; } figure + figure { flex: 1024 1 0; }
figure img { width: 100%; border: 1px solid #ccc; }
figcaption { font-weight: 600; margin-bottom: 4px; }
ul { margin: 4px 0 0; padding-left: 18px; font-size: 12px; color: #555; } .bad { color: #c00; font-weight: 600; }
</style></head><body>
<h1>Heirloom judge screen gallery</h1>
<nav>${toc}</nav>
${sections}
</body></html>
`;
}

async function main() {
  const [fixturesArg, outArg] = process.argv.slice(2);
  const { PLAYWRIGHT_CORE, CHROMIUM } = process.env;
  if (!fixturesArg || !outArg || !PLAYWRIGHT_CORE || !CHROMIUM) {
    console.error('usage: PLAYWRIGHT_CORE=<dir> CHROMIUM=<binary> node tools/gallery/capture.mjs <fixtures dir> <out dir>');
    process.exit(2);
  }
  const fixtures = path.resolve(fixturesArg);
  const out = path.resolve(outArg);
  const manifest = JSON.parse(await readFile(path.join(fixtures, 'manifest.json'), 'utf8'));
  await mkdir(out, { recursive: true });
  const port = Number(process.env.HEIRLOOM_PORT || 17392);

  const pw = await import(pathToFileURL(path.join(PLAYWRIGHT_CORE, 'index.mjs')).href);
  const { chromium } = pw.default ?? pw;
  await writeFile(path.join(out, 'server.log'), '');
  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
  /** @type {Awaited<ReturnType<typeof startServer>> | null} */
  let server = null;
  const stop = async () => {
    if (!server) return;
    process.kill(server.pid, 'SIGTERM');
    await server.exited;
    await server.log.close();
    server = null;
  };
  try {
    /** @type {Shot[]} */
    let shots = [];
    const results = [];
    for (const width of WIDTHS) {
      // Each width starts from the fixtures as written, since the last shots save.
      server = await startServer(manifest.home, port, out);
      if (!shots.length) {
        // How many steps and unexplained changes each task waiting for judgment has.
        /** @type {Record<string, number>} */
        const stepCounts = {};
        for (const t of manifest.tasks) {
          if (t.screen !== 'judge') continue;
          const res = /** @type {any} */ (await (await fetch(`${server.base}api/tasks/${t.taskId}`)).json());
          stepCounts[t.key] = res.judge.steps.length + res.judge.unexplained.length;
        }
        shots = planShots(manifest.tasks, stepCounts);
      }
      const page = await browser.newPage({ viewport: { width, height: HEIGHT } });
      // Every shot starts fresh: the dashboard keeps unsaved choices for the tab, which would carry
      // one shot's verdicts into the next shot of the same task.
      await page.addInitScript(() => {
        try {
          /** @type {any} */ (globalThis).sessionStorage.clear();
        } catch {}
      });
      /** @type {string[]} */
      let errors = [];
      page.on('pageerror', (/** @type {Error} */ err) => errors.push(err.message));
      page.on('console', (/** @type {any} */ m) => void (m.type() === 'error' && errors.push(m.text())));
      for (const shot of shots) {
        errors = [];
        await page.setViewportSize({ width, height: HEIGHT });
        // Shots of one task differ only in the hash, which would not load the page again.
        await page.goto('about:blank');
        await page.goto(`${server.base.slice(0, -1)}${shot.url}`);
        await page.waitForSelector(shot.kind === 'task' ? '.hl-x-panel:not([hidden])' : 'main h1', { timeout: 10_000 }).catch(() => errors.push('screen did not render'));
        for (const sel of shot.clicks) await page.click(sel, { timeout: 5_000 }).catch(() => errors.push(`could not click ${sel}`));
        if (shot.waitFor) await page.waitForSelector(shot.waitFor, { timeout: 10_000 }).catch(() => errors.push(`${shot.waitFor} did not appear`));
        if (shot.scroll !== undefined) {
          await page.evaluate((/** @type {number} */ f) => {
            const s = /** @type {any} */ (globalThis).document.querySelector('.hl-x-scroller');
            s.scrollTop = (s.scrollHeight - s.clientHeight) * f;
          }, shot.scroll);
        }
        await page.waitForTimeout(250);
        await page.evaluate(animationsSettled);
        const failed = await page.evaluate(screenError);
        if (failed) errors.push(failed);
        const file = `${shot.id}@${width}.png`;
        await page.screenshot({ path: path.join(out, file) });
        const metrics = await page.evaluate(measureOverflow);
        const extra = await page.evaluate(verticalExtra);
        /** @type {string | null} */
        let full = null;
        // A scrolled shot is the full one of its unscrolled twin.
        if (shot.kind === 'task' && extra.panel > 0 && shot.scroll === undefined) {
          full = `${shot.id}@${width}-full.png`;
          await page.setViewportSize({ width, height: Math.min(FULL_MAX, HEIGHT + extra.panel) });
          await page.waitForTimeout(150);
          await page.evaluate(animationsSettled);
          await page.screenshot({ path: path.join(out, full) });
        } else if (shot.kind === 'page' && extra.page > 0) {
          full = `${shot.id}@${width}-full.png`;
          await page.screenshot({ path: path.join(out, full), fullPage: true });
        }
        results.push({ shot: shot.id, label: shot.label, width, file, full, errors, ...metrics });
        console.log(`${file}${errors.length ? ` ERROR ${errors.join(' | ')}` : ''}${metrics.pageOverflow ? ` page overflow ${metrics.pageOverflow}px` : ''}`);
      }
      await page.close();
      await stop();
    }
    await writeFile(path.join(out, 'metrics.json'), `${JSON.stringify({ capturedAt: new Date().toISOString(), widths: WIDTHS, height: HEIGHT, shots: results }, null, 2)}\n`);
    await writeFile(path.join(out, 'gallery.html'), galleryHtml(shots, results));
    const failed = results.filter((r) => r.errors.length);
    console.log(`${results.length} shots in ${out}; ${failed.length} with errors; ${results.filter((r) => r.pageOverflow).length} with page overflow`);
    if (failed.length) process.exitCode = 1;
  } finally {
    await browser.close();
    await stop();
  }
}

await main();
