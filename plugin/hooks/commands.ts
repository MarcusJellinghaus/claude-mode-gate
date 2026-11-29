import type { LoadResult } from "./config";

// Pure: no `$`, no I/O. The shape of `$.state` key `gate`, plain JSON, written only through `update`.
export interface GateState {
  config?: LoadResult;
  active: string[];
  started: boolean;
  headless?: boolean;
  logFailing?: boolean;
  seenIds?: string[];
  assignments?: Record<string, unknown>;
  pending?: Record<string, unknown>;
}

type LoadedGate = GateState & { config: LoadResult };

const initial = (): GateState => ({ active: [], started: false });

// One function for every session.start path: a full start, a hot reload and a rejected load.
// A hot reload keeps the session's state and its config; only headless follows the new start.
export function start(
  gate: GateState | undefined,
  config: LoadResult | undefined,
  headless: boolean,
): GateState {
  const base = gate ?? initial();
  if (base.started || config === undefined) return { ...base, headless };
  return { ...base, config, active: [], started: true, headless };
}

// Built from a whitelist, so a key added to GateState is dropped on reset unless kept here.
export function reset(gate: GateState | undefined): GateState {
  const kept: GateState = { active: [], started: true };
  if (gate?.logFailing !== undefined) kept.logFailing = gate.logFailing;
  if (gate?.headless !== undefined) kept.headless = gate.headless;
  return kept;
}

// The lazy load: a stored config wins, so config edits apply only after a reset.
export function withConfig(gate: GateState | undefined, config: LoadResult): LoadedGate {
  const base = gate ?? initial();
  return { ...base, config: base.config ?? config };
}

// The one reader of the loader's not-set-up signal.
export function notSetUp(result: LoadResult): boolean {
  return result.ok && !result.setUp;
}
