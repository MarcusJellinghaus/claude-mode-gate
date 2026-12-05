# Step 3: Restructure the README around reach, allows and limits

See [summary.md](summary.md). One commit. Documentation only; step 2's `tests/readme-examples.test.ts` guards the examples, the script list, the metacharacter table and the release check, and must keep passing. No new test: there is no behaviour to drive.

## LLM prompt

> Read `pr_info/steps/summary.md` and this file (`pr_info/steps/step_3.md`). Check the precondition. Restructure `README.md` in the section order below, moving existing paragraphs mostly verbatim (the step-2 example blocks, script list and table move unchanged) and adding every item of the content checklist. Wording comes from `docs/design.md` and the code; never claim more than they say. Run `npm run test -- tests/readme-examples.test.ts`, `npm run docs:lint`, `npm run format`, then `npm run check`; commit with `git_commit` (explicit `paths`) and push with `git_push`.

## Precondition

`tests/readme-examples.test.ts` exists and passes, and `README.md` has the `readme-scripts` and `readme-metacharacters` marker pairs (step 2). If not, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

`README.md` only. Headings below are fixed (step 4 links to them).

## Section order and headings

1. `# claude-mode-gate`: tagline, status, version, permission modes; then `## Goals`
2. `## Install`
3. `## Setup`
4. `## What it can reach`
5. `## What it allows`
6. `## Commands`
7. `## Band`
8. `## Decision log`
9. `## Path guards`
10. `## Subagents`
11. `## Headless runs and starting profiles`
12. `## Redirect hints`
13. `## Known limits`

Keep the existing same-file links valid (`[Setup](#setup)`; markdownlint MD051 checks them). Link `SECURITY.md` as a file (no anchor) in this step: its sections arrive in step 4.

## HOW: move, then add

Move today's text mostly verbatim: "What the gate does with each call" goes into What it allows and Subagents; "Starting profiles" into Headless runs; Commands, Setup, Band, Decision log, Path guards and Redirect hints keep their text; What it can reach and What it allows keep their step-2 text. Example blocks stay unindented, at top level, and unchanged. Before committing, walk the old README line by line and confirm each fact is still present.

## Content checklist

Items marked _(step 2)_ are already written; keep them and only move them.

1. **Top.** Tagline unchanged (equal to `package.json`, `plugin.json` and `docs/design.md`'s repo description). Status: version 0, pre-release, the features of Drafts 01 to 15 implemented. Keep "Requires Claude Code 2.1.326 or newer." (`plugin.json` `engines`). The mod is built for the default permission modes; auto and bypass mode are out of scope. Goals as today.
2. **Install.** Add the marketplace from `MarcusJellinghaus/claude-mode-gate`, then install `mode-gate` from it: `/plugin marketplace add MarcusJellinghaus/claude-mode-gate`, then `/plugin install mode-gate@claude-mode-gate`.
3. **Setup** (today's text plus): not set up, every call keeps Claude Code's verdict except the protected-path denies, "cannot verify" path denies and an organisation `deny` ceiling; the band and the commands say so. Preview, `write [name]`, `add [name]` (numbered clones share one profile). Imported asks become the mod's own asks, so they turn into denies in headless and SDK runs. The remaining ask gaps. The metacharacter warning in `/gate-check`, `/gate-status` and the `.mode-gate.json` proposal warnings. The `MODE_GATE_CONFIG` caveat. `MODE_GATE_PROFILES=<profile>` for headless runs (mcp-coder, Jenkins), with a link to [Headless runs and starting profiles](#headless-runs-and-starting-profiles). `examples/config.json` as a further starting point.
4. **What it can reach** _(step 2)_. Add only item 4: _What stays unprotected_, one sentence pointing to [Known limits](#known-limits).
5. **What it allows** _(step 2)_. Merge in the facts of today's "What the gate does with each call" that are not about subagents (Bash asks unless an allow rule holds it, deny and ask over allow, the headless conversion naming profiles, the redirect hint, the version rule, the ceiling, not set up, gate failure), without repeating what step 2 already wrote.
6. **Commands.** The existing list (`/gate-on`, `/gate-off`, `/gate-status`, `/gate-check`, `/gate-why`, `/gate-explain`, `/gate-setup [write|add] [name]`) and the seven example blocks _(step 2)_. Add the `/gate-explain` text: it decides with a stand-in Claude Code verdict of `allow`; `--agent` and headless-converted results are approximations; raw-argument spacing is kept; the notes in the order of `plugin/hooks/explain.ts` (`notesOf`, `sourceNotes`): the approximation note (`--agent`, else the headless "approximation: a headless run turned the mod's ask into this deny"), the source notes (active-rule allow: "unless Claude Code denies, or asks from a setting, hook or plugin"; stand-in verdict: "unless Claude Code denies or asks" then "Claude Code's own verdict was assumed to be allow"; other non-deny results: "unless Claude Code denies"; ceiling and version notes), the version note, "an organisation's managed settings may still ask or deny" on every non-deny result, the config-invalid note, the not-set-up note. Copy note texts from `explain.ts`, do not paraphrase.
7. **Band:** the five texts and the ` (version check failed)` suffix (today's text).
8. **Decision log:** today's text: `mode-gate.log.jsonl` in `logDir`, window of the last 1000 verdicts, no arguments, nothing logged while not set up, and its limits (sessions sharing a folder can lose entries, the hook budget, a UNC `logDir`, `log: failing`).
9. **Path guards:** covered tools: native `Edit` and `Write`, the mcp-workspace write tools, and `github_issue_view` with `body_file`. A summary of the deny and ask tiers (today's two bullets), stating that the ask tier is not limited to `.npmrc`, `.github/workflows/**` and `.git/**`, with a pointer to `docs/design.md`, Protected paths, and to `SECURITY.md` for the full tiers. Keep today's "cannot verify", headless and not-set-up bullets.
10. **Subagents:** the `mode-gate-profiles: a, b` marker on the first line of the Agent prompt; an absent or empty marker means baseline only; an invalid assignment (not held, not delegable, unknown) denies the Agent call; the main session's deny and ask lists apply to every subagent; any call with an agent id is a subagent call, and engine forks and teammates carry one (documented, not observed: assumption row 21); a subagent's Bash call needs an active allow rule and a hook's allow does not help, so the npm scripts that Bash-using agents run belong in the baseline, not a project profile; the profile hints (today's text); `/gate-off` revokes delegated copies. Agents that rely on a frontmatter `PreToolUse` allow (this repo's privileged agents, for `git_commit`, `git_push`, `github_issue_edit`, `github_issue_set_status`) work only while no mod ask or deny rule matches their tools: no `*` rule, no server-wide `mcp__mcp-workspace` rule, no ask inherited from the main session's active profiles. Allow rules are harmless; a deny-only profile that stops them is intended. Link [.claude/README.md](.claude/README.md) for the repo's own mcp-coder dependency.
11. **Headless runs and starting profiles:** a call is headless when its `tool.check` event has no `approver` (`-p` runs, SDK hosts without a permission callback, background subagents, `$.tool.check` queries, MCP calls that go straight to their server); there the mod's own asks become denies naming the profiles that would help; Claude Code's own asks stay asks; SDK hosts that answer asks through a callback keep their prompts. `isInteractive` is read only for the commands. Today's "Starting profiles" text on `MODE_GATE_PROFILES`. A repo's project or local settings `env` is not trusted for any of `MODE_GATE_PROFILES`, `MODE_GATE_CONFIG`, `HOME`, `USERPROFILE`, `XDG_CONFIG_HOME`; set them in the shell or the user settings. Then the headless example, in this section, as an `sh` block (not `text`, so the step-2 fixture test does not look for it):

    ```sh
    MODE_GATE_PROFILES=git-write claude -p "commit the staged changes"
    ```

    Directly below it, this sentence marks it as manual: "This example is not checked by a test; run it by hand to try it."

12. **Redirect hints:** today's text.
13. **Known limits:** one line each, then "Details: [SECURITY.md](SECURITY.md)." Lines: sandbox (`dangerouslyDisableSandbox` covered by an allow rule, as in Claude Code); Bash deny and ask rules are substring matches, so wrapped or re-spelled forms fall back to an ask (a deny in subagents and headless runs) and a Bash deny is not a hard block; other write routes (PowerShell is a documented gap, NotebookEdit, other servers' file tools, hard links, a relocated Documents folder, `CLAUDE_CONFIG_DIR`, `CLAUDE_CODE_PLUGIN_CACHE_DIR`); path spellings (symlinks best effort, 8.3 names expanded, case aliases normalised, hard links and volume spellings not); an allowed Bash command is not path-guarded; relative paths of a tool rooted elsewhere; directory containment checks fixed entries only; the unprotected working tree (`plugin/hooks/`, `plugin/types/`, `plugin/tests/`, `plugin/.claude-plugin/`, `tests/`, root `.claude-plugin/`) and unrestricted `npm run test -- *` arguments; auto-memory asks only through the covered tools; the subagent deny is Bash-only and the mode is invisible to the tool hooks; `tool.call` is Bash-only and costs Bash its background move, live output and Code Mode wait; the git limits (`--amend`, `--no-verify`, `add -f`, `checkout -b x -f`, `--pathspec-from-file=`, `-e`, `all=True`); `issues` cannot restrict arguments (`reference_name`, `state: closed`); Claude Code asks from a tool's own check stay overridable, plus the `/gate-setup` ask gaps; `/gate-explain` approximations; the `docs/design.md` Known limits (other plugins and `$.state`, the `/clear` reset bound, a refused `claude -p "/gate-on x"` exits 0, the `session.start` `.catch` write, cached `logDir` and proposals); built for the default permission modes; the conditional limitations (rows 2, 10, 11, 18 as facts; row 9 the installed copy is protected only under `~/.claude/plugins/**`, which moves with `CLAUDE_CODE_PLUGIN_CACHE_DIR`, and a `--plugin-dir` mod is not protected; rows 20, 22, 26, 28 with their open part). Do not advise `Bash(dangerouslyDisableSandbox:true)`.

## Checks and commit

- `npm run test -- tests/readme-examples.test.ts` still passes; `npm run docs:lint` passes (MD051 for the new same-file links).
- `npm run format`, then `npm run check`. Re-run the test after `format`.
- `git_commit(message="docs(readme): restructure around reach, allows and limits", paths=["README.md"])`, then `git_push`.
