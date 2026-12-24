import type { AgentSpawnInput } from "claude-code";
import { expect, test } from "claude-code/testing";
import { USER_CONFIG, begin, clear, harness, run } from "./harness";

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

// root null makes the lazy load throw: no session.start has stored a config.
test("Claude Code's deny stands when the lazy load throws", async ($, on) => {
  const deny = { decision: "deny", reason: "core says no" } as const;
  harness(on, { root: null, check: () => deny });
  expect(await $.tool.check({ ...LS_INPUT, approver: "person" })).toEqual(deny);
});
