import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { tempDir } from '../helpers/git-fixture.mjs';

const run = promisify(execFile);
const SCRIPT = fileURLToPath(new URL('../../skills/using-heirloom/scripts/report-stats.mjs', import.meta.url));

test('report-stats reads task logs and schema-3 judgments under HEIRLOOM_HOME', async () => {
  const home = await tempDir('heirloom-stats-');
  const dir = path.join(home, 'tasks', 't-20261126-aaaaaaaa');
  await mkdir(path.join(dir, 'approvals'), { recursive: true });
  const events = [
    { type: 'prepared', sourceHash: 'sha256:1', attempt: 1, at: '2026-11-26T01:00:00.000Z' },
    { type: 'draft_checked', ok: true, errors: 0, at: '2026-11-26T01:01:00.000Z' },
    { type: 'awaiting_approval', at: '2026-11-26T01:01:00.000Z' },
    { type: 'approved', approvalId: 'ap-2', at: '2026-11-26T01:05:00.000Z' },
  ];
  await writeFile(path.join(dir, 'events.jsonl'), events.map((e) => JSON.stringify(e)).join('\n') + '\n');
  const judgment = {
    schemaVersion: 3,
    kind: 'judgment',
    outcome: 'accepted',
    items: [{ id: 's1', kind: 'step', verdict: 'understood' }],
  };
  await writeFile(path.join(dir, 'approvals', 'ap-2.json'), JSON.stringify(judgment));
  // Snapshots kept next to a judgment, pre-0.4 approvals and pre-0.6 prediction judgments are not judgments of this format.
  await writeFile(path.join(dir, 'approvals', 'ap-2.draft.json'), JSON.stringify({ items: [{}] }));
  await writeFile(path.join(dir, 'approvals', 'ap-1.json'), JSON.stringify({ schemaVersion: 1, kind: 'judgment', items: [] }));
  await writeFile(path.join(dir, 'approvals', 'ap-0.json'), JSON.stringify({ schemaVersion: 2, kind: 'judgment', outcome: 'accepted', items: [{ kind: 'predict', verdict: 'as-expected' }] }));

  const { stdout } = await run(process.execPath, [SCRIPT], { env: { ...process.env, HEIRLOOM_HOME: home } });
  const out = JSON.parse(stdout);
  assert.equal(out.ok, true);
  assert.equal(out.data.tasks, 1);
  assert.deepEqual(out.data.judgments, { total: 1, accepted: 1, asked: 0, returned: 0 });
  assert.deepEqual(out.data.steps, { total: 1, byVerdict: { understood: 1, question: 0, revert: 0 } });
  assert.deepEqual(out.data.minutes.judging, { count: 1, median: 4, max: 4 });
});

test('report-stats on an empty home reports zero tasks', async () => {
  const home = await tempDir('heirloom-stats-empty-');
  const { stdout } = await run(process.execPath, [SCRIPT], { env: { ...process.env, HEIRLOOM_HOME: home } });
  assert.equal(JSON.parse(stdout).data.tasks, 0);
});
