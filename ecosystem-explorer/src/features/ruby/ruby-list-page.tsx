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
import { useRubyIndex } from "@/hooks/use-ruby-data";
import { RubyGemCard } from "./components/ruby-gem-card";
import { RubyFilterBar } from "./components/ruby-filter-bar";
import {
  countTypes,
  filterGems,
  parseFilters,
  serializeFilters,
  type RubyFilters,
} from "./utils/catalogue";

const NO_GEMS: never[] = [];

export function RubyListPage() {
  const { t } = useTranslation("ruby");
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const { data: index, error } = useRubyIndex();
  const filters = useMemo(() => parseFilters(searchParams), [searchParams]);

  // The URL holds the trimmed query and lags behind typing, so the typed text is kept here until
  // the location changes for another reason.
  const [draft, setDraft] = useState<{ text: string; locationKey: string } | null>(null);
  const search =
    draft && (draft.locationKey === location.key || draft.text.trim() === filters.q)
      ? draft.text
      : filters.q;

  const gems = index?.packages ?? NO_GEMS;
  const visible = useMemo(() => filterGems(gems, filters), [gems, filters]);
  const counts = useMemo(() => countTypes(gems), [gems]);

  function updateFilters(patch: Partial<RubyFilters>) {
    setSearchParams(serializeFilters({ ...filters, ...patch }), { replace: true });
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

        <RubyFilterBar
          types={filters.types}
          search={search}
          counts={counts}
          onSearchChange={(text) => {
            setDraft({ text, locationKey: location.key });
            updateFilters({ q: text });
          }}
          onTypesChange={(types) => updateFilters({ types })}
          onReset={() => {
            setDraft(null);
            updateFilters({ q: "", types: [] });
          }}
        />

        {error ? (
          <div role="alert" className="space-y-4 py-32 text-center text-red-500">
            <AlertCircle className="mx-auto h-12 w-12 opacity-50" aria-hidden="true" />
            <h2 className="text-xl font-semibold">{t("list.error.title")}</h2>
            <p className="text-muted-foreground">{t("list.error.description")}</p>
          </div>
        ) : !index ? (
          <Loader label={t("list.loading")} />
        ) : (
          <>
            <p
              className="border-border/50 text-muted-foreground border-b pb-4 text-sm"
              aria-live="polite"
            >
              {t("list.count", { shown: visible.length, total: gems.length })}
            </p>
            {visible.length === 0 ? (
              <div className="border-border/50 bg-card/30 space-y-2 rounded-lg border py-24 text-center">
                <p className="text-foreground text-base font-semibold">{t("list.empty.title")}</p>
                <p className="text-muted-foreground text-sm">{t("list.empty.lead")}</p>
              </div>
            ) : (
              <ul className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                {visible.map((gem) => (
                  <li key={gem.name}>
                    <RubyGemCard gem={gem} />
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
    </PageContainer>
  );
}
