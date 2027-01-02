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
import { useTranslation } from "react-i18next";
import { GlowBadge } from "@/components/ui/glow-badge";
import { StatusPill } from "@/components/ui/status-pill";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import type { SearchResult, SearchResultEcosystem } from "@/lib/search";
import { searchResultDescription } from "@/v1/lib/search-result-description";

type GlowVariant = "accent" | "secondary" | "success" | "info" | "warning" | "error" | "muted";

const ECOSYSTEM_VARIANT: Record<SearchResultEcosystem, GlowVariant> = {
  collector: "info", // blue family — Collector is the technical-platform face
  "java-agent": "accent", // OTel-secondary (orange) — Java Agent is brand-forward
  python: "success", // green keeps it apart from Collector (blue), Java Agent (orange) and pages (grey)
  page: "muted", // navigational chrome, low emphasis
};

/**
 * The cells of one search result: `[ecosystem pill] title [stability pill]`, a 2-line-clamped
 * description, and an `ecosystem · facets · version` meta line. Renders a fragment so the caller
 * owns the `.td-search__result-item` element and its semantics: an option in the GlobalSearch
 * listbox, a plain link on the results page.
 */
export function SearchResultRow({ result }: { result: SearchResult }) {
  const { t } = useTranslation("home");
  // Display names for ecosystem ids; ids without a translation fall back to the raw id.
  const ecosystemLabel = (id: string) => t(`homeV1.ecosystemNames.${id}`, { defaultValue: id });
  const meta = [
    result.ecosystem && ecosystemLabel(result.ecosystem),
    ...(result.facets ?? []),
    result.version,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <>
      <div className="td-search__result-pill td-search__result-pill--lead">
        {result.ecosystem ? (
          <GlowBadge variant={ECOSYSTEM_VARIANT[result.ecosystem]}>
            {ecosystemLabel(result.ecosystem)}
          </GlowBadge>
        ) : null}
      </div>
      <div className="td-search__result-body">
        <div className="td-search__result-title">{renderWithInlineCode(result.title)}</div>
        <div className="td-search__result-description">
          {renderWithInlineCode(searchResultDescription(result, t))}
        </div>
        <div className="td-search__result-meta">{meta}</div>
      </div>
      <div className="td-search__result-pill td-search__result-pill--trail">
        {result.stability ? <StatusPill stability={result.stability} /> : null}
      </div>
    </>
  );
}
