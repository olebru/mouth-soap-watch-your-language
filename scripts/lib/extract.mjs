import { extname, basename } from 'node:path';

export const PROSE_EXTENSIONS = new Set(['.md', '.mdx', '.markdown', '.txt', '.rst']);
const MARKUP_EXTENSIONS = new Set(['.html', '.htm', '.razor', '.cshtml', '.vue', '.svelte', '.xml', '.resx', '.xaml']);
const HASH_COMMENT_EXTENSIONS = new Set(['.py', '.rb', '.sh', '.bash', '.zsh', '.yml', '.yaml', '.toml', '.ps1', '.r', '.pl', '.ini', '.cfg', '.conf']);
const EXCLUDED_PATH = /(^|\/)(node_modules|vendor|dist|build|bin|obj|\.git|\.mouth-soap|wwwroot\/lib|[Mm]igrations)\//;
const EXCLUDED_FILE = /(\.lock|-lock\.json|-lock\.yaml|\.min\.[a-z]+|\.map|\.snap|\.svg|\.png|\.jpg|\.jpeg|\.gif|\.ico|\.pdf|\.woff2?|\.ttf|\.Designer\.cs|ModelSnapshot\.cs|\.g\.cs|\.generated\.[a-z]+|\.css|\.scss|\.sass|\.less)$/i;
const TEST_FILE = /(^|\/)(tests?|specs?|__tests__)\/|[._-](test|spec)s?\.[a-z]+$|Tests?\.cs$/i;
const IDENTIFIER = /[A-Za-z_][A-Za-z0-9_]*/g;
const IDENTIFIER_REFERENCE = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*)*$/;
const FENCE = /^\s*(```|~~~)/;

export function globToRegExp(glob) {
  const escaped = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  const pattern = escaped.replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]').replace(/\u0000/g, '.*');
  const anyFolder = glob.includes('/') ? '' : '(?:.*/)?';
  return new RegExp(`^${anyFolder}${pattern}$`);
}

export function isExcluded(file, ignoreGlobs, text) {
  if (EXCLUDED_PATH.test(file) || EXCLUDED_FILE.test(file)) return true;
  if (ignoreGlobs.some((glob) => globToRegExp(glob).test(file))) return true;
  return text.includes('\u0000');
}

export function isTestFile(file) {
  return TEST_FILE.test(file);
}

function kindOf(file) {
  const extension = extname(file).toLowerCase();
  if (PROSE_EXTENSIONS.has(extension)) return 'prose';
  if (MARKUP_EXTENSIONS.has(extension)) return 'markup';
  if (HASH_COMMENT_EXTENSIONS.has(extension) || basename(file) === 'Dockerfile' || basename(file) === 'Makefile') return 'hash';
  return 'code';
}

export function maskInlineCode(line) {
  return line
    .replace(/`[^`]*`/g, (match) => ' '.repeat(match.length))
    .replace(/https?:\/\/\S+/g, (match) => ' '.repeat(match.length))
    .replace(/\]\([^)]*\)/g, (match) => ` ${' '.repeat(match.length - 1)}`);
}

function proseUnits(lines, wanted) {
  const units = [];
  let insideFence = false;
  let start = 0;
  if (lines[0]?.trim() === '---') {
    const end = lines.indexOf('---', 1);
    start = end > 0 ? end + 1 : 0;
  }
  for (let index = start; index < lines.length; index += 1) {
    if (FENCE.test(lines[index])) {
      insideFence = !insideFence;
      continue;
    }
    if (!insideFence && wanted(index + 1)) units.push({ line: index + 1, text: maskInlineCode(lines[index]), surfaces: ['prose'] });
  }
  return units;
}

function readQuoted(line, start, quote, interpolated) {
  let index = start + 1;
  let depth = 0;
  while (index < line.length && !(line[index] === quote && depth === 0)) {
    const character = line[index];
    if (character === '\\') {
      index += 2;
      continue;
    }
    if (interpolated && character === '{') depth += 1;
    if (interpolated && character === '}' && depth > 0) depth -= 1;
    index += 1;
  }
  return { text: line.slice(start + 1, index), end: index + 1 };
}

const INTERPOLATION_PATTERNS = [/\$\{([^}]*)\}/g, /\\\(([^)]*)\)/g];
const BRACE_INTERPOLATION = /\{([^{}]*)\}/g;

function isInterpolated(line, index, quote) {
  const prefix = line.slice(Math.max(0, index - 2), index);
  return quote === '`' || prefix.includes('$') || /(^|[^A-Za-z0-9_])f$/.test(prefix);
}

function splitInterpolation(text, interpolated) {
  const expressions = [];
  const patterns = interpolated ? [...INTERPOLATION_PATTERNS, BRACE_INTERPOLATION] : INTERPOLATION_PATTERNS;
  const remaining = patterns.reduce(
    (current, pattern) =>
      current.replace(pattern, (_, expression) => {
        expressions.push(expression);
        return ' ';
      }),
    text,
  );
  return { text: remaining, expressions: expressions.join(' ') };
}

function startsComment(line, index, style) {
  if (style === 'hash') return line[index] === '#';
  return line.startsWith('//', index) || line.startsWith('/*', index);
}

function lexCodeLine(line, state, style) {
  const strings = [];
  const comments = [];
  let code = '';
  let index = 0;
  while (index < line.length) {
    if (state.inBlockComment) {
      const end = line.indexOf('*/', index);
      comments.push(line.slice(index, end < 0 ? line.length : end));
      state.inBlockComment = end < 0;
      index = end < 0 ? line.length : end + 2;
      continue;
    }
    const character = line[index];
    if (character === '"' || character === "'" || character === '`') {
      const interpolated = isInterpolated(line, index, character);
      const quoted = readQuoted(line, index, character, interpolated);
      const split = splitInterpolation(quoted.text, interpolated);
      const nested = lexCodeLine(split.expressions, { inBlockComment: false }, style);
      strings.push(split.text, ...nested.strings);
      code += ` ${nested.code} `;
      index = quoted.end;
      continue;
    }
    if (startsComment(line, index, style)) {
      if (line.startsWith('/*', index)) {
        state.inBlockComment = true;
        index += 2;
        continue;
      }
      comments.push(line.slice(index + (style === 'hash' ? 1 : 2)));
      break;
    }
    code += character;
    index += 1;
  }
  return { code, strings, comments };
}

function isMarkupLine(line) {
  const trimmed = line.trim();
  return trimmed.startsWith('<') || trimmed.includes('</');
}

const TEXT_ATTRIBUTES = new Set(['title', 'alt', 'placeholder', 'aria-label', 'aria-description', 'label']);
const ATTRIBUTE = /([@\w:.-]+)\s*=\s*"([^"]*)"/g;

function markupParts(line) {
  const strings = [];
  const code = [];
  for (const [, name, value] of line.matchAll(ATTRIBUTE)) {
    if (name.startsWith('@') || value.startsWith('@')) code.push(value.replace(/^@/, ''));
    else if (TEXT_ATTRIBUTES.has(name.toLowerCase())) strings.push(value);
  }
  const text = line.replace(/<[^>]*>/g, ' ').replace(/@\w+(\.\w+)*/g, (match) => {
    code.push(match.slice(1));
    return ' ';
  });
  return { strings, text, code: code.join(' ') };
}

function codeParts(line, state, kind) {
  if (kind === 'markup' && isMarkupLine(line)) {
    const parts = markupParts(line);
    return { code: parts.code, strings: parts.strings, comments: [], markupText: parts.text };
  }
  return { ...lexCodeLine(line, state, kind === 'hash' ? 'hash' : 'c'), markupText: '' };
}

function addCodeLine(result, parts, lineNumber, isTest) {
  const stringSurfaces = isTest ? ['people-text', 'log-text', 'test-name'] : ['people-text', 'log-text'];
  parts.comments.forEach((text) => result.units.push({ line: lineNumber, text, surfaces: ['prose'] }));
  parts.strings.forEach((text) => {
    const isReference = IDENTIFIER_REFERENCE.test(text);
    result.units.push({ line: lineNumber, text, surfaces: stringSurfaces, isString: true, isReference });
    const firstName = text.split('.')[0];
    if (isReference && firstName.length > 1) result.identifiers.push({ name: firstName, line: lineNumber });
  });
  if (/[\p{L}]/u.test(parts.markupText)) result.units.push({ line: lineNumber, text: parts.markupText, surfaces: ['people-text'], isWholeText: true });
  for (const match of parts.code.matchAll(IDENTIFIER)) {
    const isMemberAccess = parts.code[match.index - 1] === '.';
    if (match[0].length > 1 && !isMemberAccess) result.identifiers.push({ name: match[0], line: lineNumber });
  }
}

function codeUnits(file, lines, wanted, kind) {
  const result = { units: [], identifiers: [] };
  const state = { inBlockComment: false };
  const isTest = isTestFile(file);
  lines.forEach((line, index) => {
    const parts = codeParts(line, state, kind);
    if (wanted(index + 1)) addCodeLine(result, parts, index + 1, isTest);
  });
  return result;
}

export function extract(file, text, addedLines) {
  const lines = text.split('\n');
  const wanted = (lineNumber) => addedLines === null || addedLines.has(lineNumber);
  const kind = kindOf(file);
  if (kind === 'prose') return { kind, units: proseUnits(lines, wanted), identifiers: [] };
  return { kind, ...codeUnits(file, lines, wanted, kind) };
}

export function commitUnits(message) {
  return message.split('\n').map((line, index) => ({ line: index + 1, text: maskInlineCode(line), surfaces: ['commit'] }));
}
