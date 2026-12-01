# Step 2: `examples/config.json` (one commit)

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_2.md`) for issue #11. Step 1 (the built-in `git-write`) is already committed. Follow `.claude/CLAUDE.md`: TDD (write `tests/example-config.test.ts` first and see it fail on the missing file), MCP tools for every file and git operation, then `npm run format`, `npm run check`, and `git_commit` with explicit `paths`. Do not edit `pr_info/TASK_TRACKER.md`. Make exactly one commit, `feat(examples): add the example config with the issues profile`.

## Precondition

`/gate-check` case (b) must report `Warnings: none` with the file contents below. Those contents are fixed by the issue. If a warning remains that only a change to that fixed content would remove, write one line naming the warning to `pr_info/.blocked.txt` and stop.

## WHERE

- `tests/example-config.test.ts` (new)
- `examples/config.json` (new)
- `docs/design.md`, `docs/architecture/architecture.md` and `CHANGELOG.md`

## WHAT

### `examples/config.json`

```json
{
  "$schema": "https://raw.githubusercontent.com/MarcusJellinghaus/claude-mode-gate/main/mode-gate.schema.json",
  "baseline": {
    "allow": [
      "mcp__mcp-workspace__read_file",
      "mcp__mcp-workspace__list_directory",
      "mcp__mcp-workspace__search_files",
      "mcp__mcp-workspace__read_reference_file",
      "mcp__mcp-workspace__list_reference_directory",
      "mcp__mcp-workspace__search_reference_files",
      "mcp__mcp-workspace__get_reference_projects",
      "mcp__mcp-workspace__git",
      "mcp__mcp-workspace__github_issue_list",
      "mcp__mcp-workspace__github_issue_view",
      "mcp__mcp-workspace__github_pr_view",
      "mcp__mcp-workspace__github_search",
      "mcp__mcp-workspace__check_branch_status",
      "mcp__mcp-workspace__check_file_size",
      "mcp__mcp-workspace__get_base_branch",
      "mcp__mcp-workspace__edit_file",
      "mcp__mcp-workspace__save_file",
      "mcp__mcp-workspace__append_file",
      "mcp__mcp-workspace__move_file",
      "mcp__mcp-workspace__delete_this_file",
      "mcp__mcp-workspace__delete_directory",
      "Skill",
      "Agent",
      "WebFetch",
      "WebSearch",
      "Bash(npm run check)",
      "Bash(npm run typecheck)",
      "Bash(npm run types:lay)",
      "Bash(npm run lint:fast)",
      "Bash(npm run lint)",
      "Bash(npm run format)",
      "Bash(npm run format:check)",
      "Bash(npm run test)",
      "Bash(npm run test:coverage)",
      "Bash(npm run arch)",
      "Bash(npm run deadcode)",
      "Bash(npm run docs:lint)",
      "Bash(npm run check:manifests)",
      "Bash(npm run check:catch)",
      "Bash(npm run check:pins)",
      "Bash(npm run check:docs)",
      "Bash(npm run plugin:validate)",
      "Bash(npm run plugin:test)",
      "Bash(npm run audit)",
      "Bash(npm run test -- *)"
    ]
  },
  "profiles": {
    "issues": {
      "description": "Write GitHub issues, pull requests and reviews with mcp-workspace",
      "delegable": true,
      "allow": [
        "mcp__mcp-workspace__github_issue_create",
        "mcp__mcp-workspace__github_issue_edit",
        "mcp__mcp-workspace__github_issue_comment",
        "mcp__mcp-workspace__github_pr_create",
        "mcp__mcp-workspace__github_subissue_add",
        "mcp__mcp-workspace__github_subissue_remove",
        "mcp__mcp-workspace__github_review_comment_reply",
        "mcp__mcp-workspace__github_review_thread_resolve",
        "mcp__mcp-workspace__github_label_list",
        "mcp__mcp-workspace__github_subissue_list"
      ]
    },
    "git-write": {
      "description": "Commit and push with git and the mcp-workspace git tools",
      "delegable": true,
      "allow": [
        "Bash(git add *)",
        "Bash(git commit -m *)",
        "Bash(git checkout -b *)",
        "Bash(git push)",
        "mcp__mcp-workspace__git_branch",
        "mcp__mcp-workspace__git_commit",
        "mcp__mcp-workspace__git_push"
      ]
    }
  }
}
```

The tool names were checked against the `mcp-workspace` reference project (`src/mcp_workspace/toolset/`). No rule appears in both the baseline and a profile.

### `tests/example-config.test.ts` (new)

Imports:

- `readFileSync` from `node:fs`; `decide` from `policy`; `loadConfig` from `config`; `checkReport` from `commands`; `builtinProfiles`;
- `fakeDeps` and `USER_CONFIG` from `./config-fixtures`;
- from `./fixtures/policy/builders`: `ALLOW`, `ASK`, `CLAUDE_DENY`, `CLAUDE_DENY_DECISION`, `NO_MATCH`, `bash`, `call`, `input`, `ruleDecision`.

```ts
const EXAMPLE = readFileSync("examples/config.json", "utf8");
const WS = "mcp__mcp-workspace__";

// The real built-ins; overriding env replaces it whole, so MODE_GATE_CONFIG stays.
const load = (file: string, env: Record<string, string> = {}) =>
  loadConfig(
    fakeDeps(
      { [USER_CONFIG]: file },
      { builtins: builtinProfiles, env: { MODE_GATE_CONFIG: USER_CONFIG, ...env } },
    ),
  );

const loaded = await load(EXAMPLE, { MODE_GATE_PROFILES: "issues,git-write" });
if (!loaded.ok) throw new Error("examples/config.json failed to load");
const { baseline, profiles } = loaded.config;
const issues = profiles["issues"]; // throw if undefined (noUncheckedIndexedAccess)
const gitWrite = profiles["git-write"]; // same
```

The file uses top-level `await` (the target is ES2022 and the module is ESNext). If typecheck or vitest rejects that, load in `beforeAll` instead.

## HOW: tests

1. **`/gate-check`.**
   - Case (a): `checkReport(await load("{}"))` returns `{ text: "Config: /home/u/mode-gate.json (valid)\nWarnings: none", exitCode: 0 }`, built with `USER_CONFIG`.
   - Case (b): `checkReport(loaded)` returns the same, and `loaded.startProfiles` equals `["issues", "git-write"]`.
2. **Pinned lists.**
   - `issues.allow.map((r) => r.raw)` equals the ten names in the order above. `issues.delegable` is `true`, and `ask` and `deny` are empty.
   - `gitWrite.allow.map((r) => r.raw)` equals `[...builtinProfiles["git-write"].allow, WS + "git_branch", WS + "git_commit", WS + "git_push"]`, and `gitWrite.delegable` is `true`.
3. **`issues` rows** (`ISSUES_TOOLS` is the pinned list of names):
   - `it.each(ISSUES_TOOLS)`, Claude Code `ASK`:
     - with `[baseline, issues]` the result is `ruleDecision("allow", tool, "issues")`;
     - with `[baseline]` it is `NO_MATCH`.
   - `github_issue_set_status` with `[baseline, issues]` under `ASK` gives `NO_MATCH`.
   - `github_issue_view` with `[baseline]` under `ASK` gives `ruleDecision("allow", WS + "github_issue_view", "baseline")`.
   - `github_issue_create` with `[baseline, issues]` under `CLAUDE_DENY` gives `CLAUDE_DENY_DECISION`.
4. **Example `git-write` rows** (`[baseline, gitWrite]`, Claude Code `ASK`):
   - `git_branch`, `git_commit` and `git_push` give `ruleDecision("allow", WS + name, "git-write")`;
   - `git_push_force` and `git_branch_delete` give `NO_MATCH`.
5. **Subagent rows** (call `{ ...bash("git push"), agentId: "a1" }`, Claude Code `ALLOW`, `git-write` active in the main session; there is no `assignment.ts` yet, so build the effective set by hand):
   - not assigned: sets `[baseline, { ...gitWrite, allow: [] }]` give `{ verdict: "deny", source: "subagent-bash" }`;
   - assigned: sets `[baseline, gitWrite]` give `ruleDecision("allow", "Bash(git push)", "git-write")`.

## ALGORITHM

```text
tool(name)     = call(WS + name)
on/off rows:     decide(input(tool(t), [baseline, issues], ASK)) == ruleDecision("allow", WS + t, "issues")
                 decide(input(tool(t), [baseline], ASK))         == NO_MATCH
unheld subagent: decide(input(agentPush, [baseline, {...gitWrite, allow: []}]))  == subagent-bash deny
held subagent:   decide(input(agentPush, [baseline, gitWrite]))                  == rule allow
```

## DATA

- `loaded` is a `LoadResult` with `ok: true` and `setUp: true`. `config.profiles` holds `issues` and `git-write`; the example's `git-write` replaces the built-in.
- The test touches only the repo file `examples/config.json`, through `readFileSync`. `fakeDeps` serves it in memory at `/home/u/mode-gate.json`, so nothing reads `~/.config` or `~/.claude`.

## Docs in this commit

- **`docs/design.md`:**
  - "Where profiles live", item 2: `examples/config.json` holds this repo's own baseline, an `issues` profile, and a `git-write` that replaces the built-in to add the mcp-workspace `git_branch`, `git_commit` and `git_push`.
  - "Baseline", the **Example** paragraph:
    - "sixteen" becomes "nineteen `npm run` scripts" (not `test:mutation`), plus `npm run test -- *`;
    - `github_issue_view` is among the GitHub reads;
    - the `issues` profile holds the mcp-workspace GitHub writes, plus `github_label_list` and `github_subissue_list`, but not `github_issue_set_status`;
    - the example's `git-write` replaces the built-in, because this repo commits through `git_commit`, `git_push` and `git_branch`. `git_push_force` and `git_branch_delete` stay out.
  - "Later": delete "A typed commit and push tool, so those calls need no Bash." mcp-workspace provides it, and the example uses it.
  - "Repo layout": the `examples/` comment becomes `config.json (this repo's baseline, the issues profile and a git-write override)`.
- **`docs/architecture/architecture.md`:** a Modules table row: `` `examples/` `` with "`config.json`: an example user file (this repo's baseline, `issues`, a `git-write` override); not shipped". Keep the column widths so Prettier leaves the table aligned.
- **`CHANGELOG.md`:** extend the step-1 bullet with one sentence: `examples/config.json` holds this repo's baseline, an `issues` profile for the mcp-workspace GitHub writes and a `git-write` that adds `git_branch`, `git_commit` and `git_push`.

## Done when

- `npm run test -- tests/example-config.test.ts` failed before `examples/config.json` existed and passes after.
- `npm run format` and `npm run check` pass, and one commit is made with the files listed in WHERE.
