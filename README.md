# mouth-soap-watch-your-language

A Claude Code plugin that enforces one domain language in a repository. It contains
`the-linguist`, an agent that reviews code and text against the glossary of the repository and a
set of writing rules and makes every wording fix, and hooks that block a commit, a push and a pull
request until the review reports zero findings.

There are no severity levels and no exceptions that the agent grants. An exception exists only as
an entry that a person writes: an allowed phrase or a translation in the glossary, or a dismissal in
`.mouth-soap/dismissed.yaml` (format: `schema/dismissed.schema.json`).

## Counted findings and proposals

A commit is blocked only by counted findings, and two reviews of the same text count the same
findings. A counted finding is a match against a list entry (`check: list` in `rules/writing.yaml`,
plus the `lists`, rejected words, retired words and translations of the glossary) or a measured
value over a limit (`check: measure`). Every other violation is a proposal: the report lists it
with the entry to add to `.mouth-soap/glossary.yaml`, and it does not block. When a person adds
the entry, every later review counts it. The lists only grow, and only through a person.

## Contents

| Part | Path |
| --- | --- |
| The agent, `mouth-soap-watch-your-language:the-linguist` | `agents/the-linguist.md` |
| The review, `/mouth-soap-watch-your-language:wording-review` | `skills/wording-review/SKILL.md` |
| The fix, `/mouth-soap-watch-your-language:wording-fix` | `skills/wording-fix/SKILL.md` |
| The dictionary page, `/mouth-soap-watch-your-language:dictionary` | `skills/dictionary/SKILL.md`, `templates/dictionary.html`, `scripts/render-dictionary.mjs` |
| The hooks | `hooks/hooks.json`, `scripts/session-context.mjs`, `scripts/gate.mjs`, `scripts/stamp.mjs` |
| The writing rules, with rule IDs | `rules/writing.yaml` |
| The glossary format | `schema/glossary.schema.json` |
| An example glossary | `examples/bookshop/.mouth-soap/glossary.yaml` |
| Why text personifies software, with sources | `knowledge/why-text-personifies-software.md` |
| The eval suite | `evals/` |

## Enforcement

The hooks are active in a repository that contains `.mouth-soap/glossary.yaml`, and in no other
repository.

| Hook | Effect |
| --- | --- |
| `SessionStart` | Adds the glossary and the list of rules to the context of each Claude session |
| `PreToolUse` | Blocks `git commit` until a review of exactly the staged changes reports `Findings: 0`. Blocks `git push` and `gh pr create` until a review of the branch at the current HEAD reports `Findings: 0`. Blocks `git commit -a`. Blocks any write to the pass records |
| `SubagentStop` | When `the-linguist` reports `Findings: 0` in a run that edited no file, writes a pass record to `.git/mouth-soap-pass-records/` for the staged changes or for the HEAD commit. A fix run never writes a pass record |

A pass record matches one exact state. A change to the staged content, or a new commit, requires a
new review.

The hooks run in Claude Code sessions only. A commit from an IDE or a terminal outside Claude Code
does not run them. A user can also disable the plugin or set `disableAllHooks` in a settings file.

## Install

```sh
claude plugin marketplace add olebru/mouth-soap-watch-your-language
claude plugin install mouth-soap-watch-your-language@olebru-plugins
```

To load a local copy for one session:

```sh
claude --plugin-dir ~/github/olebru/mouth-soap-watch-your-language
```

## Use

1. Add `.mouth-soap/glossary.yaml` to the repository. The format is in
   `schema/glossary.schema.json`.
2. Run `/mouth-soap-watch-your-language:wording-review` with `staged`, `branch`, a PR number, a
   path or a text in quotes.
3. Run `/mouth-soap-watch-your-language:wording-fix` with `staged`, `branch` or a path to let
   `the-linguist` fix the findings. Stage the changes and review again before a commit.
4. Run `/mouth-soap-watch-your-language:dictionary` to see the glossary as a page.

## Evals

```sh
claude plugin eval . --scaffold --no-publish
```

## Credit

The writing rules use concepts from ASD-STE100 Simplified Technical English, Issue 9, by the ASD
Simplified Technical English Maintenance Group:
[zenodo.org/records/23666006](https://zenodo.org/records/23666006). This plugin contains no text
from that standard, and it is not an ASD-STE100 checker. ASD-STE100 is a trademark of ASD.

## License

Copyright (c) 2026 Ole Idar Bruvik. All rights reserved. See `LICENSE`. The source is published for
reading only; any use requires written permission.
