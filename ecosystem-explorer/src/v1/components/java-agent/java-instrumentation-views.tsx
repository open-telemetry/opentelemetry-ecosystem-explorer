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
 * Density views for the Java Agent instrumentation list: Compact, Cards, Table.
 *
 * Compact and Cards keep the legacy grouping: instrumentations that share a display name fold into
 * one entry that opens to a link for each. The table gives every instrumentation its own row.
 */

import { ChevronRight } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getAggregatedBadgeInfo } from "@/features/java-agent/utils/badge-info";
import { getFeatureInfo, getSemanticConventionInfo } from "@/features/java-agent/utils/format";
import type { InstrumentationGroup } from "@/features/java-agent/utils/group-instrumentations";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import type { InstrumentationListEntry } from "@/types/javaagent";
import type { DensityMode } from "@/v1/lib/list-filters";

// Instrumentations have no type colour; the stripe keeps the row grid aligned.
const STRIPE_STYLE = { backgroundColor: "hsl(var(--primary-hsl))" };

const BADGE_PILLS = {
  agent: "td-pill--info",
  library: "td-pill--neutral",
  spans: "td-pill--stable",
  metrics: "td-pill--stable",
  events: "td-pill--stable",
} as const;

type Badge = keyof typeof BADGE_PILLS;

function badgesOf(instrumentations: InstrumentationListEntry[]) {
  const info = getAggregatedBadgeInfo(instrumentations);
  const type: Badge[] = [];
  if (info.hasJavaAgentTarget) type.push("agent");
  if (info.hasLibraryTarget) type.push("library");
  const telemetry: Badge[] = [];
  if (info.hasSpans) telemetry.push("spans");
  if (info.hasMetrics) telemetry.push("metrics");
  if (info.hasEvents) telemetry.push("events");
  return { type, telemetry };
}

const conventionLabel = (value: string) => getSemanticConventionInfo(value)?.label ?? value;
const featureLabel = (value: string) => getFeatureInfo(value)?.label ?? value;

function detailPath(name: string, version: string | undefined): string {
  return `/java-agent/instrumentation/${name}${version ? `?version=${version}` : ""}`;
}

function BadgePills({ badges }: { badges: Badge[] }) {
  const { t } = useTranslation("java-agent");
  return badges.map((badge) => (
    <span
      key={badge}
      className={`td-pill ${BADGE_PILLS[badge]}`}
      title={t(`badges.${badge}.tooltip`)}
    >
      {t(`badges.${badge}.label`)}
    </span>
  ));
}

interface EntryProps {
  title: ReactNode;
  /** One instrumentation, or all of those that share a display name. */
  instrumentations: InstrumentationListEntry[];
  /** Conventions and features picked in the facets; their labels stand out. */
  picked: string[];
}

function Labels({ instrumentations, picked }: Omit<EntryProps, "title">) {
  if (instrumentations.length > 1) return null;
  const { semantic_conventions = [], features = [] } = instrumentations[0];
  if (semantic_conventions.length + features.length === 0) return null;
  const pill = (value: string, label: string) => (
    <span
      key={value}
      className={`td-pill ${picked.includes(value) ? "td-pill--info" : "td-pill--neutral"}`}
    >
      {label}
    </span>
  );
  return (
    <span className="td-java-list__labels">
      {semantic_conventions.map((value) => pill(value, conventionLabel(value)))}
      {features.map((value) => pill(value, featureLabel(value)))}
    </span>
  );
}

// Both entries sit inside a link or a <summary>, so they hold phrasing elements only.
function RowEntry({ title, instrumentations, picked }: EntryProps) {
  const description = instrumentations.find((i) => i.description)?.description;
  const { type, telemetry } = badgesOf(instrumentations);
  return (
    <>
      <span aria-hidden className="td-row__stripe" style={STRIPE_STYLE} />
      <span className="td-row__main">
        <span className="td-row__title-line">{title}</span>
        {description && (
          <span className="td-row__description">{renderWithInlineCode(description)}</span>
        )}
        <Labels instrumentations={instrumentations} picked={picked} />
      </span>
      <span className="td-row__meta">
        <BadgePills badges={[...type, ...telemetry]} />
      </span>
    </>
  );
}

function CardEntry({ title, instrumentations, picked }: EntryProps) {
  const description = instrumentations.find((i) => i.description)?.description;
  const { type, telemetry } = badgesOf(instrumentations);
  return (
    <>
      <span aria-hidden className="td-card__stripe" style={STRIPE_STYLE} />
      <span className="td-card__head">{title}</span>
      {description && (
        <span className="td-card__description">{renderWithInlineCode(description)}</span>
      )}
      <Labels instrumentations={instrumentations} picked={picked} />
      <span className="td-card__meta">
        <BadgePills badges={[...type, ...telemetry]} />
      </span>
    </>
  );
}

const LAYOUTS = {
  compact: {
    list: "td-list td-list--compact",
    entry: "td-row td-row--compact",
    name: "td-row__name",
    slug: "td-row__slug",
    Entry: RowEntry,
  },
  cards: {
    list: "td-list td-list--cards",
    entry: "td-card",
    name: "td-card__name",
    slug: "td-card__slug",
    Entry: CardEntry,
  },
};

interface GroupsProps {
  groups: InstrumentationGroup[];
  /** The release the URL pins, kept on every detail link. */
  version?: string;
}

interface GroupListProps extends GroupsProps {
  layout: (typeof LAYOUTS)[keyof typeof LAYOUTS];
  picked: string[];
}

function GroupList({ layout, groups, version, picked }: GroupListProps) {
  const { t } = useTranslation("java-agent");
  const { Entry } = layout;
  return (
    <div className={layout.list}>
      {groups.map(({ displayName, instrumentations }) =>
        instrumentations.length === 1 ? (
          <Link
            key={displayName}
            to={detailPath(instrumentations[0].name, version)}
            className={layout.entry}
          >
            <Entry
              instrumentations={instrumentations}
              picked={picked}
              title={
                <>
                  <strong className={layout.name}>{displayName}</strong>
                  <code className={layout.slug}>{instrumentations[0].name}</code>
                </>
              }
            />
          </Link>
        ) : (
          <details key={displayName} className="td-java-list__group">
            <summary className={layout.entry}>
              <Entry
                instrumentations={instrumentations}
                picked={picked}
                title={
                  <>
                    <ChevronRight className="td-java-list__chevron" aria-hidden focusable="false" />
                    <strong className={layout.name}>{displayName}</strong>
                    <span className="td-pill td-pill--neutral">
                      {t("multiGroupCard.versions", { count: instrumentations.length })}
                    </span>
                  </>
                }
              />
            </summary>
            <div className="td-java-list__members">
              {instrumentations.map((member) => (
                <Link
                  key={member.name}
                  to={detailPath(member.name, version)}
                  className={layout.entry}
                >
                  <Entry
                    instrumentations={[member]}
                    picked={picked}
                    title={<strong className={layout.name}>{member.name}</strong>}
                  />
                </Link>
              ))}
            </div>
          </details>
        )
      )}
    </div>
  );
}

function TableView({ groups, version }: GroupsProps) {
  const { t } = useTranslation(["java-agent", "list"]);
  const badgeText = (badges: Badge[]) => badges.map((b) => t(`badges.${b}.label`)).join(", ");
  return (
    <div className="td-table-wrap">
      <table className="td-table">
        <thead>
          <tr>
            <th scope="col" className="td-java-list__name-column">
              {t("views.table.columns.name", { ns: "list" })}
            </th>
            <th scope="col">{t("filter.type.label")}</th>
            <th scope="col">{t("filter.telemetry.label")}</th>
            <th scope="col">{t("filter.semanticConventions.label")}</th>
            <th scope="col">{t("filter.features.label")}</th>
          </tr>
        </thead>
        <tbody>
          {groups.flatMap(({ displayName, instrumentations }) =>
            instrumentations.map((instrumentation) => {
              const { name, semantic_conventions, features } = instrumentation;
              const { type, telemetry } = badgesOf([instrumentation]);
              return (
                <tr key={name} className="td-table__row">
                  <td>
                    <Link to={detailPath(name, version)} className="td-table__name">
                      <span aria-hidden className="td-table__dot" style={STRIPE_STYLE} />
                      <strong>{displayName}</strong>
                      <code className="td-table__slug">{name}</code>
                    </Link>
                  </td>
                  <td>{badgeText(type) || "—"}</td>
                  <td>{badgeText(telemetry) || "—"}</td>
                  <td>{semantic_conventions?.map(conventionLabel).join(", ") || "—"}</td>
                  <td>{features?.map(featureLabel).join(", ") || "—"}</td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}

export interface JavaInstrumentationViewProps extends GroupsProps {
  density: DensityMode;
  picked: string[];
}

export function JavaInstrumentationView({
  density,
  picked,
  ...groupsProps
}: JavaInstrumentationViewProps) {
  return density === "table" ? (
    <TableView {...groupsProps} />
  ) : (
    <GroupList {...groupsProps} layout={LAYOUTS[density]} picked={picked} />
  );
}
