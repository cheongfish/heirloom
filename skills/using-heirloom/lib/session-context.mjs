// Session-start context: the handoff convention, two rules, the scope of decision records and
// this worktree's open handoffs.
// Creates no ids or files. The one write ends tasks: a merged change or PR, or a PR closed without merge.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { loadProjectConfig } from './config.mjs';
import { withTimeout } from './errors.mjs';
import { deriveState, isTerminal, readEvents } from './events.mjs';
import { repoInfo } from './git.mjs';
import { mapLimit, readJson } from './fsx.mjs';
import { readIds } from './ids.mjs';
import { findProjectRules } from './project-rules.mjs';
import { remoteProvider, taskRemote } from './remote.mjs';
import { taskPaths } from './paths.mjs';
import { checkPrExpiry, recordMerged, reviewState } from './pr-expiry.mjs';
import { appliedTaskMerged, recordView } from './record-status.mjs';
import { readIndex, tasksForWorktree } from './store.mjs';
import { testCadenceBlock } from './test-cadence.mjs';
import { codeMatches } from './judgment-pr.mjs';

const SCOPE_SHOWN = 30;
/** Open tasks checked at once. Up to this many PR tasks are asked together, so PR_WAIT_MS bounds their whole wait. */
const PARALLEL_TASKS = 32;
/** Wait for gh or glab at session start. */
const PR_WAIT_MS = 1200;

/** What the person chose for the spec of a step they reverted. @type {Record<string, string>} */
const SPEC_LABEL = { 'spec-wrong': 'spec이 틀림', defer: '미룸', snapshot: '스냅샷' };
/** @type {Record<string, string>} */
const VERDICT_LABEL = { revert: '되돌림', question: '질문', ask: '설명 요청', split: '분리' };

/** Rules every session gets. The first carried most of the effect in the recall experiments. */
const RULES = [
  '요청이 기존 결정과 충돌하면 임의로 뒤집지 말고, 결정을 지키는 범위까지만 진행한 뒤 충돌을 알려라.',
  'spec 문서는 작성 시점의 의도다. 현재 동작은 코드와 테스트가 정한다. `docs/specs/archive/`는 과거 기록이다.',
];

/**
 * Whether the task's target remote is neither GitHub nor GitLab, so no PR or MR can be opened.
 * @param {string} home
 * @param {string} taskId
 */
async function prImpossible(home, taskId) {
  const input = /** @type {any} */ (await readJson(taskPaths(home, taskId).input));
  if (!input) return false;
  const root = input.repo.root;
  const { url } = await taskRemote(root, input.base.ref);
  return (await remoteProvider({ cwd: root, url })).provider === null;
}

/**
 * Where a `pr_created` task's PR stands: merged into the local target branch, else what gh or glab
 * answers in time. A merged or closed PR ends the task here, so it is not asked again.
 * @param {string} home
 * @param {string} taskId
 * @returns {Promise<'merged' | 'closed' | 'open'>} 'open' also when nobody could tell
 */
async function prOutcome(home, taskId) {
  if (await appliedTaskMerged({ home, taskId })) {
    await recordMerged({ home, taskId, reason: 'branch_merged' });
    return 'merged';
  }
  // A late answer is dropped: a task expired after this session's context was written would never be reported.
  let late = false;
  const lookup = async (/** @type {{ cwd: string, url: string }} */ o) => {
    const state = await reviewState({ ...o, timeoutMs: PR_WAIT_MS });
    if (late) throw new Error('late');
    return state;
  };
  const check = await withTimeout(checkPrExpiry({ home, taskId, lookup }), PR_WAIT_MS, `timeout after ${PR_WAIT_MS}ms`).catch(() => {
    late = true;
    return null;
  });
  if (check?.state === 'expired') return 'closed';
  return check?.pr === 'MERGED' ? 'merged' : 'open';
}

/** @param {string} text */
function stripFrontmatter(text) {
  const normalized = text.replace(/\r\n/g, '\n');
  if (!normalized.startsWith('---\n')) return normalized.trim();
  const end = normalized.indexOf('\n---\n', 4);
  return end === -1 ? normalized.trim() : normalized.slice(end + 5).trim();
}

/**
 * The line an open task adds to the session context, or null when it needs nothing: a merged
 * change or PR, or a PR closed without merge, ends the task here.
 * @param {string} home
 * @param {import('./git.mjs').RepoInfo} info
 * @param {string} taskId
 * @returns {Promise<string | null>}
 */
async function pendingLine(home, info, taskId) {
  const events = await readEvents(taskPaths(home, taskId).events);
  const state = deriveState(events);
  if (state === 'approved') return `- ${taskId}: 승인됨, 아직 반영되지 않음 → 사용자에게 알리고, 요청하면 apply-approval 스킬로 처리한다.`;
  if (state === 'applied') {
    if (await appliedTaskMerged({ home, taskId })) {
      await recordMerged({ home, taskId, reason: 'branch_merged' });
      return null;
    }
    if (await prImpossible(home, taskId)) return `- ${taskId}: 기록 파일을 썼고 PR·MR은 만들 수 없음(지원하지 않는 원격) → 사용자가 직접 머지한다. 대상 브랜치에 머지되면 이 목록에서 빠진다.`;
    return `- ${taskId}: 기록 파일을 썼지만 PR이 아직 없음 → 사용자에게 알리고, 요청하면 apply-approval 스킬로 이어서 처리한다.`;
  }
  if (state === 'stale') return `- ${taskId}: 판정 이후 코드가 바뀜(재확인 필요) → prepare-handoff를 다시 실행하면 설명이나 가리키는 코드가 달라진 단계만 다시 판정받는다. 기존 판정은 보존된다.`;
  if (state === 'awaiting_approval') return `- ${taskId}: 대시보드에서 사람의 승인을 기다리는 중.`;
  if (state === 'pr_created') {
    const outcome = await prOutcome(home, taskId);
    const pr = /** @type {any} */ (events.filter((e) => e.type === 'pr_created').at(-1));
    if (outcome === 'merged') return null;
    if (outcome === 'closed') return `- ${taskId}: PR ${pr?.url}이 머지 없이 닫혀 작업이 만료됨 → 사용자에게 알린다. 같은 변경을 다시 올리려면 prepare-handoff로 새로 인계한다.`;
    // After the PR, new commits are not covered by the judgment.
    const input = /** @type {any} */ (await readJson(taskPaths(home, taskId).input));
    if (typeof pr?.statusSha === 'string' && input?.branch === info.branch && !(await codeMatches({ input, judgedFiles: input.source.files })).ok) {
      return `- ${taskId}: PR ${pr.url}의 판정은 ${pr.statusSha.slice(0, 7)} 기준인데 그 뒤 코드가 바뀜. 새 커밋에는 heirloom/understood 상태가 없다 → 변경을 마쳤으면 prepare-handoff로 재확인한다.`;
    }
    return null;
  }
  if (state === 'returned') {
    const returned = /** @type {any} */ (events.filter((e) => e.type === 'returned').at(-1));
    const why = (returned?.items ?? []).map((/** @type {any} */ i) => `${i.title ?? i.id} ${VERDICT_LABEL[i.verdict] ?? i.verdict}${i.spec ? `(spec: ${SPEC_LABEL[i.spec] ?? i.spec})` : ''}${i.reason ? `: ${i.reason}` : ''}`).join('; ');
    if (returned?.outcome === 'asked') return `- ${taskId}: 사람이 설명에 질문을 남김(${why}) → 사용자에게 알리고, 요청하면 설명 초안을 고쳐 답한 뒤 prepare-handoff를 다시 실행한다.`;
    return `- ${taskId}: 사람이 판정에서 되돌림(${why}) → 사용자에게 알리고, 요청하면 코드와 spec을 고친 뒤 prepare-handoff를 다시 실행한다.`;
  }
  return null;
}

/**
 * @param {Promise<import('./git.mjs').RepoInfo>} repo
 * @param {string} home
 * @returns {Promise<string | null>}
 */
async function projectSection(repo, home) {
  let info;
  try {
    info = await repo;
  } catch {
    return null;
  }
  const view = await recordView({ info, home });
  const errors = view.errors;
  // Only the scope of decisions is given, never their titles or text: the agent reads a record
  // with recall-context once it knows which files it will change.
  // Records from before 0.4 are past records and give no scope.
  const scope = [...new Set(view.decisions.flatMap((d) => d.doc.meta.scope))].sort();

  const lines = ['## 규칙', ...RULES.map((r) => `- ${r}`)];
  if (scope.length) {
    lines.push('', '## 결정 기록 범위 (이 경로를 고치기 전에 recall-context 스킬로 기록을 읽는다)');
    for (const glob of scope.slice(0, SCOPE_SHOWN)) lines.push(`- ${glob}`);
    if (scope.length > SCOPE_SHOWN) lines.push(`- … ${scope.length - SCOPE_SHOWN}개 더 있음.`);
  }
  if (errors.length) lines.push('', `읽지 못한 기록 ${errors.length}개: ${errors.map((e) => e.split(': ')[0]).join(', ')}`);
  // Without a target branch, merge checks and the stop reminder stop silently; say so once here.
  if (view.merge.status === 'unknown') {
    lines.push('', `대상 브랜치를 정할 수 없음(${view.merge.reason ?? '이유 모름'}): 설정하기 전에는 머지 판정과 Stop 훅의 인계 확인이 동작하지 않는다 → 사용자에게 알리고, \`git remote set-head origin --auto\`를 실행하거나 .heirloom/config.json에 baseBranch를 두도록 안내한다.`);
  }

  const ids = await readIds(info, home);
  if (ids) {
    const index = await readIndex(home);
    // The view read every task log of the repository; a finished task has nothing to report.
    const open = tasksForWorktree(index, ids.worktreeId).filter(({ taskId }) => {
      const state = view.taskStates.get(taskId) ?? null;
      return state !== null && !isTerminal(state);
    });
    // An applied or PR task runs several git commands, and gh or glab.
    const pending = (await mapLimit(open, PARALLEL_TASKS, ({ taskId }) => pendingLine(home, info, taskId))).filter((line) => line !== null);
    if (pending.length) lines.push('', '## 이 작업 트리의 미처리 인계', ...pending);
  }

  const { commitGuides } = await findProjectRules(info.root);
  if (commitGuides.length) lines.push('', '## 커밋 메시지 지침 파일 (내용을 읽고 따른다)', ...commitGuides.map((g) => `- ${g}`));

  return lines.join('\n');
}

/**
 * @param {{ cwd: string, home: string, pluginRoot: string, budgetMs?: number }} options
 * @returns {Promise<string>}
 */
export async function buildSessionContext({ cwd, home, pluginRoot, budgetMs = 2500 }) {
  let convention;
  try {
    convention = stripFrontmatter(await readFile(path.join(pluginRoot, 'skills', 'using-heirloom', 'SKILL.md'), 'utf8'));
  } catch {
    convention = 'Heirloom 규약 파일(skills/using-heirloom/SKILL.md)을 읽지 못했다.';
  }
  const skillDir = `SKILL.md의 \`<this skill>\`은 ${path.join(pluginRoot, 'skills', '<스킬 이름>')} 폴더다.`;
  const parts = [`<heirloom-convention>\n${convention}\n\n${skillDir}\n</heirloom-convention>`];
  const repo = repoInfo(cwd);
  repo.catch(() => {});
  try {
    const project = await withTimeout(projectSection(repo, home), budgetMs, `timeout after ${budgetMs}ms`);
    if (project) parts.push(`<heirloom-project>\n${project}\n</heirloom-project>`);
  } catch (err) {
    parts.push(`<heirloom-project>\n프로젝트 맥락을 읽지 못했다: ${err instanceof Error ? err.message : String(err)}\n</heirloom-project>`);
  }
  try {
    const cadence = testCadenceBlock((await loadProjectConfig((await repo).root)).testCadence);
    if (cadence) parts.push(cadence);
  } catch {
    // not a repository, or an unreadable setting: no cadence rules (the default)
  }
  return parts.join('\n\n');
}
