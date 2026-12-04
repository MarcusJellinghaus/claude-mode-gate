# Step 1: Privileged agents — gate-path rows and the design decision

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_1.md` exactly. Add the two test rows to `tests/gate-path.test.ts`, record decision (a) and its precondition in `docs/design.md` (Subagents), and add #52 to the Work plan. Change no production code. Run `npm run format`, then `npm run check`, then commit with `git_commit` and explicit `paths`. If a precondition below does not hold, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- `tests/gate-path.test.ts`: the `profile` helper lifted to module level, and one new `describe` block at the end of the file.
- `docs/design.md`: section `## Subagents` (the paragraph before the line that starts `Later: skills and agents may declare profiles`), and section `## Work plan` (first line).

## WHAT

### Test (`tests/gate-path.test.ts`)

New imports:

```ts
import { effectiveSet } from "../plugin/hooks/assignment";
// add Decision to the existing type import from "../plugin/hooks/policy"
```

Lift the `profile` helper out of `describe("gateDecision headless")` to module level, next to `ruleSet`, so both blocks share it. It takes the same lists as `ruleSet`:

```ts
const profile = (
  name: string,
  lists: { allow?: string[]; ask?: string[]; deny?: string[] } = {},
): Profile => ({ ...ruleSet(name, lists), description: name, delegable: true });
```

Delete the old `profile` inside `describe("gateDecision headless")` and update its call sites there from `profile(name, [rules])` to `profile(name, { allow: [rules] })`. Change nothing else in those tests.

New block, reusing the module-level `ruleSet`, `profile` and `input` helpers:

```ts
describe("gateDecision for a privileged agent's MCP call (unbound subagent)", () => {
  const COMMIT = "mcp__mcp-workspace__git_commit";
  const profiles = {
    "git-write": profile("git-write", { allow: [COMMIT] }),
    review: profile("review", { ask: [COMMIT] }),
  };
  const call: Call = { toolName: COMMIT, input: {}, agentId: "a1" };
  const hookAllow = { decision: "allow", hook: "PreToolUse" };

  it.each<[string, string[], Decision]>([
    [
      "keeps a frontmatter hook's allow when no ask or deny matches",
      ["git-write"],
      { verdict: "allow", source: "claude-code" },
    ],
    [
      "asks when an active profile's ask is inherited",
      ["git-write", "review"],
      {
        verdict: "ask",
        source: "rule",
        rule: COMMIT,
        profile: "review",
        message: `mode-gate: ask by rule ${COMMIT} (review)`,
      },
    ],
  ])("%s", (_name, active, expected) => {
    const sets = effectiveSet({ baseline: ruleSet("baseline"), profiles, active, assigned: [] });
    expect(gateDecision(input({ call, claude: hookAllow, sets }))).toStrictEqual(expected);
  });
});
```

(Prettier will reflow the table; the content is what matters.)

### Docs (`docs/design.md`)

1. In `## Subagents`, directly before the `Later: skills and agents may declare profiles …` line, add one paragraph:

   > **Privileged agents.** `commit-pusher`, `issue-updater` and `issue-approver` are kept (#52). Each carries a frontmatter `PreToolUse` hook that allows its extra tools (`git_commit`, `git_push`, `github_issue_edit`, `github_issue_set_status`) without a prompt. That allow is Claude Code's verdict, so it holds only while no mod ask or deny rule matches the call (decision step 4). Precondition: no mod **ask or deny** rule may match those four tools — no `*` rule, no server-wide `mcp__mcp-workspace` rule, and no ask inherited from the main session's active profiles. Allow rules are harmless. A deny-only profile that stops `commit-pusher` is intended: a deny wins over the hook's allow. mcp-coder's `docs/repository-setup/agent-permissions.md` states the same.

2. In `## Work plan`, replace the first line

   `Fourteen issues, #3 to #15 and #50 (Drafts 01 to 14), tracked by …`

   with

   `Fifteen issues, #3 to #15, #50 and #52 (Drafts 01 to 15), tracked by …` (rest of the sentence unchanged).

## HOW

- `effectiveSet` from `plugin/hooks/assignment.ts` with `assigned: []` is the set `effectiveInput` in `commands.ts` gives an unbound agent: the baseline, then each active profile with its `allow` emptied and its `ask` and `deny` kept.
- `gateDecision` with `setUp: true`, `versionOk: true` and `headless: false` (the `input()` defaults); `sets` is injected through `deps.effectiveSet`.

## ALGORITHM

```text
sets = effectiveSet(baseline, profiles, active, assigned = [])
  -> [baseline, git-write{allow: []}, (review{ask: [COMMIT]})]
gateDecision(call = git_commit with agentId, claude = allow+hook)
  row 1: no allow (dropped), no ask, no deny matches -> step 4 keeps Claude Code's allow
  row 2: inherited ask matches -> ask, source rule, profile review
```

## DATA

- Row 1: `{ verdict: "allow", source: "claude-code" }`.
- Row 2: `{ verdict: "ask", source: "rule", rule: "mcp__mcp-workspace__git_commit", profile: "review", message: "mode-gate: ask by rule mcp__mcp-workspace__git_commit (review)" }`.

## TDD note

The behaviour already exists, so these rows pin it and pass at once. If either row fails with the expected values above, do not change production code: write one line to `pr_info/.blocked.txt` naming the row and the actual result, and stop.

## Commit

- `npm run format`, `npm run check`.
- `git_commit(paths=["tests/gate-path.test.ts", "docs/design.md"], message="docs(design): keep the privileged agents and pin their precondition")`.
