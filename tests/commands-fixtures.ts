import { builtinProfiles } from "../plugin/hooks/builtin-profiles";
import { parseRule } from "../plugin/hooks/config";
import type { LoadResult } from "../plugin/hooks/config";
import type { GateState, LoadedGate } from "../plugin/hooks/commands";
import type { BaseMode, Profile, Rule, RuleSet } from "../plugin/hooks/policy";

type Issues = Extract<LoadResult, { ok: false }>["errors"];

const CONFIG_PATH = "/home/me/.config/mode-gate/config.json";
const LOG_DIR = "/repo/logs";

// Rules are parsed as config.ts parses them, so `raw` and `arg` match a real load.
function rule(raw: string): Rule {
  const parsed = parseRule(raw);
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.rule;
}

const rules = (raws: readonly string[]): Rule[] => raws.map(rule);

const builtin = builtinProfiles["git-write"];

// Built from the shipped data, so the pinned /gate-on output fails on any drift.
export const gitWrite: Profile = {
  name: "git-write",
  ...builtin,
  allow: rules(builtin.allow),
  ask: rules(builtin.ask),
  deny: rules(builtin.deny),
};

const defaultBaseline: RuleSet = {
  name: "baseline",
  allow: rules(["Read", "Grep", "Bash(git status)"]),
  ask: rules(["Bash(git pull)"]),
  deny: rules(["Bash(rm -rf *)"]),
};

const emptyBaseline = (): RuleSet => ({ name: "baseline", allow: [], ask: [], deny: [] });

export function okResult(
  options: {
    profiles?: Record<string, Profile>;
    proposals?: Record<string, Profile>;
    baseline?: RuleSet;
    warnings?: Issues;
    configPath?: string;
    startProfiles?: string[];
    base?: BaseMode;
  } = {},
): LoadResult {
  const {
    profiles = { "git-write": gitWrite },
    proposals = {},
    baseline = defaultBaseline,
    warnings = [],
    configPath = CONFIG_PATH,
    startProfiles = [],
    base = "mod",
  } = options;
  return {
    ok: true,
    setUp: true,
    base,
    config: { baseline, profiles, proposals, redirectHints: {} },
    configPath,
    logDir: LOG_DIR,
    startProfiles,
    warnings,
  };
}

// configPath is left out unless given, as a load without a resolvable path leaves it out.
export function failedResult(options: {
  errors: Issues;
  warnings?: Issues;
  configPath?: string;
}): LoadResult {
  const { errors, warnings = [], configPath } = options;
  return {
    ok: false,
    errors,
    baseline: emptyBaseline(),
    ...(configPath === undefined ? {} : { configPath }),
    logDir: LOG_DIR,
    startProfiles: [],
    warnings,
  };
}

export function notSetUpResult(
  options: {
    warnings?: Issues;
    configPath?: string;
    profiles?: Record<string, Profile>;
    proposals?: Record<string, Profile>;
    startProfiles?: string[];
  } = {},
): LoadResult {
  const {
    warnings = [],
    configPath = CONFIG_PATH,
    profiles = {},
    proposals = {},
    startProfiles = [],
  } = options;
  return {
    ok: true,
    setUp: false,
    base: "native",
    config: { baseline: emptyBaseline(), profiles, proposals, redirectHints: {} },
    configPath,
    logDir: LOG_DIR,
    startProfiles,
    warnings,
  };
}

// A repo profile from .mode-gate.json, as /gate-on snapshots it in native mode.
export const repoPush: Profile = {
  name: "repo-push",
  description: "Push from this repo",
  delegable: true,
  allow: rules(["Bash(git push *)"]),
  ask: [],
  deny: [],
};

// A native user file that proposes repo-push, as the fresh load reads .mode-gate.json.
export const nativeResult = (startProfiles: string[] = []): LoadResult =>
  okResult({
    base: "native",
    baseline: emptyBaseline(),
    proposals: { "repo-push": repoPush },
    startProfiles,
  });

// A native gate after /gate-on switched repo-push on: its snapshot is stored and active.
export function nativeGate(overrides: Partial<GateState> = {}): LoadedGate {
  return {
    config: nativeResult(),
    active: ["repo-push"],
    started: true,
    repoProfiles: { "repo-push": repoPush },
    ...overrides,
  };
}

// A gate after a start, with every field set.
export function fullGate(overrides: Partial<GateState> = {}): GateState {
  return {
    config: okResult(),
    active: ["git-write"],
    started: true,
    headless: false,
    logFailing: "write failed",
    skills: { main: ["review"], "agent-1": ["plan"] },
    assignments: { "agent-1": { parent: "main", profiles: ["git-write"] } },
    pending: { "call-2": { requested: ["git-write"], caller: "main" } },
    ...overrides,
  };
}

// Origins that may not switch profiles; /gate-on and /gate-off run the same rows.
export const refusedKinds: readonly string[] = [
  "channel",
  "peer",
  "peer-send-message",
  "scheduled-trigger",
  "coordinator",
  "plugin",
  "task-notification",
  "projects-relay",
  "observer",
  "observer-activity",
  "auto-continuation",
  "unclassified",
  "slack-ping",
  "not-a-kind-yet",
];
