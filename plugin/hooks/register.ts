// Thin event wiring: connects Claude Code events to commands.ts, config.ts and policy.ts.
// Every gating hook must have a .catch handler that fails closed.
import type { CommandSpec, EngineInterface, Register } from "claude-code";
import { update } from "claude-code";
import {
  availableProfiles,
  checkReport,
  dropAllows,
  effectiveSet,
  failureText,
  gateOff,
  gateOn,
  notSetUp,
  reset,
  start,
  statusText,
  withConfig,
} from "./commands";
import type { GateState, LoadedGate, Outcome } from "./commands";
import { loadConfig } from "./config";
import type { LoadDeps } from "./config";
import { versionPasses, versionWarning } from "./engine-version";
import { answerOf, callFromToolCall, callFromToolCheck, catchAction, gateDecision } from "./gate";
import type { GateDeps } from "./gate";
import { redirectHint } from "./guards";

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
];

type Untrusted = LoadDeps["untrustedEnv"];
const ALL_UNTRUSTED: Untrusted = [
  "MODE_GATE_PROFILES",
  "MODE_GATE_CONFIG",
  "XDG_CONFIG_HOME",
  "HOME",
  "USERPROFILE",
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

// Guards come with #7. A config stored before redirectHints existed has none; the default covers it.
function depsFor(gate: LoadedGate): GateDeps {
  const hints = gate.config.ok ? gate.config.config.redirectHints : {};
  return {
    effectiveSet: (call) => effectiveSet(gate, call.agentId),
    dropAllows,
    guards: [],
    redirectHint: (command) => redirectHint(command, hints),
    availableProfiles: (call) => availableProfiles(gate, call.agentId),
  };
}

/** Wires the session, tool and command hooks to the pure modules; each gating hook fails closed. */
export const register: Register = (on) => {
  // A load that rejects still completes the start's write; only a failed registration reaches .catch.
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
  on("tool.check", async ($, e, next) => {
    const claude = await next(e);
    if (claude.decision === "deny") return claude;
    const g = await loadedGate($);
    const d = gateDecision({
      call: callFromToolCheck(e),
      claude,
      ceiling: e.ceiling,
      setUp: !notSetUp(g.config),
      versionOk: g.versionOk,
      headless: e.approver === undefined,
      deps: depsFor(g),
    });
    return d.source === "claude-code" ? claude : answerOf(d);
  }).catch(($, e, next) => catchAction("check", next.called, e.approver !== undefined));

  // Never allows on its own: it refuses, or hands the call on to the permission check.
  on("tool.call", { tool: "Bash" }, async ($, e, next) => {
    const g = await loadedGate($);
    const d = gateDecision({
      call: callFromToolCall(e),
      claude: { decision: "allow" },
      setUp: !notSetUp(g.config),
      versionOk: g.versionOk,
      headless: false,
      deps: depsFor(g),
    });
    return d.verdict === "deny" ? { deny: answerOf(d).reason } : next(e);
  }).catch(($, e, next) => {
    const action = catchAction("call", next.called, false);
    return action === "next" ? next(e) : action;
  });

  on("command.run", { command: "gate-on" }, async ($, e) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) => gateOn(withConfig(g, config), e.args, e.origin.kind));
    return { text };
  }).catch(() => ({ text: failureText("gate-on") }));

  on("command.run", { command: "gate-off" }, async ($, e) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) => gateOff(withConfig(g, config), e.args, e.origin.kind));
    return { text };
  }).catch(() => ({ text: failureText("gate-off") }));

  on("command.run", { command: "gate-status" }, async ($) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) => {
      const lg = withConfig(g, config);
      return { gate: lg, message: statusText(lg) };
    });
    return { text };
  }).catch(() => ({ text: failureText("gate-status") }));

  // Validates a fresh load and writes no state.
  on("command.run", { command: "gate-check" }, async ($) =>
    checkReport(await loadConfig(await loadDeps($))),
  ).catch(() => ({ text: failureText("gate-check"), exitCode: 1 }));
};
