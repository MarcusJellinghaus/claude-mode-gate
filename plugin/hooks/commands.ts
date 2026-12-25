import type { Issue, LoadResult } from "./config";
import type { BaseMode, Profile, RuleSet } from "./policy";

// Pure: no `$`, no I/O.

/** The shape of `$.state` key `gate`, plain JSON, written only through `update`. */
export interface GateState {
  config?: LoadResult;
  active: string[];
  started: boolean;
  headless?: boolean;
  // Why the last log write failed; absent while writes succeed.
  logFailing?: string;
  assignments?: Record<string, { parent: string; profiles: string[] }>;
  pending?: Record<string, { requested: string[]; caller: string }>;
  // True only when the session.start version check passed.
  versionOk?: boolean;
  // Repo profiles /gate-on switched on in native mode, as they were then: later file edits
  // cannot widen them.
  repoProfiles?: Record<string, Profile>;
  // Per loop ("main" or an agent id), the last skills it ran, newest first.
  skills?: Record<string, string[]>;
}

/** A gate whose config is stored, as every hook sees it after the lazy load. */
export type LoadedGate = GateState & { config: LoadResult };

const initial = (): GateState => ({ active: [], started: false });

/**
 * One function for every session.start path: a full start, a hot reload and a rejected load.
 * Only the first start switches the start profiles on, so a hot reload keeps what /gate-off left.
 * A hot reload keeps the session's state and its config; headless and versionOk follow the new start.
 * versionOk is written only when given: the session.start .catch omits it.
 */
export function start(
  gate: GateState | undefined,
  config: LoadResult | undefined,
  headless: boolean,
  versionOk?: boolean,
): GateState {
  const base = gate ?? initial();
  const checked = versionOk === undefined ? {} : { versionOk };
  if (base.started || config === undefined) return { ...base, headless, ...checked };
  return {
    ...base,
    config,
    active: [...config.startProfiles],
    started: true,
    headless,
    ...checked,
  };
}

/**
 * The state after /clear: no profile active. Built from a whitelist, so a key added to GateState
 * is dropped on reset unless kept here.
 */
export function reset(gate: GateState | undefined): GateState {
  const kept: GateState = { active: [], started: true };
  if (gate?.logFailing !== undefined) kept.logFailing = gate.logFailing;
  if (gate?.headless !== undefined) kept.headless = gate.headless;
  if (gate?.versionOk !== undefined) kept.versionOk = gate.versionOk;
  return kept;
}

/** Sets or clears the log failure reason; the same gate comes back when nothing changes, so nothing is written. */
export function withLogFailing(gate: GateState | undefined, reason: string | undefined): GateState {
  const base = gate ?? initial();
  if (base.logFailing === reason) return base;
  if (reason !== undefined) return { ...base, logFailing: reason };
  const cleared = { ...base };
  delete cleared.logFailing;
  return cleared;
}

const SKILL_HISTORY = 5;

/** Puts a skill first in its loop's history, keeping the newest 5; returns a new gate. */
export function withSkill(gate: GateState | undefined, loop: string, skill: string): GateState {
  const base = gate ?? initial();
  // Own keys only, so an agent id such as __proto__ is stored, not resolved.
  const skills = Object.entries(base.skills ?? {});
  const old = new Map(skills).get(loop);
  // State read from disk is not trusted to hold an array.
  const list = [skill, ...(Array.isArray(old) ? old : [])].slice(0, SKILL_HISTORY);
  const others = skills.filter(([key]) => key !== loop);
  return { ...base, skills: Object.fromEntries([...others, [loop, list]]) };
}

const isLoaded = (gate: GateState | undefined): gate is LoadedGate => gate?.config !== undefined;

/**
 * The lazy load: a stored config wins, so config edits apply only after a reset.
 * A loaded gate comes back as the same object, so the writer can tell nothing changed.
 * A started gate without a config has been reset (/clear), so a native config switches its
 * start profiles on again.
 */
export function withConfig(gate: GateState | undefined, config: LoadResult): LoadedGate {
  if (isLoaded(gate)) return gate;
  const base = gate ?? initial();
  if (!base.started || modeOf(config) !== "native") return { ...base, config };
  const added = config.startProfiles.filter((name) => !base.active.includes(name));
  return { ...base, config, active: [...base.active, ...added] };
}

/**
 * Stores a fresh load after /gate-setup wrote the file; repo profiles, native-only, are switched
 * off, since the reload always ends in mod mode or a failed load.
 * Always a new object, so transact writes and the band redraws.
 */
export function replaceConfig(gate: GateState | undefined, config: LoadResult): LoadedGate {
  const { repoProfiles, ...base } = gate ?? initial();
  const repo = Object.keys(repoProfiles ?? {});
  return { ...base, config, active: base.active.filter((name) => !repo.includes(name)) };
}

/** The one reader of the loader's not-set-up signal. */
export function notSetUp(result: LoadResult): boolean {
  return result.ok && !result.setUp;
}

/** The base mode a stored or fresh load runs in; a failed or pre-native load is mod, the stricter side. */
export function modeOf(result: LoadResult): BaseMode {
  return result.ok && result.base === "native" ? "native" : "mod";
}

/** What a command returns: the state to write and the text to show. */
export interface Outcome {
  gate: GateState;
  message: string;
}

/** What a command's .catch shows: the handler failed before or during its one write. */
export function failureText(command: string): string {
  return `mode-gate: /${command} failed, nothing changed.`;
}

// `all` is /gate-off's keyword and `baseline` a top-level key; neither can name a profile.
const RESERVED: readonly string[] = ["all", "baseline"];

/** Splits command arguments on whitespace into distinct profile names, in order. */
export function parseNames(args: string): string[] {
  return [...new Set(args.split(/\s+/).filter((name) => name !== ""))];
}

/**
 * Whether a command's origin may switch profiles. An allowlist: an origin not known today is
 * refused. A headless sdk run keeps its starting profiles.
 */
export function mayToggle(kind: string, headless: boolean | undefined): boolean {
  return kind === "composer" || kind === "bridge" || (kind === "sdk" && headless !== true);
}

function refusal(command: string, kind: string, headless: boolean | undefined): string {
  const origin = kind === "sdk" && headless === true ? "headless run" : `origin ${kind}`;
  return `Not switched: /${command} works only from the prompt (${origin}). Nothing changed.`;
}

// Own keys only, so `constructor` or `__proto__` never resolve through the prototype chain.
function findProfile(profiles: Record<string, Profile>, name: string): Profile | undefined {
  // eslint-disable-next-line security/detect-object-injection -- guarded by Object.hasOwn
  return Object.hasOwn(profiles, name) ? profiles[name] : undefined;
}

// A failed load has a baseline but no profiles. Stored profiles win over the snapshots.
function loaded(gate: LoadedGate): { baseline: RuleSet; profiles: Record<string, Profile> } {
  const result = gate.config;
  const base = result.ok ? result.config : { baseline: result.baseline, profiles: {} };
  return { baseline: base.baseline, profiles: { ...gate.repoProfiles, ...base.profiles } };
}

// The snapshots minus the switched-off names; the key goes when none is left.
function withoutSnapshots(gate: LoadedGate, names: readonly string[]): LoadedGate {
  const { repoProfiles, ...rest } = gate;
  const kept = Object.entries(repoProfiles ?? {}).filter(([name]) => !names.includes(name));
  return kept.length === 0 ? rest : { ...rest, repoProfiles: Object.fromEntries(kept) };
}

/** The mod's allow rules removed; deny and ask lists kept. */
export function dropAllows<T extends RuleSet>(sets: readonly T[]): T[] {
  return sets.map((set) => ({ ...set, allow: [] }));
}

/**
 * The profiles a caller holds and may hand on: the main session's active ones, a subagent's own
 * assignment, else none. An agent id is never taken for the main session, whatever it spells.
 */
export function heldBy(gate: GateState, agentId: string | undefined): string[] {
  if (agentId === undefined) return gate.active;
  // Own keys only, so __proto__ or constructor never resolve to an entry.
  const entry = new Map(Object.entries(gate.assignments ?? {})).get(agentId);
  // State read from disk is not trusted to hold an array.
  return Array.isArray(entry?.profiles) ? entry.profiles : [];
}

/**
 * What assignment.ts's effectiveSet needs for a caller. Every subagent gets `assigned`, so no
 * subagent sees the main session's allow lists.
 */
export function effectiveInput(
  gate: LoadedGate,
  agentId: string | undefined,
): {
  baseline: RuleSet;
  profiles: Record<string, Profile>;
  active: string[];
  assigned?: string[];
} {
  const { baseline, profiles } = loaded(gate);
  const base = { baseline, profiles, active: gate.active };
  return agentId === undefined ? base : { ...base, assigned: heldBy(gate, agentId) };
}

/**
 * The profiles that could still help a caller: for the main session the ones not switched on;
 * for a bound subagent the ones its parent holds and it lacks, plus the non-delegable ones.
 */
export function availableProfiles(gate: LoadedGate, agentId: string | undefined): Profile[] {
  const all = Object.values(loaded(gate).profiles);
  if (agentId === undefined) return all.filter((p) => !gate.active.includes(p.name));
  const bound = new Map(Object.entries(gate.assignments ?? {}));
  const entry = bound.get(agentId);
  if (entry === undefined) return [];
  const parentHeld = parentHolds(gate, bound.has(entry.parent), entry.parent);
  const own = heldBy(gate, agentId);
  return all.filter((p) => !p.delegable || (parentHeld.includes(p.name) && !own.includes(p.name)));
}

// The stored parent `main` is the main session only when no agent of that id is bound. Hint
// text only: an unbound agent named `main` is taken for the main session here.
function parentHolds(gate: GateState, parentBound: boolean, parent: string): string[] {
  if (parentBound) return heldBy(gate, parent);
  return parent === "main" ? heldBy(gate, undefined) : [];
}

/**
 * Whether a call starts a subagent: the Agent tool, or its old name Task; exact names, so
 * TaskCreate and the like never count.
 */
export function isAgentCall(toolName: unknown): boolean {
  return toolName === "Agent" || toolName === "Task";
}

/** The Agent call's own prompt field, unknown as the engine gives it; never an inherited one. */
export function promptOf(input: unknown): unknown {
  if (typeof input !== "object" || input === null) return undefined;
  return Object.entries(input).find(([key]) => key === "prompt")?.[1];
}

/**
 * Keeps an allowed Agent call's request under its tool_use_id until agent.spawn binds it.
 * An existing record stays and the same gate comes back, so the writer writes nothing.
 */
export function recordPending(
  gate: GateState | undefined,
  toolUseId: string,
  requested: string[],
  caller: string,
): GateState {
  const base = gate ?? initial();
  const pending = base.pending ?? {};
  if (Object.hasOwn(pending, toolUseId)) return base;
  // fromEntries defines own keys, so an id such as __proto__ is stored, not resolved.
  const record = { requested, caller };
  return {
    ...base,
    pending: Object.fromEntries([...Object.entries(pending), [toolUseId, record]]),
  };
}

/**
 * Links a started subagent to the pending request of the Agent call that spawned it, never by
 * order and never twice. The grant is cut to what the spawning caller holds now.
 */
export function bindAssignment(
  gate: GateState | undefined,
  spawn: {
    toolUseId: string;
    agentId: string | undefined;
    parentAgentId: string | undefined;
    resume: boolean;
  },
): GateState {
  const base = gate ?? initial();
  const { toolUseId, agentId, parentAgentId } = spawn;
  if (agentId === undefined || agentId === "" || toolUseId === "" || spawn.resume) return base;
  const pending = Object.entries(base.pending ?? {});
  const record = new Map(pending).get(toolUseId);
  if (record?.caller !== (parentAgentId ?? "main")) return base;
  const assignments = base.assignments ?? {};
  if (Object.hasOwn(assignments, agentId)) return base;
  // The held set comes from parentAgentId, never from the stored caller string.
  const held = heldBy(base, parentAgentId);
  // State read from disk is not trusted to hold an array.
  const { requested } = record;
  const profiles = Array.isArray(requested) ? requested.filter((n) => held.includes(n)) : [];
  return {
    ...base,
    assignments: Object.fromEntries([
      ...Object.entries(assignments),
      [agentId, { parent: record.caller, profiles }],
    ]),
    pending: Object.fromEntries(pending.filter(([id]) => id !== toolUseId)),
  };
}

/**
 * The deny text for an invalid assignment, naming who can fix it; undefined when every requested
 * name is fine. Headless, nobody can run /gate-on, so the main-session text does not offer it.
 */
export function assignmentDenyText(
  found: {
    notHeld: readonly string[];
    nonDelegable: readonly string[];
    unknown: readonly string[];
  },
  subagent: boolean,
  headless: boolean,
): string | undefined {
  const { notHeld, nonDelegable, unknown } = found;
  const names = (list: readonly string[]): string => list.join(", ");
  const parts: string[] = [];
  if (unknown.length > 0) parts.push(`unknown profiles: ${names(unknown)}`);
  if (nonDelegable.length > 0)
    parts.push(
      `not delegable: ${names(nonDelegable)}; only the main session can do this; hand the step back (the user may need /gate-on ${nonDelegable.join(" ")} there)`,
    );
  if (notHeld.length > 0) parts.push(notHeldText(names(notHeld), subagent, headless));
  return parts.length === 0 ? undefined : parts.join(". ");
}

function notHeldText(names: string, subagent: boolean, headless: boolean): string {
  if (subagent) return `not assigned to you: ${names}; stop and report to your parent`;
  const active = `not active in this session: ${names}`;
  return headless ? active : `${active} (the user can switch them on with /gate-on)`;
}

function line(label: string, names: readonly string[]): string | undefined {
  return names.length === 0 ? undefined : `${label}: ${names.join(", ")}`;
}

function lines(...parts: (string | undefined)[]): string {
  return parts.filter((part) => part !== undefined).join("\n");
}

const namesOrNone = (names: readonly string[]): string =>
  names.length === 0 ? "none" : names.join(", ");

function summary(p: Profile): string[] {
  const raws = (list: Profile["allow"]) => list.map((r) => r.raw);
  const parts = [
    line(`${p.name} allows`, raws(p.allow)),
    line(`${p.name} asks`, raws(p.ask)),
    line(`${p.name} denies`, raws(p.deny)),
  ].filter((part) => part !== undefined);
  return parts.length === 0 ? [`${p.name} adds no rules`] : parts;
}

function classify(
  names: readonly string[],
  profiles: Record<string, Profile>,
): { found: Profile[]; unknown: string[]; reserved: string[] } {
  const found: Profile[] = [];
  const unknown: string[] = [];
  const reserved: string[] = [];
  for (const name of names) {
    const profile = findProfile(profiles, name);
    if (RESERVED.includes(name)) reserved.push(name);
    else if (profile) found.push(profile);
    else unknown.push(name);
  }
  return { found, unknown, reserved };
}

function proposalNote(names: readonly string[]): string | undefined {
  if (names.length === 0) return undefined;
  return `${names.join(", ")}: project profiles in .mode-gate.json are proposals; copy them into your user config to use them.`;
}

type LoadedConfig = Extract<LoadResult, { ok: true }>["config"];

// What /gate-on can switch on. A found profile outside `stored` comes from the fresh load and
// is stored as a snapshot.
interface Lookup {
  stored: Record<string, Profile>;
  profiles: Record<string, Profile>;
  available: string[];
  note: (unknown: readonly string[]) => string | undefined;
}

const NOTHING_ON = "Nothing switched on.";

function modLookup(config: LoadedConfig): Lookup {
  const { profiles, proposals } = config;
  return {
    stored: profiles,
    profiles,
    available: Object.keys(profiles),
    note: (unknown) => proposalNote(unknown.filter((name) => Object.hasOwn(proposals, name))),
  };
}

// Stored profiles, then active snapshots, then the fresh repo profiles no stored name shadows.
function nativeLookup(gate: LoadedGate, config: LoadedConfig, fresh: LoadResult): Lookup {
  const stored = config.profiles;
  const proposals = fresh.ok ? Object.entries(fresh.config.proposals) : [];
  const free = proposals.filter(([name]) => !Object.hasOwn(stored, name));
  return {
    stored,
    profiles: { ...Object.fromEntries(free), ...loaded(gate).profiles },
    available: [...Object.keys(stored), ...free.map(([name]) => `${name} (repo)`)],
    note: (unknown) => (unknown.length === 0 ? undefined : projectWarnings(fresh)),
  };
}

// A broken .mode-gate.json only warns, so its warnings explain why a repo profile is missing.
function projectWarnings(fresh: LoadResult): string | undefined {
  const found = fresh.warnings.filter((issue) => issue.source === "project");
  return found.length === 0 ? undefined : lines(...found.map((i) => issueLine("Warning", i)));
}

function withSnapshots(gate: GateState, added: readonly Profile[]): GateState {
  if (added.length === 0) return gate;
  const kept = Object.entries(gate.repoProfiles ?? {});
  const repoProfiles = Object.fromEntries([...kept, ...added.map((p) => [p.name, p] as const)]);
  return { ...gate, repoProfiles };
}

function gateOnText(gate: GateState, args: string, lookup: Lookup): Outcome {
  const available = `Available: ${namesOrNone(lookup.available)}`;
  const names = parseNames(args);
  if (names.length === 0)
    return { gate, message: lines("Usage: /gate-on <profile>...", available) };
  const { found, unknown, reserved } = classify(names, lookup.profiles);
  if (unknown.length > 0 || reserved.length > 0) {
    const message = lines(
      line("Unknown", unknown),
      line("Reserved", reserved),
      available,
      lookup.note(unknown),
      NOTHING_ON,
    );
    return { gate, message };
  }
  const added = found.filter((p) => !gate.active.includes(p.name));
  const already = found.filter((p) => gate.active.includes(p.name)).map((p) => p.name);
  const active = [...gate.active, ...added.map((p) => p.name)];
  const message = lines(
    line(
      "Switched on",
      added.map((p) => p.name),
    ),
    ...added.flatMap(summary),
    line("Already active", already),
    line("Active", active),
  );
  const snapshots = added.filter((p) => !Object.hasOwn(lookup.stored, p.name));
  return { gate: withSnapshots({ ...gate, active }, snapshots), message };
}

// A failed fresh load refuses every name it would have had to supply.
function freshFailure(gate: LoadedGate, args: string, fresh: LoadResult): string | undefined {
  if (fresh.ok) return undefined;
  const { profiles } = loaded(gate);
  const missing = parseNames(args).filter(
    (name) => !RESERVED.includes(name) && !findProfile(profiles, name),
  );
  if (missing.length === 0) return undefined;
  const first = fresh.errors.slice(0, 1).map((issue) => issueLine("Error", issue));
  return lines(...first, NOTHING_ON);
}

/**
 * Handles /gate-on. All-or-nothing: any bad name leaves `active` as it was. `fresh` is a load from
 * the current session root: in native mode it supplies the repo profiles.
 */
export function gateOn(gate: LoadedGate, args: string, kind: string, fresh: LoadResult): Outcome {
  if (!mayToggle(kind, gate.headless))
    return { gate, message: refusal("gate-on", kind, gate.headless) };
  const result = gate.config;
  if (!result.ok)
    return { gate, message: "Config failed to load, nothing switched on. Run /gate-check." };
  if (modeOf(result) === "mod") return gateOnText(gate, args, modLookup(result.config));
  const failure = freshFailure(gate, args, fresh);
  if (failure !== undefined) return { gate, message: failure };
  return gateOnText(gate, args, nativeLookup(gate, result.config, fresh));
}

const OFF_USAGE = "Usage: /gate-off <profile>... | all";

const activeLine = (active: readonly string[]): string => `Active: ${namesOrNone(active)}`;

function allOff(gate: LoadedGate): Outcome {
  const was = line("Switched off", gate.active) ?? "Nothing was active";
  const off = withoutSnapshots(gate, gate.active);
  return { gate: { ...off, active: [] }, message: lines(was, activeLine([])) };
}

// A name in `active` is always known, so a profile dropped from the config can still be switched off.
function gateOffText(gate: LoadedGate, names: readonly string[]): Outcome {
  const { active } = gate;
  const { profiles } = loaded(gate);
  const unknown = names.filter((n) => !active.includes(n) && !findProfile(profiles, n));
  if (unknown.length > 0) {
    const message = lines(line("Unknown", unknown), activeLine(active), "Nothing switched off.");
    return { gate, message };
  }
  const off = names.filter((n) => active.includes(n));
  const rest = active.filter((n) => !off.includes(n));
  const message = lines(
    line("Switched off", off),
    line(
      "Not active",
      names.filter((n) => !active.includes(n)),
    ),
    activeLine(rest),
  );
  return { gate: { ...withoutSnapshots(gate, off), active: rest }, message };
}

/**
 * Handles /gate-off. All-or-nothing like gateOn; it changes `active` and drops the repo-profile
 * snapshots it switches off.
 */
export function gateOff(gate: LoadedGate, args: string, kind: string): Outcome {
  if (!mayToggle(kind, gate.headless))
    return { gate, message: refusal("gate-off", kind, gate.headless) };
  if (notSetUp(gate.config) && gate.active.length === 0)
    return { gate, message: "Nothing is active (native mode, no user file)." };
  const names = parseNames(args);
  const usage = { gate, message: lines(OFF_USAGE, activeLine(gate.active)) };
  if (names.length === 0) return usage;
  if (names.includes("all")) return names.length === 1 ? allOff(gate) : usage;
  return gateOffText(gate, names);
}

/** The profile names a transition took out of `active`, so /gate-off can revoke their delegated copies. */
export function switchedOff(before: GateState, after: GateState): string[] {
  return before.active.filter((n) => !after.active.includes(n));
}

function issueLine(label: "Error" | "Warning", issue: Issue): string {
  const where = issue.path === "" ? issue.source : `${issue.source} ${issue.path}`;
  return `${label}: ${where}: ${issue.message}`;
}

function baselineLine(result: LoadResult): string {
  if (modeOf(result) === "native")
    return "Base: native (Claude Code's own permissions; no baseline)";
  if (!result.ok) return "Baseline: empty (config failed)";
  const { allow, ask, deny } = result.config.baseline;
  return `Baseline: ${String(allow.length)} allow, ${String(ask.length)} ask, ${String(deny.length)} deny rules`;
}

function activeProfiles(gate: LoadedGate): string {
  const { profiles } = loaded(gate);
  const describe = (name: string): string =>
    `${name} (${findProfile(profiles, name)?.description ?? "not defined"})`;
  return `Active profiles: ${namesOrNone(gate.active.map(describe))}`;
}

// The state word of a usable load: what /gate-status says for "loaded", /gate-check for "valid".
function okState(result: LoadResult, word: string): string {
  if (notSetUp(result)) return "no file, native mode";
  return modeOf(result) === "native" ? `${word}, native mode` : word;
}

function configState(result: LoadResult): string {
  return result.ok ? okState(result, "loaded") : "failed";
}

// Without a home folder logDir is empty and nothing can be written, so no path is shown.
function logLine(gate: LoadedGate, log: string): string {
  if (gate.config.logDir === "") return "Log: failing (no home folder)";
  if (gate.logFailing !== undefined) return `Log: failing (${gate.logFailing}), ${log}`;
  return `Log: on, ${log}`;
}

/**
 * The /gate-status text, the same for every origin; it never shows per-profile source files.
 * `log` is the current log file, or the folder when no file exists yet.
 */
export function statusText(gate: LoadedGate, log: string): string {
  const result = gate.config;
  const errors = result.ok ? [] : result.errors.map((i) => issueLine("Error", i));
  const warnings = result.warnings.map((i) => issueLine("Warning", i));
  return lines(
    baselineLine(result),
    activeProfiles(gate),
    `Config: ${result.configPath ?? "unknown path"} (${configState(result)})`,
    ...errors,
    ...(warnings.length === 0 ? ["Warnings: none"] : warnings),
    logLine(gate, log),
  );
}

interface Report {
  text: string;
  exitCode: number;
}

/** Validates a fresh load for /gate-check without applying it: no state, no origin check. */
export function checkReport(result: LoadResult): Report {
  const path = result.configPath ?? "unknown path";
  const warnings = result.warnings.map((i) => issueLine("Warning", i));
  if (!result.ok) {
    const errors = result.errors.map((i) => issueLine("Error", i));
    return { text: lines(`Config: ${path} (failed)`, ...errors, ...warnings), exitCode: 1 };
  }
  const text = lines(
    `Config: ${path} (${okState(result, "valid")})`,
    ...(warnings.length === 0 ? ["Warnings: none"] : warnings),
    repoProfilesLine(result),
  );
  return { text, exitCode: 0 };
}

// Native mode can switch repo profiles on, minus those a stored profile shadows; mod mode
// only proposes them.
function repoProfilesLine(result: Extract<LoadResult, { ok: true }>): string | undefined {
  const { profiles, proposals } = result.config;
  const names = Object.keys(proposals);
  if (modeOf(result) === "mod") return line("Proposals", names);
  const free = names.filter((n) => !Object.hasOwn(profiles, n));
  return line("Repo profiles (switch on with /gate-on)", free);
}
