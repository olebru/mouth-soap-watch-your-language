---
name: dictionary
description: >
  Renders the repository glossary (.mouth-soap/glossary.yaml) as a searchable dictionary page of the
  domain terms: definitions, identifiers in code, rejected words, translations between contexts,
  retired words and abbreviations. Publishes it as an artifact when an artifact tool is available,
  otherwise writes an HTML file. Use when the user asks to see, show, render, browse or share the
  glossary, the dictionary, the domain language or the ubiquitous language.
---

# Dictionary

1. Resolve `GLOSSARY`: `.mouth-soap/glossary.yaml` in the root of the current git repository
   (`git rev-parse --show-toplevel`), or in the current directory. When the file does not exist,
   tell the user that the repository has no glossary, and stop.
2. Resolve `TITLE`: the argument `$ARGUMENTS` when it is not empty, otherwise the name of the
   repository folder.
3. Run:

   ```sh
   node "${CLAUDE_PLUGIN_ROOT}/scripts/render-dictionary.mjs" --glossary "<GLOSSARY>" --title "<TITLE>" --out "$TMPDIR/mouth-soap-dictionary-<TITLE>.html"
   ```

   The script reads the YAML itself. Exit code 1 means that a term has no `term`, `kind` or
   `definition`: tell the user which terms, and stop. Do not edit the HTML file.
4. Show the page:
   - When a tool that publishes an HTML artifact is available (the Artifact tool on claude.ai, or
     `publish_files` from the claude-artifacts server in Claude Code), publish the HTML file as a
     private artifact titled `<TITLE> dictionary`, follow that tool's own guidance, and give the user
     the link.
   - Otherwise, on macOS run `open` on the HTML file, and give the user its absolute path.
5. Do not change the glossary. A term is changed in `.mouth-soap/glossary.yaml` only, by a person.
