import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import YAML from '../../vendor/node_modules/yaml/dist/index.js';

export const PLUGIN_ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const RULES_PATH = join(PLUGIN_ROOT, 'rules', 'writing.yaml');
export const GLOSSARY_RELATIVE_PATH = join('.mouth-soap', 'glossary.yaml');
export const DISMISSED_RELATIVE_PATH = join('.mouth-soap', 'dismissed.yaml');

const DEFAULT_PERSONS = [
  'user', 'person', 'people', 'you', 'we', 'i', 'they', 'he', 'she', 'us', 'them', 'me', 'him', 'her',
  'developer', 'reviewer', 'author', 'admin', 'administrator', 'owner', 'customer', 'operator',
  'maintainer', 'team', 'member', 'human', 'someone', 'anyone', 'everyone', 'nobody', 'reader', 'writer',
];

export function readYaml(path) {
  return YAML.parse(readFileSync(path, 'utf8')) ?? {};
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function normalizeEntry(entry) {
  if (typeof entry === 'string') return { phrase: entry, replacement: null };
  const [phrase, replacement] = Object.entries(entry)[0];
  return { phrase, replacement: String(replacement) };
}

function mergeLists(ruleLists, glossaryLists) {
  const names = new Set([...Object.keys(ruleLists ?? {}), ...Object.keys(glossaryLists ?? {})]);
  return Object.fromEntries(
    [...names].map((name) => [name, [...asArray(ruleLists?.[name]), ...asArray(glossaryLists?.[name])].map(normalizeEntry)]),
  );
}

function plural(word) {
  if (word.endsWith('y')) return `${word.slice(0, -1)}ies`;
  return word.endsWith('s') ? word : `${word}s`;
}

function termEntries(glossary) {
  return asArray(glossary.terms).flatMap((term) => {
    const contexts = asArray(term.contexts);
    const rejected = asArray(term.rejected).map((word) => ({ rule: 'T1', phrase: word, replacement: term.term, contexts, source: `glossary term "${term.term}" rejects "${word}"` }));
    const translations = Object.entries(term.translations ?? {}).map(([context, word]) => ({
      rule: 'T6',
      phrase: term.term,
      replacement: word,
      contexts: [context],
      source: `glossary term "${term.term}" is "${word}" in context ${context}`,
    }));
    return [...rejected, ...translations];
  });
}

function retiredEntries(glossary) {
  return asArray(glossary.retired).map((item) => ({
    rule: 'T3',
    phrase: item.word,
    replacement: item.replacement,
    contexts: asArray(item.contexts),
    source: `glossary retired "${item.word}" on ${item.since}`,
  }));
}

function personWords(glossary) {
  const roles = asArray(glossary.terms).filter((term) => term.kind === 'role').map((term) => term.term.toLowerCase());
  return new Set([...DEFAULT_PERSONS, ...roles].flatMap((word) => [word, plural(word)]));
}

export function loadConfiguration(root, rulesPath = RULES_PATH) {
  const rules = readYaml(rulesPath);
  const glossaryPath = join(root, GLOSSARY_RELATIVE_PATH);
  const hasGlossary = existsSync(glossaryPath);
  const glossary = hasGlossary ? readYaml(glossaryPath) : {};
  const dismissedPath = join(root, DISMISSED_RELATIVE_PATH);
  const dismissed = existsSync(dismissedPath) ? asArray(readYaml(dismissedPath).dismissed) : [];
  return {
    ruleSurfaces: Object.fromEntries(asArray(rules.rules).map((rule) => [rule.id, new Set(asArray(rule.surfaces))])),
    ruleRequire: Object.fromEntries(asArray(rules.rules).map((rule) => [rule.id, String(rule.require ?? '')])),
    hasGlossary,
    glossaryPath,
    enforcement: glossary.enforcement === 'warn' ? 'warn' : 'block',
    contexts: glossary.contexts ?? {},
    ignore: asArray(glossary.ignore),
    lists: mergeLists(rules.lists, glossary.lists),
    rejectedVerbs: { ...(rules.verbs?.rejected ?? {}), ...(glossary.verbs?.rejected ?? {}) },
    allowed: [...asArray(rules.verbs?.['allowed-terms']), ...asArray(glossary.allowed).map((item) => item.phrase)],
    abbreviations: new Set(Object.keys(glossary.abbreviations ?? {}).map((key) => key.toLowerCase())),
    glossaryEntries: [...termEntries(glossary), ...retiredEntries(glossary)],
    terms: asArray(glossary.terms).map((term) => ({ term: String(term.term), contexts: asArray(term.contexts), identifiers: asArray(term.identifiers).map(String) })),
    persons: personWords(glossary),
    dismissed,
  };
}
