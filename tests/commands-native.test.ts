import { describe, expect, it } from "vitest";
import { checkAssignment, effectiveSet } from "../plugin/hooks/assignment";
import {
  availableProfiles,
  bindAssignment,
  effectiveInput,
  gateOff,
  gateOn,
  heldBy,
  reset,
  start,
  statusText,
  withConfig,
} from "../plugin/hooks/commands";
import type { LoadedGate } from "../plugin/hooks/commands";
import { loadConfig } from "../plugin/hooks/config";
import type { LoadResult } from "../plugin/hooks/config";
import type { Profile } from "../plugin/hooks/policy";
import {
  failedResult,
  gitWrite,
  nativeGate,
  nativeResult,
  okResult,
  repoPush,
} from "./commands-fixtures";
import { fakeDeps, USER_CONFIG } from "./config-fixtures";

const repoLint: Profile = { ...repoPush, name: "repo-lint", description: "Lint this repo" };

// Two snapshots, both active after the stored git-write.
const twoSnapshots = (): LoadedGate =>
  nativeGate({
    active: ["git-write", "repo-push", "repo-lint"],
    repoProfiles: { "repo-push": repoPush, "repo-lint": repoLint },
  });

// The assignment guard's lookup, as register.ts wires it.
const assign = (gate: LoadedGate, requested: string[]) =>
  checkAssignment(requested, heldBy(gate, undefined), effectiveInput(gate, undefined).profiles);

describe("snapshot lookups", () => {
  it("applies an active snapshot's allow through the effective set", () => {
    const empty = { name: "baseline", allow: [], ask: [], deny: [] };
    expect(effectiveSet(effectiveInput(nativeGate(), undefined))).toStrictEqual([empty, repoPush]);
  });

  it("merges the snapshots under the stored profiles", () => {
    expect(effectiveInput(nativeGate(), undefined).profiles).toStrictEqual({
      "repo-push": repoPush,
      "git-write": gitWrite,
    });
  });

  it("lets a stored profile of the same name win over a snapshot", () => {
    const stored: Profile = { ...gitWrite, name: "repo-push" };
    const config = okResult({ base: "native", profiles: { "repo-push": stored } });
    const g = nativeGate({ config });
    expect(effectiveInput(g, undefined).profiles["repo-push"]).toBe(stored);
  });

  it("does not see a repo profile that is only proposed", () => {
    const g = withConfig({ active: [], started: true }, nativeResult());
    expect(effectiveInput(g, undefined).profiles).toStrictEqual({ "git-write": gitWrite });
  });
});

describe("snapshot assignment", () => {
  it("refuses a non-delegable snapshot as not delegable", () => {
    const solo = { ...repoPush, delegable: false };
    const g = nativeGate({ repoProfiles: { "repo-push": solo } });
    expect(assign(g, ["repo-push"])).toStrictEqual({
      notHeld: [],
      nonDelegable: ["repo-push"],
      unknown: [],
    });
  });

  it("binds a delegable snapshot the main session holds", () => {
    const g = nativeGate({ pending: { t1: { requested: ["repo-push"], caller: "main" } } });
    expect(assign(g, ["repo-push"])).toStrictEqual({ notHeld: [], nonDelegable: [], unknown: [] });
    const spawn = { toolUseId: "t1", agentId: "a1", parentAgentId: undefined, resume: false };
    expect(bindAssignment(g, spawn).assignments).toStrictEqual({
      a1: { parent: "main", profiles: ["repo-push"] },
    });
  });

  it("refuses a name that is only in the stored proposals as unknown", () => {
    const g = withConfig({ active: [], started: true }, nativeResult());
    expect(assign(g, ["repo-push"]).unknown).toStrictEqual(["repo-push"]);
  });
});

describe("snapshot hints", () => {
  it("never offers the main session a repo profile", () => {
    expect(availableProfiles(nativeGate(), undefined)).toStrictEqual([gitWrite]);
    const proposed = withConfig({ active: [], started: true }, nativeResult());
    expect(availableProfiles(proposed, undefined)).toStrictEqual([gitWrite]);
  });

  it("offers a subagent a snapshot its parent holds", () => {
    const g = nativeGate({ assignments: { a1: { parent: "main", profiles: [] } } });
    expect(availableProfiles(g, "a1")).toStrictEqual([repoPush]);
  });
});

describe("snapshot status", () => {
  it("lists an active repo profile with its description", () => {
    expect(statusText(nativeGate(), "/repo/logs")).toContain(
      "Active profiles: repo-push (Push from this repo)",
    );
  });
});

describe("snapshot /gate-off", () => {
  it("removes the snapshot of a switched-off repo profile and keeps the others", () => {
    const outcome = gateOff(twoSnapshots(), "repo-push", "composer");
    expect(outcome.gate.active).toStrictEqual(["git-write", "repo-lint"]);
    expect(outcome.gate.repoProfiles).toStrictEqual({ "repo-lint": repoLint });
    expect(outcome.message).toBe("Switched off: repo-push\nActive: git-write, repo-lint");
  });

  it("drops the key when the last snapshot goes", () => {
    const outcome = gateOff(nativeGate(), "repo-push", "composer");
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.gate).not.toHaveProperty("repoProfiles");
  });

  it("keeps the snapshots when a stored profile goes", () => {
    const outcome = gateOff(twoSnapshots(), "git-write", "composer");
    expect(outcome.gate.repoProfiles).toStrictEqual({
      "repo-push": repoPush,
      "repo-lint": repoLint,
    });
  });

  it("drops every snapshot and the key on all", () => {
    const outcome = gateOff(twoSnapshots(), "all", "composer");
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.gate).not.toHaveProperty("repoProfiles");
  });
});

// A fresh load whose .mode-gate.json changed: repo-push now allows more.
const widened: Profile = { ...repoPush, allow: [...repoPush.allow, ...gitWrite.allow] };
const freshWith = (proposals: Record<string, Profile>): LoadResult =>
  okResult({ base: "native", proposals });
const brokenFresh = failedResult({
  errors: [{ severity: "error", source: "user", path: "base", message: "broken" }],
});
// A native gate whose stored config proposes nothing, so a repo profile can come only from `fresh`.
const plainNative = (): LoadedGate =>
  withConfig({ active: [], started: true }, okResult({ base: "native" }));

describe("gateOn: repo profiles in native mode", () => {
  it("switches a repo profile on from the fresh load and stores its snapshot", () => {
    const outcome = gateOn(plainNative(), "repo-push", "composer", nativeResult());
    expect(outcome.gate.active).toStrictEqual(["repo-push"]);
    expect(outcome.gate.repoProfiles).toStrictEqual({ "repo-push": repoPush });
    expect(outcome.message).toBe(
      ["Switched on: repo-push", "repo-push allows: Bash(git push *)", "Active: repo-push"].join(
        "\n",
      ),
    );
    const g = withConfig(outcome.gate, okResult({ base: "native" }));
    expect(effectiveSet(effectiveInput(g, undefined))).toContainEqual(repoPush);
  });

  it("refuses the same name in mod mode with the proposal note", () => {
    const before = withConfig(
      { active: [], started: true },
      okResult({ proposals: { "repo-push": repoPush } }),
    );
    const outcome = gateOn(before, "repo-push", "composer", nativeResult());
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(
      [
        "Unknown: repo-push",
        "Available: git-write",
        "repo-push: project profiles in .mode-gate.json are proposals; copy them into your user config to use them.",
        "Nothing switched on.",
      ].join("\n"),
    );
  });

  it("refuses a name outside the stored profiles with the fresh load's error", () => {
    const before = plainNative();
    const outcome = gateOn(before, "git-write repo-push", "composer", brokenFresh);
    expect(outcome.gate).toBe(before);
    expect(outcome.message).toBe(["Error: user base: broken", "Nothing switched on."].join("\n"));
  });

  it("still switches a stored profile on when the fresh load failed", () => {
    const outcome = gateOn(plainNative(), "git-write", "composer", brokenFresh);
    expect(outcome.gate.active).toStrictEqual(["git-write"]);
    expect(outcome.gate).not.toHaveProperty("repoProfiles");
  });

  it("keeps an active snapshot when the file changed, even after a failed load", () => {
    for (const fresh of [freshWith({ "repo-push": widened }), brokenFresh]) {
      const before = nativeGate();
      const outcome = gateOn(before, "repo-push", "composer", fresh);
      expect(outcome.gate.repoProfiles).toStrictEqual({ "repo-push": repoPush });
      expect(outcome.message).toBe("Already active: repo-push\nActive: repo-push");
    }
  });

  it("takes the changed profile after /gate-off and /gate-on", () => {
    const off = gateOff(nativeGate(), "repo-push", "composer").gate;
    const fresh = freshWith({ "repo-push": widened });
    const outcome = gateOn(withConfig(off, nativeResult()), "repo-push", "composer", fresh);
    expect(outcome.gate.repoProfiles).toStrictEqual({ "repo-push": widened });
  });

  it("switches on the stored profile on a name clash and stores no snapshot", () => {
    const clash: Profile = { ...repoPush, name: "git-write" };
    const fresh = freshWith({ "git-write": clash });
    const outcome = gateOn(plainNative(), "git-write", "composer", fresh);
    expect(outcome.gate.active).toStrictEqual(["git-write"]);
    expect(outcome.gate).not.toHaveProperty("repoProfiles");
    expect(outcome.message).toContain("git-write allows: Bash(git add *)");
  });

  it("names the non-clashing repo profiles as available, without the proposal note", () => {
    const fresh = freshWith({
      "repo-push": repoPush,
      "git-write": { ...repoPush, name: "git-write" },
    });
    const outcome = gateOn(plainNative(), "nope", "composer", fresh);
    expect(outcome.message).toBe(
      ["Unknown: nope", "Available: git-write, repo-push (repo)", "Nothing switched on."].join(
        "\n",
      ),
    );
  });

  it.each([
    ["bad JSON", "{"],
    ["a schema error", JSON.stringify({ profils: { "repo-push": { description: "d" } } })],
  ])("shows the .mode-gate.json warnings with an unknown name (%s)", async (_label, project) => {
    const fresh = await loadConfig(
      fakeDeps({ [USER_CONFIG]: '{"base":"native"}', "/repo/.mode-gate.json": project }),
    );
    if (!fresh.ok) throw new Error("expected a loaded config");
    const warnings = fresh.warnings.filter((w) => w.source === "project");
    expect(warnings).not.toHaveLength(0);
    const outcome = gateOn(plainNative(), "repo-push", "composer", fresh);
    expect(outcome.gate.active).toStrictEqual([]);
    expect(outcome.message).toContain("Unknown: repo-push");
    for (const w of warnings) {
      const where = w.path === "" ? w.source : `${w.source} ${w.path}`;
      expect(outcome.message).toContain(`Warning: ${where}: ${w.message}`);
    }
  });

  it("shows no warnings when every name is known", () => {
    const fresh = okResult({
      base: "native",
      proposals: { "repo-push": repoPush },
      warnings: [{ severity: "warning", source: "project", path: "x", message: "odd" }],
    });
    const outcome = gateOn(plainNative(), "repo-push", "composer", fresh);
    expect(outcome.message).not.toContain("Warning");
  });

  it("names no repo profile as available in mod mode", () => {
    const before = withConfig({ active: [], started: true }, okResult());
    const outcome = gateOn(before, "", "composer", nativeResult());
    expect(outcome.message).toBe("Usage: /gate-on <profile>...\nAvailable: git-write");
  });
});

describe("snapshots across a restart", () => {
  it("keeps the snapshots and the start profiles on a hot reload", () => {
    const before = nativeGate({ active: ["git-write", "repo-push"], headless: false });
    const after = start(before, nativeResult(["git-write"]), false);
    expect(after).toStrictEqual(before);
    expect(after.repoProfiles).toStrictEqual({ "repo-push": repoPush });
  });

  it("drops the snapshots on reset", () => {
    expect(reset(nativeGate())).not.toHaveProperty("repoProfiles");
  });
});

describe("start profiles after /clear", () => {
  const started = (): LoadedGate => nativeGate({ active: ["git-write"], repoProfiles: {} });

  it("switches a native config's start profiles on again after a reset", () => {
    const g = withConfig(reset(started()), nativeResult(["git-write"]));
    expect(g.active).toStrictEqual(["git-write"]);
    expect(g.config).toStrictEqual(nativeResult(["git-write"]));
  });

  it("switches them on after several resets in a row", () => {
    const g = withConfig(reset(reset(started())), nativeResult(["git-write"]));
    expect(g.active).toStrictEqual(["git-write"]);
  });

  it("leaves them off when the config loaded after the reset is in mod mode", () => {
    const g = withConfig(reset(started()), okResult({ startProfiles: ["git-write"] }));
    expect(g.active).toStrictEqual([]);
  });

  it("leaves an unstarted gate's active list to start()", () => {
    const g = withConfig({ active: [], started: false }, nativeResult(["git-write"]));
    expect(g.active).toStrictEqual([]);
  });

  it("adds a start profile only once", () => {
    const g = withConfig({ active: ["git-write"], started: true }, nativeResult(["git-write"]));
    expect(g.active).toStrictEqual(["git-write"]);
  });

  it("returns a loaded gate as the same object", () => {
    const g = nativeGate();
    expect(withConfig(g, nativeResult(["git-write"]))).toBe(g);
  });
});
