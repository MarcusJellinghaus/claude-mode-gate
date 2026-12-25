import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      include: [
        "plugin/hooks/policy.ts",
        "plugin/hooks/config.ts",
        "plugin/hooks/commands.ts",
        "plugin/hooks/engine-version.ts",
        "plugin/hooks/gate.ts",
        "plugin/hooks/paths.ts",
        "plugin/hooks/guards.ts",
        "plugin/hooks/assignment.ts",
        "plugin/hooks/log-format.ts",
        "plugin/hooks/explain.ts",
        "plugin/hooks/setup.ts",
        "plugin/hooks/log-lines.ts",
      ],
      reporter: ["text", "lcov"],
      // The policy and the config parser are the security boundary: each file must reach the bar on its own.
      thresholds: { lines: 95, functions: 95, branches: 95, statements: 95, perFile: true },
    },
  },
});
