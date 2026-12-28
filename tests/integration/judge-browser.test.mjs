// The explanation screen in a real browser: the person reads how the behavior and its code were
// before and after the change, marks each step and each unexplained change, and signs it.
// Runs only with PLAYWRIGHT_CORE (a playwright-core package directory) and CHROMIUM (the
// browser executable) set, as evals/acceptance/dashboard.mjs uses them.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { LONG_FILE, judgedTask, twoHunkTask } from '../helpers/judge-fixture.mjs';
import { createDashboardServer } from '../../skills/using-heirloom/dashboard/server.mjs';
import { deriveState, readEvents } from '../../skills/using-heirloom/lib/events.mjs';
import { taskPaths } from '../../skills/using-heirloom/lib/paths.mjs';

const { PLAYWRIGHT_CORE, CHROMIUM } = process.env;
const skip = PLAYWRIGHT_CORE && CHROMIUM ? false : 'PLAYWRIGHT_CORE와 CHROMIUM이 없음';

const TEST_FILE = 'test/small.test.mjs';
/** A test the proposed decision is locked by; its path must never reach the screen. */
const SMALL_TEST = { [TEST_FILE]: "import { test } from 'node:test';\ntest('small orders pay full price', () => {});\n" };
const DECISION = {
  id: 'bulk',
  choice: '100개 이상만 할인',
  question: '할인은 몇 개부터인가?',
  scope: ['src/cart.mjs'],
  anchors: [{ file: 'src/cart.mjs', symbol: 'total' }, { file: TEST_FILE, test: 'small orders pay full price', plain: '적은 수량은 정가' }],
};

/**
 * Start the dashboard on a task and open its page at the size of a laptop screen.
 * @param {import('node:test').TestContext} t
 * @param {Parameters<typeof judgedTask>[0]} [options]
 * @param {typeof judgedTask} [make] the fixture
 */
async function openTask(t, options, make = judgedTask) {
  const pw = await import(pathToFileURL(path.join(/** @type {string} */ (PLAYWRIGHT_CORE), 'index.mjs')).href);
  const { chromium } = pw.default ?? pw;
  const task = await make(options);
  const server = await createDashboardServer({ home: task.home, port: 0, version: '0.0.0-test', codeHash: 'test', keystore: 'file' });
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  /** @type {string[]} */
  const errors = [];
  page.on('pageerror', (/** @type {Error} */ err) => errors.push(err.message));
  page.on('console', (/** @type {any} */ m) => void (m.type() === 'error' && errors.push(m.text())));
  page.on('dialog', (/** @type {any} */ d) => void d.dismiss().then(() => errors.push(`native dialog: ${d.message()}`)));
  await page.goto(`http://127.0.0.1:${server.port}/r/-/w/-/t/${task.taskId}`);
  return { ...task, page, errors, server };
}

/** @param {any} page @param {string} name */
const tab = (page, name) => page.locator('.hl-x-nav').getByRole('tab', { name: new RegExp(`^${name}`) });
/** The buttons that move between tabs, in the panel's head. @param {any} page */
const prevButton = (page) => page.locator('.hl-x-actions').getByRole('button', { name: /←|이전/ });
/** @param {any} page */
const nextButton = (page) => page.locator('.hl-x-actions').getByRole('button', { name: /→|다음/ });
/** @param {any} page */
const save = (page) => page.locator('#judge-submit');
/** The panel of the tab chosen: the others are hidden. @param {any} page */
const openPanel = (page) => page.getByRole('tabpanel');
/** @param {any} page @param {string} name */
const pill = (page, name) => openPanel(page).getByRole('button', { name, exact: true });

/** The page itself never scrolls; only the panel does. @param {any} page */
const pageScroll = (page) => page.evaluate(() => /** @type {any} */ (globalThis).document.scrollingElement.scrollHeight);

/** @param {string} home @param {string} taskId */
async function signedJudgment(home, taskId) {
  const events = await readEvents(taskPaths(home, taskId).events);
  const last = events.filter((e) => e.type === 'approved' || e.type === 'returned').at(-1);
  assert.ok(last, 'a judgment was saved');
  return { state: deriveState(events), record: JSON.parse(await readFile(path.join(taskPaths(home, taskId).approvals, `${last.approvalId}.json`), 'utf8')) };
}

test('browser: read every section, then understand every step and sign', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId } = await openTask(t, { baseFiles: SMALL_TEST, editDraft: (d) => void (d.decisions = [DECISION]) });
  await page.locator('.hl-x-nav').waitFor();
  assert.equal(await page.getByRole('heading', { level: 1 }).innerText(), '대량 할인 경계를 10개에서 100개로 올림');
  assert.deepEqual(
    (await page.locator('.hl-x-nav button').allInnerTexts()).map((/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim()),
    ['수정 전·후', '이해 점검 0/2', '결정 기록', '작업 정보'],
  );
  assert.equal(await tab(page, '수정 전·후').getAttribute('aria-selected'), 'true');

  // Every section renders, the page never scrolls, and no test file path shows anywhere.
  /** @type {Record<string, RegExp>} */
  const expected = {
    '수정 전·후': /수정 전\s*수정 후[\s\S]*장바구니\s*결제액 계산\s*10개 이상 할인\s*100개 이상 할인[\s\S]*결제액 계산[\s\S]*바뀜[\s\S]*책임 이동 없음[\s\S]*10개[\s\S]*12개 구매\s*108원[\s\S]*src\/cart\.mjs:1-4 · 기준 커밋[\s\S]*return qty >= 10 \?[\s\S]*수량이 경계 이상이면 10% 할인합니다\.[\s\S]*다른 통화에서도 같다/,
    '이해 점검': /1\. 할인 경계가 10개에서 100개로 바뀜/,
    '결정 기록': /100개 이상만 할인\s*할인은 몇 개부터인가\?\s*total\s*지키는 테스트 1개\s*저장소에 계속 유지[\s\S]*머지할 때 spec 처리/,
    '작업 정보': /바뀐 파일 2개[\s\S]*설명되지 않은 변경 없음[\s\S]*작업 경계[\s\S]*위험 영역/,
  };
  for (const [name, text] of Object.entries(expected)) {
    await tab(page, name).click();
    assert.equal(await tab(page, name).getAttribute('aria-selected'), 'true');
    const shown = await page.locator('main').innerText();
    assert.match(shown, text, name);
    assert.doesNotMatch(shown, /test\/small\.test\.mjs|small orders pay full price/, `${name}: no test path or name`);
    assert.ok((await pageScroll(page)) <= 800, `${name}: no page scroll`);
  }

  // 수정 후 shows the new behavior and the new code, the old value struck through beside it.
  await tab(page, '수정 전·후').click();
  assert.match(await page.locator('.hl-x-node[aria-pressed="true"]').innerText(), /결제액 계산/, 'the changed node is selected first');
  assert.doesNotMatch(await page.locator('.hl-x-code-body').innerText(), /return qty >= 100/, 'before the change the new line is not there');
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  assert.equal(await page.getByRole('radio', { name: '수정 후', exact: true }).getAttribute('aria-checked'), 'true');
  const after = await openPanel(page).innerText();
  assert.match(after, /100개[\s\S]*12개 구매\s*108원\s*120원[\s\S]*src\/cart\.mjs:1-4 · head[\s\S]*return qty >= 100 \?/);
  assert.doesNotMatch(await page.locator('.hl-x-code-body').innerText(), /return qty >= 10 \?/, 'after the change the old line is gone');
  assert.equal(await page.locator('.hl-x-callout s').innerText(), '108원', 'the old value is struck through');
  assert.equal(await page.locator('.hl-x-code-body mark').innerText(), '0', 'inside the changed line only what changed is marked');

  // Prev and next only move between tabs; inside 이해 점검 the step buttons pick a step.
  const prev = prevButton(page);
  const next = nextButton(page);
  assert.equal(await prev.isDisabled(), true);
  assert.equal(await next.innerText(), '이해 점검 →');
  await next.click();
  assert.equal(await page.locator('.hl-x-step h3').innerText(), '1. 할인 경계가 10개에서 100개로 바뀜');
  assert.equal(await prevButton(page).innerText(), '← 수정 전·후');
  assert.equal(await nextButton(page).innerText(), '결정 기록 →');
  const stepText = await page.locator('.hl-x-step').innerText();
  assert.match(stepText, /할인 경계를 100개로 바꾼다\.”? docs\/specs\/cart\.md 3행/);
  // The step shows the code it explains, under the location it names.
  const stepCode = page.locator('.hl-x-step .hl-x-code');
  assert.equal(await stepCode.count(), 1);
  assert.equal(await stepCode.locator('.hl-x-code-head').innerText(), 'src/cart.mjs:3');
  assert.match(await stepCode.locator('.hl-x-code-body').innerText(), /return qty >= 100 \?/);
  assert.equal(await page.locator('.hl-x-step .hl-x-chips .hl-x-chip--mono').count(), 0, 'the code box replaces the location chips');
  // The evidence chip opens the probe run it rests on.
  const evidence = page.locator('.hl-x-step .hl-x-evidence');
  assert.match(await evidence.locator('summary').innerText(), /^실행 확인\s+12개 구매 결제액 108 → 120$/);
  assert.equal(await evidence.getByText('변경 전').isVisible(), false, 'folded until clicked');
  await evidence.locator('summary').click();
  assert.match(await evidence.innerText(), /변경 전\s*108\s*변경 후\s*120/);
  assert.doesNotMatch(await evidence.innerText(), /node -e/, 'the command stays out of the card');
  await page.getByRole('button', { name: '2단계', exact: true }).click();
  assert.equal(await page.locator('.hl-x-step h3').innerText(), '2. 합계 계산은 그대로');
  assert.equal(await page.getByRole('button', { name: '2단계', exact: true }).getAttribute('aria-current'), 'step');
  await page.getByRole('button', { name: '1단계', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: '1단계', exact: true }).getAttribute('aria-current'), 'step');

  // No control takes keyboard focus but the text fields.
  assert.deepEqual(await page.evaluate(() => [.../** @type {any} */ (globalThis).document.querySelectorAll('.hl-x button')].filter((b) => b.tabIndex >= 0).map((b) => b.textContent)), []);

  // Nothing is saved before every step is judged.
  assert.equal(await save(page).innerText(), '서명하고 저장');
  assert.equal(await save(page).isDisabled(), true);

  // A question needs what to ask, and sends questions instead of signing.
  await pill(page, '질문 있음').click();
  assert.equal(await pill(page, '질문 있음').getAttribute('aria-pressed'), 'true');
  assert.equal(await save(page).innerText(), '질문 보내기');
  const ask = page.getByLabel('에이전트에게 물어볼 내용', { exact: true });
  await ask.waitFor();
  await page.getByRole('button', { name: '2단계', exact: true }).click();
  await pill(page, '이해함').click();
  assert.equal(await save(page).isDisabled(), true, 'the question is still empty');
  // Hovering the disabled save opens a bubble that says what is left.
  const why = page.locator('.hl-x-save .seed-help-bubble__content');
  assert.equal(await why.isVisible(), false);
  await page.locator('.hl-x-save').hover();
  assert.equal(await why.innerText(), '저장하려면 남은 것\n내용을 적지 않은 질문·되돌림 1개');
  await page.mouse.move(0, 0);
  assert.equal(await why.isVisible(), false);
  await page.getByRole('button', { name: /^1단계/ }).click();
  await page.getByLabel('에이전트에게 물어볼 내용', { exact: true }).fill('12개는 왜 정가인가?');
  assert.equal(await save(page).isDisabled(), false);
  assert.equal(await tab(page, '이해 점검').innerText().then((/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim()), '이해 점검 2/2');
  assert.equal(await tab(page, '이해 점검').getByRole('progressbar').getAttribute('aria-valuenow'), '2', 'the ring is full');

  // A revert outweighs a question; this step cites the spec, so the spec choice is required.
  await pill(page, '되돌림').click();
  assert.equal(await save(page).innerText(), '되돌림으로 저장');
  assert.match(await save(page).getAttribute('class'), /criticalSolid/);
  assert.equal(await page.getByText('되돌리는 이유', { exact: true }).isVisible(), true);
  await page.getByLabel('되돌리는 이유', { exact: true }).fill('경계는 10개로 둔다');
  assert.equal(await save(page).isDisabled(), true, 'the spec choice is still open');
  assert.match(await page.getByRole('radiogroup', { name: 'spec 처리' }).innerText(), /미룬다\s*맞는 동작이지만 이번에는 하지 않습니다/, 'every choice says what it does before one is picked');
  await page.getByRole('radiogroup', { name: 'spec 처리' }).getByRole('radio', { name: 'spec이 틀렸다' }).click();
  assert.equal(await save(page).isDisabled(), false);
  await tab(page, '결정 기록').click();
  assert.equal(await page.getByRole('checkbox', { name: '저장소에 계속 유지' }).isDisabled(), true, 'nothing is recorded while work goes back');
  assert.equal(await page.getByText('질문이나 되돌림이 있어 이번에는 남기지 않음').isVisible(), true);

  // Everything understood: sign, keeping the decision and choosing the spec lifetime.
  await tab(page, '이해 점검').click();
  await page.getByRole('button', { name: /^1단계/ }).click();
  await pill(page, '이해함').click();
  assert.equal(await save(page).innerText(), '서명하고 저장');
  await tab(page, '결정 기록').click();
  const keep = page.getByRole('checkbox', { name: '저장소에 계속 유지' });
  assert.equal(await keep.isChecked(), true, 'a proposed decision is kept unless unchecked');
  assert.equal(await keep.isDisabled(), false);
  await page.getByText('저장소에 계속 유지', { exact: true }).click();
  assert.equal(await keep.isChecked(), false, 'clicking the label clears the box');
  await keep.click();
  assert.equal(await keep.isChecked(), true);
  const lifetime = page.getByRole('radiogroup', { name: 'spec 수명' });
  assert.equal(await lifetime.getByRole('radio', { name: '유지' }).isChecked(), true, 'the project default is chosen first');
  assert.match(await lifetime.innerText(), /docs\/specs\/archive\//, 'each lifetime says what it does');
  assert.equal(await save(page).isDisabled(), false, 'the owner of a kept spec is optional');
  await page.getByLabel('spec 소유자 (선택)').fill('결제팀');
  assert.equal(await save(page).isDisabled(), false);
  await save(page).click();

  await page.getByText('서명 완료 · 에이전트가 PR을 만들 수 있음').waitFor();
  // Signing offers to close the tab. A page Playwright opened is not one a script may close, so
  // the browser refuses and a dialog, which a refresh cannot clear, asks to close it by hand.
  const offer = page.getByRole('dialog');
  assert.match(await offer.innerText(), /^서명을 마쳤습니다\s+대시보드를 닫을까요\?/);
  await offer.getByRole('button', { name: '닫기', exact: true }).click();
  await page.getByText('브라우저가 이 탭을 닫지 못하게 했습니다. 탭을 직접 닫아 주세요.').waitFor();
  await page.waitForTimeout(1000);
  assert.equal(await page.getByText('브라우저가 이 탭을 닫지 못하게 했습니다. 탭을 직접 닫아 주세요.').isVisible(), true, 'a refresh does not clear it');
  await page.getByRole('dialog').getByRole('button', { name: '확인', exact: true }).click();
  await page.locator('dialog').waitFor({ state: 'detached' });
  const done = await page.locator('main').innerText();
  assert.match(done, /이해함\s+할인 경계가 10개에서 100개로 바뀜/);
  assert.match(done, /결정 유지\s+100개 이상만 할인/);
  assert.match(done, /머지할 때 spec: 유지 \(소유자: 결제팀\)/);
  assert.match(done, /다음 단계: 반영 요청/);
  const { state, record } = await signedJudgment(home, taskId);
  assert.equal(state, 'approved');
  assert.equal(record.schemaVersion, 3);
  assert.equal(record.outcome, 'accepted');
  assert.deepEqual(record.items.map((/** @type {any} */ i) => [i.id, i.verdict, i.reason]), [['s1', 'understood', undefined], ['s2', 'understood', undefined]]);
  assert.deepEqual(record.decisions.map((/** @type {any} */ d) => [d.id, d.keep]), [['bulk', true]]);
  assert.deepEqual(record.specAfterMerge, { action: 'keep', specs: ['docs/specs/cart.md'], owner: '결제팀' });
  assert.ok(record.signature, 'the judgment is signed');
  assert.deepEqual(errors, []);
});

test('browser: a step shows its code beside the explanation, stacked on a narrow screen', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '이해 점검').click();
  const body = page.locator('.hl-x-step .hl-x-body');
  const code = page.locator('.hl-x-step .hl-x-code');
  await code.waitFor();
  let b = await body.boundingBox();
  let c = await code.boundingBox();
  assert.ok(c.x >= b.x + b.width, 'wide: the code sits right of the explanation');
  assert.notEqual(await code.locator('.hl-x-code-body').evaluate((/** @type {any} */ el) => /** @type {any} */ (globalThis).getComputedStyle(el).maxHeight), 'none', 'long code scrolls inside its box');
  await page.setViewportSize({ width: 400, height: 800 });
  b = await body.boundingBox();
  c = await code.boundingBox();
  assert.ok(c.y >= b.y + b.height, 'narrow: the code sits below the explanation');
  assert.deepEqual(errors, []);
});


test('browser: on a 320px wide window the tab row scrolls instead of cutting off 작업 정보', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await page.setViewportSize({ width: 320, height: 800 });
  const list = page.locator('.hl-x-nav [role="tablist"]');
  await list.waitFor();
  const box = /** @type {{ x: number, width: number }} */ (await list.boundingBox());
  assert.ok(box.x + box.width <= 320, `the tab row ends inside the window (${box.x + box.width}px)`);
  await list.evaluate((/** @type {any} */ el) => void (el.scrollLeft = el.scrollWidth));
  const info = /** @type {{ x: number, width: number }} */ (await tab(page, '작업 정보').boundingBox());
  assert.ok(info.x >= 0 && info.x + info.width <= 320, '작업 정보 scrolls into view');
  assert.deepEqual(errors, []);
});

test('browser: on a 320px wide window what is left to save shows inside the window', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await page.setViewportSize({ width: 320, height: 800 });
  await tab(page, '이해 점검').click();
  await pill(page, '질문 있음').click();
  await page.locator('.hl-x-save').hover();
  const help = page.locator('.hl-x-save-help');
  await help.waitFor();
  assert.match(await help.innerText(), /내용을 적지 않은 질문·되돌림 1개/);
  const box = /** @type {{ x: number, width: number }} */ (await help.boundingBox());
  assert.ok(box.x >= 0 && box.x + box.width <= 320, `the bubble stays inside the window (${box.x}px to ${box.x + box.width}px)`);
  const save = /** @type {{ x: number, width: number }} */ (await page.locator('#judge-submit').boundingBox());
  const arrow = /** @type {{ x: number, width: number }} */ (await help.locator('.seed-help-bubble__arrow').boundingBox());
  assert.ok(arrow.x >= save.x && arrow.x + arrow.width <= save.x + save.width, 'the arrow still points at the save button');
  assert.deepEqual(errors, []);
});

test('browser: typing a question leaves the tab row and the step buttons in place', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '이해 점검').click();
  await pill(page, '질문 있음').click();
  const field = page.getByLabel('에이전트에게 물어볼 내용', { exact: true });
  await field.click();
  await page.keyboard.type('왜');
  assert.match(await tab(page, '이해 점검').innerText(), /1\/2/, 'the first letter completes the step');
  const kept = [await tab(page, '작업 정보').elementHandle(), await page.getByRole('button', { name: /^2단계/ }).elementHandle()];
  await page.keyboard.type(' 그런가요?');
  for (const el of kept) assert.equal(await el.evaluate((/** @type {any} */ e) => e.isConnected), true, 'not drawn again on a keystroke');
  assert.equal(await field.inputValue(), '왜 그런가요?');
  assert.deepEqual(errors, []);
});

test('browser: each tab of the judgment screen controls its own panel, named after the tab without its badge', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await page.locator('.hl-x-nav').waitFor();
  const names = ['수정 전·후', '이해 점검', '결정 기록', '작업 정보'];
  for (const name of names) {
    await tab(page, name).click();
    const open = openPanel(page);
    assert.equal(await open.count(), 1, `${name}: one panel shows`);
    assert.equal(await open.getAttribute('id'), await tab(page, name).getAttribute('aria-controls'), `${name}: the tab controls the panel shown`);
    assert.equal(await page.getByRole('tabpanel', { name, exact: true }).count(), 1, `${name}: the panel is named after the tab`);
    assert.equal(await page.locator('[role="tabpanel"][hidden]').count(), names.length - 1, `${name}: the other panels are hidden`);
    const box = await tab(page, name).boundingBox();
    await page.waitForFunction((/** @type {number} */ x) => Math.abs(/** @type {any} */ (globalThis).document.querySelector('.hl-x-nav .seed-tabs__indicator').getBoundingClientRect().x - x) < 1, box.x);
  }
  assert.deepEqual(errors, []);
});

test('browser: a failure banner is announced as an alert', { skip, timeout: 120_000 }, async (t) => {
  const { page, server } = await openTask(t);
  await page.locator('.hl-x-nav').waitFor();
  await server.close();
  const alert = page.getByRole('alert');
  await alert.filter({ hasText: '서버 연결 끊김' }).waitFor({ timeout: 10_000 });
  assert.equal(await page.locator('#banner [role="status"]').count(), 0, 'not a polite status');
});

test('browser: a long state name wraps inside its box in the state diagram', { skip, timeout: 120_000 }, async (t) => {
  const states = [
    { id: 'cart', label: '장바구니' },
    { id: 'wait', label: '결제 대기 중인 장바구니 주문 확인 단계' },
    { id: 'bank', label: 'waiting for the payment confirmation from the bank' },
    { id: 'done', label: 'awaiting_approval', end: true },
  ];
  const transitions = [{ from: 'cart', to: 'wait', change: 'same' }, { from: 'wait', to: 'bank', change: 'same' }, { from: 'bank', to: 'done', change: 'same' }];
  const { page, errors } = await openTask(t, { editDraft: (d) => void (d.compare = { type: 'states', node: 'total', states, transitions }) });
  await page.locator('.hl-x-states').waitFor();
  const boxes = await page.locator('.hl-x-states g').evaluateAll((/** @type {any[]} */ gs) =>
    gs.map((g) => {
      const r = g.querySelector('rect').getBBox();
      const x = g.querySelector('text').getBBox();
      return { name: g.querySelector('text').textContent, inside: x.x >= r.x && x.x + x.width <= r.x + r.width && x.y >= r.y && x.y + x.height <= r.y + r.height };
    }),
  );
  for (const b of boxes) assert.ok(b.inside, `${b.name} stays inside its box`);
  assert.equal(await page.locator('.hl-x-states text', { hasText: 'awaiting_approval' }).locator('tspan').count(), 0, 'a name that fits stays on one line');
  assert.deepEqual(errors, []);
});

test('browser: the judgment bar stays in view while a step is taller than the panel, and covers none of it at the end', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await page.setViewportSize({ width: 1280, height: 500 });
  await tab(page, '이해 점검').click();
  const scroller = page.locator('.hl-x-scroller');
  const bar = page.locator('.hl-x-judge');
  const box = async (/** @type {any} */ l) => /** @type {{ y: number, height: number }} */ (await l.boundingBox());
  assert.match(await bar.innerText(), /단계 1\/2\s*할인 경계가 10개에서 100개로 바뀜[\s\S]*이해함\s*질문 있음\s*되돌림/);
  assert.ok(await scroller.evaluate((/** @type {any} */ s) => s.scrollHeight > s.clientHeight + 100), 'the step runs past the panel');
  const view = await box(scroller);
  let b = await box(bar);
  assert.ok(b.y >= view.y && b.y + b.height <= view.y + view.height + 1, 'the bar is in view before scrolling');
  await pill(page, '이해함').click();
  assert.equal(await pill(page, '이해함').getAttribute('aria-pressed'), 'true');
  // At the end the bar sits under the step's last content.
  await scroller.evaluate((/** @type {any} */ s) => void (s.scrollTop = s.scrollHeight));
  b = await box(bar);
  const content = await box(page.locator('.hl-x-step .hl-x-split'));
  assert.ok(content.y + content.height <= b.y, 'the last content is above the bar');
  assert.deepEqual(errors, []);
});

/** How a changed value is marked: filled or only underlined. @param {any} mark */
const markStyle = (mark) =>
  mark.evaluate((/** @type {any} */ el) => {
    const st = /** @type {any} */ (globalThis).getComputedStyle(el);
    return { filled: st.backgroundColor !== 'rgba(0, 0, 0, 0)', dotted: st.textDecorationLine.includes('underline') && st.textDecorationStyle === 'dotted' };
  });

test('browser: values no probe ran are marked as the agent\'s claim, not filled like run values', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, { editDraft: (d) => void delete d.steps[0].evidence });
  await page.locator('.hl-x-nav').waitFor();
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  const behave = page.locator('.hl-x-split > .hl-x-code').first();
  assert.match(await behave.locator('.hl-x-code-head').innerText(), /동작\s*에이전트 설명 · 실행으로 확인 안 됨/);
  assert.doesNotMatch(await behave.locator('.hl-x-code-head').innerText(), /실행 확인(?! 안)/);
  assert.deepEqual(await markStyle(behave.locator('.hl-x-behave mark').first()), { filled: false, dotted: true });
  await tab(page, '이해 점검').click();
  assert.equal(await page.locator('.hl-x-ba-after mark').innerText(), '100개');
  assert.deepEqual(await markStyle(page.locator('.hl-x-ba-after mark')), { filled: false, dotted: true }, 'a step without evidence is a claim too');
  assert.deepEqual(errors, []);
});

test('browser: a behavior and a step a probe backs say 실행 확인 and keep the filled mark', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, { editDraft: (d) => void (d.compare.evidence = { probe: 'p1', text: '12개 구매 결제액 108 → 120' }) });
  await page.locator('.hl-x-nav').waitFor();
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  const behave = page.locator('.hl-x-split > .hl-x-code').first();
  assert.match(await behave.locator('.hl-x-code-head').innerText(), /동작\s*실행 확인$/);
  assert.deepEqual(await markStyle(behave.locator('.hl-x-behave mark').first()), { filled: true, dotted: false });
  assert.match(await openPanel(page).locator(':scope > .hl-x-evidence summary').innerText(), /^실행 확인\s+12개 구매 결제액 108 → 120$/, 'the evidence chip stays');
  await tab(page, '이해 점검').click();
  assert.deepEqual(await markStyle(page.locator('.hl-x-ba-after mark')), { filled: true, dotted: false });
  assert.deepEqual(errors, []);
});

test('browser: an unexplained change can be asked about; questions go back without decisions', { skip, timeout: 120_000 }, async (t) => {
  // Step 1 points at lines 1-2, so the changed line 3 is explained by no step.
  const { page, errors, home, taskId } = await openTask(t, {
    baseFiles: SMALL_TEST,
    editDraft: (d) => {
      d.steps[0].locs = [{ file: 'src/cart.mjs', lines: [1, 2], symbol: 'total' }];
      d.decisions = [DECISION];
    },
  });
  await page.locator('.hl-x-nav').waitFor();
  assert.match(await tab(page, '이해 점검').innerText(), /0\/3/);
  await tab(page, '이해 점검').click();
  // The changed lines no step explains follow the steps, after a divider.
  assert.match(await page.locator('.hl-x-stepnav').innerText(), /1\s*2\s*설명 안 된 줄\s*!1/);
  await page.getByRole('button', { name: '설명 안 된 줄 1', exact: true }).click();
  const extra = page.locator('.hl-x-extra');
  assert.match(await extra.innerText(), /src\/cart\.mjs:3[\s\S]*return qty >= 10 \?[\s\S]*return qty >= 100 \?/);
  await pill(page, '설명 요청').click();
  assert.equal(await save(page).innerText(), '질문 보내기');
  // The question about an unexplained change is optional.
  await page.getByLabel('에이전트에게 물어볼 내용 (선택)').fill('이 줄은 왜 바뀌었나?');
  assert.match(await tab(page, '이해 점검').innerText(), /1\/3/);
  await page.getByRole('button', { name: /^1단계/ }).click();
  await pill(page, '이해함').click();
  await page.getByRole('button', { name: '2단계', exact: true }).click();
  await pill(page, '이해함').click();
  assert.match(await tab(page, '이해 점검').innerText(), /3\/3/);
  assert.equal(await save(page).isDisabled(), false);
  assert.equal(await save(page).innerText(), '질문 보내기');
  await save(page).click();

  await page.getByText('질문을 보냄 · 에이전트가 답하면 다시 열림').waitFor();
  assert.equal(await page.locator('.hl-snackbars').innerText(), '질문을 보냈습니다', 'a snackbar says the save went through');
  await page.locator('.hl-snackbars .seed-snackbar__root').waitFor({ state: 'detached', timeout: 10_000 });
  await page.waitForTimeout(500);
  assert.equal(await page.locator('dialog').count(), 0, 'only signing offers to close the tab');
  assert.match(await page.locator('main').innerText(), /설명 요청\s+설명되지 않은 변경 src\/cart\.mjs:3 · 이 줄은 왜 바뀌었나\?/);
  const { state, record } = await signedJudgment(home, taskId);
  assert.equal(state, 'returned');
  assert.equal(record.outcome, 'asked');
  assert.equal(record.decisions, undefined, 'decisions are answered only when everything is accepted');
  assert.equal(record.specAfterMerge, undefined);
  const asked = record.items.find((/** @type {any} */ i) => i.kind === 'unexplained');
  assert.deepEqual([asked.verdict, asked.reason], ['ask', '이 줄은 왜 바뀌었나?']);
  assert.deepEqual(errors, []);
});

test('browser: an unexplained change longer than 200 lines shows the first 200 and says how many are left out', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, { headFiles: LONG_FILE });
  await tab(page, '이해 점검').click();
  await page.getByRole('button', { name: '설명 안 된 줄 1', exact: true }).click();
  const code = await page.locator('.hl-x-extra .hl-x-code-body').innerText();
  assert.match(code, /export const v200 = 200;\s*\(이하 50줄 생략\)$/);
  assert.doesNotMatch(code, /v201/);
  assert.deepEqual(errors, []);
});

test('browser: leaving with an unsaved judgment asks first, and a reload brings the judgment back', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '이해 점검').click();
  await pill(page, '이해함').click();
  await page.getByRole('button', { name: '2단계', exact: true }).click();
  await pill(page, '질문 있음').click();
  await page.getByLabel('에이전트에게 물어볼 내용', { exact: true }).fill('합계는 왜 그대로인가?');
  page.removeAllListeners('dialog');
  /** @type {string[]} */
  const asked = [];
  page.on('dialog', (/** @type {any} */ d) => {
    asked.push(d.type());
    void d.accept();
  });
  await page.reload();
  await tab(page, '이해 점검').waitFor();
  assert.deepEqual(asked, ['beforeunload'], 'the browser asks before the judgment is lost');
  assert.match(await tab(page, '이해 점검').innerText(), /2\/2/, 'the verdicts come back');
  await page.getByRole('button', { name: /^2단계/ }).click();
  assert.equal(await pill(page, '질문 있음').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('에이전트에게 물어볼 내용', { exact: true }).inputValue(), '합계는 왜 그대로인가?');
  assert.deepEqual(errors, []);
});

test('browser: a row of the behavior shows the code behind it, before and after the change', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, {
    editDraft: (d) => {
      d.flow.unshift({ id: 'sum', label: '합계', file: 'src/cart.mjs', lines: [2, 2], explain: '수량과 단가를 곱합니다.' });
      d.compare = {
        type: 'table',
        node: 'total',
        rows: [
          { situation: '12개 구매 결제액', before: '108원', after: '120원', node: 'total' },
          { situation: '합계 계산', before: '수량 × 단가', after: '수량 × 단가', node: 'sum' },
        ],
      };
    },
  });
  await page.locator('.hl-x-nav').waitFor();
  const rows = page.locator('.hl-x-rows tbody tr');
  // Before the change, the row that will change says so.
  assert.match(await rows.nth(0).innerText(), /12개 구매 결제액\s*108원\s*◀?\s*수정 후 달라짐/);
  assert.match(await page.locator('.hl-x-node[aria-pressed="true"]').innerText(), /결제액 계산/, 'the changed node is selected first');
  await rows.nth(1).click();
  assert.match(await page.locator('.hl-x-node[aria-pressed="true"]').innerText(), /^합계/);
  assert.equal((await page.locator('.hl-x-code-body').innerText()).trim(), '2\n  const sum = qty * unit;');
  await rows.nth(0).click();
  assert.match(await page.locator('.hl-x-node[aria-pressed="true"]').innerText(), /결제액 계산/);
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  assert.match(await rows.nth(0).innerText(), /108원\s*120원\s*●?\s*바뀜/);
  assert.equal(await rows.nth(0).locator('s').innerText(), '108원');
  assert.equal(await rows.nth(0).locator('mark').innerText(), '120원');
  assert.deepEqual(errors, []);
});

test('browser: a revert asks first in the page, then sends the work back', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId } = await openTask(t);
  await tab(page, '이해 점검').click();
  await pill(page, '이해함').click();
  await page.getByRole('button', { name: /^2단계/ }).click();
  await pill(page, '되돌림').click();
  await page.getByLabel('되돌리는 이유', { exact: true }).fill('합계도 바꿔야 한다');
  assert.equal(await page.getByRole('radiogroup', { name: 'spec 처리' }).count(), 0, 'a step that cites no spec asks no spec choice');
  await save(page).click();
  const dialog = page.getByRole('alertdialog');
  assert.match(await dialog.innerText(), /^되돌림으로 저장할까요\?\s+되돌림이 있어 작업이 에이전트에게 돌아갑니다/);
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'detached' });
  assert.equal(await page.locator(':focus').getAttribute('id'), 'judge-submit', 'focus goes back to the save button');
  await save(page).click();
  await dialog.getByRole('button', { name: '되돌림으로 저장', exact: true }).click();
  await page.getByText('되돌림으로 저장됨 · 작업이 에이전트에게 돌아감').waitFor();
  const { state, record } = await signedJudgment(home, taskId);
  assert.equal(state, 'returned');
  assert.equal(record.outcome, 'returned');
  assert.deepEqual(record.items.map((/** @type {any} */ i) => [i.id, i.verdict, i.reason]), [['s1', 'understood', undefined], ['s2', 'revert', '합계도 바꿔야 한다']]);
  assert.deepEqual(errors, []);
});

test('browser: with nothing to record, 결정 기록 shows 0 and prev and next skip it', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, { specs: [] });
  await page.locator('.hl-x-nav').waitFor();
  assert.equal(await tab(page, '결정 기록').innerText(), '결정 기록\n0');
  await tab(page, '이해 점검').click();
  assert.equal(await prevButton(page).innerText(), '← 수정 전·후');
  assert.equal(await nextButton(page).isDisabled(), true, 'nothing follows 이해 점검');
  // The tab still opens and says why it is empty; prev goes back to 이해 점검.
  await tab(page, '결정 기록').click();
  assert.match(await openPanel(page).innerText(), /남길 결정 기록 없음/);
  assert.equal(await prevButton(page).innerText(), '← 이해 점검');
  assert.deepEqual(errors, []);
});

test('browser: discarding the task is a destructive button folded under 위험 영역 in 작업 정보', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId } = await openTask(t);
  await tab(page, '작업 정보').click();
  const discard = page.getByRole('button', { name: '작업 폐기' });
  assert.equal(await discard.isVisible(), false, 'hidden until 위험 영역 opens');
  await openPanel(page).locator('summary', { hasText: '위험 영역' }).click();
  await discard.click();
  const dialog = page.getByRole('alertdialog');
  assert.match(await dialog.innerText(), /이 인계를 폐기할까요\?/);
  await dialog.getByRole('button', { name: '취소', exact: true }).click();
  await dialog.waitFor({ state: 'detached' });
  assert.equal(deriveState(await readEvents(taskPaths(home, taskId).events)), 'awaiting_approval', '취소 keeps the task');
  await discard.click();
  await dialog.getByRole('button', { name: '폐기', exact: true }).click();
  await page.getByText('폐기됨').first().waitFor();
  assert.equal(await page.locator('.hl-snackbars').innerText(), '작업을 폐기했습니다');
  assert.equal(deriveState(await readEvents(taskPaths(home, taskId).events)), 'discarded');
  assert.deepEqual(errors, []);
});

test('browser: without the explanation data the page says the draft must be handed in again', { skip, timeout: 120_000 }, async (t) => {
  const pw = await import(pathToFileURL(path.join(/** @type {string} */ (PLAYWRIGHT_CORE), 'index.mjs')).href);
  const { chromium } = pw.default ?? pw;
  const { home, taskId } = await judgedTask();
  await rm(taskPaths(home, taskId).explain);
  const server = await createDashboardServer({ home, port: 0, version: '0.0.0-test', codeHash: 'test', keystore: 'file' });
  t.after(() => server.close());
  const browser = await chromium.launch({ executablePath: CHROMIUM, headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${server.port}/r/-/w/-/t/${taskId}`);
  await page.getByText('설명 자료가 없음').waitFor();
  assert.match(await page.locator('main').innerText(), /에이전트에게 초안을 다시 제출하게 하세요/);
  assert.equal(await page.locator('#judge-submit').count(), 0);
});

/** A line offered in 줄 짚기. @param {any} page @param {string} file @param {number} n */
const pickLine = (page, file, n) => page.locator(`.hl-x-pick-ln[data-key="pick:${file}:${n}"]`);

test('browser: 줄 짚기 — a step asked shows only its claim and the changed lines; a pick opens it, 모르겠음 shows the answer', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors, home, taskId } = await openTask(t, {}, twoHunkTask);
  await tab(page, '이해 점검').click();
  const step = page.locator('.hl-x-step');
  assert.equal(await step.locator('h3').innerText(), '1. 할인 경계가 10개에서 100개로 바뀜');
  assert.match(await step.innerText(), /수정 전\s*10개 이상 사면 10% 할인\s*수정 후\s*100개 이상 사면 10% 할인/);
  assert.equal(await page.getByRole('heading', { name: '이 동작이 결정되는 줄을 고르세요' }).isVisible(), true);
  assert.equal(await step.locator('.hl-x-body, .hl-x-step-code, .hl-x-evidence, .hl-x-pills').count(), 0, 'no body, code, evidence or verdict yet');
  assert.equal(await step.locator('.hl-x-pick > p').innerText(), '아래 코드에서 해당하는 줄을 클릭하세요.');
  await step.locator('.hl-x-pick-ln').first().hover();
  assert.notEqual(await step.locator('.hl-x-pick-ln').first().evaluate((/** @type {any} */ el) => /** @type {any} */ (globalThis).getComputedStyle(el).boxShadow), 'none', 'the line under the pointer is marked');
  assert.deepEqual(await step.locator('.hl-x-code-head').allInnerTexts(), ['src/cart.mjs', 'src/ship.mjs']);
  assert.equal(await step.locator('.hl-x-pick-ln').count(), 7, 'every changed hunk with its context');
  assert.equal(await step.locator('.hl-x-ln--add, .hl-x-ln--del').count(), 0, 'no diff marks');
  assert.doesNotMatch(await step.innerText(), /return qty >= 10 \?/, 'no deleted line');
  await page.locator('.hl-x-save').click();
  assert.match(await page.locator('.hl-x-save .seed-help-bubble__content').innerText(), /줄을 고르지 않은 단계 2개/);

  // A click records the pick; the step opens with its code, body and evidence.
  await pickLine(page, 'src/cart.mjs', 3).click();
  await step.locator('.hl-x-pick-result').waitFor();
  assert.match(await step.locator('.hl-x-pick-result').innerText(), /줄 짚기 맞음\s*고른 줄 src\/cart\.mjs:3/);
  assert.match(await step.locator('.hl-x-body').innerText(), /total\(\)의 비교 기준이 10에서 100으로/);
  assert.equal(await step.locator('.hl-x-step-code .hl-x-code-head').innerText(), 'src/cart.mjs:3');
  assert.match(await step.locator('.hl-x-evidence summary').innerText(), /^실행 확인\s+12개 구매 결제액 108 → 120$/);
  assert.equal(await step.locator('.hl-x-pick-ln').count(), 0);
  await pill(page, '이해함').click();

  // 모르겠음 counts as a miss and shows where the answer was; the verdict chosen before stays.
  await page.getByRole('button', { name: '3단계', exact: true }).click();
  assert.equal(await step.locator('.hl-x-pills').count(), 0);
  await page.getByRole('button', { name: '모르겠음', exact: true }).click();
  await step.locator('.hl-x-pick-result').waitFor();
  assert.match(await step.locator('.hl-x-pick-result').innerText(), /줄 짚기 틀림\s*모르겠음 · 정답 src\/ship\.mjs:2/);
  assert.equal(await step.locator('.hl-x-step-code .hl-x-code-head').innerText(), 'src/ship.mjs:2');
  assert.equal(await pill(page, '이해함').isDisabled(), false, 'record mode lets a miss be understood');
  await pill(page, '이해함').click();
  await page.getByRole('button', { name: /^1단계/ }).click();
  assert.equal(await pill(page, '이해함').getAttribute('aria-pressed'), 'true', 'picking did not reset the judgment');
  await page.getByRole('button', { name: /^2단계/ }).click();
  await pill(page, '이해함').click();

  await tab(page, '결정 기록').click();
  await save(page).click();
  await page.getByText('서명 완료 · 에이전트가 PR을 만들 수 있음').waitFor();
  const { record } = await signedJudgment(home, taskId);
  assert.deepEqual(record.items.map((/** @type {any} */ i) => [i.id, i.pathCheck]), [
    ['s1', { file: 'src/cart.mjs', line: 3, hit: true }],
    ['s2', undefined],
    ['s3', { file: null, line: null, hit: false }],
  ]);
  assert.deepEqual(errors, []);
});

test('browser: 줄 짚기 takes no keyboard focus; with require a missed step cannot be 이해함', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, { config: { schemaVersion: 1, judge: { pathCheck: 'require' } } }, twoHunkTask);
  await tab(page, '이해 점검').click();
  const lines = page.locator('.hl-x-pick-ln');
  assert.deepEqual(await lines.evaluateAll((/** @type {any[]} */ els) => els.map((el) => el.tabIndex)), [-1, -1, -1, -1, -1, -1, -1], 'no tab stop on the lines');
  assert.equal(await page.getByRole('button', { name: '모르겠음', exact: true }).evaluate((/** @type {any} */ el) => el.tabIndex), -1);
  await lines.nth(1).click();
  const result = page.locator('.hl-x-pick-result');
  await result.waitFor();
  assert.match(await result.innerText(), /줄 짚기 틀림\s*고른 줄 src\/cart\.mjs:2 · 정답 src\/cart\.mjs:3/);
  assert.equal(await pill(page, '이해함').isDisabled(), true);
  assert.equal(await pill(page, '질문 있음').isDisabled(), false);
  assert.equal(await pill(page, '되돌림').isDisabled(), false);
  assert.deepEqual(errors, []);
});

/** The jump button in the judgment bar. @param {any} page */
const jump = (page) => page.locator('.hl-x-jump button');
/** The step or line shown in the judgment bar. @param {any} page */
const barAt = (page) => page.locator('.hl-x-judge-at');

test('browser: the jump button in the judgment bar goes to the next open item, wraps, and ends at 결정 기록', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '이해 점검').click();
  assert.equal(await jump(page).innerText(), '다음 미판정 →');
  assert.equal(await jump(page).isEnabled(), true, 'it works before this step is judged');
  const before = await pill(page, '이해함').boundingBox();
  await pill(page, '이해함').click();
  const after = await pill(page, '이해함').boundingBox();
  assert.ok(Math.abs(before.y - after.y) < 1 && Math.abs(before.x + before.width - (after.x + after.width)) < 1, 'choosing a verdict leaves the pills where they were');
  await jump(page).click();
  assert.match(await barAt(page).innerText(), /단계 2\/2/);
  // Everything else is done: only 결정 기록 is left, once this step is judged too.
  assert.equal(await jump(page).innerText(), '결정 기록 →');
  assert.equal(await jump(page).isDisabled(), true, 'this step still misses its verdict');
  await pill(page, '이해함').click();
  await jump(page).click();
  assert.equal(await tab(page, '결정 기록').getAttribute('aria-selected'), 'true');
  assert.deepEqual(errors, []);
});

test('browser: the jump button names the unexplained lines, and wraps to the first step', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, {
    baseFiles: SMALL_TEST,
    editDraft: (d) => void (d.steps[0].locs = [{ file: 'src/cart.mjs', lines: [1, 2], symbol: 'total' }]),
  });
  await tab(page, '이해 점검').click();
  await pill(page, '이해함').click();
  await page.getByRole('button', { name: '2단계', exact: true }).click();
  await pill(page, '이해함').click();
  await page.getByRole('button', { name: '1단계 이해함', exact: true }).click();
  assert.equal(await jump(page).innerText(), '설명 안 된 줄로 →');
  await jump(page).click();
  assert.match(await barAt(page).innerText(), /설명 안 된 줄 1\/1/);
  assert.equal(await jump(page).innerText(), '결정 기록 →');
  assert.equal(await jump(page).isDisabled(), true);
  await pill(page, '확인함').click();
  assert.equal(await jump(page).isEnabled(), true);
  // Back on a step with the others done, a missed step wraps.
  await page.getByRole('button', { name: '1단계 이해함', exact: true }).click();
  await pill(page, '질문 있음').click();
  await page.getByRole('button', { name: '설명 안 된 줄 1 확인함', exact: true }).click();
  assert.equal(await jump(page).innerText(), '다음 미판정 →', 'a missing text is something left, and the line goes back to the step');
  await jump(page).click();
  assert.match(await barAt(page).innerText(), /단계 1\/2/);
  assert.deepEqual(errors, []);
});

test('browser: with nothing left and nothing to record the jump button takes no room', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t, { specs: [] });
  await tab(page, '이해 점검').click();
  await pill(page, '이해함').click();
  assert.equal(await jump(page).isVisible(), true, 'the other step is open');
  await jump(page).click();
  await pill(page, '이해함').click();
  assert.equal(await jump(page).isHidden(), true);
  assert.equal((await page.locator('.hl-x-jump').boundingBox()), null, 'the divider goes too');
  assert.deepEqual(errors, []);
});

test('browser: 작업 정보 hides prev and next, which could never be used there', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '작업 정보').click();
  assert.equal(await prevButton(page).count(), 0);
  assert.equal(await nextButton(page).count(), 0);
  assert.equal(await save(page).isVisible(), true);
  await tab(page, '이해 점검').click();
  assert.equal(await prevButton(page).isVisible(), true);
  assert.equal(await nextButton(page).isVisible(), true);
  assert.deepEqual(errors, []);
});

test('browser: a matrix takes the full width with the code below it, a state diagram has the code beside it, and nothing is cut off', { skip, timeout: 120_000 }, async (t) => {
  const matrix = { type: 'matrix', node: 'total', cols: ['조회', '수정', '삭제'], rows: [{ label: '상담원', cells: [[true, true], [false, true], [false, '✗ 불가 본인 것만']], node: 'total' }] };
  const states = Array.from({ length: 4 }, (_, i) => ({ id: `s${i}`, label: `상태 ${i}` }));
  const diagram = { type: 'states', node: 'total', states, transitions: states.slice(1).map((s, i) => ({ from: `s${i}`, to: s.id, change: 'same' })) };
  for (const [compare, view] of /** @type {[any, string][]} */ ([[matrix, '.hl-x-matrix'], [diagram, '.hl-x-states']])) {
    const { page, errors } = await openTask(t, { editDraft: (d) => void (d.compare = compare) });
    await page.locator(view).waitFor();
    const v = await page.locator(view).boundingBox();
    const code = await page.locator('.hl-x-split .hl-x-code').last().boundingBox();
    if (compare === matrix) assert.ok(code.y >= v.y + v.height, 'the code sits below the matrix');
    else assert.ok(code.x >= v.x + v.width && code.y < v.y + v.height, 'the code sits beside the state diagram');
    assert.ok(await page.locator('.hl-x-split .hl-x-scroll').evaluate((/** @type {any} */ el) => el.scrollWidth <= el.clientWidth), `${compare.type}: no side scroll at 1280px`);
    if (compare === diagram) {
      const tops = await page.locator('.hl-x-st').evaluateAll((/** @type {any[]} */ els) => els.map((e) => e.getBoundingClientRect().top));
      assert.deepEqual(tops, [...tops].sort((a, b) => a - b), 'states run from top to bottom');
      await page.setViewportSize({ width: 400, height: 800 });
      const low = await page.locator(view).boundingBox();
      assert.ok((await page.locator('.hl-x-split .hl-x-code').last().boundingBox()).y >= low.y + low.height, 'on a narrow window the code goes below');
    }
    assert.deepEqual(errors, []);
  }
});

test('browser: the number line keeps both 0 and 10 when they are close, and no two labels overlap', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await page.locator('.hl-x-axis').waitFor();
  /** @param {number} w */
  const check = async (w) => {
    await page.setViewportSize({ width: w, height: 800 });
    const ticks = await page.locator('.hl-x-tick').evaluateAll((/** @type {any[]} */ els) => els.map((e) => ({ text: e.textContent, ...e.getBoundingClientRect().toJSON() })));
    const names = ticks.map((/** @type {any} */ x) => x.text);
    assert.ok(names.includes('0개') && names.includes('10개') && names.includes('200개'), `${w}px: ${names}`);
    for (const [i, a] of ticks.entries()) for (const b of ticks.slice(i + 1)) assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5, `${w}px: ${a.text} and ${b.text} do not overlap`);
  };
  await check(1280);
  await check(1024);
  assert.deepEqual(errors, []);
});

test('browser: long number line labels move to a second row instead of overlapping, also after a resize', { skip, timeout: 120_000 }, async (t) => {
  const compare = {
    type: 'numberline',
    node: 'total',
    min: 0,
    max: 100000,
    unit: '원',
    before: [{ to: 50000, label: '배송비 3,000원' }, { to: 100000, label: '무료 배송' }],
    after: [{ to: 30000, label: '배송비 3,000원' }, { to: 100000, label: '무료 배송' }],
    marks: [{ at: 72000, label: '평균 주문' }],
  };
  const { page, errors } = await openTask(t, { editDraft: (d) => void (d.compare = compare) });
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  await page.locator('.hl-x-shift--back').waitFor();
  for (const w of [1440, 1024, 700]) {
    await page.setViewportSize({ width: w, height: 800 });
    await page.evaluate(() => new Promise((done) => /** @type {any} */ (globalThis).requestAnimationFrame(() => /** @type {any} */ (globalThis).requestAnimationFrame(done))));
    const ticks = await page.locator('.hl-x-tick').evaluateAll((/** @type {any[]} */ els) => els.map((e) => ({ text: e.textContent, ...e.getBoundingClientRect().toJSON() })));
    assert.equal(ticks.length, 5);
    const axis = await page.locator('.hl-x-axis').boundingBox();
    for (const [i, a] of ticks.entries()) {
      assert.ok(a.bottom <= axis.y + axis.height + 0.5, `${w}px: ${a.text} stays inside the axis`);
      for (const b of ticks.slice(i + 1)) assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5 || a.bottom <= b.top + 0.5 || b.bottom <= a.top + 0.5, `${w}px: ${a.text} and ${b.text} do not overlap`);
    }
  }
  assert.deepEqual(errors, []);
});

test('browser: after the change the number line shows where the boundary was, with its name over each range', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await page.locator('.hl-x-axis').waitFor();
  assert.equal(await page.locator('.hl-x-shift').count(), 0, 'before the change nothing has moved yet');
  assert.equal(await page.locator('.hl-x-numberline + .hl-x-legend').count(), 1, 'a range too narrow for its name brings the legend');
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  await page.locator('.hl-x-shift').waitFor();
  assert.deepEqual(await page.locator('.hl-x-seg-name').allTextContents(), ['정가', '10% 할인']);
  assert.equal(await page.locator('.hl-x-numberline + .hl-x-legend').count(), 0);
  assert.deepEqual(await page.locator('s.hl-x-tick').allTextContents(), ['10개']);
  const ticks = await page.locator('.hl-x-tick').evaluateAll((/** @type {any[]} */ els) => els.map((e) => ({ text: e.textContent, ...e.getBoundingClientRect().toJSON() })));
  for (const [i, a] of ticks.entries()) for (const b of ticks.slice(i + 1)) assert.ok(a.right <= b.left + 0.5 || b.right <= a.left + 0.5, `${a.text} and ${b.text} do not overlap`);
  assert.deepEqual(errors, []);
});

test('browser: state diagram lines never share a stretch, and a state nothing leads to any more is faded', { skip, timeout: 120_000 }, async (t) => {
  const states = ['초안', '검토', '승인', '배포', '종료'].map((label, i) => ({ id: `s${i}`, label }));
  /** @type {[number, number, string][]} */
  const edges = [[0, 1, 'removed'], [0, 2, 'added'], [1, 3, 'same'], [0, 4, 'same'], [1, 2, 'same'], [2, 3, 'same'], [3, 4, 'same'], [3, 0, 'same'], [2, 0, 'added'], [4, 2, 'same'], [2, 2, 'same']];
  const transitions = edges.map(([a, b, change]) => ({ from: `s${a}`, to: `s${b}`, change }));
  const { page, errors } = await openTask(t, { editDraft: (d) => void (d.compare = { type: 'states', node: 'total', states, transitions }) });
  await page.locator('.hl-x-states').waitFor();
  assert.equal(await page.locator('.hl-x-st-cut').count(), 0, 'before the change every state is as it was');
  await page.getByRole('radio', { name: '수정 후', exact: true }).click();
  await page.locator('.hl-x-st-cut').waitFor();
  assert.deepEqual(await page.locator('.hl-x-st-cut').allTextContents(), ['검토']);
  const paths = await page.locator('.hl-x-edge').evaluateAll((/** @type {any[]} */ els) => els.map((e) => e.getAttribute('d')));
  assert.equal(paths.length, 10);
  /** The upright part of each line that runs on a lane. */
  const lanes = paths.flatMap((/** @type {string} */ d) => {
    const m = /^M\S+ (\S+) H\S+ Q(\S+) \S+ \S+ \S+ V\S+ Q\S+ (\S+) /.exec(d);
    return m ? [{ x: Number(m[2]), y: [Number(m[1]), Number(m[3])].sort((a, b) => a - b) }] : [];
  });
  assert.equal(lanes.length, 7);
  for (const [i, a] of lanes.entries())
    for (const b of lanes.slice(i + 1)) assert.ok(a.x !== b.x || a.y[1] < b.y[0] || b.y[1] < a.y[0], `two lines share the lane at ${a.x}`);
  assert.deepEqual(errors, []);
});

test('browser: the explanation column is sticky beside the code, and static once the two stack', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '이해 점검').click();
  const text = page.locator('.hl-x-step-text');
  const position = () => text.evaluate((/** @type {any} */ el) => /** @type {any} */ (globalThis).getComputedStyle(el).position);
  assert.equal(await position(), 'sticky');
  await page.setViewportSize({ width: 400, height: 800 });
  assert.equal(await position(), 'static');
  assert.deepEqual(errors, []);
});

test('browser: in 결정 기록 the help of 보관 shows the path without backticks, and the owner field is narrower than the panel', { skip, timeout: 120_000 }, async (t) => {
  const { page, errors } = await openTask(t);
  await tab(page, '결정 기록').click();
  const text = await openPanel(page).innerText();
  assert.match(text, /docs\/specs\/archive\/로 옮깁니다/);
  assert.ok((await page.getByLabel('spec 소유자 (선택)').boundingBox()).width <= 400, 'a short owner field is not as wide as the panel');
  assert.doesNotMatch(text, /`/);
  assert.deepEqual(errors, []);
});
