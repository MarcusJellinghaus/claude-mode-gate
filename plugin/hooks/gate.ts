// The shared decision path for the tool hooks. Pure: no `$`, no state, no I/O.
import type { Call, Decision, Verdict } from "./policy";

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

export type CallCatch = "next" | { deny: string };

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

export function callFromToolCall(e: ToolCallLike): Call {
  const input = Object.fromEntries(Object.entries(e).filter(([k]) => !ENVELOPE.includes(k)));
  return toCall(e, input);
}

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

// Not `??`: a present null is a malformed ceiling, and a malformed ceiling fails closed.
export function effectiveCeiling(question: unknown, claude: unknown): Verdict | undefined {
  const raw = question !== undefined ? question : claude;
  if (raw === undefined) return undefined;
  return raw === "allow" || raw === "ask" || raw === "deny" ? raw : "deny";
}

// The mod's answer never carries `rule`: the engine would attribute the verdict to a setting.
export function answerOf(d: Decision): { decision: Verdict; reason: string } {
  return { decision: d.verdict, reason: d.message ?? FALLBACK_REASON };
}

// Once tool.call has called next, the call is already on its way and must not run twice.
// Without an approver, an ask would reach nobody, so tool.check denies instead.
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
