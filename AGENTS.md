# AGENTS.md

## Project scope

Build the Xiaomi Vela JS trial version of Wrist Shop.

Project source-of-truth documents:

- docs/GAME_RULES.md
- docs/EDITION_RULES.md
- docs/TECH_DESIGN.md
- docs/TEST_CASES.md

Do not repeatedly summarize these documents.

## Context discipline

- Inspect filenames before reading file contents.
- Search for symbols before opening complete files.
- Read only relevant line ranges.
- Do not read dependency folders, generated files, build outputs, binary assets, source maps, or lockfiles unless required.
- Do not print complete long files after editing.
- Report changed filenames and concise summaries.
- Limit unknown command output to approximately 4000 bytes.
- For failures, inspect the first relevant error and its surrounding context.
- Do not repeat requirements already stored in project documentation.

## Development discipline

- Work on one milestone at a time.
- Make the smallest coherent change.
- Run targeted tests for changed modules first.
- Run the full test suite only after completing a milestone.
- Do not rewrite working modules without a demonstrated reason.
- Do not create duplicate implementations.
- Inspect the actual error before applying another fix.
- Preserve existing valid user code.

## Xiaomi Vela

- Treat the installed Vela SDK and current project template as the primary implementation reference.
- Use the veladev skill only for specific unresolved API questions.
- Do not retrieve broad Vela documentation when only one component or API is needed.
- Record SDK differences in README.md.

## Token-efficient commands

- Prefer RTK-wrapped commands when available.
- Avoid unrestricted recursive directory listings.
- Avoid printing complete Git diffs unless necessary.
- Exclude node_modules, build output and generated artifacts from searches.
- Use targeted tests before complete test suites.

## Reporting

At the end of each task, report only:

1. Files changed
2. Functionality completed
3. Tests executed and their results
4. Remaining blockers
5. Items requiring Vela simulator or real-device verification
