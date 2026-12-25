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
 * JavaInstrumentationListPageV1 — the V1 Java Agent instrumentation list.
 *
 * `version`, `redirectedFrom`, `search`, `telemetry`, `type`, `semantic` and `features` keep the
 * legacy page's names and matching rules, so a shared link lands on the same results in either
 * app. V1 adds `density` and `page`.
 */

import { Filter, Loader2, X } from "lucide-react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useSearchParams } from "react-router-dom";
import { Seo } from "@/components/seo/seo";
import {
  getFeatureInfo,
  getInstrumentationDisplayName,
  getSemanticConventionInfo,
} from "@/features/java-agent/utils/format";
import { groupInstrumentationsByDisplayName } from "@/features/java-agent/utils/group-instrumentations";
import { useInstrumentations, useVersions } from "@/hooks/use-javaagent-data";
import type { InstrumentationListEntry } from "@/types/javaagent";
import { JavaInstrumentationView } from "@/v1/components/java-agent/java-instrumentation-views";
import { SubNav } from "@/v1/components/layout/sub-nav";
import { DensityToggle, Pagination } from "@/v1/components/list/controls";
import { FacetPanelShell } from "@/v1/components/list/facet-panel";
import { CheckboxFacet, SearchFacet } from "@/v1/components/list/facets";
import { DENSITIES, parsePage, type DensityMode } from "@/v1/lib/list-filters";

const PAGE_SIZE = 60;
const DENSITY_STORAGE_KEY = "explorer:listDensity";
const SIGNALS = ["spans", "metrics", "events"];
const TARGETS = ["javaagent", "library"];

type FacetKey = "telemetry" | "type" | "semantic" | "features";
type FacetSelection = Record<FacetKey, string[]>;

function parseSelection(params: URLSearchParams): FacetSelection {
  const list = (key: FacetKey) => [...new Set((params.get(key) ?? "").split(",").filter(Boolean))];
  return {
    telemetry: list("telemetry").filter((v) => SIGNALS.includes(v)),
    type: list("type").filter((v) => TARGETS.includes(v)),
    semantic: list("semantic"),
    features: list("features"),
  };
}

function matchesSearch(instr: InstrumentationListEntry, search: string): boolean {
  const query = search.toLowerCase();
  return [getInstrumentationDisplayName(instr), instr.name, instr.description ?? ""].some((text) =>
    text.toLowerCase().includes(query)
  );
}

/** Telemetry and type must all be present; one matching convention or feature is enough. */
function matchesFacets(instr: InstrumentationListEntry, selection: FacetSelection): boolean {
  const has: Record<string, boolean | undefined> = {
    spans: instr.has_spans,
    metrics: instr.has_metrics,
    events: instr.has_events,
    javaagent: instr.has_javaagent,
    library: instr.has_standalone_library,
  };
  const hasAny = (picked: string[], values: string[] = []) =>
    picked.length === 0 || picked.some((v) => values.includes(v));
  return (
    [...selection.telemetry, ...selection.type].every((v) => has[v]) &&
    hasAny(selection.semantic, instr.semantic_conventions) &&
    hasAny(selection.features, instr.features)
  );
}

function readSavedDensity(): DensityMode | undefined {
  try {
    const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return DENSITIES.find((d) => d === saved);
  } catch {
    return undefined;
  }
}

export function JavaInstrumentationListPageV1() {
  const { t } = useTranslation(["java-agent", "list"]);
  const [searchParams, setSearchParams] = useSearchParams();
  const [savedDensity] = useState(readSavedDensity);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchResetNonce, setSearchResetNonce] = useState(0);
  const [noticeDismissed, setNoticeDismissed] = useState(false);

  const { data: versionsIndex, error: versionsError } = useVersions();
  const versions = versionsIndex?.versions ?? [];
  const latest = versions.find((v) => v.is_latest)?.version;
  const requested = searchParams.get("version");
  const pinned = versions.find((v) => v.version === requested)?.version;
  // Empty until the index confirms the release, so an unknown one is never requested.
  const release = pinned ?? latest ?? "";
  const { data: instrumentations, error: listError } = useInstrumentations(release);
  const error = versionsError ?? listError;
  const loading = !error && !instrumentations;

  const search = searchParams.get("search") ?? "";
  const selection = parseSelection(searchParams);
  const found = (instrumentations ?? []).filter((instr) => matchesSearch(instr, search));

  let redirect: string | undefined;
  if (latest && requested !== null && !pinned) {
    const next = new URLSearchParams(searchParams);
    next.delete("version");
    if (requested && requested !== "latest") next.set("redirectedFrom", requested);
    redirect = next.toString();
  }

  /** Sets each parameter, or removes it when its value is empty. */
  function updateParams(patch: Record<string, string>, options?: { replace?: boolean }) {
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, options);
  }

  function changeSelection(key: FacetKey, values: string[]) {
    updateParams({ [key]: values.join(","), page: "" });
  }

  function changeDensity(next: DensityMode) {
    updateParams({ density: next });
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      /* ignore */
    }
  }

  function clearFilters() {
    // Remounts the search box, which also cancels an edit that is still pending.
    setSearchResetNonce((n) => n + 1);
    updateParams({ search: "", telemetry: "", type: "", semantic: "", features: "", page: "" });
  }

  const valuesIn = (field: "semantic_conventions" | "features") =>
    [...new Set((instrumentations ?? []).flatMap((instr) => instr[field] ?? []))].sort();
  const facets: {
    key: FacetKey;
    title: string;
    values: string[];
    label: (v: string) => string;
    hint?: (v: string) => string;
  }[] = [
    {
      key: "telemetry",
      title: t("filter.telemetry.label"),
      values: SIGNALS,
      label: (v) => t(`filter.${v}`),
    },
    {
      key: "type",
      title: t("filter.type.label"),
      values: TARGETS,
      label: (v) => t(v === "javaagent" ? "filter.javaAgent" : "filter.standalone"),
      hint: (v) => t(`badges.${v === "javaagent" ? "agent" : "library"}.tooltip`),
    },
    {
      key: "semantic",
      title: t("filter.semanticConventions.label"),
      values: valuesIn("semantic_conventions"),
      label: (v) => getSemanticConventionInfo(v)?.label ?? v,
    },
    {
      key: "features",
      title: t("filter.features.label"),
      values: valuesIn("features"),
      label: (v) => getFeatureInfo(v)?.label ?? v,
    },
  ];

  /** How many entries picking `value` leaves, given the search and the other facets. */
  function countWith(key: FacetKey, value: string): number {
    const matchesAll = key === "telemetry" || key === "type";
    const next = { ...selection, [key]: matchesAll ? [...selection[key], value] : [value] };
    return found.filter((instr) => matchesFacets(instr, next)).length;
  }

  const chips = facets.flatMap(({ key, title, label }) =>
    selection[key].map((value) => ({
      key: `${key}:${value}`,
      label: `${title}: ${label(value)}`,
      onRemove: () =>
        changeSelection(
          key,
          selection[key].filter((v) => v !== value)
        ),
    }))
  );
  if (search) {
    chips.unshift({
      key: "search",
      label: t("chips.search", { ns: "list", value: search }),
      onRemove: () => updateParams({ search: "", page: "" }),
    });
  }

  const filtered = found.filter((instr) => matchesFacets(instr, selection));
  const groups = [
    ...groupInstrumentationsByDisplayName(filtered.filter((instr) => !instr._is_custom)),
    ...groupInstrumentationsByDisplayName(filtered.filter((instr) => instr._is_custom)),
  ];
  const totalPages = Math.max(1, Math.ceil(groups.length / PAGE_SIZE));
  const page = Math.min(parsePage(searchParams.get("page")), totalPages);
  const pageGroups = groups.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const libraryGroups = pageGroups.filter((group) => !group.instrumentations[0]._is_custom);
  const customGroups = pageGroups.filter((group) => group.instrumentations[0]._is_custom);

  const redirectedFrom = searchParams.get("redirectedFrom");
  const density =
    DENSITIES.find((d) => d === searchParams.get("density")) ?? savedDensity ?? "compact";
  const viewProps = {
    density,
    version: pinned,
    picked: [...selection.semantic, ...selection.features],
  };

  return (
    <div className="td-list-page td-java-list">
      {/* Beside the page, not instead of it, so a search being typed keeps its focus. */}
      {redirect !== undefined && <Navigate to={{ search: redirect }} replace />}
      <Seo />
      <SubNav
        crumbs={[
          { label: t("list.crumbs.explorer"), href: "/" },
          { label: t("list.crumbs.javaAgent"), href: "/java-agent" },
          { label: t("list.crumbs.instrumentations") },
        ]}
      />

      <header className="td-list-page__header td-box td-box--light">
        <div className="td-box__container">
          <div className="td-list-page__heading">
            <h1 className="td-list-page__title">
              <span className="td-cover-block__title-accent">{t("list.titlePrefix")}</span>{" "}
              {t("list.titleSuffix")}
            </h1>
            <p className="td-list-page__count" aria-live="polite">
              {loading
                ? t("list.loading")
                : !error &&
                  t("list.count", {
                    shown: pageGroups.flatMap((group) => group.instrumentations).length,
                    filtered: filtered.length,
                    total: instrumentations?.length,
                  })}
            </p>
          </div>
          <div className="td-list-page__controls">
            <button
              type="button"
              className="td-facet-toggle"
              onClick={() => setDrawerOpen(true)}
              aria-label={
                chips.length === 0
                  ? t("facetToggle.openAriaLabel", { ns: "list" })
                  : t("facetToggle.openWithCountAriaLabel", { ns: "list", count: chips.length })
              }
            >
              <Filter className="h-4 w-4" aria-hidden focusable="false" />
              <span>{t("facetToggle.label", { ns: "list" })}</span>{" "}
              {chips.length > 0 && <span className="td-facet-toggle__badge">{chips.length}</span>}
            </button>
            <label className="td-sort">
              <span className="td-sort__label">{t("versionSelector.label")}</span>
              <select
                className="td-sort__select"
                value={release}
                disabled={!versionsIndex}
                onChange={(e) =>
                  updateParams({
                    version: e.target.value === latest ? "" : e.target.value,
                    redirectedFrom: "",
                    page: "",
                  })
                }
              >
                {versions.map(({ version, is_latest }) => (
                  <option key={version} value={version}>
                    {is_latest ? `${version} ${t("releaseComparison.latest")}` : version}
                  </option>
                ))}
              </select>
            </label>
            <DensityToggle value={density} onChange={changeDensity} />
          </div>
        </div>
      </header>

      <div className="td-box td-box--light td-list-page__body">
        <div className="td-list-page__layout">
          <div className="td-list-page__rail">
            <FacetPanelShell isOpen={drawerOpen} onClose={() => setDrawerOpen(false)}>
              <SearchFacet
                key={searchResetNonce}
                title={t("filter.search.label")}
                placeholder={t("filter.search.placeholder")}
                value={search}
                onChange={(next) => updateParams({ search: next, page: "" }, { replace: true })}
              />
              {facets
                .filter(({ values }) => values.length > 0)
                .map(({ key, title, values, label, hint }) => (
                  <CheckboxFacet
                    key={key}
                    title={title}
                    telemetryKey={key}
                    options={values.map((value) => ({
                      value,
                      label: label(value),
                      count: countWith(key, value),
                      hint: hint?.(value),
                    }))}
                    selected={selection[key]}
                    onChange={(next) => changeSelection(key, next)}
                  />
                ))}
            </FacetPanelShell>
          </div>

          <div className="td-list-page__main">
            {redirectedFrom && latest && !noticeDismissed && (
              <div className="td-java-list__notice" role="status">
                <p>{t("list.invalidVersion", { version: redirectedFrom, latest })}</p>
                <button
                  type="button"
                  className="td-java-list__dismiss"
                  onClick={() => {
                    setNoticeDismissed(true);
                    updateParams({ redirectedFrom: "" }, { replace: true });
                  }}
                  aria-label={t("list.dismiss")}
                >
                  <X className="h-4 w-4" aria-hidden focusable="false" />
                </button>
              </div>
            )}

            {chips.length > 0 && (
              <div className="td-chips" aria-label={t("chips.ariaLabel", { ns: "list" })}>
                {chips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="td-chip"
                    onClick={chip.onRemove}
                    aria-label={t("chips.removeAriaLabel", { ns: "list", label: chip.label })}
                  >
                    <span>{chip.label}</span>
                    <X className="td-chip__x" aria-hidden focusable="false" />
                  </button>
                ))}
                <button type="button" className="td-chip td-chip--clear" onClick={clearFilters}>
                  {t("chips.clearAll", { ns: "list" })}
                </button>
              </div>
            )}

            {error && (
              <div role="alert" className="td-empty">
                <p className="td-empty__title">{t("list.error.title")}</p>
                {error.message && <p className="td-empty__lead">{error.message}</p>}
                <p className="td-empty__lead">{t("list.error.description")}</p>
              </div>
            )}

            {loading && (
              <div className="td-list-loading" role="status" aria-live="polite">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                <span>{t("list.loading")}</span>
              </div>
            )}

            {!error && !loading && filtered.length === 0 && (
              <div className="td-empty" role="status" aria-live="polite">
                <p className="td-empty__title">{t("list.results.empty")}</p>
                <p className="td-empty__lead">{t("list.results.emptySuggestion")}</p>
                {chips.length > 0 && (
                  <button
                    type="button"
                    className="td-btn td-btn--outline-regular"
                    onClick={clearFilters}
                  >
                    {t("emptyState.clearAll", { ns: "list" })}
                  </button>
                )}
              </div>
            )}

            {!error && libraryGroups.length > 0 && (
              <JavaInstrumentationView groups={libraryGroups} {...viewProps} />
            )}
            {!error && customGroups.length > 0 && (
              <section className="td-java-list__custom" aria-labelledby="custom-instrumentations">
                <h2 id="custom-instrumentations">{t("list.customSection.title")}</h2>
                <p>{t("list.customSection.description")}</p>
                <JavaInstrumentationView groups={customGroups} {...viewProps} />
              </section>
            )}
            {!error && (
              <Pagination
                page={page}
                totalPages={totalPages}
                onChange={(next) => updateParams({ page: next > 1 ? String(next) : "" })}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
