import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { globToRegExp } from '../scripts/lib/extract.mjs';
import { scan, scopeFor } from '../scripts/scan.mjs';
import { createRepository, git, PLUGIN_ROOT, rulesOf, temporaryFolder, writeFiles } from './helpers.mjs';

function scanText(text) {
  const root = temporaryFolder();
  return rulesOf(scan(root, scopeFor(root, { text: true }, () => text)));
}

function commitMessageFindings(message) {
  const root = temporaryFolder();
  return rulesOf(scan(root, scopeFor(root, { commit: true }, () => message)));
}

test('aiu_CommitMessageWithSevenSentences_IsNotMeasuredForS11', () => {
  const message = 'Add the cart total\n\nOne. Two. Three. Four. Five. Six. Seven.\n';
  assert.ok(!commitMessageFindings(message).some((item) => item.startsWith('S11')));
});

test('aiu_ExistingCodeNameQuotedInDocs_IsNotCounted', () => {
  const root = createRepository({ files: { 'src/culture.cs': 'var culture = CultureInfo.InvariantCulture;\n' } });
  writeFiles(root, { 'docs/format.md': 'The parser reads CultureInfo for the date format.\n' });
  git(root, 'add', '-A');
  assert.deepEqual(rulesOf(scan(root, scopeFor(root, { staged: true }))), []);
});

test('aiu_NewCodeNameQuotedInPastedText_IsCounted', () => {
  assert.ok(scanText('A test is named CreateOrder_ShouldWork.').includes('N5 CreateOrder_ShouldWork'));
});

test('aiu_StateValueStringFailed_IsNotP1', () => {
  const root = createRepository();
  writeFiles(root, { 'tests/Job.test.ts': "const execution = { state: 'Failed' };\n" });
  git(root, 'add', '-A');
  assert.ok(!rulesOf(scan(root, scopeFor(root, { staged: true }))).some((item) => item.startsWith('P1')));
});

test('aiu_GenericFailureTextInMarkup_IsStillP1', () => {
  const root = createRepository();
  writeFiles(root, { 'src/Error.razor': '<p>Something went wrong.</p>\n' });
  git(root, 'add', '-A');
  assert.ok(rulesOf(scan(root, scopeFor(root, { staged: true }))).some((item) => item.startsWith('P1')));
});

test('aiu_ImperativeAfterAnd_IsNotAComponentActing', () => {
  assert.deepEqual(scanText('Show the changes and ask the user to confirm them.').filter((item) => item.startsWith('C1')), []);
});

test('aiu_ImperativeInATableCell_IsNotAComponentActing', () => {
  assert.deepEqual(scanText('| 400 | The body is invalid | see Input |').filter((item) => item.startsWith('C1')), []);
});

test('aiu_IngNounAfterAVerb_IsNotAComponentActing', () => {
  assert.deepEqual(scanText("Don't fake understanding of the code.").filter((item) => item.startsWith('C1')), []);
});

test('aiu_ComponentWithAPersonVerbAfterAComma_IsStillCounted', () => {
  assert.ok(scanText('The gateway refuses the token.').includes('C1 refuses'));
});

test('aiu_AtMostAndAtLeast_AreBoundsNotVagueQuantifiers', () => {
  assert.deepEqual(scanText('The job runs at most 3 times and at least once.').filter((item) => item.startsWith('S8')), []);
});

test('aiu_GlobWithoutASlash_MatchesTheFileNameInEveryFolder', () => {
  assert.ok(globToRegExp('*.md').test('docs/specs/a.md'));
  assert.ok(globToRegExp('*.md').test('a.md'));
  assert.ok(!globToRegExp('docs/*.md').test('docs/specs/a.md'));
});

test('aiu_ReplaySheet_HasTheCommitAndRuleInTheirOwnColumns', () => {
  const root = createRepository();
  writeFiles(root, { 'docs/a.md': 'The importer quietly drops rows.\n' });
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'Add the notes');
  const sheet = join(temporaryFolder(), 'sheet.csv');
  spawnSync('node', [join(PLUGIN_ROOT, 'scripts', 'replay.mjs'), '--commits', '5', '--sheet', sheet], { cwd: root, encoding: 'utf8' });
  const [header, row] = readFileSync(sheet, 'utf8').trim().split('\n');
  const columns = header.split(',').map((cell) => cell.replace(/"/g, ''));
  const values = row.split('","').map((cell) => cell.replace(/"/g, ''));
  assert.equal(values[columns.indexOf('rule')], 'C2');
  assert.match(values[columns.indexOf('commit')], /^[0-9a-f]{12}$/);
});
