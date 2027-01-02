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
 * GlobalSearch — top-of-home cross-ecosystem search input.
 *
 * Controlled input with ⌘K / Ctrl+K shortcut, example-query links to
 * the results page, and a keyboard-navigable results dropdown backed by `src/lib/search`.
 * Persists the last query under `sessionStorage["explorer:lastSearch"]` so
 * a reload reproduces it. Per the v1 typescript-frontend rules the actual
 * fetch lives in `useSearch()`; this component is render + interaction
 * only.
 *
 * Rows render through the shared `<SearchResultRow>`. Cap of 10 visible
 * results with a "Showing 10 of N" footer that links to the full results
 * page at `/search?q=…`.
 */

import { Search } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { trackEvent } from "@/lib/telemetry";
import { SearchResultRow } from "@/v1/components/search/search-result-row";
import { useSearch } from "@/v1/hooks/use-search";
import { searchPageHref } from "@/v1/lib/search-page-params";
import { searchResultHoverTitle } from "@/v1/lib/search-result-description";

const STORAGE_KEY = "explorer:lastSearch";
const SEARCH_DEBOUNCE_MS = 200;
const MAX_VISIBLE_RESULTS = 10;

// Deliberately NOT translated: these are literal query strings that match
// English-named content in the search index, not UI copy. Translating them
// would link to searches with zero results in a non-English locale.
const EXAMPLE_QUERIES = ["kafka", "otlp", "jdbc", "db.client", "flask"];

export interface GlobalSearchProps {
  placeholder?: string;
  /** Override navigation (mostly for tests). Default uses react-router's navigate. */
  onSelect?: (path: string) => void;
}

export function GlobalSearch({ placeholder, onSelect }: GlobalSearchProps) {
  const { t } = useTranslation("home");
  const resolvedPlaceholder = placeholder ?? t("homeV1.search.placeholder");
  const [query, setQuery] = useState<string>(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.sessionStorage.getItem(STORAGE_KEY) ?? "";
    } catch {
      return "";
    }
  });
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const optionsRef = useRef<Map<number, HTMLAnchorElement>>(new Map());
  // Tracked via ref so the global keydown listener can read it without
  // re-binding the listener every time `isOpen` flips.
  const isOpenRef = useRef(isOpen);
  // Timestamp of the most recent ArrowUp/Down. Suppresses `onMouseEnter`
  // highlight-yank when programmatic `scrollIntoView` slides a row under a
  // stationary cursor right after a keyboard nav.
  const lastKeyboardNavAt = useRef(0);
  const navigate = useNavigate();
  const idPrefix = useId();

  const debouncedQuery = useDebouncedValue(query, SEARCH_DEBOUNCE_MS);
  // Only run the engine while the dropdown is open. A persisted query in
  // sessionStorage would otherwise trigger a full index build (hundreds of
  // HTTP requests) on every home-page mount, with the user never seeing the
  // results.
  const { data: results, loading, error } = useSearch(isOpen ? debouncedQuery : "");
  const visibleResults = useMemo(() => (results ?? []).slice(0, MAX_VISIBLE_RESULTS), [results]);
  const totalMatches = results?.length ?? 0;
  const overflowCount = totalMatches - visibleResults.length;
  const hasVisibleResults = visibleResults.length > 0;
  const showDropdown = isOpen && Boolean(query.trim());
  const isSearchPending = query.trim() !== debouncedQuery.trim() || loading;

  useEffect(() => {
    isOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    try {
      window.sessionStorage.setItem(STORAGE_KEY, query);
    } catch {
      /* sessionStorage may be unavailable (private mode, sandboxing) — ignore */
    }
  }, [query]);

  // Clamp the highlight so it never points outside the current result set.
  // Resetting to 0 on `onChange` covers the typing case; this guard covers
  // the loading → loaded and error → loaded transitions without needing a
  // setState-inside-effect (which the react-hooks/set-state-in-effect rule
  // flags as a cascading-render smell).
  const safeHighlightedIndex = hasVisibleResults
    ? Math.min(highlightedIndex, visibleResults.length - 1)
    : 0;

  // Scroll the highlighted row into the dropdown viewport when arrow nav
  // moves the highlight outside the visible area.
  useEffect(() => {
    if (!hasVisibleResults) return;
    const el = optionsRef.current.get(safeHighlightedIndex);
    el?.scrollIntoView({ block: "nearest" });
  }, [safeHighlightedIndex, hasVisibleResults]);

  // Global ⌘K / Escape handler — focus the input from anywhere, close the
  // dropdown without consuming Escape elsewhere. Accept either modifier on
  // either platform: `navigator.platform` is deprecated and can be spoofed
  // via UA Client Hints, so a platform-conditional check would silently
  // drop the shortcut for users whose platform string is wrong.
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setIsOpen(true);
      } else if (event.key === "Escape" && isOpenRef.current) {
        // Focusing the input opens the dropdown, so close it after that.
        inputRef.current?.focus();
        setIsOpen(false);
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    function onClick(event: MouseEvent) {
      if (!containerRef.current) return;
      if (!containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, []);

  const selectResult = useCallback(
    (path: string) => {
      trackEvent("search", {
        source: "global",
        query: query.trim(),
        selected: path,
      });
      if (onSelect) onSelect(path);
      else void navigate(path);
      setIsOpen(false);
    },
    [navigate, onSelect, query]
  );

  const onInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!hasVisibleResults || isSearchPending) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      lastKeyboardNavAt.current = Date.now();
      setHighlightedIndex((i) => (i + 1) % visibleResults.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      lastKeyboardNavAt.current = Date.now();
      setHighlightedIndex((i) => (i - 1 + visibleResults.length) % visibleResults.length);
    } else if (event.key === "Enter") {
      const target = visibleResults[safeHighlightedIndex];
      if (target) {
        event.preventDefault();
        selectResult(target.path);
      }
    }
  };

  const onSearchBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    // No `relatedTarget` means that the focus didn't move to another control,
    // e.g. the window lost focus. The mousedown listener covers presses outside.
    if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
      setIsOpen(false);
    }
  };

  // Only expose the combobox→option relationship while the listbox is
  // actually in the DOM. Pointing `aria-activedescendant`/`aria-controls` at
  // option/listbox ids that aren't rendered (dropdown closed, or open but
  // loading/empty/errored) breaks the combobox pattern for assistive tech.
  const listboxRendered = showDropdown && hasVisibleResults;
  const activeOptionId =
    listboxRendered && !isSearchPending ? `${idPrefix}-option-${safeHighlightedIndex}` : undefined;
  // Keep-stale-while-loading: when a new query is in flight but prior results
  // exist, dim them instead of blanking to "Searching…". Only blank on the
  // very first search.
  const isStaleLoading = isSearchPending && hasVisibleResults;

  // Text for the status element below. Pending comes first, so two searches in a row with the
  // same outcome still change the text and are both announced.
  const statusMessage = !showDropdown
    ? ""
    : isSearchPending
      ? t("homeV1.search.searching")
      : error
        ? t("homeV1.search.error")
        : hasVisibleResults
          ? overflowCount > 0
            ? t("homeV1.search.overflowFooter", {
                visible: visibleResults.length,
                total: totalMatches,
              })
            : t("homeV1.search.matchCount", { count: totalMatches })
          : t("homeV1.search.noMatches", { query: query.trim() });

  return (
    <div className="td-search">
      {/* Always mounted: screen readers often skip a live region inserted with its text. */}
      <p role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </p>
      <div ref={containerRef} onBlur={onSearchBlur}>
        <div className="td-search__input-wrapper">
          <Search className="td-search__icon" aria-hidden focusable="false" />
          <input
            ref={inputRef}
            className="td-search__input"
            type="search"
            role="combobox"
            aria-label={t("homeV1.search.ariaLabel")}
            aria-expanded={listboxRendered}
            aria-controls={listboxRendered ? `${idPrefix}-results` : undefined}
            aria-activedescendant={activeOptionId}
            aria-busy={isSearchPending}
            autoComplete="off"
            placeholder={resolvedPlaceholder}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setIsOpen(true);
              setHighlightedIndex(0);
            }}
            onFocus={() => setIsOpen(true)}
            onClick={() => setIsOpen(true)}
            onKeyDown={onInputKeyDown}
          />
          <kbd className="td-search__kbd" aria-hidden>
            ⌘K
          </kbd>
        </div>

        {showDropdown && (
          // Plain panel — `role="listbox"` lives on the inner options-only list
          // below so the status/empty/error `<p>`s and the overflow footer never
          // sit inside the listbox (a listbox may contain only options).
          // `tabIndex={-1}` because browsers add a Tab stop for a scrollable
          // element, and the arrow keys already scroll this one.
          <div className="td-search__results" tabIndex={-1}>
            {error ? (
              <p className="td-search__result-empty">{t("homeV1.search.error")}</p>
            ) : isSearchPending && !hasVisibleResults ? (
              <p className="td-search__result-empty">{t("homeV1.search.searching")}</p>
            ) : !hasVisibleResults ? (
              <p className="td-search__result-empty">
                {t("homeV1.search.noMatches", { query: query.trim() })}
              </p>
            ) : (
              <>
                <div
                  id={`${idPrefix}-results`}
                  role="listbox"
                  aria-label={t("homeV1.search.resultsAriaLabel")}
                  className={
                    "td-search__result-list" +
                    (isStaleLoading ? " td-search__result-list--stale" : "")
                  }
                >
                  {visibleResults.map((r, index) => {
                    const optionId = `${idPrefix}-option-${index}`;
                    const isActive = index === safeHighlightedIndex;
                    return (
                      <Link
                        key={`${r.type}:${r.path}`}
                        id={optionId}
                        ref={(el) => {
                          if (el) optionsRef.current.set(index, el);
                          else optionsRef.current.delete(index);
                        }}
                        to={r.path}
                        role="option"
                        tabIndex={-1}
                        aria-selected={isActive && !isSearchPending}
                        aria-disabled={isSearchPending}
                        title={searchResultHoverTitle(r, t)}
                        className={
                          "td-search__result-item" +
                          (isActive ? " td-search__result-item--active" : "")
                        }
                        onMouseEnter={() => {
                          // Ignore mouseenter that fires within ~150ms of an
                          // arrow-key nav — programmatic scrollIntoView can
                          // slide a row under a stationary cursor and yank
                          // the highlight away from the keyboard target.
                          if (Date.now() - lastKeyboardNavAt.current < 150) return;
                          setHighlightedIndex(index);
                        }}
                        onClick={(e) => {
                          if (isSearchPending) {
                            e.preventDefault();
                            return;
                          }
                          // Honor modifier-key intents (cmd/ctrl-click for new
                          // tab, shift-click for new window, middle-click) by
                          // letting the underlying <Link>'s native anchor
                          // semantics handle them. Only intercept plain left
                          // clicks for client-side navigation.
                          if (
                            e.defaultPrevented ||
                            e.button !== 0 ||
                            e.metaKey ||
                            e.ctrlKey ||
                            e.shiftKey ||
                            e.altKey
                          ) {
                            return;
                          }
                          e.preventDefault();
                          selectResult(r.path);
                        }}
                        onAuxClick={(e) => {
                          if (isSearchPending) e.preventDefault();
                        }}
                      >
                        <SearchResultRow result={r} />
                      </Link>
                    );
                  })}
                </div>
                {overflowCount > 0 && (
                  <p className="td-search__result-footer">
                    {t("homeV1.search.overflowFooter", {
                      visible: visibleResults.length,
                      total: totalMatches,
                    })}
                    {/* `totalMatches` belongs to `debouncedQuery`, so the link targets that query
                        and stays hidden while a newer one is pending. */}
                    {!isSearchPending && (
                      <>
                        {" "}
                        <Link
                          to={searchPageHref(debouncedQuery)}
                          className="td-search__result-footer-link"
                          onClick={() => setIsOpen(false)}
                        >
                          {t("homeV1.search.seeAll", { total: totalMatches })}
                        </Link>
                      </>
                    )}
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <div className="td-search__suggestions">
        <span id={`${idPrefix}-try`} className="td-search__suggest-label">
          {t("homeV1.search.tryLabel")}
        </span>
        <ul className="td-search__suggest-list" aria-labelledby={`${idPrefix}-try`}>
          {EXAMPLE_QUERIES.map((example) => (
            <li key={example}>
              <Link to={searchPageHref(example)} className="td-search__suggest-chip">
                {example}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
