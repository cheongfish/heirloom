// The list and a judged task's screen in a real browser. Two worktrees of one repository hand
// off work with the same summary; one is signed.
// Runs only with PLAYWRIGHT_CORE and CHROMIUM set, like judge-browser.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { rename } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { tempDir } from '../helpers/git-fixture.mjs';
import { handIn, judge, judgedTask, SPEC } from '../helpers/judge-fixture.mjs';
import { createDashboardServer } from '../../skills/using-heirloom/dashboard/server.mjs';
import { appendEvent, deriveState, readEvents } from '../../skills/using-heirloom/lib/events.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';

process.env.HEIRLOOM_KEYSTORE = 'file';

const { PLAYWRIGHT_CORE, CHROMIUM } = process.env;
const skip = PLAYWRIGHT_CORE && CHROMIUM ? false : 'PLAYWRIGHT_CORE와 CHROMIUM이 없음';

const SUMMARY = '대량 할인 경계를 10개에서 100개로 올림';
/** The exact time a tooltip shows, as the list printed it before. */
const EXACT = /^\d{4}\. \d{1,2}\. \d{1,2}\. (오전|오후) \d{1,2}:\d{2}:\d{2}$/;

/**
 * A waiting task in the clone, and a signed one with the same summary in a second worktree
 * named `second`; with `shop`, also a waiting task with that summary from another repository
 * in a folder named `shop`. The dashboard open on the list.
 * @param {import('node:test').TestContext} t
 * @param {{ shop?: boolean }} [options]
 */
async function openList(t, { shop = false } = {}) {
  const pw = await import(pathToFileURL(path.join(/** @type {string} */ (PLAYWRIGHT_CORE), 'index.mjs')).href);
  const { chromium } = pw.default ?? pw;
  const waiting = await judgedTask();
  const home = waiting.home;
  const second = path.join(await tempDir('wt'), 'second');
  waiting.repo.git('worktree', 'add', '-q', '-b', 'feat-second', second, 'feat');
  const prepared = await prepareHandoff({ cwd: second, home, specs: [SPEC] });
  await handIn({ home, taskId: prepared.taskId, sourceHash: prepared.source.hash });
  await judge({ home, taskId: prepared.taskId, sourceHash: prepared.source.hash });
  if (shop) {
    const other = await judgedTask();
    const dir = path.join(path.dirname(other.repo.dir), 'shop');
    await rename(other.repo.dir, dir);
    const handed = await prepareHandoff({ cwd: dir, home, specs: [SPEC] });
    await handIn({ home, taskId: handed.taskId, sourceHash: handed.source.hash });
  }

  const server = await createDashboardServer({ home, port: 0, version: '0.0.0-test', codeHash: 'test', keystore: 'file' });
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (/** @type {Error} */ err) => errors.push(err.message));
  page.on('console', (/** @type {any} */ m) => void (m.type() === 'error' && errors.push(m.text())));
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.locator('.hl-list-card').first().waitFor();
  return { page, errors, home, first: path.basename(waiting.repo.dir), signed: prepared.taskId };
}

/** @param {any} page @param {string} section */
const rowsOf = (page, section) => page.locator('.hl-list-card', { has: page.locator('.seed-list-header').getByText(section, { exact: true }) }).locator('a.seed-list-item__root');

test('browser: list times say how long ago, with the exact time in the tooltip', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openList(t);
  const time = rowsOf(page, '승인 대기').first().locator('time');
  assert.equal(await time.innerText(), '방금');
  assert.match(await time.getAttribute('title'), EXACT);
  assert.ok(!Number.isNaN(Date.parse(await time.getAttribute('datetime'))), 'datetime is the ISO time');
  assert.match(await rowsOf(page, '승인 대기').first().innerText(), /갱신 방금/);
  assert.deepEqual(errors, []);
});

test('browser: rows with the same title name their worktree', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, first } = await openList(t);
  const waiting = rowsOf(page, '승인 대기').first();
  const applying = rowsOf(page, '반영 대기').first();
  assert.match(await waiting.locator('.seed-list-item__title').innerText(), new RegExp(`^${SUMMARY}\\s+작업 트리 ${first}$`));
  assert.match(await applying.locator('.seed-list-item__title').innerText(), new RegExp(`^${SUMMARY}\\s+작업 트리 second$`));
  // The worktree is in the title; the detail line does not repeat it.
  assert.match(await applying.locator('.seed-list-item__detail').innerText(), /^feat-second · 갱신 방금$/);
  assert.deepEqual(errors, []);
});

test('browser: a signed task has the judge screen frame: head, title with tabs on the right, wide panel', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, signed } = await openList(t);
  await rowsOf(page, '반영 대기').first().click();
  await page.waitForURL(new RegExp(`/t/${signed}#approval$`));
  await page.locator('.hl-x-nav').waitFor();
  assert.match(await page.locator('.hl-x-head').innerText(), /← 전체 목록\s+second · feat-second → origin\/main\s+승인됨/);
  assert.equal(await page.locator('.hl-x-nav h1').innerText(), SUMMARY);
  assert.deepEqual(
    (await page.locator('.hl-x-nav [role="tab"]').allInnerTexts()).map((/** @type {string} */ s) => s.trim()),
    ['개요', '판정 내용'],
  );
  const panel = page.getByRole('tabpanel');
  assert.equal(await panel.count(), 1);
  assert.equal(await panel.getAttribute('id'), await page.locator('.hl-x-nav').getByRole('tab', { name: '판정 내용' }).getAttribute('aria-controls'));
  assert.equal(await page.getByRole('tabpanel', { name: '판정 내용', exact: true }).count(), 1, 'the panel is named after the tab');
  assert.match(await panel.innerText(), /서명 완료 · 에이전트가 PR을 만들 수 있음[\s\S]*방금 판정 · 자세히[\s\S]*이해함\s+할인 경계가 10개에서 100개로 바뀜/);
  assert.match(await panel.locator('summary time').getAttribute('title'), EXACT);
  // The panel is as wide as the judge screen's, not the list's column.
  assert.ok((await panel.boundingBox()).width > 1000, 'wide panel');
  assert.ok((await page.evaluate(() => /** @type {any} */ (globalThis).document.scrollingElement.scrollHeight)) <= 800, 'the page does not scroll; the panel does');

  await page.locator('.hl-x-nav').getByRole('tab', { name: '개요' }).click();
  assert.equal(await page.locator('.hl-x-nav').getByRole('tab', { name: '개요' }).getAttribute('aria-selected'), 'true');
  assert.match(await page.locator('.hl-x-panel:visible').innerText(), /작업 경계[\s\S]*변경 파일 2개/);
  assert.deepEqual(errors, []);
});

/** @param {any} page */
const chips = (page) => page.getByRole('group', { name: '저장소' }).getByRole('button');

test('browser: with one repository the list has no repository filter or headers', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openList(t);
  assert.equal(await chips(page).count(), 0);
  assert.equal(await page.locator('.hl-list-card .seed-list-header').count(), await page.locator('.hl-list-card').count(), 'one header per section, none per repository');
  assert.match(await rowsOf(page, '승인 대기').first().locator('.seed-list-item__detail').innerText(), /^feat · 갱신 방금$/);
  assert.deepEqual(errors, []);
});

test('browser: with two repositories rows sit under their repository, and a filter narrows them across reloads', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, first } = await openList(t, { shop: true });
  // Repositories in name order; the clone's folder (`repo`) comes before `shop`.
  assert.deepEqual(await chips(page).allInnerTexts(), ['전체', first, 'shop']);
  assert.equal(await chips(page).getByText('전체').getAttribute('aria-pressed'), 'true');
  const waiting = page.locator('.hl-list-card', { has: page.locator('.seed-list-header').getByText('승인 대기', { exact: true }) });
  assert.deepEqual(await waiting.locator('.hl-repo-header').allInnerTexts(), [first, 'shop']);
  // Same title from another repository: its header tells them apart, no worktree badge.
  const shopRow = waiting.locator('a.seed-list-item__root', { hasNotText: '작업 트리' });
  assert.equal(await shopRow.locator('.seed-list-item__title').innerText(), SUMMARY);
  // Two worktrees of one repository still name theirs.
  assert.match(await rowsOf(page, '반영 대기').first().locator('.seed-list-item__title').innerText(), /작업 트리 second$/);

  await chips(page).getByText('shop', { exact: true }).click();
  await page.waitForURL(/\?repo=r-/);
  await page.locator('.hl-list-card', { hasText: '반영 대기' }).waitFor({ state: 'detached' });
  const narrowed = async () => {
    assert.equal(await chips(page).getByText('shop', { exact: true }).getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await rowsOf(page, '승인 대기').locator('.seed-list-item__title').allInnerTexts(), [SUMMARY]);
    assert.equal(await page.locator('.hl-repo-header').count(), 0, 'no repository headers with one chosen');
    assert.equal(await rowsOf(page, '반영 대기').count(), 0, 'the other repository\'s rows are gone');
  };
  await narrowed();
  await page.reload();
  await page.locator('.hl-list-card').first().waitFor();
  await narrowed();

  await chips(page).getByText('전체').click();
  await rowsOf(page, '반영 대기').first().waitFor();
  assert.equal(new URL(page.url()).search, '');
  assert.deepEqual(errors, []);
});

/**
 * Hold the first request to `pattern` until `release` answers it with what `edit` makes of the
 * server's answer: an older answer that arrives late.
 * @param {any} page @param {string} pattern @param {(body: any) => void} edit
 */
async function holdFirst(page, pattern, edit) {
  /** @type {any} */
  let held = null;
  /** @type {() => void} */
  let seen = () => {};
  const asked = new Promise((resolve) => void (seen = () => resolve(undefined)));
  await page.route(pattern, (/** @type {any} */ route) => {
    if (held) return void route.continue();
    held = route;
    seen();
  });
  return {
    asked,
    async release() {
      const answer = await held.fetch();
      const body = await answer.json();
      edit(body);
      await held.fulfill({ response: answer, json: body });
      await page.waitForTimeout(300);
    },
  };
}

test('browser: a list answer that comes back late does not cover a newer one', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, first } = await openList(t, { shop: true });
  const late = await holdFirst(page, '**/api/tasks', (body) => void (body.tasks = []));
  await chips(page).getByText(first, { exact: true }).click();
  await late.asked;
  await chips(page).getByText('shop', { exact: true }).click();
  await page.locator('.hl-list-card', { hasText: '반영 대기' }).waitFor({ state: 'detached' });
  await late.release();
  assert.deepEqual(await rowsOf(page, '승인 대기').locator('.seed-list-item__title').allInnerTexts(), [SUMMARY], 'the newer list stays');
  assert.deepEqual(errors, []);
});

test('browser: a task answer that comes back late does not cover a newer one', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, signed } = await openList(t);
  await page.goto(page.url().replace(/\/(\?.*)?$/, `/r/-/w/-/t/${signed}`));
  await page.locator('.hl-x-head', { hasText: '승인됨' }).waitFor();
  const late = await holdFirst(page, `**/api/tasks/${signed}`, (body) => void (body.state = 'returned'));
  await appendEvent(taskPaths(home, signed).events, { type: 'dashboard_opened' });
  await late.asked;
  const newer = page.waitForResponse((/** @type {any} */ r) => r.url().endsWith(`/api/tasks/${signed}`));
  await appendEvent(taskPaths(home, signed).events, { type: 'dashboard_opened' });
  await newer;
  await late.release();
  assert.match(await page.locator('.hl-x-head').innerText(), /승인됨/, 'the newer state stays');
  assert.deepEqual(errors, []);
});

test('browser: a task that has not ended can be discarded from 개요, and an ended one cannot', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, signed } = await openList(t);
  await page.goto(page.url().replace(/\/(\?.*)?$/, `/r/-/w/-/t/${signed}#overview`));
  await page.locator('.hl-x-head', { hasText: '승인됨' }).waitFor();
  const danger = page.locator('.hl-x-panel:visible summary', { hasText: '위험 영역' });
  await danger.click({ timeout: 5000 });
  await page.getByRole('button', { name: '작업 폐기' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '폐기', exact: true }).click();
  await page.locator('.hl-x-head', { hasText: '폐기됨' }).waitFor();
  assert.equal(await page.locator('.hl-snackbars').innerText(), '작업을 폐기했습니다');
  assert.equal(deriveState(await readEvents(taskPaths(home, signed).events)), 'discarded');
  assert.equal(await danger.count(), 0, 'a discarded task has nothing to discard');
  assert.deepEqual(errors, []);
});

test('browser: a signed judgment says where the work went on to, not that the agent may still open a PR', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, signed } = await openList(t);
  await appendEvent(taskPaths(home, signed).events, { type: 'records_written' });
  await appendEvent(taskPaths(home, signed).events, { type: 'merged' });
  await page.goto(page.url().replace(/\/(\?.*)?$/, `/r/-/w/-/t/${signed}#approval`));
  await page.locator('.hl-x-head', { hasText: '머지됨' }).waitFor();
  assert.match(await page.getByRole('tabpanel').innerText(), /서명 완료 · 머지됨/);
  assert.doesNotMatch(await page.getByRole('tabpanel').innerText(), /PR을 만들 수 있음/);
  assert.deepEqual(errors, []);
});
