import { describe, expect, it } from "vitest";
import { findManifestProblems, findSourceProblems } from "../scripts/check-manifests.mjs";

const valid = () => ({
  plugin: {
    name: "gate",
    description: "A gate.",
    engines: { "claude-code": ">=2.1.326" },
  } as Record<string, unknown>,
  market: { plugins: [{ name: "gate" }] } as Record<string, unknown>,
  hooks: { modules: ["./register.ts"] } as unknown,
  pkg: {
    devDependencies: { "@anthropic-ai/claude-code": "2.1.332" },
  } as Record<string, unknown>,
});
const always = () => true;
const malformed = 'plugin.json: "engines" must set "claude-code" to ">=<major>.<minor>.<patch>"';

describe("findManifestProblems", () => {
  it("passes valid manifests", () => {
    expect(findManifestProblems(valid(), always)).toEqual([]);
  });

  it.each(["name", "description"])("reports a missing %s in plugin.json", (key) => {
    const manifests = valid();
    // eslint-disable-next-line security/detect-object-injection -- key comes from the test table
    manifests.plugin[key] = undefined;
    expect(findManifestProblems(manifests, always)).toContain(`plugin.json: missing "${key}"`);
  });

  it("reports an empty description", () => {
    const manifests = valid();
    manifests.plugin["description"] = "";
    expect(findManifestProblems(manifests, always)).toEqual(['plugin.json: missing "description"']);
  });

  it("reports a version in plugin.json", () => {
    const manifests = valid();
    manifests.plugin["version"] = "1.0.0";
    expect(findManifestProblems(manifests, always)).toEqual([
      'plugin.json: must not set "version" (the commit SHA is the version)',
    ]);
  });

  it("passes a version in package.json", () => {
    const manifests = valid();
    manifests.pkg["version"] = "1.0.0";
    expect(findManifestProblems(manifests, always)).toEqual([]);
  });

  it("reports a marketplace that does not list the plugin", () => {
    const manifests = valid();
    manifests.market["plugins"] = [{ name: "other" }];
    expect(findManifestProblems(manifests, always)).toEqual([
      "marketplace.json: must list the plugin named in plugin.json",
    ]);
  });

  it("reports a marketplace without a plugins list", () => {
    const manifests = valid();
    delete manifests.market["plugins"];
    expect(findManifestProblems(manifests, always)).toEqual([
      "marketplace.json: must list the plugin named in plugin.json",
    ]);
  });

  it.each([
    ["an array", []],
    ["missing", undefined],
  ])("reports hooks.json that is %s", (_name, hooks) => {
    expect(findManifestProblems({ ...valid(), hooks }, always)).toEqual([
      "hooks/hooks.json: must be a JSON object",
    ]);
  });

  it.each([
    ["two modules", ["./a.ts", "./b.ts"]],
    ["no modules", []],
    ["a module that is not a string", [42]],
    ["modules that is not a list", "./register.ts"],
  ])("reports hooks.json with %s", (_name, modules) => {
    expect(findManifestProblems({ ...valid(), hooks: { modules } }, always)).toEqual([
      'hooks/hooks.json: "modules" must name exactly one hooks module',
    ]);
  });

  it("reports a hooks module that does not exist", () => {
    expect(findManifestProblems(valid(), () => false)).toEqual([
      "hooks/hooks.json: module ./register.ts does not exist",
    ]);
  });

  it("reports a plugin.json that failed to load, without throwing", () => {
    const problems = findManifestProblems({ ...valid(), plugin: undefined }, always);
    expect(problems).toContain('plugin.json: missing "name"');
    expect(problems).toContain("marketplace.json: must list the plugin named in plugin.json");
  });

  it.each([
    ["engines missing", undefined],
    ['"claude-code" missing', {}],
    ["no patch", { "claude-code": ">=2.1" }],
    ["an upper bound", { "claude-code": ">=2.1.326 <3.0.0" }],
    ["an alternative", { "claude-code": ">=2.1.326 || >=3.0.0" }],
    ["an exact version", { "claude-code": "2.1.326" }],
  ])("reports engines with %s", (_name, engines) => {
    const manifests = valid();
    manifests.plugin["engines"] = engines;
    expect(findManifestProblems(manifests, always)).toEqual([malformed]);
  });

  it("reports a floor below the first version that honours engines", () => {
    const manifests = valid();
    manifests.plugin["engines"] = { "claude-code": ">=2.1.322" };
    expect(findManifestProblems(manifests, always)).toEqual([
      'plugin.json: Claude Code floor 2.1.322 is below 2.1.323, the first version that honours "engines"',
    ]);
  });

  it("passes a floor at the first version that honours engines", () => {
    const manifests = valid();
    manifests.plugin["engines"] = { "claude-code": ">=2.1.323" };
    expect(findManifestProblems(manifests, always)).toEqual([]);
  });

  it("reports a floor above the pin", () => {
    const manifests = valid();
    manifests.plugin["engines"] = { "claude-code": ">=2.1.333" };
    expect(findManifestProblems(manifests, always)).toEqual([
      "plugin.json: Claude Code floor 2.1.333 is above the version pinned in package.json (2.1.332)",
    ]);
  });

  it("passes a floor equal to the pin", () => {
    const manifests = valid();
    manifests.plugin["engines"] = { "claude-code": ">=2.1.332" };
    expect(findManifestProblems(manifests, always)).toEqual([]);
  });

  it("reports a floor when package.json pins no Claude Code", () => {
    const manifests = valid();
    delete manifests.pkg["devDependencies"];
    expect(findManifestProblems(manifests, always)).toEqual([
      "plugin.json: Claude Code floor 2.1.326 is above the version pinned in package.json ((none))",
    ]);
  });

  it("skips the pin comparison when package.json failed to load", () => {
    expect(findManifestProblems({ ...valid(), pkg: undefined }, always)).toEqual([]);
  });
});

describe("findSourceProblems", () => {
  const one = (source: unknown) => ({ plugins: [{ name: "gate", source }] });
  const listOne = "marketplace.json: must list exactly one plugin with a source folder";

  it("passes one plugin whose source holds plugin.json", () => {
    expect(findSourceProblems(one("./plugin"), always)).toEqual([]);
  });

  it.each([
    ["no plugins list", {}],
    ["an empty list", { plugins: [] }],
    ["two entries", { plugins: [{ source: "./a" }, { source: "./b" }] }],
    ["a source that is not a string", one(42)],
    ["an empty source", one("")],
    ["a marketplace that failed to load", undefined],
  ])("reports %s", (_name, market) => {
    expect(findSourceProblems(market, always)).toEqual([listOne]);
  });

  it("reports a source that holds no plugin.json", () => {
    expect(findSourceProblems(one("./plugin"), () => false)).toEqual([
      "marketplace.json: source ./plugin holds no .claude-plugin/plugin.json",
    ]);
  });

  it("looks for plugin.json under the source, with / separators", () => {
    const seen: string[] = [];
    findSourceProblems(one("./plugin"), (path) => {
      seen.push(path);
      return true;
    });
    expect(seen).toEqual(["plugin/.claude-plugin/plugin.json"]);
  });
});
