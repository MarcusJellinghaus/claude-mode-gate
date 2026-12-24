import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { effectiveSet } from "../plugin/hooks/assignment";
import {
  effectiveInput,
  gateOn,
  mayToggle,
  parseNames,
  withConfig,
} from "../plugin/hooks/commands";
import { parseRule } from "../plugin/hooks/config";
import type { LoadResult } from "../plugin/hooks/config";
import { decide } from "../plugin/hooks/policy";
import type { Profile, Rule } from "../plugin/hooks/policy";
import {
  failedResult,
  gitWrite,
  notSetUpResult,
  okResult,
  refusedKinds,
} from "./commands-fixtures";

const AVAILABLE = "Available: git-write, review, guarded, empty";
const NOTHING = "Nothing switched on.";

function rule(raw: string): Rule {
  const parsed = parseRule(raw);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rule;
}

function profile(
  name: string,
  lists: Partial<Record<"allow" | "ask" | "deny", string[]>>,
): Profile {
  const { allow = [], ask = [], deny = [] } = lists;
  return {
    name,
    description: `The ${name} profile`,
    delegable: true,
    allow: allow.map(rule),
    ask: ask.map(rule),
    deny: deny.map(rule),
  };
}

const review = profile("review", { allow: ["Bash(gh pr view *)"] });
const guarded = profile("guarded", {
  allow: ["Bash(npm run *)"],
  ask: ["Bash(npm run test:mutation)"],
  deny: ["Bash(npm publish)", "WebFetch"],
});
const empty = profile("empty", {});

const config = okResult({
  profiles: { "git-write": gitWrite, review, guarded, empty },
  proposals: { "team-deploy": profile("team-deploy", { allow: ["Bash(make deploy)"] }) },
});

const gate = (active: string[] = [], result: LoadResult = config) =>
  withConfig({ active, started: true }, result);

const on = (args: string, active: string[] = [], kind = "composer") =>
  gateOn(gate(active), args, kind, config);

describe("gateOn: switching on", () => {
  it("prints the pinned /gate-on git-write output", () => {
    const pinned = readFileSync("tests/fixtures/readme-gate-on.txt", "utf8");
    const outcome = gateOn(gate([], okResult()), "git-write", "composer", okResult());
    expect(outcome.gate.active).toStrictEqual(["git-write"]);
    expect(outcome.message).toBe(pinned);
  });

  it("switches two profiles on with a summary each", () => {
    const outcome = on("review git-write");
    expect(outcome.gate.active).toStrictEqual(["review", "git-write"]);
    expect(outcome.message).toBe(
      [
        "Switched on: review, git-write",
        "review allows: Bash(gh pr view *)",
        "git-write allows: Bash(git add *), Bash(git commit -m *), Bash(git checkout -b *), Bash(git push)",
        "Active: review, git-write",
      ].join("\n"),
    );
  });

  it("lists an already active name on its own line and adds no duplicate", () => {
    const outcome = on("git-write review", ["git-write"]);
    expect(outcome.gate.active).toStrictEqual(["git-write", "review"]);
    expect(outcome.message).toBe(
      [
        "Switched on: review",
        "review allows: Bash(gh pr view *)",
        "Already active: git-write",
        "Active: git-write, review",
      ].join("\n"),
    );
  });

  it("leaves out the Switched on line when every name was active", () => {
    const outcome = on("review", ["git-write", "review"]);
    expect(outcome.gate.active).toStrictEqual(["git-write", "review"]);
    expect(outcome.message).toBe(
      ["Already active: review", "Active: git-write, review"].join("\n"),
    );
  });

  it("prints asks and denies lines after the allows line", () => {
    expect(on("guarded").message).toBe(
      [
        "Switched on: guarded",
        "guarded allows: Bash(npm run *)",
        "guarded asks: Bash(npm run test:mutation)",
        "guarded denies: Bash(npm publish), WebFetch",
        "Active: guarded",
      ].join("\n"),
    );
  });

  it("says when a profile adds no rules", () => {
    expect(on("empty").message).toBe(
      ["Switched on: empty", "empty adds no rules", "Active: empty"].join("\n"),
    );
  });

  it("keeps the rest of the gate", () => {
    const before = { ...gate(["review"]), headless: false, logFailing: "disk full" };
    const outcome = gateOn(before, "git-write", "composer", config);
    expect(outcome.gate).toStrictEqual({ ...before, active: ["review", "git-write"] });
  });
});

describe("gateOn: bad names change nothing", () => {
  const rows: [string, string, string[]][] = [
    ["an unknown name", "nope", ["Unknown: nope", AVAILABLE, NOTHING]],
    ["constructor", "constructor", ["Unknown: constructor", AVAILABLE, NOTHING]],
    ["__proto__", "__proto__", ["Unknown: __proto__", AVAILABLE, NOTHING]],
    ["toString", "toString", ["Unknown: toString", AVAILABLE, NOTHING]],
    ["prototype", "prototype", ["Unknown: prototype", AVAILABLE, NOTHING]],
    ["a valid name plus an unknown one", "git-write nope", ["Unknown: nope", AVAILABLE, NOTHING]],
    ["several unknown names", "a git-write b", ["Unknown: a, b", AVAILABLE, NOTHING]],
    ["all", "all", ["Reserved: all", AVAILABLE, NOTHING]],
    ["baseline", "baseline", ["Reserved: baseline", AVAILABLE, NOTHING]],
    ["all with a valid name", "all git-write", ["Reserved: all", AVAILABLE, NOTHING]],
    ["all with an unknown name", "all x", ["Unknown: x", "Reserved: all", AVAILABLE, NOTHING]],
    [
      "a proposal",
      "team-deploy nope",
      [
        "Unknown: team-deploy, nope",
        AVAILABLE,
        "team-deploy: project profiles in .mode-gate.json are proposals; copy them into your user config to use them.",
        NOTHING,
      ],
    ],
  ];

  it.each(rows)("reports %s", (_name, args, expected) => {
    const before = gate(["review"]);
    const outcome = gateOn(before, args, "composer", config);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(expected.join("\n"));
  });

  it("lists no available names as none", () => {
    const none = okResult({ profiles: {} });
    const outcome = gateOn(gate([], none), "nope", "composer", none);
    expect(outcome.message).toBe(["Unknown: nope", "Available: none", NOTHING].join("\n"));
  });
});

describe("gateOn: no arguments and unusable configs", () => {
  it.each(["", "   "])("prints usage and the available names for %j", (args) => {
    const before = gate();
    const outcome = gateOn(before, args, "composer", config);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(["Usage: /gate-on <profile>...", AVAILABLE].join("\n"));
  });

  it("switches a built-in on without a user file", () => {
    const before = gate([], notSetUpResult({ profiles: { "git-write": gitWrite } }));
    const outcome = gateOn(before, "git-write", "composer", before.config);
    expect(outcome.gate.active).toStrictEqual(["git-write"]);
    expect(outcome.message).not.toContain("Not set up");
    const input = effectiveInput(withConfig(outcome.gate, before.config), undefined);
    const decision = decide({
      call: { toolName: "Bash", input: { command: "git add x" } },
      sets: effectiveSet(input),
      guards: [],
      claude: { decision: "ask" },
      mode: "native",
    });
    expect(decision.verdict).toBe("allow");
  });

  it("prints usage without a user file", () => {
    const before = gate([], notSetUpResult({ profiles: { "git-write": gitWrite } }));
    const outcome = gateOn(before, "", "composer", before.config);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(
      ["Usage: /gate-on <profile>...", "Available: git-write"].join("\n"),
    );
  });

  it("says why after an invalid config", () => {
    const failed = failedResult({
      errors: [{ severity: "error", source: "user", path: "", message: "broken" }],
    });
    const before = gate([], failed);
    const outcome = gateOn(before, "git-write", "composer", failed);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe("Config failed to load, nothing switched on. Run /gate-check.");
  });
});

describe("parseNames", () => {
  const rows: [string, string[]][] = [
    ["", []],
    ["  a   b ", ["a", "b"]],
    ["a,b", ["a,b"]],
    ["a b a", ["a", "b"]],
    ["a\tb\nc", ["a", "b", "c"]],
  ];

  it.each(rows)("parses %j", (args, expected) => {
    expect(parseNames(args)).toStrictEqual(expected);
  });
});

describe("the origin check", () => {
  const allowed: [string, boolean | undefined][] = [
    ["composer", undefined],
    ["composer", true],
    ["bridge", undefined],
    ["bridge", true],
    ["sdk", false],
    ["sdk", undefined],
  ];

  it.each(allowed)("allows %s with headless %s", (kind, headless) => {
    expect(mayToggle(kind, headless)).toBe(true);
    const before = withConfig(
      headless === undefined
        ? { active: [], started: true }
        : { active: [], started: true, headless },
      config,
    );
    expect(gateOn(before, "review", kind, config).gate.active).toStrictEqual(["review"]);
  });

  it.each(refusedKinds)("refuses %s", (kind) => {
    expect(mayToggle(kind, false)).toBe(false);
    const before = gate();
    const outcome = gateOn(before, "review", kind, config);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(
      `Not switched: /gate-on works only from the prompt (origin ${kind}). Nothing changed.`,
    );
  });

  it("refuses sdk in a headless run", () => {
    expect(mayToggle("sdk", true)).toBe(false);
    const before = withConfig({ active: [], started: true, headless: true }, config);
    const outcome = gateOn(before, "review", "sdk", config);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(
      "Not switched: /gate-on works only from the prompt (headless run). Nothing changed.",
    );
  });

  it("refuses before it reads the config", () => {
    const before = gate([], notSetUpResult());
    expect(gateOn(before, "", "channel", before.config).message).toBe(
      "Not switched: /gate-on works only from the prompt (origin channel). Nothing changed.",
    );
  });
});
