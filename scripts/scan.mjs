#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { checkIdentifier, checkUnit, compile } from './lib/checks.mjs';
import { loadConfiguration } from './lib/config.mjs';
import { commitUnits, extract, globToRegExp, isExcluded, isTestFile } from './lib/extract.mjs';
import { addedLinesByFile, measureText } from './measure.mjs';

const MEASURE_SURFACES = { S1: ['prose', 'commit', 'people-text'], S11: ['prose'] };

function git(cwd, args, input) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, input, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
}

function tryGit(cwd, args) {
  try {
    return { state: 'present', value: git(cwd, args).trim() };
  } catch (error) {
    return { state: 'unknown', message: String(error.stderr ?? error.message).trim() };
  }
}

function diffFiles(root, diffArgs, readContent) {
  const added = addedLinesByFile(git(root, ['diff', '--no-color', '--no-ext-diff', '--no-renames', '-U0', ...diffArgs]));
  return [...added.entries()].map(([file, lines]) => ({ file, addedLines: lines, read: () => readContent(file) }));
}

function commitSources(root, range) {
  return git(root, ['log', '--format=%H%x00%B%x01', range])
    .split('\u0001')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [sha, message] = entry.split('\u0000');
      return { label: `commit ${sha.slice(0, 12)}`, message };
    });
}

function headExists(root) {
  return tryGit(root, ['rev-parse', '--verify', '-q', 'HEAD']).state === 'present';
}

function stagedScope(root) {
  return {
    label: 'staged',
    base: headExists(root) ? 'HEAD' : null,
    files: diffFiles(root, ['--cached'], (file) => git(root, ['show', `:${file}`])),
    commits: [],
  };
}

function worktreeScope(root) {
  const hasHead = headExists(root);
  return {
    label: 'worktree',
    base: hasHead ? 'HEAD' : null,
    files: hasHead ? diffFiles(root, ['HEAD'], (file) => readFileSync(join(root, file), 'utf8')) : [],
    commits: [],
  };
}

function branchScope(root, baseRef, withContent) {
  const mergeBase = git(root, ['merge-base', 'HEAD', baseRef]).trim();
  const head = git(root, ['rev-parse', 'HEAD']).trim();
  return {
    label: `${withContent ? 'branch' : 'messages'} ${baseRef}..${head}`,
    base: mergeBase,
    files: withContent ? diffFiles(root, [mergeBase, 'HEAD'], (file) => git(root, ['show', `HEAD:${file}`])) : [],
    commits: commitSources(root, `${mergeBase}..HEAD`),
  };
}

const WALK_SKIPPED = new Set(['.git', 'node_modules', 'vendor', 'dist', 'build', 'bin', 'obj']);

function walkFiles(root, relativePath) {
  const absolute = join(root, relativePath);
  if (statSync(absolute).isFile()) return [relativePath];
  return readdirSync(absolute)
    .filter((name) => !WALK_SKIPPED.has(name))
    .flatMap((name) => walkFiles(root, relativePath === '.' ? name : join(relativePath, name)));
}

function listPathFiles(root, path) {
  const listed = tryGit(root, ['ls-files', '-z', '--', path]);
  if (listed.state === 'present') return listed.value.split('\u0000').filter((file) => file.length > 0);
  return walkFiles(root, path);
}

export function commitScope(root, sha) {
  const parents = git(root, ['rev-list', '--parents', '-n', '1', sha]).trim().split(' ').slice(1);
  const parent = parents[0] ?? git(root, ['hash-object', '-t', 'tree', '--stdin'], '').trim();
  return {
    label: `commit ${sha.slice(0, 12)}`,
    base: parents[0] ?? null,
    files: diffFiles(root, [parent, sha], (file) => git(root, ['show', `${sha}:${file}`])),
    commits: commitSources(root, `${sha}^!`),
  };
}

function pathScope(root, path) {
  const files = listPathFiles(root, path);
  return { label: `path ${path}`, base: null, files: files.map((file) => ({ file, addedLines: null, read: () => readFileSync(join(root, file), 'utf8') })), commits: [] };
}

function textScope(text, isCommit) {
  return isCommit
    ? { label: 'commit message', base: null, files: [], commits: [{ label: 'commit message', message: text }] }
    : { label: 'pasted text', base: null, files: [{ file: 'pasted text.md', addedLines: null, read: () => text }], commits: [] };
}

const EXISTENCE_TIMEOUT_MS = 20000;
const EXCLUDED_PATHSPECS = ['node_modules', 'vendor', 'dist', 'build', 'bin', 'obj', 'wwwroot/lib', '.mouth-soap'].map((folder) => `:(glob,exclude)**/${folder}/**`);

function existsAtBase(root, base, name, ignoreGlobs) {
  const pathspecs = ['.', ...EXCLUDED_PATHSPECS, ...ignoreGlobs.map((glob) => `:(glob,exclude)${glob}`)];
  try {
    execFileSync('git', ['grep', '-q', '-w', '-F', '-I', '-e', name, base, '--', ...pathspecs], { cwd: root, stdio: 'ignore', timeout: EXISTENCE_TIMEOUT_MS });
    return true;
  } catch (error) {
    if (error.status === 1) return false;
    const reason = error.signal ? `it did not finish in ${EXISTENCE_TIMEOUT_MS / 1000} seconds` : `it exited with ${error.status}`;
    throw new Error(`git grep for the identifier "${name}" at ${base} failed: ${reason}`);
  }
}

function existingNames(root, base, names, ignoreGlobs) {
  if (base === null) return new Set();
  return new Set([...names].filter((name) => existsAtBase(root, base, name, ignoreGlobs)));
}

function contextMatchers(config) {
  return Object.entries(config.contexts).map(([name, value]) => ({ name, patterns: (value.paths ?? []).map(globToRegExp) }));
}

function contextsOf(matchers, file) {
  return new Set(matchers.filter((matcher) => matcher.patterns.some((pattern) => pattern.test(file))).map((matcher) => matcher.name));
}

function measureFindings(file, text, addedLines, options) {
  return measureText(file, text, addedLines, options).violations.map((violation) => ({
    rule: violation.rule,
    line: violation.line,
    text: violation.text,
    replacement: violation.rule === 'S1' ? 'two or more sentences' : 'one paragraph for each topic',
    source: 'scripts/measure.mjs',
  }));
}

function stringMeasureFindings(units) {
  return units
    .filter((unit) => unit.isString && /\s/.test(unit.text.trim()))
    .flatMap((unit) => measureText('string', unit.text, null).violations.filter((violation) => violation.rule === 'S1').map((violation) => ({ rule: 'S1', line: unit.line, text: violation.text, replacement: 'two or more sentences', source: 'scripts/measure.mjs' })));
}

function scanFile(compiled, matchers, source, text) {
  const extracted = extract(source.file, text, source.addedLines);
  const fileContexts = contextsOf(matchers, source.file);
  const fromUnits = extracted.units.flatMap((unit) => checkUnit(compiled, unit, fileContexts));
  const isTest = isTestFile(source.file);
  const fromIdentifiers = extracted.identifiers
    .flatMap((identifier) => checkIdentifier(compiled, identifier, fileContexts, isTest))
    .map((item) => ({ ...item, isCodeIdentifier: true }));
  const measured = extracted.kind === 'prose' ? measureFindings(source.file, text, source.addedLines, {}) : stringMeasureFindings(extracted.units);
  return [...fromUnits, ...fromIdentifiers, ...measured].map((item) => ({ ...item, file: source.file }));
}

function scanCommit(compiled, commit) {
  const fromUnits = commitUnits(commit.message).flatMap((unit) => checkUnit(compiled, unit, new Set()));
  const measured = measureFindings(commit.label, commit.message, null, { lineEndsSentence: true }).filter((item) => compiled.config.ruleSurfaces[item.rule]?.has('commit'));
  return [...fromUnits, ...measured].map((item) => ({ ...item, file: commit.label }));
}

function isDismissed(config, item, lineText) {
  return config.dismissed.some((entry) => entry.file === item.file && entry.rule === item.rule && (lineText.includes(entry.text) || item.text.includes(entry.text)));
}

function unique(findings) {
  const seen = new Set();
  return findings.filter((item) => {
    const key = `${item.rule}\u0000${item.file}\u0000${item.line}\u0000${item.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function loadSources(root, scope, config) {
  return scope.files
    .map((source) => ({ source, text: source.read() }))
    .filter(({ source, text }) => !isExcluded(source.file, config.ignore, text));
}

function withoutExistingIdentifiers(root, scope, config, findings) {
  const names = new Set(findings.filter((item) => item.isCodeIdentifier).map((item) => item.text));
  const existing = existingNames(root, scope.base, names, config.ignore);
  return findings.filter((item) => !item.isCodeIdentifier || !existing.has(item.text));
}

export function scan(root, scope) {
  const config = loadConfiguration(root);
  const compiled = compile(config);
  const matchers = contextMatchers(config);
  const loaded = loadSources(root, scope, config);
  const scanned = loaded.flatMap(({ source, text }) => {
    const lines = text.split('\n');
    return scanFile(compiled, matchers, source, text).map((item) => ({ ...item, lineText: lines[item.line - 1] ?? '' }));
  });
  const fromFiles = withoutExistingIdentifiers(root, scope, config, scanned);
  const fromCommits = scope.commits.flatMap((commit) => {
    const lines = commit.message.split('\n');
    return scanCommit(compiled, commit).map((item) => ({ ...item, lineText: lines[item.line - 1] ?? '' }));
  });
  const all = unique([...fromFiles, ...fromCommits]).map((item) => ({ ...item, replacement: item.replacement || config.ruleRequire[item.rule] || '' }));
  const dismissed = all.filter((item) => isDismissed(config, item, item.lineText));
  const findings = all.filter((item) => !isDismissed(config, item, item.lineText));
  return {
    label: scope.label,
    glossary: config.hasGlossary ? relative(root, config.glossaryPath) : 'none',
    enforcement: config.enforcement,
    findings,
    dismissed,
    sources: loaded.length + scope.commits.length,
  };
}

export function scopeFor(root, options, stdinText) {
  if (options.staged) return stagedScope(root);
  if (options.worktree) return worktreeScope(root);
  if (options.branch) return branchScope(root, options.branch, true);
  if (options.messages) return branchScope(root, options.messages, false);
  if (options.path) return pathScope(root, options.path);
  if (options.text || options.commit) return textScope(stdinText(), Boolean(options.commit));
  return null;
}

export function formatResult(result) {
  const header = `Scope: ${result.label}. Glossary: ${result.glossary}. Findings: ${result.findings.length}.`;
  const lines = result.findings.map((item) => `[${item.rule}] ${item.file}:${item.line}  "${item.text}" -> ${item.replacement}  (${item.source})`);
  const dismissed = result.dismissed.map((item) => `dismissed [${item.rule}] ${item.file}:${item.line}  "${item.text}"`);
  return [header, ...lines, ...dismissed].join('\n');
}

export function repositoryRoot(cwd) {
  const root = tryGit(cwd, ['rev-parse', '--show-toplevel']);
  return root.state === 'present' ? root.value : cwd;
}

function main() {
  const { values } = parseArgs({
    options: {
      staged: { type: 'boolean' },
      worktree: { type: 'boolean' },
      branch: { type: 'string' },
      messages: { type: 'string' },
      path: { type: 'string' },
      text: { type: 'boolean' },
      commit: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  const root = repositoryRoot(process.cwd());
  const pathOption = values.path ? relative(root, join(process.cwd(), values.path)) || '.' : undefined;
  const scope = scopeFor(root, { ...values, path: pathOption }, () => readFileSync(0, 'utf8'));
  if (!scope) {
    process.stderr.write('scan: pass one of --staged, --worktree, --branch <base>, --messages <base>, --path <path>, --text or --commit\n');
    process.exit(2);
  }
  const result = scan(root, scope);
  process.stdout.write(values.json ? `${JSON.stringify(result)}\n` : `${formatResult(result)}\n`);
  process.exit(result.findings.length === 0 ? 0 : 1);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
