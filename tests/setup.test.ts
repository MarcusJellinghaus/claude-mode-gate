import { describe, expect, it } from "vitest";
import { runSetup } from "../plugin/hooks/setup";
import type { SetupResult } from "../plugin/hooks/setup";
import { DEFAULT_CONFIG, USER_CONFIG } from "./config-fixtures";
import { input, loaded, settings } from "./fixtures/setup/inputs";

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
