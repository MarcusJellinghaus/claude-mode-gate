// The shared decision path for the tool hooks. Pure: no `$`, no state, no I/O.
import { commandOf, decide, fromClaude, isVerdict } from "./policy";
import type {
  Call,
  ClaudeVerdict,
  Decision,
  GuardResult,
  Profile,
  RuleSet,
  Source,
  Verdict,
} from "./policy";

/** What the decision path needs from the session: rule sets, guards, hints and profiles. */
export interface GateDeps {
  effectiveSet: (call: Call) => RuleSet[];
  dropAllows: (sets: RuleSet[]) => RuleSet[];
  guards: GuardResult[];
  // Plain text, without the "mode-gate: " prefix.
  redirectHint: (command: string | undefined) => string | undefined;
  availableProfiles: (call: Call) => Profile[];
}

/** One call to decide, with Claude Code's answer, the ceiling and the session's state. */
export interface GateInput {
  call: Call;
  // next(e)'s object as is; its own ceiling is the fallback for the question's.
  claude: ClaudeVerdict & { ceiling?: unknown };
  // The question's ceiling (e.ceiling); tool.call passes none.
  ceiling?: unknown;
  setUp: boolean;
  versionOk: boolean | undefined;
  headless: boolean;
  withChain?: boolean;
  deps: GateDeps;
}

// A step's Decision plus the one extra text its reason may carry. Never returned.
// `asked` is the verdict before a headless conversion: the rule text names it.
interface Step {
  d: Decision;
  note?: string | undefined;
  asked?: Verdict;
}

const PREFIX = "mode-gate: ";
const SUBAGENT_BASH = "a subagent may run only the Bash commands an allow rule holds";
const BASH_DOWNGRADE = "no active rule allows this Bash command";
const MALFORMED = "malformed tool input";
const VERSION = "Claude Code version check did not pass; the mod's allow rules are off";
const CEILING = "the organisation's ceiling denies this call";
const NO_PROFILE = "no available profile allows this call";
const PROFILES = "profiles that would allow it: ";
const SUBAGENT_REPORT = "stop and report this step to your parent";
const PARENT_REPORT = "stop and report to your parent";
const MAIN_ONLY = "only the main session can do this; hand the step back";

// The mod's own asks; Claude Code's asks pass through, headless or not.
const MOD_ASKS: readonly Source[] = ["rule", "guard", "bash-downgrade", "malformed", "version"];

// The mod's Bash asks that carry a redirect hint; a guard or malformed input has its own text.
const HINTED: readonly Source[] = ["rule", "bash-downgrade", "version"];

// The index signature lets callers pass the tool's own arguments (`command`, …) next to the envelope.
interface ToolCallLike {
  readonly [key: string]: unknown;
  readonly tool: unknown;
  readonly tool_use_id?: string | undefined;
  readonly agentId?: string | undefined;
}

interface ToolCheckLike extends ToolCallLike {
  readonly input: unknown;
}

/** What tool.call's .catch does: let the call through when next already ran, else deny. */
export type CallCatch = "next" | { deny: string };

/** What tool.check's .catch answers: never allow. */
export interface CheckCatch {
  decision: "deny" | "ask";
  reason: string;
}

const FAILED_DENY = "mode-gate: the gate failed, call denied";
const FAILED_ASK = "mode-gate: the gate failed, asking";
const FALLBACK_REASON = "mode-gate: the gate decided this call";

// tool.call spreads the tool's arguments into the event, so everything that is not the
// envelope is the input tool.check would see.
const ENVELOPE: readonly string[] = ["tool", "tool_use_id", "agentId", "consent", "requestMeta"];

/** Builds a call from a tool.call event, taking the input from the spread arguments. */
export function callFromToolCall(e: ToolCallLike): Call {
  const input = Object.fromEntries(Object.entries(e).filter(([k]) => !ENVELOPE.includes(k)));
  return toCall(e, input);
}

/** Builds a call from a tool.check event, which carries the input as its own field. */
export function callFromToolCheck(e: ToolCheckLike): Call {
  return toCall(e, e.input);
}

function toCall(e: ToolCallLike, input: unknown): Call {
  return {
    toolName: e.tool,
    input,
    ...(e.agentId === undefined ? {} : { agentId: e.agentId }),
    ...(e.tool_use_id === undefined ? {} : { toolCallId: e.tool_use_id }),
  };
}

/**
 * Decides one call for both tool hooks, reason text included. A source of claude-code means
 * pass-through: register.ts returns Claude Code's own object.
 */
export function gateDecision(input: GateInput): Decision {
  const { call, claude } = input;
  const base = baseStep(input);
  const d = ceilingStep(base.d, effectiveCeiling(input.ceiling, claude.ceiling), claude);
  if (d.source === "claude-code") return d;
  const ceiled: Step = { d, note: d === base.d ? base.note : undefined };
  const step = input.setUp ? headlessStep(ceiled, input) : ceiled;
  const text = reasonOf(step.d, step.asked ?? step.d.verdict, call, input.deps.redirectHint);
  return withReason(step.d, text, step.note);
}

// Headless, nobody can answer an ask, so the mod's own asks become denies.
function headlessStep(step: Step, input: GateInput): Step {
  const { d } = step;
  if (!input.headless || d.verdict !== "ask" || !MOD_ASKS.includes(d.source)) return step;
  return { d: { ...d, verdict: "deny" }, note: headlessNote(d, input), asked: d.verdict };
}

// Never "run /gate-on" for the main session: headless, nobody can run it.
function headlessNote(d: Decision, input: GateInput): string | undefined {
  if (input.versionOk !== true) return d.source === "version" ? undefined : VERSION;
  if (input.call.agentId !== undefined) return subagentHint(input);
  const names = profileProbe(input).map((p) => p.name);
  return names.length > 0 ? PROFILES + names.join(", ") : NO_PROFILE;
}

// Called only once the version check passed. Ignores the ceiling: a named profile may still
// be capped by it.
function profileProbe(input: GateInput): Profile[] {
  const { call, claude, deps } = input;
  const sets = deps.effectiveSet(call);
  const allows = (p: Profile): boolean =>
    decide({ call, sets: [...sets, p], guards: deps.guards, claude, mode: "mod" }).verdict ===
    "allow";
  return deps.availableProfiles(call).filter(allows);
}

// A subagent cannot switch profiles on: it learns who could give it one.
function subagentHint(input: GateInput): string {
  const found = profileProbe(input);
  const delegable = found.filter((p) => p.delegable).map((p) => p.name);
  const other = found.filter((p) => !p.delegable).map((p) => p.name);
  const parts: string[] = [];
  if (delegable.length > 0) {
    parts.push(`profiles your parent could assign: ${delegable.join(", ")}; ${PARENT_REPORT}`);
  }
  if (other.length > 0) {
    parts.push(`${MAIN_ONLY} (the user may need /gate-on ${other.join(" ")} there)`);
  }
  return parts.length === 0 ? SUBAGENT_REPORT : parts.join("; otherwise ");
}

function baseStep(input: GateInput): Step {
  if (!input.setUp) return { d: notSetUpDecision(input.deps.guards, input.claude) };
  return versionRule(input);
}

// Until the version check passes, the mod's allow rules are off; its deny and ask rules and
// the guards still apply. A full run alongside tells which allow did not apply.
function versionRule(input: GateInput): Step {
  const { call, claude, deps } = input;
  const sets = deps.effectiveSet(call);
  const chain = input.withChain === undefined ? {} : { withChain: input.withChain };
  const run = (s: RuleSet[]): Decision =>
    decide({ call, sets: s, guards: deps.guards, claude, mode: "mod", ...chain });
  const full = run(sets);
  if (input.versionOk === true) {
    return { d: full, note: full.source === "subagent-bash" ? subagentHint(input) : undefined };
  }
  const reduced = run(deps.dropAllows(sets));
  if (isBashSubagent(call)) {
    return full.verdict === "deny" ? { d: full } : { d: reduced, note: VERSION };
  }
  if (full.verdict === "allow" && full.source === "rule" && reduced.source === "bash-downgrade") {
    return { d: versionAsk(full, reduced) };
  }
  return { d: reduced };
}

function versionAsk(full: Decision, reduced: Decision): Decision {
  return {
    verdict: "ask",
    source: "version",
    ...(full.rule === undefined ? {} : { rule: full.rule }),
    ...(full.profile === undefined ? {} : { profile: full.profile }),
    ...(reduced.chain === undefined ? {} : { chain: reduced.chain }),
  };
}

function isBashSubagent(call: Call): boolean {
  return call.agentId !== undefined && call.toolName === "Bash";
}

// Without a config the mod has no rules: only a deny guard speaks, else Claude Code decides.
function notSetUpDecision(guards: GuardResult[], claude: ClaudeVerdict): Decision {
  const guard = guards.find((g) => g.kind === "deny");
  if (guard !== undefined) return { verdict: "deny", source: "guard", message: guard.message };
  return fromClaude(claude, claudeVerdictOr(claude, "ask"));
}

// A deny ceiling denies whatever the mod decided. Under an ask ceiling no mod allow may
// stand, so Claude Code's own verdict decides; the engine applies the ceiling to it.
function ceilingStep(d: Decision, ceiling: Verdict | undefined, claude: ClaudeVerdict): Decision {
  const chain = d.chain === undefined ? {} : { chain: d.chain };
  if (ceiling === "deny" && d.verdict !== "deny") {
    return { verdict: "deny", source: "ceiling", ...chain };
  }
  if (ceiling === "ask" && d.verdict === "allow" && d.source !== "claude-code") {
    return { ...fromClaude(claude, claudeVerdictOr(claude, "ask")), ...chain };
  }
  return d;
}

// A redirect hint follows the mod's own Bash asks; `verdict` is the one before a headless conversion.
function reasonOf(
  d: Decision,
  verdict: Verdict,
  call: Call,
  hint: GateDeps["redirectHint"],
): string {
  const text = sourceText(d, verdict, call, hint);
  if (call.toolName !== "Bash" || verdict !== "ask" || !HINTED.includes(d.source)) return text;
  const extra = hint(commandOf(call.input));
  return extra === undefined ? text : `${text}. ${extra}`;
}

function sourceText(
  d: Decision,
  verdict: Verdict,
  call: Call,
  hint: GateDeps["redirectHint"],
): string {
  switch (d.source) {
    case "rule":
      return `${verdict} by rule ${d.rule ?? ""} (${d.profile ?? "baseline"})`;
    // claude-code never gets here: gateDecision passes it through first.
    case "guard":
    case "claude-code":
      return d.message ?? "";
    case "subagent-bash":
      return hint(commandOf(call.input)) ?? SUBAGENT_BASH;
    case "bash-downgrade":
      return BASH_DOWNGRADE;
    case "malformed":
      return MALFORMED;
    case "version":
      return VERSION;
    case "ceiling":
      return CEILING;
  }
}

function withReason(d: Decision, text: string, note: string | undefined): Decision {
  return { ...d, message: PREFIX + [text, note].filter(Boolean).join(". ") };
}

function claudeVerdictOr(claude: ClaudeVerdict, fallback: Verdict): Verdict {
  return isVerdict(claude.decision) ? claude.decision : fallback;
}

/**
 * Picks the question's ceiling, else Claude Code's. Not `??`: a present null is a malformed
 * ceiling, and a malformed ceiling fails closed.
 */
export function effectiveCeiling(question: unknown, claude: unknown): Verdict | undefined {
  const raw = question !== undefined ? question : claude;
  if (raw === undefined) return undefined;
  return isVerdict(raw) ? raw : "deny";
}

/** The mod's answer never carries `rule`: the engine would attribute the verdict to a setting. */
export function answerOf(d: Decision): { decision: Verdict; reason: string } {
  return { decision: d.verdict, reason: d.message ?? FALLBACK_REASON };
}

/**
 * Once tool.call has called next, the call is already on its way and must not run twice.
 * Without an approver, an ask would reach nobody, so tool.check denies instead.
 */
export function catchAction(hook: "call", called: boolean, hasApprover: boolean): CallCatch;
export function catchAction(hook: "check", called: boolean, hasApprover: boolean): CheckCatch;
export function catchAction(
  hook: "call" | "check",
  called: boolean,
  hasApprover: boolean,
): CallCatch | CheckCatch {
  if (hook === "call") return called ? "next" : { deny: FAILED_DENY };
  return hasApprover
    ? { decision: "ask", reason: FAILED_ASK }
    : { decision: "deny", reason: FAILED_DENY };
}
