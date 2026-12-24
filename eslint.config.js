import js from "@eslint/js";
import jsdoc from "eslint-plugin-jsdoc";
import pluginSecurity from "eslint-plugin-security";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: ["node_modules/", "coverage/", "**/.claude-plugin/types/"],
  },
  js.configs.recommended,
  ...tseslint.configs.strictTypeChecked,
  pluginSecurity.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      // Gating hooks must never leave a promise unhandled: it would skip the fail-closed .catch.
      "@typescript-eslint/no-floating-promises": "error",
      "@typescript-eslint/switch-exhaustiveness-check": "error",
      "@typescript-eslint/consistent-type-imports": "error",
    },
  },
  {
    // Listed rule by rule, not spread from a preset, so a plugin release cannot switch rules on.
    files: ["plugin/hooks/**/*.ts"],
    plugins: { jsdoc },
    rules: {
      "jsdoc/require-jsdoc": [
        "error",
        {
          publicOnly: true,
          enableFixer: false,
          contexts: [
            "ExportNamedDeclaration > TSInterfaceDeclaration",
            "ExportNamedDeclaration > TSTypeAliasDeclaration",
            "ExportNamedDeclaration > VariableDeclaration",
          ],
        },
      ],
      "jsdoc/require-description": ["error", { contexts: ["any"] }],
      "jsdoc/no-blank-blocks": "error",
      "jsdoc/informative-docs": "error",
      "jsdoc/no-types": "error",
      "jsdoc/check-param-names": "error",
      "jsdoc/check-tag-names": ["error", { typed: true }],
    },
  },
  {
    // `on(...)` is overloaded over every engine event, and checking each hook callback
    // against those overloads makes this check run without end. Hooks return promises by design.
    files: [
      "plugin/hooks/register.ts",
      "plugin/tests/harness.ts",
      "plugin/tests/guard-hooks.test.ts",
      "plugin/tests/log-events.test.ts",
      "plugin/tests/log-hooks.test.ts",
    ],
    rules: {
      "@typescript-eslint/no-misused-promises": [
        "error",
        { checksVoidReturn: { arguments: false } },
      ],
    },
  },
  {
    files: ["**/*.{js,cjs,mjs}"],
    ignores: ["scripts/**"],
    ...tseslint.configs.disableTypeChecked,
  },
  {
    files: ["**/*.cjs"],
    languageOptions: { globals: { module: "writable" } },
  },
  {
    files: ["scripts/**/*.mjs"],
    languageOptions: {
      globals: { console: "readonly", process: "readonly" },
    },
  },
);
