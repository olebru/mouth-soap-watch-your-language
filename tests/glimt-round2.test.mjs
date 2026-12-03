import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scan, scopeFor } from '../scripts/scan.mjs';
import { createRepository, git, rulesOf, temporaryFolder, writeFiles } from './helpers.mjs';

const GLOSSARY = `version: 1
terms:
  - term: notification
    kind: noun
    definition: One row in the notifications table.
    rejected: [message]
  - term: iMessage
    kind: noun
    definition: The Apple messaging service that the Messages agent reads.
    upstream: Apple
`;

function stagedFindings(baseFiles, changedFiles) {
  const root = createRepository({ files: { '.mouth-soap/glossary.yaml': GLOSSARY, ...baseFiles } });
  writeFiles(root, changedFiles);
  git(root, 'add', '-A');
  return rulesOf(scan(root, scopeFor(root, { staged: true })));
}

function scanText(text) {
  const root = temporaryFolder();
  return rulesOf(scan(root, scopeFor(root, { text: true }, () => text)));
}

test('glimt2_InterpolatedStringWithNestedQuotes_KeepsTheMemberAccessOutOfTheText', () => {
  const line = 'log($"{(subscribe ? "Subscribing to" : "Unsubscribing from")} channel {channelId} failed: {exception.Message}");\n';
  assert.deepEqual(stagedFindings({}, { 'src/agents/session.cs': line }).filter((item) => item.startsWith('T1')), []);
});

test('glimt2_ParticipleAfterADeterminer_IsAnAdjective', () => {
  assert.deepEqual(scanText('The query keeps only the items with one of the given tags.').filter((item) => item.includes('given')), []);
  assert.deepEqual(scanText('Strava returned an answer that is not the expected JSON.').filter((item) => item.includes('expected')), []);
});

test('glimt2_VerbAfterAComponentSubject_IsStillCounted', () => {
  assert.ok(scanText('The client expected a string.').includes('C1 expected'));
});

test('glimt2_MigrationsAndStyleSheets_AreNotScanned', () => {
  const findings = stagedFindings({}, {
    'src/Data/Migrations/20261203_AddMessage.cs': 'migrationBuilder.AddColumn<string>(name: "Message", table: "Items");\n',
    'src/db/migrations/0042_message.sql': 'ALTER TABLE items ADD COLUMN message text;\n',
    'src/web/site.css': '.message-panel { display: flex; }\n',
  });
  assert.deepEqual(findings, []);
});

test('glimt2_CamelCaseTermName_MasksItsIdentifierTokens', () => {
  const findings = stagedFindings({}, { 'src/agents/IMessageReader.cs': 'public class IMessageReader { }\nvar iMessageCount = 1;\n' });
  assert.deepEqual(findings.filter((item) => item.startsWith('T1')), []);
});
