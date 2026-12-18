// Mechanical checks of an agent-written draft against the frozen input. Content quality is
// the human's job; these checks only verify that what the draft cites exists: every location
// names real lines at head, observed values come from the probe run they cite, and quoted
// sources match. A source is a repository file, or the messages the person typed in the
// session (`@conversation`), frozen by prepare.

import { readFile } from 'node:fs/promises';
import path from 'node:path';

import { globToRegExp } from './glob.mjs';
import { CONVERSATION_REF, findQuote } from './conversation.mjs';
import { checkDiscussion } from './discussion.mjs';
import { EXCERPT_MAX, unexplainedChanges } from './diff.mjs';
import { headReader } from './explain.mjs';
import { readRecords } from './records.mjs';
import { draftV3Schema, isMarkdownCodePath, validate } from './schema.mjs';
import { createHash } from 'node:crypto';

/**
 * Unchanged lines a step's location may hold: enough context around the changed lines, while
 * the range still decides which changed lines count as explained. Flow nodes are exempt.
 */
export const STEP_CONTEXT_MAX = 40;

/** @param {string} s */
export const normalize = (s) => s.replace(/\s+/g, ' ').trim();

/**
 * @param {string} pattern code path or glob
 * @param {readonly string[]} files
 */
const matchesSome = (pattern, files) => {
  const re = globToRegExp(pattern);
  return files.some((f) => f === pattern || re.test(f));
};

/** @param {unknown} v @returns {v is Record<string, any>} */
const isObject = (v) => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Check of a cited source: a repository file (the quote must be in the given lines) or the
 * conversation (the quote must be part of one message the person typed). Fills `sha256`.
 * @param {{ root: string, conversation: import('./conversation.mjs').Utterance[] | null, errors: string[] }} options
 * @returns {(source: any, at: string, requireQuote: boolean) => Promise<void>}
 */
function sourceChecker({ root, conversation, errors }) {
  /** @type {Map<string, string>} */
  const fileCache = new Map();

  /**
   * @param {any} source
   * @param {string} at
   * @param {boolean} requireQuote
   */
  const checkSource = async (source, at, requireQuote) => {
    if (!isObject(source) || typeof source.ref !== 'string') return;
    if (source.ref === CONVERSATION_REF) return checkConversationSource(source, at);
    const abs = path.resolve(root, source.ref);
    let text = fileCache.get(abs);
    if (text === undefined) {
      try {
        text = await readFile(abs, 'utf8');
      } catch {
        errors.push(`${at}.ref: 출처 파일이 없음 (${source.ref})`);
        return;
      }
      fileCache.set(abs, text);
    }
    source.sha256 = createHash('sha256').update(text).digest('hex');
    if (typeof source.quote !== 'string' || !source.quote.trim()) {
      if (requireQuote) errors.push(`${at}.quote: 이 출처에는 원문 인용(quote)이 필요함`);
      return;
    }
    let region = text.replace(/\r\n/g, '\n');
    let where = source.ref;
    if (Array.isArray(source.lines) && source.lines.length === 2) {
      const [from, to] = source.lines;
      region = region.split('\n').slice(from - 1, to).join('\n');
      where = `${source.ref} ${from}-${to}행`;
    }
    if (!normalize(region).includes(normalize(source.quote))) errors.push(`${at}.quote: 원문에서 찾을 수 없음 (${where})`);
  };

  /**
   * A quote of the conversation must be part of one message the person typed. It always needs
   * the quote: the quoted message is what the record keeps as its source.
   * @param {any} source
   * @param {string} at
   */
  const checkConversationSource = (source, at) => {
    if (source.lines !== undefined) errors.push(`${at}.lines: 대화 출처에는 줄 범위를 쓰지 않음`);
    if (!conversation?.length) {
      errors.push(`${at}.ref: 이 인계에는 고정된 대화가 없음. prepare 결과의 conversation을 확인한다`);
      return;
    }
    if (typeof source.quote !== 'string' || !source.quote.trim()) {
      errors.push(`${at}.quote: 대화 출처에는 사용자 발화의 원문 인용(quote)이 필요함`);
      return;
    }
    const message = findQuote(conversation, source.quote);
    if (!message) {
      errors.push(`${at}.quote: 사용자 발화에서 찾을 수 없음. 에이전트의 답이나 요약이 아닌, 사람이 입력한 문장을 그대로 인용한다`);
      return;
    }
    source.sha256 = message.sha256;
  };

  return checkSource;
}

/**
 * @typedef {object} CheckResult
 * @property {string[]} errors
 * @property {string[]} warnings
 * @property {any} draft enriched copy: source sha256 and fetched discussions filled
 */

/**
 * @param {object} options
 * @param {string} options.root repository root
 * @param {any} options.input frozen input.json
 * @param {any} options.draft agent draft
 * @param {string[]} options.repoFiles tracked and untracked (non-ignored) repository files
 * @param {Map<string, import('./diff.mjs').FileDiff>} options.diffs the task's diff, file by file
 * @param {import('./conversation.mjs').Utterance[] | null} [options.conversation] the messages
 *   the person typed, frozen for this task; null when the task has none
 * @param {any} [options.probes] the task's last probe run (`probes/result.json`), or null
 * @returns {Promise<CheckResult>}
 */
export async function checkDraft({ root, input, draft, repoFiles, diffs, conversation = null, probes = null }) {
  if (isObject(draft) && draft.schemaVersion === 3) return checkDraftV3({ root, input, draft, repoFiles, diffs, conversation, probes });
  return { errors: ['$.schemaVersion: 3이어야 함. prepare-handoff 스킬의 스키마 3(설명 단계) 형식으로 쓴다'], warnings: [], draft: isObject(draft) ? structuredClone(draft) : {} };
}

// ---------------------------------------------------------------- schema 3

/** Explanation steps one person can follow in one sitting. */
const STEPS_MAX = 7;

/**
 * Numeric values in a text, so "1,200", "1200" and "1200.0" compare equal. Signs are ignored:
 * a hyphen is as often a range or a separator as a minus.
 * @param {string} text
 */
export function numbersIn(text) {
  return new Set([...text.matchAll(/\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g)].map((m) => Number(m[0].replace(/,/g, ''))));
}

/** Strings in double quotes (straight or curly) or curly single quotes. */
export function quotedIn(/** @type {string} */ text) {
  return [...text.matchAll(/"([^"\n]+)"|“([^”\n]+)”|‘([^’\n]+)’/g)].map((m) => m[1] ?? m[2] ?? m[3]);
}

/**
 * What a probe shows: its command, title and the outputs on both sides.
 * @param {any} probe a probe of `probes/result.json`
 */
const probeText = (probe) => [probe.title, ...probe.run, probe.base.stdout, probe.base.stderr, probe.head.stdout, probe.head.stderr].join('\n');

/** @param {any[]} list @param {string} at @param {string[]} errors @param {string} what */
const uniqueIds = (list, at, errors, what) => {
  const ids = list.map((x) => (isObject(x) ? x.id : undefined));
  ids.forEach((id, i) => {
    if (typeof id === 'string' && ids.indexOf(id) !== i) errors.push(`${at}[${i}].id: ${what} id가 중복됨 (${id})`);
  });
};

/**
 * @param {{ root: string, input: any, draft: any, repoFiles: string[], diffs: Map<string, import('./diff.mjs').FileDiff>, conversation: import('./conversation.mjs').Utterance[] | null, probes: any }} options
 * @returns {Promise<CheckResult>}
 */
async function checkDraftV3({ root, input, draft, repoFiles, diffs, conversation, probes }) {
  const errors = validate(draftV3Schema, draft);
  /** @type {string[]} */
  const warnings = [];
  const enriched = structuredClone(draft);
  const checkSource = sourceChecker({ root, conversation, errors });

  if (enriched.taskId !== input.taskId) errors.push(`$.taskId: 고정된 입력의 작업 ID(${input.taskId})와 다름`);
  if (enriched.inputSourceHash !== input.source.hash) {
    errors.push('$.inputSourceHash: 고정된 입력의 소스 상태와 다름. prepare를 다시 실행하고 그 결과로 초안을 쓴다');
  }
  const steps = Array.isArray(enriched.steps) ? enriched.steps.filter(isObject) : [];
  const flow = Array.isArray(enriched.flow) ? enriched.flow.filter(isObject) : [];

  // Probes are optional evidence; a draft that cites one must rest on the last run.
  const cited = [
    ...(isObject(enriched.compare) && isObject(enriched.compare.evidence) ? [{ e: enriched.compare.evidence, at: '$.compare.evidence' }] : []),
    ...(Array.isArray(enriched.steps) ? enriched.steps : []).map((/** @type {any} */ s, /** @type {number} */ i) => (isObject(s) && isObject(s.evidence) ? { e: s.evidence, at: `$.steps[${i}].evidence` } : null)).filter(Boolean),
  ];
  /** @type {Map<string, any> | null} */
  let probeById = null;
  if (cited.length || enriched.probeSetHash !== undefined) {
    if (!probes) errors.push('$.probeSetHash: 탐침 실행 기록이 없음. 실행 확인을 붙이려면 probe.mjs로 탐침을 먼저 실행한다');
    else if (probes.inputSourceHash !== input.source.hash) errors.push('$.probeSetHash: 탐침 실행 기록이 지금 인계 입력의 소스 상태와 다름. prepare를 다시 실행했다면 probe.mjs도 다시 실행한다');
    else if (enriched.probeSetHash !== probes.probeSetHash) errors.push(`$.probeSetHash: 마지막 탐침 실행(${probes.probeSetHash})과 다름. probe.mjs 결과의 probeSetHash를 쓴다`);
    else probeById = new Map(probes.probes.map((/** @type {any} */ p) => [p.id, p]));
  }
  for (const { e, at } of /** @type {{ e: any, at: string }[]} */ (cited)) {
    if (!probeById || typeof e.probe !== 'string' || typeof e.text !== 'string') continue;
    const p = probeById.get(e.probe);
    if (!p) {
      errors.push(`${at}.probe: 실행된 탐침이 아님 (${e.probe})`);
      continue;
    }
    // Observed values the person reads must come from the run they cite.
    const haystack = probeText(p);
    const known = numbersIn(haystack);
    const missing = [...numbersIn(e.text)].filter((n) => !known.has(n));
    if (missing.length) errors.push(`${at}.text: 인용한 탐침의 명령과 출력에 없는 값 (${missing.join(', ')})`);
    const flat = normalize(haystack);
    const missingQuotes = quotedIn(e.text).filter((q) => !flat.includes(normalize(q)));
    if (missingQuotes.length) errors.push(`${at}.text: 인용한 탐침의 명령과 출력에 없는 문자열 (${missingQuotes.map((q) => JSON.stringify(q)).join(', ')})`);
  }

  // Every location names real lines at head; a deleted file is named without lines.
  const present = new Set(repoFiles);
  const deleted = new Set(input.source.files.filter((/** @type {any} */ f) => f.status === 'D').map((/** @type {any} */ f) => f.path));
  const head = headReader(root, diffs);
  /** @param {any} loc @param {string} at @param {{ step?: boolean }} [options] `step`: cap the unchanged lines */
  const checkLoc = async (loc, at, { step = false } = {}) => {
    if (!isObject(loc) || typeof loc.file !== 'string') return;
    if (deleted.has(loc.file)) {
      if (loc.lines !== undefined) errors.push(`${at}.lines: 지운 파일(${loc.file})은 줄 범위 없이 가리킨다`);
      return;
    }
    if (!present.has(loc.file)) return void errors.push(`${at}.file: 저장소에 없는 파일 (${loc.file})`);
    if (!Array.isArray(loc.lines)) return void errors.push(`${at}.lines: 줄 범위([시작, 끝])가 필요함`);
    const lines = await head(loc.file);
    if (!lines) return void errors.push(`${at}.file: 텍스트로 읽을 수 없는 파일 (${loc.file})`);
    const [from, to] = loc.lines;
    if (typeof from !== 'number' || typeof to !== 'number') return;
    // An emptied file still has line 1 to point at its deleted lines.
    if (to > Math.max(lines.length, 1)) return void errors.push(`${at}.lines: ${loc.file}은(는) ${lines.length}행까지 있음 (${from}-${to})`);
    if (to - from + 1 > EXCERPT_MAX) warnings.push(`${at}.lines: ${to - from + 1}행. 설명이 가리키는 범위는 좁을수록 읽기 쉬움`);
    if (step) {
      const added = (diffs.get(loc.file)?.hunks ?? []).flatMap((h) => h.lines).filter((l) => l.kind === 'add' && /** @type {number} */ (l.n) >= from && /** @type {number} */ (l.n) <= to).length;
      const unchanged = Math.min(to, lines.length) - from + 1 - added;
      if (unchanged > STEP_CONTEXT_MAX) errors.push(`${at}.lines: ${loc.file} ${from}-${to}행에 바뀌지 않은 줄이 ${unchanged}행으로 ${STEP_CONTEXT_MAX}행을 넘음. 단계가 설명하는 바뀐 줄 둘레로 범위를 좁혀야 함`);
    }
    if (typeof loc.symbol === 'string' && !hasSymbol(lines.slice(from - 1, to).join('\n'), loc.symbol)) errors.push(`${at}.symbol: ${loc.file} ${from}-${to}행에 없는 이름 (${loc.symbol})`);
  };

  uniqueIds(steps, '$.steps', errors, '설명 단계');
  uniqueIds(flow, '$.flow', errors, '흐름 노드');
  for (let i = 0; i < flow.length; i += 1) await checkLoc(flow[i], `$.flow[${i}]`);
  for (let i = 0; i < (enriched.steps ?? []).length; i += 1) {
    const s = enriched.steps[i];
    if (!isObject(s)) continue;
    const at = `$.steps[${i}]`;
    const locs = Array.isArray(s.locs) ? s.locs : [];
    for (let j = 0; j < locs.length; j += 1) await checkLoc(locs[j], `${at}.locs[${j}]`, { step: true });
    const sources = Array.isArray(s.sources) ? s.sources : [];
    for (let k = 0; k < sources.length; k += 1) await checkSource(sources[k], `${at}.sources[${k}]`, true);
  }

  const modules = isObject(enriched.lanes) && Array.isArray(enriched.lanes.modules) ? enriched.lanes.modules : [];
  const known = [...repoFiles, ...deleted];
  modules.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
    (isObject(m) && Array.isArray(m.files) ? m.files : []).forEach((/** @type {unknown} */ g, /** @type {number} */ j) => {
      if (typeof g === 'string' && !isMarkdownCodePath(g) && !matchesSome(g, known)) errors.push(`$.lanes.modules[${i}].files[${j}]: 저장소에 맞는 파일이 없음 (${g})`);
    });
  });

  checkCompare(enriched.compare, new Set(flow.map((/** @type {any} */ n) => n.id)), errors);

  const decisionCheck = decisionChecker({ root, repoFiles, probes, sourceHash: input.source.hash, errors });
  const decisions = Array.isArray(enriched.decisions) ? enriched.decisions : [];
  uniqueIds(decisions, '$.decisions', errors, '결정 제안');
  for (let i = 0; i < decisions.length; i += 1) {
    const d = decisions[i];
    if (!isObject(d)) continue;
    await checkProposal(d, `$.decisions[${i}]`, decisionCheck);
    const sources = Array.isArray(d.sources) ? d.sources : [];
    for (let k = 0; k < sources.length; k += 1) await checkSource(sources[k], `$.decisions[${i}].sources[${k}]`, true);
  }
  const retires = Array.isArray(enriched.retires) ? enriched.retires : [];
  for (let i = 0; i < retires.length; i += 1) if (isObject(retires[i]) && typeof retires[i].id === 'string') await decisionCheck.existing(retires[i].id, `$.retires[${i}].id`);

  const discussions = Array.isArray(enriched.discussions) ? enriched.discussions : [];
  for (let i = 0; i < discussions.length; i += 1) {
    const d = discussions[i];
    const at = `$.discussions[${i}]`;
    if (!isObject(d)) continue;
    if (discussions.findIndex((/** @type {any} */ x) => x?.id === d.id) !== i) errors.push(`${at}.id: 토론 id가 중복됨 (${d.id})`);
    await checkProposal(d, at, decisionCheck);
    delete d.fetched;
    if (typeof d.url !== 'string' || typeof d.quote !== 'string') continue;
    const fetched = await checkDiscussion({ cwd: root, remote: input.repo.remote, url: d.url, quote: d.quote, at, errors });
    if (fetched) d.fetched = fetched;
  }

  if (steps.length > STEPS_MAX) warnings.push(`$.steps: 설명 단계가 ${steps.length}개. 이 변경은 한 번에 이해하기에 클 수 있음(기본 ${STEPS_MAX}개 이하)`);
  if (!errors.length) {
    const locs = steps.flatMap((/** @type {any} */ s) => s.locs);
    const open = unexplainedChanges(diffs, locs);
    if (open.length) {
      const files = [...new Set(open.map((u) => u.file))];
      warnings.push(`설명되지 않은 변경 ${open.length}곳 (${files.join(', ')}). 사람이 화면에서 하나씩 확인한다. 설명이 필요한 줄이면 그 줄을 가리키는 설명 단계를 더한다`);
    }
    if (input.recheck) {
      const linked = new Set(locs.map((/** @type {any} */ l) => l.file));
      const missing = input.recheck.unlinked.filter((/** @type {string} */ p) => !linked.has(p));
      if (missing.length) warnings.push(`재확인: 어느 설명 단계도 가리키지 않는 바뀐 파일 (${missing.join(', ')})`);
    }
  }
  return { errors, warnings, draft: enriched };
}

/**
 * Checks of the before and after view that the schema cannot say: table shapes, known state
 * ids, ordered number line segments and flow nodes that exist.
 * @param {any} c
 * @param {Set<unknown>} nodes ids of the draft's flow nodes
 * @param {string[]} errors
 */
function checkCompare(c, nodes, errors) {
  if (!isObject(c)) return;
  const at = '$.compare';
  /** @param {unknown} n @param {string} where */
  const knownNode = (n, where) => {
    if (typeof n === 'string' && !nodes.has(n)) errors.push(`${where}.node: flow에 없는 노드 (${n})`);
  };
  knownNode(c.node, at);
  for (const key of ['rows', 'cases', 'fields']) {
    if (Array.isArray(c[key])) c[key].forEach((/** @type {any} */ r, /** @type {number} */ i) => isObject(r) && knownNode(r.node, `${at}.${key}[${i}]`));
  }
  if (c.type === 'matrix' && Array.isArray(c.cols) && Array.isArray(c.rows)) {
    c.rows.forEach((/** @type {any} */ r, /** @type {number} */ i) => {
      if (isObject(r) && Array.isArray(r.cells) && r.cells.length !== c.cols.length) errors.push(`${at}.rows[${i}].cells: 열(cols) ${c.cols.length}개와 칸 수(${r.cells.length})가 다름`);
    });
  }
  if (c.type === 'states' && Array.isArray(c.states) && Array.isArray(c.transitions)) {
    const ids = new Set(c.states.map((/** @type {any} */ s) => s?.id));
    if (ids.size !== c.states.length) errors.push(`${at}.states: 상태 id가 중복됨`);
    c.transitions.forEach((/** @type {any} */ t, /** @type {number} */ i) => {
      for (const end of ['from', 'to']) if (isObject(t) && typeof t[end] === 'string' && !ids.has(t[end])) errors.push(`${at}.transitions[${i}].${end}: states에 없는 상태 (${t[end]})`);
    });
  }
  if (c.type === 'numberline' && typeof c.min === 'number' && typeof c.max === 'number') {
    if (c.min >= c.max) errors.push(`${at}.max: min보다 커야 함`);
    for (const side of ['before', 'after']) {
      const segs = Array.isArray(c[side]) ? c[side].filter(isObject) : [];
      let last = c.min;
      segs.forEach((/** @type {any} */ s, /** @type {number} */ i) => {
        if (typeof s.to !== 'number') return;
        if (s.to <= last) errors.push(`${at}.${side}[${i}].to: 앞 구간의 끝(${last})보다 커야 함`);
        last = s.to;
      });
      if (segs.length && last !== c.max) errors.push(`${at}.${side}: 마지막 구간의 끝(${last})이 max(${c.max})와 같아야 함`);
    }
    (Array.isArray(c.marks) ? c.marks : []).forEach((/** @type {any} */ m, /** @type {number} */ i) => {
      if (isObject(m) && typeof m.at === 'number' && (m.at < c.min || m.at > c.max)) errors.push(`${at}.marks[${i}].at: min과 max 사이여야 함`);
    });
  }
}


/** @param {string} s */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Whether a symbol appears in a text as a whole name, not as part of a longer identifier.
 * @param {string} text
 * @param {string} symbol
 */
export const hasSymbol = (text, symbol) => new RegExp(`(^|[^\\p{L}\\p{N}_$])${escapeRe(symbol)}(?=$|[^\\p{L}\\p{N}_$])`, 'u').test(text);

/**
 * Checks of what a decision record would rest on: its scope matches repository
 * files, its anchor files and symbols exist, its test anchors passed on head in the recorded
 * test run, and a replaced or retired record exists.
 * @param {{ root: string, repoFiles: string[], probes: any, sourceHash: string, errors: string[] }} options
 */
function decisionChecker({ root, repoFiles, probes, sourceHash, errors }) {
  const files = new Set(repoFiles);
  /** @type {Set<string> | null} */
  let known = null;
  const results = probes?.tests?.head?.parsed ? probes.tests.head.results : null;
  return {
    /** @param {any} a @param {string} at */
    async anchor(a, at) {
      if (!isObject(a) || typeof a.file !== 'string') return;
      if (!files.has(a.file)) return void errors.push(`${at}.file: 저장소에 없는 파일 (${a.file})`);
      if (typeof a.symbol === 'string') {
        const text = await readFile(path.join(root, a.file), 'utf8').catch(() => '');
        if (!hasSymbol(text, a.symbol)) errors.push(`${at}.symbol: ${a.file}에 없는 이름 (${a.symbol})`);
      }
      if (typeof a.test === 'string') {
        if (probes && probes.inputSourceHash !== sourceHash) return void errors.push(`${at}.test: 탐침 실행 기록이 지금 인계 입력의 소스 상태와 다름. prepare를 다시 실행했다면 probe.mjs도 다시 실행한다`);
        if (!results) return void errors.push(`${at}.test: 테스트별 결과가 기록된 탐침 실행이 없음. probes.json의 tests로 테스트를 함께 돌린다`);
        const r = results[a.test];
        if (!r) return void errors.push(`${at}.test: head 테스트 결과에 없는 테스트 (${a.test})`);
        if (r.location && String(r.location).replace(/:\d+$/, '') !== a.file) errors.push(`${at}.file: 테스트 ${a.test}의 위치(${r.location})와 다른 파일`);
        if (r.status !== 'pass') errors.push(`${at}.test: head에서 통과하지 않은 테스트 (${a.test}: ${r.status})`);
      }
    },
    /** @param {string} id @param {string} at */
    async existing(id, at) {
      known ??= new Set((await readRecords(root)).decisions.map((d) => d.meta.id));
      if (!known.has(id)) errors.push(`${at}: 저장소에 없는 결정 기록 (${id}). 이전 형식의 기록은 대체하거나 지울 수 없음`);
    },
    /** @param {unknown} glob @param {string} at */
    scope(glob, at) {
      if (typeof glob === 'string' && !matchesSome(glob, repoFiles)) errors.push(`${at}: 저장소에 맞는 파일이 없음 (${glob})`);
    },
  };
}

/**
 * @param {any} p a decision proposal or discussion candidate
 * @param {string} at
 * @param {ReturnType<typeof decisionChecker>} check
 */
async function checkProposal(p, at, check) {
  (Array.isArray(p.scope) ? p.scope : []).forEach((/** @type {unknown} */ g, /** @type {number} */ j) => check.scope(g, `${at}.scope[${j}]`));
  const anchors = Array.isArray(p.anchors) ? p.anchors : [];
  for (let j = 0; j < anchors.length; j += 1) await check.anchor(anchors[j], `${at}.anchors[${j}]`);
  if (typeof p.replaces === 'string') await check.existing(p.replaces, `${at}.replaces`);
}
