#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GLOSSARY_RELATIVE_PATH, PLUGIN_NAME, isEnforced, readHookInput, readRepository } from './lib/repo.mjs';

const RULES_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', 'rules', 'writing.yaml');
const CONTEXT_LIMIT = 9000;
const RULE_ENTRY = /^\s*-\s*id:\s*(\S+)\s*\n\s*name:\s*(.+)$/gm;

function ruleList() {
  const rules = readFileSync(RULES_PATH, 'utf8');
  return [...rules.matchAll(RULE_ENTRY)].map((match) => `${match[1]} ${match[2].trim()}`).join('; ');
}

function glossaryText(glossaryPath, room) {
  const text = readFileSync(glossaryPath, 'utf8');
  if (text.length <= room) return text;
  return `${text.slice(0, room)}\n[The glossary continues. Read ${GLOSSARY_RELATIVE_PATH} in full before you write a domain term.]`;
}

function main() {
  const input = readHookInput();
  const repository = readRepository(input.cwd ?? process.cwd());
  if (!isEnforced(repository)) return;
  const glossaryPath = join(repository.root, GLOSSARY_RELATIVE_PATH);
  const header = [
    `This repository enforces its domain language with the ${PLUGIN_NAME} plugin.`,
    `Every identifier, test name, string, log line, document, commit message and PR text that you write uses the terms of ${GLOSSARY_RELATIVE_PATH} and follows the writing rules in ${RULES_PATH}.`,
    `Rules: ${ruleList()}.`,
    `A git commit is blocked until /${PLUGIN_NAME}:wording-review staged reports "Findings: 0" for the staged changes. A git push and gh pr create are blocked until /${PLUGIN_NAME}:wording-review branch reports "Findings: 0" for the branch at HEAD.`,
    `The-linguist makes every wording fix. When a review reports findings, run /${PLUGIN_NAME}:wording-fix with the same scope; do not reword the findings in this session.`,
    `The glossary, ${GLOSSARY_RELATIVE_PATH}:`,
  ].join('\n');
  const context = `${header}\n${glossaryText(glossaryPath, CONTEXT_LIMIT - header.length)}`;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }));
}

main();
