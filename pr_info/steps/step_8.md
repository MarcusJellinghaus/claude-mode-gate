# Step 8: SECURITY.md takes "What it can reach", the path guards and the known limits

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_8.md`. Implement step 8 only: move README's "What it can reach" (with the scripts list and its markers) into SECURITY.md, remove README's "Path guards" and "Known limits" copies after merging any fact SECURITY.md lacks, fix SECURITY.md's stale list of untrusted environment names, shrink SECURITY.md parts that repeat other user docs to links, and point the docs-example test at SECURITY.md. Test first. Make exactly one commit once the project's checks pass.

## WHERE

- Modified: `SECURITY.md`, `README.md`, `tests/readme-examples.test.ts` (`SCRIPTS_FILE`), `docs/design/protected-paths.md` and `docs/design/security-model.md` ("Users:" lines), and any holder of `README.md#what-it-can-reach`, `README.md#path-guards` or `README.md#known-limits` (for example `docs/guide/*.md`).

## WHAT

`SECURITY.md`:

- **Threat model**: the untrusted `env` list reads `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `MODE_GATE_MACHINE`, `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`, `COMPUTERNAME` and `HOSTNAME`. This is the only full copy of the list among the user docs; `docs/guide/subagents-headless.md` (step 6) links to it (`../../SECURITY.md#threat-model`) instead of repeating it.
- **New `## What it can reach`** after Threat model: README's section, with the `<!-- readme-scripts -->` block moved unchanged; "What stays unprotected" links `#known-limits` in this file.
- **Path guards**: keep the paragraph naming the covered tools and the closing paragraph (cannot verify, native and headless, no profile unlocks a protected path). Replace the exact `Denied:` and `Ask:` lists with a short summary, for example "Denied: the mod's config and log folder, Claude Code's `settings*.json` files, the installed copy of the mod and the shell profiles. Ask: the rest of any `.claude/` folder, the project's tooling, scripts and CI files, `.git/`, `.npmrc`, `~/.claude.json` and `.mode-gate.json`.", followed by a link to [the design's protected paths](docs/design/protected-paths.md), which holds the full lists. Add the README facts it lacks (a path outside the project asks "cannot verify" when there is no home folder, and a `HOME` set by the repo's settings is ignored). Drop "the README has a summary under Path guards".
- **The log limit**: the known limit "The log holds arguments and rules" keeps its full text (arguments and rules logged, masking of the obvious forms only, file contents, prompt and tool output never logged, readable by anyone who can read the home folder, the mod never deletes log files). `docs/guide/logging.md` keeps one sentence on what is never logged and links to it (step 4).
- **Native mode trade-off**: the link to `README.md#native-mode` points to `docs/guide/configuration.md#native-and-baseline-mode` (or whatever anchor step 7 gave that heading).
- **Known limits**: keep the heading `## Known limits` and its full list; drop "The README lists them in one line each under Known limits". Check each README known-limit bullet is present before deleting README's list.
- **Shrink repeats**: a SECURITY.md sentence that restates a guide in full becomes a link to that guide; security facts stay.
- Link [the design's security model](docs/design/security-model.md) where the intro already points to it.

`tests/readme-examples.test.ts`: `SCRIPTS_FILE = "SECURITY.md"`.

`README.md`: delete `## What it can reach`, `## Path guards` and `## Known limits`; add `- [Security](SECURITY.md): what the mod can reach, what it protects and its known limits.` to `## Documentation`.

`docs/design/protected-paths.md` and `docs/design/security-model.md`: `Users: see [SECURITY.md](../../SECURITY.md).`

## HOW

Follow the summary's conventions. Expected size of SECURITY.md after this step: about 2,700 words (estimated from today's text: about 2,450 words, plus about 400 for "What it can reach", minus about 150 for the path-guard lists turned into a summary and the dropped README pointers; not measured). If the size check still reports SECURITY.md over 3,000 words after shrinking repeats, write one line to `pr_info/.blocked.txt` with its word count and stop: splitting it needs the user's decision, since the issue makes SECURITY.md the home of the known limits.

## ALGORITHM

```text
set SCRIPTS_FILE to SECURITY.md -> the test fails
move "What it can reach" with the scripts block into SECURITY.md -> the test passes
merge missing README path-guard and known-limit facts; delete README's copies
fix the env list; turn full repeats into links; add the design links both ways
update holders of the old README anchors; run the size check
```

## DATA

None.

## TESTS

- Changed: `tests/readme-examples.test.ts`.
- Slow or integration tests: none.
