import { describe, expect, it } from "vitest";
import { redirectHint } from "../plugin/hooks/guards";

const WHY = "Bash runs only the commands an allow rule holds";
const FALLBACK = `${WHY}. use a typed tool instead of Bash`;
const READ = `${WHY}. use Read to read files`;

describe("redirectHint", () => {
  it.each([
    ["cat x", READ],
    ["grep -r y", `${WHY}. use Grep to search file contents`],
    ["git status", `${WHY}. use a read-only git tool if one is available`],
    ["find . -name x", `${WHY}. use Glob to find files`],
  ])("gives the default hint for %j", (command, expected) => {
    expect(redirectHint(command)).toBe(expected);
  });

  it.each(["cat", "cat;x", "  cat x  "])("matches %j on a word boundary", (command) => {
    expect(redirectHint(command)).toBe(READ);
  });

  it.each(["catalog", "cat-x", "cat_x", "cat2", "Cat"])(
    "gives the fallback for %j, which only starts like a key",
    (command) => {
      expect(redirectHint(command)).toBe(FALLBACK);
    },
  );

  it("checks only the start of the command", () => {
    expect(redirectHint("x; cat y")).toBe(FALLBACK);
  });

  it("gives the fallback for an unknown command", () => {
    expect(redirectHint("npm publish")).toBe(FALLBACK);
  });

  it("lets a user hint override a default and add a key", () => {
    const userHints = { cat: "use the viewer", make: "use the build tool" };
    expect(redirectHint("cat x", userHints)).toBe(`${WHY}. use the viewer`);
    expect(redirectHint("make all", userHints)).toBe(`${WHY}. use the build tool`);
  });

  it("matches a user key __proto__ as a plain key", () => {
    const userHints = Object.fromEntries([["__proto__", "no prototypes"]]) as Record<
      string,
      string
    >;
    expect(redirectHint("__proto__ x", userHints)).toBe(`${WHY}. no prototypes`);
    expect(redirectHint("cat x", userHints)).toBe(READ);
  });

  it("prefers the longest matching key", () => {
    const userHints = { git: "use git sparingly" };
    expect(redirectHint("git status -s", userHints)).toBe(
      `${WHY}. use a read-only git tool if one is available`,
    );
    expect(redirectHint("git push", userHints)).toBe(`${WHY}. use git sparingly`);
  });

  it.each([undefined, "", "   "])("returns undefined without a command (%j)", (command) => {
    expect(redirectHint(command)).toBeUndefined();
  });
});
