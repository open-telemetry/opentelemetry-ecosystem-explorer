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
 * SearchPageV1 — every match for a GlobalSearch query, at `/search?q=…`.
 *
 * Runs the same engine and ranking as the home-page dropdown through
 * `useSearch`, and renders rows with the shared `<SearchResultRow>`. The query,
 * ecosystem filter and page live in the URL (`search-page-params.ts`).
 *
 * Metadata comes from `<Seo>` props rather than `STATIC_ROUTE_META`: the route
 * exists only in V1, and every `STATIC_ROUTE_META` entry is also published in
 * the sitemap, `llms.txt` and `routes.json` of the legacy production build.
 */

import { Loader2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { pendingLinkProps } from "@/v1/lib/pending-link";
import { Seo } from "@/components/seo/seo";
import { SubNav } from "@/v1/components/layout/sub-nav";
import { Pagination } from "@/v1/components/list/controls";
import { SearchFacet } from "@/v1/components/list/facets";
import { SearchResultRow } from "@/v1/components/search/search-result-row";
import { useSearch } from "@/v1/hooks/use-search";
import {
  SEARCH_ECOSYSTEMS,
  SEARCH_PAGE_SIZE,
  type SearchPageParams,
  countByEcosystem,
  parseSearchPageParams,
  serializeSearchPageParams,
} from "@/v1/lib/search-page-params";
import { searchResultHoverTitle } from "@/v1/lib/search-result-description";

export function SearchPageV1() {
  const { t } = useTranslation("home");
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => parseSearchPageParams(searchParams), [searchParams]);
  const query = params.q.trim();
  // What the search field holds while an edit has not reached the URL yet.
  const [input, setInput] = useState({ pending: false, hasText: false });
  const onPendingChange = useCallback(
    (pending: boolean, hasText: boolean) => setInput({ pending, hasText }),
    []
  );
  // Whether this visit has had a query, so clearing it is announced but an empty first load isn't.
  const [hadQuery, setHadQuery] = useState(false);
  if (query && !hadQuery) setHadQuery(true);
  const { data, loading: searching, error } = useSearch(query);
  const loading = input.pending || searching;

  const results = useMemo(() => data ?? [], [data]);
  const counts = useMemo(() => countByEcosystem(results), [results]);
  const filtered = useMemo(
    () => (params.ecosystem ? results.filter((r) => r.ecosystem === params.ecosystem) : results),
    [results, params.ecosystem]
  );
  const totalPages = Math.max(1, Math.ceil(filtered.length / SEARCH_PAGE_SIZE));
  const page = Math.min(params.page, totalPages);
  const pageResults = filtered.slice((page - 1) * SEARCH_PAGE_SIZE, page * SEARCH_PAGE_SIZE);
  const hasResults = results.length > 0;

  const countText = params.ecosystem
    ? t("searchPage.countFiltered", { count: filtered.length, total: results.length })
    : t("searchPage.count", { count: results.length });
  const noMatchesTitle = t("searchPage.noMatches.title", { query });
  const noMatchesLead = params.ecosystem
    ? t("searchPage.noMatches.leadFiltered")
    : t("searchPage.noMatches.lead");
  // Text for the status element below. Loading comes first, so two searches in a row with the
  // same outcome still change the text and are both announced.
  function getStatusMessage() {
    if (input.pending) return input.hasText ? t("homeV1.search.searching") : "";
    if (!query) {
      return hadQuery ? `${t("searchPage.prompt.title")}. ${t("searchPage.prompt.lead")}` : "";
    }
    if (searching) return t("homeV1.search.searching");
    if (error) return `${t("searchPage.error.title")}. ${t("homeV1.search.error")}`;
    return filtered.length === 0 ? `${noMatchesTitle}. ${noMatchesLead}` : countText;
  }

  function update(patch: Partial<SearchPageParams>, replace = false) {
    setSearchParams(serializeSearchPageParams({ ...params, page: 1, ...patch }), { replace });
  }

  const ecosystems = SEARCH_ECOSYSTEMS.filter((e) => counts[e] > 0 || e === params.ecosystem);

  return (
    <div className="td-list-page td-search-page">
      <Seo title={t("searchPage.seo.title")} description={t("searchPage.seo.description")} />
      <SubNav
        crumbs={[
          { label: t("searchPage.breadcrumb.explorer"), href: "/" },
          { label: t("searchPage.breadcrumb.search") },
        ]}
      />

      {/* Always mounted: screen readers often skip a live region inserted with its text. */}
      <p role="status" aria-live="polite" className="sr-only">
        {getStatusMessage()}
      </p>

      <header className="td-list-page__header td-box td-box--light">
        <div className="td-box__container">
          <div className="td-list-page__heading">
            <h1 className="td-list-page__title">
              {query ? t("searchPage.titleWithQuery", { query }) : t("searchPage.title")}
            </h1>
            {/* Hidden while loading: `results` still holds the previous query's matches. */}
            {query && !error && !loading && hasResults && (
              <p className="td-list-page__count">{countText}</p>
            )}
          </div>
          <SearchFacet
            title={t("searchPage.inputLabel")}
            placeholder={t("searchPage.placeholder")}
            value={params.q}
            onPendingChange={onPendingChange}
            onChange={(q) => update({ q }, true)}
          />
          {query && hasResults && (
            <div
              className="td-density td-search-page__ecosystems"
              role="group"
              aria-label={t("searchPage.ecosystemFilterAriaLabel")}
            >
              <button
                type="button"
                className={`td-density__btn ${params.ecosystem ? "" : "td-density__btn--active"}`}
                aria-pressed={!params.ecosystem}
                onClick={() => update({ ecosystem: null })}
              >
                {t("searchPage.ecosystems.all")}{" "}
                <span className="td-search-page__ecosystem-count">{results.length}</span>
              </button>
              {ecosystems.map((ecosystem) => (
                <button
                  key={ecosystem}
                  type="button"
                  className={`td-density__btn ${params.ecosystem === ecosystem ? "td-density__btn--active" : ""}`}
                  aria-pressed={params.ecosystem === ecosystem}
                  onClick={() => update({ ecosystem })}
                >
                  {t(`searchPage.ecosystems.${ecosystem}`, { defaultValue: ecosystem })}{" "}
                  <span className="td-search-page__ecosystem-count">{counts[ecosystem]}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </header>

      <div className="td-box td-box--light td-list-page__body">
        <div className="td-box__container">
          {!query ? (
            <div className="td-empty">
              <p className="td-empty__title">{t("searchPage.prompt.title")}</p>
              <p className="td-empty__lead">{t("searchPage.prompt.lead")}</p>
            </div>
          ) : error ? (
            <div className="td-empty">
              <p className="td-empty__title">{t("searchPage.error.title")}</p>
              <p className="td-empty__lead">{t("homeV1.search.error")}</p>
            </div>
          ) : loading && filtered.length === 0 ? (
            <div className="td-list-loading">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
              <span>{t("homeV1.search.searching")}</span>
            </div>
          ) : filtered.length === 0 ? (
            <div className="td-empty">
              <p className="td-empty__title">{noMatchesTitle}</p>
              <p className="td-empty__lead">{noMatchesLead}</p>
              {params.ecosystem && (
                <button
                  type="button"
                  className="td-btn td-btn--outline-regular"
                  onClick={() => update({ ecosystem: null })}
                >
                  {t("searchPage.noMatches.showAll")}
                </button>
              )}
            </div>
          ) : (
            <>
              <ul
                className={`td-search-page__results${loading ? " td-search-page__results--stale" : ""}`}
                aria-label={t("homeV1.search.resultsAriaLabel")}
                aria-busy={loading}
              >
                {pageResults.map((result) => (
                  <li key={`${result.type}:${result.path}`}>
                    {/* While loading, these rows belong to the previous query: dimming them is
                        not enough, so block activation the way GlobalSearch does (#1587). Plain
                        and modifier clicks (and Enter, which fires click) go through onClick;
                        middle-click goes through onAuxClick. */}
                    <Link
                      to={result.path}
                      className="td-search__result-item"
                      title={searchResultHoverTitle(result, t)}
                      {...pendingLinkProps(loading)}
                    >
                      <SearchResultRow result={result} />
                    </Link>
                  </li>
                ))}
              </ul>
              {/* `totalPages` still counts the previous query's matches while loading, and
                  `Pagination` has no disabled state: guard `onChange` and make the control
                  inert, so Next cannot skip the first page of the new query's results. */}
              <div
                className={`td-search-page__pagination${loading ? " td-search-page__pagination--stale" : ""}`}
                inert={loading}
              >
                <Pagination
                  page={page}
                  totalPages={totalPages}
                  onChange={(next) => {
                    if (loading) return;
                    update({ page: next });
                    window.scrollTo({ top: 0 });
                  }}
                />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
