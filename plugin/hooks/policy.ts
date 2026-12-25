// Pure decision logic: no `$`, no state. See docs/design/decision-order.md, "Decision order".

/** The three answers a permission check can give. */
export type Verdict = "allow" | "ask" | "deny";

/** Which step of the decision order produced a decision, shown in status and logs. */
export type Source =
  | "rule"
  | "guard"
  | "subagent-bash"
  | "bash-downgrade"
  | "malformed"
  | "claude-code"
  | "version"
  | "ceiling";

/** A parsed permission entry: a whole tool, or Bash with an exact or prefix command. */
export type Rule =
  | { tool: string; kind: "whole"; raw: string }
  | { tool: "Bash"; kind: "exact" | "prefix"; arg: string; raw: string };

/** Named allow, ask and deny lists, walked together as one layer of the decision. */
export interface RuleSet {
  name: string;
  allow: Rule[];
  ask: Rule[];
  deny: Rule[];
}

/** A switchable rule set with a description and whether subagents may use it. */
export interface Profile extends RuleSet {
  description: string;
  delegable: boolean;
}

/**
 * A tool call to judge. toolName is unknown: the engine's input is not trusted to match its
 * types.
 */
export interface Call {
  toolName?: unknown;
  input: unknown;
  agentId?: string;
  toolCallId?: string;
}

/** A finding from a built-in check, walked before the rules of its class. */
export interface GuardResult {
  kind: "deny" | "ask";
  message: string;
}

/**
 * Claude Code's own answer. decision is unknown: the engine's verdict is not trusted to match its
 * types.
 */
export interface ClaudeVerdict {
  decision?: unknown;
  reason?: string;
  rule?: string;
  setting?: string;
  hook?: string;
  plugin?: string;
}

/** One rule or guard the decision walked past or stopped at, for the explain output. */
export interface ChainEntry {
  step: 1 | 2 | 3;
  cls: Verdict;
  text: string;
  profile?: string;
  skipped?: string;
}

/** The outcome for a call: the verdict plus what produced it. */
export interface Decision {
  verdict: Verdict;
  source: Source;
  rule?: string;
  profile?: string;
  message?: string;
  chain?: ChainEntry[];
}

/** Where the mod starts from: Claude Code's own permissions, or the mod's baseline. */
export type BaseMode = "native" | "mod";

/** What decide needs: the call, active rule sets, guard findings and Claude Code's answer. */
export interface DecideInput {
  call: Call;
  sets: RuleSet[];
  guards: GuardResult[];
  claude: ClaudeVerdict;
  mode: BaseMode;
  withChain?: boolean;
}

/** Characters that could chain a second command, so no allow rule holds a command with one. */
export const BASH_METACHARACTERS: readonly string[] = [
  "&",
  ";",
  "|",
  "$",
  "(",
  ")",
  "`",
  "<",
  ">",
  "\n",
];

/** Applies the decision order to one call, with the walked chain when asked for. */
export function decide(input: DecideInput): Decision {
  const chain: ChainEntry[] | undefined = input.withChain === true ? [] : undefined;
  const decision = core(input, chain);
  return chain === undefined ? decision : { ...decision, chain };
}

// First return wins: Claude Code deny, unheld subagent Bash, deny walk, malformed input, ask
// walk, allow walk, then Claude Code's own verdict, where a Bash allow no rule holds is
// downgraded to an ask. Native mode trusts Claude Code's own Bash verdict, so it skips the
// subagent step and the downgrade.
function core(input: DecideInput, chain: ChainEntry[] | undefined): Decision {
  const { claude } = input;
  if (claude.decision === "deny") return fromClaude(claude, "deny");
  const name = toolNameOf(input.call);
  const command = commandOf(input.call.input);
  const malformed = name === undefined || (name === "Bash" && command === undefined);
  const mod = input.mode === "mod";
  if (mod && name === "Bash" && input.call.agentId !== undefined) {
    const unheld = subagentBash(input, name, command, chain);
    if (unheld !== undefined) return unheld;
  }
  const denied = walk("deny", input, name, command, chain);
  if (denied !== undefined) return denied;
  if (malformed || !isVerdict(claude.decision)) {
    return { verdict: "ask", source: "malformed" };
  }
  const ruled = walk("ask", input, name, command, chain) ?? allowWalk(input, name, command, chain);
  if (ruled !== undefined) return ruled;
  if (mod && name === "Bash" && claude.decision === "allow") {
    return { verdict: "ask", source: "bash-downgrade" };
  }
  return fromClaude(claude, claude.decision);
}

const PROTECTED_ASK = "Claude Code ask from a setting, hook or plugin";
const PROTECTED_ASK_NATIVE = "Claude Code ask from a rule, setting, hook or plugin";
const METACHARACTER = "command contains a Bash metacharacter";

/** Extracts a Bash input's command when it is a string; anything else is undefined. */
export function commandOf(input: unknown): string | undefined {
  if (typeof input !== "object" || input === null || !("command" in input)) return undefined;
  const { command } = input;
  return typeof command === "string" ? command : undefined;
}

function hasMeta(command: string): boolean {
  return BASH_METACHARACTERS.some((m) => command.includes(m));
}

function isBoundary(ch: string): boolean {
  return ch === "" || /\s/.test(ch) || BASH_METACHARACTERS.includes(ch);
}

// A deny or ask rule fires wherever its text stands as whole words in the command, so a chained
// or prefixed occurrence still counts. Plain string search: rule text is never a pattern.
function denyAskHit(text: string, command: string): boolean {
  if (text === "") return true;
  for (let i = command.indexOf(text); i !== -1; i = command.indexOf(text, i + 1)) {
    if (isBoundary(command.charAt(i - 1)) && isBoundary(command.charAt(i + text.length))) {
      return true;
    }
  }
  return false;
}

function matches(
  rule: Rule,
  name: string | undefined,
  command: string | undefined,
  cls: BlockingClass,
): boolean {
  if (rule.kind === "whole") return wholeMatches(rule, name, cls);
  if (name !== "Bash" || command === undefined) return false;
  return denyAskHit(rule.arg.trim(), command);
}

// Allow is strict: the command must equal or start with the rule text verbatim, and a
// metacharacter anywhere could chain a second command onto the allowed one. Malformed calls
// never get here: core and subagentBash return before.
function allowMatch(
  rule: Rule,
  name: string | undefined,
  command: string | undefined,
): "hit" | "meta" | "miss" {
  if (rule.kind === "whole") return wholeMatches(rule, name, "allow") ? "hit" : "miss";
  if (name !== "Bash" || command === undefined) return "miss";
  const strict = rule.kind === "exact" ? command === rule.arg : command.startsWith(rule.arg);
  if (!strict) return "miss";
  return hasMeta(command) ? "meta" : "hit";
}

// An ask from a setting, hook or plugin is a boundary set outside this mod, so no
// allow rule lifts it. In native mode Claude Code's own ask rules are the user's base too.
// An empty string still names its origin.
function isProtectedAsk(claude: ClaudeVerdict, mode: BaseMode): boolean {
  return (
    claude.decision === "ask" &&
    ((mode === "native" && claude.rule !== undefined) ||
      claude.setting !== undefined ||
      claude.hook !== undefined ||
      claude.plugin !== undefined)
  );
}

function toolNameOf(call: Call): string | undefined {
  return typeof call.toolName === "string" && call.toolName !== "" ? call.toolName : undefined;
}

/** Narrows an untrusted value to one of the three answers. */
export function isVerdict(value: unknown): value is Verdict {
  return value === "allow" || value === "ask" || value === "deny";
}

/** Passes Claude Code's answer through, keeping its reason and rule. */
export function fromClaude(claude: ClaudeVerdict, verdict: Verdict): Decision {
  return {
    verdict,
    source: "claude-code",
    ...(claude.reason === undefined ? {} : { message: claude.reason }),
    ...(claude.rule === undefined ? {} : { rule: claude.rule }),
  };
}

type BlockingClass = "deny" | "ask";

function rulesOf(set: RuleSet, cls: BlockingClass): Rule[] {
  switch (cls) {
    case "ask":
      return set.ask;
    case "deny":
      return set.deny;
  }
}

// Guard results come first in their class walk; a deny guard is the issue's step 2.
function walk(
  cls: BlockingClass,
  input: DecideInput,
  name: string | undefined,
  command: string | undefined,
  chain: ChainEntry[] | undefined,
): Decision | undefined {
  for (const guard of input.guards) {
    if (guard.kind === cls) {
      chain?.push({ step: cls === "deny" ? 2 : 3, cls, text: guard.message });
      return { verdict: cls, source: "guard", message: guard.message };
    }
  }
  for (const set of input.sets) {
    for (const rule of rulesOf(set, cls)) {
      if (matches(rule, name, command, cls)) {
        chain?.push({ step: 3, cls, text: rule.raw, profile: set.name });
        return { verdict: cls, source: "rule", rule: rule.raw, profile: set.name };
      }
    }
  }
  return undefined;
}

// A subagent runs Bash only where an allow rule holds the call: its asks reach no one who
// could answer them. A protected Claude Code ask does not matter here; it decides later.
// No rule holds a call without a string command, not even allow Bash.
function subagentBash(
  input: DecideInput,
  name: string,
  command: string | undefined,
  chain: ChainEntry[] | undefined,
): Decision | undefined {
  const denied: Decision = { verdict: "deny", source: "subagent-bash" };
  if (command === undefined) return denied;
  const skipped: ChainEntry[] = [];
  for (const set of input.sets) {
    for (const rule of set.allow) {
      const match = allowMatch(rule, name, command);
      if (match === "hit") return undefined;
      if (match === "meta") {
        skipped.push({
          step: 1,
          cls: "allow",
          text: rule.raw,
          profile: set.name,
          skipped: METACHARACTER,
        });
      }
    }
  }
  chain?.push(...skipped);
  return denied;
}

// Under a protected ask every matching allow rule is recorded as skipped, so the chain shows
// what would have allowed the call; core then passes Claude Code's ask through. The
// metacharacter reason wins over the protected one: it is the rule's own reason not to hold.
function allowWalk(
  input: DecideInput,
  name: string | undefined,
  command: string | undefined,
  chain: ChainEntry[] | undefined,
): Decision | undefined {
  const protectedAsk = isProtectedAsk(input.claude, input.mode);
  const protectedText = input.mode === "native" ? PROTECTED_ASK_NATIVE : PROTECTED_ASK;
  for (const set of input.sets) {
    for (const rule of set.allow) {
      const match = allowMatch(rule, name, command);
      if (match === "miss") continue;
      const entry: ChainEntry = { step: 3, cls: "allow", text: rule.raw, profile: set.name };
      if (match === "meta") {
        chain?.push({ ...entry, skipped: METACHARACTER });
        continue;
      }
      if (protectedAsk) {
        chain?.push({ ...entry, skipped: protectedText });
        continue;
      }
      chain?.push(entry);
      return { verdict: "allow", source: "rule", rule: rule.raw, profile: set.name };
    }
  }
  return undefined;
}

// An allow rule's server prefix holds only for a bare server ("mcp__srv"), so a server name
// containing "__" is never widened into allowing another server's tools.
function wholeMatches(
  rule: Extract<Rule, { kind: "whole" }>,
  name: string | undefined,
  cls: Verdict,
): boolean {
  if (rule.tool === "*") return true;
  if (name === undefined) return false;
  if (name === rule.tool) return true;
  if (!rule.tool.startsWith("mcp__")) return false;
  if (cls === "allow" && rule.tool.slice("mcp__".length).includes("__")) return false;
  return name.startsWith(`${rule.tool}__`);
}
