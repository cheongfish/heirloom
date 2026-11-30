import { test } from 'node:test';
import assert from 'node:assert/strict';

import { summarizeStats } from '../../skills/using-heirloom/lib/stats.mjs';

/** @param {string} type @param {string} at @param {Record<string, unknown>} [extra] */
const ev = (type, at, extra = {}) => /** @type {any} */ ({ type, at: `2026-11-26T${at}:00.000Z`, ...extra });

const accepted = {
  taskId: 't-20261126-aaaaaaaa',
  events: [
    ev('prepared', '01:00', { sourceHash: 'sha256:1', attempt: 1 }),
    ev('probe_permit_requested', '01:01', { requestSha256: 'x', newCommands: 1 }),
    ev('probe_permit_decided', '01:02', { requestSha256: 'x', decision: 'allowed', permitId: 'ap-1' }),
    ev('draft_checked', '01:03', { ok: true, errors: 0 }),
    ev('awaiting_approval', '01:03'),
    ev('approved', '01:06', { approvalId: 'ap-2' }),
    ev('records_written', '01:07', { approvalId: 'ap-2', files: [] }),
    ev('pr_created', '01:10', { approvalId: 'ap-2', url: 'u' }),
  ],
  judgments: [
    {
      outcome: 'accepted',
      items: [
        { kind: 'step', verdict: 'understood', carried: false },
        { kind: 'step', verdict: 'understood', carried: true },
        { kind: 'unexplained', verdict: 'checked', carried: false },
      ],
    },
  ],
};

const returnedOnce = {
  taskId: 't-20261126-bbbbbbbb',
  events: [
    ev('prepared', '02:00', { sourceHash: 'sha256:2', attempt: 1 }),
    ev('draft_checked', '02:01', { ok: true, errors: 0 }),
    ev('awaiting_approval', '02:01'),
    ev('returned', '02:02', { approvalId: 'ap-3', outcome: 'asked', items: [] }),
  ],
  judgments: [
    {
      outcome: 'asked',
      items: [
        { kind: 'step', verdict: 'question', carried: false },
        { kind: 'step', verdict: 'understood', carried: false },
        { kind: 'unexplained', verdict: 'ask', carried: false },
      ],
    },
  ],
};

test('counts how far each task got and how each step and unexplained change was judged', () => {
  const s = summarizeStats([accepted, returnedOnce]);
  assert.deepEqual(s.funnel, { prepared: 2, probesAllowed: 1, awaitingJudgment: 2, judged: 2, prCreated: 1 });
  assert.deepEqual(s.states, { pr_created: 1, returned: 1 });
  assert.deepEqual(s.judgments, { total: 2, accepted: 1, asked: 1, returned: 0 });
  assert.deepEqual(s.steps, { total: 3, byVerdict: { understood: 2, question: 1, revert: 0 } });
  assert.deepEqual(s.unexplained, { total: 2, byVerdict: { checked: 1, ask: 1 }, perJudgment: 1 });
  assert.equal(s.carried, 1, 'a carried verdict is counted in the round that gave it');
  assert.deepEqual(s.rates, { question: 0.333, revert: 0, askUnexplained: 0.5 });
});

test('times run from first prepare to the PR, and from each wait to its judgment', () => {
  const s = summarizeStats([accepted, returnedOnce]);
  assert.deepEqual(s.minutes.handoffToPr, { count: 1, median: 10, max: 10 });
  assert.deepEqual(s.minutes.judging, { count: 2, median: 2, max: 3 });
});

test('no tasks gives zero counts and no rates', () => {
  const s = summarizeStats([]);
  assert.equal(s.tasks, 0);
  assert.deepEqual(s.rates, { question: null, revert: null, askUnexplained: null });
  assert.deepEqual(s.minutes.judging, { count: 0, median: null, max: null });
});

test('a log with an impossible transition is counted as unreadable, not thrown', () => {
  const broken = { taskId: 't-20261126-cccccccc', events: [ev('pr_created', '03:00', { approvalId: 'ap-9', url: 'u' })], judgments: [] };
  assert.deepEqual(summarizeStats([broken]).states, { unreadable: 1 });
});
