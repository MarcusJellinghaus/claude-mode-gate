# Step 6: the PluginState contract and the type-level test

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_6.md`) test-first. It declares the `gate` state type from step 1 to the engine. Use the mcp-workspace tools for every file and git operation. Write the failing type test, then the contract, then run the negative checks below, then `npm run format` and `npm run check`. Commit once with `git_commit` and `paths`, using `feat(types): declare the gate state contract`.

## WHERE

- `plugin/types/index.d.ts`: replace #12's placeholder (`export {};`, which `plugin:validate` rejects).
- `plugin/.claude-plugin/plugin.json`: add `"types": "./types/index.d.ts"`.
- New `tests/commands-types.test.ts`.
- `.claude/CLAUDE.md` and `docs/architecture/architecture.md`, under "Architecture rules" / "Rules", after the `commands.ts` rule, add: "`plugin/types/index.d.ts` is the engine's `PluginState` contract. It imports nothing and holds a copy of the state types from `plugin/hooks/`; change both in the same commit (`tests/commands-types.test.ts` fails while they differ)."
- `docs/architecture/architecture.md`, Modules table: the `plugin/types/` role becomes "The engine's `PluginState` contract: a self-contained, test-checked copy of the `gate` state types".

A probe on 2026-11-30 ran this exact contract, the `types` entry, a `$.state.set` of `gate` and the test: `plugin:validate` passed ("declares state: mode-gate.gate"), as did `typecheck`, `check:manifests` and `deadcode` (knip needs no entry for the contract). A second probe on 2026-11-30 ran the same contract and `types` entry while `register.ts` was still the stub (no state use): `plugin:validate --strict` passed and still listed "declares state: mode-gate.gate", so this step needs no state write in the module.

## WHY A COPY

The engine requires every `$.state` key to be declared in a self-contained contract (decision 6 of #6, probed 2026-11-30):

- `plugin:validate` reads `./types/index.d.ts` and rejects the key as "not declared" when the file is not a valid contract. Declaring `PluginState` in a `.ts` file is not enough.
- The contract may not import (`import`, `export … from`, `require` or a reference), so it cannot import `GateState`.
- `skipLibCheck` stays `true`: with it off, the engine's types clash with `@types/node` (9 errors, none ours). With it on, the contract is not checked, and a type in it with an unresolved name silently becomes `any`.

So the canonical types stay in `commands.ts`, `config.ts` and `policy.ts`, where they are checked. The contract holds a copy, and the type test keeps the copy equal to the original.

## WHAT

Copy the shapes from the source files as they stand at implementation time. The block shows today's shapes. Prefix every name with `ModeGate`, so nothing imports the copy by mistake in place of the canonical type. Export every type: a contract exports types and nothing else.

```ts
// plugin/types/index.d.ts
// The engine's contract for $.state key `gate`. It must be self-contained (no import),
// so it copies GateState and the types it carries from hooks/. Code imports the
// originals; tests/commands-types.test.ts fails when this copy differs from them.
export type ModeGateRule =
  | { tool: string; kind: "whole"; raw: string }
  | { tool: "Bash"; kind: "exact" | "prefix"; arg: string; raw: string };

export interface ModeGateRuleSet {
  name: string;
  allow: ModeGateRule[];
  ask: ModeGateRule[];
  deny: ModeGateRule[];
}

export interface ModeGateProfile extends ModeGateRuleSet {
  description: string;
  delegable: boolean;
}

export interface ModeGateIssue {
  severity: "error" | "warning";
  source: "builtin" | "user" | "project" | "env";
  path: string;
  message: string;
}

export interface ModeGateConfig {
  baseline: ModeGateRuleSet;
  profiles: Record<string, ModeGateProfile>;
  proposals: Record<string, ModeGateProfile>;
}

export type ModeGateLoadResult =
  | {
      ok: true;
      setUp: true;
      config: ModeGateConfig;
      configPath?: string;
      logDir: string;
      startProfiles: string[];
      warnings: ModeGateIssue[];
    }
  | {
      ok: true;
      setUp: false;
      config: ModeGateConfig;
      configPath: string;
      logDir: string;
      startProfiles: [];
      warnings: ModeGateIssue[];
    }
  | {
      ok: false;
      errors: ModeGateIssue[];
      baseline: ModeGateRuleSet;
      configPath?: string;
      logDir: string;
      startProfiles: [];
      warnings: ModeGateIssue[];
    };

export interface ModeGateState {
  config?: ModeGateLoadResult;
  active: string[];
  started: boolean;
  headless?: boolean;
  logFailing?: boolean;
  seenIds?: string[];
  assignments?: Record<string, unknown>;
  pending?: Record<string, unknown>;
}

declare module "claude-code" {
  interface PluginState {
    "mode-gate": { gate: ModeGateState };
  }
}
```

```ts
// tests/commands-types.test.ts
import type { StateValue } from "claude-code";
import { expectTypeOf, it } from "vitest";
import type { GateState } from "../plugin/hooks/commands";

it("declares the gate state as exactly the commands.ts GateState", () => {
  expectTypeOf<StateValue<"mode-gate", "gate">>().toEqualTypeOf<GateState>();
});
```

## HOW

- The `expectTypeOf` line is the check, and `npm run typecheck` enforces it at compile time. It fails while the key is undeclared (the red phase), when the copy drifts from the canonical types, and when part of the copy degrades to `any`.
- `tsconfig.json` already includes `plugin/types`, so the augmentation applies to `tests/`.
- Sibling imports stay extensionless, and the `claude-code` import is type-only (erased), so vitest can run the file.
- A later change to `GateState` or the types it carries (Draft 06 narrows `assignments` and `pending`) updates the copy in the same commit; the test makes that mandatory.

## Negative checks (run, then revert; not committed)

The test must catch the failures it exists for. Make each change to the contract, run `npm run typecheck`, confirm it fails, and revert:

1. Change one field type, for example `active: number[]`. Expected: `TS2344` naming `"Expected: string, Actual: number"`.
2. Replace a nested field type with an unresolved name, for example `raw: MissingType` in `ModeGateRule`. Expected: `TS2554: Expected 1 arguments, but got 0`, which is how `expect-type` reports `any`.

If either change still passes `npm run typecheck`, stop: write one line to `pr_info/.blocked.txt` naming it.

## Preconditions

Each check below that fails means: write one line to `pr_info/.blocked.txt` naming it, and stop.

- `npm run plugin:validate` accepts the contract above (exported `ModeGate*` types plus the `declare module` block).
- `npm run check:manifests` accepts the `types` key.

## DATA

There is no runtime code. `StateValue<"mode-gate", "gate">` resolves to `ModeGateState`, which equals `GateState`.

## Checks

`npm run check` passes (it runs `plugin:validate`).
