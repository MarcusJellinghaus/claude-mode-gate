# Step 2: Drift test — the agents' guard-line scripts are in the example baseline

## LLM prompt

> Read `pr_info/steps/summary.md`, then implement `pr_info/steps/step_2.md` exactly. In `tests/example-config.test.ts`, remove the stale "No assignment.ts yet" comment and add the drift test that scrapes the `agent-bash-guard.mjs` lines of `.claude/agents/*.md` and checks every script through `decide` against `[baseline]`. Change no production code, no agent and no example config. Prove the test can fail with a temporary, uncommitted edit, then restore it. Run `npm run format`, then `npm run check`, then commit with `git_commit` and explicit `paths`. If a precondition below does not hold, write one line to `pr_info/.blocked.txt` and stop.

## WHERE

- `tests/example-config.test.ts` only.

## WHAT

1. Delete the line `// No assignment.ts yet: the subagent's effective set is built by hand.` above `describe("example git-write in a subagent", …)`. Leave that block's tests unchanged.
2. Change the import to `import { readdirSync, readFileSync } from "node:fs";`.
3. Add a module-level helper and a new `describe` block at the end of the file:

```ts
const GUARD_LINE = /agent-bash-guard\.mjs"\s+([^'\n]+)'/;

/** The agents with a guard line and the union of the npm scripts those lines name. */
function guardScripts(): { agents: string[]; scripts: string[] } {
  const agents: string[] = [];
  const scripts = new Set<string>();
  for (const file of readdirSync(".claude/agents").filter((f) => f.endsWith(".md"))) {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- names listed from .claude/agents
    const match = GUARD_LINE.exec(readFileSync(`.claude/agents/${file}`, "utf8"));
    if (match?.[1] === undefined) continue;
    agents.push(file);
    for (const script of match[1].trim().split(/\s+/)) scripts.add(script);
  }
  return { agents, scripts: [...scripts].sort() };
}

const guarded = guardScripts();
const agentBash = (command: string) => ({ ...bash(command), agentId: "a1" });

describe("the agents' guard-line scripts are in the example baseline", () => {
  it("scrapes the four Bash-using agents and at least 17 scripts", () => {
    expect(guarded.agents.length).toBeGreaterThanOrEqual(4);
    expect(guarded.scripts.length).toBeGreaterThanOrEqual(17);
  });

  it.each(guarded.scripts)("a subagent's npm run %s is a baseline allow", (script) => {
    const command = `npm run ${script}`;
    expect(decide(input(agentBash(command), [baseline], ALLOW))).toStrictEqual(
      ruleDecision("allow", `Bash(${command})`, "baseline"),
    );
  });

  it("a subagent's npm run test -- tests/<name>.test.ts is a baseline allow", () => {
    expect(
      decide(input(agentBash("npm run test -- tests/x.test.ts"), [baseline], ALLOW)),
    ).toStrictEqual(ruleDecision("allow", "Bash(npm run test -- *)", "baseline"));
  });
});
```

Keep `readdirSync(".claude/agents")` with the string literal so only the `readFileSync` line needs the suppression. If `npm run lint` still flags another line, add the same inline suppression with a reason on that line only.

## HOW

- Uses the file's existing `baseline` (loaded from `examples/config.json` through `loadConfig`), `decide`, and the builders `bash`, `input`, `ALLOW`, `ruleDecision` from `tests/fixtures/policy/builders.ts`.
- The call carries `agentId`, so `decide` treats it as a subagent call: without a matching allow rule it would be denied at decision step 1 (`subagent-bash`). The test therefore also covers step 1 and the `Bash(npm run test -- *)` prefix rule.
- It is a subset check: the example may allow more scripts (`types:lay`, `audit`) than the agents use.

## ALGORITHM

```text
for each .claude/agents/*.md:
  find the guard line; skip the file if there is none
  record the agent; add each script name after the quoted script path to a set
assert agents >= 4 and scripts >= 17
for each script: decide(subagent Bash "npm run <script>", [baseline], allow) == baseline rule allow
decide(subagent Bash "npm run test -- tests/x.test.ts", ...) == allow by "Bash(npm run test -- *)"
```

## DATA

- `guardScripts()` returns `{ agents: string[]; scripts: string[] }`. At 1e7e971 this is 4 agents (`code-engineer.md`, `commit-pusher.md`, `issue-analyst.md`, `plan-engineer.md`) and 17 scripts: `arch`, `check`, `check:catch`, `check:docs`, `check:manifests`, `check:pins`, `deadcode`, `docs:lint`, `format`, `format:check`, `lint`, `lint:fast`, `plugin:test`, `plugin:validate`, `test`, `test:coverage`, `typecheck`.
- Each script row expects `{ verdict: "allow", source: "rule", rule: "Bash(npm run <script>)", profile: "baseline" }`.

## Preconditions

- The scrape finds 4 agents and 17 scripts, and every row passes against the unchanged `examples/config.json`. If not, do not edit agents or the example: write one line to `pr_info/.blocked.txt` naming the missing agent or script, and stop.

## Prove it can fail (not committed)

1. Remove `"Bash(npm run format:check)",` from the baseline in `examples/config.json`.
2. `npm run test -- tests/example-config.test.ts`: the `format:check` row must fail.
3. Restore `examples/config.json` exactly and check with `git` `diff` that it shows no change.
4. If the row did not fail, write one line to `pr_info/.blocked.txt` and stop.

## Commit

- `npm run format`, `npm run check`.
- `git_commit(paths=["tests/example-config.test.ts"], message="test(config): check the agents' guard-line scripts against the example baseline")`.
