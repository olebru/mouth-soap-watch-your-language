import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scan, scopeFor } from '../scripts/scan.mjs';
import { createRepository, git, rulesOf, temporaryFolder, writeFiles, EXAMPLE_GLOSSARY } from './helpers.mjs';
import { cpSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const PLAIN_FOLDER = temporaryFolder();

function scanText(text, root = PLAIN_FOLDER) {
  return scan(root, scopeFor(root, { text: true }, () => text));
}

const COUNTED_CASES = [
  ['The gateway refuses every expired token.', 'C1 refuses'],
  ['The cache holds the last 50 orders.', 'C1 holds'],
  ['A commit message reads: Ask browsers to revalidate every file', 'C1 Ask'],
  ['The importer quietly drops malformed rows.', 'C2 quietly'],
  ['The endpoint handles a missing user.', 'M1 handles'],
  ['Each change to a price is recorded.', 'M2 is recorded'],
  ['Set up the database before you roll out the change.', 'S5 Set up'],
  ['The job retries several times before it fails.', 'S8 several'],
  ['This should basically just work.', 'S9 basically'],
  ['The fix lands in the next release.', 'S10 lands'],
  ['A test is named CreateOrder_ShouldWork.', 'N5 CreateOrder_ShouldWork'],
  ['The UI shows this error text: "Something went wrong."', 'P1 Something went wrong.'],
];

for (const [text, expected] of COUNTED_CASES) {
  test(`scan_PastedText_Reports_${expected.replace(/\W+/g, '_')}`, () => {
    assert.ok(rulesOf(scanText(text)).includes(expected), `${text} -> ${rulesOf(scanText(text)).join(', ')}`);
  });
}

const CLEAN_CASES = [
  'The happy path test returns 200 for an order with one line.',
  'The lock is held for 30 seconds, and the job then releases it.',
  'The handler returns 404 when the orders table contains no row with the ID.',
  'The store manager approves the refund on the admin page.',
  'The user asks for a refund.',
  'The page uses its own style sheet.',
  'Copyright 2026. See the LICENSE file.',
  'The guide quotes a bad example: "the server refuses the request".',
];

for (const text of CLEAN_CASES) {
  test(`scan_CleanText_ReportsNoFinding_${text.slice(0, 30).replace(/\W+/g, '_')}`, () => {
    assert.deepEqual(rulesOf(scanText(text)), []);
  });
}

test('scan_SentenceOver25Words_ReportsS1', () => {
  const text = 'When the user selects the export button on the orders page the service collects every order of the last twelve months and writes them to a CSV file that the browser downloads.';
  assert.ok(scanText(text).findings.some((item) => item.rule === 'S1'));
});

test('scan_StagedChange_CountsNewIdentifiersAndSkipsExistingOnes', () => {
  const root = createRepository({ files: { 'src/web/legacy.ts': 'export const basketCount = 1;\n' } });
  writeFiles(root, { 'src/web/cart.ts': "import { basketCount } from './legacy';\nexport const basketTotal = basketCount;\n" });
  git(root, 'add', '-A');
  const texts = rulesOf(scan(root, scopeFor(root, { staged: true })));
  assert.ok(texts.includes('T1 basketTotal'));
  assert.ok(!texts.includes('T1 basketCount'));
});

test('scan_PathScope_CountsExistingIdentifiers', () => {
  const root = createRepository({ files: { 'src/web/legacy.ts': 'export const basketCount = 1;\n' } });
  assert.ok(rulesOf(scan(root, scopeFor(root, { path: 'src/web' }))).includes('T1 basketCount'));
});

test('scan_GlossaryContexts_ReportT6AndT3', () => {
  const root = createRepository();
  writeFiles(root, {
    'src/api/orders.ts': 'export function readCart(cartId: string) { return cartId; }\n',
    'src/api/members.ts': 'export type Member = { id: string };\n',
  });
  git(root, 'add', '-A');
  const texts = rulesOf(scan(root, scopeFor(root, { staged: true })));
  assert.ok(texts.includes('T6 readCart'));
  assert.ok(texts.includes('T3 Member'));
});

test('scan_Dismissal_RemovesTheFinding', () => {
  const root = createRepository();
  writeFiles(root, {
    'docs/a.md': 'The importer quietly drops rows.\n',
    '.mouth-soap/dismissed.yaml': 'version: 1\ndismissed:\n  - { file: docs/a.md, rule: C2, text: quietly, reason: test, by: test, date: 2026-12-03 }\n',
  });
  git(root, 'add', '-A');
  const result = scan(root, scopeFor(root, { staged: true }));
  assert.deepEqual(rulesOf(result), []);
  assert.equal(result.dismissed.length, 1);
});

test('scan_CodeBlocksAndInlineCode_AreNotScanned', () => {
  const root = createRepository();
  writeFiles(root, { 'docs/b.md': 'Use `basketTotal` here.\n\n```\nThe cache holds a basket.\n```\n' });
  git(root, 'add', '-A');
  assert.deepEqual(rulesOf(scan(root, scopeFor(root, { staged: true }))), []);
});

test('scan_FolderWithoutGit_ScansThePath', () => {
  const root = temporaryFolder();
  mkdirSync(join(root, '.mouth-soap'), { recursive: true });
  cpSync(EXAMPLE_GLOSSARY, join(root, '.mouth-soap', 'glossary.yaml'));
  writeFiles(root, { 'src/web/cart.ts': "export const EMPTY_TEXT = 'Your basket is empty.';\n" });
  assert.ok(rulesOf(scan(root, scopeFor(root, { path: 'src/web' }))).includes('T1 basket'));
});

test('scan_LargeRepositoryStagedChange_FinishesWithin10Seconds', () => {
  const files = {};
  for (let index = 0; index < 1500; index += 1) {
    const lines = Array.from({ length: 120 }, (_, line) => `export const value${index}_${line} = computeTotal${line % 40}(items, string, number);`);
    files[`src/module${index}.ts`] = `${lines.join('\n')}\n`;
  }
  files['wwwroot/lib/bootstrap.css'] = `${'.basket { color: red; }\n'.repeat(20000)}`;
  const root = createRepository({ files });
  writeFiles(root, { 'src/web/cart.ts': 'export const basketTotal = computeTotal1(items, string, number);\nexport const newName = 1;\n' });
  git(root, 'add', '-A');
  const started = Date.now();
  const result = scan(root, scopeFor(root, { staged: true }));
  const seconds = (Date.now() - started) / 1000;
  assert.ok(rulesOf(result).includes('T1 basketTotal'));
  assert.ok(seconds < 10, `the staged scan took ${seconds} seconds`);
});
