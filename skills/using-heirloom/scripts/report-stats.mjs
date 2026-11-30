// Print usage numbers over this computer's Heirloom tasks. Read-only. See ../SKILL.md.
// node report-stats.mjs

import { runScript } from '../lib/errors.mjs';
import { heirloomHome } from '../lib/paths.mjs';
import { readTaskFacts, summarizeStats } from '../lib/stats.mjs';

await runScript(async () => summarizeStats(await readTaskFacts(heirloomHome())));
