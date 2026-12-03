# mouth-soap-watch-your-language

A Claude Code plugin that enforces one domain language in a repository. A deterministic scanner
checks every added line and every new name against the glossary of the repository and a set of
writing rules, and hooks block a commit, a push and a pull request until the scanner reports zero
findings. `the-linguist`, an agent, analyzes the language, proposes new rules and makes every
wording fix.

There are no severity levels and no exceptions that a tool grants. An exception exists only as an
entry that a person writes: an allowed phrase or a translation in the glossary, or a dismissal in
`.mouth-soap/dismissed.yaml` (format: `schema/dismissed.schema.json`).

## The scanner counts, the linguist proposes and fixes

`scripts/scan.mjs` counts the rules with `check: list` or `check: measure` in `rules/writing.yaml`:
matches against its lists and the glossary's rejected words, retired words and translations, and
sentence and paragraph lengths from `scripts/measure.mjs`. Two runs on the same text report the
same findings. The scanner counts:

- added lines in prose, comments, strings and commit messages;
- new identifiers: a name in an added line that does not exist in the base version of the
  repository. An existing name that a change only uses is not counted, so a change never grows
  into a rename of the code it touches. A path scope counts every name, for a cleanup.

`the-linguist` copies the scanner's findings and adds proposals for every violation that no list
covers yet, each with the entry to add to `.mouth-soap/glossary.yaml`. A proposal does not block.
When a person adds the entry, the scanner counts it from then on. The lists only grow, and only
through a person.

## Contents

| Part | Path |
| --- | --- |
| The scanner | `scripts/scan.mjs`, `scripts/measure.mjs`, `scripts/lib/` |
| The agent, `mouth-soap-watch-your-language:the-linguist` | `agents/the-linguist.md` |
| The analysis, `/mouth-soap-watch-your-language:wording-review` | `skills/wording-review/SKILL.md` |
| The fix and cleanup, `/mouth-soap-watch-your-language:wording-fix` | `skills/wording-fix/SKILL.md` |
| The dictionary page, `/mouth-soap-watch-your-language:dictionary` | `skills/dictionary/SKILL.md`, `templates/dictionary.html`, `scripts/render-dictionary.mjs` |
| The hooks | `hooks/hooks.json`, `scripts/session-context.mjs`, `scripts/gate.mjs` |
| The writing rules, with rule IDs | `rules/writing.yaml` |
| The glossary and dismissal formats | `schema/` |
| An example glossary | `examples/bookshop/.mouth-soap/glossary.yaml` |
| Why text personifies software, with sources | `knowledge/why-text-personifies-software.md` |
| The YAML parser, `yaml` 2.9.1 (ISC license) | `vendor/` |
| The eval suite | `evals/` |
| The unit tests | `tests/`, `node --test tests/` |
| The release checklist | `release-check.sh --perf-repo <large repository> [--evals]` |
| The history replay | `scripts/replay.mjs --commits <n> --sheet <file.csv>` |

## Enforcement

The hooks are active in a repository that contains `.mouth-soap/glossary.yaml`, and in no other
repository.

| Hook | Effect |
| --- | --- |
| `SessionStart` | Adds the glossary and the list of rules to the context of each Claude session |
| `PreToolUse` | Runs the scanner on the staged changes before `git commit`, and on the branch and its commit messages before `git push` and `gh pr create`, and blocks the command when it reports findings. Blocks `git commit -a`. Blocks the command when the scanner cannot run |

With `enforcement: warn` in the glossary, the hook does not block. It shows the findings and appends
them to `.git/mouth-soap-warnings.jsonl`. Use warn mode in a new repository until the replay
numbers are acceptable. A scanner error blocks the command in both modes.

Before you enforce the gate in an existing repository, run `scripts/replay.mjs` in it. The script
scans each of the last commits as the gate scans a commit, counts the findings by rule and by file
type, and writes a sheet with one row for each finding and an empty verdict column.

The hooks run in Claude Code sessions only. A commit from an IDE or a terminal outside Claude Code
does not run them; the push from a Claude session then scans the whole branch. A user can also
disable the plugin or set `disableAllHooks` in a settings file. The scanner also runs on its own:
`node scripts/scan.mjs --staged`, for example in a git hook or in CI.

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
2. Run `/mouth-soap-watch-your-language:wording-review` with `staged`, `branch`, `messages`, a PR
   number, a path or a text in quotes, for the scanner's findings and the linguist's proposals.
3. Run `/mouth-soap-watch-your-language:wording-fix` with `staged`, `branch` or a path to let
   `the-linguist` fix the findings, or with `cleanup <path>` to rename the existing names of a path
   in one run.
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
reading only; any use requires written permission. The vendored `yaml` package keeps its own ISC
license in `vendor/node_modules/yaml/LICENSE`.
