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
 * FacetPanel — left rail on the list page. Sticky on desktop; on mobile it
 * collapses into a drawer toggled by the FacetDrawerToggle button. The open
 * drawer is modal: dialog semantics, focus trapped inside, body scroll locked,
 * and Escape / scrim click / the close button all dismiss it, handing focus
 * back to whatever opened it.
 *
 * Composes the facets defined in the Phase 4 plan: Search · Type · Signal ·
 * Stability · Distribution · Version. The panel itself stays presentational —
 * all filter state lives in the parent (driven by the `listFilters` URL
 * contract), and the facet vocabularies derive from that contract's exported
 * arrays so the checkboxes can't drift from what `parseFilters` accepts.
 * Structural copy (panel/search/facet titles, and the ecosystem-agnostic Signal
 * vocabulary) lives in the `list` namespace, matching `controls.tsx`. Collector-specific
 * option vocabulary (type/stability/distribution values) stays in the `collector`
 * namespace's `listV1.facets` block, self-contained so the end-of-redesign cleanup can
 * drop the legacy `filters.*` keys without breaking v1.
 */

import { X } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useSyncExternalStore, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { TYPE_STRIPE_COLORS } from "@/components/ui/type-stripe-colors";
import type { CollectorComponentType } from "@/components/ui/type-stripe-colors";
import { DISTRIBUTIONS, SIGNALS, STABILITIES, TYPES } from "@/v1/lib/list-filters";
import type { Distribution, ListFilters, Signal, StabilityFacet } from "@/v1/lib/list-filters";
import { CheckboxFacet, type FacetOption, SearchFacet, SelectFacet } from "./facets";

// Keep this boundary aligned with facet-panel.css: desktop is a persistent rail.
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

// Swatch palette for the stability facet. Typed against the contract union so
// a newly added stability level fails typecheck until it gets a color.
const STABILITY_SWATCHES: Record<StabilityFacet, string> = {
  stable: "hsl(145 63% 42%)",
  beta: "hsl(200 85% 45%)",
  alpha: "hsl(38 95% 52%)",
  development: "hsl(220 9% 60%)",
  deprecated: "hsl(0 70% 50%)",
  unmaintained: "hsl(0 70% 50%)",
};

export interface FacetCounts {
  types?: Partial<Record<CollectorComponentType, number>>;
  signals?: Partial<Record<Signal, number>>;
  stabilities?: Partial<Record<StabilityFacet, number>>;
  distributions?: Partial<Record<Distribution, number>>;
}

export interface FacetPanelProps {
  filters: ListFilters;
  onChange: (next: Partial<ListFilters>) => void;
  /** Search box edits, which fire on every typing pause. Defaults to `onChange`. */
  onSearchChange?: (next: Partial<ListFilters>) => void;
  versions?: string[];
  counts?: FacetCounts;
  /** Mobile: when true the panel is rendered inside a drawer overlay. */
  isOpen?: boolean;
  onClose?: () => void;
}

function withCounts<T extends string>(
  options: FacetOption<T>[],
  counts?: Partial<Record<T, number>>
): FacetOption<T>[] {
  if (!counts) return options;
  return options.map((opt) => ({ ...opt, count: counts[opt.value] }));
}

export interface FacetPanelShellProps {
  /** Mobile: when true the panel is rendered inside a drawer overlay. */
  isOpen?: boolean;
  onClose?: () => void;
  children: ReactNode;
}

/**
 * The rail-or-drawer behaviour shared by every list page's facet panel: complementary rail on
 * desktop, modal drawer (scrim, focus trap, Escape, scroll lock) on mobile. The caller supplies the
 * facets as children.
 */
export function FacetPanelShell({ isOpen = false, onClose, children }: FacetPanelShellProps) {
  const { t } = useTranslation("list");
  const panelRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const isDesktop = useSyncExternalStore(subscribeViewport, isDesktopViewport, () => true);
  const isDrawer = !isDesktop && isOpen && onClose !== undefined;
  // Filter/URL updates can replace onClose without starting a new focus session.
  const closeDrawer = useEffectEvent(() => onClose?.());

  useEffect(() => {
    if (!isOpen) openerRef.current = null;
  }, [isOpen]);

  useEffect(() => {
    if (!isDrawer) return;
    const panel = panelRef.current;
    if (!panel) return;

    const candidates = () =>
      panel.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );

    // Retain the original opener across desktop/mobile crossings while the
    // caller still requests an open drawer; rail controls may be hidden on close.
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
      // Controls can change while open. Search fresh boundaries, checking
      // ancestor styles only until an eligible control is found at each end.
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
        // The mobile opener is hidden on desktop. Keep a visible rail control
        // focused, moving off Close if the breakpoint just hid it.
        // Browsers may blur Close to body as CSS hides it, before this cleanup.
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

  return (
    <>
      {isDrawer && <div className="td-facet-panel__scrim" aria-hidden="true" onClick={onClose} />}
      {/* A `div` with explicit roles rather than `aside`: ARIA in HTML forbids
          `role="dialog"` on `aside`, and the element must switch between rail
          (complementary) and modal drawer (dialog) semantics. */}
      <div
        ref={panelRef}
        className={`td-facet-panel ${isOpen ? "td-facet-panel--open" : ""}`}
        aria-label={t("facets.panel.label")}
        role={isDrawer ? "dialog" : "complementary"}
        aria-modal={isDrawer || undefined}
      >
        {onClose && (
          <button
            type="button"
            className="td-facet-panel__close"
            hidden={!isDrawer}
            aria-label={t("facets.panel.close")}
            onClick={onClose}
          >
            <X className="h-4 w-4" aria-hidden focusable="false" />
          </button>
        )}

        {children}
      </div>
    </>
  );
}

export function FacetPanel({
  filters,
  onChange,
  onSearchChange = onChange,
  versions,
  counts,
  isOpen = false,
  onClose,
}: FacetPanelProps) {
  const { t } = useTranslation(["list", "collector"]);
  // Every facet edit resets pagination: a new filter set is a new result set.
  const change = (next: Partial<ListFilters>) => onChange({ ...next, page: 1 });

  // Signal's vocabulary lives in the `list` namespace (it's ecosystem-agnostic,
  // defined by `list-filters.ts`'s SIGNALS array); type/stability/distribution
  // are collector-domain terms and stay in `collector`.
  function facetOptions<T extends string>(
    facet: "type" | "signal" | "stability" | "distribution",
    values: readonly T[],
    swatches?: Record<T, string>
  ): FacetOption<T>[] {
    return values.map((value) => {
      // A key built from the generic `T` defeats i18next v27's interpolation
      // checks, so widen it to `string` first.
      const option: string = value;
      return {
        value,
        swatch: swatches?.[value],
        label:
          facet === "signal"
            ? t(`facets.signal.options.${option}`)
            : t(`listV1.facets.${facet}.options.${option}`, { ns: "collector" }),
      };
    });
  }

  return (
    <FacetPanelShell isOpen={isOpen} onClose={onClose}>
      <SearchFacet
        title={t("facets.search.title")}
        placeholder={t("facets.search.placeholder")}
        value={filters.q}
        onChange={(q) => onSearchChange({ q, page: 1 })}
      />

      <CheckboxFacet
        title={t("facets.type.title")}
        telemetryKey="type"
        options={withCounts(facetOptions("type", TYPES, TYPE_STRIPE_COLORS), counts?.types)}
        selected={filters.types}
        onChange={(types) => change({ types })}
      />

      <CheckboxFacet
        title={t("facets.signal.title")}
        telemetryKey="signal"
        options={withCounts(facetOptions("signal", SIGNALS), counts?.signals)}
        selected={filters.signals}
        onChange={(signals) => change({ signals })}
      />

      <CheckboxFacet
        title={t("facets.stability.title")}
        telemetryKey="stability"
        options={withCounts(
          facetOptions("stability", STABILITIES, STABILITY_SWATCHES),
          counts?.stabilities
        )}
        selected={filters.stabilities}
        onChange={(stabilities) => change({ stabilities })}
      />

      <CheckboxFacet
        title={t("facets.distribution.title")}
        telemetryKey="distribution"
        options={withCounts(facetOptions("distribution", DISTRIBUTIONS), counts?.distributions)}
        selected={filters.distributions}
        onChange={(distributions) => change({ distributions })}
      />

      {versions && versions.length > 0 && (
        <SelectFacet
          title={t("facets.version.title")}
          options={versions.map((v) => ({
            value: v,
            label: v === "deprecated" ? t("facets.version.deprecated") : v,
          }))}
          value={filters.version}
          onChange={(version) => change({ version })}
          emptyLabel={t("facets.version.latest")}
        />
      )}
    </FacetPanelShell>
  );
}
