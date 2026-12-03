import { describe, expect, it } from "vitest";
import { isAbsolutePath, joinPath } from "../plugin/hooks/paths";

describe("isAbsolutePath", () => {
  it.each(["/home/u", "C:\\x", "c:/x", "\\\\srv\\share"])("%s is absolute", (p) => {
    expect(isAbsolutePath(p)).toBe(true);
  });

  it.each(["logs", "./logs", "..\\x", "C:logs", "\\logs", "~/x", ""])("%s is not absolute", (p) => {
    expect(isAbsolutePath(p)).toBe(false);
  });
});

describe("joinPath", () => {
  it.each([
    ["C:\\", "logs", "C:\\logs"],
    ["C:\\repo", "logs", "C:\\repo\\logs"],
    ["/repo/", "logs", "/repo/logs"],
    ["/repo", "logs", "/repo/logs"],
    ["/repo", "../x", "/repo/../x"],
  ])("%s + %s gives %s", (base, child, expected) => {
    expect(joinPath(base, child)).toBe(expected);
  });
});
