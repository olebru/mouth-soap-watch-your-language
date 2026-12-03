import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';

export const PLUGIN_NAME = 'mouth-soap-watch-your-language';
export const AGENT_TYPE = `${PLUGIN_NAME}:the-linguist`;
export const GLOSSARY_RELATIVE_PATH = join('.mouth-soap', 'glossary.yaml');
export const RECORD_FOLDER_NAME = 'mouth-soap-pass-records';

export function readHookInput() {
  const text = readFileSync(0, 'utf8');
  return text.trim().length === 0 ? {} : JSON.parse(text);
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function readRepository(cwd) {
  try {
    const root = git(cwd, ['rev-parse', '--show-toplevel']).trim();
    const commonDir = git(cwd, ['rev-parse', '--git-common-dir']).trim();
    return { state: 'present', root, commonDir: isAbsolute(commonDir) ? commonDir : join(cwd, commonDir) };
  } catch (error) {
    const message = String(error.stderr ?? error.message);
    return message.includes('not a git repository') ? { state: 'absent' } : { state: 'unknown', message };
  }
}

export function isEnforced(repository) {
  return repository.state === 'present' && existsSync(join(repository.root, GLOSSARY_RELATIVE_PATH));
}

export function stagedFingerprint(repository) {
  const diff = git(repository.root, ['diff', '--cached', '--binary', '--no-color', '--no-ext-diff']);
  return { isEmpty: diff.length === 0, hash: createHash('sha256').update(diff).digest('hex') };
}

export function headCommit(repository) {
  return git(repository.root, ['rev-parse', 'HEAD']).trim();
}

function recordPath(repository, kind, key) {
  return join(repository.commonDir, RECORD_FOLDER_NAME, `${kind}-${key}`);
}

export function hasPassRecord(repository, kind, key) {
  return existsSync(recordPath(repository, kind, key));
}

export function writePassRecord(repository, kind, key, report) {
  mkdirSync(join(repository.commonDir, RECORD_FOLDER_NAME), { recursive: true });
  writeFileSync(recordPath(repository, kind, key), `${new Date().toISOString()}\n${report}\n`);
}
