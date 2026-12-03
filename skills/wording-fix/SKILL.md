---
name: wording-fix
description: >
  Fixes the wording findings of the staged changes, a branch or a path with the
  mouth-soap-watch-your-language:the-linguist agent in fix mode, and cleans up the existing names of
  a path with "cleanup <path>". The-linguist makes every wording fix: use this skill when the
  wording gate blocks a commit or a push, when a wording review reports findings, and when the user
  asks to fix, clean up or rename terms, names, test names, strings or docs.
---

# Wording fix

1. Resolve `SCOPE` from the arguments: `$ARGUMENTS`.
   - `staged`, `branch` or `path <path>`, as in the wording-review skill.
   - `cleanup <path>`: rename the existing names under the path, with a rename plan, in one run.
   - No argument: `staged` when `git diff --cached --quiet` exits 1, otherwise `branch`.
   - A pull request number or pasted text is not a fix scope: tell the user to run `git checkout` for the branch
     and run the skill with `branch`.
2. Delegate to the `mouth-soap-watch-your-language:the-linguist` agent with these labeled lines:
   `MODE: fix`, `RULES: ${CLAUDE_PLUGIN_ROOT}/rules/writing.yaml`,
   `SCAN: ${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs`, `GLOSSARY` and `SCOPE`. Add
   `FIX_PROPOSALS: yes` only when the user asks to fix the proposals too.
3. Your final reply is the fix report of the agent, copied character for character, with no
   sentence before or after it.
4. Do not reword any text yourself, also not a finding that the agent left for a person. Do not
   stage, commit or push, except this: when the report lists a corrected commit message under
   `Commit messages`, apply that message character for character with `git commit --amend -m` for
   the last commit, after the user approves the commit. The commit gate runs the scanner.
