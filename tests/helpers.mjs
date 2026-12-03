import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const EXAMPLE_GLOSSARY = join(PLUGIN_ROOT, 'examples', 'bookshop', '.mouth-soap', 'glossary.yaml');

export function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

export function temporaryFolder() {
  return mkdtempSync(join(tmpdir(), 'mouth-soap-test-'));
}

export function writeFiles(root, files) {
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
}

export function createRepository({ withGlossary = true, files = {} } = {}) {
  const root = temporaryFolder();
  git(root, 'init', '-q', '-b', 'main');
  git(root, 'config', 'user.email', 'test@example.com');
  git(root, 'config', 'user.name', 'test');
  if (withGlossary) {
    mkdirSync(join(root, '.mouth-soap'), { recursive: true });
    cpSync(EXAMPLE_GLOSSARY, join(root, '.mouth-soap', 'glossary.yaml'));
  }
  writeFiles(root, { 'README.md': '# Test repository\n', ...files });
  git(root, 'add', '-A');
  git(root, 'commit', '-q', '-m', 'Add the base files');
  return root;
}

export function rulesOf(result) {
  return result.findings.map((item) => `${item.rule} ${item.text}`);
}
