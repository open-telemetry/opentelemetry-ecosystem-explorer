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
import { useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { AlertCircle } from "lucide-react";
import { Seo } from "@/components/seo/seo";
import { BackButton } from "@/components/ui/back-button";
import { Loader } from "@/components/ui/loader";
import { PageContainer } from "@/components/layout/page-container";
import { usePythonIndex } from "@/hooks/use-python-data";
import {
  applyFilters,
  computeCounts,
  libraryOptions as libraryOptionsOf,
  paginate,
  parseFilters,
  semconvOptions,
  serializeFilters,
  sortRows,
  toRow,
  type PythonFilters,
} from "@/features/python/utils/catalogue";
import { PythonFilterBar } from "./components/python-filter-bar";
import { PythonPackageCard } from "./components/python-package-card";
import { PythonPagination } from "./components/python-pagination";

/**
 * Text typed into a filter input. The URL holds the trimmed value, so the typed text is kept here.
 * The router updates the URL in a transition: until the location changes, the URL is still behind
 * the draft.
 */
function useDraftText(urlText: string) {
  const location = useLocation();
  const [draft, setDraft] = useState<{ text: string; locationKey: string } | null>(null);
  const text =
    draft && (draft.locationKey === location.key || draft.text.trim() === urlText)
      ? draft.text
      : urlText;
  return {
    text,
    type: (value: string) => setDraft({ text: value, locationKey: location.key }),
    clear: () => setDraft(null),
  };
}

/**
 * Legacy-theme Python instrumentation catalogue. Reads and writes the same URL contract as
 * the V1 page (`q`, `library`, `metrics`, `semconv`, `page`), so a shared link opens the same
 * view in either.
 */
export function PythonListPage() {
  const { t } = useTranslation("python");
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: index, loading, error } = usePythonIndex();

  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);
  const search = useDraftText(filters.q);
  const library = useDraftText(filters.library);

  function updateFilters(patch: Partial<PythonFilters>) {
    const qs = serializeFilters({ ...filters, ...patch, page: 1 }).toString();
    setSearchParams(new URLSearchParams(qs), { replace: true });
  }

  const rows = useMemo(() => (index ? index.packages.map(toRow) : []), [index]);
  const filtered = useMemo(() => sortRows(applyFilters(rows, filters)), [rows, filters]);
  const counts = useMemo(() => computeCounts(rows), [rows]);
  const semconv = useMemo(() => semconvOptions(rows), [rows]);
  const libraries = useMemo(() => libraryOptionsOf(rows), [rows]);

  const {
    items: visible,
    page,
    totalPages,
  } = useMemo(() => paginate(filtered, filters.page), [filtered, filters.page]);

  function goToPage(next: number) {
    setSearchParams(serializeFilters({ ...filters, page: next }));
  }

  return (
    <PageContainer>
      <Seo />
      <div className="space-y-4">
        <BackButton fallbackTo="/" />

        <div className="space-y-3">
          <h1 className="text-3xl font-bold md:text-4xl">
            <span className="text-gradient-brand">{t("list.title")}</span>
          </h1>
          <p className="text-muted-foreground text-base">{t("list.description")}</p>
        </div>

        <PythonFilterBar
          filters={filters}
          search={search.text}
          library={library.text}
          semconvOptions={semconv}
          libraryOptions={libraries}
          counts={counts}
          onSearchChange={(value) => {
            search.type(value);
            updateFilters({ q: value });
          }}
          onLibraryChange={(value) => {
            library.type(value);
            updateFilters({ library: value });
          }}
          onChange={updateFilters}
          onReset={() => {
            search.clear();
            library.clear();
            updateFilters({ q: "", library: "", metrics: [], semconv: [] });
          }}
        />

        {error ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center space-y-4 py-32 text-center text-red-500"
          >
            <AlertCircle className="mx-auto h-12 w-12 opacity-50" aria-hidden="true" />
            <h2 className="text-xl font-semibold">{t("list.error.title")}</h2>
            {error.message && <p className="text-muted-foreground text-sm">{error.message}</p>}
            <p className="text-muted-foreground">{t("list.error.description")}</p>
          </div>
        ) : loading || !index ? (
          <Loader label={t("list.loading")} />
        ) : (
          <>
            <div className="border-border/50 border-b pb-4">
              <p className="text-muted-foreground text-sm" aria-live="polite">
                {t("list.count", {
                  shown: visible.length,
                  filtered: filtered.length,
                  total: rows.length,
                })}
              </p>
            </div>

            {filtered.length === 0 ? (
              <div className="border-border/50 bg-card/30 flex min-h-[300px] items-center justify-center rounded-lg border">
                <div className="space-y-2 text-center">
                  <p className="text-foreground text-base font-semibold">{t("list.empty.title")}</p>
                  <p className="text-muted-foreground text-sm">
                    {rows.length === 0
                      ? t("list.empty.leadUnfiltered")
                      : t("list.empty.leadFiltered")}
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                  {visible.map((row) => (
                    <li key={row.name}>
                      <PythonPackageCard row={row} />
                    </li>
                  ))}
                </ul>
                <PythonPagination page={page} totalPages={totalPages} onChange={goToPage} />
              </div>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
