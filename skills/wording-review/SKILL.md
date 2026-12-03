---
name: wording-review
description: >
  Analyzes the wording and the domain language of the staged changes, a branch, its commit
  messages, a pull request, a path or a pasted text: the scanner's counted findings against the
  repository glossary (.mouth-soap/glossary.yaml) and the writing rules, plus the proposals of the
  mouth-soap-watch-your-language:the-linguist agent for what no list covers yet. Use when the user
  asks to analyze or review wording, terms, naming, test names, the glossary or the domain
  language. Reports only.
---

# Wording review

1. Resolve `SCOPE` from the arguments: `$ARGUMENTS`.
   - `staged`: the staged changes.
   - `branch`: the current branch against the default branch of `origin`
     (`git symbolic-ref --short refs/remotes/origin/HEAD`, or `origin/main` when that read fails).
   - `messages`: only the commit messages of the current branch, against the same base.
   - A number, or a GitHub pull request URL: a pull request.
   - `path <path>`, or a path that exists: a path.
   - Any other text, or text that the user pasted in the conversation: pasted text.
   - No argument and no pasted text: `staged` when `git diff --cached --quiet` exits 1, otherwise
     `branch`.
2. Delegate to the `mouth-soap-watch-your-language:the-linguist` agent with these labeled lines:
   `MODE: review`, `RULES: ${CLAUDE_PLUGIN_ROOT}/rules/writing.yaml`,
   `SCAN: ${CLAUDE_PLUGIN_ROOT}/scripts/scan.mjs`, `GLOSSARY` (the absolute path of
   `.mouth-soap/glossary.yaml` in the repository root, or `none`) and `SCOPE`, and the pasted text
   in full when the scope is pasted text.
3. Your final reply is the report of the agent, copied character for character. Add no sentence
   before it or after it.
4. Do not edit files, post to GitHub, commit or push. The-linguist makes every wording fix: when the
   report has findings, run `/mouth-soap-watch-your-language:wording-fix` with the same scope.
