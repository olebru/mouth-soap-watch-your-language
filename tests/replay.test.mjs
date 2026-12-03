import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createRepository, git, PLUGIN_ROOT, temporaryFolder, writeFiles } from './helpers.mjs';

test('replay_ThreeCommits_ReportsFindingsPerRuleAndWritesTheSheet', () => {
  const root = createRepository();
  writeFiles(root, { 'src/web/cart.ts': 'export const basketTotal = 1;\n' });
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'Add the cart total');
  writeFiles(root, { 'docs/notes.md': 'The importer quietly drops rows.\n' });
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'The fix lands in the notes');
  const sheet = join(temporaryFolder(), 'sheet.csv');
  const run = spawnSync('node', [join(PLUGIN_ROOT, 'scripts', 'replay.mjs'), '--commits', '10', '--sheet', sheet], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(run.stdout, /Commits: 3\. Commits with findings: 2\. Findings: 3\. Scanner errors: 0\./);
  assert.match(run.stdout, /T1 {3} +1/);
  const rows = readFileSync(sheet, 'utf8').trim().split('\n');
  assert.equal(rows.length, 4);
  assert.match(rows[0], /"verdict"/);
});
