import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { claudeCommand } from "../scripts/claude.mjs";

const PKG_DIR = resolve("some", "pkg");
const NODE = "/usr/bin/node";
const WRAPPER = resolve(PKG_DIR, "cli-wrapper.cjs");

describe("claudeCommand", () => {
  it.each([
    {
      name: "passes the arguments after the wrapper",
      args: ["plugin", "validate", "plugin", "--strict"],
      expected: [WRAPPER, "plugin", "validate", "plugin", "--strict"],
    },
    { name: "starts the wrapper alone without arguments", args: [], expected: [WRAPPER] },
    {
      name: "keeps an argument with a space as one element",
      args: ["-p", "say ok"],
      expected: [WRAPPER, "-p", "say ok"],
    },
  ])("$name", ({ args, expected }) => {
    expect(claudeCommand(PKG_DIR, args, NODE)).toEqual({ command: NODE, args: expected });
  });
});

describe("the installed Claude Code package", () => {
  it("still ships cli-wrapper.cjs, which scripts/claude.mjs starts", () => {
    const pkgFile = createRequire(import.meta.url).resolve(
      "@anthropic-ai/claude-code/package.json",
    );
    const wrapper = resolve(dirname(pkgFile), "cli-wrapper.cjs");
    expect(
      // eslint-disable-next-line security/detect-non-literal-fs-filename -- the path comes from Node's resolver for the fixed package
      existsSync(wrapper),
      `${wrapper} is missing: the pinned Claude Code no longer ships cli-wrapper.cjs`,
    ).toBe(true);
  });
});
