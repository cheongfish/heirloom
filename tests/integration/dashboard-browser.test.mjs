// The list and a judged task's screen in a real browser. Two worktrees of one repository hand
// off work with the same summary; one is signed.
// Runs only with PLAYWRIGHT_CORE and CHROMIUM set, like judge-browser.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { tempDir } from '../helpers/git-fixture.mjs';
import { handIn, judge, judgedTask, SPEC } from '../helpers/judge-fixture.mjs';
import { createDashboardServer } from '../../skills/using-heirloom/dashboard/server.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';

process.env.HEIRLOOM_KEYSTORE = 'file';

const { PLAYWRIGHT_CORE, CHROMIUM } = process.env;
const skip = PLAYWRIGHT_CORE && CHROMIUM ? false : 'PLAYWRIGHT_CORE와 CHROMIUM이 없음';

const SUMMARY = '대량 할인 경계를 10개에서 100개로 올림';
/** The exact time a tooltip shows, as the list printed it before. */
const EXACT = /^\d{4}\. \d{1,2}\. \d{1,2}\. (오전|오후) \d{1,2}:\d{2}:\d{2}$/;

/**
 * A waiting task in the clone, and a signed one with the same summary in a second worktree
 * named `second`; the dashboard open on the list.
 * @param {import('node:test').TestContext} t
 */
async function openList(t) {
  const pw = await import(pathToFileURL(path.join(/** @type {string} */ (PLAYWRIGHT_CORE), 'index.mjs')).href);
  const { chromium } = pw.default ?? pw;
  const waiting = await judgedTask();
  const home = waiting.home;
  const second = path.join(await tempDir('wt'), 'second');
  waiting.repo.git('worktree', 'add', '-q', '-b', 'feat-second', second, 'feat');
  const prepared = await prepareHandoff({ cwd: second, home, specs: [SPEC] });
  await handIn({ home, taskId: prepared.taskId, sourceHash: prepared.source.hash });
  await judge({ home, taskId: prepared.taskId, sourceHash: prepared.source.hash });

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
  return { page, errors, first: path.basename(waiting.repo.dir), signed: prepared.taskId };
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
