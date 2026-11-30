// Human-readable handoff file (~/.heirloom/tasks/<id>/handoff.md). Self-contained so that
// the PR can be written later from this file and the approval alone.

import { CONVERSATION_REF } from './conversation.mjs';

/** @type {Record<string, string>} */
const CHANGE_REASON = { edited: '수정', base_updated: '기준 브랜치 갱신으로 인한 변경', added: '추가', removed: '빠짐' };

/** @param {string | null | undefined} h */
const short = (h) => (h ? h.replace(/^sha256:/, '').slice(0, 12) : '없음');

/**
 * Whether the reviewed source state equals the frozen source state.
 * null when no review state is known.
 * @param {any} input
 * @returns {boolean | null}
 */
export function reviewMatchesSource(input) {
  const reviewed = input.materials.filter((/** @type {any} */ m) => m.role === 'review' && m.reviewedSourceHash);
  if (!reviewed.length) return null;
  return reviewed.every((/** @type {any} */ m) => m.reviewedSourceHash === input.source.hash);
}

/** @param {{ file: string, lines?: number[] }} l */
const locText = (l) => (l.lines ? `${l.file}:${l.lines[0]}${l.lines[1] !== l.lines[0] ? `-${l.lines[1]}` : ''}` : l.file);

/** @param {import('./diff.mjs').CodeLine[]} code */
const codeBlock = (code) => ['```diff', ...code.map((l) => `${l.kind === 'add' ? '+' : l.kind === 'del' ? '-' : ' '}${l.text}`), '```'];

/**
 * The explanation of a schema 3 draft as a readable copy: the steps with the code they point
 * at, the call flow, and the changes no step explains.
 * @param {any} draft
 * @param {import('./explain.mjs').Explanation | null} explanation
 * @returns {string[]}
 */
function renderExplanation(draft, explanation) {
  const out = ['', `## 설명 단계 (${draft.steps.length})`, ''];
  draft.steps.forEach((/** @type {any} */ s, /** @type {number} */ i) => {
    out.push(`### ${i + 1}. ${s.title}`, '', ...s.body.map((/** @type {string} */ t) => `- ${t}`), `- 위치: ${s.locs.map(locText).join(', ')}`);
    if (s.evidence) out.push(`- 실행 확인: ${s.evidence.text} (탐침 ${s.evidence.probe})`);
    for (const src of s.sources ?? []) {
      const where = src.ref === CONVERSATION_REF ? '대화 (사용자 발화)' : src.lines ? `${src.ref} ${src.lines[0]}-${src.lines[1]}행` : src.ref;
      out.push(`- 근거: ${where}${src.quote ? ` — "${src.quote}"` : ''}`);
    }
    if (s.reply) out.push(`- 질문에 대한 답: ${s.reply}`);
    out.push('');
  });
  out.push('## 코드 흐름', '', draft.flow.map((/** @type {any} */ n, /** @type {number} */ i) => `${n.label}${explanation?.flow[i]?.changed ? ' (바뀜)' : ''}`).join(' → '), '');
  const open = explanation?.unexplained ?? [];
  out.push(`## 설명되지 않은 변경 (${open.length})`, '');
  if (!open.length) out.push('- 없음', '');
  for (const u of open) out.push(`### ${u.lines ? `${u.file}:${u.lines[0]}` : u.file}`, '', ...codeBlock(u.code), '');
  return out;
}

/**
 * @param {{ input: any, draft: any, explanation?: import('./explain.mjs').Explanation | null, warnings: string[] }} options
 * @returns {string}
 */
export function renderHandoff({ input, draft, explanation = null, warnings }) {
  const out = [`# 인계: ${input.branch ?? '(detached)'} (${input.taskId})`, ''];
  out.push(
    `- 저장소: ${input.repo.root}${input.repo.remote ? ` (${input.repo.remote})` : ''}`,
    `- worktree: ${input.worktree.path}`,
    `- 대상 브랜치: ${input.base.ref} (merge-base ${input.base.mergeBase.slice(0, 12)})`,
    `- 소스 상태: ${input.source.hash}`,
    `- 인계 방식: ${input.trigger === 'auto' ? '자동' : '수동'}`,
    `- SDLC 작업 식별자: ${input.sdlcTaskRef ?? '미확인'}`,
    `- 준비 시각: ${input.createdAt}`,
  );
  const review = reviewMatchesSource(input);
  if (review === false) out.push('- 리뷰 이후 소스가 바뀜: 최종 리뷰가 대상으로 삼은 상태와 현재 상태가 다르다. 변경이 잘못됐다는 뜻은 아니다.');
  if (review === true) out.push('- 최종 리뷰 대상 상태와 현재 상태가 같다.');

  if (input.recheck) out.push('', '## 재확인', '', `- 기준 판정: ${input.recheck.basedOn}. 설명과 가리키는 코드가 그대로인 단계는 판정을 유지하고, 달라진 단계만 다시 확인한다.`, ...input.recheck.changes.map((/** @type {any} */ c) => `- ${c.path}: ${CHANGE_REASON[c.reason] ?? c.reason}`), ...input.recheck.unlinked.map((/** @type {string} */ p) => `- 설명과 연결되지 않은 변경: ${p}`));

  out.push('', `## 변경 파일 (${input.source.files.length})`, '');
  for (const f of input.source.files) out.push(`- ${f.status} ${f.path}`);

  out.push('', '## 자료', '');
  if (!input.materials.length) out.push('- 없음');
  for (const m of input.materials) out.push(`- ${m.role}: ${m.ref} (${m.sha256 ? short(m.sha256) : '파일 없음'})`);

  out.push(`## 요약`, '', draft.summary, '', ...renderExplanation(draft, explanation));

  /** @param {string} title @param {string[]} items */
  const list = (title, items) => {
    if (items.length) out.push(`## ${title}`, '', ...items.map((x) => `- ${x}`), '');
  };
  list('결정 기록 제안', (draft.decisions ?? []).map((/** @type {any} */ d) => `${d.choice} (${d.scope.join(', ')})`));
  list('실행으로 확인하지 못한 주장', (draft.inferences ?? []).map((/** @type {any} */ x) => `${x.text} (확인하지 못한 이유: ${x.reason})`));
  list('미확인 값', input.unknowns);
  list('검사 경고', warnings);
  if (draft.notes) out.push('## 메모', '', draft.notes, '');
  return `${out.join('\n').trimEnd()}\n`;
}
