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

import { Filter, Search, X } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { pendingLinkProps } from "@/v1/lib/pending-link";
import { Link, useLocation } from "react-router-dom";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import { javascriptDetailPath } from "@/lib/seo/derive";
import type { JavascriptIndexPackage, JavascriptRelatedPackage } from "@/types/javascript";
import { FacetPanelShell } from "@/v1/components/list/facet-panel";
import { CheckboxFacet, type FacetOption } from "@/v1/components/list/facets";
import {
  JS_BUNDLES,
  JS_PLATFORMS,
  JS_SORTS,
  activeJavascriptFilterCount,
  matchedModuleNames,
  packageDisplayTitle,
  safeHttpUrl,
  type JavascriptBundleFacet,
  type JavascriptFacetCounts,
  type JavascriptListFilters,
  type JavascriptPlatformFacet,
  type JavascriptSortMode,
} from "@/v1/lib/javascript-filters";
import { listReturnState } from "@/v1/lib/javascript-detail";

export interface JavascriptFacetPanelProps {
  filters: JavascriptListFilters;
  onChange: (next: Partial<JavascriptListFilters>) => void;
  /** Search box edits, which fire on every typing pause. */
  onSearchChange: (next: Partial<JavascriptListFilters>) => void;
  counts: JavascriptFacetCounts;
  searchResetNonce?: number;
  onPendingChange?: (pending: boolean) => void;
  isOpen?: boolean;
  onClose?: () => void;
}

export function JavascriptFacetPanel({
  filters,
  onChange,
  onSearchChange,
  counts,
  searchResetNonce = 0,
  onPendingChange,
  isOpen = false,
  onClose,
}: JavascriptFacetPanelProps) {
  const { t } = useTranslation(["javascript", "list"]);
  const change = (next: Partial<JavascriptListFilters>) => onChange({ ...next, page: 1 });

  const platformOptions: FacetOption<JavascriptPlatformFacet>[] = JS_PLATFORMS.map((value) => ({
    value,
    label: t(`list.facets.platformOptions.${value}`),
    count: counts.platforms[value],
    swatch: "hsl(var(--color-info-hsl))",
  }));

  const bundleOptions: FacetOption<JavascriptBundleFacet>[] = JS_BUNDLES.map((value) => ({
    value,
    label: t(`list.facets.bundleOptions.${value}`),
    count: counts.bundles[value],
  }));

  return (
    <FacetPanelShell isOpen={isOpen} onClose={onClose}>
      <JavascriptSearchFacet
        title={t("list.facets.searchTitle")}
        placeholder={t("list.facets.searchPlaceholder")}
        value={filters.q}
        resetNonce={searchResetNonce}
        onPendingChange={onPendingChange}
        onChange={(q) => onSearchChange({ q, page: 1 })}
      />

      <CheckboxFacet
        title={t("list.facets.platformTitle")}
        options={platformOptions}
        selected={filters.platforms}
        onChange={(platforms) => change({ platforms })}
      />

      <CheckboxFacet
        title={t("list.facets.bundleTitle")}
        options={bundleOptions}
        selected={filters.bundles}
        onChange={(bundles) => change({ bundles })}
      />
    </FacetPanelShell>
  );
}

export interface JavascriptActiveFilterChipsProps {
  filters: JavascriptListFilters;
  onChange: (next: Partial<JavascriptListFilters>) => void;
}

export function JavascriptActiveFilterChips({
  filters,
  onChange,
}: JavascriptActiveFilterChipsProps) {
  const { t } = useTranslation(["javascript", "list"]);
  const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];

  if (filters.q.trim().length > 0) {
    chips.push({
      key: `q:${filters.q}`,
      label: t("chips.search", { ns: "list", value: filters.q }),
      onRemove: () => onChange({ q: "", page: 1 }),
    });
  }

  for (const platform of filters.platforms) {
    chips.push({
      key: `platform:${platform}`,
      label: t("list.chips.platform", { value: t(`list.facets.platformOptions.${platform}`) }),
      onRemove: () =>
        onChange({ platforms: filters.platforms.filter((p) => p !== platform), page: 1 }),
    });
  }

  for (const bundle of filters.bundles) {
    chips.push({
      key: `bundle:${bundle}`,
      label: t("list.chips.bundle", { value: t(`list.facets.bundleOptions.${bundle}`) }),
      onRemove: () => onChange({ bundles: filters.bundles.filter((b) => b !== bundle), page: 1 }),
    });
  }

  if (chips.length === 0) return null;

  return (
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
      <button
        type="button"
        className="td-chip td-chip--clear"
        onClick={() => onChange({ q: "", platforms: [], bundles: [], page: 1 })}
      >
        {t("chips.clearAll", { ns: "list" })}
      </button>
    </div>
  );
}

export interface JavascriptSortDropdownProps {
  value: JavascriptSortMode;
  onChange: (next: JavascriptSortMode) => void;
}

export function JavascriptSortDropdown({ value, onChange }: JavascriptSortDropdownProps) {
  const { t } = useTranslation("javascript");
  return (
    <label className="td-sort">
      <span className="td-sort__label">{t("list.sort.label")}</span>
      <select
        className="td-sort__select"
        value={value}
        onChange={(e) => onChange(e.target.value as JavascriptSortMode)}
      >
        {JS_SORTS.map((mode) => (
          <option key={mode} value={mode}>
            {t(`list.sort.${mode}`)}
          </option>
        ))}
      </select>
    </label>
  );
}

export interface JavascriptFacetDrawerToggleProps {
  filters: JavascriptListFilters;
  onClick: () => void;
}

export function JavascriptFacetDrawerToggle({
  filters,
  onClick,
}: JavascriptFacetDrawerToggleProps) {
  const { t } = useTranslation("list");
  const count = activeJavascriptFilterCount(filters);
  return (
    <button
      type="button"
      className="td-facet-toggle"
      onClick={onClick}
      aria-label={
        count === 0
          ? t("facetToggle.openAriaLabel")
          : t("facetToggle.openWithCountAriaLabel", { count })
      }
    >
      <Filter className="h-4 w-4" aria-hidden focusable="false" />
      <span>{t("facetToggle.label")}</span>{" "}
      {count > 0 && <span className="td-facet-toggle__badge">{count}</span>}
    </button>
  );
}

function PackageTitle({ pkg, pending }: { pkg: JavascriptIndexPackage; pending?: boolean }) {
  const { search } = useLocation();
  return (
    <Link
      to={javascriptDetailPath(pkg)}
      {...pendingLinkProps(pending)}
      // Hands the current filters to the detail page so its breadcrumb returns here.
      state={listReturnState(search)}
      className="td-js-row__link"
    >
      {packageDisplayTitle(pkg)}
    </Link>
  );
}

function JavascriptSearchFacet({
  title,
  placeholder,
  value,
  resetNonce = 0,
  onPendingChange,
  onChange,
  debounceMs = 250,
}: {
  title: string;
  placeholder?: string;
  value: string;
  resetNonce?: number;
  onPendingChange?: (pending: boolean) => void;
  onChange: (next: string) => void;
  debounceMs?: number;
}) {
  const headingId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const timerRef = useRef<number | null>(null);
  const latestValueRef = useRef(value);
  const lastResetRef = useRef(resetNonce);
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Sync external URL clears/changes into the DOM input outside render without
  // wiping trailing spaces while the user pauses between words, and cancel any
  // queued debounce (even when `value` stayed empty across a Clear-all click).
  useEffect(() => {
    latestValueRef.current = value;
    const forceReset = resetNonce !== lastResetRef.current;
    lastResetRef.current = resetNonce;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (inputRef.current && (forceReset || inputRef.current.value.trim() !== value)) {
      inputRef.current.value = value;
    }
    onPendingChange?.(false);
  }, [value, resetNonce, onPendingChange]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  function handleChange(nextRaw: string) {
    onPendingChange?.(nextRaw.trim() !== latestValueRef.current);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      const trimmed = nextRaw.trim();
      if (trimmed !== latestValueRef.current) {
        onChangeRef.current(trimmed);
      }
    }, debounceMs);
  }

  return (
    <div className="td-facet" role="search" aria-labelledby={headingId}>
      <div id={headingId} className="td-facet__title">
        {title}
      </div>
      <div className="td-facet__search">
        <Search className="td-facet__search-icon" aria-hidden focusable="false" />
        <input
          ref={inputRef}
          type="search"
          className="td-facet__search-input"
          placeholder={placeholder}
          defaultValue={value}
          onChange={(e) => handleChange(e.target.value)}
          aria-label={title}
        />
      </div>
    </div>
  );
}

function RelatedNotes({ related }: { related?: JavascriptRelatedPackage[] }) {
  const { t } = useTranslation("javascript");
  if (!related?.length) return null;
  return (
    <>
      {related.map((item) => {
        const href = safeHttpUrl(item.reference_url) ?? safeHttpUrl(item.source_url);
        const label = item.import_path ?? item.npm_package;
        return (
          <p key={`${item.npm_package}:${item.import_path ?? ""}`} className="td-js-row__related">
            <span>{t("list.relatedLabel")} </span>
            {href ? (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="td-js-row__related-link"
              >
                {label}
              </a>
            ) : (
              <code>{label}</code>
            )}
            <span> ({item.note})</span>
          </p>
        );
      })}
    </>
  );
}

function PackageBadges({ pkg }: { pkg: JavascriptIndexPackage }) {
  const { t } = useTranslation("javascript");
  return (
    <>
      {pkg.platform === "browser" && (
        <span className="td-pill td-pill--info">{t("list.badges.browser")}</span>
      )}
      {pkg.in_auto_instrumentations_node && (
        <span className="td-pill td-pill--stable">{t("list.badges.autoNode")}</span>
      )}
      {pkg.module_names && pkg.module_names.length > 0 && (
        <span className="td-pill td-pill--neutral">
          {t("list.badges.modules", { count: pkg.module_names.length })}
        </span>
      )}
    </>
  );
}

export interface JavascriptListViewProps {
  pending?: boolean;
  packages: JavascriptIndexPackage[];
  query: string;
}

export function JavascriptCompactList({ packages, query, pending }: JavascriptListViewProps) {
  const { t } = useTranslation("javascript");
  return (
    <div className="td-list td-list--compact">
      {packages.map((pkg) => {
        const matched = matchedModuleNames(pkg, query);
        const isBrowser = pkg.platform === "browser";
        return (
          <article key={pkg.name} className="td-js-row">
            <span
              aria-hidden
              className={`td-js-row__stripe ${isBrowser ? "td-js-row__stripe--browser" : ""}`}
            />
            <div className="td-js-row__main">
              <div className="td-js-row__title-line">
                <PackageTitle pkg={pkg} pending={pending} />
                <code className="td-js-row__version">
                  {t("list.badges.version", { version: pkg.version })}
                </code>
              </div>
              {pkg.description && (
                <p className="td-js-row__description">{renderWithInlineCode(pkg.description)}</p>
              )}
              {matched.length > 0 && (
                <p className="td-js-row__matched">
                  {t("list.matchedModules", { modules: matched.join(", ") })}
                </p>
              )}
              <RelatedNotes related={pkg.related} />
            </div>
            <div className="td-js-row__badges">
              <PackageBadges pkg={pkg} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function JavascriptCardView({ packages, query, pending }: JavascriptListViewProps) {
  const { t } = useTranslation("javascript");
  return (
    <div className="td-js-cards">
      {packages.map((pkg) => {
        const matched = matchedModuleNames(pkg, query);
        const isBrowser = pkg.platform === "browser";
        return (
          <article key={pkg.name} className="td-js-card">
            <span
              aria-hidden
              className={`td-js-card__stripe ${isBrowser ? "td-js-card__stripe--browser" : ""}`}
            />
            <div className="td-js-card__head">
              <PackageTitle pkg={pkg} pending={pending} />
              <code className="td-js-row__version">
                {t("list.badges.version", { version: pkg.version })}
              </code>
            </div>
            {pkg.description && (
              <p className="td-js-row__description">{renderWithInlineCode(pkg.description)}</p>
            )}
            {matched.length > 0 && (
              <p className="td-js-row__matched">
                {t("list.matchedModules", { modules: matched.join(", ") })}
              </p>
            )}
            <RelatedNotes related={pkg.related} />
            <div className="td-js-card__meta">
              <PackageBadges pkg={pkg} />
            </div>
          </article>
        );
      })}
    </div>
  );
}

export function JavascriptTableView({ packages, query, pending }: JavascriptListViewProps) {
  const { t } = useTranslation("javascript");
  return (
    <div className="td-table-wrap">
      <table className="td-table">
        <thead>
          <tr>
            <th scope="col">{t("list.table.package")}</th>
            <th scope="col">{t("list.table.version")}</th>
            <th scope="col">{t("list.table.platform")}</th>
            <th scope="col">{t("list.table.bundle")}</th>
            <th scope="col">{t("list.table.modules")}</th>
          </tr>
        </thead>
        <tbody>
          {packages.map((pkg) => {
            const matched = matchedModuleNames(pkg, query);
            return (
              <tr key={pkg.name} className="td-table__row">
                <td className="td-js-table__pkg">
                  <PackageTitle pkg={pkg} pending={pending} />
                  {pkg.description && (
                    <span className="td-js-table__sub">
                      {renderWithInlineCode(pkg.description)}
                    </span>
                  )}
                  {matched.length > 0 && (
                    <span className="td-js-table__sub">
                      {t("list.matchedModules", { modules: matched.join(", ") })}
                    </span>
                  )}
                  <RelatedNotes related={pkg.related} />
                </td>
                <td>
                  <code className="td-js-row__version">{pkg.version}</code>
                </td>
                <td>
                  {pkg.platform === "browser" ? (
                    <span className="td-pill td-pill--info">{t("list.badges.browser")}</span>
                  ) : (
                    t("list.table.none")
                  )}
                </td>
                <td>
                  {pkg.in_auto_instrumentations_node ? (
                    <span className="td-pill td-pill--stable">{t("list.table.yes")}</span>
                  ) : (
                    t("list.table.no")
                  )}
                </td>
                <td>
                  {pkg.module_names?.length
                    ? t("list.badges.modules", { count: pkg.module_names.length })
                    : t("list.table.none")}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
