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

import { Filter, Loader2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Seo } from "@/components/seo/seo";
import { useRubyIndex } from "@/hooks/use-ruby-data";
import {
  COMPONENT_TYPES,
  DENSITIES,
  RUBY_LIST_PATH,
  countTypes,
  filterGems,
  parseFilters,
  serializeFilters,
  type DensityMode,
  type RubyFilters,
} from "@/features/ruby/utils/catalogue";
import { SubNav } from "@/v1/components/layout/sub-nav";
import { DensityToggle } from "@/v1/components/list/controls";
import { FacetPanelShell } from "@/v1/components/list/facet-panel";
import { CheckboxFacet, SearchFacet } from "@/v1/components/list/facets";
import { RubyCardView, RubyCompactList, RubyTableView } from "@/v1/components/ruby/ruby-rows";

// Shared with the other V1 lists, so the choice carries across ecosystems.
const DENSITY_STORAGE_KEY = "explorer:listDensity";
const NO_FILTERS = { q: "", types: [] };
const NO_GEMS: never[] = [];

function readStoredDensity(): DensityMode | undefined {
  try {
    const saved = window.localStorage.getItem(DENSITY_STORAGE_KEY);
    return DENSITIES.find((mode) => mode === saved);
  } catch {
    return undefined;
  }
}

export function RubyListPageV1() {
  const { t } = useTranslation("ruby");
  const { t: tl } = useTranslation("list");
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [storedDensity, setStoredDensity] = useState(readStoredDensity);
  const { data: index, error } = useRubyIndex();

  const density = searchParams.has("density")
    ? filters.density
    : (storedDensity ?? filters.density);
  const gems = index?.packages ?? NO_GEMS;
  const visible = useMemo(() => filterGems(gems, filters), [gems, filters]);
  const counts = useMemo(() => countTypes(gems), [gems]);
  const activeCount = filters.types.length + (filters.q ? 1 : 0);

  function updateFilters(patch: Partial<RubyFilters>) {
    const search = serializeFilters({ ...filters, density, ...patch }).toString();
    void navigate({ pathname: RUBY_LIST_PATH, search });
  }

  function changeDensity(next: DensityMode) {
    setStoredDensity(next);
    try {
      window.localStorage.setItem(DENSITY_STORAGE_KEY, next);
    } catch {
      /* storage is optional */
    }
    updateFilters({ density: next });
  }

  const chips = [
    ...(filters.q
      ? [
          {
            key: "q",
            label: tl("chips.search", { value: filters.q }),
            onRemove: () => updateFilters({ q: "" }),
          },
        ]
      : []),
    ...filters.types.map((type) => ({
      key: type,
      label: `${t("types.label")}: ${t(`types.${type}`)}`,
      onRemove: () => updateFilters({ types: filters.types.filter((v) => v !== type) }),
    })),
  ];

  return (
    <div className="td-list-page">
      <Seo />
      <SubNav
        crumbs={[
          { label: t("breadcrumb.explorer"), href: "/" },
          { label: t("breadcrumb.ruby") },
          { label: t("breadcrumb.components") },
        ]}
      />

      <header className="td-list-page__header td-box td-box--light">
        <div className="td-box__container">
          <div className="td-list-page__heading">
            <h1 className="td-list-page__title">
              <span className="td-cover-block__title-accent">{t("list.titleAccent")}</span>{" "}
              {t("list.titleRest")}
            </h1>
            <p className="td-list-page__count" aria-live="polite">
              {index
                ? t("list.count", { shown: visible.length, total: gems.length })
                : !error && t("list.loading")}
            </p>
          </div>
          <div className="td-list-page__controls">
            <button
              type="button"
              className="td-facet-toggle"
              onClick={() => setDrawerOpen(true)}
              aria-label={
                activeCount === 0
                  ? tl("facetToggle.openAriaLabel")
                  : tl("facetToggle.openWithCountAriaLabel", { count: activeCount })
              }
            >
              <Filter className="h-4 w-4" aria-hidden focusable="false" />
              <span>{tl("facetToggle.label")}</span>
              {activeCount > 0 && <span className="td-facet-toggle__badge">{activeCount}</span>}
            </button>
            <DensityToggle value={density} onChange={changeDensity} />
          </div>
        </div>
      </header>

      <div className="td-box td-box--light td-list-page__body">
        <div className="td-list-page__layout">
          <div className="td-list-page__rail">
            <FacetPanelShell isOpen={drawerOpen} onClose={() => setDrawerOpen(false)}>
              <SearchFacet
                title={t("list.filters.searchLabel")}
                placeholder={t("list.filters.searchPlaceholder")}
                value={filters.q}
                onChange={(q) => updateFilters({ q })}
              />
              <CheckboxFacet
                title={t("types.label")}
                telemetryKey="type"
                options={COMPONENT_TYPES.filter(
                  (type) => counts[type] > 0 || filters.types.includes(type)
                ).map((type) => ({ value: type, label: t(`types.${type}`), count: counts[type] }))}
                selected={filters.types}
                onChange={(types) => updateFilters({ types })}
              />
            </FacetPanelShell>
          </div>

          <div className="td-list-page__main">
            {chips.length > 0 && (
              <div className="td-chips" aria-label={tl("chips.ariaLabel")}>
                {chips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="td-chip"
                    onClick={chip.onRemove}
                    aria-label={tl("chips.removeAriaLabel", { label: chip.label })}
                  >
                    <span>{chip.label}</span>
                    <X className="td-chip__x" aria-hidden focusable="false" />
                  </button>
                ))}
                <button
                  type="button"
                  className="td-chip td-chip--clear"
                  onClick={() => updateFilters(NO_FILTERS)}
                >
                  {tl("chips.clearAll")}
                </button>
              </div>
            )}

            {error ? (
              <div role="alert" className="td-empty">
                <p className="td-empty__title">{t("list.error.title")}</p>
                <p className="td-empty__lead">{t("list.error.description")}</p>
              </div>
            ) : !index ? (
              <div className="td-list-loading" role="status">
                <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
                <span>{t("list.loading")}</span>
              </div>
            ) : visible.length === 0 ? (
              <div className="td-empty" role="status">
                <p className="td-empty__title">{t("list.empty.title")}</p>
                <p className="td-empty__lead">{t("list.empty.lead")}</p>
              </div>
            ) : (
              <>
                {density === "cards" && <RubyCardView gems={visible} />}
                {density === "compact" && <RubyCompactList gems={visible} />}
                {density === "table" && <RubyTableView gems={visible} />}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
