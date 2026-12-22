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
 * Density views for the Ruby list, on the same `td-row`, `td-card` and `td-table` classes as the
 * Collector list.
 */

import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { rubyGemDetailPath } from "@/lib/seo/derive";
import type { RubyIndexGem } from "@/types/ruby";

const STRIPE_STYLE = { backgroundColor: "hsl(var(--primary-hsl))" };

interface RubyViewProps {
  gems: RubyIndexGem[];
}

export function RubyCompactList({ gems }: RubyViewProps) {
  const { t } = useTranslation("ruby");
  return (
    <div className="td-list td-list--compact">
      {gems.map((gem) => (
        <Link key={gem.name} to={rubyGemDetailPath(gem)} className="td-row td-row--compact">
          <span aria-hidden className="td-row__stripe" style={STRIPE_STYLE} />
          <div className="td-row__main">
            <div className="td-row__title-line">
              <strong className="td-row__name">{gem.name}</strong>
            </div>
            {gem.description && <p className="td-row__description">{gem.description}</p>}
          </div>
          <div className="td-row__meta">
            <span>{gem.version}</span>
          </div>
          <div className="td-row__meta">
            <span className="td-pill td-pill--info td-pill--keep-case">
              {t(`types.${gem.component_type}`)}
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function RubyCardView({ gems }: RubyViewProps) {
  const { t } = useTranslation("ruby");
  return (
    <div className="td-list td-list--cards">
      {gems.map((gem) => (
        <Link key={gem.name} to={rubyGemDetailPath(gem)} className="td-card">
          <span aria-hidden className="td-card__stripe" style={STRIPE_STYLE} />
          <div className="td-card__head">
            <strong className="td-card__name">{gem.name}</strong>
          </div>
          {gem.description && <p className="td-card__description">{gem.description}</p>}
          <div className="td-card__meta">
            <span>{gem.version}</span>
            <span className="td-pill td-pill--info td-pill--keep-case">
              {t(`types.${gem.component_type}`)}
            </span>
          </div>
        </Link>
      ))}
    </div>
  );
}

export function RubyTableView({ gems }: RubyViewProps) {
  const { t } = useTranslation("ruby");
  return (
    <div className="td-table-wrap">
      <table className="td-table">
        <thead>
          <tr>
            <th scope="col">{t("list.table.name")}</th>
            <th scope="col">{t("types.label")}</th>
            <th scope="col">{t("list.table.version")}</th>
            <th scope="col">{t("list.table.description")}</th>
          </tr>
        </thead>
        <tbody>
          {gems.map((gem) => (
            <tr key={gem.name} className="td-table__row">
              <td>
                <Link to={rubyGemDetailPath(gem)} className="td-table__name">
                  <span aria-hidden className="td-table__dot" style={STRIPE_STYLE} />
                  <strong>{gem.name}</strong>
                </Link>
              </td>
              <td>{t(`types.${gem.component_type}`)}</td>
              <td>{gem.version}</td>
              <td>{gem.description}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
