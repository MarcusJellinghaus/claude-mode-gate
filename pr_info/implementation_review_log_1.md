# review-implementation review log 1

## Round 1 — 2026-12-05

**Findings**:

README.md:323 — medium — The README says `bypassPermissions` agents are "gated like any other" but leaves out the caveat. The Subagents limit at README.md:310 also omits that an unmatched non-Bash call keeps Claude Code's verdict, which is allow in a `bypassPermissions` agent. SECURITY.md:49 and :68 carry this caveat, so the README promises more than the mod does.
README.md:312 — medium — The Git limit lists `--pathspec-from-file=` only as a flag that "passes after an allowed prefix". It does not say that git prints the named file's content into Claude's context, or that this was reasoned from git's behaviour, not run (SECURITY.md:51 says both). The one limit that can expose file content therefore reads as harmless.
README.md:326 — low — Assumption row 9 is `documented` in docs/design.md, but the README states it as a fact. The issue requires the wording "documented, not observed", which SECURITY.md:70 uses.
README.md:305 — low — The limit "An allowed Bash command is not path-guarded" leaves out two points from the issue. "No profile unlocks a protected path" holds only for the covered tools. While the mod is not set up, it does not stop a Bash command that Claude Code allows from writing the mod's config. Without these, README.md:29 can be read as covering Bash.
README.md:224 — low — The `/gate-explain` notes list says "A version result: the version note", which is incomplete. A non-deny version result gets `unless Claude Code denies` before the version note (plugin/hooks/explain.ts:90).

**Decisions**:

tasks

- README.md:323 and README.md:310: say that a `bypassPermissions` agent is gated only for the calls a rule set or guard matches. An unmatched non-Bash call keeps Claude Code's verdict, which is allow in a `bypassPermissions` agent. Match the caveat in SECURITY.md:49 and :68.
- README.md:312: extend the Git limit for `--pathspec-from-file=`. Say that git prints the named file's content into Claude's context, and that this was reasoned from git's behaviour, not run. Match SECURITY.md:51.
- README.md:326: state assumption row 9 as 'documented, not observed', as docs/design.md and SECURITY.md:70 do, instead of as a fact.
- README.md:305: extend the limit 'An allowed Bash command is not path-guarded' with two points. 'No profile unlocks a protected path' holds only for the covered tools. While the mod is not set up, a Bash command that Claude Code allows can still write the mod's config. Make sure README.md:29 cannot be read as covering Bash.
- README.md:224: correct the `/gate-explain` notes entry for a version result. A non-deny version result gets `unless Claude Code denies` before the version note (plugin/hooks/explain.ts:90).

**Changes**:

applied
applied
applied
applied
applied
applied

## Round 2 — 2026-12-05

**Findings**:

Round 2 review of issue #15 is done, and it found no new substantive problems. I only read files and changed nothing.

- **Round 1 fixes:** all five fixes from round 1 are in place in `README.md`.
- **Checks against the code:** I checked the README and `SECURITY.md` claims against the code and `docs/design.md`. All matched. That covered the environment variables the mod reads, the metacharacter list, the `/gate-explain` notes and their order, the built-in hints, the path-guard tiers and the assumptions rows.
- **Test:** `tests/readme-examples.test.ts` covers all four checks the issue asks for: the seven examples, the script list, the metacharacter table and the release docs check.
- **Smaller fixes:** the `/gate-why` example is corrected in its fixture, its test and the README. The `docs/design.md`, `.claude/CLAUDE.md` and `CHANGELOG.md` changes match the issue.

I left out one old contradiction because this branch didn't add it. README line 43 says imported asks become denies in SDK runs. Line 283 says SDK hosts that answer asks through a callback keep their prompts.

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
