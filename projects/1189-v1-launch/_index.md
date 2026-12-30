---
title: "V1 launch"
issue: 1189
type: index
phase: meta
status: in-progress
last_updated: "2026-12-16"
---

# V1 launch

Landing page for the work that takes the V1 redesign from "all redesign phases merged" to "live in
production". This folder is the only planning workspace for V1. The redesign's earlier planning
(#84, phases 1-5) is archived in [`84-ui-ux-design/`](../84-ui-ux-design/_index.md).

**The work itself is tracked in GitHub, not here.** Start at
[#1189](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1189): it has the
exit criteria, the gates, the page decisions, and links to every review and blocker. This folder
records the decisions and the reasoning behind them; see [`NEXT-STEPS.md`](./NEXT-STEPS.md).

## Where things live

| What                                     | Where                                                                                                                                                                        |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Launch tracker                           | [#1189](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1189), with one sub-issue per review and one per finding below those                       |
| Required for launch                      | `V1 Launch` milestone: launch blockers and launch tasks only                                                                                                                 |
| After launch                             | `Post-V1` milestone: non-blocking findings, the redesign audit (#1192), smoke tests (#1190)                                                                                  |
| Board                                    | [`Explorer V1 Launch`](https://github.com/orgs/open-telemetry/projects/209) (GitHub Project in the `open-telemetry` org)                                                     |
| Preview V1 on production                 | <https://explorer.opentelemetry.io/?v1=on>, or "Preview the redesign" at the bottom of `/about`; leave with `?v1=off` or "Back to the current site" in the V1 footer (#1594) |
| Review runbook (skill)                   | [`.ai/skills/v1-page-review/`](../../.ai/skills/v1-page-review/)                                                                                                             |
| V1 design system                         | [`ecosystem-explorer/DESIGN_V1.md`](../../ecosystem-explorer/DESIGN_V1.md), renamed to `DESIGN.md` by the go-live PR                                                         |
| Redesign plans, decision log, mockups    | [`84-ui-ux-design/`](../84-ui-ux-design/_index.md) (archived)                                                                                                                |
| UX research and information architecture | [`ux-research-and-info-arc/`](../ux-research-and-info-arc/)                                                                                                                  |

## Labels

| Label          | Meaning                                                               |
| -------------- | --------------------------------------------------------------------- |
| `v1:readiness` | Launch work: the tracker, the reviews, the Java ports, the go-live PR |
| `v1:audit`     | Redesign audit work and the gaps it finds                             |
| `v1:finding`   | One problem found by a review; a sub-issue of that review             |
| `v1:blocker`   | Blocks the go-live; always in the `V1 Launch` milestone               |

The blocker criteria are in #1189 and the runbook's
[`SKILL.md`](../../.ai/skills/v1-page-review/SKILL.md).
