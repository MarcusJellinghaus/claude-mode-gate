# Step 5: Commands guide

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_5.md`. Implement step 5 only: move README's "Commands" and "Band" sections into `docs/guide/commands.md` with their pinned examples, point the docs-example test at the new file, and update every link and "copied in README.md" statement. Test first. Make exactly one commit once the project's checks pass.

## WHERE

- New: `docs/guide/commands.md`
- Modified: `tests/readme-examples.test.ts` (the `EXAMPLES` list), `README.md`, `docs/design/commands.md` ("Users:" line; "copied in README.md"), `docs/design/logging.md` ("copied in README.md" for `/gate-why`), and any holder of `#commands` or `#band` in README.

## WHAT

`docs/guide/commands.md`, `# Commands`: one short section per command, `/gate-on`, `/gate-off`, `/gate-status`, `/gate-check`, `/gate-why`, `/gate-explain`, `/gate-setup`, each with what it does and its example, then `## Band`.

- The seven pinned examples move here unchanged as unindented ` ```text ` blocks, including the baseline `/gate-status` example (`readme-gate-status.txt`). Use `###` headings per command rather than list items, so the blocks are not indented.
- `/gate-explain`'s ordered notes list stays (users read it to understand a result).
- `/gate-setup` links to the Setup section in README until step 7 moves it (`../../README.md#setup`).
- The band list stays plain; it links the exact rules in [the design's decision log](../design/logging.md#decision-log).
- A last line links [the design's commands](../design/commands.md).

`tests/readme-examples.test.ts`: the seven pairs become `["docs/guide/commands.md", …]`.

`README.md`: delete `## Commands` and `## Band`; add `- [Commands](docs/guide/commands.md): every /gate-* command and the band.` to `## Documentation`.

`docs/design/commands.md` and `docs/design/logging.md`: "copied in README.md" becomes "copied in docs/guide/commands.md"; `commands.md` gets `Users: see [Commands](../guide/commands.md).`

## HOW

Follow the summary's conventions. Keep every fact README states about the commands that no design file holds.

## ALGORITHM

```text
point the seven EXAMPLES pairs at docs/guide/commands.md -> the test fails
write docs/guide/commands.md with the examples verbatim -> the test passes
delete the README sections; add the Documentation bullet
update "#commands"/"#band" holders and the two "copied in README.md" statements
run the size check
```

## DATA

None.

## TESTS

- Changed: `tests/readme-examples.test.ts`.
- Slow or integration tests: none.
