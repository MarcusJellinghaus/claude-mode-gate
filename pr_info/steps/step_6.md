# Step 6: the PluginState contract and the type-level test

## LLM prompt

Read `pr_info/steps/summary.md`, then implement this step (`pr_info/steps/step_6.md`) test-first. It declares the `gate` state type from step 1 to the engine. Use the mcp-workspace tools for every file and git operation. Write the failing type test, then the contract, then run `npm run format`, `npm run check` and `npm run plugin:validate`. Commit once with `git_commit` and `paths`, using `feat(types): declare the gate state contract`.

## WHERE

- `plugin/types/index.d.ts`: replace #12's placeholder.
- `plugin/.claude-plugin/plugin.json`: add `"types": "./types/index.d.ts"`.
- New `tests/commands-types.test.ts`.
- Root `tsconfig.json`: only if `plugin/types` is not already covered by `include`, so that the augmentation applies to `tests/`.

## WHAT

```ts
// plugin/types/index.d.ts
import type { GateState } from "../hooks/commands";

declare module "claude-code" {
  interface PluginState {
    "mode-gate": { gate: GateState };
  }
}
```

```ts
// tests/commands-types.test.ts
import type { StateValue } from "claude-code";
import { expectTypeOf, it } from "vitest";
import type { GateState } from "../plugin/hooks/commands";

it("types the gate state as GateState, not any", () => {
  expectTypeOf<StateValue<"mode-gate", "gate">>().toEqualTypeOf<GateState>();
});
```

## HOW

- `tsconfig.json` has `skipLibCheck: true`, so the `.d.ts` file itself is not checked. The `expectTypeOf` line is the check, and `npm run typecheck` enforces it at compile time.
- `toEqualTypeOf` fails for `any`, so it also shows that the augmentation is in effect.
- Sibling imports stay extensionless, and the `claude-code` import is type-only (erased), so vitest can run the file.

## Preconditions

Each check below that fails means: write one line to `pr_info/.blocked.txt` naming it, and stop.

- `npm run plugin:validate` passes with the `types` entry and the `import type` in `plugin/types/index.d.ts`. The engine's type header says a contract file has "no import or reference", while the issue requires `index.d.ts` to import `GateState`.
- `npm run check:manifests` accepts the `types` key.

## DATA

There is no runtime code. `StateValue<"mode-gate", "gate">` resolves to `GateState`.

## Checks

`npm run check` and `npm run plugin:validate` pass.
