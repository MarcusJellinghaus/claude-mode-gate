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
import {
  ADD_CASES,
  BROAD_NOTE,
  LOCAL,
  OLD,
  OTHER_PROFILE,
  PROFILE,
  WRITE_CASES,
} from "./fixtures/setup/cases";
import { NATIVE_FILE, input, loaded, nativeLoad, perms, settings } from "./fixtures/setup/inputs";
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
const SWITCH_TO_BASELINE =
  "Writing this file switches mode-gate from native mode to baseline mode in every repo: Bash that no baseline or active-profile rule allows will ask.";
const NATIVE_REFUSAL = `${DEFAULT_CONFIG} sets "base": "native", which has no baseline. To switch, remove "base": "native", then run /gate-setup add.`;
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

  it("refuses add while not set up, in native mode", () => {
    expectRefused(
      runSetup(input({ args: "add" })),
      "No config yet (native mode): run /gate-setup write to create one.",
    );
  });

  it("points write to add while a mod-mode config exists", async () => {
    const load = await loaded({ [DEFAULT_CONFIG]: VALID });
    const r = runSetup(input({ args: "write", load, fileText: VALID }));
    expectRefused(r, `A config exists at ${DEFAULT_CONFIG}: run /gate-setup add to merge into it.`);
  });

  it.each(["", "write", "add"])("refuses %j on a native file with how to switch", async (args) => {
    const r = runSetup(input({ args, load: await nativeLoad(), fileText: NATIVE_FILE }));
    expectRefused(r, NATIVE_REFUSAL);
    expect(r.text).not.toContain("merge into it");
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

  it.each(["", "write"])("says %j switches from native to baseline mode", (args) => {
    expect(runSetup(input({ args })).text).toContain(SWITCH_TO_BASELINE);
  });

  it("does not say add switches modes", async () => {
    const load = await loaded({ [DEFAULT_CONFIG]: VALID });
    const r = runSetup(input({ load, fileText: VALID, settings: settings(LOCAL) }));
    expect(r.text).toContain("Add to profiles.");
    expect(r.text).not.toContain(SWITCH_TO_BASELINE);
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

function writeWith(sources: Partial<Parameters<typeof settings>[0]>): {
  r: SetupResult;
  file: WrittenFile;
} {
  const r = runSetup(input({ args: "write", settings: settings(sources) }));
  return { r, file: written(r) };
}

// Routing, conversion, asks and narrowing: the cases live in tests/fixtures/setup/cases.ts.
describe("runSetup: write plans", () => {
  it.each(WRITE_CASES)("$title", ({ sources, allow, ask, profile, shows = [], hides = [] }) => {
    const { r, file } = writeWith(sources);
    expect(file.baseline.deny).toStrictEqual([]);
    if (allow !== undefined) expect(file.baseline.allow).toStrictEqual(allow);
    if (ask !== undefined) expect(file.baseline.ask).toStrictEqual(ask);
    if (profile === null) expect(file.profiles).toBeUndefined();
    else if (profile !== undefined)
      expect(file.profiles?.["claude-mode-gate"]?.allow).toStrictEqual(profile);
    for (const line of shows) expect(r.text).toContain(line);
    for (const line of hides) expect(r.text).not.toContain(line);
  });

  it.each([
    ["Edit", ["Edit", "Write", "NotebookEdit"]],
    ["Read", ["Read", "Grep", "Glob"]],
  ])("expands the ask %j to its family", (ask, family) => {
    expect(writeWith({ user: perms({ ask: [ask] }) }).file.baseline.ask).toStrictEqual(family);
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

  it.each(["Bash(rm *)", "mcp__x__y", "Edit"])("does not flag the narrow local ask %j", (ask) => {
    expect(writeWith({ local: perms({ ask: [ask] }) }).r.text).not.toContain(BROAD_NOTE);
  });
});

const BOM = String.fromCodePoint(0xfeff);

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
  // The whole-file cases live in tests/fixtures/setup/cases.ts.
  it.each(ADD_CASES)("$title", async ({ old, sources, file, shows = [] }) => {
    const { r, file: out } = await add(old, sources);
    expect(out).toStrictEqual(file);
    for (const line of shows) expect(r.text).toContain(line);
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

  it("previews nothing to add with each left-out repo allow and its reason", async () => {
    const force = "Bash(git push * --force)";
    const old = { baseline: { allow: ["Read"], ask: ["Bash(git status)"] } };
    const local = perms({ allow: ["Bash(git status)", "Bash(git push *)"], ask: [force] });
    const ins = await addInput(old, { args: "", settings: settings({ local }) });
    const r = runSetup(ins);
    expect(r.exitCode).toBe(0);
    expect(r.write).toBeUndefined();
    expect(r.text).toContain("Nothing to add");
    expect(r.text).toContain(
      "- Bash(git status) (local): same pattern as ask Bash(git status); the ask wins",
    );
    expect(r.text).toContain(
      `- Bash(git push *) (local): narrowed by the ask \`${force}\`, which mode-gate cannot express`,
    );
    expect(r.text).toContain(LEFT_OUT_MEANING);
  });

  it("refuses add with no repo allows and no new asks", async () => {
    const ins = await addInput(OLD, { settings: settings({ user: perms({ allow: ["Grep"] }) }) });
    expectRefused(runSetup(ins), "Nothing to add");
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

  it("previews no user or policy allow, since add imports none", async () => {
    const ins = await addInput(OLD, {
      args: "",
      settings: settings({
        ...LOCAL,
        user: perms({ allow: ["Bash(user-only)", "Bash(*)"] }),
        policy: perms({ allow: ["Bash(policy-only)", "*"] }),
      }),
    });
    const r = runSetup(ins);
    expect(r.exitCode).toBe(0);
    expect(r.text).toContain("Add to profiles.claude-mode-gate.allow: Bash(npm test)");
    for (const part of ["(user)", "(policy)", "user-only", "policy-only", "Bash(*)"])
      expect(r.text).not.toContain(part);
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
