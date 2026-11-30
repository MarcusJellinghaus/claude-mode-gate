import type { StateValue } from "claude-code";
import { expectTypeOf, it } from "vitest";
import type { GateState } from "../plugin/hooks/commands";

it("declares the gate state as exactly the commands.ts GateState", () => {
  expectTypeOf<StateValue<"mode-gate", "gate">>().toEqualTypeOf<GateState>();
});
