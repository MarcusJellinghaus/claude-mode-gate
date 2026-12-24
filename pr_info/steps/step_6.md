# Step 6: Subagents and headless guide

## LLM prompt

Read `pr_info/steps/summary.md` and this file, `pr_info/steps/step_6.md`. Implement step 6 only: move README's "Subagents" and "Headless runs and starting profiles" sections into `docs/guide/subagents-headless.md`, link it with `docs/design/subagents-headless.md`, and update every link to the old sections. Make exactly one commit once the project's checks pass.

## WHERE

- New: `docs/guide/subagents-headless.md`
- Modified: `README.md`, `docs/design/subagents-headless.md` ("Users:" line), `docs/guide/commands.md` and any other holder of `#subagents` or `#headless-runs-and-starting-profiles` in README.

## WHAT

`docs/guide/subagents-headless.md`, `# Subagents and headless runs`:

- **Subagent profiles**: the `mode-gate-profiles: a, b` marker as a three-line example, what a subagent gets (baseline, assigned profiles, the main session's deny and ask lists), when an Agent call is denied, the profile hint, `/gate-off` taking delegated copies back, and the privileged-agents note (link `../../.claude/README.md`).
- **`MODE_GATE_PROFILES`**: when it applies (first session start of a process, `--resume`, native mode after `/clear`), unknown names, one sentence that a repo's settings `env` cannot set it, linking [SECURITY.md's threat model](../../SECURITY.md#threat-model) for the full list of untrusted names (SECURITY.md holds the list; this guide only links to it, and step 8 corrects it there), and the `claude -p` example with its "not checked by a test" note.
- **Headless and CI runs**: what counts as headless (no `approver`), the mod's own asks become denies naming the helpful profiles, Claude Code's own asks stay asks.
- A last line links [the design](../design/subagents-headless.md).

`README.md`: delete both sections; add `- [Subagents and headless runs](docs/guide/subagents-headless.md): subagent profiles, MODE_GATE_PROFILES, CI.` to `## Documentation`; README links to the old anchors point to the guide.

`docs/design/subagents-headless.md`: `Users: see [Subagents and headless runs](../guide/subagents-headless.md).`

## HOW

Follow the summary's conventions.

## ALGORITHM

```text
write the guide from the two README sections, plain
delete the README sections; add the Documentation bullet
search for "#subagents" and "#headless-runs-and-starting-profiles"; update holders
add the "Users:" line to the design file
run the size check
```

## DATA

None.

## TESTS

- No test changes: no pinned example lives in these sections.
- Slow or integration tests: none.
