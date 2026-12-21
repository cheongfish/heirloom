// The probe permit screen in a real browser: every command is shown before anything runs, a
// denial needs a reason, and an allowance lets the waiting probe run start.
// Runs only with PLAYWRIGHT_CORE and CHROMIUM set, like judge-browser.test.mjs.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { cloneRepo, makeRepo, tempDir } from '../helpers/git-fixture.mjs';
import { createDashboardServer } from '../../skills/using-heirloom/dashboard/server.mjs';
import { appendEvent } from '../../skills/using-heirloom/lib/events.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';
import { prepareHandoff } from '../../skills/using-heirloom/lib/prepare.mjs';
import { runPermittedProbes } from '../../skills/using-heirloom/lib/probe-permit.mjs';

process.env.HEIRLOOM_KEYSTORE = 'file';

const { PLAYWRIGHT_CORE, CHROMIUM } = process.env;
const skip = PLAYWRIGHT_CORE && CHROMIUM ? false : 'PLAYWRIGHT_CORE와 CHROMIUM이 없음';

/**
 * A task whose probe commands wait for the person's allowance, and a browser page. `waiting` is
 * the probe run, which waits `timeoutMs` for the answer.
 * @param {import('node:test').TestContext} t
 * @param {number} timeoutMs
 */
async function openPermit(t, timeoutMs) {
  const pw = await import(pathToFileURL(path.join(/** @type {string} */ (PLAYWRIGHT_CORE), 'index.mjs')).href);
  const { chromium } = pw.default ?? pw;
  const upstream = await makeRepo({ 'package.json': '{ "type": "module" }\n', 'src/a.mjs': 'export const a = 1;\n' });
  const repo = await cloneRepo(upstream);
  repo.git('checkout', '-q', '-b', 'feat');
  await repo.write('src/a.mjs', 'export const a = 2;\n');
  repo.commitAll('a');
  const home = await tempDir('home');
  const { taskId } = await prepareHandoff({ cwd: repo.dir, home, manual: true });
  const quiet = { ensure: async () => ({ status: 'reused', url: 'http://127.0.0.1:1/' }), open: async () => ({ opened: false }) };
  const waiting = runPermittedProbes({
    home,
    taskId,
    spec: { probes: [{ id: 'p1', title: 'a의 값', run: ['node', '-e', "import('./src/a.mjs').then((m) => console.log(m.a))"] }] },
    timeoutMs,
    pollMs: 50,
    ...quiet,
  });

  const server = await createDashboardServer({ home, port: 0, version: '0.0.0-test', codeHash: 'test', keystore: 'file' });
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (/** @type {Error} */ err) => errors.push(err.message));
  page.on('dialog', (/** @type {any} */ d) => void d.dismiss().then(() => errors.push(`native dialog: ${d.message()}`)));
  return { page, errors, home, taskId, server, waiting };
}

test('browser: allow probe commands before they run', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, taskId, server, waiting } = await openPermit(t, 60_000);
  await page.goto(`http://127.0.0.1:${server.port}/`);
  await page.getByText('탐침 실행 허락 대기').waitFor();
  await page.goto(`http://127.0.0.1:${server.port}/r/-/w/-/t/${taskId}`);
  await page.getByRole('heading', { name: '탐침 실행 허락' }).waitFor();
  const text = await page.locator('main').innerText();
  assert.match(await page.locator('h1').first().innerText(), /^\S+ · feat$/, 'the title says the repository, not the branch alone');
  assert.match(text, /새 명령/);
  assert.match(text, /탐침 p1: a의 값/);
  assert.match(text, /node -e "import\('\.\/src\/a\.mjs'\)/, 'the whole command is shown');
  assert.equal(await page.getByRole('button', { name: '거절' }).isDisabled(), true, 'a denial needs a reason');
  await page.getByRole('button', { name: '허락하고 실행' }).click();
  const dialog = page.getByRole('alertdialog');
  assert.match(await dialog.innerText(), /명령을 실행할까요\?\s+이 명령들을 base와 head 임시 worktree에서 실행합니다/);
  await dialog.getByRole('button', { name: '실행', exact: true }).click();
  await page.locator('.hl-snackbars', { hasText: '허락했습니다. 에이전트가 탐침을 실행합니다' }).waitFor();
  const out = /** @type {any} */ (await waiting);
  assert.equal(out.permission.state, 'allowed');
  assert.equal(out.probes[0].head.stdout, '2\n');
  await page.getByRole('heading', { name: '탐침 실행 허락' }).waitFor({ state: 'detached' });
  assert.deepEqual(errors, []);
});

test('browser: an update of the task keeps the denial reason being typed, and its focus', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId, server, waiting } = await openPermit(t, 0);
  assert.equal(/** @type {any} */ (await waiting).permission.state, 'pending');
  await page.goto(`http://127.0.0.1:${server.port}/r/-/w/-/t/${taskId}`);
  const reason = page.getByLabel('거절 이유', { exact: true });
  assert.ok((await reason.boundingBox()).width <= 720, 'the field is not as wide as the panel');
  await reason.click();
  await page.keyboard.type('네트워크');
  await reason.evaluate((/** @type {any} */ el) => void (el.typedHere = true));
  // Something else about the task changes; the request stays the same.
  const reloaded = page.waitForResponse((/** @type {any} */ r) => r.url().endsWith(`/api/tasks/${taskId}`));
  await appendEvent(taskPaths(home, taskId).events, { type: 'dashboard_opened' });
  await reloaded;
  await page.waitForTimeout(300);
  assert.equal(await page.evaluate(() => /** @type {any} */ (globalThis).document.activeElement?.typedHere), true, 'the same field keeps the focus');
  await page.keyboard.type(' 접근');
  assert.equal(await reason.inputValue(), '네트워크 접근');
  assert.deepEqual(errors, []);
});

test('browser: an update of the task keeps the tab the person chose', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId, server, waiting } = await openPermit(t, 0);
  assert.equal(/** @type {any} */ (await waiting).permission.state, 'pending');
  // No tab in the URL: the screen opens on the pending request.
  await page.goto(`http://127.0.0.1:${server.port}/r/-/w/-/t/${taskId}`);
  const overview = page.getByRole('tab', { name: /개요/ });
  await page.getByRole('heading', { name: '탐침 실행 허락' }).waitFor();
  await overview.click();
  assert.equal(await overview.getAttribute('aria-selected'), 'true');
  const reloaded = page.waitForResponse((/** @type {any} */ r) => r.url().endsWith(`/api/tasks/${taskId}`));
  await appendEvent(taskPaths(home, taskId).events, { type: 'dashboard_opened' });
  await reloaded;
  await page.waitForTimeout(300);
  assert.equal(await overview.getAttribute('aria-selected'), 'true', '개요 stays chosen');
  assert.equal(new URL(page.url()).hash, '#overview');
  assert.deepEqual(errors, []);
});

test('browser: a denial reason being typed survives a restart of the server', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId, server, waiting } = await openPermit(t, 0);
  await waiting;
  await page.goto(`http://127.0.0.1:${server.port}/r/-/w/-/t/${taskId}`);
  await page.getByLabel('거절 이유', { exact: true }).fill('네트워크 접근');
  // A new server on the same port has a new session token: the page must load again.
  await server.close();
  const again = await createDashboardServer({ home, port: server.port, version: '0.0.0-test', codeHash: 'test', keystore: 'file' });
  t.after(() => again.close());
  await page.getByText('서버에 다시 연결됨').waitFor({ timeout: 15_000 });
  assert.equal(await page.getByLabel('거절 이유', { exact: true }).inputValue(), '네트워크 접근', 'the page did not reload under the person');
  await page.getByRole('button', { name: '새로 고침' }).click();
  await page.waitForURL(/.*/, { waitUntil: 'load' });
  await page.getByRole('heading', { name: '탐침 실행 허락' }).waitFor();
  assert.equal(await page.getByLabel('거절 이유', { exact: true }).inputValue(), '네트워크 접근', 'the reason comes back after the reload');
  assert.deepEqual(errors, []);
});
