# Step 1: Built-in `git-write` (one commit)

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_1.md`) for issue #11. Follow `.claude/CLAUDE.md`: TDD (write the tests first and see the new table fail), MCP tools for every file and git operation, then `npm run format`, `npm run check`, and `git_commit` with explicit `paths`. Do not edit `pr_info/TASK_TRACKER.md`. Make exactly one commit, `feat(hooks): ship the git-write built-in profile`.

## WHERE

- `tests/config-data.test.ts`: rewrite.
- `tests/commands-fixtures.ts`: build `gitWrite` from the built-in.
- `plugin/hooks/builtin-profiles.ts`: the data.
- `tests/fixtures/readme-gate-on.txt` and `tests/commands-gate-on.test.ts:74`: the pinned rules line.
- `docs/design.md`, section "Baseline": the `git-write` paragraph (the one starting "Git writes (`add`, `commit`, …").
- `CHANGELOG.md`: a new bullet at the top of `## Unreleased`.

## WHAT

### `plugin/hooks/builtin-profiles.ts` (data only, no imports, no `as const`)

```ts
// The one shipped profile, keyed by name. Commit is `-m` only and push is exact-only:
// see docs/design.md, "Baseline". No `as const`: loadConfig's default needs mutable lists.
export const builtinProfiles = {
  "git-write": {
    description: "Commit and push with git",
    delegable: true,
    allow: [
      "Bash(git add *)",
      "Bash(git commit -m *)",
      "Bash(git checkout -b *)",
      "Bash(git push)",
    ],
    ask: [],
    deny: [],
  },
};
```

### `tests/commands-fixtures.ts`

Replace the hand-written `gitWrite` with a copy built from the built-in. Keep the existing `rules()` helper.

```ts
import { builtinProfiles } from "../plugin/hooks/builtin-profiles";

const builtin = builtinProfiles["git-write"];

// Built from the shipped data, so the pinned /gate-on output fails on any drift.
export const gitWrite: Profile = {
  name: "git-write",
  ...builtin,
  allow: rules(builtin.allow),
  ask: rules(builtin.ask),
  deny: rules(builtin.deny),
};
```

### `tests/config-data.test.ts` (rewritten)

Imports: `decide` from `policy`; `builtinProfiles`; `parseRule`; `gitWrite` from `./commands-fixtures`; and from `./fixtures/policy/builders`: `ASK`, `CLAUDE_DENY`, `CLAUDE_DENY_DECISION`, `DOWNGRADE`, `bash`, `input`, `ruleDecision`, `set`.

Data tests (`describe("built-in profiles")`):

- `Object.keys(builtinProfiles)` is exactly `["git-write"]`.
- `git-write` has exactly the keys `allow`, `ask`, `delegable`, `deny` and `description`, and no `name`.
- `description` is `"Commit and push with git"` and `delegable` is `true`.
- `allow` equals the four rules above, in that order; `ask` and `deny` are `[]`.
- Every rule passes `parseRule(raw).ok`. Keep the existing `builtinRules` loop.

`decide` table (`describe("built-in git-write through decide")`), with an empty baseline:

```ts
// [command, the allow rule that holds it, or undefined when it asks]
const ROWS: [string, string | undefined][] = [
  ["git push", "Bash(git push)"],
  ["git push -u origin HEAD", undefined],
  ["git push --force-with-lease", undefined],
  ["git push origin main", undefined],
  ["git push origin main --force", undefined],
  ["git push --force", undefined],
  ["git push -f", undefined],
  ['git commit -m "x"', "Bash(git commit -m *)"],
  ["git commit -m x --amend", "Bash(git commit -m *)"], // accepted limit
  ["git commit -m x --no-verify", "Bash(git commit -m *)"], // accepted limit
  ["git commit -m x -F msg.txt", "Bash(git commit -m *)"], // git refuses -m with -F
  ["git commit -F msg.txt", undefined],
  ["git commit --amend -m x", undefined],
  ["git commit", undefined],
  ['git commit -m "a;b"', undefined],
  ["git commit -m x && rm -rf .", undefined],
  ["git add . && git push", undefined],
  ['git commit -m "x <a@b.c>"', undefined],
  ['git commit -m "Fix x (y)"', undefined],
  ["git commit -F - <<'EOF'", undefined],
  ["git add src/a.ts", "Bash(git add *)"],
  ["git add -f .env", "Bash(git add *)"], // accepted limit
  ["git add --pathspec-from-file=/tmp/x", "Bash(git add *)"], // accepted limit
  ["git add", undefined],
  ["git checkout -b feat", "Bash(git checkout -b *)"],
  ["git checkout -b x -f main", "Bash(git checkout -b *)"], // accepted limit
  ["git checkout -b", undefined],
  ["git checkout main", undefined],
  ["npm install", undefined],
  ["npm ci", undefined],
];
```

## HOW

- `ON = [set("baseline"), gitWrite]` and `OFF = [set("baseline")]`. The default Claude Code verdict in `input()` is `ALLOW`.
- `ALLOWED = ROWS.filter(([, rule]) => rule !== undefined)`.
- Compare with `toStrictEqual`, as `tests/policy.test.ts` does.

## ALGORITHM

```text
expected(rule) = rule === undefined ? DOWNGRADE : ruleDecision("allow", rule, "git-write")
it.each(ROWS)    "%s, git-write on, Claude Code allow":  decide(input(bash(cmd), ON))      == expected(rule)
it.each(ALLOWED) "%s, git-write on, Claude Code ask":    decide(input(bash(cmd), ON, ASK)) == expected(rule)
it.each(ROWS)    "%s, git-write off, Claude Code allow": decide(input(bash(cmd), OFF))     == DOWNGRADE
it "git push under a Claude Code deny stays denied":     decide(input(bash("git push"), ON, CLAUDE_DENY)) == CLAUDE_DENY_DECISION
```

## DATA

- `Decision` values come from the builders: `DOWNGRADE` is `{ verdict: "ask", source: "bash-downgrade" }`, `ruleDecision("allow", raw, "git-write")` is `{ verdict: "allow", source: "rule", rule: raw, profile: "git-write" }`, and `CLAUDE_DENY_DECISION` is the pass-through Claude Code deny.
- Pinned rules line (in `readme-gate-on.txt` and the literal in `commands-gate-on.test.ts`): `git-write allows: Bash(git add *), Bash(git commit -m *), Bash(git checkout -b *), Bash(git push)`.

## Docs in this commit

- `docs/design.md`, "Baseline", the `git-write` paragraph:
  - The built-in allows `git add *`, `git commit -m *` and `git checkout -b *` as prefix rules, and `git push` only in the exact form. Keep the existing push and `push.autoSetupRemote` sentences.
  - Commit is `-m` only: `git commit *` would allow `git commit -F <file>`, and the exact `git push` would then send that file to origin. Git refuses `-m` with `-F`, and `git commit -F msg.txt` and the heredoc form ask.
  - Flags after a prefix (`--amend`, `--no-verify`, `add -f`, `checkout -b … -f`, `--pathspec-from-file=`) are accepted limits.
- `CHANGELOG.md`, a new first bullet under `## Unreleased`: the built-in `git-write` profile allows `Bash(git add *)`, `Bash(git commit -m *)`, `Bash(git checkout -b *)` and the exact `Bash(git push)`. Every other push and `git commit -F` ask. It is delegable. Nothing calls the gate yet.

## Done when

- The new table failed before the data change (`git commit -m "x"` asked) and passes after it.
- `npm run test -- tests/config-data.test.ts`, `tests/commands-gate-on.test.ts` and `tests/commands-status.test.ts` pass.
- `npm run format` and `npm run check` pass, and one commit is made with the files listed in WHERE.
