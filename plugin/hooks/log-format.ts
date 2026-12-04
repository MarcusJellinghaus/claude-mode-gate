// The band, decision-log and /gate-why texts. Pure: no `$`, no I/O.

/** The band line above the prompt: the rule sets in force, so a forgotten profile stays visible. */
export function bandText(input: {
  config: "unset" | "notSetUp" | "failed" | "ok";
  active: readonly string[];
  versionOk: boolean | undefined;
}): string {
  const base = bandBase(input.config, input.active);
  return input.versionOk === true ? base : `${base} (version check failed)`;
}

function bandBase(
  config: "unset" | "notSetUp" | "failed" | "ok",
  active: readonly string[],
): string {
  switch (config) {
    case "unset":
      return "mode-gate: config not loaded yet";
    case "notSetUp":
      return "mode-gate: not set up — run /gate-setup";
    case "failed":
      return "mode-gate: baseline (config invalid)";
    case "ok":
      return active.length === 0
        ? "mode-gate: baseline"
        : `mode-gate: baseline + ${active.join(", ")}`;
  }
}
