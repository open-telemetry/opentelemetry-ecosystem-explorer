/*
 * Copyright The OpenTelemetry Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/*
 * CollectorListPageV1 — Phase 4 list page for the Collector ecosystem.
 *
 * Data layer: reuses `useCollectorVersions` and `useCollectorComponents`
 * from `src/hooks/`, so the v1 view is a re-skin, not a re-implementation
 * of the registry fetcher. Filtering, sorting, paging, and density all
 * round-trip through the URL via the `listFilters` contract.
 *
 * URL: every filter, sort, density, and page change updates `location.search`
 * without a full reload — paste a URL into Slack and it reproduces the same
 * view on someone else's screen.
 *
 * Signal facet only matches the four `Signal` literals (traces/metrics/logs/
 * baggage) against `IndexComponent.signals`. The real index also carries
 * `"profiles"`, the synthetic `"extension"` marker, and connector compound
 * tokens (`"traces_to_metrics"`, etc.) — those are intentionally excluded
 * rather than remapped onto the four buckets (decision #10).
 */

import { Loader2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Trans, useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import type { CollectorComponentType } from "@/components/ui/type-stripe-colors";
import {
  useCollectorComponents,
  useCollectorDeprecations,
  useCollectorVersions,
} from "@/hooks/use-collector-data";
import type { DeprecatedIndexComponent, IndexComponent } from "@/types/collector";
import { Seo } from "@/components/seo/seo";
import { SubNav } from "@/v1/components/layout/sub-nav";
import {
  ActiveFilterChips,
  DensityToggle,
  EmptyState,
  FacetDrawerToggle,
  Pagination,
  SortDropdown,
} from "@/v1/components/list/controls";
import { FacetPanel, type FacetCounts } from "@/v1/components/list/facet-panel";
import { CardView, CompactList, type ListRow, TableView } from "@/v1/components/list/views";
import {
  DEFAULT_FILTERS,
  DISTRIBUTIONS,
  type Distribution,
  type ListFilters,
  SIGNALS,
  type Signal,
  type StabilityFacet,
  parseFilters,
  serializeFilters,
} from "@/v1/lib/list-filters";
import { collectorReleaseContext, type CollectorReleaseContext } from "@/v1/lib/collector-release";
import { stripMarkdownLinks } from "@/v1/lib/strip-markdown-links";

const PAGE_SIZE = 50;
const DENSITY_STORAGE_KEY = "explorer:listDensity";
const KNOWN_SIGNALS = new Set<string>(SIGNALS);
const KNOWN_DISTRIBUTIONS = new Set<string>(DISTRIBUTIONS);

function toDistribution(raw: string): Distribution {
  return KNOWN_DISTRIBUTIONS.has(raw) ? (raw as Distribution) : "core";
}

function toDistributions(c: IndexComponent | DeprecatedIndexComponent): Distribution[] {
  // Absent means membership is unknown (e.g. a patch release without manifests), so fall back to
  // the source repository. An empty list is authoritative: the component ships nowhere.
  const raw = c.distributions ?? [c.distribution];
  return raw.filter((d): d is Distribution => KNOWN_DISTRIBUTIONS.has(d));
}

function componentToRow(
  c: IndexComponent | DeprecatedIndexComponent,
  release: CollectorReleaseContext
): ListRow {
  const deprecated = release.deprecated;
  const signals = (c.signals ?? [])
    .map((s) => s.toLowerCase())
    .filter((s): s is Signal => KNOWN_SIGNALS.has(s));
  return {
    id: c.id,
    name: c.name,
    displayName: c.display_name?.trim() || c.name,
    type: c.type as CollectorComponentType,
    distribution: toDistribution(c.distribution),
    distributions: toDistributions(c),
    description: c.description ? stripMarkdownLinks(c.description) : null,
    stability: deprecated ? "deprecated" : ((c.stability ?? "development") as StabilityFacet),
    signals,
    href: release.detailHref(c),
    deprecatedInVersion: deprecated
      ? (c as DeprecatedIndexComponent).deprecated_in_version
      : undefined,
  };
}

const STABILITY_RANK: Record<StabilityFacet, number> = {
  stable: 5,
  beta: 4,
  alpha: 3,
  development: 2,
  deprecated: 1,
  unmaintained: 0,
};

function applyFilters(rows: ListRow[], filters: ListFilters): ListRow[] {
  const q = filters.q.trim().toLowerCase();
  return rows.filter((row) => {
    if (filters.types.length > 0 && !filters.types.includes(row.type)) return false;
    if (filters.stabilities.length > 0 && !filters.stabilities.includes(row.stability))
      return false;
    if (
      filters.distributions.length > 0 &&
      !filters.distributions.some((d) => row.distributions.includes(d))
    )
      return false;
    if (filters.signals.length > 0) {
      const rowSignals = new Set(row.signals);
      const hit = filters.signals.some((s) => rowSignals.has(s));
      if (!hit) return false;
    }
    if (q.length > 0) {
      const hay = `${row.displayName} ${row.name} ${row.description ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function sortRows(rows: ListRow[], sort: ListFilters["sort"]): ListRow[] {
  const sorted = rows.slice();
  if (sort === "stability") {
    sorted.sort(
      (a, b) =>
        STABILITY_RANK[b.stability] - STABILITY_RANK[a.stability] ||
        a.displayName.localeCompare(b.displayName)
    );
  } else if (sort === "updated") {
    // No per-row updated timestamp in v1 data — fall back to name order so
    // the view is still stable. When the data layer adds it, key off it here.
    sorted.sort((a, b) => a.displayName.localeCompare(b.displayName));
  } else {
    sorted.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }
  return sorted;
}

function computeCounts(rows: ListRow[]): FacetCounts {
  const counts: FacetCounts = {
    types: {},
    signals: {},
    stabilities: {},
    distributions: {},
  };
  for (const row of rows) {
    counts.types![row.type] = (counts.types![row.type] ?? 0) + 1;
    counts.stabilities![row.stability] = (counts.stabilities![row.stability] ?? 0) + 1;
    for (const dist of row.distributions) {
      counts.distributions![dist] = (counts.distributions![dist] ?? 0) + 1;
    }
    for (const sig of row.signals) {
      counts.signals![sig] = (counts.signals![sig] ?? 0) + 1;
    }
  }
  return counts;
}

/** Adds the saved list view to `params` unless they already set one. Returns true if it did. */
function applySavedDensity(params: URLSearchParams): boolean {
  if (params.has("density")) return false;
  try {
    const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    if (saved !== "cards" && saved !== "compact" && saved !== "table") return false;
    if (saved === DEFAULT_FILTERS.density) return false;
    params.set("density", saved);
    return true;
  } catch {
    return false;
  }
}

export function CollectorListPageV1() {
  const { t } = useTranslation("collector");
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);

  // Rewrite legacy `?search=` URLs to the canonical `?q=` parameter while
  // preserving any URL hash and router state. The saved density goes into the
  // same navigation, because a second one would start from the old URL.
  useEffect(() => {
    if (!searchParams.has("search")) return;
    const next = new URLSearchParams(searchParams);
    const legacy = next.get("search")?.trim() ?? "";
    next.delete("search");
    if (!next.get("q")?.trim()) {
      if (legacy) next.set("q", legacy);
      else next.delete("q");
    }
    applySavedDensity(next);
    const qs = next.toString();
    void navigate(
      { pathname: location.pathname, search: qs ? `?${qs}` : "", hash: location.hash },
      { replace: true, state: location.state }
    );
  }, [location.hash, location.pathname, location.state, navigate, searchParams]);

  // Hydrate density from localStorage on first mount if URL doesn't override
  useEffect(() => {
    if (searchParams.has("search")) return;
    const next = new URLSearchParams(searchParams);
    if (!applySavedDensity(next)) return;
    void navigate(
      { pathname: location.pathname, search: `?${next.toString()}`, hash: location.hash },
      { replace: true, state: location.state }
    );
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function updateFilters(patch: Partial<ListFilters>) {
    const next: ListFilters = { ...filters, ...patch };
    const nextParams = serializeFilters(next);
    if (!("version" in patch)) {
      const preservedRedirect = searchParams.get("redirectedFrom");
      if (preservedRedirect) {
        nextParams.set("redirectedFrom", preservedRedirect);
      }
    }
    const qs = nextParams.toString();
    void navigate({ pathname: "/collector/components", search: qs ? `?${qs}` : "" });
    if (patch.density) {
      try {
        window.localStorage.setItem(DENSITY_STORAGE_KEY, patch.density);
      } catch {
        /* ignore */
      }
    }
  }

  const {
    data: versionsData,
    loading: versionsLoading,
    error: versionsError,
  } = useCollectorVersions();
  const release = useMemo(
    () => collectorReleaseContext({ searchParams, versions: versionsData }),
    [searchParams, versionsData]
  );
  const versions = versionsData?.versions ?? [];
  const latest = versions.find((v) => v.is_latest)?.version;
  const requested = filters.version;
  const deprecatedView = release.deprecated;
  const knownVersion =
    requested && !deprecatedView
      ? versions.find((v) => v.version === requested)?.version
      : undefined;

  let redirect: string | undefined;
  if (latest && requested && !deprecatedView && !knownVersion) {
    const next = new URLSearchParams(searchParams);
    next.delete("version");
    if (requested !== "latest") next.set("redirectedFrom", requested);
    redirect = next.toString();
  }

  const redirectedFrom = searchParams.get("redirectedFrom");
  const allVersions = useMemo(() => {
    if (!versionsData?.versions) return undefined;
    if (filters.distributions.length === 1) {
      const dist = filters.distributions[0];
      const matchingVersions = versionsData.versions
        .filter((v) => !v.distributions || v.distributions.includes(dist))
        .map((v) => v.version);
      return ["deprecated", ...matchingVersions];
    }
    return ["deprecated", ...versionsData.versions.map((v) => v.version)];
  }, [versionsData, filters.distributions]);

  // Wait for the versions index before fetching an explicit version so an unknown release is never requested.
  const componentsVersion = deprecatedView
    ? null
    : requested
      ? versionsData
        ? (knownVersion ?? "")
        : null
      : "";
  const componentsQuery = useCollectorComponents(componentsVersion);
  const deprecationsQuery = useCollectorDeprecations(deprecatedView);
  const componentsData = deprecatedView ? deprecationsQuery.data?.components : componentsQuery.data;
  const componentsLoading = deprecatedView ? deprecationsQuery.loading : componentsQuery.loading;
  const componentsError = deprecatedView ? deprecationsQuery.error : componentsQuery.error;

  const allRows = useMemo(() => {
    if (!componentsData) return [];
    return componentsData.map((c) => componentToRow(c, release));
  }, [componentsData, release]);
  const filteredRows = useMemo(
    () => sortRows(applyFilters(allRows, filters), filters.sort),
    [allRows, filters]
  );
  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PAGE_SIZE));
  const safePage = Math.min(filters.page, totalPages);
  const pagedRows = filteredRows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const counts = useMemo(() => computeCounts(allRows), [allRows]);

  const error = versionsError || componentsError;
  const loading = !error && (versionsLoading || componentsLoading || !componentsData);

  useEffect(() => {
    if (error) {
      console.error("Failed to load collector components:", error);
    }
  }, [error]);

  function dismissNotice() {
    setDismissedFor(redirectedFrom);
    const next = new URLSearchParams(searchParams);
    next.delete("redirectedFrom");
    const qs = next.toString();
    void navigate(
      { pathname: location.pathname, search: qs ? `?${qs}` : "", hash: location.hash },
      { replace: true, state: location.state }
    );
  }

  return (
    <div className="td-list-page">
      {redirect !== undefined && (
        <Navigate
          to={{
            pathname: location.pathname,
            search: redirect ? `?${redirect}` : "",
            hash: location.hash,
          }}
          replace
          state={location.state}
        />
      )}
      <Seo pathname="/collector/components" />
      <SubNav
        crumbs={[
          { label: t("listV1.crumbs.explorer"), href: "/" },
          { label: t("listV1.crumbs.collector"), href: "/collector" },
          { label: t("listV1.crumbs.components") },
        ]}
      />

      <header className="td-list-page__header td-box td-box--light">
        <div className="td-box__container">
          <div className="td-list-page__heading">
            <h1 className="td-list-page__title">
              <Trans
                i18nKey="listV1.heading"
                ns="collector"
                components={{ accent: <span className="td-cover-block__title-accent" /> }}
              />
            </h1>
            <p className="td-list-page__count" aria-live="polite">
              {loading
                ? t("listV1.loading")
                : !error &&
                  t("listV1.count", {
                    shown: pagedRows.length,
                    filtered: filteredRows.length,
                    total: allRows.length,
                  })}
            </p>
          </div>
          <div className="td-list-page__controls">
            <FacetDrawerToggle filters={filters} onClick={() => setDrawerOpen(true)} />
            <SortDropdown
              value={filters.sort}
              onChange={(sort) => updateFilters({ sort, page: 1 })}
            />
            <DensityToggle
              value={filters.density}
              onChange={(density) => updateFilters({ density })}
            />
          </div>
        </div>
      </header>

      <div className="td-box td-box--light td-list-page__body">
        <div className="td-list-page__layout">
          <div className="td-list-page__rail">
            <FacetPanel
              filters={filters}
              onChange={updateFilters}
              versions={allVersions}
              counts={counts}
              isOpen={drawerOpen}
              onClose={() => setDrawerOpen(false)}
            />
          </div>

          <div className="td-list-page__main">
            {redirectedFrom && latest && dismissedFor !== redirectedFrom && (
              <div className="td-list-page__notice" role="status">
                <p>{t("listV1.invalidVersion", { version: redirectedFrom, latest })}</p>
                <button
                  type="button"
                  className="td-list-page__dismiss"
                  onClick={dismissNotice}
                  aria-label={t("listV1.dismiss")}
                >
                  <X className="h-4 w-4" aria-hidden focusable="false" />
                </button>
              </div>
            )}

            <ActiveFilterChips filters={filters} onChange={updateFilters} />

            {error && (
              <div role="alert" className="td-empty">
                <p className="td-empty__title">{t("listV1.errorTitle")}</p>
                <p className="td-empty__lead">{t("listV1.errorDescription")}</p>
              </div>
            )}

            {!error && loading && (
              <div className="td-list-loading" role="status" aria-live="polite">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                <span>{t("listV1.loading")}</span>
              </div>
            )}

            {!error && !loading && filteredRows.length === 0 && (
              <EmptyState
                hasActiveFilters={
                  filters.types.length +
                    filters.signals.length +
                    filters.stabilities.length +
                    filters.distributions.length >
                    0 || filters.q.trim().length > 0
                }
                onClearAll={() =>
                  updateFilters({
                    q: "",
                    types: [],
                    signals: [],
                    stabilities: [],
                    distributions: [],
                    page: 1,
                  })
                }
              />
            )}

            {!error && !loading && filteredRows.length > 0 && (
              <>
                {filters.density === "cards" && <CardView rows={pagedRows} />}
                {filters.density === "compact" && <CompactList rows={pagedRows} />}
                {filters.density === "table" && <TableView rows={pagedRows} />}
                <Pagination
                  page={safePage}
                  totalPages={totalPages}
                  onChange={(page) => updateFilters({ page })}
                />
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
