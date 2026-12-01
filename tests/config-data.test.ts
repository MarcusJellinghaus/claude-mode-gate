import { describe, expect, it } from "vitest";
import { builtinProfiles } from "../plugin/hooks/builtin-profiles";
import { parseRule } from "../plugin/hooks/config";
import { decide } from "../plugin/hooks/policy";
import { gitWrite } from "./commands-fixtures";
import {
  ASK,
  CLAUDE_DENY,
  CLAUDE_DENY_DECISION,
  DOWNGRADE,
  bash,
  input,
  ruleDecision,
  set,
} from "./fixtures/policy/builders";

const builtinRules = Object.values(builtinProfiles).flatMap((p) => [
  ...p.allow,
  ...p.ask,
  ...p.deny,
]);

describe("built-in profiles", () => {
  it("are exactly git-write", () => {
    expect(Object.keys(builtinProfiles)).toStrictEqual(["git-write"]);
  });

  it("git-write has the profile keys and no name", () => {
    const p = builtinProfiles["git-write"];
    expect(Object.keys(p).sort()).toStrictEqual(
      ["allow", "ask", "delegable", "deny", "description"].sort(),
    );
    expect(p).not.toHaveProperty("name");
  });

  it("git-write is delegable and describes itself", () => {
    const p = builtinProfiles["git-write"];
    expect(p.description).toBe("Commit and push with git");
    expect(p.delegable).toBe(true);
  });

  it("git-write allows add, commit -m, checkout -b and the exact push", () => {
    const p = builtinProfiles["git-write"];
    expect(p.allow).toStrictEqual([
      "Bash(git add *)",
      "Bash(git commit -m *)",
      "Bash(git checkout -b *)",
      "Bash(git push)",
    ]);
    expect(p.ask).toStrictEqual([]);
    expect(p.deny).toStrictEqual([]);
  });

  it("have only rules that parse", () => {
    for (const raw of builtinRules) expect(parseRule(raw).ok).toBe(true);
  });
});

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

const ALLOWED = ROWS.filter(([, rule]) => rule !== undefined);
const ON = [set("baseline"), gitWrite];
const OFF = [set("baseline")];

const expected = (rule: string | undefined) =>
  rule === undefined ? DOWNGRADE : ruleDecision("allow", rule, "git-write");

describe("built-in git-write through decide", () => {
  it.each(ROWS)("%s, git-write on, Claude Code allow", (cmd, rule) => {
    expect(decide(input(bash(cmd), ON))).toStrictEqual(expected(rule));
  });

  it.each(ALLOWED)("%s, git-write on, Claude Code ask", (cmd, rule) => {
    expect(decide(input(bash(cmd), ON, ASK))).toStrictEqual(expected(rule));
  });

  it.each(ROWS)("%s, git-write off, Claude Code allow", (cmd) => {
    expect(decide(input(bash(cmd), OFF))).toStrictEqual(DOWNGRADE);
  });

  it("git push under a Claude Code deny stays denied", () => {
    expect(decide(input(bash("git push"), ON, CLAUDE_DENY))).toStrictEqual(CLAUDE_DENY_DECISION);
  });
});
