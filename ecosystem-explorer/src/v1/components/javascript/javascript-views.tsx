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

import { ExternalLink, Filter, Search, X } from "lucide-react";
import { useEffect, useEffectEvent, useId, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import type { JavascriptIndexPackage, JavascriptRelatedPackage } from "@/types/javascript";
import { CheckboxFacet, type FacetOption } from "@/v1/components/list/facets";
import {
  JS_BUNDLES,
  JS_PLATFORMS,
  JS_SORTS,
  activeJavascriptFilterCount,
  matchedModuleNames,
  npmPackageUrl,
  packageDisplayTitle,
  safeHttpUrl,
  type JavascriptBundleFacet,
  type JavascriptFacetCounts,
  type JavascriptListFilters,
  type JavascriptPlatformFacet,
  type JavascriptSortMode,
} from "@/v1/lib/javascript-filters";

const DESKTOP_QUERY = "(min-width: 992px)";

function isDesktopViewport() {
  if (typeof window.matchMedia !== "function") return true;
  return window.matchMedia(DESKTOP_QUERY).matches;
}

function subscribeViewport(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const media = window.matchMedia(DESKTOP_QUERY);
  media.addEventListener("change", onChange);
  return () => media.removeEventListener("change", onChange);
}

function isVisible(element: HTMLElement): boolean {
  for (let current: HTMLElement | null = element; current; current = current.parentElement) {
    const style = getComputedStyle(current);
    if (
      current.hidden ||
      current.hasAttribute("inert") ||
      style.display === "none" ||
      style.visibility === "hidden"
    ) {
      return false;
    }
  }
  return true;
}

function findFocusable(elements: NodeListOf<HTMLElement>, backwards = false) {
  const step = backwards ? -1 : 1;
  for (let i = backwards ? elements.length - 1 : 0; i >= 0 && i < elements.length; i += step) {
    const element = elements[i];
    if (element.tabIndex >= 0 && !element.matches(":disabled") && isVisible(element)) {
      return element;
    }
  }
}

export interface JavascriptFacetPanelProps {
  filters: JavascriptListFilters;
  onChange: (next: Partial<JavascriptListFilters>) => void;
  counts: JavascriptFacetCounts;
  searchResetNonce?: number;
  isOpen?: boolean;
  onClose?: () => void;
}

export function JavascriptFacetPanel({
  filters,
  onChange,
  counts,
  searchResetNonce = 0,
  isOpen = false,
  onClose,
}: JavascriptFacetPanelProps) {
  const { t } = useTranslation(["javascript", "list"]);
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const isDesktop = useSyncExternalStore(subscribeViewport, isDesktopViewport, () => true);
  const isDrawer = !isDesktop && isOpen && onClose !== undefined;
  const closeDrawer = useEffectEvent(() => onClose?.());

  useEffect(() => {
    if (!isOpen) openerRef.current = null;
  }, [isOpen]);

  // Clear mobile drawer state once the viewport enters the persistent desktop rail
  // so shrinking the viewport back later does not unexpectedly reopen the modal.
  useEffect(() => {
    if (isDesktop && isOpen) {
      closeDrawer();
    }
  }, [isDesktop, isOpen]);

  useEffect(() => {
    if (!isDrawer) return;
    const panel = panelRef.current;
    if (!panel) return;

    const candidates = () =>
      panel.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );

    openerRef.current ??=
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    findFocusable(candidates())?.focus();
    let lastFocused = document.activeElement;
    const onFocus = (event: FocusEvent) => {
      if (event.target instanceof HTMLElement) lastFocused = event.target;
    };
    panel.addEventListener("focusin", onFocus);

    const bodyOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeDrawer();
        return;
      }
      if (e.key !== "Tab") return;
      const els = candidates();
      const first = findFocusable(els);
      const last = findFocusable(els, true);
      if (!first || !last) return;
      const active = document.activeElement;
      const inside = active instanceof HTMLElement && panel.contains(active);
      if (e.shiftKey && (active === first || !inside)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && (active === last || !inside)) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      panel.removeEventListener("focusin", onFocus);
      document.body.style.overflow = bodyOverflow;
      if (isDesktopViewport() && panel.isConnected) {
        const active =
          document.activeElement === document.body ? lastFocused : document.activeElement;
        if (active instanceof HTMLElement && panel.contains(active) && !isVisible(active)) {
          findFocusable(candidates())?.focus();
        }
      } else if (openerRef.current?.isConnected && isVisible(openerRef.current)) {
        openerRef.current.focus();
      }
    };
  }, [isDrawer]);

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
    <>
      {isDrawer && <div className="td-facet-panel__scrim" aria-hidden="true" onClick={onClose} />}
      <div
        ref={panelRef}
        className={`td-facet-panel ${isOpen ? "td-facet-panel--open" : ""}`}
        aria-label={t("facets.panel.label", { ns: "list" })}
        role={isDrawer ? "dialog" : "complementary"}
        aria-modal={isDrawer || undefined}
      >
        {onClose && (
          <button
            type="button"
            className="td-facet-panel__close"
            hidden={!isDrawer}
            aria-label={t("facets.panel.close", { ns: "list" })}
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden focusable="false" />
          </button>
        )}

        <JavascriptSearchFacet
          title={t("list.facets.searchTitle")}
          placeholder={t("list.facets.searchPlaceholder")}
          value={filters.q}
          resetNonce={searchResetNonce}
          onChange={(q) => change({ q })}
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
      </div>
    </>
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
      <span>{t("facetToggle.label")}</span>
      {count > 0 && <span className="td-facet-toggle__badge">{count}</span>}
    </button>
  );
}

function PackageTitle({ pkg }: { pkg: JavascriptIndexPackage }) {
  const { t } = useTranslation("javascript");
  const title = packageDisplayTitle(pkg);
  const href = npmPackageUrl(pkg.npm_package);
  if (!href) {
    return <strong className="td-js-row__name">{title}</strong>;
  }
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="td-js-row__link"
      aria-label={t("list.npmLinkAria", { name: title })}
    >
      <span>{title}</span>
      <ExternalLink className="td-js-row__link-icon" aria-hidden focusable="false" />
    </a>
  );
}

function JavascriptSearchFacet({
  title,
  placeholder,
  value,
  resetNonce = 0,
  onChange,
  debounceMs = 250,
}: {
  title: string;
  placeholder?: string;
  value: string;
  resetNonce?: number;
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
  }, [value, resetNonce]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  function handleChange(nextRaw: string) {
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
  packages: JavascriptIndexPackage[];
  query: string;
}

export function JavascriptCompactList({ packages, query }: JavascriptListViewProps) {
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
                <PackageTitle pkg={pkg} />
                <code className="td-js-row__version">
                  {t("list.badges.version", { version: pkg.version })}
                </code>
              </div>
              {pkg.description && <p className="td-js-row__description">{pkg.description}</p>}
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

export function JavascriptCardView({ packages, query }: JavascriptListViewProps) {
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
              <PackageTitle pkg={pkg} />
              <code className="td-js-row__version">
                {t("list.badges.version", { version: pkg.version })}
              </code>
            </div>
            {pkg.description && <p className="td-js-row__description">{pkg.description}</p>}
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

export function JavascriptTableView({ packages, query }: JavascriptListViewProps) {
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
                  <PackageTitle pkg={pkg} />
                  {pkg.description && <span className="td-js-table__sub">{pkg.description}</span>}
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
