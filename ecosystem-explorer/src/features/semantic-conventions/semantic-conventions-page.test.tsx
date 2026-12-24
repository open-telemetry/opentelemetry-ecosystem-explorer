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
import { render, screen } from "@testing-library/react";
import i18n from "i18next";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vite-plus/test";
import { SemanticConventionsPage } from "./semantic-conventions-page";
import semanticConventionsEn from "../../../public/locales/en/semantic-conventions.json";
import semanticConventionsEs from "../../../public/locales/es/semantic-conventions.json";

type Translations = { [key: string]: string | Translations };

/** Flattens nested translations into `[dotted.key, value]` pairs. */
function flatten(translations: Translations, prefix = ""): [string, string][] {
  return Object.entries(translations).flatMap(([key, value]) =>
    typeof value === "string"
      ? [[prefix + key, value] as [string, string]]
      : flatten(value, `${prefix}${key}.`)
  );
}

describe("SemanticConventionsPage", () => {
  it("steps headings down one level at a time from the page title", () => {
    render(
      <MemoryRouter>
        <SemanticConventionsPage />
      </MemoryRouter>
    );

    const levels = screen
      .getAllByRole("heading")
      .map((heading) => Number(heading.tagName.slice(1)));

    expect(levels[0]).toBe(1);
    levels.slice(1).forEach((level, index) => {
      expect(level).toBeLessThanOrEqual(levels[index] + 1);
    });
    expect(
      screen.getByRole("heading", { level: 2, name: "Semantic Convention Timeline" })
    ).toBeInTheDocument();
  });

  it("renders the Spanish copy when the language is switched", async () => {
    i18n.addResourceBundle("es", "semantic-conventions", semanticConventionsEs, true, true);
    await i18n.changeLanguage("es");

    try {
      render(
        <MemoryRouter>
          <SemanticConventionsPage />
        </MemoryRouter>
      );

      expect(
        screen.getByRole("heading", { level: 1, name: "Convenciones semánticas" })
      ).toBeInTheDocument();
      expect(
        screen.getByRole("heading", {
          level: 2,
          name: "Cronología de las convenciones semánticas",
        })
      ).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Recursos" })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("leaves no Spanish string in English", () => {
    const spanish = new Map(flatten(semanticConventionsEs));
    const untranslated = flatten(semanticConventionsEn)
      .filter(([key, value]) => spanish.get(key) === value)
      .map(([key]) => key);

    // Only joins two counts that are translated on their own.
    expect(untranslated).toEqual(["timeline.status.summary"]);
  });
});
