#!/usr/bin/env node
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { isAbsolute, join } from 'node:path';
import { GLOSSARY_RELATIVE_PATH } from './lib/config.mjs';
import { formatResult, repositoryRoot, scan, scopeFor } from './scan.mjs';
import { execFileSync } from 'node:child_process';

const PLUGIN_NAME = 'mouth-soap-watch-your-language';
const GIT_OPTIONS = String.raw`(?:\s+(?:-C\s+\S+|-c\s+\S+|--[\w-]+(?:=\S+)?))*`;
const GIT_COMMIT = new RegExp(String.raw`\bgit${GIT_OPTIONS}\s+commit\b`);
const GIT_PUSH = new RegExp(String.raw`\bgit${GIT_OPTIONS}\s+push\b`);
const GH_PR_CREATE = /\bgh\s+pr\s+create\b/;
const COMMIT_ALL_FLAG = /\bcommit\b[^|;&]*\s(?:-[b-zA-Z]*a[a-zA-Z]*|--all)(?=\s|$)/;
const SHOWN_FINDINGS = 25;
const FIX_COMMAND = `/${PLUGIN_NAME}:wording-fix`;
const WARNING_LOG = 'mouth-soap-warnings.jsonl';

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `${PLUGIN_NAME}: ${reason}` },
    }),
  );
  process.exit(0);
}

function readHookInput() {
  const text = readFileSync(0, 'utf8');
  return text.trim().length === 0 ? {} : JSON.parse(text);
}

function readRoot(cwd) {
  try {
    return { state: 'present', root: execFileSync('git', ['rev-parse', '--show-toplevel'], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim() };
  } catch (error) {
    const message = String(error.stderr ?? error.message);
    return message.includes('not a git repository') ? { state: 'absent' } : { state: 'unknown', message };
  }
}

function defaultBase(root) {
  try {
    return execFileSync('git', ['symbolic-ref', '--short', 'refs/remotes/origin/HEAD'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return 'origin/main';
  }
}

function blockedText(result, action, fixScope) {
  const shown = formatResult({ ...result, findings: result.findings.slice(0, SHOWN_FINDINGS), dismissed: [] });
  const more = result.findings.length > SHOWN_FINDINGS ? `\n... and ${result.findings.length - SHOWN_FINDINGS} more findings.` : '';
  return `${action} is blocked: the scanner reports ${result.findings.length} wording findings. Run ${FIX_COMMAND} ${fixScope}: the-linguist makes the wording fixes, not this session. ${action} runs when the scanner reports "Findings: 0".\n${shown}${more}`;
}

function logWarning(root, action, result) {
  const gitDir = execFileSync('git', ['rev-parse', '--git-common-dir'], { cwd: root, encoding: 'utf8' }).trim();
  const record = { at: new Date().toISOString(), action, scope: result.label, findings: result.findings.map(({ rule, file, line, text }) => ({ rule, file, line, text })) };
  appendFileSync(join(isAbsolute(gitDir) ? gitDir : join(root, gitDir), WARNING_LOG), `${JSON.stringify(record)}\n`);
}

function warn(root, action, result, fixScope) {
  logWarning(root, action, result);
  const shown = formatResult({ ...result, findings: result.findings.slice(0, SHOWN_FINDINGS), dismissed: [] });
  process.stdout.write(JSON.stringify({ systemMessage: `${PLUGIN_NAME} (warn mode): ${action} has ${result.findings.length} wording findings. Run ${FIX_COMMAND} ${fixScope}.\n${shown}` }));
  process.exit(0);
}

function enforce(root, result, action, fixScope) {
  if (result.findings.length === 0) return;
  if (result.enforcement === 'warn') warn(root, action, result, fixScope);
  deny(blockedText(result, action, fixScope));
}

function gateCommit(root, command) {
  if (COMMIT_ALL_FLAG.test(command)) {
    deny('git commit -a and --all are blocked. Stage the files with git add, then commit without -a.');
  }
  enforce(root, scan(root, scopeFor(root, { staged: true })), 'The commit', 'staged');
}

function gatePublish(root, action) {
  enforce(root, scan(root, scopeFor(root, { branch: defaultBase(root) })), action, 'branch');
}

function main() {
  const input = readHookInput();
  if (input.tool_name !== 'Bash') return;
  const command = String(input.tool_input?.command ?? '');
  const isCommit = GIT_COMMIT.test(command);
  const isPush = GIT_PUSH.test(command);
  const isPullRequest = GH_PR_CREATE.test(command);
  if (!isCommit && !isPush && !isPullRequest) return;
  const location = readRoot(input.cwd ?? process.cwd());
  if (location.state === 'unknown') deny(`the git state could not be read, so the command is blocked: ${location.message.trim()}`);
  if (location.state === 'absent' || !existsSync(join(location.root, GLOSSARY_RELATIVE_PATH))) return;
  const root = repositoryRoot(location.root);
  try {
    if (isCommit) gateCommit(root, command);
    if (isPush) gatePublish(root, 'git push');
    if (isPullRequest) gatePublish(root, 'gh pr create');
  } catch (error) {
    deny(`the scanner could not run, so the command is blocked: ${String(error.stderr ?? error.message).trim()}`);
  }
}

main();
