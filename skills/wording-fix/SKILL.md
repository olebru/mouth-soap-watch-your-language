---
name: wording-fix
description: >
  Fixes the wording findings of the staged changes, a branch, a path or a file with the
  mouth-soap-watch-your-language:the-linguist agent in fix mode, against the repository glossary
  (.mouth-soap/glossary.yaml) and the writing rules of this plugin. The-linguist makes every
  wording fix: use this skill when a wording review reports findings, when a commit or push is
  blocked by the wording gate, and when the user asks to fix, clean up or reword terms, names, test
  names, strings or docs.
---

# Wording fix

1. Resolve `SCOPE` from the arguments: `$ARGUMENTS`, with the same rules as the wording-review
   skill: `staged`, `branch`, a path that exists, or, with no argument, `staged` when
   `git diff --cached --quiet` exits 1 and `branch` otherwise. A pull request number or pasted text
   is not a fix scope: tell the user to check out the branch and run the skill with `branch`.
2. Resolve `RULES`: `${CLAUDE_PLUGIN_ROOT}/rules/writing.yaml`.
3. Resolve `GLOSSARY`: the absolute path of `.mouth-soap/glossary.yaml` in the root of the current
   git repository, or `none`.
4. Delegate to the `mouth-soap-watch-your-language:the-linguist` agent with five labeled lines:
   `MODE: fix`, `RULES`, `MEASURE: ${CLAUDE_PLUGIN_ROOT}/scripts/measure.mjs`, `GLOSSARY` and
   `SCOPE`. Add `FIX_PROPOSALS: yes` only when the user asks
   to fix the proposals too.
5. Your final reply is the fix report of the agent, copied character for character, with no
   sentence before or after it.
6. Do not reword any text yourself, also not a finding that the agent left unfixed. Do not stage,
   commit or push. A commit requires a new `/mouth-soap-watch-your-language:wording-review staged`
   after the changes are staged.
