import { expect, test } from "claude-code/testing";
import { USER_CONFIG, begin, harness, run } from "./harness";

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
