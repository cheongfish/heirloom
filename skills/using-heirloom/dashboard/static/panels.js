// The judgment screen's panels: 수정 전·후, 이해 점검, 결정 기록 and 작업 정보.

import { post } from './api.js';
import { compareView } from './compare.js';
import { SIDE_LABEL, codeHunk, codeRows, diffLines, diffMarked, evidenceChip, flowLane, judgmentBar, sideLines } from './components.js';
import { h, replace, svgEl } from './dom.js';
import { AFTER_MERGE_HELP, AFTER_MERGE_OPTIONS, VERDICT_LABEL, allItems, discardSection, drawStepNav, mayAccept, panelHead, redraw, refreshChrome, verdictOf } from './judge.js';
import { webHref } from './links.js';
import { clearBanner, loadTask, showBanner, showError, state } from './page.js';
import { BUTTON, badge, button, callout, chip, choiceControl, fieldBlock, radioGroup, textInput } from './seed.js';
import { boundaryCard, noticesBlock, returnLines } from './task-info.js';

/** @typedef {import('./dom.js').Child} Child */
/** @typedef {import('./judge.js').ExplainTab} ExplainTab */
/** @typedef {import('./judge.js').JudgeForm} JudgeForm */
/** @typedef {import('./judge.js').JudgedItem} JudgedItem */
/** @typedef {import('./components.js').Side} Side */
/** @typedef {import('./api.js').ApiError} ApiError */

/** @param {{ file: string, lines?: [number, number] | null }} loc */
const locText = (loc) => (loc.lines ? `${loc.file}:${loc.lines[0]}${loc.lines[1] !== loc.lines[0] ? `-${loc.lines[1]}` : ''}` : loc.file);

// ---------------------------------------------- 수정 전·후

/**
 * The 수정 전 / 수정 후 switch: the behavior and the code both follow it. The side chosen takes
 * the colour its values have in the columns.
 * @param {JudgeForm} f
 */
const sideSwitch = (f) =>
  choiceControl({
    label: '코드 시점',
    key: 'side',
    options: [['before', SIDE_LABEL.before], ['after', SIDE_LABEL.after]],
    tones: { before: 'warning', after: 'positive' },
    value: f.side,
    onchange: (s) => {
      f.side = /** @type {Side} */ (s);
      redraw(f);
    },
  });

/** @param {JudgeForm} f */
function panelCompare(f) {
  const j = f.task.judge;
  const c = j.compare;
  /** @type {any} */
  const sel = j.flow.find((/** @type {any} */ n) => n.id === f.node) ?? j.flow[0];
  return [
    panelHead(f, '수정 전·후', sideSwitch(f)),
    flowLane({
      flow: j.flow,
      lanes: j.lanes,
      side: f.side,
      selected: f.node,
      onselect: (id) => {
        f.node = id;
        f.row = null;
        redraw(f);
      },
    }),
    h(
      'div',
      // A matrix needs more width than a split column gives it.
      { class: `hl-x-split${{ matrix: ' hl-x-split--wide', numberline: ' hl-x-split--code', states: ' hl-x-split--code hl-x-split--pin' }[/** @type {string} */ (c?.type)] ?? ''}` },
      compareView({ f, compare: c }),
      sel
        ? codeHunk({
            title: '이렇게 동작한 코드',
            head: h('span', {}, `${locText(sel)} · ${f.side === 'after' ? 'head' : '기준 커밋'}`),
            body: sideLines(sel.code, f.side),
            foot: sel.explain,
          })
        : null,
    ),
    evidenceChip({ f, evidence: c?.evidence, key: 'compare' }),
    j.inferences.length
      ? h(
          'div',
          { class: 'hl-stack-tight' },
          h('h3', { class: 'hl-x-h3' }, '실행으로 확인하지 못한 것'),
          h('ul', { class: 'hl-x-list' }, j.inferences.map((/** @type {any} */ x) => h('li', {}, x.text, h('span', { class: 'hl-muted' }, ` · ${x.reason}`)))),
        )
      : null,
    j.notes ? h('div', { class: 'hl-stack-tight' }, h('h3', { class: 'hl-x-h3' }, '에이전트 메모'), h('p', { class: 'hl-x-prose' }, j.notes)) : null,
  ];
}

/**
 * What the person said about this item last round, with the agent's answer.
 * @param {any} data a step or an unexplained change
 */
function lastRound(data) {
  if (!data.previous && !data.reply) return null;
  const p = data.previous;
  return h(
    'div',
    { class: 'hl-x-round' },
    p
      ? h('div', { class: 'hl-x-round-row' }, h('span', { class: 'hl-x-round-label' }, p.verdict === 'revert' ? '지난번 되돌린 이유' : '지난번 질문'), h('span', {}, p.reason ?? VERDICT_LABEL[p.verdict] ?? p.verdict))
      : null,
    data.reply ? h('div', { class: 'hl-x-round-row' }, h('span', { class: 'hl-x-round-label' }, '에이전트 답'), h('span', {}, data.reply)) : null,
  );
}

/**
 * A step reverted before: once more would be as often as the screen allows before agreeing on
 * the design, so recommend that first.
 * @param {any} step
 * @param {number} limit
 * @param {string | null} verdict
 */
function stepRedesign(step, limit, verdict) {
  /** @type {{ reason: string }[]} */
  const past = step.returns ?? [];
  if (!past.length || past.length < limit - 1) return null;
  const times = past.length + (verdict === 'revert' ? 1 : 0);
  const lead = times > past.length ? `이번이 ${times}번째 되돌림입니다.` : `이 단계를 이미 ${past.length}번 되돌렸습니다.`;
  return callout('warning', '설계부터 다시 합의하세요', h('span', {}, `${lead} 다시 고치게 하기 전에 원하는 동작부터 정하세요.`, returnLines(past)));
}

/** @param {any[] | undefined} sources */
const sourceList = (sources) =>
  sources?.length
    ? h(
        'ul',
        { class: 'hl-x-sources' },
        sources.map((s) =>
          h('li', {}, s.quote ? h('q', {}, s.quote) : null, h('span', { class: 'hl-muted hl-small' }, s.ref === '@conversation' ? ' 대화' : ` ${s.ref}${s.lines ? ` ${s.lines[0] === s.lines[1] ? s.lines[0] : `${s.lines[0]}-${s.lines[1]}`}행` : ''}`)),
        ),
      )
    : null;

/** A step's before and after, as the agent wrote them. @param {any} s */
const beforeAfter = (s) =>
  s.before || s.after
    ? h(
        'dl',
        { class: `hl-x-ba${s.evidence ? '' : ' hl-x-ba--claimed'}` },
        s.before ? [h('dt', {}, '수정 전'), h('dd', {}, s.before)] : null,
        s.after ? [h('dt', {}, '수정 후'), h('dd', { class: 'hl-x-ba-after' }, s.before ? diffMarked(s.before, s.after, 'after') : s.after)] : null,
      )
    : null;

/**
 * 줄 짚기: every changed hunk of the handoff at head, grouped by file, each line a button to click.
 * @param {JudgeForm} f
 * @param {any} s the step asked
 */
function pickBlock(f, s) {
  /** @type {Map<string, any[]>} */
  const files = new Map();
  for (const hunk of f.task.judge.pathCheck.pool) files.set(hunk.file, [...(files.get(hunk.file) ?? []), hunk]);
  return h(
    'section',
    { class: 'hl-x-pick', 'aria-labelledby': `pick-${s.id}` },
    h('h4', { class: 'hl-x-pick-title', id: `pick-${s.id}` }, '이 동작이 결정되는 줄을 고르세요'),
    h('p', { class: 'hl-muted hl-small' }, '아래 코드에서 해당하는 줄을 클릭하세요.'),
    h(
      'div',
      { class: 'hl-x-pick-files', role: 'group', 'aria-label': '바뀐 코드' },
      [...files].map(([file, hunks]) =>
        codeHunk({
          head: file,
          body: codeRows(
            hunks.map((hunk, k) => [
              k ? h('div', { class: 'hl-x-pick-gap', 'aria-hidden': 'true' }, '⋯') : null,
              hunk.lines.map((/** @type {{ n: number, text: string }} */ l) =>
                h(
                  'button',
                  {
                    type: 'button',
                    class: 'hl-x-ln hl-x-pick-ln',
                    'data-key': `pick:${file}:${l.n}`,
                    'aria-label': `${file} ${l.n}행: ${l.text.trim() || '빈 줄'}`,
                    disabled: f.busy,
                    onclick: () => void pickLine(f, s.id, file, l.n),
                  },
                  h('span', { class: 'hl-x-ln-n', 'aria-hidden': 'true' }, l.n),
                  h('span', { 'aria-hidden': 'true' }, l.text),
                ),
              ),
            ]),
          ),
        }),
      ),
    ),
    h('div', { class: 'hl-row' }, button(BUTTON.outline, '모르겠음', () => void pickLine(f, s.id, null, null), { 'data-key': `pick:${s.id}:unknown`, disabled: f.busy })),
  );
}

/** Where a pick had to land, as `file:line` names. @param {any} s */
const answerText = (s) => (s.answer ?? []).map(locText).join(', ');

/** What the pick of a step came to: right, or wrong with the line picked and the answer. @param {any} s */
function pickResult(s) {
  const c = s.pathCheck;
  const picked = c.line === null ? '모르겠음' : `고른 줄 ${c.file}:${c.line}`;
  return h(
    'div',
    { class: `hl-x-pick-result hl-x-pick-result--${c.hit ? 'hit' : 'miss'}`, role: 'status', 'data-key': `result:${s.id}` },
    badge(c.hit ? 'positive' : 'warning', c.hit ? '줄 짚기 맞음' : '줄 짚기 틀림'),
    h('span', {}, c.hit ? picked : `${picked} · 정답 ${answerText(s)}`),
  );
}

/**
 * Record the line picked for a step and show the step whole. The judgment chosen so far stays,
 * so the task is not reloaded: the step from the answer takes its place.
 * @param {JudgeForm} f
 * @param {string} stepId
 * @param {string | null} file
 * @param {number | null} line
 */
async function pickLine(f, stepId, file, line) {
  if (f.busy) return;
  f.busy = true;
  clearBanner();
  refreshChrome(f);
  try {
    const r = await post(`/api/tasks/${encodeURIComponent(f.task.taskId)}/path-check`, { stepId, file, line });
    const steps = f.task.judge.steps;
    steps[steps.findIndex((/** @type {any} */ x) => x.id === stepId)] = r.step;
  } catch (err) {
    const e = /** @type {ApiError} */ (err);
    showBanner('critical', '고른 줄을 기록하지 못함', e.message, e.status === 409 ? { label: '새로 불러오기', onclick: () => void loadTask(f.task.taskId, { force: true }).catch(showError) } : undefined);
  }
  f.busy = false;
  redraw(f);
}

/** A step: the feature it is about, how that feature behaved before and after, and why, beside the code it explains. @param {JudgeForm} f @param {JudgedItem} item @param {number} i */
function stepArticle(f, item, i) {
  const s = item.data;
  const j = f.task.judge;
  const head = [
    s.unit ? h('span', { class: 'hl-x-unit' }, s.unit) : null,
    h('h3', { class: 'hl-x-step-title' }, `${i + 1}. ${s.title}`),
    stepRedesign(s, j.redesignAfter, verdictOf(f, item)),
    lastRound(s),
  ];
  // 줄 짚기 first: the claim only, then the changed lines to pick from.
  if (s.pathCheck === null) return h('article', { class: 'hl-x-step', 'aria-label': `${i + 1}단계` }, head, beforeAfter(s), pickBlock(f, s));
  return h(
    'article',
    { class: 'hl-x-step', 'aria-label': `${i + 1}단계` },
    head,
    s.pathCheck ? pickResult(s) : null,
    h(
      'div',
      { class: 'hl-x-split hl-x-split--code' },
      h(
        'div',
        { class: 'hl-x-step-text' },
        beforeAfter(s),
        h('ul', { class: 'hl-x-body' }, s.body.map((/** @type {string} */ t) => h('li', {}, t))),
        evidenceChip({ f, evidence: s.evidence, key: `step:${s.id}` }),
        sourceList(s.sources),
      ),
      h('div', { class: 'hl-x-step-code' }, s.code.map((/** @type {any} */ loc) => codeHunk({ head: locText(loc), body: diffLines(loc.code) }))),
    ),
    judgmentBar({ f, item }),
  );
}

/** A changed line no step explains: the code itself, to check. @param {JudgeForm} f @param {JudgedItem} item */
const extraArticle = (f, item) =>
  h(
    'article',
    { class: 'hl-x-step hl-x-extra', 'aria-label': item.data.title },
    h('span', { class: 'hl-x-unit hl-x-unit--extra' }, '설명되지 않은 변경'),
    codeHunk({ head: item.data.title, body: diffLines(item.data.code, item.data.omitted) }),
    lastRound(item.data),
    judgmentBar({ f, item }),
  );

/** @param {JudgeForm} f */
function panelSteps(f) {
  const items = allItems(f);
  const i = Math.min(f.step, items.length - 1);
  const item = items[i];
  f.el.stepnav = h('div', { class: 'hl-x-stepnav', role: 'group', 'aria-label': '설명 단계 이동' });
  drawStepNav(f);
  return [panelHead(f, '이해 점검', f.el.stepnav), item.kind === 'step' ? stepArticle(f, item, i) : extraArticle(f, item)];
}

// ---------------------------------------------- 결정 기록

/** @param {any[]} anchors */
function anchorChips(anchors) {
  const tests = anchors.filter((a) => a.test);
  return h(
    'div',
    { class: 'hl-x-chips' },
    anchors.filter((a) => !a.test).map((a) => chip(a.symbol ?? a.file, 'neutral', { mono: true, title: a.symbol ? a.file : undefined })),
    tests.length ? chip(`지키는 테스트 ${tests.length}개`, 'positive', { title: tests.map((a) => a.plain).filter(Boolean).join('\n') || undefined }) : null,
  );
}

/**
 * A checkbox kept in the form: a SEED checkbox whose native input lies invisible over the mark.
 * The mark and its icon take the input's state as data attributes.
 * @param {JudgeForm} f
 * @param {string} label
 * @param {boolean} checked
 * @param {string} key
 * @param {(on: boolean) => void} onchange
 * @param {string} [describedBy]
 */
function keepBox(f, label, checked, key, onchange, describedBy) {
  const input = h('input', { type: 'checkbox', class: 'hl-mark-input', 'data-key': key, disabled: f.busy || !mayAccept(f), 'aria-describedby': describedBy });
  input.checked = checked;
  const icon = svgEl('svg', { class: 'seed-checkmark__icon seed-checkmark__icon--variant_square seed-checkmark__icon--size_medium-variant_square seed-checkmark__icon--variant_square-tone_brand', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svgEl('path', { d: 'M4 12.5 9.5 18 20 6.5' }));
  const mark = h('div', { class: 'seed-checkmark__root seed-checkmark__root--variant_square seed-checkmark__root--size_medium seed-checkmark__root--variant_square-tone_brand' }, icon, input);
  const text = h('span', { class: 'seed-checkbox__label seed-checkbox__label--size_medium seed-checkbox__label--weight_regular' }, label);
  const root = h('label', { class: 'seed-checkbox__root seed-checkbox__root--size_medium hl-x-keep' }, mark, text);
  for (const el of [mark, icon]) el.toggleAttribute('data-checked', checked);
  for (const el of [root, mark, icon, text]) el.toggleAttribute('data-disabled', input.disabled);
  input.addEventListener('change', () => {
    for (const el of [mark, icon]) el.toggleAttribute('data-checked', input.checked);
    onchange(input.checked);
    f.dirty = true;
  });
  return root;
}

/** @param {JudgeForm} f */
function panelDecision(f) {
  const j = f.task.judge;
  const accept = mayAccept(f);
  /** @type {Child[]} */
  const parts = [];
  for (const d of j.decisions) {
    const id = `decision-${d.id}`;
    parts.push(
      h(
        'section',
        { class: 'hl-x-decision' },
        h('h3', { class: 'hl-x-step-title', id }, d.choice),
        h('p', { class: 'hl-x-prose' }, d.question),
        anchorChips(d.anchors),
        sourceList(d.sources),
        keepBox(f, '저장소에 계속 유지', f.keeps.get(d.id) ?? true, `keep:${d.id}`, (on) => f.keeps.set(d.id, on), id),
      ),
    );
  }
  for (const r of j.retires) {
    const id = `retire-${r.id}`;
    parts.push(
      h(
        'section',
        { class: 'hl-x-decision' },
        h('h3', { class: 'hl-x-step-title', id }, r.record?.choice ?? `결정 기록 ${r.id}`),
        h('div', { class: 'hl-x-chips' }, chip(r.id, 'neutral', { mono: true }), r.record?.anchorCheck === 'possibly-stale' ? chip('다시 확인 필요', 'warning') : null),
        h('p', { class: 'hl-x-prose' }, r.reason),
        keepBox(f, '이 결정 기록 지우기', f.retires.get(r.id) ?? true, `retire:${r.id}`, (on) => f.retires.set(r.id, on), id),
      ),
    );
  }
  for (const d of j.discussions) {
    const id = `discussion-${d.id}`;
    parts.push(
      h(
        'section',
        { class: 'hl-x-decision' },
        h('h3', { class: 'hl-x-step-title', id }, d.choice),
        h('blockquote', { class: 'hl-x-quote' }, d.quote),
        h('p', { class: 'hl-small hl-muted' }, h('a', { href: webHref(d.url), target: '_blank', rel: 'noopener noreferrer' }, d.url), d.fetched?.author ? ` · ${d.fetched.author}` : ''),
        anchorChips(d.anchors),
        keepBox(f, '확정된 결정으로 기록', f.discussions.get(d.id) ?? true, `discussion:${d.id}`, (on) => f.discussions.set(d.id, on), id),
      ),
    );
  }
  if (j.specs.length) parts.push(lifetimeBlock(f, accept));
  return [
    panelHead(f, '결정 기록', parts.length && !accept ? badge('warning', '질문이나 되돌림이 있어 이번에는 남기지 않음') : null),
    parts.length ? parts : h('div', { class: 'hl-x-empty' }, chip('남길 결정 기록 없음')),
  ];
}

/** The spec's lifetime, chosen only when everything is accepted. @param {JudgeForm} f @param {boolean} accept */
function lifetimeBlock(f, accept) {
  const j = f.task.judge;
  const owner = h('div', {});
  const drawOwner = () =>
    replace(
      owner,
      f.afterMerge === 'keep'
        ? fieldBlock('spec 소유자 (선택)', textInput({ value: f.owner, oneLine: true, label: 'spec 소유자 (선택)', oninput: (x) => { f.owner = x; f.dirty = true; refreshChrome(f); } }))
        : null,
    );
  drawOwner();
  return h(
    'section',
    { class: 'hl-x-decision' },
    h('h3', { class: 'hl-x-step-title' }, '머지할 때 spec 처리'),
    h('div', { class: 'hl-x-chips' }, j.specs.map((/** @type {string} */ r) => chip(r, 'neutral', { mono: true }))),
    radioGroup({
      label: 'spec 수명',
      name: 'after-merge',
      options: AFTER_MERGE_OPTIONS,
      help: AFTER_MERGE_HELP,
      value: f.afterMerge,
      disabled: !accept || f.busy,
      onchange: (v) => {
        f.afterMerge = v;
        f.dirty = true;
        drawOwner();
        refreshChrome(f);
      },
    }),
    owner,
  );
}

// ---------------------------------------------- 작업 정보

/** Notices, the changed files and discard, behind their own tab. @param {JudgeForm} f */
function panelInfo(f) {
  const task = state.latest ?? f.task;
  const j = f.task.judge;
  const carried = allItems(f).filter((i) => i.data.carried).length;
  return [
    panelHead(f, '작업 정보', null),
    h(
      'div',
      { class: 'hl-x-chips' },
      chip(`바뀐 파일 ${j.files}개`),
      chip(`설명 단계 ${j.steps.length}개`),
      j.unexplained.length ? chip(`설명되지 않은 변경 ${j.unexplained.length}개`, 'critical') : chip('설명되지 않은 변경 없음', 'positive'),
      carried ? chip(`이전 판정 유지 ${carried}개`) : null,
      j.basedOn ? chip('이전 판정 이후 다시 인계됨', 'neutral', { title: j.basedOn }) : null,
    ),
    j.basedOn && j.unlinked.length ? callout('warning', '설명에 연결되지 않은 파일', j.unlinked.join(', ')) : null,
    noticesBlock(task, { notes: false }),
    boundaryCard(task),
    discardSection,
  ];
}

/** @type {Record<ExplainTab, (f: JudgeForm) => Child>} */
export const PANELS = { compare: panelCompare, steps: panelSteps, decision: panelDecision, info: panelInfo };
