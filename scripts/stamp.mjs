#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { AGENT_TYPE, headCommit, isEnforced, readHookInput, readRepository, stagedFingerprint, writePassRecord } from './lib/repo.mjs';

const SCOPE_LINE = /^Scope: (staged|branch \S+\.\.([0-9a-f]{40}))\. Glossary: [^\n]*\. Findings: (\d+)\.$/;

function lastTextFromTranscript(path) {
  if (!path || !existsSync(path)) return '';
  const lines = readFileSync(path, 'utf8').trim().split('\n').reverse();
  for (const line of lines) {
    const entry = JSON.parse(line);
    const content = entry.message?.content;
    if (entry.type !== 'assistant' || !Array.isArray(content)) continue;
    const text = content.filter((part) => part.type === 'text').map((part) => part.text).join('\n');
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
  const report = input.last_assistant_message || lastTextFromTranscript(input.agent_transcript_path);
  const match = SCOPE_LINE.exec(firstLine(report));
  if (!match || Number(match[3]) !== 0) return;
  const record = recordFor(repository, match);
  if (!record) return;
  writePassRecord(repository, record.kind, record.key, report);
  notify(`the-linguist reported 0 findings: a pass record is written for ${record.label}.`);
}

main();
