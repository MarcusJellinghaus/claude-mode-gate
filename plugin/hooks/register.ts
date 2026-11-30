// Thin event wiring: connects Claude Code events to commands.ts, config.ts and policy.ts.
// Every gating hook must have a .catch handler that fails closed.
import type { EngineInterface, Register } from "claude-code";
import { update } from "claude-code";
import { failureText, gateOn, reset, statusText, withConfig } from "./commands";
import type { GateState, Outcome } from "./commands";
import { loadConfig } from "./config";
import type { LoadDeps } from "./config";

const GATE_REF = { plugin: "mode-gate", key: "gate" } as const;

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

// The one writer of `gate`: update hands `step` the value it writes over, retrying on a miss.
async function transact(
  $: EngineInterface,
  step: (g: GateState | undefined) => Outcome,
): Promise<string> {
  let message = "";
  await update($, GATE_REF, (g) => {
    const o = step(g);
    message = o.message;
    return o.gate;
  });
  return message;
}

export const register: Register = (on) => {
  on("session.end", async ($, e, next) => {
    await transact($, (g) => ({ gate: reset(g), message: "" }));
    return next(e);
  }).catch(($, e, next) => next(e));

  on("command.run", { command: "gate-on" }, async ($, e) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) => gateOn(withConfig(g, config), e.args, e.origin.kind));
    return { text };
  }).catch(() => ({ text: failureText("gate-on") }));

  on("command.run", { command: "gate-status" }, async ($) => {
    const config = await loadConfig(await loadDeps($));
    const text = await transact($, (g) => {
      const lg = withConfig(g, config);
      return { gate: lg, message: statusText(lg) };
    });
    return { text };
  }).catch(() => ({ text: failureText("gate-status") }));
};
