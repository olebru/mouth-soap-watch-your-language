#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const SENTENCE_LIMIT = 25;
export const NUMBERED_ITEM_SENTENCE_LIMIT = 20;
export const PARAGRAPH_SENTENCE_LIMIT = 6;
export const MEASURED_EXTENSIONS = new Set(['.md', '.mdx', '.markdown', '.txt']);
export const NON_FINAL_ABBREVIATIONS = new Set(['e.g.', 'i.e.', 'etc.', 'vs.', 'cf.', 'approx.', 'no.', 'fig.']);

const FENCE = /^\s*(```|~~~)/;
const HEADING = /^\s{0,3}#{1,6}(\s|$)/;
const TABLE_ROW = /^\s*\|/;
const HTML_LINE = /^\s*</;
const LIST_ITEM = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/;
const ORDERED_MARKER = /^\d+[.)]$/;
const SENTENCE_END = /[.?!]["')\]*_`]*$/;
const WORD = /[\p{L}\p{N}]/u;

function stripInline(text) {
  return text
    .replace(/`[^`]*`/g, 'CODE')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s*>\s?/, '');
}

function isSkippedLine(line, insideFence) {
  return insideFence || HEADING.test(line) || TABLE_ROW.test(line) || HTML_LINE.test(line);
}

function startBlock(blocks, kind, ordered, indent) {
  const block = { kind, ordered, indent, tokens: [] };
  blocks.push(block);
  return block;
}

function addTokens(block, text, lineNumber, endsAtLine) {
  const words = stripInline(text).split(/\s+/).filter((word) => word.length > 0);
  words.forEach((word, index) => {
    const isLast = index === words.length - 1;
    block.tokens.push({ word, line: lineNumber, forcedEnd: endsAtLine && isLast });
  });
}

function continuesItem(block, line) {
  const indent = line.length - line.trimStart().length;
  return block?.kind === 'item' && indent > block.indent;
}

export function parseBlocks(text, { lineEndsSentence = false } = {}) {
  const lines = text.split('\n');
  const blocks = [];
  let block = null;
  let insideFence = false;
  let start = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    start = end > 0 ? end + 1 : 0;
  }
  for (let index = start; index < lines.length; index += 1) {
    const line = lines[index];
    const lineNumber = index + 1;
    if (FENCE.test(line)) {
      insideFence = !insideFence;
      block = null;
      continue;
    }
    if (line.trim() === '' || isSkippedLine(line, insideFence)) {
      block = null;
      continue;
    }
    const item = LIST_ITEM.exec(line);
    if (item) {
      block = startBlock(blocks, 'item', ORDERED_MARKER.test(item[2]), item[1].length);
      addTokens(block, item[3], lineNumber, lineEndsSentence);
      continue;
    }
    if (!continuesItem(block, line) && block?.kind !== 'paragraph') block = startBlock(blocks, 'paragraph', false, 0);
    addTokens(block, line, lineNumber, lineEndsSentence);
  }
  return blocks;
}

function endsSentence(token) {
  if (token.forcedEnd) return true;
  if (NON_FINAL_ABBREVIATIONS.has(token.word.toLowerCase())) return false;
  return SENTENCE_END.test(token.word);
}

export function sentencesOf(block) {
  const sentences = [];
  let current = [];
  for (const token of block.tokens) {
    current.push(token);
    if (endsSentence(token)) {
      sentences.push(current);
      current = [];
    }
  }
  if (current.length > 0) sentences.push(current);
  return sentences.map((tokens) => ({
    tokens,
    words: tokens.filter((token) => WORD.test(token.word)).length,
    lines: new Set(tokens.map((token) => token.line)),
  }));
}

function touches(lines, addedLines) {
  return addedLines === null || [...lines].some((line) => addedLines.has(line));
}

function preview(tokens) {
  const words = tokens.map((token) => token.word);
  return words.length > 12 ? `${words.slice(0, 12).join(' ')} ...` : words.join(' ');
}

function sentenceViolations(file, block, sentences, addedLines) {
  const limit = block.kind === 'item' && block.ordered ? NUMBERED_ITEM_SENTENCE_LIMIT : SENTENCE_LIMIT;
  return sentences
    .filter((sentence) => sentence.words > limit && touches(sentence.lines, addedLines))
    .map((sentence) => ({
      rule: 'S1',
      file,
      line: sentence.tokens[0].line,
      value: sentence.words,
      limit,
      text: `${sentence.words} words (limit ${limit}): "${preview(sentence.tokens)}"`,
    }));
}

function paragraphViolation(file, block, sentences, addedLines) {
  if (block.kind !== 'paragraph' || sentences.length <= PARAGRAPH_SENTENCE_LIMIT) return [];
  const lines = new Set(block.tokens.map((token) => token.line));
  if (!touches(lines, addedLines)) return [];
  const line = block.tokens[0].line;
  return [{ rule: 'S11', file, line, value: sentences.length, limit: PARAGRAPH_SENTENCE_LIMIT, text: `${sentences.length} sentences (limit ${PARAGRAPH_SENTENCE_LIMIT})` }];
}

export function measureText(file, text, addedLines, options = {}) {
  const blocks = parseBlocks(text, options);
  let sentenceCount = 0;
  const violations = blocks.flatMap((block) => {
    const sentences = sentencesOf(block);
    sentenceCount += sentences.length;
    return [...sentenceViolations(file, block, sentences, addedLines), ...paragraphViolation(file, block, sentences, addedLines)];
  });
  return { violations, sentenceCount };
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}

export function addedLinesByFile(diff) {
  const result = new Map();
  let file = null;
  for (const line of diff.split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line === '+++ /dev/null' ? null : line.slice(6);
      if (file) result.set(file, new Set());
      continue;
    }
    const hunk = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (hunk && file) {
      const first = Number(hunk[1]);
      const count = hunk[2] === undefined ? 1 : Number(hunk[2]);
      for (let offset = 0; offset < count; offset += 1) result.get(file).add(first + offset);
    }
  }
  return result;
}

function isMeasured(file) {
  return MEASURED_EXTENSIONS.has(extname(file).toLowerCase());
}

function diffSources(cwd, diffArgs, readContent) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trim();
  const added = addedLinesByFile(git(root, ['diff', '--no-color', '--no-ext-diff', '-U0', ...diffArgs]));
  return [...added.entries()].filter(([file]) => isMeasured(file)).map(([file, lines]) => ({ file, text: readContent(root, file), addedLines: lines }));
}

function walk(path) {
  if (statSync(path).isFile()) return [path];
  return readdirSync(path)
    .filter((name) => name !== '.git' && name !== 'node_modules')
    .flatMap((name) => walk(join(path, name)));
}

function pathSources(cwd, path) {
  return walk(path)
    .filter(isMeasured)
    .map((file) => ({ file: relative(cwd, file), text: readFileSync(file, 'utf8'), addedLines: null }));
}

function commitSources(cwd, base) {
  const log = git(cwd, ['log', '--format=%H%x00%B%x01', `${base}..HEAD`]);
  return log
    .split('\u0001')
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
    .map((entry) => {
      const [sha, message] = entry.split('\u0000');
      return { file: `commit ${sha.slice(0, 12)}`, text: message, addedLines: null, options: { lineEndsSentence: true } };
    });
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      staged: { type: 'boolean' },
      branch: { type: 'string' },
      messages: { type: 'string' },
      worktree: { type: 'boolean' },
      path: { type: 'string' },
      text: { type: 'boolean' },
      commit: { type: 'boolean' },
      json: { type: 'boolean' },
    },
  });
  return values;
}

function sourcesFor(options, cwd) {
  if (options.staged) return diffSources(cwd, ['--cached'], (root, file) => git(root, ['show', `:${file}`]));
  if (options.worktree) return diffSources(cwd, ['HEAD'], (root, file) => readFileSync(join(root, file), 'utf8'));
  if (options.branch) {
    const content = (root, file) => git(root, ['show', `HEAD:${file}`]);
    return [...diffSources(cwd, [`${options.branch}...HEAD`], content), ...commitSources(cwd, options.branch)];
  }
  if (options.messages) return commitSources(cwd, options.messages);
  if (options.path) return pathSources(cwd, options.path);
  if (options.text || options.commit) {
    return [{ file: options.commit ? 'commit message' : 'text', text: readFileSync(0, 'utf8'), addedLines: null, options: { lineEndsSentence: Boolean(options.commit) } }];
  }
  return null;
}

function main() {
  const options = readOptions();
  const sources = sourcesFor(options, process.cwd());
  if (!sources) {
    process.stderr.write('measure: pass one of --staged, --branch <base>, --messages <base>, --worktree, --path <path>, --text or --commit\n');
    process.exit(2);
  }
  let sentences = 0;
  const violations = sources.flatMap((source) => {
    const result = measureText(source.file, source.text, source.addedLines, source.options);
    sentences += result.sentenceCount;
    return result.violations;
  });
  if (options.json) {
    process.stdout.write(`${JSON.stringify({ files: sources.length, sentences, violations })}\n`);
    return;
  }
  violations.forEach((violation) => process.stdout.write(`[${violation.rule}] ${violation.file}:${violation.line}  ${violation.text}\n`));
  process.stdout.write(`measured: ${sources.length} sources, ${sentences} sentences, ${violations.length} violations\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) main();
