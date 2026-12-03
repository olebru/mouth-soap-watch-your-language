#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { commitScope, repositoryRoot, scan } from './scan.mjs';

const SHEET_TEXT_LIMIT = 240;

function fileKind(item) {
  if (item.file.startsWith('commit ')) return 'commit message';
  const match = /\.([A-Za-z0-9]+)$/.exec(item.file);
  return match ? `.${match[1].toLowerCase()}` : 'no extension';
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      commits: { type: 'string', default: '100' },
      sheet: { type: 'string' },
    },
  });
  return { count: Number(values.commits), sheet: values.sheet ? resolve(values.sheet) : null };
}

function recentCommits(root, count) {
  const output = execFileSync('git', ['rev-list', '--no-merges', '-n', String(count), 'HEAD'], { cwd: root, encoding: 'utf8' });
  return output.trim().split('\n').filter((sha) => sha.length > 0);
}

function subjectOf(root, sha) {
  return execFileSync('git', ['log', '-1', '--format=%s', sha], { cwd: root, encoding: 'utf8' }).trim();
}

function replayCommit(root, sha) {
  const started = Date.now();
  try {
    const result = scan(root, commitScope(root, sha));
    return { sha, subject: subjectOf(root, sha), seconds: (Date.now() - started) / 1000, findings: result.findings, error: null };
  } catch (error) {
    return { sha, subject: subjectOf(root, sha), seconds: (Date.now() - started) / 1000, findings: [], error: String(error.message).split('\n')[0] };
  }
}

function countBy(items, key) {
  const counts = new Map();
  items.forEach((item) => counts.set(key(item), (counts.get(key(item)) ?? 0) + 1));
  return [...counts.entries()].sort((left, right) => right[1] - left[1]);
}

function csvField(value) {
  return `"${String(value).replace(/"/g, '""')}"`;
}

function writeSheet(path, replays) {
  const header = ['id', 'verdict', 'rule', 'commit', 'file', 'line', 'text', 'line text', 'replacement'];
  const rows = replays.flatMap((replay) =>
    replay.findings.map((item) => [replay.sha.slice(0, 12), item.rule, item.file, item.line, item.text.slice(0, SHEET_TEXT_LIMIT), item.lineText.trim().slice(0, SHEET_TEXT_LIMIT), item.replacement]),
  );
  const lines = rows.map((row, index) => [index + 1, '', ...row].map(csvField).join(','));
  writeFileSync(path, `${header.map(csvField).join(',')}\n${lines.join('\n')}\n`);
  return rows.length;
}

function report(replays) {
  const findings = replays.flatMap((replay) => replay.findings);
  const blocked = replays.filter((replay) => replay.findings.length > 0);
  const failed = replays.filter((replay) => replay.error !== null);
  const slowest = Math.max(0, ...replays.map((replay) => replay.seconds));
  const lines = [
    `Commits: ${replays.length}. Commits with findings: ${blocked.length}. Findings: ${findings.length}. Scanner errors: ${failed.length}. Slowest commit: ${slowest.toFixed(1)} seconds.`,
    '',
    'Findings by rule:',
    ...countBy(findings, (item) => item.rule).map(([rule, count]) => `  ${rule.padEnd(4)} ${String(count).padStart(5)}`),
    '',
    'Findings by file type:',
    ...countBy(findings, fileKind).map(([kind, count]) => `  ${kind.padEnd(16)} ${String(count).padStart(5)}`),
    '',
    'Most frequent matched texts:',
    ...countBy(findings, (item) => `${item.rule} ${item.text.toLowerCase()}`).slice(0, 25).map(([text, count]) => `  ${String(count).padStart(5)}  ${text}`),
    '',
    'Commits with the most findings:',
    ...[...replays].sort((left, right) => right.findings.length - left.findings.length).slice(0, 10).map((replay) => `  ${String(replay.findings.length).padStart(5)}  ${replay.sha.slice(0, 12)}  ${replay.subject.slice(0, 80)}`),
    ...failed.map((replay) => `error ${replay.sha.slice(0, 12)}: ${replay.error}`),
  ];
  return lines.join('\n');
}

function main() {
  const options = readOptions();
  const root = repositoryRoot(process.cwd());
  const replays = recentCommits(root, options.count).map((sha) => replayCommit(root, sha));
  process.stdout.write(`${report(replays)}\n`);
  if (options.sheet) process.stdout.write(`\nLabelling sheet: ${options.sheet} (${writeSheet(options.sheet, replays)} findings)\n`);
}

main();
