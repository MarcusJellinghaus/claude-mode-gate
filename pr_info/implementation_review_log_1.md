# review-implementation review log 1

## Round 1 — 2026-12-25

**Findings**:

docs/design/decision-order.md:3 — medium — This new design file has no "Users: see …" line pointing to the configuration guide. The guide also never links to it: docs/guide/configuration.md:144 links only to `concepts.md`. Yet "What the mod allows" there sums up the rule syntax, matching and decision order, which live in `decision-order.md`. This breaks the issue's rule that each topic's two homes link to each other.
docs/guide/configuration.md:86 — medium — The rule "A start profile is not a baseline: unbound subagents and engine forks get only its deny and ask lists" also appears at docs/guide/subagents-headless.md:18. The issue's check says no behaviour is described twice among the user docs; keep it in one place and link from the other.
docs/guide/configuration.md:103 — medium — "Where nobody can answer an ask, only the mod's own asks become denies; the message names the profiles…" repeats docs/guide/subagents-headless.md:45, which is the home for headless behaviour. Cut it down to the existing link.
docs/guide/configuration.md:136 — medium — The Git paragraph (only the exact `git push`, every other push asks, a force push can overwrite remote history, `-F` and the heredoc form ask) overlaps SECURITY.md:98's Git limit. The issue says SECURITY.md sections that repeat other docs shrink to links; describe each fact in one place only.
SECURITY.md:100 — medium — The `/gate-setup` ask gaps (asks added after setup, `flag` asks, plugin-layer rules, another mod rewriting `settings.read`) repeat docs/guide/configuration.md:68 nearly word for word. The bullet already links to Setup, so cut it down to the link.
docs/guide/configuration.md:72 — low — The warning on allow rules with a shell metacharacter is described twice: here under Setup and at docs/guide/commands.md:42 under `/gate-check`.
docs/guide/commands.md:17 — low — "`/gate-off` also takes profiles from every subagent; `/gate-on` does not give them back" is also stated at docs/guide/subagents-headless.md:20.
docs/design/code-structure.md:41 — low — The plain-text "(see Failure)" pointed to a section in the same file on `main`. That section now lives in `docs/design/security-model.md#failure`, so the reference should become a link, as the other moved cross-references did.
.claude/CLAUDE.md:3 — low — "Goals, decisions and open items live in docs/design.md" was not updated. The issue's Constraints list "where decisions live" in CLAUDE.md as a reference to fix, and the detailed decisions now live in `docs/design/`.

**Decisions**:

tasks

- In docs/design/decision-order.md, add a 'Users: see …' line near the top that links to the 'What the mod allows' section of docs/guide/configuration.md. In that section (around docs/guide/configuration.md:144), add a link back to docs/design/decision-order.md for the rule syntax, matching and decision order, so the two homes link to each other.
- Keep the rule 'A start profile is not a baseline: unbound subagents and engine forks get only its deny and ask lists' only in docs/guide/subagents-headless.md (around line 18). At docs/guide/configuration.md:86, replace it with a short link to that section.
- At docs/guide/configuration.md:103, cut the headless sentence ('Where nobody can answer an ask, only the mod's own asks become denies; the message names the profiles…') down to the existing link to docs/guide/subagents-headless.md, which is the home for headless behaviour.
- Describe the Git push facts in one place only: exact `git push` only, every other push asks, a force push can overwrite remote history, and `-F` and the heredoc form ask. Keep them in docs/guide/configuration.md (around line 136) and cut the Git limit at SECURITY.md:98 down to a link to that section, or do the reverse. Either way, no fact may appear twice.
- At SECURITY.md:100, cut the `/gate-setup` ask gaps bullet (asks added after setup, `flag` asks, plugin-layer rules, another mod rewriting `settings.read`) down to the existing link to the Setup section of docs/guide/configuration.md.
- Describe the warning on allow rules with a shell metacharacter in one place only. Keep it at docs/guide/commands.md:42 under `/gate-check` and replace the copy at docs/guide/configuration.md:72 with a link to it, or do the reverse.
- Keep '`/gate-off` also takes profiles from every subagent; `/gate-on` does not give them back' in one place only. Keep it at docs/guide/subagents-headless.md:20 and replace the copy at docs/guide/commands.md:17 with a link, or do the reverse.
- At docs/design/code-structure.md:41, turn the plain-text '(see Failure)' into a Markdown link to docs/design/security-model.md#failure, like the other moved cross-references.
- At .claude/CLAUDE.md:3, update the sentence 'Goals, decisions and open items live in docs/design.md' so it says the detailed decisions now live under docs/design/, and keep docs/design.md as the entry point.

**Changes**:

applied
applied
applied
applied
applied
applied
applied
applied
applied
applied
