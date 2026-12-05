import { describe, expect, it } from "vitest";
import { checkAssignment, effectiveSet } from "../plugin/hooks/assignment";
import {
  availableProfiles,
  bindAssignment,
  effectiveInput,
  gateOff,
  heldBy,
  reset,
  start,
  statusText,
  withConfig,
} from "../plugin/hooks/commands";
import type { LoadedGate } from "../plugin/hooks/commands";
import type { Profile } from "../plugin/hooks/policy";
import { gitWrite, nativeGate, nativeResult, okResult, repoPush } from "./commands-fixtures";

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
    expect(statusText(nativeGate())).toContain("Active profiles: repo-push (Push from this repo)");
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
