#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { AGENT_TYPE, headCommit, isEnforced, readHookInput, readRepository, stagedFingerprint, writePassRecord } from './lib/repo.mjs';

const SCOPE_LINE = /^Scope: (staged|branch \S+\.\.([0-9a-f]{40}))\. Glossary: [^\n]*\. Findings: (\d+)\.$/;
const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);

function readTranscript(path) {
  if (!path || !existsSync(path)) return { state: 'absent' };
  try {
    const entries = readFileSync(path, 'utf8')
      .split('\n')
      .filter((line) => line.trim().length > 0)
      .map((line) => JSON.parse(line));
    return { state: 'present', entries };
  } catch (error) {
    return { state: 'unknown', message: error.message };
  }
}

function contentParts(entry) {
  const content = entry.message?.content;
  return entry.type === 'assistant' && Array.isArray(content) ? content : [];
}

function hasFileEdit(entries) {
  return entries.some((entry) => contentParts(entry).some((part) => part.type === 'tool_use' && EDIT_TOOLS.has(part.name)));
}

function lastText(entries) {
  for (const entry of [...entries].reverse()) {
    const text = contentParts(entry)
      .filter((part) => part.type === 'text')
      .map((part) => part.text)
      .join('\n');
    if (text.trim()) return text;
  }
  return '';
}

function firstLine(report) {
  return report.split('\n').find((line) => line.trim().length > 0)?.trim() ?? '';
}

function notify(message) {
  process.stdout.write(JSON.stringify({ systemMessage: message }));
}

function recordFor(repository, match) {
  if (match[1] === 'staged') {
    const fingerprint = stagedFingerprint(repository);
    return fingerprint.isEmpty ? null : { kind: 'staged', key: fingerprint.hash, label: 'the staged changes' };
  }
  const head = headCommit(repository);
  return match[2] === head ? { kind: 'commit', key: head, label: `the branch at ${head.slice(0, 12)}` } : null;
}

function main() {
  const input = readHookInput();
  if (input.agent_type !== AGENT_TYPE) return;
  const repository = readRepository(input.cwd ?? process.cwd());
  if (!isEnforced(repository)) return;
  const transcript = readTranscript(input.agent_transcript_path);
  if (transcript.state !== 'present') return;
  if (hasFileEdit(transcript.entries)) {
    notify('the-linguist edited files in this run, so no pass record is written. Stage the changes and run the review again.');
    return;
  }
  const report = input.last_assistant_message || lastText(transcript.entries);
  const match = SCOPE_LINE.exec(firstLine(report));
  if (!match || Number(match[3]) !== 0) return;
  const record = recordFor(repository, match);
  if (!record) return;
  writePassRecord(repository, record.kind, record.key, report);
  notify(`the-linguist reported 0 findings: a pass record is written for ${record.label}.`);
}

main();
