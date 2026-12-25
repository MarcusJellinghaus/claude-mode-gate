# review-implementation review log 2

## Round 1 — 2026-12-25

**Findings**:

docs/guide/configuration.md:53 — low — The Setup section says what `/gate-setup` does twice: the new lead at line 49 ("builds a baseline from your Claude Code allow and ask rules and shows it before writing") and again at line 53 ("reads your Claude Code allow and ask rules … builds a mode-gate config … shows what it built"). Merge the two sentences, keeping the lead first as the issue asks.
docs/guide/configuration.md:51 — low — "Until you set it up, the mod runs in native mode: Claude Code's own permissions decide, and the mod adds its path guards and the profiles you switch on … The log is on from the start" repeats the "Native and baseline mode" section just above it (lines 28–45) and the log note at line 43. Cut it down to the link to `#native-and-baseline-mode`.

**Decisions**:

tasks

- In docs/guide/configuration.md Setup section (lines 49-53), merge the two sentences that describe what `/gate-setup` does into one. Keep the lead sentence first ('builds a baseline from your Claude Code allow and ask rules and shows it before writing') and move any detail that only the line 53 sentence has (for example, that it builds a mode-gate config) into it. Then delete the line 53 restatement.
- In docs/guide/configuration.md line 51, replace the sentence that repeats native mode and the log note ('Until you set it up, the mod runs in native mode: ... The log is on from the start') with one short sentence that links to `#native-and-baseline-mode`, for example 'Until you set it up, the mod runs in [native mode](#native-and-baseline-mode).'

**Changes**:

applied
applied
applied

## Round 2 — 2026-12-25

**Findings**:

docs/design/assumptions.md:14 — low — Row 4 still says 'see "Impact on the drafts"' in plain text, but that section is now in `docs/design/probes.md`, so the reference points nowhere in this file. Make it a link to `probes.md#impact-on-the-drafts`, as was done for "(see Failure)" in round 1.
docs/design/assumptions.md:18 — low — Row 8 still says 'See "Findings that change the design"', a section that moved to `docs/design/probes.md`. Make it a link to `probes.md#findings-that-change-the-design`.
docs/design/assumptions.md:31 — low — Row 21's "(see Subagents)" points to a section that now lives in `docs/design/subagents-headless.md`. Make it a link to `subagents-headless.md#subagents`.
SECURITY.md:121 — low — "Supported Claude Code versions" says again that the mod's allow rules are off while the version check has not passed, and that Claude Code's verdict and the mod's denies and asks still apply. The configuration guide's **Version check** paragraph at docs/guide/configuration.md:118 already says this. Keep it in one place and link from the other.
SECURITY.md:67 — low — The Path guards section says the risky-file asks do not apply in native mode. The Native mode trade-off section (SECURITY.md:74) says it again, and so does docs/guide/configuration.md:39. That is three copies of one behaviour among the user docs; keep one and link to it.

**Decisions**:

tasks

- In docs/design/assumptions.md row 4 (line 14), replace the plain-text 'see "Impact on the drafts"' with a link to `probes.md#impact-on-the-drafts`.
- In docs/design/assumptions.md row 8 (line 18), replace the plain-text 'See "Findings that change the design"' with a link to `probes.md#findings-that-change-the-design`.
- In docs/design/assumptions.md row 21 (line 31), replace '(see Subagents)' with a link to `subagents-headless.md#subagents`.
- In SECURITY.md, the Path guards section (around line 67) and the Native mode trade-off section (around line 74) both say that the risky-file asks do not apply in native mode. Keep that statement only in the Native mode trade-off section, and in the Path guards section replace it with a short link to that section. Leave docs/guide/configuration.md:39 as it is.

**Changes**:

applied

## Round 3 — 2026-12-25

**Findings**:

NO FINDINGS

**Decisions**:

dismiss

**Changes**:

dismiss
