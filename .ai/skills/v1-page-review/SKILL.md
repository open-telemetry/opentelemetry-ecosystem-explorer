---
name: v1-page-review
description: Review a page of the V1 explorer redesign before go-live, in one of two modes. Readiness mode is the QA pass (legacy parity, visuals in both themes and three widths, design, React Doctor, accessibility, i18n, performance, tests). Audit mode checks the page against the UX research's ecosystem guiding principles and five-node baseline. Use when asked to review a V1 route, area, or cross-cutting dimension for V1 readiness, to audit the redesign's information architecture, or to draft `v1:finding` issues.
---

# V1 page review

The V1 redesign renders under the `V1_REDESIGN` flag and ships to production when the go-live PR
lands. [#1189](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1189)
tracks the launch. This skill runs the reviews that gate the go-live and turns what they find into
**findings**: one problem each, ready to become a `v1:finding` issue.

- **Readiness mode**: the QA pass. The procedure for each check is in [`readiness.md`](readiness.md).
- **Audit mode**: conformance with the UX research and information architecture in
  [`projects/ux-research-and-info-arc/`](../../../projects/ux-research-and-info-arc/). The
  procedure is in [`audit.md`](audit.md).

Both modes write the same report, using [`checklist.md`](checklist.md).

## Environments

- **Production preview** (V1): <https://explorer.opentelemetry.io/?v1=on>, or "Preview the
  redesign" at the bottom of `/about` (#1594). The choice persists in the browser's localStorage;
  leave with `?v1=off` or "Back to the current site" in the V1 footer.
- **Production** (legacy, the parity reference): <https://explorer.opentelemetry.io/> in a browser
  profile or private window that has not turned the preview on.
- **Local V1**, for the automated captures: see "Tools" in [`readiness.md`](readiness.md).

## Pages

`ecosystem-explorer/src/v1/V1App.tsx` is the route table. Classify every route in scope from where
its page component is imported. For the Java Agent instrumentation detail route, that is the
`JavaInstrumentationDetailPage` nested in the route, not the `InstrumentationHandler` wrapper:

- **Tier 1**: imports from `@/v1/features/`. The page was redesigned and gets every check in its
  mode.
- **Tier 2**: imports from `@/features/`. A legacy page rendering inside the V1 layout. Before
  reviewing it, look up its decision in the page table of the readiness umbrella issue,
  [#1189](https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/1189):
  - `port`: it gets rebuilt under `src/v1/`. Review the port's PR, not the legacy page.
  - `light review` or `keep`: run the tier 2 subset in [`readiness.md`](readiness.md).
  - No decision yet: stop and report that the page is waiting on a decision.

`/_dev/components` is out of scope: it is dev-only and sits behind `DEV_SHOWCASE`.

Each route belongs to one **area**, which maps it to a review sub-issue:

| Area                  | Routes                                                                       |
| --------------------- | ---------------------------------------------------------------------------- |
| Layout + Home         | `/`, `/search`, and the shared layout (navbar, footer, CNCF callout, search) |
| Collector             | `/collector` and everything under it                                         |
| Java Agent            | `/java-agent` and everything under it                                        |
| Python and JavaScript | `/python/*` and `/javascript/*`                                              |
| Semconv / About / 404 | `/semantic-conventions/*`, `/about`, the catch-all 404                       |

## Steps

1. **Scope.** List the routes to review (one route, one area, or every route for a cross-cutting
   dimension), with each route's tier. The step is done when every route in scope has a tier and,
   for tier 2, a decision.
2. **Freshness.** Production deploys from `main` on every merge, so the preview is `main`. Record
   the upstream `main` SHA you review
   (`git ls-remote https://github.com/open-telemetry/opentelemetry-ecosystem-explorer.git main`;
   `origin/main` may be a stale fork); if a PR merged in the last few minutes, wait for its deploy.
   Review locally only for the captures or when the preview isn't available.
3. **Review.** Run every check your mode assigns to each route. Done means every row of the
   checklist has a result (`pass`, `fail`, or `n/a` with a reason) and every `fail` has evidence:
   a screenshot path, an axe rule id, a console error, or the URL plus the steps that reproduce it.
4. **Classify.** For each `fail`, decide whether it is a **blocker** (see below). Group failures
   that share a root cause into one finding.
5. **Report.** Fill the report template in [`checklist.md`](checklist.md): one checklist per page
   and one finding draft per finding. Hand the report to a human, who reviews the drafts and opens
   the issues. Agents deliver drafts only: the human decides what becomes an issue.

## Blocker criteria

A finding is a **blocker** (label `v1:blocker`, `V1 Launch` milestone, blocks the go-live PR) when
it is one of:

- **Functional regression**: production's legacy page does something the V1 page does not (a
  filter, a link, a data field, a deep link or URL shape), or a route errors, 404s, or redirects
  wrongly.
- **WCAG 2.1 AA violation**: an axe violation, a keyboard trap or unreachable control, a missing
  focus indicator, or a contrast failure, in either theme.
- **Missing i18n**: user-visible text that bypasses i18next, or a key missing from `en` or `es`.
- **Broken visual**: broken layout, clipped or overlapping content, or horizontal scroll, in light
  or dark, at desktop, tablet, or mobile width.

These are not blockers, per the launch decisions of 2026-12-16 in
[`projects/1189-v1-launch/NEXT-STEPS.md`](../../../projects/1189-v1-launch/NEXT-STEPS.md#decision-log):

- A problem production's legacy page already has. Maintainers can still mark a cheap fix as a
  blocker.
- Missing Collector detail sections: Docker commands, per-signal stability, telemetry, internal
  telemetry, feature gates. A README hidden on an active component is still a blocker.
- List facets that combine OR within a facet and AND across facets, where legacy required every
  selected value. Legacy `?search=` URLs that land on the wrong state are still blockers.

Every other finding is non-blocking (`Post-V1` milestone): design nits, duplicated components,
performance observations, test gaps. Audit gaps follow their own triage (see [`audit.md`](audit.md))
and become blockers only when the triage says so.
