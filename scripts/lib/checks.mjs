import {
  findSequence,
  identifierTokens,
  isMasked,
  isVerbUse,
  maskedPositions,
  objectBeforeTo,
  phraseTokens,
  quotedPositions,
  subjectBefore,
  tokenize,
  verbPhraseForms,
} from './match.mjs';

const LIST_RULES = [
  { rule: 'C2', list: 'manner-adverbs' },
  { rule: 'M1', list: 'effect-words' },
  { rule: 'M2', list: 'passive-without-location', needsEnding: true },
  { rule: 'M3', list: 'difference-words' },
  { rule: 'S5', list: 'phrasal-verbs', isVerb: true },
  { rule: 'S8', list: 'vague-quantifiers' },
  { rule: 'S9', list: 'fillers-and-hedges' },
  { rule: 'S10', list: 'idioms-and-metaphors' },
  { rule: 'N4', list: 'unlisted-abbreviations' },
];
const SENTENCE_ENDING = /^\s*([.,;:!?)]|$)/;
const PROSE_IDENTIFIER = /\b[A-Za-z][a-z0-9]*(?:[A-Z][A-Za-z0-9]*|_[A-Za-z0-9]+)+\b/g;
const QUOTED = /"([^"]+)"|“([^”]+)”/g;

function withPlural(words) {
  if (words.length === 0) return [words];
  const last = words.at(-1);
  return [words, [...words.slice(0, -1), last.endsWith('s') ? last : `${last}s`]];
}

export function compile(config) {
  const lists = LIST_RULES.map((spec) => ({
    ...spec,
    entries: (config.lists[spec.list] ?? [])
      .filter((entry) => spec.rule !== 'N4' || !config.abbreviations.has(entry.phrase.toLowerCase()))
      .flatMap((entry) => {
        const variants = spec.isVerb ? verbPhraseForms(entry.phrase, false) : [phraseTokens(entry.phrase)];
        return variants.map((words) => ({ ...entry, words }));
      }),
  }));
  const rejectedVerbs = Object.entries(config.rejectedVerbs).flatMap(([verb, replacement]) =>
    verbPhraseForms(verb, true).map((words) => ({ phrase: verb, words, replacement: String(replacement) })),
  );
  const objectVerbs = (config.lists['person-verbs-with-component-object'] ?? []).flatMap((entry) =>
    verbPhraseForms(entry.phrase, false).map((words) => ({ phrase: entry.phrase, words })),
  );
  const glossary = config.glossaryEntries.flatMap((entry) => withPlural(phraseTokens(entry.phrase)).map((words) => ({ ...entry, words })));
  const roleSuffixes = new Set((config.lists['role-suffixes'] ?? []).map((entry) => entry.phrase.toLowerCase()));
  const vagueOutcomes = (config.lists['vague-test-outcomes'] ?? []).map((entry) => ({ phrase: entry.phrase, words: identifierTokens(entry.phrase) }));
  const failureTexts = new Set((config.lists['generic-failure-texts'] ?? []).map((entry) => entry.phrase.toLowerCase()));
  const termPhrases = config.terms.flatMap((term) => {
    const spellings = [phraseTokens(term.term), identifierTokens(term.term.replace(/\s+/g, '_'))];
    const unique = spellings.filter((words, index) => spellings.findIndex((other) => other.join(' ') === words.join(' ')) === index);
    return unique.flatMap((words) => withPlural(words)).map((words) => ({ words, contexts: term.contexts }));
  });
  const listedIdentifiers = new Set(config.terms.flatMap((term) => term.identifiers));
  const peopleContexts = new Set(Object.entries(config.contexts).filter(([, value]) => value?.audience === 'people').map(([name]) => name));
  return { config, lists, rejectedVerbs, objectVerbs, glossary, roleSuffixes, vagueOutcomes, failureTexts, termPhrases, listedIdentifiers, peopleContexts };
}

const TERM_MASKED_RULES = new Set(['T1', 'T3']);

function termPositions(compiled, tokens, fileContexts) {
  const positions = new Set();
  compiled.termPhrases
    .filter((phrase) => inContext(phrase, fileContexts))
    .forEach((phrase) => findSequence(tokens, phrase.words).forEach((index) => phrase.words.forEach((_, offset) => positions.add(index + offset))));
  return positions;
}

function withTermMask(masked, termMask) {
  return new Set([...masked, ...termMask]);
}

function applies(config, rule, surfaces) {
  const ruleSurfaces = config.ruleSurfaces[rule];
  return ruleSurfaces !== undefined && surfaces.some((surface) => ruleSurfaces.has(surface));
}

function inContext(entry, fileContexts) {
  return entry.contexts.length === 0 || entry.contexts.some((context) => fileContexts.has(context));
}

function finding(rule, unit, tokens, index, length, details) {
  const text = unit.text.slice(tokens[index].start, tokens[index + length - 1].end);
  return { rule, line: unit.line, text, ...details };
}

function sequenceFindings(unit, tokens, masked, entries, rule, extraCheck) {
  return entries.flatMap((entry) =>
    findSequence(tokens, entry.words)
      .filter((index) => !isMasked(masked, index, entry.words.length))
      .filter((index) => !extraCheck || extraCheck(index, entry))
      .map((index) => finding(rule, unit, tokens, index, entry.words.length, { replacement: entry.replacement, source: entry.source ?? `list entry "${entry.phrase}"` })),
  );
}

function glossaryFindings(compiled, unit, tokens, masked, fileContexts) {
  const entries = compiled.glossary.filter((entry) => inContext(entry, fileContexts) && applies(compiled.config, entry.rule, unit.surfaces));
  const termMasked = withTermMask(masked, termPositions(compiled, tokens, fileContexts));
  return ['T1', 'T3', 'T6'].flatMap((rule) =>
    sequenceFindings(unit, tokens, TERM_MASKED_RULES.has(rule) ? termMasked : masked, entries.filter((entry) => entry.rule === rule), rule),
  );
}

function listFindings(compiled, unit, tokens, masked) {
  return compiled.lists
    .filter((spec) => applies(compiled.config, spec.rule, unit.surfaces))
    .flatMap((spec) => {
      const ending = spec.needsEnding ? (index, entry) => SENTENCE_ENDING.test(unit.text.slice(tokens[index + entry.words.length - 1].end)) : null;
      return sequenceFindings(unit, tokens, masked, spec.entries, spec.rule, ending);
    });
}

function personFindings(compiled, unit, tokens, masked) {
  if (!applies(compiled.config, 'C1', unit.surfaces)) return [];
  const persons = compiled.config.persons;
  const subjectIsComponent = (index) => {
    if (!isVerbUse(tokens, index)) return false;
    const subject = subjectBefore(tokens, index, unit.text);
    return subject !== null && !persons.has(subject);
  };
  const objectIsComponent = (index, entry) => {
    const object = objectBeforeTo(tokens, index + entry.words.length - 1);
    return object !== null && object.length > 0 && !object.some((word) => persons.has(word));
  };
  return [
    ...sequenceFindings(unit, tokens, masked, compiled.rejectedVerbs, 'C1', subjectIsComponent),
    ...sequenceFindings(unit, tokens, masked, compiled.objectVerbs, 'C1', objectIsComponent).map((item) => ({ ...item, replacement: 'the mechanism: the header, the status or the call' })),
  ];
}

function quotedTexts(unit) {
  if (unit.isString || unit.isWholeText) return [unit.text.trim()];
  return [...unit.text.matchAll(QUOTED)].map((match) => match[1] ?? match[2]);
}

function failureTextFindings(compiled, unit) {
  if (unit.isReference || !applies(compiled.config, 'P1', [...unit.surfaces, 'people-text'])) return [];
  return quotedTexts(unit)
    .filter((text) => compiled.failureTexts.has(text.toLowerCase().replace(/[\s.!?]+$/, '').trim()))
    .map((text) => ({ rule: 'P1', line: unit.line, text, replacement: 'what failed, what did not change, and what the reader does next', source: 'list generic-failure-texts' }));
}

export function checkUnit(compiled, unit, fileContexts) {
  const tokens = tokenize(unit.text);
  const masked = maskedPositions(tokens, compiled.config.allowed);
  if (!unit.isString) quotedPositions(tokens, unit.text).forEach((index) => masked.add(index));
  const proseIdentifiers = [...unit.text.matchAll(PROSE_IDENTIFIER)].map((match) => ({ name: match[0], line: unit.line }));
  return [
    ...glossaryFindings(compiled, unit, tokens, masked, fileContexts),
    ...listFindings(compiled, unit, tokens, masked),
    ...personFindings(compiled, unit, tokens, masked),
    ...failureTextFindings(compiled, unit),
    ...proseIdentifiers.flatMap((identifier) => checkIdentifier(compiled, identifier, fileContexts, false)).map((item) => ({ ...item, isCodeIdentifier: true })),
  ];
}

function identifierFinding(rule, identifier, details) {
  return { rule, line: identifier.line, text: identifier.name, ...details };
}

export function checkIdentifier(compiled, identifier, fileContexts, isTestName) {
  const tokens = identifierTokens(identifier.name).map((word) => ({ word }));
  const words = tokens.map((token) => token.word);
  const termMask = termPositions(compiled, tokens, fileContexts);
  const isListed = compiled.listedIdentifiers.has(identifier.name);
  const appliesToIdentifier = (entry) => entry.rule !== 'T6' || entry.contexts.some((context) => !compiled.peopleContexts.has(context));
  const findings = compiled.glossary
    .filter((entry) => !isListed && inContext(entry, fileContexts) && compiled.config.ruleSurfaces[entry.rule]?.has('identifier') && appliesToIdentifier(entry))
    .filter((entry) => findSequence(tokens, entry.words).some((index) => !TERM_MASKED_RULES.has(entry.rule) || !isMasked(termMask, index, entry.words.length)))
    .map((entry) => identifierFinding(entry.rule, identifier, { replacement: entry.replacement, source: entry.source }));
  const abbreviations = compiled.lists.find((spec) => spec.rule === 'N4').entries;
  abbreviations
    .filter((entry) => words.includes(entry.words[0]))
    .forEach((entry) => findings.push(identifierFinding('N4', identifier, { replacement: 'the full word', source: `list entry "${entry.phrase}"` })));
  if (compiled.roleSuffixes.has(words.at(-1))) {
    findings.push(identifierFinding('N6', identifier, { replacement: 'a name made of glossary terms', source: `list entry "${words.at(-1)}"` }));
  }
  const looksLikeTest = isTestName || words.includes('should');
  if (looksLikeTest) {
    compiled.vagueOutcomes
      .filter((entry) => findSequence(tokens, entry.words).length > 0)
      .forEach((entry) => findings.push(identifierFinding('N5', identifier, { replacement: 'the subject and the asserted value, status, row or exception', source: `list entry "${entry.phrase}"` })));
  }
  return findings;
}
