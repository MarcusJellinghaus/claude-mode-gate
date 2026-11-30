// Thin event wiring: connects Claude Code events to commands.ts, config.ts and policy.ts.
// Every gating hook must have a .catch handler that fails closed.
import type { CommandSpec, EngineInterface, Register } from "claude-code";
import { update } from "claude-code";
import {
  checkReport,
  failureText,
  gateOff,
  gateOn,
  reset,
  start,
  statusText,
  withConfig,
} from "./commands";
import type { GateState, Outcome } from "./commands";
import { loadConfig } from "./config";
import type { LoadDeps } from "./config";
import { versionPasses, versionWarning } from "./engine-version";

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
    const answer: unknown = await $.session.version();
    // Another plugin may answer with null or a non-object: no version, so the warning and the start still run.
    found =
      typeof answer === "object" && answer !== null
        ? (answer as { version: string; base?: string })
        : undefined;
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
