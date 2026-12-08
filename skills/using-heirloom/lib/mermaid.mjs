// Mermaid diagrams for the PR paragraph, generated from the checked draft so the code flow stays
// readable on the PR after the local dashboard is gone. The agent never writes mermaid: every
// label is agent text, so it is quoted and escaped, and node ids are Heirloom's own.

import { globToRegExp } from './glob.mjs';

/** Diagrams past these sizes do not read on a PR page; the paragraph gives the count instead. */
export const FLOW_NODES_MAX = 12;
export const STATES_MAX = 15;

/** @typedef {{ source: string } | { omitted: number }} Diagram */

/**
 * Agent text as the inside of a quoted mermaid label: one line, with every character mermaid,
 * HTML or the markdown fence could read as syntax written as a mermaid entity.
 * @param {string} s
 */
const text = (s) =>
  s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/["#;[\](){}|<>%`&]/g, (c) => (c === '"' ? '#quot;' : `#${c.charCodeAt(0)};`));

/**
 * The call flow: one subgraph per module holding its nodes, nodes outside every module after
 * them, an arrow between each node and the next. Changed nodes, and modules whose files or
 * stated responsibility changed, are marked. Modules without nodes are not drawn.
 * @param {{ flow: any[], lanes: { modules: any[] }, changed: { flow: { changed: boolean }[], lanes: { changed: boolean }[] } }} options
 * @returns {Diagram}
 */
export function flowDiagram({ flow, lanes, changed }) {
  if (flow.length > FLOW_NODES_MAX) return { omitted: flow.length };
  const modules = lanes.modules;
  const moduleOf = (/** @type {string} */ file) => modules.findIndex((m) => m.files.some((/** @type {string} */ g) => g === file || globToRegExp(g).test(file)));
  const node = (/** @type {any} */ n, /** @type {number} */ i) => `n${i}["${text(n.label)}${n.symbol ? `<br/>${text(n.symbol)}` : ''}"]`;
  const placed = flow.map((n, i) => ({ n, i, m: moduleOf(n.file) }));
  const lines = ['flowchart LR'];
  modules.forEach((m, mi) => {
    const inside = placed.filter((p) => p.m === mi);
    if (!inside.length) return;
    lines.push(`  subgraph m${mi}["${text(m.name)}"]`, ...inside.map((p) => `    ${node(p.n, p.i)}`), '  end');
  });
  for (const p of placed) if (p.m === -1) lines.push(`  ${node(p.n, p.i)}`);
  for (let i = 1; i < flow.length; i++) lines.push(`  n${i - 1} --> n${i}`);
  const marked = [
    ...placed.filter((p) => changed.flow[p.i].changed).map((p) => `n${p.i}`),
    ...modules.flatMap((m, mi) => ((changed.lanes[mi].changed || m.delta?.length) && placed.some((p) => p.m === mi) ? [`m${mi}`] : [])),
  ];
  if (marked.length) lines.push('  classDef changed fill:#fff4d6,stroke:#d4a017,stroke-width:2px', `  class ${marked.join(',')} changed`);
  return { source: lines.join('\n') };
}

/** Labels of transitions the change added or removed. @type {Record<string, string>} */
const CHANGE_LABEL = { added: ' : + 추가', removed: ' : - 삭제' };

/**
 * The state transitions after the change, for the `states` form of `compare` only; transitions
 * the change added or removed carry a label. Other forms read well enough as text.
 * @param {any} compare
 * @returns {Diagram | null}
 */
export function statesDiagram(compare) {
  if (compare?.type !== 'states') return null;
  if (compare.states.length > STATES_MAX) return { omitted: compare.states.length };
  const ids = new Map(compare.states.map((/** @type {any} */ s, /** @type {number} */ i) => [s.id, `s${i}`]));
  const lines = ['stateDiagram-v2'];
  compare.states.forEach((/** @type {any} */ s, /** @type {number} */ i) => lines.push(`  state "${text(s.label)}" as s${i}`));
  for (const t of compare.transitions) lines.push(`  ${ids.get(t.from)} --> ${ids.get(t.to)}${CHANGE_LABEL[t.change] ?? ''}`);
  compare.states.forEach((/** @type {any} */ s, /** @type {number} */ i) => {
    if (s.end) lines.push(`  s${i} --> [*]`);
  });
  return { source: lines.join('\n') };
}
