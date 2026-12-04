import { describe, expect, it } from "vitest";
import {
  ARG_ON_NON_BASH,
  OVER_BROAD_WARNING,
  STAR_POSITION,
  profileNameMessage,
  validateConfig,
} from "../plugin/hooks/config";
import { runSetup } from "../plugin/hooks/setup";
import type { SetupResult } from "../plugin/hooks/setup";
import { DEFAULT_CONFIG, USER_CONFIG } from "./config-fixtures";
import { input, loaded, perms, settings } from "./fixtures/setup/inputs";
import {
  ASK_GAPS,
  EXAMPLES_URL,
  ISSUES_HINT,
  LEFT_OUT_MEANING,
  LOCAL_SETTINGS,
  NO_BASH_ALLOW,
  SUBAGENT_NOTE,
  WORKED_EXAMPLE,
  WORKED_PROFILE,
} from "./fixtures/setup/notes";
import { LEFT_OUT_ALLOWS, ROOT_NAMES, WARNED_ALLOWS } from "./fixtures/setup/tables";

const USAGE = "Usage: /gate-setup [write|add] [name]";
const VALID = JSON.stringify({ baseline: { allow: ["Read"] } });
const WORKAROUND =
  "unset MODE_GATE_CONFIG, run /gate-setup write (it writes the default path), then move the file to the MODE_GATE_CONFIG path";

function expectDisplayOnly(r: SetupResult): void {
  expect(r.isTextDisplayOnly).toBe(true);
}

function expectRefused(r: SetupResult, text: string): void {
  expectDisplayOnly(r);
  expect(r.exitCode).toBe(1);
  expect(r.write).toBeUndefined();
  expect(r.text).toContain(text);
}

function expectWritten(r: SetupResult): void {
  expectDisplayOnly(r);
  expect(r.exitCode).toBe(0);
  expect(r.write?.path).toBe(DEFAULT_CONFIG);
}

describe("runSetup: arguments", () => {
  it("trims the arguments", () => {
    expectWritten(runSetup(input({ args: "  write  " })));
  });

  it.each(["WRITE", "Add", "write a b", "foo"])("shows the usage for %j", (args) => {
    expectRefused(runSetup(input({ args })), USAGE);
  });

  it("takes a name as the second token", () => {
    expectWritten(runSetup(input({ args: "write myname" })));
  });
});

describe("runSetup: origin", () => {
  it.each(["composer", "bridge"])("writes from %s", (originKind) => {
    expectWritten(runSetup(input({ args: "write", originKind })));
  });

  it.each(
    ["sdk", "plugin", "unclassified"].flatMap((originKind) => [
      ["write", originKind],
      ["add", originKind],
    ]),
  )("refuses %s from %s", (args, originKind) => {
    expectRefused(runSetup(input({ args, originKind })), "only from the prompt");
  });

  it("shows the preview from any origin", () => {
    const r = runSetup(input({ originKind: "sdk" }));
    expectDisplayOnly(r);
    expect(r.exitCode).toBe(0);
    expect(r.text).toContain("Preview, nothing written");
  });
});

describe("runSetup: refusals", () => {
  it("refuses write while a config exists", async () => {
    const load = await loaded({ [DEFAULT_CONFIG]: VALID });
    expectRefused(runSetup(input({ args: "write", load, fileText: VALID })), "exists");
  });

  it("refuses add while not set up", () => {
    expectRefused(runSetup(input({ args: "add" })), "not set up — run /gate-setup write");
  });

  it("shows the load errors of a config that failed to load", async () => {
    const r = runSetup(input({ load: await loaded({ [DEFAULT_CONFIG]: "{" }), fileText: "{" }));
    expectRefused(r, `${DEFAULT_CONFIG} is not valid JSON`);
    expect(r.text).not.toContain("Preview");
  });

  it("offers the workaround when MODE_GATE_CONFIG names a missing file", async () => {
    const load = await loaded({}, { MODE_GATE_CONFIG: USER_CONFIG });
    const r = runSetup(input({ args: "write", load }));
    expectRefused(r, "MODE_GATE_CONFIG names a missing file");
    expect(r.text).toContain(WORKAROUND);
  });

  it("offers no workaround for another load error", async () => {
    const r = runSetup(input({ load: await loaded({ [DEFAULT_CONFIG]: "{" }) }));
    expect(r.text).not.toContain(WORKAROUND);
  });

  it.each(
    ["user", "policy", "project", "local"].flatMap((source) => [
      ["", source],
      ["write", source],
    ]),
  )("shows a failed read for args %j of the %s settings", (args, source) => {
    const r = runSetup(input({ args, settings: settings({ [source]: { error: "EACCES" } }) }));
    expectRefused(r, "EACCES");
    expect(r.text).toContain(source);
  });

  it("lets a load error win over a failed settings read", async () => {
    const r = runSetup(
      input({
        load: await loaded({ [DEFAULT_CONFIG]: "{" }),
        settings: settings({ user: { error: "EACCES" } }),
      }),
    );
    expectRefused(r, "is not valid JSON");
    expect(r.text).not.toContain("EACCES");
  });

  it("ignores a failed read of the flag settings", () => {
    expectWritten(
      runSetup(input({ args: "write", settings: settings({ flag: { error: "EACCES" } }) })),
    );
  });
});

describe("runSetup: the plan", () => {
  it("writes the empty starter baseline while not set up and shows what it wrote", () => {
    const r = runSetup(input({ args: "write" }));
    expectWritten(r);
    const text = r.write?.text ?? "";
    expect(JSON.parse(text)).toStrictEqual({ baseline: { allow: [], ask: [], deny: [] } });
    expect(text.endsWith("}\n")).toBe(true);
    expect(r.text).toContain(text);
  });

  it("names the config path in the preview while not set up", () => {
    const r = runSetup(input());
    expectDisplayOnly(r);
    expect(r.exitCode).toBe(0);
    expect(r.write).toBeUndefined();
    expect(r.text).toContain(DEFAULT_CONFIG);
  });

  it("refuses add when there is nothing to add", async () => {
    const load = await loaded({ [DEFAULT_CONFIG]: VALID });
    expectRefused(runSetup(input({ args: "add", load, fileText: VALID })), "Nothing to add");
  });

  it("shows nothing to add in the preview with a config present", async () => {
    const load = await loaded({ [DEFAULT_CONFIG]: VALID });
    const r = runSetup(input({ load, fileText: VALID }));
    expectDisplayOnly(r);
    expect(r.exitCode).toBe(0);
    expect(r.write).toBeUndefined();
    expect(r.text).toContain("Nothing to add");
  });
});

interface WrittenFile {
  baseline: { allow: string[]; ask: string[]; deny: string[] };
  profiles?: Record<string, { description: string; delegable: boolean; allow: string[] }>;
}

function written(r: SetupResult): WrittenFile {
  expectWritten(r);
  const file: unknown = JSON.parse(r.write?.text ?? "");
  expect(validateConfig(file, "user").filter((i) => i.severity === "error")).toStrictEqual([]);
  return file as WrittenFile;
}

function write(overrides: Parameters<typeof input>[0] = {}): WrittenFile {
  return written(runSetup(input({ args: "write", ...overrides })));
}

function profileNames(file: WrittenFile): string[] {
  return Object.keys(file.profiles ?? {});
}

describe("runSetup: allow routing", () => {
  it("puts the user and policy allows into the baseline, in that order", () => {
    const file = write({
      settings: settings({ user: perms({ allow: ["Read"] }), policy: perms({ allow: ["Grep"] }) }),
    });
    expect(file.baseline.allow).toStrictEqual(["Read", "Grep"]);
    expect(file.profiles).toBeUndefined();
  });

  it("puts the project and local allows into the project profile", () => {
    const file = write({
      settings: settings({
        project: perms({ allow: ["Bash(npm run check)"] }),
        local: perms({ allow: ["Bash(npm test)"] }),
      }),
    });
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual([
      "Bash(npm run check)",
      "Bash(npm test)",
    ]);
    expect(file.baseline).toStrictEqual({ allow: [], ask: [], deny: [] });
  });

  it("writes an empty baseline when only the project has allows", () => {
    const file = write({ settings: settings({ local: perms({ allow: ["Read"] }) }) });
    expect(file.baseline.allow).toStrictEqual([]);
    expect(profileNames(file)).toStrictEqual(["claude-mode-gate"]);
  });
});

describe("runSetup: input shape", () => {
  it("leaves out permissions that are not an object", () => {
    const r = runSetup(input({ args: "write", settings: settings({ local: perms("x") }) }));
    expect(written(r).profiles).toBeUndefined();
    expect(r.text).toContain("permissions (local): not an object");
  });

  it("leaves out an allow that is not a list", () => {
    const r = runSetup(input({ settings: settings({ user: perms({ allow: "Read" }) }) }));
    expect(r.text).toContain("allow (user): not a list");
  });

  it("leaves out an entry that is not a string and keeps the rest", () => {
    const r = runSetup(
      input({ args: "write", settings: settings({ user: perms({ allow: [3, "Read"] }) }) }),
    );
    expect(written(r).baseline.allow).toStrictEqual(["Read"]);
    expect(r.text).toContain("3 (user): not a string");
  });

  it.each([{ model: "x" }, null, "x"])("reads the settings value %j as empty", (value) => {
    const r = runSetup(input({ args: "write", settings: settings({ user: { value } }) }));
    expect(written(r).baseline.allow).toStrictEqual([]);
    expect(r.text).not.toContain("Left out");
  });
});

describe("runSetup: profile names", () => {
  const allowing = settings({ project: perms({ allow: ["Read"] }) });

  it.each(ROOT_NAMES)("names the profile for root %j %j", (root, name) => {
    expect(profileNames(write({ root, settings: allowing }))).toStrictEqual([name]);
  });

  it("refuses an invalid explicit name", () => {
    const r = runSetup(input({ args: "write Bad_Name", settings: allowing }));
    expectRefused(r, profileNameMessage("Bad_Name"));
  });

  it("refuses a built-in profile name", () => {
    expectRefused(runSetup(input({ args: "write git-write", settings: allowing })), "built-in");
  });

  it("uses an explicit name with its description", () => {
    const file = write({ args: "write mine", settings: allowing });
    expect(file.profiles).toStrictEqual({
      mine: {
        description: "Rules from mine's Claude Code settings",
        delegable: true,
        allow: ["Read"],
      },
    });
  });
});

const WARNINGS_HEADING = "Validator warnings for the whole file (existing ones included):";
const FLAG_SKIPPED = "flag settings could not be read and were skipped";
const FLAG_NOTE = "--settings";
const MANAGED_ONLY = "allowManagedPermissionRulesOnly";

function writeAllows(...allow: string[]): { r: SetupResult; file: WrittenFile } {
  const r = runSetup(input({ args: "write", settings: settings({ user: perms({ allow }) }) }));
  return { r, file: written(r) };
}

// The text after the warnings heading, so a warning is not matched in the file text.
function warningsOf(r: SetupResult): string {
  const at = r.text.indexOf(WARNINGS_HEADING);
  return at === -1 ? "" : r.text.slice(at);
}

describe("runSetup: rule conversion and validation", () => {
  it.each(LEFT_OUT_ALLOWS)(
    "leaves out the allow %j with the validator's message",
    (rule, message) => {
      const { r, file } = writeAllows(rule, "Read");
      expect(file.baseline.allow).toStrictEqual(["Read"]);
      expect(r.text).toContain(`- ${rule} (user): ${message}`);
    },
  );

  it.each(WARNED_ALLOWS)(
    "keeps the allow %j and shows its warning under the heading",
    (rule, message) => {
      const { r, file } = writeAllows(rule);
      expect(file.baseline.allow).toStrictEqual([rule]);
      expect(warningsOf(r)).toContain(message);
      expect(r.text).not.toContain("Left out");
    },
  );

  it("shows no warnings heading for a clean file", () => {
    expect(writeAllows("Read").r.text).not.toContain(WARNINGS_HEADING);
  });

  it("writes mcp__s__* as the bare server", () => {
    expect(writeAllows("mcp__s__*").file.baseline.allow).toStrictEqual(["mcp__s"]);
  });

  it("writes Task as Agent and lists Task(x) by its original text", () => {
    const { r, file } = writeAllows("Task", "Task(x)");
    expect(file.baseline.allow).toStrictEqual(["Agent"]);
    expect(r.text).toContain(`- Task(x) (user): ${ARG_ON_NON_BASH}`);
    expect(r.text).not.toContain("Agent(x)");
  });

  it("lists a mapped mcp rule by its original text", () => {
    const { r, file } = writeAllows("mcp___s__*");
    expect(file.baseline.allow).toStrictEqual([]);
    expect(r.text).toContain("- mcp___s__* (user):");
    expect(r.text).not.toContain("- mcp___s (user)");
  });

  it("converts the project allows too", () => {
    const file = write({ settings: settings({ local: perms({ allow: ["Task", "Bash"] }) }) });
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(["Agent"]);
  });
});

describe("runSetup: flag settings", () => {
  it.each(["allow", "ask", "deny"])("does not import flag rules in %s and says so", (list) => {
    const flag = perms({ [list]: ["Bash(x)"] });
    const r = runSetup(input({ args: "write", settings: settings({ flag }) }));
    expect(written(r)).toStrictEqual({ baseline: { allow: [], ask: [], deny: [] } });
    expect(r.text).toContain(FLAG_NOTE);
  });

  it.each([{}, null, { permissions: "x" }, { permissions: { allow: [], defaultMode: "plan" } }])(
    "adds no flag note for %j",
    (value) => {
      const r = runSetup(input({ settings: settings({ flag: { value } }) }));
      expect(r.text).not.toContain(FLAG_NOTE);
      expect(r.text).not.toContain(FLAG_SKIPPED);
    },
  );

  it("notes a failed flag read and still shows the preview", () => {
    const r = runSetup(input({ settings: settings({ flag: { error: "EACCES" } }) }));
    expect(r.exitCode).toBe(0);
    expect(r.text).toContain("Preview, nothing written");
    expect(r.text).toContain(FLAG_SKIPPED);
  });
});

describe("runSetup: managed-only", () => {
  const others = {
    user: perms({ allow: ["Read"] }),
    project: perms({ allow: ["Bash(npm test)"] }),
  };

  it.each([
    { allowManagedPermissionRulesOnly: true, permissions: { allow: ["Grep"] } },
    { permissions: { allowManagedPermissionRulesOnly: true, allow: ["Grep"] } },
  ])("imports only the policy rules for %j", (value) => {
    const r = runSetup(
      input({ args: "write", settings: settings({ ...others, policy: { value } }) }),
    );
    const file = written(r);
    expect(file.baseline.allow).toStrictEqual(["Grep"]);
    expect(file.profiles).toBeUndefined();
    expect(r.text).toContain(MANAGED_ONLY);
  });

  it.each([{ allowManagedPermissionRulesOnly: "true" }, null])(
    "ignores the policy value %j",
    (value) => {
      const r = runSetup(
        input({ args: "write", settings: settings({ ...others, policy: { value } }) }),
      );
      expect(written(r).baseline.allow).toStrictEqual(["Read"]);
      expect(r.text).not.toContain(MANAGED_ONLY);
    },
  );
});

const BROAD_NOTE = "asks in every repo";

function writeWith(sources: Partial<Parameters<typeof settings>[0]>): {
  r: SetupResult;
  file: WrittenFile;
} {
  const r = runSetup(input({ args: "write", settings: settings(sources) }));
  return { r, file: written(r) };
}

describe("runSetup: asks", () => {
  it("puts a project ask into the baseline", () => {
    const { file } = writeWith({ project: perms({ ask: ["Bash(git push --force *)"] }) });
    expect(file.baseline.ask).toStrictEqual(["Bash(git push --force *)"]);
  });

  it("puts the asks of every scope into the baseline, in source order", () => {
    const { file } = writeWith({
      local: perms({ ask: ["Bash(d)"] }),
      project: perms({ ask: ["Bash(c)"] }),
      policy: perms({ ask: ["Bash(b)"] }),
      user: perms({ ask: ["Bash(a)"] }),
    });
    expect(file.baseline.ask).toStrictEqual(["Bash(a)", "Bash(b)", "Bash(c)", "Bash(d)"]);
  });

  it("drops an allow with the same pattern as an ask and lists it", () => {
    const { r, file } = writeWith({
      user: perms({ allow: ["Bash(git push:*)", "Read"], ask: ["Bash(git push *)"] }),
    });
    expect(file.baseline).toStrictEqual({ allow: ["Read"], ask: ["Bash(git push *)"], deny: [] });
    expect(r.text).toContain(
      "- Bash(git push:*) (user): same pattern as ask Bash(git push *); the ask wins",
    );
  });

  it("drops a project allow equal to a user ask from the profile", () => {
    const { r, file } = writeWith({
      user: perms({ ask: ["Bash(npm publish)"] }),
      project: perms({ allow: ["Bash(npm publish)", "Bash(npm test)"] }),
    });
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(["Bash(npm test)"]);
    expect(r.text).toContain("- Bash(npm publish) (project): same pattern as ask");
  });

  it("keeps an allow in the baseline only, not again in the profile", () => {
    const { file } = writeWith({
      user: perms({ allow: ["Read"] }),
      local: perms({ allow: ["Read", "Grep"] }),
    });
    expect(file.baseline.allow).toStrictEqual(["Read"]);
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(["Grep"]);
  });

  it("writes no profile when every project allow is already in the baseline", () => {
    const { file } = writeWith({
      user: perms({ allow: ["Read"] }),
      local: perms({ allow: ["Read"] }),
    });
    expect(file.profiles).toBeUndefined();
  });

  it("keeps the first spelling of the same pattern", () => {
    const { file } = writeWith({ local: perms({ allow: ["Bash(x:*)", "Bash(x *)"] }) });
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(["Bash(x:*)"]);
  });

  it("writes the same ask once", () => {
    const { file } = writeWith({
      project: perms({ ask: ["Bash(rm *)"] }),
      local: perms({ ask: ["Bash(rm:*)"] }),
    });
    expect(file.baseline.ask).toStrictEqual(["Bash(rm *)"]);
  });

  it.each([
    ["Edit", ["Edit", "Write", "NotebookEdit"]],
    ["Read", ["Read", "Grep", "Glob"]],
  ])("expands the ask %j to its family", (ask, family) => {
    expect(writeWith({ user: perms({ ask: [ask] }) }).file.baseline.ask).toStrictEqual(family);
  });

  it("drops an allow of a family member the expanded ask holds", () => {
    const { r, file } = writeWith({ user: perms({ allow: ["Write"], ask: ["Edit"] }) });
    expect(file.baseline.allow).toStrictEqual([]);
    expect(r.text).toContain("- Write (user): same pattern as ask Edit; the ask wins");
  });

  it.each(["*", "Bash", "mcp__x", "mcp__x__*"])(
    "imports the local ask %j and flags it as asking in every repo",
    (ask) => {
      const { r, file } = writeWith({ local: perms({ ask: [ask] }) });
      expect(file.baseline.ask).toHaveLength(1);
      expect(r.text).toContain(BROAD_NOTE);
      expect(r.text).toContain(`${ask} (local)`);
    },
  );

  it("flags a project ask with an empty Bash prefix", () => {
    const { r } = writeWith({ project: perms({ ask: ["Bash(*)"] }) });
    expect(r.text).toContain(BROAD_NOTE);
  });

  it.each(["Bash(rm *)", "mcp__x__y", "Edit"])("does not flag the narrow local ask %j", (ask) => {
    expect(writeWith({ local: perms({ ask: [ask] }) }).r.text).not.toContain(BROAD_NOTE);
  });

  it("imports a user ask Bash without flagging it", () => {
    const { r, file } = writeWith({ user: perms({ ask: ["Bash"] }) });
    expect(file.baseline.ask).toStrictEqual(["Bash"]);
    expect(r.text).not.toContain(BROAD_NOTE);
  });

  it("maps the ask Task to Agent and drops the allow Agent", () => {
    const { r, file } = writeWith({ user: perms({ allow: ["Agent"], ask: ["Task"] }) });
    expect(file.baseline).toStrictEqual({ allow: [], ask: ["Agent"], deny: [] });
    expect(r.text).toContain("- Agent (user): same pattern as ask Task; the ask wins");
  });

  it("leaves out an ask the config cannot express", () => {
    const { r, file } = writeWith({ project: perms({ ask: ["Bash(git push * --force)"] }) });
    expect(file.baseline.ask).toStrictEqual([]);
    expect(r.text).toContain(`- Bash(git push * --force) (project): ${STAR_POSITION}`);
  });

  it("imports only the policy asks under managed-only", () => {
    const policy = { value: { allowManagedPermissionRulesOnly: true, permissions: {} } };
    const { file } = writeWith({ policy, project: perms({ ask: ["Bash(rm *)"] }) });
    expect(file.baseline.ask).toStrictEqual([]);
  });
});

function narrowedLine(rule: string, source: string, ask: string): string {
  return `- ${rule} (${source}): narrowed by the ask \`${ask}\`, which mode-gate cannot express`;
}

describe("runSetup: narrowing by inexpressible asks", () => {
  const FORCE = "Bash(git push * --force)";

  it("drops the Bash allows the ask's head narrows and lists them", () => {
    const allow = ["Bash(git push *)", "Bash(git *)", "Bash(git push)"];
    const { r, file } = writeWith({ user: perms({ allow, ask: [FORCE] }) });
    expect(file.baseline.allow).toStrictEqual([]);
    for (const rule of allow) expect(r.text).toContain(narrowedLine(rule, "user", FORCE));
  });

  it("keeps a Bash allow the ask's head does not narrow", () => {
    const { r, file } = writeWith({
      user: perms({ allow: ["Bash(npm run check)"], ask: [FORCE] }),
    });
    expect(file.baseline.allow).toStrictEqual(["Bash(npm run check)"]);
    expect(r.text).not.toContain("narrowed by");
  });

  it("narrows every Bash allow with an empty head", () => {
    const allow = ["Bash(npm run check)", "Bash(git *)", "Read"];
    const { file } = writeWith({ user: perms({ allow, ask: ["Bash(* --force)"] }) });
    expect(file.baseline.allow).toStrictEqual(["Read"]);
  });

  it.each([
    ["Edit(.env)", ["Edit", "Write", "NotebookEdit"]],
    ["Read(secrets/**)", ["Grep", "Glob"]],
  ])("drops the family allows the ask %j narrows", (ask, allow) => {
    const { r, file } = writeWith({ user: perms({ allow: [...allow, "Bash(x)"], ask: [ask] }) });
    expect(file.baseline.allow).toStrictEqual(["Bash(x)"]);
    for (const rule of allow) expect(r.text).toContain(narrowedLine(rule, "user", ask));
  });

  it("drops the bare server allow of the ask's server", () => {
    const { file } = writeWith({
      user: perms({ allow: ["mcp__s", "mcp__other"], ask: ["mcp__s__t(x)"] }),
    });
    expect(file.baseline.allow).toStrictEqual(["mcp__other"]);
  });

  it("never drops an allow for an expressible ask", () => {
    const { r, file } = writeWith({
      user: perms({ allow: ["Bash(git push *)"], ask: ["Bash(git push --force *)"] }),
    });
    expect(file.baseline).toStrictEqual({
      allow: ["Bash(git push *)"],
      ask: ["Bash(git push --force *)"],
      deny: [],
    });
    expect(r.text).not.toContain("narrowed by");
  });

  it("drops a user allow for a project ask", () => {
    const { r, file } = writeWith({
      user: perms({ allow: ["Bash(git push *)"] }),
      project: perms({ ask: [FORCE] }),
    });
    expect(file.baseline.allow).toStrictEqual([]);
    expect(r.text).toContain(narrowedLine("Bash(git push *)", "user", FORCE));
  });

  it("drops a profile allow too", () => {
    const { file } = writeWith({
      user: perms({ ask: [FORCE] }),
      local: perms({ allow: ["Bash(git push *)", "Bash(npm test)"] }),
    });
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(["Bash(npm test)"]);
  });

  it("drops no allow in the worked example", () => {
    const allow = ["Bash(npm run check)", "Bash(npm run test *)"];
    const { file } = writeWith({
      project: perms({ allow, ask: [FORCE, "Bash(git push * -f)"] }),
    });
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(allow);
  });
});

const BOM = String.fromCodePoint(0xfeff);
const PROFILE = (allow: string[]): WrittenFile["profiles"] => ({
  "claude-mode-gate": {
    description: "Rules from claude-mode-gate's Claude Code settings",
    delegable: true,
    allow,
  },
});
const OTHER_PROFILE = { description: "Mine", allow: ["Grep"] };

async function addInput(
  old: unknown,
  overrides: Parameters<typeof input>[0] = {},
  fileText = JSON.stringify(old),
): Promise<Parameters<typeof runSetup>[0]> {
  const load = await loaded({ [DEFAULT_CONFIG]: fileText });
  expect(load.ok && load.setUp).toBe(true);
  return input({ args: "add", load, fileText, ...overrides });
}

// The add result, its parsed file, and a check that it prints exactly what it wrote.
async function add(
  old: unknown,
  sources: Partial<Parameters<typeof settings>[0]>,
  overrides: Parameters<typeof input>[0] = {},
): Promise<{ r: SetupResult; file: unknown }> {
  const r = runSetup(await addInput(old, { settings: settings(sources), ...overrides }));
  expectWritten(r);
  const text = r.write?.text ?? "";
  expect(r.text).toContain(text);
  return { r, file: JSON.parse(text) };
}

describe("runSetup: add", () => {
  const OLD = { baseline: { allow: ["Read"] } };
  const LOCAL = { local: perms({ allow: ["Bash(npm test)"] }) };
  const FORCE = "Bash(git push * --force)";

  it("adds the repo profile and leaves the rest untouched", async () => {
    const { file } = await add(OLD, LOCAL);
    expect(file).toStrictEqual({ ...OLD, profiles: PROFILE(["Bash(npm test)"]) });
  });

  it("appends a project ask to baseline.ask", async () => {
    const { file } = await add(OLD, { project: perms({ ask: ["Bash(git push --force *)"] }) });
    expect(file).toStrictEqual({
      baseline: { allow: ["Read"], ask: ["Bash(git push --force *)"] },
    });
  });

  it("appends a user ask after the existing ones", async () => {
    const { file } = await add(
      { baseline: { ask: ["Bash(a)"] } },
      { user: perms({ ask: ["Bash(b)"] }) },
    );
    expect(file).toStrictEqual({ baseline: { ask: ["Bash(a)", "Bash(b)"] } });
  });

  it("does not append an ask the file holds in another spelling", async () => {
    const old = { baseline: { ask: ["Bash(git push:*)"] } };
    const { file } = await add(old, { ...LOCAL, user: perms({ ask: ["Bash(git push *)"] }) });
    expect(file).toStrictEqual({ ...old, profiles: PROFILE(["Bash(npm test)"]) });
  });

  it("removes an existing allow with the same pattern as a new ask and lists it", async () => {
    const { r, file } = await add(
      { baseline: { allow: ["Bash(git push:*)", "Read"] } },
      { user: perms({ ask: ["Bash(git push *)"] }) },
    );
    expect(file).toStrictEqual({ baseline: { allow: ["Read"], ask: ["Bash(git push *)"] } });
    expect(r.text).toContain(
      "Removed from baseline.allow: Bash(git push:*) (an imported ask has the same pattern)",
    );
  });

  it("does not append an ask the file already denies", async () => {
    const r = runSetup(
      await addInput(
        { baseline: { deny: ["Bash(rm *)"] } },
        { settings: settings({ user: perms({ ask: ["Bash(rm:*)"] }) }) },
      ),
    );
    expectRefused(r, "Nothing to add");
  });

  it("skips a profile that exists and still appends the new asks", async () => {
    const old = { baseline: {}, profiles: { "claude-mode-gate": OTHER_PROFILE } };
    const { r, file } = await add(
      old,
      { ...LOCAL, user: perms({ ask: ["Bash(b)"] }) },
      { args: "add claude-mode-gate" },
    );
    expect(file).toStrictEqual({ ...old, baseline: { ask: ["Bash(b)"] } });
    expect(r.text).toContain("Profile claude-mode-gate exists and is skipped.");
  });

  it("refuses add when the profile exists and no ask is new, and previews nothing to add", async () => {
    const old = { profiles: { "claude-mode-gate": OTHER_PROFILE } };
    const ins = await addInput(old, { settings: settings(LOCAL) });
    expectRefused(runSetup(ins), "Nothing to add");
    const preview = runSetup({ ...ins, args: "" });
    expect(preview.exitCode).toBe(0);
    expect(preview.write).toBeUndefined();
    expect(preview.text).toContain("Nothing to add");
    expect(preview.text).toContain("Profile claude-mode-gate exists and is skipped.");
  });

  it("refuses add with no repo allows and no new asks", async () => {
    const ins = await addInput(OLD, { settings: settings({ user: perms({ allow: ["Grep"] }) }) });
    expectRefused(runSetup(ins), "Nothing to add");
  });

  it("does not repeat an existing baseline allow in the profile", async () => {
    const { file } = await add(OLD, { local: perms({ allow: ["Read", "Grep"] }) });
    expect(file).toStrictEqual({ ...OLD, profiles: PROFILE(["Grep"]) });
  });

  it("does not put an existing baseline ask into the profile", async () => {
    const old = { baseline: { ask: ["Bash(npm publish)"] } };
    const { r, file } = await add(old, {
      local: perms({ allow: ["Bash(npm publish)", "Bash(npm test)"] }),
    });
    expect(file).toStrictEqual({ ...old, profiles: PROFILE(["Bash(npm test)"]) });
    expect(r.text).toContain("- Bash(npm publish) (local): same pattern as ask Bash(npm publish)");
  });

  it("drops a new profile allow an inexpressible user ask narrows and lists it", async () => {
    const { r, file } = await add(OLD, {
      user: perms({ ask: [FORCE] }),
      local: perms({ allow: ["Bash(git push *)", "Bash(npm test)"] }),
    });
    expect(file).toStrictEqual({ ...OLD, profiles: PROFILE(["Bash(npm test)"]) });
    expect(r.text).toContain(narrowedLine("Bash(git push *)", "local", FORCE));
  });

  it("keeps an existing allow an inexpressible ask narrows and warns", async () => {
    const old = { baseline: { allow: ["Bash(git push *)"] } };
    const { r, file } = await add(old, { ...LOCAL, user: perms({ ask: [FORCE] }) });
    expect(file).toStrictEqual({ ...old, profiles: PROFILE(["Bash(npm test)"]) });
    expect(r.text).toContain(`existing allow Bash(git push *) is narrowed by ${FORCE}`);
  });

  it("reads a file with a BOM and CRLF and writes it without the BOM", async () => {
    const text = `${BOM}${JSON.stringify(OLD, null, 2).replace(/\n/g, "\r\n")}\r\n`;
    const r = runSetup(await addInput(OLD, { settings: settings(LOCAL) }, text));
    expectWritten(r);
    const out = r.write?.text ?? "";
    expect(out.startsWith(BOM)).toBe(false);
    expect(out).not.toContain("\r");
    expect(JSON.parse(out)).toStrictEqual({ ...OLD, profiles: PROFILE(["Bash(npm test)"]) });
  });

  it("refuses an explicit built-in name", async () => {
    const r = runSetup(await addInput(OLD, { args: "add git-write", settings: settings(LOCAL) }));
    expectRefused(r, "built-in");
  });

  it("prefixes a default name equal to a built-in", async () => {
    const { file } = await add(OLD, LOCAL, { root: "/a/git-write" });
    expect(Object.keys((file as WrittenFile).profiles ?? {})).toStrictEqual(["project-git-write"]);
  });

  it("shows the existing warnings under the whole-file heading", async () => {
    const { r } = await add({ baseline: { allow: ["mcp__s"] } }, LOCAL);
    expect(warningsOf(r)).toContain(OVER_BROAD_WARNING);
  });

  it("writes the old file plus the additions minus the removed allows", async () => {
    const old = {
      logDir: "logs",
      baseline: { allow: ["Read", "Bash(git push:*)"], ask: ["Bash(a)"], deny: ["Bash(rm *)"] },
      profiles: { mine: OTHER_PROFILE },
    };
    const { file } = await add(old, {
      ...LOCAL,
      user: perms({ ask: ["Bash(git push *)", "Bash(rm *)", "Bash(a)"] }),
    });
    expect(file).toStrictEqual({
      logDir: "logs",
      baseline: { allow: ["Read"], ask: ["Bash(a)", "Bash(git push *)"], deny: ["Bash(rm *)"] },
      profiles: { mine: OTHER_PROFILE, ...PROFILE(["Bash(npm test)"]) },
    });
  });

  it("refuses when the config text is missing while set up", async () => {
    const ins = await addInput(OLD, { settings: settings(LOCAL) });
    expectRefused(runSetup({ ...ins, fileText: undefined }), "bug");
  });

  it("previews only what add would change", async () => {
    const ins = await addInput(OLD, {
      args: "",
      settings: settings({ ...LOCAL, user: perms({ ask: ["Bash(b)"] }) }),
    });
    const r = runSetup(ins);
    expect(r.exitCode).toBe(0);
    expect(r.write).toBeUndefined();
    expect(r.text).toContain("Add to baseline.ask: Bash(b)");
    expect(r.text).toContain("Add to profiles.claude-mode-gate.allow: Bash(npm test)");
    expect(r.text).toContain("formatting");
    expect(r.text).not.toContain("Read");
    expect(r.text).not.toContain('"baseline"');
  });

  it("previews the removed allows", async () => {
    const ins = await addInput(
      { baseline: { allow: ["Bash(git push:*)"] } },
      { args: "", settings: settings({ user: perms({ ask: ["Bash(git push *)"] }) }) },
    );
    expect(runSetup(ins).text).toContain("Removed from baseline.allow: Bash(git push:*)");
  });
});

describe("runSetup: notes", () => {
  const PROFILE_BASH = { project: perms({ allow: ["Bash(npm run check)"] }) };

  function preview(sources: Partial<Parameters<typeof settings>[0]> = {}): string {
    const r = runSetup(input({ settings: settings(sources) }));
    expect(r.exitCode).toBe(0);
    return r.text;
  }

  it("names the config path and how to start the profile", () => {
    const text = preview(PROFILE_BASH);
    expect(text).toContain(`Config file: ${DEFAULT_CONFIG}`);
    expect(text).toContain("MODE_GATE_PROFILES=claude-mode-gate");
    expect(text).toContain("/gate-on claude-mode-gate");
  });

  it("explains unbound subagents for a profile with a Bash allow", () => {
    expect(preview(PROFILE_BASH)).toContain(SUBAGENT_NOTE);
  });

  it("does not explain unbound subagents for a profile without a Bash allow", () => {
    expect(preview({ project: perms({ allow: ["mcp__x__y"] }) })).not.toContain(SUBAGENT_NOTE);
  });

  it("warns that every Bash call asks without a Bash allow in the baseline", () => {
    expect(preview(PROFILE_BASH)).toContain(NO_BASH_ALLOW);
  });

  it("does not warn with a user Bash allow", () => {
    expect(preview({ user: perms({ allow: ["Bash(npm test)"] }) })).not.toContain(NO_BASH_ALLOW);
  });

  it("names the issues example for an imported mcp-workspace rule", () => {
    const text = preview({ user: perms({ allow: ["mcp__mcp-workspace__read_file"] }) });
    expect(text).toContain(ISSUES_HINT);
  });

  it("does not name the issues example without one", () => {
    expect(preview(PROFILE_BASH)).not.toContain(ISSUES_HINT);
  });

  it.each(["", "write"])("always shows the general notes for args %j", (args) => {
    const r = runSetup(input({ args }));
    for (const note of [EXAMPLES_URL, LEFT_OUT_MEANING, ASK_GAPS, LOCAL_SETTINGS])
      expect(r.text).toContain(note);
  });

  it("shows the local-settings note but no profile start without repo allows", () => {
    const text = preview({ user: perms({ allow: ["Read"] }) });
    expect(text).toContain(LOCAL_SETTINGS);
    expect(text).not.toContain("MODE_GATE_PROFILES=");
  });

  it("puts the notes after the file and the left-out list and before the warnings", () => {
    const text = preview({ user: perms({ allow: ["mcp__s", "Bash"] }) });
    const at = (part: string): number => text.indexOf(part);
    expect(at("Left out:")).toBeLessThan(at('"baseline"'));
    expect(at('"baseline"')).toBeLessThan(at(LEFT_OUT_MEANING));
    expect(at(LEFT_OUT_MEANING)).toBeLessThan(at(WARNINGS_HEADING));
  });

  it("renders the same notes for add, with the formatting note", async () => {
    const old = { baseline: { allow: ["Bash(npm test)"] } };
    const { r } = await add(old, PROFILE_BASH);
    for (const note of [EXAMPLES_URL, LEFT_OUT_MEANING, ASK_GAPS, LOCAL_SETTINGS, SUBAGENT_NOTE])
      expect(r.text).toContain(note);
    expect(r.text).toContain("MODE_GATE_PROFILES=claude-mode-gate");
    expect(r.text).toContain("formatting");
    expect(r.text).not.toContain(NO_BASH_ALLOW);
  });

  it("warns in add when the file's baseline has no Bash allow", async () => {
    const { r } = await add({ baseline: { allow: ["Read"] } }, PROFILE_BASH);
    expect(r.text).toContain(NO_BASH_ALLOW);
  });

  it("does not start a skipped profile in add", async () => {
    const old = { profiles: { "claude-mode-gate": OTHER_PROFILE } };
    const { r } = await add(old, { ...PROFILE_BASH, user: perms({ ask: ["Bash(b)"] }) });
    expect(r.text).not.toContain("MODE_GATE_PROFILES=");
    expect(r.text).not.toContain(SUBAGENT_NOTE);
  });

  it("imports this repo's settings as the worked example", () => {
    const r = runSetup(input({ args: "write", settings: settings(WORKED_EXAMPLE) }));
    const file = written(r);
    expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(WORKED_PROFILE);
    expect(file.baseline).toStrictEqual({
      allow: [],
      ask: ["Bash(git push --force *)", "Bash(git push -f *)"],
      deny: [],
    });
    for (const rule of ["Skill(rebase)", "WebFetch(domain:*)"])
      expect(r.text).toContain(`- ${rule} (project): ${ARG_ON_NON_BASH}`);
    for (const rule of ["Bash(git push * --force)", "Bash(git push * -f)"])
      expect(r.text).toContain(`- ${rule} (project): ${STAR_POSITION}`);
    expect(r.text).toContain(ISSUES_HINT);
  });
});
