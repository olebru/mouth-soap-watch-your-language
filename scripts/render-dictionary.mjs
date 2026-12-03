#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { readYaml } from './lib/config.mjs';

const TEMPLATE_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'templates', 'dictionary.html');
const PLACEHOLDER = '__GLOSSARY_JSON__';
const REQUIRED_TERM_FIELDS = ['term', 'kind', 'definition'];
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PARAGRAPH_SEPARATOR = String.fromCharCode(0x2029);

function incompleteTerms(glossary) {
  return (glossary.terms ?? []).flatMap((entry, index) =>
    REQUIRED_TERM_FIELDS.filter((field) => typeof entry[field] !== 'string' || entry[field].length === 0).map(
      (field) => `terms[${index}] (${entry.term ?? 'no term'}): the field ${field} is empty or absent`,
    ),
  );
}

function scriptSafeJson(value) {
  return JSON.stringify(value).replace(/</g, '\\u003c').replaceAll(LINE_SEPARATOR, '\\u2028').replaceAll(PARAGRAPH_SEPARATOR, '\\u2029');
}

function readOptions() {
  const { values } = parseArgs({
    options: {
      glossary: { type: 'string' },
      title: { type: 'string' },
      out: { type: 'string' },
    },
  });
  const missing = ['glossary', 'title', 'out'].filter((name) => !values[name]);
  if (missing.length > 0) {
    process.stderr.write(`render-dictionary: missing --${missing.join(', --')}\n`);
    process.exit(2);
  }
  return values;
}

function main() {
  const options = readOptions();
  const glossary = readYaml(options.glossary);
  const errors = incompleteTerms(glossary);
  if (errors.length > 0) {
    process.stderr.write(`render-dictionary: the glossary has incomplete terms\n${errors.map((line) => `  ${line}\n`).join('')}`);
    process.exit(1);
  }
  const payload = { title: options.title, generated: new Date().toISOString().slice(0, 10), glossary };
  const html = readFileSync(TEMPLATE_PATH, 'utf8').split(PLACEHOLDER).join(scriptSafeJson(payload));
  const outPath = resolve(options.out);
  writeFileSync(outPath, html);
  process.stdout.write(`${outPath}\n`);
}

main();
