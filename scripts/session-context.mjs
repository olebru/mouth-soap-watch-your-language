#!/usr/bin/env node
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GLOSSARY_RELATIVE_PATH, RULES_PATH } from './lib/config.mjs';
import { repositoryRoot } from './scan.mjs';

const PLUGIN_NAME = 'mouth-soap-watch-your-language';
const CONTEXT_LIMIT = 9000;
const RULE_ENTRY = /^\s*-\s*id:\s*(\S+)\s*\n\s*name:\s*(.+)\s*\n\s*check:\s*(\S+)/gm;

function ruleList() {
  const rules = readFileSync(RULES_PATH, 'utf8');
  return [...rules.matchAll(RULE_ENTRY)].map((match) => `${match[1]} ${match[2].trim()} (${match[3]})`).join('; ');
}

function glossaryText(glossaryPath, room) {
  const text = readFileSync(glossaryPath, 'utf8');
  if (text.length <= room) return text;
  return `${text.slice(0, room)}\n[The glossary continues. Read ${GLOSSARY_RELATIVE_PATH} in full before you write a domain term.]`;
}

function main() {
  const input = JSON.parse(readFileSync(0, 'utf8') || '{}');
  const root = repositoryRoot(input.cwd ?? process.cwd());
  const glossaryPath = join(root, GLOSSARY_RELATIVE_PATH);
  if (!existsSync(glossaryPath)) return;
  const header = [
    `This repository enforces its domain language with the ${PLUGIN_NAME} plugin.`,
    `Every identifier, test name, string, log line, document, commit message and PR text that you write uses the terms of ${GLOSSARY_RELATIVE_PATH} and follows the writing rules in ${RULES_PATH}.`,
    `Rules: ${ruleList()}.`,
    `A git commit is blocked until the scanner reports "Findings: 0" for the staged changes, and a git push and gh pr create until it reports "Findings: 0" for the branch. The scanner counts the list and measure rules on added lines and on new identifiers only.`,
    `The-linguist makes every wording fix. When the scanner blocks a command, run /${PLUGIN_NAME}:wording-fix with the scope that the block message states; do not reword the findings in this session.`,
    `The glossary, ${GLOSSARY_RELATIVE_PATH}:`,
  ].join('\n');
  const context = `${header}\n${glossaryText(glossaryPath, CONTEXT_LIMIT - header.length)}`;
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: context } }));
}

main();
