import assert from 'node:assert/strict';
import { test } from 'node:test';
import { measureText } from '../scripts/measure.mjs';

function violations(text, options) {
  return measureText('file.md', text, null, options).violations.map((item) => `${item.rule} ${item.line} ${item.value}`);
}

test('measure_NumberedItemSentenceOver20Words_ReportsS1PerSentence', () => {
  const text = '1. Open the page. This numbered item has one sentence with exactly twenty one words in it so it breaks the numbered item limit of twenty.\n';
  assert.deepEqual(violations(text), ['S1 1 22']);
});

test('measure_UnorderedItemWith24Words_ReportsNothing', () => {
  const text = '- An unordered item with twenty-four words is measured against the sentence limit of twenty-five words, so this one passes by one word here.\n';
  assert.deepEqual(violations(text), []);
});

test('measure_ParagraphWith7Sentences_ReportsS11', () => {
  assert.deepEqual(violations('One. Two. Three. Four. Five. Six. Seven.\n'), ['S11 1 7']);
});

test('measure_HeadingsCodeBlocksTablesAndFrontMatter_AreNotMeasured', () => {
  const long = Array.from({ length: 40 }, () => 'word').join(' ');
  const text = `---\ntitle: ${long}\n---\n# ${long}\n\n\`\`\`\n${long}\n\`\`\`\n\n| ${long} |\n`;
  assert.deepEqual(violations(text), []);
});

test('measure_AbbreviationEg_DoesNotEndASentence', () => {
  const sentence = 'Select a tab, e.g. the first tab, and then read every value that the page lists for the selected connection in the panel.';
  const result = measureText('file.md', `${sentence}\n`, null).sentenceCount;
  assert.equal(result, 1);
});

test('measure_CommitMessage_EndsASentenceAtEachLine', () => {
  const message = 'Add the cart total\n\nThe second line is a separate sentence\n';
  assert.equal(measureText('commit', message, null, { lineEndsSentence: true }).sentenceCount, 2);
});
