// Native mode: Claude Code's own permissions are the base; profiles only add allows, asks and
// denies on top.
import type { Call, ClaudeVerdict, Decision, GuardResult } from "../../../plugin/hooks/policy";
import type { ChainRow, Lists, Row } from "./builders";
import {
  ALLOW,
  ASK,
  CLAUDE_DENY,
  CLAUDE_DENY_DECISION,
  GIT_PUSH,
  MALFORMED,
  MALFORMED_INPUTS,
  METACHARACTER_SKIP,
  NO_MATCH,
  PROTECTED_DECISION,
  PROTECTED_FIELDS,
  PROTECTED_SKIP_NATIVE,
  bash,
  call,
  input,
  prefix,
  protectedAsk,
  ruleDecision,
  set,
  whole,
} from "./builders";

const PROFILE = "dev";
const GIT_ADD = prefix("git add ");
const CLAUDE_ALLOW: Decision = { verdict: "allow", source: "claude-code" };
const RULE_ASK: ClaudeVerdict = { decision: "ask", reason: "matches an ask rule", rule: "Read" };
const RULE_ASK_DECISION: Decision = {
  verdict: "ask",
  source: "claude-code",
  message: "matches an ask rule",
  rule: "Read",
};

const fromAgent = (c: Call): Call => ({ ...c, agentId: "a1" });
const ruled = (verdict: Decision["verdict"], rule: string): Decision =>
  ruleDecision(verdict, rule, PROFILE);

export const nativeInput = (
  c: Call,
  lists: Lists,
  claude: ClaudeVerdict = ALLOW,
  guards: GuardResult[] = [],
): ReturnType<typeof input> => input(c, [set(PROFILE, lists)], claude, guards, "native");

const row = (
  name: string,
  c: Call,
  lists: Lists,
  expected: Decision,
  claude: ClaudeVerdict = ALLOW,
): Row => ({ name, input: nativeInput(c, lists, claude), expected });

export const NATIVE_TABLE: Row[] = [
  row(
    "a Claude Code Bash allow no rule holds stays an allow",
    bash("git status"),
    {},
    CLAUDE_ALLOW,
  ),
  row(
    "a subagent Bash call Claude Code allows is allowed without an allow rule",
    fromAgent(bash("git status")),
    {},
    CLAUDE_ALLOW,
  ),
  row(
    "a subagent Bash call is denied by a matching deny rule",
    fromAgent(bash("git push origin")),
    { deny: [GIT_PUSH] },
    ruled("deny", GIT_PUSH.raw),
  ),
  row(
    "a Claude Code deny beats a matching profile allow",
    call("Read"),
    { allow: [whole("Read")] },
    CLAUDE_DENY_DECISION,
    CLAUDE_DENY,
  ),
  row(
    "a Claude Code ask from a rule is not lifted by a profile allow",
    call("Read"),
    { allow: [whole("Read")] },
    RULE_ASK_DECISION,
    RULE_ASK,
  ),
  row(
    "a plain Claude Code ask is lifted by a profile allow",
    call("Read"),
    { allow: [whole("Read")] },
    ruled("allow", "Read"),
    ASK,
  ),
  ...PROTECTED_FIELDS.map(([field, value]) =>
    row(
      `a Claude Code ask from a ${field} is not lifted by a profile allow`,
      call("Read"),
      { allow: [whole("Read")] },
      PROTECTED_DECISION,
      protectedAsk(field, value),
    ),
  ),
  row(
    "a deny rule beats a Claude Code allow",
    bash("git push origin"),
    { deny: [GIT_PUSH] },
    ruled("deny", GIT_PUSH.raw),
  ),
  row(
    "an ask rule beats a Claude Code allow",
    bash("git push origin"),
    { ask: [GIT_PUSH] },
    ruled("ask", GIT_PUSH.raw),
  ),
  row(
    "a profile allow does not lift a Claude Code ask for a command with a metacharacter",
    bash("git add x && rm -rf y"),
    { allow: [GIT_ADD] },
    NO_MATCH,
    ASK,
  ),
  row(
    "an unknown Claude Code decision asks as malformed",
    call("Read"),
    { allow: [whole("Read")] },
    MALFORMED,
    { decision: "maybe" },
  ),
  ...MALFORMED_INPUTS.flatMap(([label, toolInput]) => [
    row(
      `a Bash call with input ${label} under allow Bash asks as malformed`,
      call("Bash", toolInput),
      { allow: [whole("Bash")] },
      MALFORMED,
    ),
    row(
      `a subagent Bash call with input ${label} asks as malformed`,
      fromAgent(call("Bash", toolInput)),
      { allow: [whole("Bash")] },
      MALFORMED,
    ),
    row(
      `a Bash call with input ${label} is denied by deny Bash`,
      call("Bash", toolInput),
      { deny: [whole("Bash")] },
      ruled("deny", "Bash"),
    ),
  ]),
];

export const RULE_ASK_IN_MOD: Row = {
  name: "a Claude Code ask from a rule is lifted by a profile allow in mod mode",
  input: input(call("Read"), [set(PROFILE, { allow: [whole("Read")] })], RULE_ASK),
  expected: ruled("allow", "Read"),
};

export const NATIVE_CHAIN_ROWS: ChainRow[] = [
  {
    name: "a Claude Code ask from a rule lists the allow skipped with the native text",
    input: nativeInput(call("Read"), { allow: [whole("Read")] }, RULE_ASK),
    chain: [
      { step: 3, cls: "allow", text: "Read", profile: PROFILE, skipped: PROTECTED_SKIP_NATIVE },
    ],
  },
  {
    name: "a subagent Bash call with a metacharacter adds no step-1 entry",
    input: nativeInput(fromAgent(bash("git add x && y")), { allow: [GIT_ADD] }),
    chain: [
      { step: 3, cls: "allow", text: GIT_ADD.raw, profile: PROFILE, skipped: METACHARACTER_SKIP },
    ],
  },
];
