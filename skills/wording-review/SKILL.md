---
name: wording-review
description: >
  Reviews the wording and the domain language of the staged changes, a branch, a pull request, a
  path or a pasted text with the mouth-soap-watch-your-language:the-linguist agent, against the
  repository glossary (.mouth-soap/glossary.yaml) and the writing rules of this plugin. Use before
  a commit, a push or a pull request, and when the user asks to review wording, terms, naming,
  test names, the glossary or the domain language. Reports only.
---

# Wording review

1. Resolve `SCOPE` from the arguments: `$ARGUMENTS`.
   - `staged`: the staged changes.
   - `branch`: the current branch against the default branch of `origin`
     (`git symbolic-ref --short refs/remotes/origin/HEAD`, or `origin/main` when that read fails).
   - A number, or a GitHub pull request URL: a pull request.
   - A path that exists: a path.
   - Any other text, or text that the user pasted in the conversation: pasted text.
   - No argument and no pasted text: `staged` when `git diff --cached --quiet` exits 1, otherwise
     `branch`.
2. Resolve `RULES`: `${CLAUDE_PLUGIN_ROOT}/rules/writing.yaml`. Confirm that the file exists with
   Read.
3. Resolve `GLOSSARY`: the absolute path of `.mouth-soap/glossary.yaml` in the root of the current
   git repository (`git rev-parse --show-toplevel`), or in the current directory when it is not a
   git repository. When the file does not exist, `GLOSSARY` is `none`.
4. Delegate to the `mouth-soap-watch-your-language:the-linguist` agent. Give it `MODE: review`,
   `RULES`, `MEASURE: ${CLAUDE_PLUGIN_ROOT}/scripts/measure.mjs`, `GLOSSARY` and `SCOPE` as five
   labeled lines (`SCOPE: staged`, `SCOPE: branch origin/main`), and the pasted text in full when
   the scope is pasted text.
5. Your final reply is the report of the agent, copied character for character. Add no sentence
   before it or after it, and do not summarize, shorten or reword it. The rule IDs in brackets stay.
6. Do not edit files, post to GitHub, commit or push, also when the report lists replacements.
   The-linguist makes every wording fix: when the report has findings, run
   `/mouth-soap-watch-your-language:wording-fix` with the same scope. The commit or push stays
   blocked until a new review of the fixed changes reports `Findings: 0`.
