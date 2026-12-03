import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scan, scopeFor } from '../scripts/scan.mjs';
import { createRepository, git, rulesOf, writeFiles } from './helpers.mjs';

const GLOSSARY = `version: 1
contexts:
  agents:
    paths: [src/agents/**]
    audience: code
  display:
    paths: [src/display/**]
    audience: people
terms:
  - term: subject message
    kind: noun
    definition: One row in the subject_messages table.
    identifiers: [SubjectMessage, SubjectMessageRetention, SubjectMessageCleanup]
  - term: notification
    kind: noun
    definition: One row in the notifications table.
    rejected: [message, alert]
  - term: current list
    kind: noun
    definition: The list that the display page shows first.
    translations: { display: current }
`;

function stagedFindings(baseFiles, changedFiles) {
  const root = createRepository({ files: { '.mouth-soap/glossary.yaml': GLOSSARY, ...baseFiles } });
  writeFiles(root, changedFiles);
  git(root, 'add', '-A');
  return rulesOf(scan(root, scopeFor(root, { staged: true })));
}

test('glimt_RejectedWordInsideAGlossaryTermOrItsListedIdentifier_IsNotCounted', () => {
  const findings = stagedFindings({}, {
    'src/agents/retention.cs': 'public static class SubjectMessageCleanup { public int SubjectMessageRetention = 7; var subjectMessage = 1; var subjectMessagesSent = 2; }\n',
    'docs/retention.md': 'The hub deletes subject messages after 7 days.\n',
  });
  assert.deepEqual(findings.filter((item) => item.startsWith('T1')), []);
});

test('glimt_RejectedWordOutsideAGlossaryTerm_IsCounted', () => {
  const findings = stagedFindings({}, { 'src/agents/send.cs': 'public class Sender { var message = 1; }\n' });
  assert.ok(findings.includes('T1 message'), findings.join(', '));
});

test('glimt_InterpolatedExpressionInAString_IsNotScannedAsText', () => {
  const findings = stagedFindings(
    { 'src/agents/old.cs': 'public class Old { string Message; }\n' },
    {
      'src/agents/log.cs': 'logger.Log($"The send failed: {exception.Message}");\n',
      'src/agents/log.ts': 'console.log(`The send failed: ${error.message}`);\n',
    },
  );
  assert.deepEqual(findings.filter((item) => item.startsWith('T1')), []);
});

test('glimt_RazorEventHandlerAttributeWithAnExistingMethod_IsNotCounted', () => {
  const findings = stagedFindings(
    { 'src/display/Past.razor': '@code { void ToggleMessages() { } }\n' },
    { 'src/display/Panel.razor': '<button @onclick="ToggleMessages" class="btn btn-primary" title="Open the list">Open</button>\n' },
  );
  assert.deepEqual(findings, []);
});

test('glimt_StringThatIsANewIdentifier_IsCountedAsAnIdentifier', () => {
  const findings = stagedFindings({}, { 'src/agents/keys.cs': 'var key = "MessageRetention";\n' });
  assert.ok(findings.includes('T1 MessageRetention'), findings.join(', '));
});

test('glimt_TranslationForAPeopleContext_IsNotAppliedToIdentifiers', () => {
  const findings = stagedFindings({}, {
    'src/display/DisplayView.cs': 'public string CurrentListOf(int id) => "";\n',
    'src/display/Page.razor': '<p>Open the current list.</p>\n',
  });
  assert.ok(!findings.includes('T6 CurrentListOf'), findings.join(', '));
  assert.ok(findings.includes('T6 current list'), findings.join(', '));
});

test('glimt_PassiveParticiple_IsNotAComponentActing', () => {
  const findings = stagedFindings({}, { 'docs/api.md': 'Each tag is given by its ID, and the result is held in memory.\n' });
  assert.deepEqual(findings.filter((item) => item.startsWith('C1')), []);
});

test('glimt_ComponentWithAPersonVerb_IsStillCounted', () => {
  const findings = stagedFindings({}, { 'docs/api.md': 'The endpoint gives the tag to the caller.\n' });
  assert.ok(findings.includes('C1 gives'), findings.join(', '));
});

test('glimt_CssClassesInMarkup_AreNotText', () => {
  const findings = stagedFindings({}, { 'src/display/Card.razor': '<div class="btn btn-sm card-info" placeholder="Search the list">Text</div>\n' });
  assert.deepEqual(findings.filter((item) => item.startsWith('N4')), []);
});
