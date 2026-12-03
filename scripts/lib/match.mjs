const WORD = /[\p{L}\p{N}]+(?:['’-][\p{L}\p{N}]+)*/gu;
const IDENTIFIER_PART = /[A-Z]+(?![a-z])|[A-Z]?[a-z]+|\d+/g;
const SUBJECT_SKIP = new Set([
  'not', 'never', 'also', 'only', 'always', 'still', 'then', 'again', 'just', 'now', 'which', 'that', 'who',
  'will', 'can', 'may', 'must', 'should', 'would', 'could', 'does', 'do', 'did',
  'automatically', 'immediately', 'first', 'often', 'sometimes', 'usually', 'is', 'are', 'was', 'were', 'be',
  'the', 'a', 'an', 'this', 'these', 'those', 'its', 'their', 'our', 'your', 'my', 'each', 'every', 'any', 'all',
]);
const IRREGULAR = {
  set: ['set', 'sets', 'setting'],
  shut: ['shut', 'shuts', 'shutting'],
  spin: ['spun', 'spins', 'spinning'],
  tear: ['tore', 'torn', 'tears', 'tearing'],
  find: ['found', 'finds', 'finding'],
  go: ['went', 'gone', 'goes', 'going'],
  know: ['knew', 'known', 'knows', 'knowing'],
  think: ['thought', 'thinks', 'thinking'],
  tell: ['told', 'tells', 'telling'],
  say: ['said', 'says', 'saying'],
  see: ['saw', 'seen', 'sees', 'seeing'],
  give: ['gave', 'given', 'gives', 'giving'],
  forget: ['forgot', 'forgotten', 'forgets', 'forgetting'],
  hold: ['held', 'holds', 'holding'],
  let: ['let', 'lets', 'letting'],
  lie: ['lied', 'lies', 'lying'],
  teach: ['taught', 'teaches', 'teaching'],
};

export function tokenize(text) {
  return [...text.matchAll(WORD)].map((match) => ({ word: match[0].toLowerCase(), start: match.index, end: match.index + match[0].length }));
}

export function identifierTokens(name) {
  return (name.match(IDENTIFIER_PART) ?? []).map((part) => part.toLowerCase());
}

export function phraseTokens(phrase) {
  return tokenize(phrase).map((token) => token.word);
}

function regularForms(base) {
  const stem = base.endsWith('e') ? base.slice(0, -1) : base;
  const consonantY = /[^aeiou]y$/.test(base);
  const third = consonantY ? `${base.slice(0, -1)}ies` : /(s|sh|ch|x|z|o)$/.test(base) ? `${base}es` : `${base}s`;
  const past = consonantY ? `${base.slice(0, -1)}ied` : `${stem}ed`;
  return [base, third, past, `${stem}ing`];
}

export function baseOfThirdPerson(verb) {
  if (verb.endsWith('ies')) return `${verb.slice(0, -3)}y`;
  if (/(ss|sh|ch|x|z)es$/.test(verb)) return verb.slice(0, -2);
  if (verb.endsWith('oes')) return verb.slice(0, -2);
  return verb.endsWith('s') ? verb.slice(0, -1) : verb;
}

export function verbPhraseForms(phrase, isThirdPerson) {
  const [first, ...rest] = phraseTokens(phrase);
  const base = isThirdPerson ? baseOfThirdPerson(first) : first;
  const forms = new Set([base, ...(IRREGULAR[base] ?? regularForms(base))]);
  return [...forms].map((form) => [form, ...rest]);
}

export function maskedPositions(tokens, allowedPhrases) {
  const masked = new Set();
  for (const phrase of allowedPhrases) {
    const words = phraseTokens(phrase);
    findSequence(tokens, words).forEach((index) => words.forEach((_, offset) => masked.add(index + offset)));
  }
  return masked;
}

export function findSequence(tokens, words) {
  const hits = [];
  if (words.length === 0) return hits;
  for (let index = 0; index + words.length <= tokens.length; index += 1) {
    if (words.every((word, offset) => tokens[index + offset].word === word)) hits.push(index);
  }
  return hits;
}

export function isMasked(masked, index, length) {
  for (let offset = 0; offset < length; offset += 1) if (masked.has(index + offset)) return true;
  return false;
}

const CLAUSE_BREAK = /[.,!?:;()[\]|]/;
const COORDINATORS = new Set(['and', 'or', 'but', 'then']);
const POSSESSIVES = new Set(['its', 'their', 'our', 'your', 'my', 'his', 'her']);

function clauseBreakBetween(text, left, right) {
  return CLAUSE_BREAK.test(text.slice(left.end, right.start));
}

const BE_FORMS = new Set(['is', 'are', 'was', 'were', 'be', 'been', 'being']);

function isPassiveParticiple(tokens, index) {
  const word = tokens[index].word;
  return BE_FORMS.has(tokens[index - 1]?.word ?? '') && !word.endsWith('ing');
}

const DETERMINERS = new Set(['the', 'a', 'an', 'this', 'that', 'these', 'those', 'each', 'every', 'any', 'no', 'some', 'all', 'both']);

export function isVerbUse(tokens, index) {
  const previous = tokens[index - 1]?.word ?? '';
  if (DETERMINERS.has(previous)) return false;
  const isPossessive = POSSESSIVES.has(previous) || previous.endsWith("'s") || previous.endsWith('’s');
  const isIngNoun = tokens[index].word.endsWith('ing') && !BE_FORMS.has(previous);
  return previous !== 'to' && !isPossessive && !isPassiveParticiple(tokens, index) && !isIngNoun;
}

export function subjectBefore(tokens, index, text) {
  for (let back = index - 1; back >= 0 && back >= index - 5; back -= 1) {
    if (clauseBreakBetween(text, tokens[back], tokens[back + 1])) return null;
    if (COORDINATORS.has(tokens[back].word)) return null;
    if (!SUBJECT_SKIP.has(tokens[back].word)) return tokens[back].word;
  }
  return null;
}

export function quotedPositions(tokens, text) {
  const spans = [...text.matchAll(/"[^"]*"|“[^”]*”/g)].map((match) => [match.index, match.index + match[0].length]);
  const positions = new Set();
  tokens.forEach((token, index) => {
    if (spans.some(([start, end]) => token.start > start && token.end < end)) positions.add(index);
  });
  return positions;
}

export function objectBeforeTo(tokens, index) {
  for (let ahead = index + 1; ahead < tokens.length && ahead <= index + 4; ahead += 1) {
    if (tokens[ahead].word === 'to') return tokens.slice(index + 1, ahead).map((token) => token.word);
  }
  return null;
}
