/** Architecture rules. See .claude/CLAUDE.md, "Architecture rules". */
module.exports = {
  forbidden: [
    {
      name: "policy-is-pure",
      comment: "policy.ts is pure decision logic: it may import nothing.",
      severity: "error",
      from: { path: "^plugin/hooks/policy\\.ts$" },
      to: {},
    },
    {
      name: "engine-version-is-pure",
      comment: "engine-version.ts is the pure Claude Code version check: it may import nothing.",
      severity: "error",
      from: { path: "^plugin/hooks/engine-version\\.ts$" },
      to: {},
    },
    {
      name: "no-import-of-register",
      comment: "register.ts is the wiring entry point. Nothing may import it, not even tests.",
      severity: "error",
      from: {},
      to: { path: "^plugin/hooks/register\\.ts$" },
    },
    {
      name: "production-code-never-imports-tests",
      severity: "error",
      from: { path: "^plugin/(hooks|types)/" },
      to: { path: "^tests/" },
    },
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "no-dev-dependencies-in-hooks",
      comment: "Shipped hook code must not depend on devDependencies.",
      severity: "error",
      from: { path: "^plugin/hooks/" },
      to: { dependencyTypes: ["npm-dev"] },
    },
    {
      name: "data-files-import-only-policy",
      comment: "builtin-profiles.ts holds data: it may import only types from policy.ts.",
      severity: "error",
      from: { path: "^plugin/hooks/builtin-profiles\\.ts$" },
      to: { pathNot: "^plugin/hooks/policy\\.ts$" },
    },
    {
      name: "data-files-no-runtime-imports",
      severity: "error",
      from: { path: "^plugin/hooks/builtin-profiles\\.ts$" },
      to: { dependencyTypesNot: ["type-only"] },
    },
    {
      name: "config-imports-only-its-modules",
      comment: "config.ts may import only policy.ts and builtin-profiles.ts.",
      severity: "error",
      from: { path: "^plugin/hooks/config\\.ts$" },
      to: { pathNot: "^plugin/hooks/(builtin-profiles|policy)\\.ts$" },
    },
    {
      name: "commands-imports-only-policy-and-config",
      comment: "commands.ts is pure: it may import only types from policy.ts and config.ts.",
      severity: "error",
      from: { path: "^plugin/hooks/commands\\.ts$" },
      to: { pathNot: "^plugin/hooks/(policy|config)\\.ts$" },
    },
    {
      name: "commands-imports-only-types",
      severity: "error",
      from: { path: "^plugin/hooks/commands\\.ts$" },
      to: { dependencyTypesNot: ["type-only"] },
    },
  ],
  options: {
    tsConfig: { fileName: "tsconfig.json" },
    tsPreCompilationDeps: true,
    doNotFollow: { path: "node_modules" },
  },
};
