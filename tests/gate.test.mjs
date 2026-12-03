import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { createRepository, git, PLUGIN_ROOT, temporaryFolder, writeFiles } from './helpers.mjs';

const GATE = join(PLUGIN_ROOT, 'scripts', 'gate.mjs');

function decision(cwd, command) {
  const input = JSON.stringify({ tool_name: 'Bash', cwd, tool_input: { command } });
  const run = spawnSync('node', [GATE], { input, encoding: 'utf8', timeout: 60000 });
  if (run.stdout.trim() === '') return { allowed: true, reason: '', message: '' };
  const parsed = JSON.parse(run.stdout);
  const output = parsed.hookSpecificOutput;
  if (!output) return { allowed: true, reason: '', message: parsed.systemMessage ?? '' };
  return { allowed: output.permissionDecision !== 'deny', reason: output.permissionDecisionReason, message: '' };
}

function repositoryWithRemote() {
  const remote = temporaryFolder();
  git(remote, 'init', '-q', '--bare', '-b', 'main');
  const root = createRepository({ files: { 'src/web/legacy.ts': 'export const busy = false;\n' } });
  git(root, 'remote', 'add', 'origin', remote);
  git(root, 'push', '-q', 'origin', 'main');
  git(root, 'remote', 'set-head', 'origin', 'main');
  git(root, 'switch', '-q', '-c', 'feature');
  return root;
}

test('gate_CommitWithNewRejectedName_IsDeniedWithTheFinding', () => {
  const root = repositoryWithRemote();
  writeFiles(root, { 'src/web/cart.ts': 'export const basketTotal = 1;\n' });
  git(root, 'add', '-A');
  const result = decision(root, 'git commit -m "Add the cart total"');
  assert.equal(result.allowed, false);
  assert.match(result.reason, /\[T1\] src\/web\/cart\.ts:1 {2}"basketTotal"/);
});

test('gate_CommitThatUsesAnExistingName_IsAllowed', () => {
  const root = repositoryWithRemote();
  writeFiles(root, { 'src/web/cart.ts': "import { busy } from './legacy';\nexport const cartTotal = busy ? 0 : 1;\n" });
  git(root, 'add', '-A');
  assert.equal(decision(root, 'git commit -m "Add the cart total"').allowed, true);
});

test('gate_CommitAll_IsDenied', () => {
  const root = repositoryWithRemote();
  assert.equal(decision(root, 'git commit -am "Add the cart total"').allowed, false);
});

test('gate_PushWithAnIdiomInACommitMessage_IsDeniedUntilTheMessageIsFixed', () => {
  const root = repositoryWithRemote();
  writeFiles(root, { 'src/web/cart.ts': 'export const cartTotal = 1;\n' });
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'The fix lands in the cart module');
  assert.equal(decision(root, 'git push -u origin feature').allowed, false);
  assert.equal(decision(root, 'gh pr create --draft --fill').allowed, false);
  git(root, 'commit', '-q', '--amend', '-m', 'Add the cart total');
  assert.equal(decision(root, 'git push -u origin feature').allowed, true);
});

test('gate_RepositoryWithoutGlossary_IsNotGated', () => {
  const root = createRepository({ withGlossary: false });
  writeFiles(root, { 'a.md': 'The cache quietly holds the token.\n' });
  git(root, 'add', '-A');
  assert.equal(decision(root, 'git commit -m "x"').allowed, true);
});

test('gate_FolderOutsideGit_IsNotGated', () => {
  assert.equal(decision(temporaryFolder(), 'git commit -m "x"').allowed, true);
});

test('gate_WarnMode_AllowsTheCommitShowsTheFindingsAndLogsThem', () => {
  const root = repositoryWithRemote();
  const glossaryPath = join(root, '.mouth-soap', 'glossary.yaml');
  writeFileSync(glossaryPath, `enforcement: warn\n${readFileSync(glossaryPath, 'utf8')}`);
  writeFiles(root, { 'src/web/cart.ts': 'export const basketTotal = 1;\n' });
  git(root, 'add', '-A');
  const result = decision(root, 'git commit -m "Add the cart total"');
  assert.equal(result.allowed, true);
  assert.match(result.message, /warn mode/);
  assert.match(readFileSync(join(root, '.git', 'mouth-soap-warnings.jsonl'), 'utf8'), /"basketTotal"/);
});

test('gate_OrdinaryCommand_IsNotGated', () => {
  const root = repositoryWithRemote();
  assert.equal(decision(root, 'ls -la').allowed, true);
});
