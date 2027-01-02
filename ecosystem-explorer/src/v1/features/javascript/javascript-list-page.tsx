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

import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Seo } from "@/components/seo/seo";
import { useJavascriptIndex } from "@/hooks/use-javascript-data";
import {
  JavascriptActiveFilterChips,
  JavascriptCardView,
  JavascriptCompactList,
  JavascriptFacetDrawerToggle,
  JavascriptFacetPanel,
  JavascriptSortDropdown,
  JavascriptTableView,
} from "@/v1/components/javascript/javascript-views";
import { SubNav } from "@/v1/components/layout/sub-nav";
import { DensityToggle, Pagination } from "@/v1/components/list/controls";
import {
  DEFAULT_JS_FILTERS,
  activeJavascriptFilterCount,
  computeJavascriptFacetCounts,
  filterJavascriptPackages,
  parseJavascriptFilters,
  serializeJavascriptFilters,
  sortJavascriptPackages,
  type JavascriptListFilters,
} from "@/v1/lib/javascript-filters";

const PAGE_SIZE = 60;
const DENSITY_STORAGE_KEY = "explorer:listDensity";

export function JavascriptListPageV1() {
  const { t } = useTranslation("javascript");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const filters = useMemo(() => parseJavascriptFilters(searchParams), [searchParams]);
  const [pending, setPending] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [searchResetNonce, setSearchResetNonce] = useState(0);

  function updateFilters(patch: Partial<JavascriptListFilters>, replace = false) {
    if (patch.q === "") {
      setSearchResetNonce((n) => n + 1);
    }
    const next: JavascriptListFilters = { ...filters, ...patch };
    const preserveExplicitDensity = patch.density !== undefined || searchParams.has("density");
    const qs = serializeJavascriptFilters(next, { preserveExplicitDensity }).toString();
    void navigate(
      { pathname: "/javascript/instrumentation", search: qs ? `?${qs}` : "" },
      { replace }
    );
    if (patch.density) {
      try {
        window.localStorage.setItem(DENSITY_STORAGE_KEY, patch.density);
      } catch {
        /* ignore */
      }
    }
  }

  useEffect(() => {
    if (searchParams.has("density")) return;
    try {
      const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY);
      if (saved === "cards" || saved === "compact" || saved === "table") {
        if (saved !== DEFAULT_JS_FILTERS.density) {
          // Navigate directly rather than via updateFilters, which can set state.
          const qs = serializeJavascriptFilters(
            { ...filters, density: saved },
            { preserveExplicitDensity: true }
          ).toString();
          void navigate(
            { pathname: "/javascript/instrumentation", search: qs ? `?${qs}` : "" },
            { replace: true }
          );
        }
      }
    } catch {
      /* ignore */
    }
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: indexData, loading, error } = useJavascriptIndex();

  useEffect(() => {
    if (error) {
      console.error("Failed to load JavaScript instrumentations:", error);
    }
  }, [error]);

  const allPackages = useMemo(() => indexData?.packages ?? [], [indexData]);
  const filteredPackages = useMemo(
    () => sortJavascriptPackages(filterJavascriptPackages(allPackages, filters), filters.sort),
    [allPackages, filters]
  );
  const totalPages = Math.max(1, Math.ceil(filteredPackages.length / PAGE_SIZE));
  const safePage = Math.min(filters.page, totalPages);
  const pagedPackages = filteredPackages.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const counts = useMemo(
    () => computeJavascriptFacetCounts(allPackages, filters),
    [allPackages, filters]
  );
  const hasActiveFilters = activeJavascriptFilterCount(filters) > 0;

  return (
    <div className="td-list-page">
      <Seo title={t("list.seo.title")} description={t("list.seo.description")} />
      <SubNav
        crumbs={[
          { label: t("list.crumbs.explorer"), href: "/" },
          { label: t("list.crumbs.javascript") },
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
                : t("list.count", {
                    shown: pagedPackages.length,
                    filtered: filteredPackages.length,
                    total: allPackages.length,
                  })}
            </p>
          </div>
          <div className="td-list-page__controls">
            <JavascriptFacetDrawerToggle filters={filters} onClick={() => setDrawerOpen(true)} />
            <JavascriptSortDropdown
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
            <JavascriptFacetPanel
              filters={filters}
              onChange={updateFilters}
              counts={counts}
              searchResetNonce={searchResetNonce}
              onPendingChange={setPending}
              isOpen={drawerOpen}
              onClose={() => setDrawerOpen(false)}
            />
          </div>

          <div className="td-list-page__main">
            <JavascriptActiveFilterChips filters={filters} onChange={updateFilters} />

            {error && (
              <div role="alert" className="td-empty">
                <p className="td-empty__title">{t("list.errorTitle")}</p>
                <p className="td-empty__lead">{t("list.errorDescription")}</p>
              </div>
            )}

            {!error && loading && (
              <div className="td-list-loading" role="status" aria-live="polite">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                <span>{t("list.loading")}</span>
              </div>
            )}

            {!error && !loading && filteredPackages.length === 0 && (
              <div className="td-empty" role="status" aria-live="polite">
                <p className="td-empty__title">{t("list.emptyState.title")}</p>
                <p className="td-empty__lead">
                  {hasActiveFilters
                    ? t("list.emptyState.leadFiltered")
                    : t("list.emptyState.leadUnfiltered")}
                </p>
                {hasActiveFilters && (
                  <button
                    type="button"
                    className="td-btn td-btn--outline-regular"
                    onClick={() => updateFilters({ q: "", platforms: [], bundles: [], page: 1 })}
                  >
                    {t("list.emptyState.clearAll")}
                  </button>
                )}
              </div>
            )}

            {!error && !loading && filteredPackages.length > 0 && (
              <>
                {filters.density === "compact" && (
                  <JavascriptCompactList
                    packages={pagedPackages}
                    pending={pending}
                    query={filters.q}
                  />
                )}
                {filters.density === "cards" && (
                  <JavascriptCardView
                    packages={pagedPackages}
                    pending={pending}
                    query={filters.q}
                  />
                )}
                {filters.density === "table" && (
                  <JavascriptTableView
                    packages={pagedPackages}
                    pending={pending}
                    query={filters.q}
                  />
                )}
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
