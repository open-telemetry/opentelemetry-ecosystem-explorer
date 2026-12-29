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
 * EcosystemsGrid — five active cards (Collector, Java Agent, Python instrumentation,
 * JavaScript instrumentation, Semantic conventions) plus one dashed card naming the
 * ecosystems the explorer has no pages for yet. Cards deliberately show no counts or
 * versions.
 */

import type { ReactNode } from "react";
import { Boxes, Network, Package, Tag } from "lucide-react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

import { JavaIcon } from "@/components/icons/java-icon";

export type ActiveEcosystemId =
  | "collector"
  | "java-agent"
  | "python"
  | "javascript"
  | "semantic-conventions";

export interface ActiveEcosystem {
  id: ActiveEcosystemId;
  href: string;
  icon: ReactNode;
}

const DEFAULT_ACTIVE: ActiveEcosystem[] = [
  {
    id: "collector",
    href: "/collector",
    icon: <Network className="td-ecosystem-card__icon-svg" aria-hidden />,
  },
  {
    id: "java-agent",
    href: "/java-agent",
    icon: <JavaIcon className="td-ecosystem-card__icon-svg" />,
  },
  {
    id: "python",
    href: "/python/instrumentation",
    icon: <Package className="td-ecosystem-card__icon-svg" aria-hidden />,
  },
  {
    id: "javascript",
    href: "/javascript/instrumentation",
    icon: <Package className="td-ecosystem-card__icon-svg" aria-hidden />,
  },
  {
    id: "semantic-conventions",
    href: "/semantic-conventions",
    icon: <Tag className="td-ecosystem-card__icon-svg" aria-hidden />,
  },
];

export interface EcosystemsGridProps {
  active?: ActiveEcosystem[];
  /** Override the `<h2>` id (used by `aria-labelledby`). Defaults to `"ecosystems-grid-title"`. */
  headingId?: string;
}

export function EcosystemsGrid({
  active = DEFAULT_ACTIVE,
  headingId = "ecosystems-grid-title",
}: EcosystemsGridProps) {
  const { t } = useTranslation("home");

  return (
    <section className="td-ecosystems-grid" aria-labelledby={headingId}>
      <div className="td-ecosystems-grid__container">
        <div className="td-section-header">
          <div>
            <h2 id={headingId} className="td-section-header__title">
              {t("homeV1.ecosystems.title")}
            </h2>
            <p className="td-section-header__lead">{t("homeV1.ecosystems.lead")}</p>
          </div>
          <a
            className="td-section-header__action"
            href="https://opentelemetry.io/ecosystem/"
            target="_blank"
            rel="noopener noreferrer"
          >
            {t("homeV1.ecosystems.viewAll")}
          </a>
        </div>

        <div className="td-ecosystems-grid__cards">
          {active.map((eco) => {
            const name = t(`homeV1.ecosystems.active.${eco.id}.name`);
            const tagline = t(`homeV1.ecosystems.active.${eco.id}.tagline`);
            const description = t(`homeV1.ecosystems.active.${eco.id}.description`);
            return (
              <Link key={eco.id} to={eco.href} className="td-ecosystem-card">
                <div className="td-ecosystem-card__id">
                  <div
                    className={`td-ecosystem-card__icon td-ecosystem-card__icon--${eco.id}`}
                    aria-hidden
                  >
                    {eco.icon}
                  </div>
                  <div>
                    <h3 className="td-ecosystem-card__name">{name}</h3>
                    <p className="td-ecosystem-card__tagline">{tagline}</p>
                  </div>
                </div>
                <p className="td-ecosystem-card__description">{description}</p>
              </Link>
            );
          })}

          <div className="td-ecosystem-card td-ecosystem-card--placeholder">
            <Boxes className="td-ecosystem-card__placeholder-icon" aria-hidden />
            <h3 className="td-ecosystem-card__name td-ecosystem-card__name--placeholder">
              {t("homeV1.ecosystems.notYet.title")}
            </h3>
            <p className="td-ecosystem-card__description">
              {t("homeV1.ecosystems.notYet.description")}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
