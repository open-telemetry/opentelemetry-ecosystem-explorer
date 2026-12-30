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
 * <StabilityDetails> — per-signal stability of a Collector component: a table
 * mapping each signal it handles (traces, metrics, logs, ...) to its stability
 * level, followed by a legend describing the levels in use. Presentation-only;
 * the data is the component's `status.stability` (level -> signals).
 */

import { useTranslation } from "react-i18next";

export interface StabilityDetailsProps {
  /** Stability level -> signals at that level (e.g. { beta: ["traces"], alpha: ["logs"] }). */
  stability?: Record<string, string[]>;
}

const KNOWN_LEVELS = new Set([
  "stable",
  "beta",
  "alpha",
  "development",
  "deprecated",
  "unmaintained",
]);

function pillClass(level: string): string {
  const key = level.toLowerCase();
  return `td-pill td-pill--${KNOWN_LEVELS.has(key) ? key : "neutral"}`;
}

export function StabilityDetails({ stability }: StabilityDetailsProps) {
  const { t, i18n } = useTranslation("collector");
  const levels = Object.keys(stability ?? {});
  const signals = Array.from(new Set(Object.values(stability ?? {}).flat()));
  const levelOf = (signal: string) =>
    levels.find((level) => stability?.[level]?.includes(signal)) ?? null;
  // Signals reuse the translated card badge labels. Connector pairs
  // (`logs_to_metrics`) join the labels of both ends, and the `extension`
  // pseudo-signal has its own label. Anything else falls back to the registry
  // name.
  const badgeLabel = (signal: string) => {
    const key = `card.badges.${signal}.label`;
    return i18n.exists(key, { ns: "collector" }) ? t(key) : null;
  };
  const signalLabel = (signal: string) => {
    if (signal === "extension") return t("detail.signalLabels.extension");
    const direct = badgeLabel(signal);
    if (direct) return direct;
    const [from, to, ...rest] = signal.split("_to_");
    const fromLabel = from && badgeLabel(from);
    const toLabel = to && badgeLabel(to);
    if (rest.length === 0 && fromLabel && toLabel) return `${fromLabel} → ${toLabel}`;
    return signal.replace(/_/g, " ");
  };
  const label = (level: string) =>
    t(`detail.stabilityLabels.${level.toLowerCase()}`, { defaultValue: level });

  return (
    <section id="stability" className="td-detail-section" aria-labelledby="stability-title">
      <h2 id="stability-title" className="td-detail-section__title">
        {t("detail.sections.stabilityLevels")}
      </h2>
      {signals.length === 0 ? (
        <p className="td-detail-section__lead">{t("detail.noStability")}</p>
      ) : (
        <>
          {/* Focusable so keyboard users can scroll a wide table (Safari doesn't focus scrollers). */}
          <div
            className="td-stability__table-wrap"
            role="group"
            aria-labelledby="stability-title"
            tabIndex={0}
          >
            <table className="td-stability__table" aria-labelledby="stability-title">
              <thead>
                <tr>
                  {signals.map((signal) => (
                    <th key={signal} scope="col" className="td-stability__signal">
                      {signalLabel(signal)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {signals.map((signal) => {
                    const level = levelOf(signal);
                    return (
                      <td key={signal}>
                        {level ? (
                          <span className={pillClass(level)}>{label(level)}</span>
                        ) : (
                          <span aria-hidden>-</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              </tbody>
            </table>
          </div>

          <h3 className="td-detail-section__subtitle">{t("detail.sections.stabilityLegend")}</h3>
          <ul className="td-stability__legend" role="list">
            {levels.map((level) => {
              const description = t(`detail.stabilityDescriptions.${level.toLowerCase()}`, {
                defaultValue: "",
              });
              if (!description) return null;
              return (
                <li key={level} className="td-stability__legend-item">
                  <span className={pillClass(level)}>{label(level)}</span>
                  <p className="td-stability__legend-desc">{description}</p>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
