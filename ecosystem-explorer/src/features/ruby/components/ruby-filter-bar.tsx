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
import type { RubyComponentType } from "@/types/ruby";
import { COMPONENT_TYPES } from "../utils/catalogue";

interface RubyFilterBarProps {
  types: RubyComponentType[];
  search: string;
  counts: Record<RubyComponentType, number>;
  onSearchChange: (text: string) => void;
  onTypesChange: (types: RubyComponentType[]) => void;
  onReset: () => void;
}

export function RubyFilterBar({
  types,
  search,
  counts,
  onSearchChange,
  onTypesChange,
  onReset,
}: RubyFilterBarProps) {
  const { t } = useTranslation("ruby");

  return (
    <div
      role="group"
      aria-label={t("list.filters.groupAriaLabel")}
      className="border-border/60 bg-surface-card shadow-surface space-y-6 rounded-lg border p-6"
    >
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label htmlFor="ruby-search" className="text-muted-foreground text-sm font-medium">
            {t("list.filters.searchLabel")}
          </label>
          {(types.length > 0 || search !== "") && (
            <button
              type="button"
              onClick={onReset}
              className="text-primary text-sm font-semibold hover:underline"
            >
              {t("list.filters.reset")}
            </button>
          )}
        </div>
        <input
          id="ruby-search"
          type="text"
          value={search}
          placeholder={t("list.filters.searchPlaceholder")}
          onChange={(e) => onSearchChange(e.target.value)}
          className="border-border/60 bg-background/80 placeholder:text-muted-foreground/50 focus:border-primary/50 focus:ring-primary/20 flex h-[42px] w-full rounded-lg border px-4 py-2 text-sm focus:ring-2 focus:outline-none"
        />
      </div>

      <fieldset className="space-y-3">
        <legend className="text-muted-foreground text-sm font-medium">{t("types.label")}</legend>
        <div className="flex flex-wrap gap-2">
          {COMPONENT_TYPES.filter((type) => counts[type] > 0 || types.includes(type)).map(
            (type) => {
              const on = types.includes(type);
              return (
                <button
                  key={type}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    onTypesChange(on ? types.filter((v) => v !== type) : [...types, type])
                  }
                  className={`focus:ring-primary/40 rounded-lg border-2 px-4 py-2 text-sm font-medium transition-colors focus:ring-2 focus:outline-none ${
                    on
                      ? "border-primary bg-primary/20 text-foreground"
                      : "border-border/60 text-muted-foreground hover:border-primary/50"
                  }`}
                >
                  {t(`types.${type}`)} ({counts[type]})
                </button>
              );
            }
          )}
        </div>
      </fieldset>
    </div>
  );
}
