# Decisions

## Plan review round 1 (2026-11-30)

1. **Repo-structure grep checks move to step 7.** Decided in plan review round 1 as a step-balancing improvement (not an owner decision): the `tests/repo-structure.test.ts` grep checks move from step 8 to step 7, the step that introduces the `update` import, `transact` and `GATE_REF` they guard.
2. **Unset `headless` gets a kit test (option A).** Step 7 adds one kit test: `/gate-on git-write` with origin `sdk` and no `session.start` switches the profile on, so an unset `headless` reads as false. Step 2's pure `mayToggle` rows stay.
