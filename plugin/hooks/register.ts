// Thin event wiring: connects Claude Code events to commands.ts, config.ts and policy.ts.
// Every gating hook must have a .catch handler that fails closed; agent.spawn's passes through,
// and the catch-all command.run has none.
import type {
  CommandRunResult,
  CommandSpec,
  EngineInterface,
  Register,
  ResultOf,
} from "claude-code";
import { update } from "claude-code";
import { checkAssignment, effectiveSet, parseAssignmentMarker, revoke } from "./assignment";
import {
  assignmentDenyText,
  availableProfiles,
  bindAssignment,
  checkReport,
  dropAllows,
  effectiveInput,
  failureText,
  gateOff,
  gateOn,
  heldBy,
  isAgentCall,
  modeOf,
  promptOf,
  recordPending,
  replaceConfig,
  reset,
  start,
  statusText,
  switchedOff,
  withConfig,
  withSkill,
} from "./commands";
import type { GateState, LoadedGate, Outcome } from "./commands";
import { homeDirOf, loadConfig, trustedEnv } from "./config";
import type { LoadDeps, LoadResult } from "./config";
import { versionPasses, versionWarning } from "./engine-version";
import { explainText, parseExplainArgs } from "./explain";
import {
  answerOf,
  callFromToolCall,
  callFromToolCheck,
  catchAction,
  effectiveCeiling,
  gateDecision,
} from "./gate";
import type { GateDeps } from "./gate";
import { checkPaths, guardTargets, redirectHint, toastFor } from "./guards";
import type { GuardContext, PathHit } from "./guards";
import { bandText, whyText } from "./log-format";
import {
  checkContextOf,
  checkLine,
  currentLogFile,
  enqueue,
  expansionsOf,
  logFlushed,
  logSession,
  logged,
  noteExpansion,
  ranSkill,
  readSettings,
  sessionLogTexts,
  spawnLine,
  stampOf,
} from "./log-hooks";
import type { LogWiring } from "./log-hooks";
import {
  agentFields,
  commandFields,
  deniedFields,
  describedFields,
  doneFields,
  judgeFields,
  offeredFields,
  promptFields,
  promptedFields,
  skillFields,
  toolsFields,
} from "./log-lines";
import { candidatesOf, isRooted, resolveField } from "./paths";
import type { StatFn } from "./paths";
import type { BaseMode, Call, GuardResult } from "./policy";
import { RELOAD_FAILED, runSetup } from "./setup";

const GATE_REF = { plugin: "mode-gate", key: "gate" } as const;

const COMMANDS: readonly CommandSpec[] = [
  {
    name: "gate-on",
    description: "Switch permission profiles on",
    argumentHint: "<profile>...",
    immediate: true,
  },
  {
    name: "gate-off",
    description: "Switch permission profiles off",
    argumentHint: "<profile>... | all",
    immediate: true,
  },
  {
    name: "gate-status",
    description: "Show the baseline, active profiles and config",
    immediate: true,
  },
  { name: "gate-check", description: "Validate the config without applying it", immediate: true },
  {
    name: "gate-why",
    description: "Show the last verdicts and the rule that decided them",
    argumentHint: "[n]",
    immediate: true,
  },
  {
    name: "gate-explain",
    description: "Dry run one call and show the verdict and the rule chain",
    argumentHint: "[--agent <id>] <tool> <input>",
    immediate: true,
  },
  // Not immediate, so the engine honours isTextDisplayOnly on its answer.
  {
    name: "gate-setup",
    description: "Build a starter config from your Claude Code permission rules",
    argumentHint: "[write|add] [name]",
  },
];

type Untrusted = LoadDeps["untrustedEnv"];
const ALL_UNTRUSTED: Untrusted = [
  "MODE_GATE_PROFILES",
  "MODE_GATE_CONFIG",
  "XDG_CONFIG_HOME",
  "HOME",
  "USERPROFILE",
  "MODE_GATE_MACHINE",
  "COMPUTERNAME",
  "HOSTNAME",
];

// The names a repo's own settings set are not trusted; a read that fails trusts none.
async function untrustedEnv($: EngineInterface): Promise<Untrusted> {
  try {
    const project = await $.settings.read({ source: "project" });
    const local = await $.settings.read({ source: "local" });
    const sets = [project, local].map((s) => s["env"]);
    return ALL_UNTRUSTED.filter((name) =>
      sets.some((env) => typeof env === "object" && env !== null && Object.hasOwn(env, name)),
    );
  } catch {
    return ALL_UNTRUSTED;
  }
}

// The one loader helper: what loadConfig reads, from `$`.
async function loadDeps($: EngineInterface): Promise<LoadDeps> {
  return {
    env: {
      MODE_GATE_PROFILES: await $.env.get("MODE_GATE_PROFILES"),
      MODE_GATE_CONFIG: await $.env.get("MODE_GATE_CONFIG"),
      XDG_CONFIG_HOME: await $.env.get("XDG_CONFIG_HOME"),
      HOME: await $.env.get("HOME"),
      USERPROFILE: await $.env.get("USERPROFILE"),
      MODE_GATE_MACHINE: await $.env.get("MODE_GATE_MACHINE"),
      COMPUTERNAME: await $.env.get("COMPUTERNAME"),
      HOSTNAME: await $.env.get("HOSTNAME"),
    },
    untrustedEnv: await untrustedEnv($),
    readFile: async (p) => ((await $.fs.exists(p)) ? $.fs.read(p) : undefined),
    cwd: await $.session.root(),
  };
}

// Reads the engine version, warns once when it is below the floor or unknown, and returns whether it passed.
async function checkVersion($: EngineInterface): Promise<boolean> {
  let found: { version: string; base?: string } | undefined;
  let ok: boolean;
  try {
    // The engine requires `$` calls spelled in full, so no optional call: a build without
    // $.session.version throws synchronously here, inside the try.
    found = await $.session.version();
    // A null answer from another plugin throws in versionPasses and lands in the catch below.
    ok = versionPasses(found);
  } catch {
    found = undefined;
    ok = false;
  }
  if (!ok) {
    try {
      $.ui.log(versionWarning(found));
    } catch {
      // Only a synchronous throw lands here; the state write must still happen.
    }
  }
  return ok;
}

// The one writer of `gate`: update hands `step` the value it writes over, retrying on a miss.
// A step that hands back the value it was given changes nothing, so it writes nothing:
// a refused switch or a status with the config stored fires no `state.set`.
async function transact(
  $: EngineInterface,
  step: (g: GateState | undefined) => Outcome,
): Promise<string> {
  const { value } = await $.state.get(GATE_REF);
  const first = step(value);
  if (first.gate === value) return first.message;
  let message = first.message;
  await update($, GATE_REF, (g) => {
    const o = step(g);
    message = o.message;
    return o.gate;
  });
  return message;
}

// Loads the config once per gate: a stored config wins; never per call.
async function loadedGate($: EngineInterface): Promise<LoadedGate> {
  const { value } = await $.state.get(GATE_REF);
  if (value?.config !== undefined) return withConfig(value, value.config);
  const config = await loadConfig(await loadDeps($));
  let loaded = withConfig(value, config);
  await transact($, (g) => {
    loaded = withConfig(g, config);
    return { gate: loaded, message: "" };
  });
  return loaded;
}

const statOf =
  ($: EngineInterface): StatFn =>
  (p) =>
    $.fs.stat(p, { resolve: true });

const isRootedString = (p: string | undefined): p is string => p !== undefined && isRooted(p);

// Where a rooted spelling lands; undefined when the walk cannot tell.
async function realPathOf(p: string, stat: StatFn): Promise<string | undefined> {
  const r = await resolveField(p, stat);
  return "realPath" in r && isRooted(r.realPath) ? r.realPath : undefined;
}

// Each rooted spelling, then where it lands; a relative or empty value would make every
// relative path "cannot verify", and an unverifiable walk adds nothing.
async function withRealPaths(
  paths: readonly (string | undefined)[],
  stat: StatFn,
): Promise<string[]> {
  const spelled = paths.filter(isRootedString);
  const real = await Promise.all(spelled.map((p) => realPathOf(p, stat)));
  return [...spelled, ...real.filter(isRootedString)];
}

// Rebuilt per covered call, never stored. A repo-set HOME is withheld, as in the loader.
async function guardContext($: EngineInterface, config: LoadResult): Promise<GuardContext> {
  const stat = statOf($);
  const deps = await loadDeps($);
  const home = homeDirOf(trustedEnv(deps.env, deps.untrustedEnv).env);
  const root = await $.session.root();
  const cwd = await $.session.cwd();
  // Unfiltered: it only adds project folders.
  const mcp = await $.env.get("MCP_CODER_PROJECT_DIR");
  // The root is walked once: its realPath is a project folder and anchors "inside the project".
  const rootReal = isRooted(root) ? await realPathOf(root, stat) : undefined;
  const others = await withRealPaths([cwd, mcp], stat);
  const rooted = isRooted(root) ? [root] : [];
  return {
    projectDirs: [...rooted, ...others, ...(rootReal === undefined ? [] : [rootReal])],
    rootRealPath: rootReal,
    homeDirs: await withRealPaths([home], stat),
    configFiles: await withRealPaths([config.configPath], stat),
    logDirs: await withRealPaths([config.logDir], stat),
  };
}

// A failure here rejects, so it reaches the hook's fail-closed catch.
async function pathGuard(
  $: EngineInterface,
  call: Call,
  mode: BaseMode,
  config: LoadResult,
): Promise<PathHit | undefined> {
  const targets = guardTargets(call);
  if (targets === undefined) return undefined;
  if (targets.paths.length === 0) return targets.asks[0];
  const ctx = await guardContext($, config);
  const stat = statOf($);
  const resolved = await Promise.all(
    targets.paths.map(async (path) => {
      const c = candidatesOf(path, ctx.projectDirs, ctx.homeDirs[0]);
      const found =
        "unverifiable" in c ? [] : await Promise.all(c.map((p) => resolveField(p, stat)));
      return { path, resolved: found };
    }),
  );
  return checkPaths({ targets: resolved, asks: targets.asks, ctx, mode });
}

function showToast($: EngineInterface, text: string): void {
  try {
    $.ui.toast(text);
  } catch {
    // An older engine may lack ui.toast; the decision stands.
  }
}

// A config stored before redirectHints existed has none; the default covers it.
function depsFor(gate: LoadedGate, guards: GuardResult[]): GateDeps {
  const hints = gate.config.ok ? gate.config.config.redirectHints : {};
  return {
    effectiveSet: (call) => effectiveSet(effectiveInput(gate, call.agentId)),
    dropAllows,
    guards,
    redirectHint: (command) => redirectHint(command, hints, modeOf(gate.config)),
    availableProfiles: (call) => availableProfiles(gate, call.agentId),
  };
}

// An invalid marker is a deny guard result, so explain and the log see it like a path guard.
function assignmentGuard(
  g: LoadedGate,
  agentId: string | undefined,
  requested: string[],
  headless: boolean,
): GuardResult[] {
  const { profiles } = effectiveInput(g, agentId);
  const text = assignmentDenyText(
    checkAssignment(requested, heldBy(g, agentId), profiles),
    agentId !== undefined,
    headless,
  );
  return text === undefined ? [] : [{ kind: "deny", message: text }];
}

// The guards a call meets, for tool.check and /gate-explain; reads $ but writes nothing.
async function guardList(
  $: EngineInterface,
  g: LoadedGate,
  call: Call,
  mode: BaseMode,
  headless: boolean,
): Promise<{ hit: PathHit | undefined; requested: string[] | undefined; guards: GuardResult[] }> {
  const hit = await pathGuard($, call, mode, g.config);
  const requested = isAgentCall(call.toolName)
    ? parseAssignmentMarker(promptOf(call.input))
    : undefined;
  const guards = [
    ...(hit === undefined ? [] : [hit.result]),
    ...(requested === undefined ? [] : assignmentGuard(g, call.agentId, requested, headless)),
  ];
  return { hit, requested, guards };
}

// Only a call with a non-empty tool_use_id can be bound later; a failed write rejects into the
// fail-closed .catch.
async function recordSpawn($: EngineInterface, call: Call, requested: string[]): Promise<void> {
  const id = call.toolCallId;
  if (id === undefined || id === "") return;
  await transact($, (g) => ({
    gate: recordPending(g, id, requested, call.agentId ?? "main"),
    message: "",
  }));
}

// A rejection only makes insideRoot null; unguarded, it would lose the line.
const rootOf = ($: EngineInterface): Promise<string | undefined> =>
  Promise.resolve()
    .then(() => $.session.root())
    .catch(() => undefined);

// The log queue's view of `$`: this module's own writer and lazy load, so lines from hooks
// that fire before session.start are not lost.
const wiringOf = ($: EngineInterface): LogWiring => ({
  transact: async (step) => {
    await transact($, (g) => ({ gate: step(g), message: "" }));
  },
  gate: () => loadedGate($),
  root: () => rootOf($),
  env: async () => {
    const d = await loadDeps($);
    return trustedEnv(d.env, d.untrustedEnv).env;
  },
});

// Named fields only: Claude Code's verdict is never spread into the line.
const claudeOf = (r: ResultOf["tool.check"]) => ({
  reason: r.reason,
  rule: r.rule,
  hook: r.hook,
  setting: r.setting,
  plugin: r.plugin,
  ceiling: r.ceiling,
});

// Maps the stored gate to the band's plain input; ui.render cannot write state, so no lazy load.
function bandInput(g: GateState | undefined): Parameters<typeof bandText>[0] {
  const c = g?.config;
  const config =
    c === undefined ? "unset" : !c.ok ? "failed" : modeOf(c) === "native" ? "native" : "ok";
  return { config, active: g?.active ?? [], versionOk: g?.versionOk };
}

// Maps the stored gate to explainText's plain flags, as bandInput does for bandText. mode and
// headless come from the caller, so the notes read the same values the decision used.
function explainFlags(
  g: LoadedGate,
  mode: BaseMode,
  headless: boolean,
  agent: boolean,
): Parameters<typeof explainText>[1] {
  return { mode, configOk: g.config.ok, headless, versionOk: g.versionOk, agent };
}

// The dry run of /gate-explain: tool.check's guards and decision with Claude Code's allow
// assumed. An --agent call is judged unbound: assignments and pending records are stripped.
async function explainCall($: EngineInterface, call: Call): Promise<string> {
  const lg = await loadedGate($);
  const mode = modeOf(lg.config);
  const headless = lg.headless === true;
  const g = call.agentId === undefined ? lg : { ...lg, assignments: {}, pending: {} };
  const { guards } = await guardList($, g, call, mode, headless);
  const d = gateDecision({
    call,
    claude: { decision: "allow" },
    mode,
    versionOk: lg.versionOk,
    headless,
    withChain: true,
    deps: depsFor(g, guards),
  });
  return explainText(d, explainFlags(lg, mode, headless, call.agentId !== undefined));
}

// The file is already written, so a failure here must not reach the .catch's "nothing changed".
async function reloadAfterWrite(
  $: EngineInterface,
  shown: CommandRunResult,
): Promise<CommandRunResult> {
  try {
    const config = await loadConfig(await loadDeps($));
    await transact($, (g) => {
      const after = replaceConfig(g, config);
      return { gate: g === undefined ? after : revoke(after, switchedOff(g, after)), message: "" };
    });
    return shown;
  } catch {
    return {
      text: `${RELOAD_FAILED}\n${shown.text ?? ""}`,
      exitCode: 1,
      isTextDisplayOnly: true,
    };
  }
}

/** Wires the session, tool and command hooks to the pure modules; each gating hook fails closed. */
export const register: Register = (on) => {
  // A load that rejects still completes the start's write; only a failed registration reaches .catch.
  // The session line is queued after the write, so it shows the started state.
  on("session.start", async ($, e, next) => {
    const versionOk = await checkVersion($);
    for (const spec of COMMANDS) await $.command.register(spec);
    const config = await loadDeps($)
      .then(loadConfig)
      .catch(() => undefined);
    await transact($, (g) => ({
      gate: start(g, config, !e.isInteractive, versionOk),
      message: "",
    }));
    logSession($, wiringOf($), "start");
    return next(e);
  }).catch(($, e, next) =>
    transact($, (g) => ({ gate: start(g, undefined, !e.isInteractive), message: "" })).then(
      () => next(e),
      () => next(e),
    ),
  );

  on("session.end", async ($, e, next) => {
    await transact($, (g) => ({ gate: reset(g), message: "" }));
    return next(e);
  }).catch(($, e, next) => next(e));

  // Claude Code's deny is never overridden; a pass-through returns its own object.
  // The log line's stamp and context start before next(e); nothing here awaits the log.
  on("tool.check", async ($, e, next) => {
    const stamp = stampOf($);
    const context = checkContextOf($);
    const claude = await next(e);
    const call = callFromToolCheck(e);
    // The engine leaves the approver out when nobody can be asked.
    const logged = {
      call,
      claude: claudeOf(claude),
      approver: e.approver ?? "none",
      readOnly: e.isReadOnly,
    };
    if (claude.decision === "deny") {
      // No gate load here: the line takes the drain's active profiles.
      const facts = { ...logged, decision: { verdict: "deny", source: "claude-code" } } as const;
      enqueue($, wiringOf($), checkLine(stamp, context, facts));
      return claude;
    }
    const g = await loadedGate($);
    const mode = modeOf(g.config);
    const headless = e.approver === undefined;
    // Before gateDecision, so the headless profile probe sees the guards.
    const { hit, requested, guards } = await guardList($, g, call, mode, headless);
    const d = gateDecision({
      call,
      claude,
      ceiling: e.ceiling,
      mode,
      versionOk: g.versionOk,
      headless,
      deps: depsFor(g, guards),
    });
    const toast = toastFor(hit, guards, d, call.toolName);
    if (toast !== undefined) showToast($, toast);
    if (requested !== undefined && d.verdict !== "deny") await recordSpawn($, call, requested);
    const ceiling = effectiveCeiling(e.ceiling, claude.ceiling);
    const facts = { ...logged, decision: d, ceiling, active: g.active };
    enqueue($, wiringOf($), checkLine(stamp, context, facts));
    return d.source === "claude-code" ? claude : answerOf(d);
  }).catch(($, e, next) => catchAction("check", next.called, e.approver !== undefined));

  // Binds the spawn's pending record to the new agent id once next(e) knows it. Its .catch is the
  // one that does not fail closed: on an error the subagent starts unbound, the restrictive side.
  // The agent line is queued after the bind, so it names the profiles bound.
  on("agent.spawn", async ($, e, next) => {
    const stamp = stampOf($);
    const r = await next(e);
    const agentId = r.deny === undefined ? r.agentId : undefined;
    const spawn = {
      toolUseId: e.tool_use_id,
      agentId,
      parentAgentId: e.parentAgentId,
      resume: e.resume !== undefined,
    };
    await transact($, (g) => ({ gate: bindAssignment(g, spawn), message: "" }));
    const { subagentType: agentType, permissionMode, background, fork, parentAgentId } = e;
    const facts = { agentId, agentType, permissionMode, model: r.model, background, fork };
    enqueue($, wiringOf($), spawnLine(stamp, { ...facts, parentAgentId }));
    return r;
  }).catch(($, e, next) => next(e));

  // Never allows on its own: it refuses, or hands the call on to the permission check.
  on("tool.call", { tool: "Bash" }, async ($, e, next) => {
    const g = await loadedGate($);
    const call = callFromToolCall(e);
    const d = gateDecision({
      call,
      claude: { decision: "allow" },
      mode: modeOf(g.config),
      versionOk: g.versionOk,
      headless: false,
      deps: depsFor(g, []),
    });
    if (d.verdict !== "deny") return next(e);
    // An allowed call is logged by its tool.check. A deny is asked of nobody: no approver.
    const facts = { call, decision: d, active: g.active };
    enqueue($, wiringOf($), checkLine(stampOf($), checkContextOf($), facts));
    return { deny: answerOf(d).reason };
  }).catch(($, e, next) => {
    const action = catchAction("call", next.called, false);
    return action === "next" ? next(e) : action;
  });

  // The logging hooks decide nothing: each returns the exact object next(e) gave, and so does
  // its .catch. Registered by name, never by glob, so the floor check sees each event.
  on("classic.PermissionRequest", ($, e, next) =>
    logged($, wiringOf($), e, next, "prompted", () => ({ fields: promptedFields(e) })),
  ).catch(($, e, next) => next(e));
  on("classic.PermissionDenied", ($, e, next) =>
    logged($, wiringOf($), e, next, "denied", () => ({ fields: deniedFields(e) })),
  ).catch(($, e, next) => next(e));
  // A Skill call enters its loop's history once it ran, not at its check: an ask can be refused.
  on("classic.PostToolUse", ($, e, next) =>
    logged($, wiringOf($), e, next, "done", () => ({
      fields: doneFields(e, false),
      after: ranSkill(e),
    })),
  ).catch(($, e, next) => next(e));
  on("classic.PostToolUseFailure", ($, e, next) =>
    logged($, wiringOf($), e, next, "done", () => ({ fields: doneFields(e, true) })),
  ).catch(($, e, next) => next(e));
  // No line of its own: the session line shows the rules an "always allow" click just added.
  on("classic.ConfigChange", async ($, e, next) => {
    const r = await next(e);
    try {
      logSession($, wiringOf($), "config-change");
    } catch {
      // A queue fault costs the line, never the event's answer.
    }
    return r;
  }).catch(($, e, next) => next(e));
  on("classic.UserPromptSubmit", ($, e, next) =>
    logged($, wiringOf($), e, next, "prompt", () => ({ fields: promptFields(e) })),
  ).catch(($, e, next) => next(e));
  on("classic.SubagentStart", ($, e, next) =>
    logged($, wiringOf($), e, next, "agent", () => ({
      fields: agentFields({ agentId: e.agent_id, agentType: e.agent_type }),
    })),
  ).catch(($, e, next) => next(e));
  // Counted before next(e), so a typed /name whose next(e) expands this skill sees it.
  on("skill.prompt", ($, e, next) => {
    noteExpansion(e.skill);
    return logged($, wiringOf($), e, next, "skill", () => ({ fields: skillFields(e) }));
  }).catch(($, e, next) => next(e));
  on("tool.judge", ($, e, next) =>
    logged($, wiringOf($), e, next, "judge", (r) => ({
      fields: judgeFields(e.tool, e.tool_use_id, e.agentId, r),
    })),
  ).catch(($, e, next) => next(e));
  // Only the engine's own raise is the session's tool pool; another plugin's $.tool.list() is not.
  on("tool.list", ($, e, next) =>
    logged($, wiringOf($), e, next, "tools", (r, origin) =>
      "value" in r && r.value !== undefined && origin?.plugin === "engine"
        ? { fields: toolsFields(r.value) }
        : undefined,
    ),
  ).catch(($, e, next) => next(e));
  on("tool.describe", ($, e, next) =>
    logged($, wiringOf($), e, next, "described", (r) => ({
      fields: describedFields(e, r.isDeferred ?? e.isDeferred === true),
    })),
  ).catch(($, e, next) => next(e));
  on("tool.offer", { for: "list" }, ($, e, next) =>
    logged($, wiringOf($), e, next, "offered", (r) => ({ fields: offeredFields(e, r.isOffered) })),
  ).catch(($, e, next) => next(e));

  // Before the gate-* hooks: registrations nest in order and those answer without next. No
  // .catch: the engine hands an error inside next to the outermost .catch, which would answer in
  // place of the gate-* ones. Its own failure skips the mod's whole command.run chain, so a
  // gate-* command then changes nothing. Only a command that expanded its own skill during
  // next(e) goes into the main loop's history; a built-in such as /compact expands none.
  on("command.run", ($, e, next) => {
    const before = expansionsOf(e.command);
    return logged($, wiringOf($), e, next, "command", () => {
      const fields = commandFields(e);
      if (expansionsOf(e.command) === before) return { fields };
      return { fields, after: (g) => withSkill(g, "main", e.command) };
    });
  });

  on("command.run", { command: "gate-on" }, async ($, e) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) =>
      gateOn(withConfig(g, config), e.args, e.origin.kind, config),
    );
    logSession($, wiringOf($), "gate-on");
    return { text };
  }).catch(() => ({ text: failureText("gate-on") }));

  on("command.run", { command: "gate-off" }, async ($, e) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) => {
      const lg = withConfig(g, config);
      const o = gateOff(lg, e.args, e.origin.kind);
      return { ...o, gate: revoke(o.gate, switchedOff(lg, o.gate)) };
    });
    logSession($, wiringOf($), "gate-off");
    return { text };
  }).catch(() => ({ text: failureText("gate-off") }));

  // Waits for the queue, so the Log line reflects the verdict just made.
  on("command.run", { command: "gate-status" }, async ($) => {
    await logFlushed();
    const config = await loadConfig(await loadDeps($));
    let lg = withConfig(undefined, config);
    await transact($, (g) => {
      lg = withConfig(g, config);
      return { gate: lg, message: "" };
    });
    const { logDir } = lg.config;
    return { text: statusText(lg, (await currentLogFile($, logDir)) ?? logDir) };
  }).catch(() => ({ text: failureText("gate-status") }));

  // Not a gating hook, so no .catch. The matcher names no plugin: the default is the mod's own slot.
  // The state read subscribes the drawing, so a write to `gate` redraws it.
  on("ui.render", { component: "AbovePrompt" }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e);
    const { value } = await $.state.get(GATE_REF);
    return $.ui.resolve(e).Text({ children: bandText(bandInput(value)) });
  });

  // Validates a fresh load and writes no state.
  on("command.run", { command: "gate-check" }, async ($) =>
    checkReport(await loadConfig(await loadDeps($))),
  ).catch(() => ({ text: failureText("gate-check"), exitCode: 1 }));

  // Waits for the queue, so the verdict just made shows; a rejected read keeps the failure text.
  on("command.run", { command: "gate-why" }, async ($, e) => {
    await logFlushed();
    const g = await loadedGate($);
    const session = await $.session.id().catch(() => undefined);
    if (session === undefined) return { text: "Log: failing (no session id)" };
    const { logDir } = g.config;
    if (logDir === "") return { text: "Log: failing (no home folder)" };
    return { text: whyText(await sessionLogTexts($, logDir, session), e.args, session) };
  }).catch(() => ({ text: failureText("gate-why") }));

  // A dry run: no log line, toast, pending record or binding.
  on("command.run", { command: "gate-explain" }, async ($, e) => {
    const parsed = parseExplainArgs(e.args);
    if ("usage" in parsed) return { text: parsed.usage };
    return { text: await explainCall($, parsed.call) };
  }).catch(() => ({ text: failureText("gate-explain") }));

  // One config read: runSetup gets the text loadConfig parsed, so add merges into what was loaded.
  on("command.run", { command: "gate-setup" }, async ($, e) => {
    const deps = await loadDeps($);
    const texts = new Map<string, string | undefined>();
    const load = await loadConfig({
      ...deps,
      readFile: async (p) => {
        const text = await deps.readFile(p);
        texts.set(p, text);
        return text;
      },
    });
    const r = runSetup({
      args: e.args,
      originKind: e.origin.kind,
      load,
      fileText: load.configPath === undefined ? undefined : texts.get(load.configPath),
      settings: await readSettings($),
      root: deps.cwd,
    });
    const shown: CommandRunResult = { text: r.text, exitCode: r.exitCode, isTextDisplayOnly: true };
    if (r.write === undefined) return shown;
    await $.fs.write(r.write.path, r.write.text);
    return reloadAfterWrite($, shown);
  }).catch(() => ({ text: failureText("gate-setup"), exitCode: 1, isTextDisplayOnly: true }));
};
