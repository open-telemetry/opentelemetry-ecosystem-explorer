---
title: "Roadmap — V1 launch"
issue: 1189
type: roadmap
phase: meta
status: in-progress
last_updated: "2026-12-16"
---

# Roadmap — V1 launch

Rolling roadmap for the V1 launch. The live checklist is
[#1189](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1189): this file
doesn't repeat its issue lists, so it doesn't go stale when issues close. Update it when a decision
lands or a gate passes. The folder landing page is [`_index.md`](./_index.md).

## Where we are

- **2026-12-16:** consolidated V1 tracking. Until now the remaining work was spread across #84's
  roadmap, this folder, the review comments, PR #1082, and unlabeled issues; most blockers were
  described only in review comments. #84 closes, #1189 becomes the single tracker, every blocker is
  filed as its own issue, and the `v1` staging branch (whose sync had failed since 2026-10-22,
  #1508) is replaced by a production preview toggle (#1594).
- **2026-09-29:** all five redesign phases of #84 merged. The review issues, labels, milestone,
  board, and runbook were set up.

## How to measure progress

- Open launch blockers:
  [`is:open label:v1:blocker`](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues?q=is%3Aopen+label%3Av1%3Ablocker).
  This is the number to report.
- Progress bar: the `V1 Launch` milestone, which holds only launch work.

## Gates

In order. #1189 tracks each one.

1. **Scope frozen:** every page has a decision; every blocker from the review comments is filed as
   its own issue. _In progress (2026-12-16)._
2. **Reviews done:** area reviews, cross-cutting reviews, and the new Python and JavaScript review.
3. **Blockers fixed**, including the five Java Agent ports.
4. **Bug bash** on the production preview, with the language SIGs.
5. **Go-live PR:** removes the `V1_REDESIGN` boundary, LegacyApp, the preview toggle, and the `v1`
   staging branch; renames `DESIGN_V1.md` to `DESIGN.md`; closes #1189.

## Carried over from #84

Open items from the archived [#84 roadmap](../84-ui-ux-design/NEXT-STEPS.md), checked against `main`
on 2026-12-16:

| Item                                                                                                  | Status | Where it goes                                                                               |
| ----------------------------------------------------------------------------------------------------- | ------ | ------------------------------------------------------------------------------------------- |
| Recent-activity rail reads a hand-written stub (`public/data/activity/feed.json`, May 2026)           | Open   | Launch issue: generate the feed or hide the rail; production must not show made-up activity |
| Go-live ("PR 8") scope                                                                                | Open   | Go-live issue under #1189                                                                   |
| `DESIGN_V1.md` Status / Forward sections describe Phase 2                                             | Open   | #1287                                                                                       |
| GlobalSearch "see all results" page                                                                   | Open   | #1544 (PR #1551), `Post-V1`                                                                 |
| Release dates on `ReleaseCard` (watcher doesn't capture tag dates)                                    | Open   | `Post-V1`                                                                                   |
| Per-version config schemas for the Configuration tab and diff (decision #9)                           | Open   | `Post-V1`, pipeline work                                                                    |
| Per-version timeline summaries (`VersionTimeline` `summary` is never populated)                       | Open   | `Post-V1`                                                                                   |
| Java Agent landing links use `?search=` instead of the list-filter contract                           | Open   | Java instrumentation list port                                                              |
| `/simplify` follow-ups: shared focus ring, tests querying BEM classes, showcase `Section` `bare` flag | Open   | `Post-V1`, low priority                                                                     |
| FacetPanel mobile drawer focus management                                                             | Done   | Dialog semantics, focus trap and scroll lock are in `facet-panel.tsx`                       |
| Java Agent search fan-out                                                                             | Done   | Resolved by the consolidated bundle (#645)                                                  |

## Decision log

Decisions before 2026-09-29 are in the
[#84 decision log](../84-ui-ux-design/NEXT-STEPS.md#decision-log).

| Date       | Decision                                                                                                                                                                             | Notes                                                                                                                         |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-16 | Close #84; #1189 is the single launch tracker, and this folder the only V1 planning workspace.                                                                                       | `84-ui-ux-design/` is archived, not deleted.                                                                                  |
| 2026-12-16 | GitHub issues hold the remaining work; this folder holds decisions and rationale only.                                                                                               | A blocker described only in a comment isn't tracked.                                                                          |
| 2026-12-16 | `V1 Launch` holds only launch work; a new `Post-V1` milestone holds the rest.                                                                                                        | The milestone's progress bar measures launch progress.                                                                        |
| 2026-12-16 | A problem production already has isn't a blocker; maintainers can still mark a cheap fix as one.                                                                                     | Example: the direct-load 404 on removed Java instrumentations is fixed for launch.                                            |
| 2026-12-16 | The redesign audit (#1192) isn't required for launch; it moves to `Post-V1`.                                                                                                         | Smoke tests (#1190) too.                                                                                                      |
| 2026-12-16 | Python and JavaScript ship with V1; the `JAVASCRIPT_INSTRUMENTATION` flag is removed.                                                                                                | They get their own readiness review.                                                                                          |
| 2026-12-16 | The five Java Agent tier 2 pages are ported to `src/v1/` before launch, one blocker issue per page.                                                                                  | Supersedes the light-review recommendation in the #1195 review. Semconv and About get a light review; the 404 page is kept.   |
| 2026-12-16 | Missing Collector detail sections (Docker commands, per-signal stability, telemetry, internal telemetry, feature gates) don't block.                                                 | `Post-V1`. Hidden READMEs on active components do block.                                                                      |
| 2026-12-16 | List facets keep V1's behavior: OR within a facet, AND across facets. Only legacy `?search=` URLs are fixed.                                                                         | Legacy Collector signals required all selected; recorded in `DESIGN_V1.md` via #1287.                                         |
| 2026-12-16 | The 40 untranslated `es` semantic-conventions strings (#1503) are fixed for launch.                                                                                                  |                                                                                                                               |
| 2026-12-16 | A hidden toggle previews V1 on production (`?v1=on`, `/about`), replacing the `v1` staging branch and `sync-main-to-v1.yml`.                                                         | #1594. Faro tags preview sessions `v1_preview`. The go-live PR removes the toggle.                                            |
| 2026-12-16 | No LegacyApp freeze; open PRs that add to it are accepted.                                                                                                                           |                                                                                                                               |
| 2026-09-29 | The readiness review and the redesign audit are two issues in one milestone.                                                                                                         | Readiness is the QA pass; the audit checks the research's guiding principles and five-node baseline.                          |
| 2026-09-29 | Readiness work splits into four area sub-issues (Layout + Home, Collector, Java Agent, Semconv / About / 404) and four cross-cutting ones (accessibility, i18n, performance, tests). | Cross-cutting dimensions need specialists; area reviews own parity, visuals, design, React Doctor, duplication.               |
| 2026-09-29 | Each tier 2 page (legacy component inside the V1 layout) gets an explicit decision: port, light review, or keep.                                                                     | Recorded in #1189's page table; a port blocks the go-live.                                                                    |
| 2026-09-29 | Blockers are functional regressions, WCAG 2.1 AA violations, missing i18n, and broken visuals in either theme or any width.                                                          | Everything else is a non-blocking `v1:finding`. Narrowed on 2026-12-16 (see above).                                           |
| 2026-09-29 | Each problem becomes its own `v1:finding` issue, a sub-issue of the review that found it; `v1:blocker` marks go-live blockers.                                                       | Label family `v1:readiness`, `v1:audit`, `v1:finding`, `v1:blocker`.                                                          |
| 2026-09-29 | New `V1 Launch` milestone; #84 moves to it and `MVP Launch` closes. New `Explorer V1 Launch` board.                                                                                  | Board [#209](https://github.com/orgs/open-telemetry/projects/209): Status and Area fields; views filter on the `v1:*` labels. |
| 2026-09-29 | One `v1-page-review` skill with a readiness mode and an audit mode, in `.ai/skills/`.                                                                                                | Agents deliver a report plus finding drafts; a human reviews the drafts before opening issues.                                |
| 2026-09-29 | The readiness review absorbs #84's post-Phase 5 reconciliation pass; order is reviews, fixes, bug bash, go-live.                                                                     | The bug bash is a task in the umbrella, not its own issue.                                                                    |
| 2026-09-29 | Audit gaps are triaged case by case with Jay: V1 (blocker) or post-V1.                                                                                                               | Gaps waiting on registry data are pipeline gaps.                                                                              |
| 2026-09-29 | Smoke tests and monitoring get their own non-blocking issue, outside the critical path.                                                                                              | Component duplication is recorded as non-blocking findings.                                                                   |
| 2026-09-29 | Reviews run against staging; local runs with `VITE_FEATURE_FLAG_V1_REDESIGN=true` only when staging is behind `main`.                                                                | Superseded on 2026-12-16 by the production preview toggle.                                                                    |
| 2026-09-29 | `ecosystem-explorer/DESIGN_V1.md` is the single V1 design reference; reviews keep it in sync with the as-built V1, and the go-live PR renames it to `DESIGN.md`.                     | A stale or silent doc section becomes a non-blocking finding. The design brief is historical rationale.                       |
| 2026-09-29 | Vitor creates the `Explorer V1 Launch` board in the `open-telemetry` org.                                                                                                            | He has the permission.                                                                                                        |
| 2026-09-29 | The readiness umbrella and the redesign audit are sub-issues of #84, like the five phase issues; #84 closes when the go-live PR merges.                                              | Superseded on 2026-12-16: #84 closes now.                                                                                     |
| 2026-09-29 | Audit gaps are triaged asynchronously, in comments on the audit issue.                                                                                                               |                                                                                                                               |
| 2026-09-29 | Vitor renews `V1_SYNC_TOKEN` when it expires.                                                                                                                                        | Superseded on 2026-12-16 with the staging branch.                                                                             |
| 2026-09-30 | The Portuguese translations issue is not opened with the V1 launch issues; its draft stays local.                                                                                    |                                                                                                                               |
