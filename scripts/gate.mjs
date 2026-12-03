#!/usr/bin/env node
import {
  PLUGIN_NAME,
  RECORD_FOLDER_NAME,
  hasPassRecord,
  headCommit,
  isEnforced,
  readHookInput,
  readRepository,
  stagedFingerprint,
} from './lib/repo.mjs';

const GIT_OPTIONS = String.raw`(?:\s+(?:-C\s+\S+|-c\s+\S+|--[\w-]+(?:=\S+)?))*`;
const GIT_COMMIT = new RegExp(String.raw`\bgit${GIT_OPTIONS}\s+commit\b`);
const GIT_PUSH = new RegExp(String.raw`\bgit${GIT_OPTIONS}\s+push\b`);
const GH_PR_CREATE = /\bgh\s+pr\s+create\b/;
const COMMIT_ALL_FLAG = /\bcommit\b[^|;&]*\s(?:-[b-zA-Z]*a[a-zA-Z]*|--all)(?=\s|$)/;
const FILE_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);
const REVIEW_COMMAND = `/${PLUGIN_NAME}:wording-review`;
const FIX_COMMAND = `/${PLUGIN_NAME}:wording-fix`;

function deny(reason) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `${PLUGIN_NAME}: ${reason}` },
    }),
  );
  process.exit(0);
}

function touchedText(input) {
  if (input.tool_name === 'Bash') return String(input.tool_input?.command ?? '');
  if (FILE_TOOLS.has(input.tool_name)) return String(input.tool_input?.file_path ?? input.tool_input?.notebook_path ?? '');
  return '';
}

function gateCommit(repository, command) {
  if (COMMIT_ALL_FLAG.test(command)) {
    deny('git commit -a and --all are blocked. Stage the files with git add, review the staged changes, then commit without -a.');
  }
  const fingerprint = stagedFingerprint(repository);
  if (fingerprint.isEmpty || hasPassRecord(repository, 'staged', fingerprint.hash)) return;
  deny(
    `the commit is blocked: the staged changes have no passing review. Run ${REVIEW_COMMAND} staged. When it reports findings, run ${FIX_COMMAND} staged: the-linguist makes the wording fixes, not this session. Stage the fixes and run the review again. The commit runs when the-linguist reports "Findings: 0" for exactly these staged changes.`,
  );
}

function gatePublish(repository, action) {
  const head = headCommit(repository);
  if (hasPassRecord(repository, 'commit', head)) return;
  deny(
    `${action} is blocked: commit ${head.slice(0, 12)} has no passing review of the branch. Run ${REVIEW_COMMAND} branch. When it reports findings, run ${FIX_COMMAND} branch: the-linguist makes the wording fixes, not this session. Commit the fixes and run the review again. ${action} runs when the-linguist reports "Findings: 0" for the branch at this commit.`,
  );
}

function main() {
  const input = readHookInput();
  const text = touchedText(input);
  if (text.includes(RECORD_FOLDER_NAME)) {
    deny(`the pass records in ${RECORD_FOLDER_NAME} are written only by the review hook. This call is blocked.`);
  }
  if (input.tool_name !== 'Bash') return;
  const isCommit = GIT_COMMIT.test(text);
  const isPush = GIT_PUSH.test(text);
  const isPullRequest = GH_PR_CREATE.test(text);
  if (!isCommit && !isPush && !isPullRequest) return;
  const repository = readRepository(input.cwd ?? process.cwd());
  if (repository.state === 'unknown') deny(`the git state could not be read, so the command is blocked: ${repository.message.trim()}`);
  if (!isEnforced(repository)) return;
  try {
    if (isCommit) gateCommit(repository, text);
    if (isPush) gatePublish(repository, 'git push');
    if (isPullRequest) gatePublish(repository, 'gh pr create');
  } catch (error) {
    deny(`the review state could not be read, so the command is blocked: ${String(error.stderr ?? error.message).trim()}`);
  }
}

main();
