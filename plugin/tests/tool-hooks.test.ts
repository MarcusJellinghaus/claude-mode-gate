import type { AgentSpawnInput } from "claude-code";
import { expect, test } from "claude-code/testing";
import type { TestBody } from "claude-code/testing";
import { USER_CONFIG, begin, clear, harness, hold, run } from "./harness";
import type { Harness, HarnessOptions } from "./harness";

interface Lists {
  allow?: string[];
  ask?: string[];
  deny?: string[];
}
type Profiles = Record<string, Lists & { description: string }>;

const configured = (baseline: Lists, profiles: Profiles = {}) => ({
  files: { [USER_CONFIG]: JSON.stringify({ baseline, profiles }) },
});

const LS = { tool: "Bash", command: "ls" } as const;
const LS_INPUT = { tool: "Bash", input: { command: "ls" } } as const;
const RAN = { result: "bottom: ran" };
const BASH_DOWNGRADE = "mode-gate: no active rule allows this Bash command";
const SUBAGENT_BASH = "mode-gate: a subagent may run only the Bash commands an allow rule holds";
const FAILED_DENY = "mode-gate: the gate failed, call denied";
const WHY = "Bash runs only the commands an allow rule holds";
const LS_HINT = `${WHY}. use Glob to find files`;
const REPORT = "stop and report this step to your parent";
const SUB_DENY = `mode-gate: ${LS_HINT}. ${REPORT}`;
const FAILED_ASK = "mode-gate: the gate failed, asking";
const LISTER = { lister: { description: "List files", allow: ["Bash(ls)"] } };
const MARKED = "mode-gate-profiles: lister\nlist the files";

// An Agent call as $.tool.check takes it; `headless` leaves the approver out.
const agentCheck = (
  toolUseId: string | undefined,
  prompt: string,
  {
    tool = "Agent",
    agentId,
    headless = false,
  }: Partial<Record<"tool" | "agentId", string>> & {
    headless?: boolean;
  } = {},
) => ({
  tool,
  input: { prompt, description: "d", subagent_type: "general-purpose" },
  ...(toolUseId === undefined ? {} : { tool_use_id: toolUseId }),
  ...(agentId === undefined ? {} : { agentId }),
  ...(headless ? {} : { approver: "person" as const }),
});

// Probe rows: what the kit does with the inputs and the refusals the later rows rely on.

test("probe 1: ceiling, approver and agentId reach the mod's tool.check", async ($, on) => {
  harness(on, configured({ allow: ["Read"] }));
  await $.session.start(begin());
  const ceiled = await $.tool.check({
    tool: "Read",
    input: { file_path: "x" },
    ceiling: "deny",
    approver: "person",
  });
  expect(ceiled).toMatchObject({
    decision: "deny",
    reason: "mode-gate: the organisation's ceiling denies this call",
  });
  const sub = await $.tool.check({ ...LS_INPUT, agentId: "a1", approver: "person" });
  expect(sub).toMatchObject({ decision: "deny", reason: SUB_DENY });
  const headless = await $.tool.check(LS_INPUT);
  expect(headless).toMatchObject({ decision: "deny" });
  expect(headless.reason).toMatch(/^mode-gate: no active rule allows this Bash command\. /);
});

// The kit reports a tool.check refusal as an errored result, the mod's reason in its text.
test("probe 2: a headless Bash ask through $.tool.call is refused at tool.check", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  const result = await $.tool.call(LS);
  expect(h.log).toContain("tool.check Bash");
  expect(h.log).not.toContain("tool.run Bash");
  expect(result).not.toHaveProperty("deny");
  expect(result).toMatchObject({
    isError: true,
    result: expect.stringMatching(/^Error: /),
    text: expect.stringContaining(
      `${BASH_DOWNGRADE}. ${LS_HINT}. no available profile allows this call`,
    ),
  });
});

test("probe 3: an allowed Bash call through $.tool.call runs", async ($, on) => {
  const h = harness(on, configured({ allow: ["Bash(ls)"] }));
  await $.session.start(begin());
  const result = await $.tool.call(LS);
  const tools = h.log.filter((c) => c.startsWith("tool."));
  expect(tools).toEqual(["tool.check Bash", "tool.run Bash"]);
  expect(result).toEqual(RAN);
});

test("Claude Code's deny is returned unchanged", async ($, on) => {
  const deny = { decision: "deny", reason: "core says no", rule: "Bash(ls)" } as const;
  harness(on, { ...configured({ allow: ["Bash(ls)"] }), check: () => deny });
  await $.session.start(begin());
  expect(await $.tool.check({ ...LS_INPUT, approver: "person" })).toEqual(deny);
});

test("Claude Code's ask from a setting passes through, an allow rule does not lift it", async ($, on) => {
  const ask = { decision: "ask", reason: "reads outside", setting: "x" } as const;
  harness(on, { ...configured({ allow: ["Bash(ls)"] }), check: () => ask });
  await $.session.start(begin());
  expect(await $.tool.check({ ...LS_INPUT, approver: "person" })).toEqual(ask);
});

test("a Bash call no rule allows is the mod's ask, without rule", async ($, on) => {
  harness(on, configured({}));
  await $.session.start(begin());
  const result = await $.tool.check({ ...LS_INPUT, approver: "person" });
  expect(result).toMatchObject({ decision: "ask", reason: `${BASH_DOWNGRADE}. ${LS_HINT}` });
  expect(result).not.toHaveProperty("rule");
});

test("a user redirectHints entry replaces the default hint", async ($, on) => {
  const hints = { ls: "use list_directory" };
  const files = { [USER_CONFIG]: JSON.stringify({ baseline: {}, redirectHints: hints }) };
  harness(on, { files });
  await $.session.start(begin());
  const result = await $.tool.check({ ...LS_INPUT, approver: "person" });
  expect(result).toMatchObject({
    decision: "ask",
    reason: `${BASH_DOWNGRADE}. ${WHY}. use list_directory`,
  });
});

test("without an approver the mod's ask is a deny that names the profiles", async ($, on) => {
  const profiles = { lister: { description: "List files", allow: ["Bash(ls)"] } };
  harness(on, configured({}, profiles));
  await $.session.start(begin());
  const result = await $.tool.check(LS_INPUT);
  expect(result).toMatchObject({
    decision: "deny",
    reason: `${BASH_DOWNGRADE}. ${LS_HINT}. profiles that would allow it: lister`,
  });
  expect(result).not.toHaveProperty("rule");
});

test("an allow rule allows the call, answered by the mod without rule", async ($, on) => {
  harness(on, configured({ allow: ["Bash(ls)"] }));
  await $.session.start(begin());
  const result = await $.tool.check({ ...LS_INPUT, approver: "person" });
  expect(result).toMatchObject({
    decision: "allow",
    reason: "mode-gate: allow by rule Bash(ls) (baseline)",
  });
  expect(result).not.toHaveProperty("rule");
});

test("below the version floor the mod's allow rules are off", async ($, on) => {
  const version = { version: "2.1.300", base: "2.1.300" };
  harness(on, { ...configured({ allow: ["Bash(ls)"] }), version });
  await $.session.start(begin());
  const result = await $.tool.check({ ...LS_INPUT, approver: "person" });
  expect(result).toMatchObject({ decision: "ask" });
  expect(result.reason).toContain("version check did not pass");
});

// tool.call does not match Read, so the call reaches the permission check and is denied there.
test("tool.call gates only Bash: a denied Read is refused at tool.check", async ($, on) => {
  const h = harness(on, configured({ deny: ["Read"] }));
  await $.session.start(begin());
  const result = await $.tool.call({ tool: "Read", file_path: "x" });
  expect(h.log).toContain("tool.check Read");
  expect(h.log).not.toContain("tool.run Read");
  expect(result).toMatchObject({
    isError: true,
    text: expect.stringContaining("mode-gate: deny by rule Read (baseline)"),
  });
});

test("tool.call refuses a subagent's Bash call no allow rule holds", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toEqual({ deny: SUB_DENY });
  expect(h.log).not.toContain("tool.check Bash");
  expect(h.log).not.toContain("tool.run Bash");
});

test("/gate-explain --agent gives tool.call's subagent deny", async ($, on) => {
  harness(on, configured({}));
  await $.session.start(begin());
  const explained = await $.command.run(run("gate-explain", "--agent a1 Bash ls"));
  expect(explained.text).toContain("source: subagent-bash");
  expect(explained.text).toContain(`message: ${SUB_DENY}\n`);
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toEqual({ deny: SUB_DENY });
  const empty = await $.command.run(run("gate-explain", "--agent a1 Bash"));
  expect(empty.text).toContain(`message: ${SUBAGENT_BASH}. ${REPORT}\n`);
});

test("a subagent's Bash call with an empty command gets the fallback reason", async ($, on) => {
  harness(on, configured({}));
  await $.session.start(begin());
  const result = await $.tool.call({ tool: "Bash", command: "", agentId: "a1" });
  expect(result).toEqual({ deny: `${SUBAGENT_BASH}. ${REPORT}` });
});

test("a subagent's Bash call without a command gets the fallback reason", async ($, on) => {
  harness(on, configured({}));
  await $.session.start(begin());
  // The kit types require `command` on a Bash tool.call, so this row goes through tool.check.
  const result = await $.tool.check({ tool: "Bash", input: {}, agentId: "a1", approver: "person" });
  expect(result).toMatchObject({ decision: "deny", reason: `${SUBAGENT_BASH}. ${REPORT}` });
});

test("tool.call passes on a subagent's Bash call an allow rule holds", async ($, on) => {
  const h = harness(on, configured({ allow: ["Bash(ls)"] }));
  await $.session.start(begin());
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toEqual(RAN);
  expect(h.log).toContain("tool.run Bash");
});

test("a subagent gets no allow rule from an active profile", async ($, on) => {
  const profiles = { lister: { description: "List files", allow: ["Bash(ls)"] } };
  harness(on, configured({}, profiles));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  const main = await $.tool.check({ ...LS_INPUT, approver: "person" });
  expect(main).toMatchObject({ decision: "allow" });
  const sub = await $.tool.check({ ...LS_INPUT, agentId: "a1", approver: "person" });
  expect(sub).toMatchObject({ decision: "deny", reason: SUB_DENY });
});

test("a bound subagent's refused Bash call names the profile its parent could assign", async ($, on) => {
  const profiles = { lister: { description: "List files", allow: ["Bash(ls)"] } };
  const seed = { assignments: { a1: { parent: "main", profiles: [] } } };
  harness(on, { ...configured({}, profiles), seed });
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  const sub = await $.tool.check({ ...LS_INPUT, agentId: "a1", approver: "person" });
  expect(sub).toMatchObject({
    decision: "deny",
    reason: `mode-gate: ${LS_HINT}. profiles your parent could assign: lister; stop and report to your parent`,
  });
});

test("an active profile's deny rule still denies a subagent call", async ($, on) => {
  const profiles = { locked: { description: "No reads", deny: ["Read"] } };
  harness(on, configured({}, profiles));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "locked"));
  const result = await $.tool.check({
    tool: "Read",
    input: { file_path: "x" },
    agentId: "a1",
    approver: "person",
  });
  expect(result).toMatchObject({
    decision: "deny",
    reason: "mode-gate: deny by rule Read (locked)",
  });
});

test("without a config file neither hook refuses the call", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toEqual(RAN);
  const tools = h.log.filter((c) => c.startsWith("tool."));
  expect(tools).toEqual(["tool.check Bash", "tool.run Bash"]);
});

// root null makes the lazy load throw: no session.start has stored a config.
test("tool.call fails closed with a deny", async ($, on) => {
  harness(on, { root: null });
  expect(await $.tool.call(LS)).toEqual({ deny: FAILED_DENY });
});

test("tool.check fails closed with a deny when nobody can answer", async ($, on) => {
  harness(on, { root: null });
  expect(await $.tool.check(LS_INPUT)).toMatchObject({ decision: "deny", reason: FAILED_DENY });
});

test("tool.check fails closed with an ask when someone can answer", async ($, on) => {
  harness(on, { root: null });
  expect(await $.tool.check({ ...LS_INPUT, approver: "person" })).toMatchObject({
    decision: "ask",
    reason: "mode-gate: the gate failed, asking",
  });
});

// Assignment rows: the marker in an Agent prompt and the pending record it leaves.

test("probe 4: an allowed Agent call's tool_use_id reaches the mod's tool.check", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  const result = await $.tool.check(agentCheck("t1", "list the files"));
  expect(result).toMatchObject({ decision: "allow" });
  expect(h.gate()?.pending).toEqual({ t1: { requested: [], caller: "main" } });
});

test("a marked Agent call for an active profile records the request", async ($, on) => {
  const h = harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  expect(await $.tool.check(agentCheck("t1", MARKED))).toMatchObject({ decision: "allow" });
  expect(h.gate()?.pending).toEqual({ t1: { requested: ["lister"], caller: "main" } });
});

test("an Agent call without a usable tool_use_id records nothing", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("", "x"))).toMatchObject({ decision: "allow" });
  expect(await $.tool.check(agentCheck(undefined, "x"))).toMatchObject({ decision: "allow" });
  expect(h.gate()?.pending).toBeUndefined();
});

test("a denied Agent call records nothing", async ($, on) => {
  const deny = { decision: "deny", reason: "core says no" } as const;
  const h = harness(on, { ...configured({}), check: () => deny });
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("t1", "x"))).toEqual(deny);
  expect(h.gate()?.pending).toBeUndefined();
});

test("an Agent call a baseline rule denies records nothing", async ($, on) => {
  const h = harness(on, configured({ deny: ["Agent"] }));
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("t1", "x"))).toMatchObject({ decision: "deny" });
  expect(h.gate()?.pending).toBeUndefined();
});

test("the main session cannot assign a profile that is not active", async ($, on) => {
  const h = harness(on, configured({}, LISTER));
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("t1", MARKED))).toMatchObject({
    decision: "deny",
    reason:
      "mode-gate: not active in this session: lister (the user can switch them on with /gate-on)",
  });
  expect(h.gate()?.pending).toBeUndefined();
  expect(h.toasts).toEqual([]);
});

test("a headless main session's refused assignment does not suggest /gate-on", async ($, on) => {
  harness(on, configured({}, LISTER));
  await $.session.start(begin(false));
  expect(await $.tool.check(agentCheck("t1", MARKED, { headless: true }))).toMatchObject({
    decision: "deny",
    reason: "mode-gate: not active in this session: lister",
  });
});

test("a subagent cannot assign a profile it does not hold", async ($, on) => {
  harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  expect(await $.tool.check(agentCheck("t1", MARKED, { agentId: "a1" }))).toMatchObject({
    decision: "deny",
    reason: "mode-gate: not assigned to you: lister; stop and report to your parent",
  });
});

test("a Task call is checked like an Agent call", async ($, on) => {
  harness(on, configured({}, LISTER));
  await $.session.start(begin());
  const marked = "mode-gate-profiles: nope\nx";
  expect(await $.tool.check(agentCheck("t1", marked, { tool: "Task" }))).toMatchObject({
    decision: "deny",
    reason: "mode-gate: unknown profiles: nope",
  });
});

test("without a config file a marked Agent call passes and records nothing", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("t1", MARKED))).toEqual({ decision: "allow" });
  expect(h.gate()?.pending).toBeUndefined();
});

test("with a failed config every marked name is unknown", async ($, on) => {
  harness(on, { files: { [USER_CONFIG]: "{" } });
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("t1", MARKED))).toMatchObject({
    decision: "deny",
    reason: "mode-gate: unknown profiles: lister",
  });
});

test("a refused pending-record write fails closed", async ($, on) => {
  harness(on, { ...configured({}), stateDeny: (v) => v.pending !== undefined });
  await $.session.start(begin());
  expect(await $.tool.check(agentCheck("t1", "x"))).toMatchObject({
    decision: "ask",
    reason: FAILED_ASK,
  });
  expect(await $.tool.check(agentCheck("t2", "x", { headless: true }))).toMatchObject({
    decision: "deny",
    reason: FAILED_DENY,
  });
});

// Binding rows: agent.spawn links an Agent call's pending record to the started agent's id.

// The full agent.spawn input, as the engine raises it for a built-in agent.
const spawnOf = (toolUseId: string, more: Partial<AgentSpawnInput> = {}): AgentSpawnInput => ({
  tool_use_id: toolUseId,
  prompt: "",
  description: "d",
  subagentType: "general-purpose",
  provider: { plugin: "engine", tier: "core" },
  parentModel: "m",
  background: false,
  fork: false,
  ...more,
});
const STARTED = { model: "m", agentId: "agent-t1" };

test("probe 5: a spawn through $.agent.spawn reaches the mod's agent.spawn hook", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check(agentCheck("t1", "list the files"));
  expect(await $.agent.spawn(spawnOf("t1"))).toEqual(STARTED);
  expect(h.gate()?.assignments).toEqual({ "agent-t1": { parent: "main", profiles: [] } });
  expect(h.gate()?.pending).not.toHaveProperty("t1");
});

test("a marked spawn binds the profile, and the subagent's Bash call runs", async ($, on) => {
  const h = harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  await $.tool.check(agentCheck("t1", MARKED));
  await $.agent.spawn(spawnOf("t1"));
  expect(h.gate()?.assignments).toEqual({ "agent-t1": { parent: "main", profiles: ["lister"] } });
  expect(await $.tool.call({ ...LS, agentId: "agent-t1" })).toEqual(RAN);
});

test("a bound subagent's refused Bash call names what its parent could assign", async ($, on) => {
  harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  await $.tool.check(agentCheck("t1", "list the files"));
  await $.agent.spawn(spawnOf("t1"));
  expect(await $.tool.call({ ...LS, agentId: "agent-t1" })).toEqual({
    deny: `mode-gate: ${LS_HINT}. profiles your parent could assign: lister; stop and report to your parent`,
  });
});

const unbound: {
  name: string;
  input: AgentSpawnInput;
  answer?: { model: string; agentId?: string };
}[] = [
  { name: "an empty agent id", input: spawnOf("t1"), answer: { model: "m", agentId: "" } },
  { name: "no agent id", input: spawnOf("t1"), answer: { model: "m" } },
  { name: "an empty tool_use_id", input: spawnOf("") },
  { name: "a resume", input: spawnOf("t1", { resume: { agentId: "agent-t1" } }) },
  { name: "a parent that is not the caller", input: spawnOf("t1", { parentAgentId: "x" }) },
  { name: "no pending record", input: spawnOf("t9") },
];
for (const { name, input, answer } of unbound)
  test(`a spawn with ${name} binds nothing`, async ($, on) => {
    const spawn = answer === undefined ? undefined : () => answer;
    const h = harness(on, { ...configured({}), ...(spawn === undefined ? {} : { spawn }) });
    await $.session.start(begin());
    await $.tool.check(agentCheck("t1", "list the files"));
    const result = await $.agent.spawn(input);
    expect(h.log).toContain(`agent.spawn ${input.tool_use_id}`);
    expect(result).toEqual(answer ?? { model: "m", agentId: `agent-${input.tool_use_id}` });
    expect(h.gate()?.assignments ?? {}).toEqual({});
  });

test("a spawn never overwrites an existing assignment", async ($, on) => {
  const seed = { assignments: { "agent-t1": { parent: "main", profiles: [] } } };
  const h = harness(on, { ...configured({}, LISTER), seed });
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  await $.tool.check(agentCheck("t1", MARKED));
  await $.agent.spawn(spawnOf("t1"));
  expect(h.gate()?.assignments).toEqual(seed.assignments);
});

const READER = { reader: { description: "Read files", allow: ["Read"] } };

test("two spawns keep their own assignments", async ($, on) => {
  const h = harness(on, configured({}, { ...LISTER, ...READER }));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister reader"));
  await $.tool.check(agentCheck("t1", MARKED));
  await $.tool.check(agentCheck("t2", "mode-gate-profiles: reader\nread the files"));
  await $.agent.spawn(spawnOf("t2"));
  await $.agent.spawn(spawnOf("t1"));
  expect(h.gate()?.assignments).toEqual({
    "agent-t2": { parent: "main", profiles: ["reader"] },
    "agent-t1": { parent: "main", profiles: ["lister"] },
  });
});

test("/clear drops assignments and pending records, a hot reload keeps them", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check(agentCheck("t1", "x"));
  await $.tool.check(agentCheck("t2", "x"));
  await $.agent.spawn(spawnOf("t1"));
  await $.session.start(begin());
  expect(h.gate()?.assignments).toEqual({ "agent-t1": { parent: "main", profiles: [] } });
  expect(h.gate()?.pending).toEqual({ t2: { requested: [], caller: "main" } });
  await $.session.end(clear);
  expect(h.gate()?.assignments).toBeUndefined();
  expect(h.gate()?.pending).toBeUndefined();
});

test("a failed bind passes the spawn through, unbound", async ($, on) => {
  const stateDeny = (v: { assignments?: object }) => Object.keys(v.assignments ?? {}).length > 0;
  const h = harness(on, { ...configured({}), stateDeny });
  await $.session.start(begin());
  await $.tool.check(agentCheck("t1", "x"));
  expect(await $.agent.spawn(spawnOf("t1"))).toEqual(STARTED);
  expect(h.log).toContain("state.set gate denied");
  expect(h.gate()?.assignments).toBeUndefined();
  expect(h.gate()?.pending).toEqual({ t1: { requested: [], caller: "main" } });
});

// Revocation rows: /gate-off removes the switched-off names from every delegated copy.

const SWITCHED_OFF = "Switched off: lister\nActive: none";

test("/gate-off revokes a bound agent's copy, and /gate-on does not restore it", async ($, on) => {
  const h = harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  await $.tool.check(agentCheck("t1", MARKED));
  await $.agent.spawn(spawnOf("t1"));
  const result = await $.command.run(run("gate-off", "lister"));
  expect(result.text).toBe(SWITCHED_OFF);
  expect(h.gate()?.assignments).toEqual({ "agent-t1": { parent: "main", profiles: [] } });
  expect(await $.tool.call({ ...LS, agentId: "agent-t1" })).toHaveProperty("deny");
  await $.command.run(run("gate-on", "lister"));
  expect(h.gate()?.assignments).toEqual({ "agent-t1": { parent: "main", profiles: [] } });
  expect(await $.tool.call({ ...LS, agentId: "agent-t1" })).toHaveProperty("deny");
});

test("/gate-off all clears a pending record it empties", async ($, on) => {
  const h = harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  await $.tool.check(agentCheck("t2", MARKED));
  expect(h.gate()?.pending).toEqual({ t2: { requested: ["lister"], caller: "main" } });
  await $.command.run(run("gate-off", "all"));
  expect(h.gate()?.pending ?? {}).not.toHaveProperty("t2");
});

test("/gate-off says the same with or without a bound agent", async ($, on) => {
  harness(on, configured({}, LISTER));
  await $.session.start(begin());
  await $.command.run(run("gate-on", "lister"));
  const alone = await $.command.run(run("gate-off", "lister"));
  await $.command.run(run("gate-on", "lister"));
  await $.tool.check(agentCheck("t1", MARKED));
  await $.agent.spawn(spawnOf("t1"));
  const withBound = await $.command.run(run("gate-off", "lister"));
  expect(withBound.text).toBe(alone.text);
  expect(withBound.text).toBe(SWITCHED_OFF);
});

// Decision-log rows: every verdict of tool.check's normal path is one line in the log file.

const LOG = "/repo/logs/mode-gate.log.jsonl";
const TIME_0 = "1970-01-01T00:00:00.000Z";
const linesOf = (h: Harness, path = LOG) => (h.file(path) ?? "").split("\n").filter(Boolean);
const entries = (h: Harness, path = LOG) =>
  linesOf(h, path).map((l) => JSON.parse(l) as Record<string, unknown>);
const COMMIT = { tool: "Bash", input: { command: "git commit -m x" }, approver: "person" } as const;
const READ_X = { tool: "Read", input: { file_path: "x" }, approver: "person" } as const;
const ASKED = { ...LS_INPUT, approver: "person" } as const;
const entryOf = (more: Record<string, unknown>) => ({
  time: TIME_0,
  agent: "main",
  session: "s1",
  rule: null,
  profile: null,
  ...more,
});
const GIT_WRITE = { rule: "Bash(git commit -m *)", profile: "git-write" };

// Answers a config read from `files` and hands a log read to `onLog`.
function readWith(
  files: Record<string, string>,
  onLog: (call: number) => Promise<string>,
): (path: string) => Promise<string> {
  const texts = new Map(Object.entries(files));
  let calls = 0;
  return (path) =>
    path === LOG ? onLog(calls++) : Promise.resolve(texts.get(path) ?? `missing ${path}`);
}

type CheckInput = Parameters<Parameters<TestBody>[0]["tool"]["check"]>[0];

const verdictRows: {
  name: string;
  options: HarnessOptions;
  gateOn?: string;
  check: CheckInput;
  entry: Record<string, unknown>;
}[] = [
  {
    name: "an allow by a profile rule",
    options: configured({}),
    gateOn: "git-write",
    check: COMMIT,
    entry: entryOf({ verdict: "allow", source: "rule", tool: "Bash", ...GIT_WRITE }),
  },
  {
    name: "an unmatched Bash ask",
    options: configured({}),
    check: ASKED,
    entry: entryOf({ verdict: "ask", source: "bash-downgrade", tool: "Bash" }),
  },
  {
    name: "a deny by a baseline rule",
    options: configured({ deny: ["Read"] }),
    check: READ_X,
    entry: entryOf({
      verdict: "deny",
      source: "rule",
      tool: "Read",
      rule: "Read",
      profile: "baseline",
    }),
  },
  {
    name: "a Claude Code allow under an ask ceiling",
    options: configured({}),
    check: { ...READ_X, ceiling: "ask" },
    entry: entryOf({ verdict: "ask", source: "claude-code", tool: "Read" }),
  },
  {
    name: "an allow the version check turns off",
    options: { ...configured({}), version: { version: "2.1.300", base: "2.1.300" } },
    gateOn: "git-write",
    check: COMMIT,
    entry: entryOf({ verdict: "ask", source: "version", tool: "Bash", ...GIT_WRITE }),
  },
];
for (const { name, options, gateOn, check, entry } of verdictRows)
  test(`the log holds one entry for ${name}`, async ($, on) => {
    const h = harness(on, options);
    await $.session.start(begin());
    if (gateOn !== undefined) await $.command.run(run("gate-on", gateOn));
    await $.tool.check(check);
    expect(entries(h)).toEqual([entry]);
  });

test("while the mod is not set up no entry is written", async ($, on) => {
  const h = harness(on, { files: {} });
  await $.session.start(begin());
  const edit = { tool: "Edit", input: { file_path: "/repo/.claude/settings.json" } };
  expect(await $.tool.check({ ...edit, approver: "person" })).toMatchObject({ decision: "deny" });
  expect(await $.tool.check(ASKED)).toEqual({ decision: "allow" });
  expect(h.log.filter((l) => l.startsWith("fs.write"))).toEqual([]);
});

const logDirRows: [string, Record<string, string>, string][] = [
  ["a relative logDir", { [USER_CONFIG]: '{"logDir":"out"}' }, "/repo/out/mode-gate.log.jsonl"],
  ["an absolute logDir", { [USER_CONFIG]: '{"logDir":"/var/l"}' }, "/var/l/mode-gate.log.jsonl"],
  ["an invalid user file", { [USER_CONFIG]: "{" }, LOG],
  [
    "a valid user file beside an invalid project file",
    { [USER_CONFIG]: '{"logDir":"out"}', "/repo/.mode-gate.json": "{" },
    "/repo/out/mode-gate.log.jsonl",
  ],
];
for (const [name, files, path] of logDirRows)
  test(`with ${name} the log is ${path}`, async ($, on) => {
    const h = harness(on, { files });
    await $.session.start(begin());
    await $.tool.check(ASKED);
    expect(linesOf(h, path)).toHaveLength(1);
  });

test("a full log keeps the newest 1000 lines, a malformed line included", async ($, on) => {
  const valid = Array.from({ length: 998 }, (_, i) => `{"n":${String(i)}}`);
  const seeded = ["old-1", "{oops", ...valid];
  const h = harness(on, {
    files: { ...configured({}).files, [LOG]: seeded.join("\n") + "\n" },
  });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  const lines = linesOf(h);
  expect(lines).toHaveLength(1000);
  expect(lines.slice(0, 999)).toEqual(seeded.slice(1));
  expect(JSON.parse(lines[999] ?? "")).toMatchObject({ verdict: "ask" });
  expect(h.file(LOG)?.endsWith("\n")).toBe(true);
});

test("a missing log is created with one line, and a Bash check makes no fs.stat call", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  const from = h.log.length;
  await $.tool.check(ASKED);
  expect(linesOf(h)).toHaveLength(1);
  expect(h.log.slice(from).filter((l) => l.startsWith("fs.stat"))).toEqual([]);
});

test("a rejected log read sets logFailing and leaves the file unchanged", async ($, on) => {
  const files = { ...configured({}).files, [LOG]: "seed\n" };
  const read = readWith(files, () => Promise.reject(new Error("locked")));
  const h = harness(on, { files, read });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toMatchObject({ decision: "ask" });
  expect(h.gate()?.logFailing).toBe(true);
  expect(h.file(LOG)).toBe("seed\n");
});

test("a rejected clock sets logFailing and writes no entry", async ($, on) => {
  const h = harness(on, { ...configured({}), clock: false });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  expect(h.gate()?.logFailing).toBe(true);
  expect(h.file(LOG)).toBeUndefined();
});

test("two overlapping writes both land", async ($, on) => {
  const held = hold();
  const files = { ...configured({}).files, [LOG]: "seed\n" };
  const read = readWith(files, (call) =>
    call === 0 ? held.wait().then(() => "seed\n") : Promise.resolve("seed\n"),
  );
  const h = harness(on, { files, read });
  await $.session.start(begin());
  const first = $.tool.check(ASKED);
  const second = $.tool.check(ASKED);
  await held.reached;
  held.release();
  await Promise.all([first, second]);
  expect(linesOf(h)).toHaveLength(3);
});

test("a failed first write does not stop the second", async ($, on) => {
  const h = harness(on, { ...configured({}), write: (_p, _t, call) => call === 0 });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  expect(h.gate()?.logFailing).toBe(true);
  await $.tool.check(ASKED);
  expect(linesOf(h)).toHaveLength(1);
  expect(h.gate()?.logFailing).toBe(false);
});

test("a failed write leaves the verdict, shows log: failing and survives /clear", async ($, on) => {
  let refuse = true;
  const options = configured({ allow: ["Bash(ls)"], deny: ["Read"] });
  const h = harness(on, { ...options, write: () => refuse });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toMatchObject({
    decision: "allow",
    reason: "mode-gate: allow by rule Bash(ls) (baseline)",
  });
  expect(await $.tool.check(READ_X)).toMatchObject({
    decision: "deny",
    reason: "mode-gate: deny by rule Read (baseline)",
  });
  expect(h.gate()?.logFailing).toBe(true);
  expect((await $.command.run(run("gate-status"))).text).toContain("log: failing");
  await $.session.end(clear);
  expect(h.gate()?.logFailing).toBe(true);
  refuse = false;
  await $.tool.check(ASKED);
  expect(h.gate()?.logFailing).toBe(false);
  expect(linesOf(h)).toHaveLength(1);
});

test("a successful write while logFailing is unset writes no state", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  const before = h.writes.length;
  await $.tool.check(ASKED);
  expect(linesOf(h)).toHaveLength(1);
  expect(h.writes).toHaveLength(before);
});

// Harness rows: the mod's own log writes drive the fs.write, clock and session.id answers.

test("a second check reads the first's log back, past a read override", async ($, on) => {
  const files = configured({}).files;
  const read = readWith(files, () => Promise.reject(new Error("not seeded")));
  const h = harness(on, { files, read });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  await $.tool.check(ASKED);
  expect(linesOf(h)).toHaveLength(2);
  expect(h.gate()?.logFailing).toBeUndefined();
});

test("the entry's time comes from the clock", async ($, on) => {
  const h = harness(on, { ...configured({}), clock: 1000 });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  expect(entries(h)[0]).toMatchObject({ time: "1970-01-01T00:00:01.000Z" });
});

test("without a session id the entry is written without one", async ($, on) => {
  const h = harness(on, { ...configured({}), sessionId: null });
  await $.session.start(begin());
  await $.tool.check(ASKED);
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).not.toHaveProperty("session");
});

// Decision-log rows for tool.call and Claude Code's deny.

test("a tool.call deny is one entry and never reaches tool.check", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  expect(await $.tool.call({ ...LS, agentId: "a1" })).toEqual({ deny: SUB_DENY });
  expect(h.log).not.toContain("tool.check Bash");
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).toMatchObject(
    entryOf({ verdict: "deny", source: "subagent-bash", tool: "Bash", agent: "a1" }),
  );
});

// The kit gives every $.tool.call a tool_use_id, so the entry carries a toolCallId.
test("an allowed tool.call logs only its check's entry", async ($, on) => {
  const h = harness(on, configured({ allow: ["Bash(ls)"] }));
  await $.session.start(begin());
  expect(await $.tool.call(LS)).toEqual(RAN);
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).toMatchObject(
    entryOf({
      verdict: "allow",
      source: "rule",
      tool: "Bash",
      rule: "Bash(ls)",
      profile: "baseline",
    }),
  );
});

const SECRET = "FAKE-SECRET-123";
const SECRET_DENY = {
  decision: "deny",
  rule: `Bash(curl -H "Authorization: Bearer ${SECRET}" *)`,
} as const;

test("Claude Code's deny is one entry without its rule string", async ($, on) => {
  const h = harness(on, { ...configured({}), check: () => SECRET_DENY });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  expect(entries(h)).toEqual([entryOf({ verdict: "deny", source: "claude-code", tool: "Bash" })]);
  expect(h.file(LOG)).not.toContain(SECRET);
});

test("Claude Code's deny stands when the log write fails", async ($, on) => {
  const h = harness(on, { ...configured({}), write: () => true, check: () => SECRET_DENY });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  expect(h.gate()?.logFailing).toBe(true);
});

test("Claude Code's deny stands without a session id, logged without one", async ($, on) => {
  const h = harness(on, { ...configured({}), sessionId: null, check: () => SECRET_DENY });
  await $.session.start(begin());
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
  expect(entries(h)).toHaveLength(1);
  expect(entries(h)[0]).not.toHaveProperty("session");
});

// root null makes the lazy load throw: no session.start has stored a config.
test("Claude Code's deny stands when the lazy load throws", async ($, on) => {
  harness(on, { root: null, check: () => SECRET_DENY });
  expect(await $.tool.check(ASKED)).toEqual(SECRET_DENY);
});

const SECRET_BASH = `curl -H "Authorization: Bearer ${SECRET}" x`;
const secretRows: [string, Lists][] = [
  ["allowed", { allow: ["Bash(curl *)"] }],
  ["asked", {}],
];
for (const [name, baseline] of secretRows)
  test(`an ${name} Bash command holding a secret is never written`, async ($, on) => {
    const h = harness(on, configured(baseline));
    await $.session.start(begin());
    await $.tool.check({ tool: "Bash", input: { command: SECRET_BASH }, approver: "person" });
    expect(entries(h)).toHaveLength(1);
    expect(h.file(LOG)).not.toContain(SECRET);
  });

test("the entry carries toolCallId only when the query has a tool_use_id", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check({ ...ASKED, tool_use_id: "t1" });
  await $.tool.check(ASKED);
  const [withId, without] = entries(h);
  expect(withId).toMatchObject({ toolCallId: "t1", agent: "main" });
  expect(without).not.toHaveProperty("toolCallId");
});

test("the entry names the agent id, and a non-string tool is null", async ($, on) => {
  const h = harness(on, configured({}));
  await $.session.start(begin());
  await $.tool.check({ ...ASKED, agentId: "a1" });
  await $.tool.check({ ...ASKED, tool: 42 as unknown as string });
  const [sub, odd] = entries(h);
  expect(sub).toMatchObject({ agent: "a1", tool: "Bash" });
  expect(odd).toMatchObject({ agent: "main", tool: null });
});
