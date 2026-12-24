import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vitest";
import vitestConfig from "../vitest.config";

// eslint-disable-next-line security/detect-non-literal-fs-filename -- test helper, called only with literal repo paths
const read = (path: string): string => readFileSync(path, "utf8");

interface CruiserSide {
  path?: unknown;
}
interface CruiserRule {
  name: string;
  from: CruiserSide;
  to: CruiserSide;
}

/** Repo files that are not gitignored (`git ls-files --cached --others --exclude-standard`), as `/`-separated paths relative to the root. */
function repoFiles(): string[] {
  // Tracked and new files, so a file created in the same step counts; gitignored files never make a stale path pass.
  return execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
    encoding: "utf8",
  })
    .split("\n")
    .filter((line) => line !== "");
}

describe("config paths", () => {
  const files = repoFiles();

  it("names only repo files in vitest `coverage.include`", () => {
    const include = vitestConfig.test?.coverage?.include ?? [];
    expect(include.filter((path) => !files.includes(path))).toEqual([]);
  });

  it("gives every dependency-cruiser rule path at least one repo file", () => {
    const cruiser = createRequire(import.meta.url)("../.dependency-cruiser.cjs") as {
      forbidden: CruiserRule[];
    };
    for (const rule of cruiser.forbidden) {
      for (const side of [rule.from, rule.to]) {
        const { path } = side;
        if (typeof path !== "string") continue;
        // eslint-disable-next-line security/detect-non-literal-regexp -- the pattern is the config's own rule path
        const pattern = new RegExp(path);
        expect(
          files.some((file) => pattern.test(file)),
          `${rule.name}: ${path}`,
        ).toBe(true);
      }
    }
  });
});

/** CI job names whose steps run vitest before `npm run types:lay`, or without it. */
function jobsTestingBeforeTypesLay(workflow: string): string[] {
  const jobs = workflow.split(/^ {2}(?=[\w-]+:\s*$)/m).slice(1);
  return jobs
    .filter((job) => {
      const test = job.search(/npm run test(:coverage)?\b/);
      const lay = job.indexOf("npm run types:lay");
      return test !== -1 && (lay === -1 || lay > test);
    })
    .map((job) => job.slice(0, job.indexOf(":")));
}

describe("CI workflow", () => {
  // plugin/tsconfig.json extends the laid engine types, so vitest cannot transform plugin/ without them.
  it("lays the engine types before every vitest run", () => {
    expect(jobsTestingBeforeTypesLay(read(".github/workflows/ci.yml"))).toEqual([]);
  });
});

describe("repo structure", () => {
  it.each(["plugin/hooks/policy.ts", "plugin/hooks/engine-version.ts", "plugin/hooks/paths.ts"])(
    "keeps %s free of the `$` runtime and of imports",
    (path) => {
      const source = read(path);
      expect(source).not.toMatch(/\$\.(state|store|ui|on)\b/);
      expect(source).not.toMatch(/^\s*import\s/m);
    },
  );

  it("keeps plugin/hooks/assignment.ts free of the `$` runtime and of runtime imports", () => {
    const source = read("plugin/hooks/assignment.ts");
    expect(source).not.toMatch(/\$\.(state|store|ui|on)\b/);
    const imports = source.match(/^\s*import\s.*$/gm) ?? [];
    expect(imports.filter((line) => !/^\s*import\s+type\s/.test(line))).toEqual([]);
  });

  it("keeps plugin/hooks/log-format.ts free of the `$` runtime and of runtime imports", () => {
    const source = read("plugin/hooks/log-format.ts");
    expect(source).not.toMatch(/\$\.(state|store|ui|on)\b/);
    const imports = source.match(/^\s*import\s.*$/gm) ?? [];
    expect(imports.filter((line) => !/^\s*import\s+type\s/.test(line))).toEqual([]);
  });

  it("keeps plugin/hooks/explain.ts free of the `$` runtime and of runtime imports", () => {
    const source = read("plugin/hooks/explain.ts");
    expect(source).not.toMatch(/\$\.(state|store|ui|on)\b/);
    const imports = source.match(/^\s*import\s.*$/gm) ?? [];
    expect(imports.filter((line) => !/^\s*import\s+type\s/.test(line))).toEqual([]);
  });

  it("keeps plugin/hooks/setup.ts free of the `$` runtime, with runtime imports only from config.ts", () => {
    const source = read("plugin/hooks/setup.ts");
    expect(source).not.toMatch(/\$\.(state|store|ui|on)\b/);
    // Whole statements, so an import Prettier wraps over several lines still counts.
    const statements = source
      .replace(/^\s*\/\/.*$/gm, "")
      .split(";")
      .map((statement) => statement.trim());
    const imports = statements.filter((statement) => /^import\s/.test(statement));
    const runtime = imports.filter((statement) => !/^import\s+type\s/.test(statement));
    expect(runtime.filter((statement) => !statement.endsWith('"./config"'))).toEqual([]);
  });

  it("keeps plugin/hooks/log-lines.ts free of the `$` runtime and of claude-code", () => {
    const source = read("plugin/hooks/log-lines.ts");
    expect(source).not.toMatch(/\$\.(state|store|ui|on)\b/);
    expect(source).not.toMatch(/from\s+["']claude-code["']/);
  });

  it("names exactly one hooks module, and the file exists", () => {
    const hooks = JSON.parse(read("plugin/hooks/hooks.json")) as { modules?: string[] };
    expect(hooks.modules).toEqual(["./register.ts"]);
    expect(existsSync("plugin/hooks/register.ts")).toBe(true);
  });

  // A dev file in the plugin folder ships with it, and a CLAUDE.md there fails `claude plugin validate --strict`.
  it.each(["CLAUDE.md", ".mcp.json"])("plugin/ ships no %s", (name) => {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed names from the table above
    expect(existsSync(`plugin/${name}`)).toBe(false);
  });

  // On Windows, cmd.exe would run the repo's own claude.bat instead of the pinned Claude Code.
  it("has no package.json script that calls a bare `claude`", () => {
    const { scripts } = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
    for (const [name, script] of Object.entries(scripts)) {
      const commands = script.split(/&&|\|\||[;|&]/).map((command) => command.trim());
      expect(
        commands.filter((command) => /^claude(\s|$)/.test(command)),
        name,
      ).toEqual([]);
    }
  });

  it("types the hooks module as Register", () => {
    expect(read("plugin/hooks/register.ts")).toMatch(/export const register: Register\b/);
  });

  it("names an author and describes the marketplace, so `claude plugin validate --strict` passes", () => {
    const plugin = JSON.parse(read("plugin/.claude-plugin/plugin.json")) as {
      author?: { name?: string };
    };
    const market = JSON.parse(read(".claude-plugin/marketplace.json")) as { description?: string };
    expect(plugin.author?.name).toBeTruthy();
    expect(market.description).toBeTruthy();
  });

  it("ships valid JSON manifests that agree on the plugin name", () => {
    const plugin = JSON.parse(read("plugin/.claude-plugin/plugin.json")) as { name: string };
    const market = JSON.parse(read(".claude-plugin/marketplace.json")) as {
      plugins: { name: string }[];
    };
    expect(market.plugins.map((p) => p.name)).toContain(plugin.name);
  });
});

/** The names of each runtime (not `import type`) import from "claude-code" in a source file. */
function claudeCodeRuntimeImports(source: string): string[][] {
  const imports = source.matchAll(/^import\s+\{([^}]*)\}\s+from\s+["']claude-code["']/gm);
  return [...imports].map((m) =>
    (m[1] ?? "")
      .split(",")
      .map((name) => name.trim())
      .filter((name) => name !== ""),
  );
}

describe("the gate state writer", () => {
  const register = read("plugin/hooks/register.ts");

  it("has register.ts as the only runtime importer of claude-code, and it imports only update", () => {
    const hooks = readdirSync("plugin/hooks").filter((file) => file.endsWith(".ts"));
    const importers = hooks.filter(
      (file) => claudeCodeRuntimeImports(read(`plugin/hooks/${file}`)).length > 0,
    );
    expect(importers).toEqual(["register.ts"]);
    expect(claudeCodeRuntimeImports(register)).toEqual([["update"]]);
  });

  it("never writes state, the store or tools directly from register.ts", () => {
    expect(register).not.toMatch(/\$\.state\.set|\$\.store\b|\$\.tool\.register/);
  });

  it("never writes state or the store directly from log-hooks.ts", () => {
    expect(read("plugin/hooks/log-hooks.ts")).not.toMatch(/\$\.state\.set|\$\.store\b/);
  });

  it('uses the "mode-gate" and "gate" literals only in GATE_REF', () => {
    const literals = register.match(/["'](mode-gate|gate)["']/g) ?? [];
    expect(literals).toHaveLength(2);
    expect(register).toMatch(/const GATE_REF = \{ plugin: "mode-gate", key: "gate" \} as const;/);
  });
});
