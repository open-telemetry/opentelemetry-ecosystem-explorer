# AGENTS.md — ecosystem-explorer

React 19 + Vite + TypeScript frontend that provides search and exploration for the OpenTelemetry
ecosystem. Tailwind CSS v4 for styling, Radix UI primitives, Vitest for both unit and integration
tests (Playwright is used by `scripts/take-screenshots.mjs` and `scripts/generate-test-config.mjs`
for acceptance tests).

For design system reference (colors, typography, spacing, component patterns) see `DESIGN.md` in
this directory.

## Commands

All commands run from `ecosystem-explorer/` with `bun`:

- `bun run serve` — Vite dev server
- `bun run build` — Production build (typecheck failures block the build)
- `bun run typecheck` — TypeScript check without emit
- `bun run lint` — Oxlint via `vp lint` (config in the `lint` block of `vite.config.ts`)
- `bun run format` — Oxfmt via `vp fmt` (config in the `fmt` block of the root `vite.config.ts`)
- `bun run test` — Unit tests (Vitest with jsdom)
- `bun run test -t "<name>"` — Run a single unit test by name
- `bun run test:integration` — Vitest integration tests (config: `vitest.integration.config.ts`)

## Project structure

- `src/features/{feature}/` — Feature-scoped pages, components, hooks, utils. Tests sit alongside
  source.
- `src/components/ui/` — Wrapped Radix UI primitives. Use these instead of importing Radix directly.
- `src/components/layout/` — Shared layout components.
- `src/hooks/` — Cross-feature hooks.
- `src/lib/` — Utilities, feature flags, theme tokens.

The `@/` import alias maps to `src/`. Always use `@/` for intra-`src` imports.

`App.tsx` reads the `V1_REDESIGN` flag once and renders one of two sub-apps under a shared
`<BrowserRouter>`: `LegacyApp.tsx` (default) or `src/v1/V1App.tsx` (v1 redesign). Each sub-app owns
its own `<Routes>` table and its own chrome — legacy uses `Header`/`Footer`, v1 uses
`NavBar`/`CncfCallout`/`FooterV1`. The two route tables mirror each other verbatim. To add a feature
route: create a `*-page.tsx` under `src/features/{feature}/`, then register the **same** `<Route>`
in **both** `LegacyApp.tsx` and `V1App.tsx` to keep them in sync. The chrome wraps all routes
globally, so do not duplicate it per page. A new static route also needs an entry in
`STATIC_ROUTE_META` (see [SEO and agent delivery](#seo-and-agent-delivery)).

## Testing

- Unit tests live next to source as `*.test.ts(x)` and run with `bun run test`. Integration tests
  use `*.integration.test.ts(x)` and run with `bun run test:integration`.
- The unit suite and `bun run typecheck` must run without the generated database.
  `public/data/{javaagent,collector,configuration,javascript,python}/` is builder output that is not
  always present in a checkout, so a test that reads it belongs in the integration suite. The
  `typecheck-without-database` job in `.github/workflows/build-and-test.yml` enforces this on every
  PR. Check it locally before pushing:

  ```bash
  tmp=$(mktemp -d)
  mv public/data/javaagent public/data/collector public/data/configuration public/data/javascript public/data/python "$tmp"/
  (
    trap 'mv "$tmp"/* public/data/' EXIT
    bun run typecheck && bun run test
  )
  ```

- Resolve content-addressed corpus files through the version manifest (`versions/<v>-index.json` →
  `<id>-<hash>.json`) or the production loader (`loadAllInstrumentations` in
  `src/lib/api/javaagent-data.ts`, reached via `installFetchInterceptor()` from
  `src/test/integration/helpers/fetch-interceptor`). Never pick a file by mtime or as "the newest
  file in a directory". mtime is checkout time after a clone and extraction time after an untar, so
  it orders files arbitrarily.
- Add or update tests for the code you change.
- Use `bun run test -t "<name>"` to iterate on a single test without re-running the full suite.

## Data fetching

Wrap data fetching in custom hooks with explicit loading/data/error state. Do not fetch directly
inside components. IndexedDB is used for client-side caching. Mutable entries expire after 24 hours
or when the build's content id changes, and entries fetched with `immutable: true` never expire,
though any entry unused for seven days is still pruned.

`DB_VERSION` in `src/lib/api/idb-cache.ts` is a schema version, not a data version. No workflow
bumps it. Bump it by hand only when `STORES`, a store's `keyPath` or the `upgrade` handler change,
or when the value cached under an existing immutable key changes shape; in that last case prefer
renaming the key prefix, which invalidates only those entries. `CACHE_EXPIRATION_MS` is not a
reason, because expiry is evaluated at read time.

## SEO and agent delivery

The app serves per-route metadata and Markdown to non-browser clients (search engines, social
scrapers, and HTTP-only AI agents). See `docs/seo-and-agent-delivery.md` for the full architecture.
Key rules when working here:

- `src/lib/seo/` (`constants.ts`, `derive.ts`) is the single source of truth for per-URL titles,
  descriptions, and canonical paths. It is imported by the build scripts, the client `<Seo>`
  component, and the Netlify edge function, so it **must stay dependency-free** — no framework,
  Node, or Deno APIs.
- Add new static routes to `STATIC_ROUTE_META` in `src/lib/seo/derive.ts`. Render `<Seo>` on pages
  that need non-default metadata.
- The edge function (`netlify/edge-functions/agent-negotiation.ts`) runs in Deno and cannot import
  from `src/`, so it duplicates a few constants (site origin, default title/description). When you
  change those, update the edge copy in the same commit.
- `scripts/generate-agent-docs.mjs` and `scripts/generate-seo.mjs` run as part of `bun run build`
  and emit the Markdown pages, `dist/seo/routes.json`, `dist/sitemap.xml`, and `llms.txt`. Run a
  build and inspect `dist/` after changing generation or edge logic.

## Styling

- Color palettes are defined in `src/styles/tokens.css` and exposed as Tailwind utilities by
  `src/styles/index.css`. Do not hardcode colors.
- The resolved `data-theme` on `<html>` controls CSS tokens and Tailwind `dark:` utilities; Auto
  follows the OS preference. `src/themes.ts` exports only the `ResolvedThemeId` type.
- Every Radix primitive used in the app must have a wrapper in `src/components/ui/` that adds
  Tailwind styling and accessibility defaults.

## Feature flags

Feature flags live in `src/lib/feature-flags.ts` and are accessed via `isEnabled("FLAG_NAME")`.
They're read from `import.meta.env.VITE_FEATURE_FLAG_*` and baked at build time, so they cannot be
toggled at runtime. Document new flags in `.env.development` for local testing.

The one exception is `V1_REDESIGN`: on builds where it is off (production), a visitor can opt into
the V1 app with `?v1=on` or the "Preview the redesign" toggle at the bottom of `/about`, and leave
with `?v1=off`, the same toggle, or "Back to the current site" in the V1 footer.
`src/lib/v1-preview.ts` stores the choice in localStorage; `App.tsx` and `main.tsx` read it through
`shouldRenderV1()`.

## Internationalization (i18n)

The app uses [i18next](https://www.i18next.com/) + [react-i18next](https://react.i18next.com/).
Runtime config lives in `src/i18n/config.ts`. Locale files are served as static JSON:

```text
public/locales/{lng}/{namespace}.json
```

Currently supported languages: `en`, `es`. Active namespaces: `common`, `layout`, `home`,
`collector`, `java-agent`, `about`, `ecosystem`, `list`.

### Patterns

**Inside a React component** — call the hook with the namespace closest to the component:

```tsx
const { t } = useTranslation("java-agent");
// ...
<button>{t("builder.controls.reset")}</button>;
```

**Text with embedded JSX** (links, formatted spans) — use the `Trans` component:

```tsx
import { Trans } from "react-i18next";

<Trans
  i18nKey="intro.description"
  ns="about"
  components={{ otelLink: <a href="https://opentelemetry.io" /> }}
/>;
```

The locale value uses the component name as a placeholder tag:
`"Visit <otelLink>OpenTelemetry</otelLink> to learn more."`

**Outside React** (module-level functions, utilities) — import `getI18n`:

```ts
import { getI18n } from "react-i18next";
getI18n().t("namespace:some.key");
```

### Adding a new namespace

1. Create `public/locales/{lng}/{ns}.json` for every supported language (currently `en` and `es`).
2. Add `"{ns}"` to the `ns` array in `src/i18n/config.ts`.
3. Add the import and entry to **both** test setup files:
   - `src/test/setup.ts` (unit tests)
   - `src/test/integration/setup.ts` (integration tests)

### Rules

- Never hardcode user-visible strings. Every label, tooltip, `aria-label`, and button text must go
  through `t()`.
- Do not use `getI18n()` inside a component — use `useTranslation()` instead.
- When adding a key to `en`, add the equivalent key to every other language file in the same commit.
  If a real translation is not yet available, copy the English value verbatim as a placeholder —
  this keeps all files structurally identical and gives translators a clear starting point. Do not
  omit the key; a missing key is harder to discover than an untranslated one.
- When removing a UI string, delete its key from **every** language file in the same commit. Search
  for the key literal across `public/locales/` to find all copies. Dead keys accumulate silently and
  make future audits harder.
- When reviewing a PR that touches locale files or translatable components, verify: every key added
  to `en` has a counterpart in all other language files; every key removed from `en` is also removed
  from all other language files; no key exists only in a non-English file (orphan keys with no `en`
  counterpart).

## Accessibility Guidelines

Accessibility is a critical requirement for all UI components. Prioritize accessibility from the
start, not as an afterthought.

**Required Attributes:**

- Use semantic HTML elements (`<nav>`, `<main>`, `<header>`, `<footer>`, `<button>`, etc.)
- Add `aria-label` or `aria-labelledby` to icon-only buttons and interactive elements
- Include `role` attributes when semantic HTML isn't sufficient (e.g., `role="img"` for decorative
  SVGs)
- Provide text alternatives for images and icons using `aria-label` or `alt` attributes

**Interactive Elements:**

- Ensure all interactive elements are keyboard accessible
- Maintain visible focus indicators
- Use proper button elements (`<button>`) instead of div/span with click handlers
- Support both mouse and keyboard interactions
- **Toggle buttons MUST use `aria-pressed`** to indicate their state (`aria-pressed="true"` when
  active, `aria-pressed="false"` when inactive)
- Filter buttons, favorite buttons, or any button that maintains a pressed/unpressed state requires
  `aria-pressed`

**Form Controls:**

- Always associate labels with form inputs using `htmlFor` and `id`
- Provide clear placeholder text or helper text for complex inputs
- Use `aria-invalid` and `aria-describedby` for error states
- Group related form controls with `<fieldset>` and `<legend>`

**Examples:**

```tsx
// Good: Icon button with accessible label
<button aria-label="Close menu">
  <XIcon />
</button>

// Good: Toggle button with state
<button
  aria-pressed={isActive}
  onClick={() => setIsActive(!isActive)}
>
  Filter by Spans
</button>

// Good: Decorative SVG with role
<svg role="img" aria-label="Animated compass">
  {/* ... */}
</svg>

// Good: Form input with label
<label htmlFor="search" className="text-sm font-medium">
  Search
</label>
<input
  id="search"
  type="text"
  aria-label="Search instrumentations"
  placeholder="Search..."
/>

// Good: Link with meaningful text
<Link to="/java-agent" aria-label="View Java Agent instrumentation explorer">
  Java Agent
</Link>
```

**Testing:**

- Verify components work with keyboard navigation (Tab, Enter, Space, Arrow keys)
- Test with screen readers when implementing complex interactions
- Use semantic HTML and ARIA attributes appropriately (not excessively)
- Test all interactive states (hover, focus, active, disabled) for proper feedback

**Code Review Checklist:**

When reviewing UI components, always verify:

- [ ] All interactive elements have appropriate ARIA attributes
- [ ] Toggle buttons use `aria-pressed`
- [ ] Icon-only buttons have `aria-label`
- [ ] Form inputs are properly labeled
- [ ] Keyboard navigation works correctly
- [ ] Focus indicators are visible
- [ ] Color contrast meets WCAG AA standards (use browser dev tools to verify)

## Footguns

- `bun run build` runs typecheck first; strict TypeScript blocks builds on unused locals or
  parameters.
- Route params are unvalidated. Pages must validate URL params and handle missing data gracefully.
- `public/data/{javaagent,configuration,collector,javascript,python}/` is generated and owned by
  `explorer-db-builder`: a `--clean` build `rmtree`s each one, so a curated file committed inside
  disappears without warning (#882). Hand-maintained data the frontend fetches goes in a sibling
  directory instead; see the Methodology section of
  `ecosystem-automation/explorer-db-builder/README.md`.

## Before finishing

Run before submitting changes:

- `bun run typecheck`
- `bun run lint`
- `bun run test`

If your change added, removed, or renamed any locale keys: verify that every language file under
`public/locales/` has the same key structure as `en`. Every key present in `en` must exist in all
other language files, and no orphan keys should exist only in a non-English file.
