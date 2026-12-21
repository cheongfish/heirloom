// Judgment of a schema 3 draft: the person reads the explanation step by step and marks each
// step `understood`, `question` or `revert`, and each changed line no step explains `checked` or
// `ask`. Everything understood and checked approves the task; a question or an ask sends the
// explanation back to the agent (`asked`); a revert sends the work back (`returned`). The
// judgment is signed like an approval.

import path from 'node:path';

import { draftDigest } from '../lib/canonical.mjs';
import { globToRegExp } from '../lib/glob.mjs';
import { verifiedApprovalRecord } from '../lib/baseline.mjs';
import { loadProjectConfig } from '../lib/config.mjs';
import { HeirloomError } from '../lib/errors.mjs';
import { appendEvent, deriveState, readEvents, REDESIGN_AFTER, returnsByQuestion } from '../lib/events.mjs';
import { readJson, writeJsonAtomic } from '../lib/fsx.mjs';
import { tryGit } from '../lib/git.mjs';
import { newApprovalId, newRecordId } from '../lib/ids.mjs';
import { isHit, pickTargets } from '../lib/path-check.mjs';
import { approvalFiles, taskPaths } from '../lib/paths.mjs';
import { recall } from '../lib/recall.mjs';
import { ACCEPTING, STEP_VERDICTS, UNEXPLAINED_VERDICTS, assertValid, judgmentSchema } from '../lib/schema.mjs';
import { sign } from '../lib/sign.mjs';
import { AFTER_MERGE, SPEC_CHOICES, citedSpecParts, specRefs, specSourcesOf } from '../lib/spec-handling.mjs';
import { currentSourceState, hashMaterial } from '../lib/state.mjs';
import { withTaskLock } from '../lib/task-lock.mjs';

export const MAX_TEXT = 2000;

/** @param {unknown} v @returns {v is Record<string, any>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/** @param {string} message */
const bad = (message) => new HeirloomError('E_INPUT', message);

/** Whether a draft is judged on this screen. @param {any} draft */
export const isJudgedDraft = (draft) => isObject(draft) && draft.schemaVersion === 3;

/**
 * @param {string} home
 * @param {string} taskId
 */
async function loadTask(home, taskId) {
  const paths = taskPaths(home, taskId);
  const input = /** @type {any} */ (await readJson(paths.input));
  const draft = /** @type {any} */ (await readJson(paths.draft));
  const explanation = /** @type {import('../lib/explain.mjs').Explanation | undefined} */ (await readJson(paths.explain));
  const probes = /** @type {any} */ (await readJson(path.join(paths.probes, 'result.json'))) ?? null;
  const events = await readEvents(paths.events);
  return { paths, input, draft, explanation: explanation ?? null, probes, events, state: deriveState(events) };
}

/**
 * The explanation computed for exactly this draft and source state, or null.
 * @param {import('../lib/explain.mjs').Explanation | null} explanation
 * @param {any} draft
 * @param {any} input
 */
const explanationFor = (explanation, draft, input) =>
  explanation && draft && input && explanation.draftSha256 === draftDigest(draft) && explanation.sourceHash === input.source.hash ? explanation : null;

/**
 * The last signed judgment of this task, the one a new round builds on: what the person
 * understood there and did not change is not asked again, and what they asked is shown with
 * the agent's answer. Null when there is none or it cannot be trusted.
 * @param {string} home
 * @param {string} taskId
 * @param {import('../lib/events.mjs').TaskEvent[]} events
 */
async function priorJudgment(home, taskId, events) {
  const last = events.filter((e) => e.type === 'approved' || e.type === 'returned').at(-1);
  if (!last) return null;
  return verifiedApprovalRecord({ home, taskId, approvalId: last.approvalId }).catch(() => null);
}

/**
 * Items of the prior judgment the person accepted and would see again unchanged.
 * @param {any} prior
 * @param {import('../lib/explain.mjs').Explanation} explanation
 * @returns {Map<string, any>}
 */
function carriedItems(prior, explanation) {
  /** @type {Map<string, any>} */
  const out = new Map();
  if (!prior) return out;
  /** @type {Map<string, string>} */
  const now = new Map();
  for (const s of explanation.steps) now.set(s.id, s.fingerprint);
  for (const u of explanation.unexplained) now.set(u.id, u.fingerprint);
  for (const item of prior.items) {
    if (ACCEPTING.has(item.verdict) && now.get(item.id) === item.fingerprint) out.set(item.id, item);
  }
  return out;
}

/** Fields of a step that give away where its behavior is decided, held back until 줄 짚기. */
const HIDDEN = ['locs', 'code', 'body', 'evidence'];

/** @param {Record<string, any>} step */
const withoutHidden = (step) => Object.fromEntries(Object.entries(step).filter(([k]) => !HIDDEN.includes(k)));

/**
 * 줄 짚기 of this round: the steps asked for the line where their behavior is decided, the lines
 * offered, and what was picked so far. Steps carried from the last judgment are not asked, and
 * `off` asks nothing. Picks of another draft are another round's and count for nothing.
 * @param {{ paths: ReturnType<typeof taskPaths>, mode: 'off' | 'record' | 'require', draft: any, explanation: import('../lib/explain.mjs').Explanation, carried: Map<string, any> }} options
 */
async function pathCheckRound({ paths, mode, draft, explanation, carried }) {
  const pool = explanation.pool ?? [];
  const steps = draft.steps.map((/** @type {any} */ s, /** @type {number} */ i) => ({ id: s.id, evidence: Boolean(s.evidence), anchors: explanation.steps[i].anchors ?? [] }));
  const targets = mode === 'off' ? [] : pickTargets({ pool, steps: steps.filter((/** @type {any} */ s) => !carried.has(s.id)), draftSha256: explanation.draftSha256 });
  const stored = /** @type {{ draftSha256: string, checks: Record<string, import('../lib/path-check.mjs').PathCheck> } | undefined} */ (await readJson(paths.pathChecks));
  /** @type {Map<string, import('../lib/path-check.mjs').StepAnchor[]>} */
  const anchors = new Map(steps.map((/** @type {any} */ s) => [s.id, s.anchors]));
  return { mode, pool, targets, checks: stored?.draftSha256 === explanation.draftSha256 ? stored.checks : {}, anchors };
}

/**
 * The task's draft as the screen may see it: a step still waiting for 줄 짚기 without the fields
 * that give the answer away.
 * @param {any} draft
 * @param {any} view what judgeView returned
 */
export function visibleDraft(draft, view) {
  const waiting = new Set((view?.steps ?? []).filter((/** @type {any} */ s) => s.pathCheck === null).map((/** @type {any} */ s) => s.id));
  return waiting.size ? { ...draft, steps: draft.steps.map((/** @type {any} */ s) => (waiting.has(s.id) ? withoutHidden(s) : s)) } : draft;
}

/** @param {any} run */
const side = (run) => ({ exitCode: run.exitCode, timedOut: run.timedOut, error: run.error, stdout: run.stdout, stderr: run.stderr });

/** @param {any} p */
const probeView = (p) => ({ id: p.id, title: p.title, run: p.run, same: p.base.sha256 === p.head.sha256, base: side(p.base), head: side(p.head) });

/** @param {{ file: string, lines: [number, number] | null }} u */
const unexplainedTitle = (u) => (u.lines ? `${u.file}:${u.lines[0]}` : u.file);

/**
 * The task as the screen shows it: the draft's explanation with the code Heirloom cut for each
 * location, what changed, and for each step what the last round said about it.
 * @param {{ home: string, taskId: string }} options
 */
export async function judgeView({ home, taskId }) {
  const { paths, input, draft, explanation: stored, probes, events, state } = await loadTask(home, taskId);
  if (!isJudgedDraft(draft)) return null;
  const explanation = explanationFor(stored, draft, input);
  if (!explanation) return { ready: false };
  const prior = await priorJudgment(home, taskId, events);
  const carried = carriedItems(prior, explanation);
  const config = await loadProjectConfig(input.repo.root);
  const round = await pathCheckRound({ paths, mode: config.judge.pathCheck, draft, explanation, carried });
  const returned = returnsByQuestion(events);
  /** @param {string} id */
  const previous = (id) => {
    const item = prior?.items.find((/** @type {any} */ i) => i.id === id);
    return item && !ACCEPTING.has(item.verdict) ? { verdict: item.verdict, reason: item.reason ?? null, judgedIn: prior.id } : null;
  };
  /** @param {string} id */
  const kept = (id) => {
    const item = carried.get(id);
    return item ? { verdict: item.verdict, judgedIn: prior.id } : null;
  };
  const cited = new Set([draft.compare?.evidence?.probe, ...draft.steps.map((/** @type {any} */ s) => s.evidence?.probe)].filter(Boolean));
  const retires = (draft.retires ?? []).map((/** @type {any} */ r) => r.id);
  const recalled = state === 'awaiting_approval' && input && retires.length
    ? await recall({ cwd: input.repo.root, home, ids: retires, limit: retires.length }).catch(() => null)
    : null;
  return {
    ready: true,
    summary: draft.summary,
    files: input.source.files.length,
    compare: draft.compare,
    // `module`: the index of the first module whose files hold the node, or -1.
    flow: draft.flow.map((/** @type {any} */ n, /** @type {number} */ i) => ({
      ...n,
      changed: explanation.flow[i].changed,
      code: explanation.flow[i].code,
      module: draft.lanes.modules.findIndex((/** @type {any} */ m) => m.files.some((/** @type {string} */ g) => g === n.file || globToRegExp(g).test(n.file))),
    })),
    lanes: { modules: draft.lanes.modules.map((/** @type {any} */ m, /** @type {number} */ i) => ({ ...m, changed: explanation.lanes[i].changed })), notes: draft.lanes.notes },
    steps: draft.steps.map((/** @type {any} */ s, /** @type {number} */ i) => {
      const step = {
        ...s,
        code: explanation.steps[i].code,
        citesSpec: specSourcesOf(s, input).length > 0,
        carried: kept(s.id),
        previous: previous(s.id),
        // Earlier rounds that reverted this step. One more makes REDESIGN_AFTER: the screen
        // then recommends agreeing on the design again.
        returns: returned.get(s.id) ?? [],
      };
      if (!round.targets.includes(s.id)) return step;
      const check = round.checks[s.id];
      if (!check) return { ...withoutHidden(step), pathCheck: null };
      // `answer`: the locations whose changed lines a pick had to land near.
      return { ...step, pathCheck: check, answer: (round.anchors.get(s.id) ?? []).map((a) => ({ file: a.file, lines: a.lines })) };
    }),
    // 줄 짚기: the steps asked first and the changed lines offered to click.
    pathCheck: round.targets.length ? { mode: round.mode, pool: round.pool, targets: round.targets } : null,
    unexplained: explanation.unexplained.map((u) => ({ id: u.id, file: u.file, lines: u.lines, code: u.code, omitted: u.omitted, title: unexplainedTitle(u), carried: kept(u.id), previous: previous(u.id) })),
    decisions: draft.decisions ?? [],
    retires: (draft.retires ?? []).map((/** @type {any} */ r) => {
      const rec = recalled?.records.find((/** @type {any} */ x) => x.id === r.id);
      return { ...r, record: rec ? { choice: rec.choice, scope: rec.scope, anchorCheck: rec.anchorCheck } : null };
    }),
    discussions: draft.discussions ?? [],
    inferences: draft.inferences ?? [],
    notes: draft.notes ?? '',
    probes: (probes?.probes ?? []).filter((/** @type {any} */ p) => cited.has(p.id)).map(probeView),
    specs: specRefs(input),
    specAfterMergeDefault: config.spec.afterMerge,
    basedOn: prior?.id ?? null,
    redesignAfter: REDESIGN_AFTER,
    unlinked: input?.recheck ? input.recheck.unlinked : [],
  };
}

/**
 * Record the line the person picked as where a step's behavior is decided, once per step and
 * round. Returns the pick and the step whole, with the fields held back until now.
 * @param {{ home: string, taskId: string, request: unknown }} options
 */
export async function recordPathCheck({ home, taskId, request }) {
  if (!isObject(request) || typeof request.stepId !== 'string') throw bad('stepId가 필요함');
  const { stepId } = request;
  const line = request.line ?? null;
  const file = line === null ? null : request.file;
  if (line !== null && (!Number.isInteger(line) || typeof file !== 'string')) throw bad('file과 줄 번호(line)가 필요함. 모르겠음이면 line을 null로 보냄');
  return withTaskLock(home, taskId, async () => {
    const { paths, input, draft, explanation: stored, events, state } = await loadTask(home, taskId);
    if (state !== 'awaiting_approval') throw new HeirloomError('E_CONFLICT', `판정 대기 상태가 아님 (현재: ${state})`);
    const explanation = isJudgedDraft(draft) ? explanationFor(stored, draft, input) : null;
    if (!explanation) throw new HeirloomError('E_CONFLICT', '판정할 초안이 없거나 설명 자료가 초안과 맞지 않음');
    const carried = carriedItems(await priorJudgment(home, taskId, events), explanation);
    const round = await pathCheckRound({ paths, mode: (await loadProjectConfig(input.repo.root)).judge.pathCheck, draft, explanation, carried });
    if (!round.targets.includes(stepId)) throw bad(`${stepId}: 줄 짚기를 묻는 단계가 아님`);
    if (round.checks[stepId]) throw new HeirloomError('E_CONFLICT', `${stepId}: 줄 짚기는 단계마다 한 번만 기록함`);
    if (line !== null && !round.pool.some((p) => p.file === file && p.lines.some((l) => l.n === line))) throw bad(`${file}:${line}: 고를 수 있는 줄이 아님`);
    /** @type {import('../lib/path-check.mjs').PathCheck} */
    const picked = { file, line, hit: isHit(round.anchors.get(stepId) ?? [], file, line) };
    await writeJsonAtomic(paths.pathChecks, { draftSha256: explanation.draftSha256, checks: { ...round.checks, [stepId]: picked } });
    // Read the step back under the same lock: a new hand-in cannot replace the draft in between.
    const view = /** @type {any} */ (await judgeView({ home, taskId }));
    return { check: picked, step: view.steps.find((/** @type {any} */ s) => s.id === stepId) };
  });
}

/**
 * The person's verdict on one step or unexplained change.
 * @param {{ id: string, kind: 'step' | 'unexplained' }} target
 * @param {any} item
 */
function checkVerdict(target, item) {
  const allowed = /** @type {readonly string[]} */ (target.kind === 'step' ? STEP_VERDICTS : UNEXPLAINED_VERDICTS);
  if (!allowed.includes(item.verdict)) throw bad(`${target.id}: 판정은 ${allowed.join(', ')} 중 하나여야 함`);
  const reason = typeof item.reason === 'string' ? item.reason.trim() : '';
  if (reason.length > MAX_TEXT) throw bad(`${target.id}: 글은 ${MAX_TEXT}자 이하여야 함`);
  if ((item.verdict === 'question' || item.verdict === 'revert') && !reason) {
    throw bad(`${target.id}: ${item.verdict === 'question' ? '질문 있음에는 물어볼 내용' : '되돌림에는 이유'}이 필요함`);
  }
  return reason;
}

/**
 * Sign the judgment. Everything understood and checked: `approved`. A revert: `returned`. Only
 * questions and asks: `returned` with outcome `asked`, so the agent answers and hands in again.
 * @param {{ home: string, taskId: string, request: unknown, keystore?: import('../lib/sign.mjs').Keystore, now?: Date }} options
 */
export async function judgeTask({ home, taskId, request, keystore, now = new Date() }) {
  return withTaskLock(home, taskId, async () => {
    const { paths, input, draft, explanation: stored, probes, events, state } = await loadTask(home, taskId);
    if (state !== 'awaiting_approval') throw new HeirloomError('E_CONFLICT', `판정 대기 상태가 아님 (현재: ${state})`);
    if (!input || !isJudgedDraft(draft)) throw new HeirloomError('E_CONFLICT', '판정할 초안이 없음');
    const explanation = explanationFor(stored, draft, input);
    if (!explanation) throw new HeirloomError('E_CONFLICT', '초안의 설명 자료(explain.json)가 없거나 초안과 맞지 않음. 에이전트가 초안을 다시 제출해야 함');
    if (draft.probeSetHash && (!probes || probes.probeSetHash !== draft.probeSetHash)) {
      throw new HeirloomError('E_CONFLICT', '초안이 가리키는 탐침 실행 기록이 없음. 에이전트가 다시 인계해야 함');
    }
    if (!isObject(request) || typeof request.draftSha256 !== 'string' || typeof request.sourceHash !== 'string' || !Array.isArray(request.items)) {
      throw bad('draftSha256, sourceHash, items가 필요함');
    }
    const digest = draftDigest(draft);
    if (request.draftSha256 !== digest || request.sourceHash !== input.source.hash) {
      throw new HeirloomError('E_CONFLICT', '화면이 보던 초안이나 소스 상태가 현재와 다름. 화면을 새로 고친 뒤 다시 판정한다.');
    }

    /** @type {Map<string, any>} */
    const sent = new Map();
    for (const item of request.items) {
      if (!isObject(item) || typeof item.id !== 'string') throw bad('items의 각 항목에는 id가 필요함');
      if (sent.has(item.id)) throw bad(`id가 중복됨: ${item.id}`);
      sent.set(item.id, item);
    }
    const prior = await priorJudgment(home, taskId, events);
    const carried = carriedItems(prior, explanation);
    const round = await pathCheckRound({ paths, mode: (await loadProjectConfig(input.repo.root)).judge.pathCheck, draft, explanation, carried });
    const unpicked = round.targets.filter((id) => !round.checks[id]);
    if (unpicked.length) throw bad(`${unpicked.join(', ')}: 줄 짚기를 하지 않은 단계가 있음. 단계를 열어 동작이 결정되는 줄을 먼저 고른다`);
    /** @param {string} id */
    const take = (id) => {
      if (carried.has(id)) {
        if (sent.has(id)) throw bad(`${id}: 이전 판정이 유지되는 항목은 다시 판정하지 않음`);
        return null;
      }
      const item = sent.get(id);
      if (!item) throw bad(`${id}: 판정이 없음. 모든 설명 단계와 설명되지 않은 변경을 판정해야 함`);
      return item;
    };

    const items = [];
    for (let i = 0; i < draft.steps.length; i += 1) {
      const s = draft.steps[i];
      const { fingerprint } = explanation.steps[i];
      const item = take(s.id);
      if (!item) {
        items.push({ ...carried.get(s.id), title: s.title, carried: true });
        continue;
      }
      const reason = checkVerdict({ id: s.id, kind: 'step' }, item);
      const cited = specSourcesOf(s, input);
      const spec = item.spec === undefined || item.spec === null ? null : item.spec;
      if (spec !== null && (item.verdict !== 'revert' || !cited.length)) throw bad(`${s.id}: spec 처리는 spec을 인용한 단계를 되돌릴 때만 고름`);
      if (item.verdict === 'revert' && cited.length && !SPEC_CHOICES.includes(spec)) {
        throw bad(`${s.id}: spec을 인용한 단계를 되돌릴 때는 spec 처리(${SPEC_CHOICES.join(', ')})를 골라야 함`);
      }
      const check = round.checks[s.id];
      if (check && !check.hit && round.mode === 'require' && item.verdict === 'understood') {
        throw bad(`${s.id}: 줄 짚기가 틀린 단계는 이해함을 고를 수 없음. 질문 있음이나 되돌림을 고른다`);
      }
      items.push({
        id: s.id,
        kind: 'step',
        title: s.title,
        fingerprint,
        verdict: item.verdict,
        ...(reason ? { reason } : {}),
        ...(spec !== null ? { spec: { choice: spec, cited } } : {}),
        ...(round.targets.includes(s.id) ? { pathCheck: check } : {}),
      });
    }
    for (const u of explanation.unexplained) {
      const item = take(u.id);
      if (!item) {
        items.push({ ...carried.get(u.id), carried: true });
        continue;
      }
      if (item.spec !== undefined) throw bad(`${u.id}: spec 처리는 설명 단계에서만 고름`);
      const reason = checkVerdict({ id: u.id, kind: 'unexplained' }, item);
      items.push({
        id: u.id,
        kind: 'unexplained',
        title: unexplainedTitle(u),
        fingerprint: u.fingerprint,
        verdict: item.verdict,
        ...(reason ? { reason } : {}),
        loc: { file: u.file, ...(u.lines ? { lines: u.lines } : {}) },
      });
    }
    const known = new Set([...draft.steps.map((/** @type {any} */ s) => s.id), ...explanation.unexplained.map((u) => u.id)]);
    const extra = [...sent.keys()].filter((id) => !known.has(id));
    if (extra.length) throw bad(`초안에 없는 항목: ${extra.join(', ')}`);

    const outcome = items.some((i) => i.verdict === 'revert') ? 'returned' : items.every((i) => ACCEPTING.has(i.verdict)) ? 'accepted' : 'asked';
    const accepted = outcome === 'accepted';
    const decisions = keptDecisions(draft, request.decisions, accepted);
    const retires = confirmed('retires', draft.retires ?? [], request.retires, accepted).map((r) => ({ id: r.id, confirmed: r.confirmed }));
    const discussions = confirmed('discussions', draft.discussions ?? [], request.discussions, accepted).map((d) => (d.confirmed ? { ...d, recordId: newRecordId('decision') } : d));

    const root = input.repo.root;
    const current = await currentSourceState({ root, base: input.base });
    if (current.hash !== input.source.hash) {
      throw new HeirloomError('E_CONFLICT', '인계 이후 소스가 바뀌어 판정할 수 없음. 에이전트가 prepare-handoff를 다시 실행해야 한다.');
    }
    for (const m of input.materials) {
      if (m.role !== 'spec' || !m.sha256 || path.isAbsolute(m.ref)) continue;
      const now = await hashMaterial(root, m.ref).catch(() => null);
      if (now !== m.sha256) throw new HeirloomError('E_CONFLICT', `인계 이후 spec이 바뀌어 판정할 수 없음: ${m.ref}. 에이전트가 prepare-handoff를 다시 실행해야 한다.`);
    }
    for (const i of items) if (i.spec?.cited) i.spec = { choice: i.spec.choice, parts: await citedSpecParts(root, i.spec.cited) };
    const specs = specRefs(input);
    if (!accepted && request.specAfterMerge !== undefined) throw bad('spec 수명은 모든 단계를 이해했을 때만 고름');
    const afterMerge = accepted && specs.length ? await chosenAfterMerge(request, root, specs) : null;
    const headSha = await tryGit(['rev-parse', 'HEAD'], { cwd: root });
    const ident = await tryGit(['var', 'GIT_AUTHOR_IDENT'], { cwd: root });
    const record = {
      schemaVersion: 3,
      id: newApprovalId(),
      taskId,
      kind: 'judgment',
      ...(prior ? { basedOn: prior.id } : {}),
      target: {
        sourceHash: input.source.hash,
        headSha: headSha || null,
        draftSha256: digest,
        probeSetHash: draft.probeSetHash ?? null,
        materials: Object.fromEntries(input.materials.map((/** @type {any} */ m) => [m.ref, m.sha256])),
      },
      items,
      outcome,
      ...(afterMerge ? { specAfterMerge: afterMerge } : {}),
      ...(decisions.length ? { decisions } : {}),
      ...(retires.length ? { retires } : {}),
      ...(discussions.length ? { discussions } : {}),
      judgedAt: now.toISOString(),
      approver: { fingerprint: '', gitUser: ident ? ident.replace(/\s+\d+\s+[+-]\d{4}$/, '') : null },
    };
    const signed = await sign(home, record, { keystore });
    assertValid(judgmentSchema, signed, 'judgment');
    const files = approvalFiles(paths.approvals, signed.id);
    await writeJsonAtomic(files.input, input);
    await writeJsonAtomic(files.draft, draft);
    await writeJsonAtomic(path.join(paths.approvals, `${signed.id}.explain.json`), explanation);
    if (probes) await writeJsonAtomic(path.join(paths.approvals, `${signed.id}.probes.json`), probes);
    await writeJsonAtomic(files.record, signed);
    if (accepted) await appendEvent(paths.events, { type: 'approved', approvalId: signed.id });
    else {
      await appendEvent(paths.events, {
        type: 'returned',
        approvalId: signed.id,
        outcome,
        items: items
          .filter((i) => !ACCEPTING.has(i.verdict))
          .map((i) => ({ id: i.id, kind: i.kind, title: i.title, verdict: i.verdict, ...(i.reason ? { reason: i.reason } : {}), ...(i.spec ? { spec: i.spec.choice } : {}), ...(i.loc ? { loc: i.loc } : {}) })),
      });
    }
    return signed;
  });
}

/**
 * The spec lifetime of an accepted judgment: what the person chose, or the project default
 * when the request names none. A kept spec may name its owner.
 * @param {any} request
 * @param {string} root
 * @param {string[]} specs
 */
async function chosenAfterMerge(request, root, specs) {
  const chosen = request.specAfterMerge;
  if (chosen !== undefined && !isObject(chosen)) throw bad('specAfterMerge는 { action, owner? } 객체여야 함');
  const action = chosen?.action ?? (await loadProjectConfig(root)).spec.afterMerge;
  if (!(/** @type {readonly string[]} */ (AFTER_MERGE)).includes(action)) throw bad(`spec 수명은 ${AFTER_MERGE.join(', ')} 중 하나여야 함`);
  if (action !== 'keep') {
    if (chosen?.owner !== undefined) throw bad('owner는 spec을 유지할 때만 적음');
    return { action, specs };
  }
  if (chosen?.owner !== undefined && typeof chosen.owner !== 'string') throw bad('owner는 문자열이어야 함');
  const owner = chosen?.owner?.trim() ?? '';
  if (owner.length > MAX_TEXT) throw bad(`owner는 ${MAX_TEXT}자 이하여야 함`);
  return { action, specs, ...(owner ? { owner } : {}) };
}

/**
 * Which proposed decisions the person keeps in the repository. Asked only when the work is
 * accepted; otherwise nothing is kept and the proposals come back next round.
 * @param {any} draft
 * @param {unknown} sent
 * @param {boolean} accepted
 * @returns {{ id: string, keep: boolean, recordId?: string }[]}
 */
function keptDecisions(draft, sent, accepted) {
  return confirmed('decisions', draft.decisions ?? [], sent, accepted, 'keep').map((d) => (d.keep ? { id: d.id, keep: true, recordId: newRecordId('decision') } : { id: d.id, keep: false }));
}

/**
 * The person's yes or no for each candidate of a draft list (decisions to keep, records to
 * retire, discussions to confirm). Only an accepted judgment records them.
 * @param {string} name
 * @param {any[]} candidates
 * @param {unknown} sent
 * @param {boolean} accepted
 * @param {'confirmed' | 'keep'} [field]
 * @returns {any[]}
 */
function confirmed(name, candidates, sent, accepted, field = 'confirmed') {
  if (!accepted || !candidates.length) {
    if (sent !== undefined && !Array.isArray(sent)) throw bad(`${name}는 배열이어야 함`);
    return [];
  }
  if (!Array.isArray(sent)) throw bad(`${name}는 { id, ${field} } 배열이어야 함`);
  /** @type {Map<string, boolean>} */
  const answers = new Map();
  for (const d of sent) {
    if (!isObject(d) || typeof d.id !== 'string' || typeof d[field] !== 'boolean') throw bad(`${name}의 각 항목은 { id, ${field}: true|false }여야 함`);
    if (!candidates.some((c) => c.id === d.id)) throw bad(`초안에 없는 ${name} 항목: ${d.id}`);
    answers.set(d.id, d[field]);
  }
  return candidates.map((c) => {
    const answer = answers.get(c.id);
    if (answer === undefined) throw bad(`${c.id}: ${name}의 각 항목에 답해야 함`);
    return { id: c.id, [field]: answer };
  });
}
