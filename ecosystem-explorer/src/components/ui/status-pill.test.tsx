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
import { describe, it, expect } from "vite-plus/test";
import { StatusPill, type Stability } from "./status-pill";

// Locked color mapping per decision-log 2026-05-06.
// Each entry pins the base text class (light theme) and the dark-mode override
// against the rendered span's className. JSDOM does not evaluate Tailwind's
// `dark:` modifier, so these are static-string assertions on the className —
// they verify wiring, not visual output.
const VARIANTS: ReadonlyArray<{
  stability: Stability;
  label: string;
  base: string;
  dark: string;
}> = [
  {
    stability: "development",
    label: "Development",
    base: "text-slate-600",
    dark: "dark:text-slate-300",
  },
  { stability: "alpha", label: "Alpha", base: "text-orange-800", dark: "dark:text-orange-400" },
  { stability: "beta", label: "Beta", base: "text-blue-700", dark: "dark:text-blue-300" },
  { stability: "stable", label: "Stable", base: "text-green-800", dark: "dark:text-green-400" },
  { stability: "deprecated", label: "Deprecated", base: "text-red-700", dark: "dark:text-red-300" },
  {
    stability: "unmaintained",
    label: "Unmaintained",
    base: "text-red-700",
    dark: "dark:text-red-300",
  },
];

describe("StatusPill", () => {
  it.each(VARIANTS)(
    "renders $stability with $label label and $base + $dark classes",
    ({ stability, label, base, dark }) => {
      render(<StatusPill stability={stability} />);
      const pill = screen.getByText(label);
      expect(pill.className).toContain(base);
      expect(pill.className).toContain(dark);
    }
  );

  it("renders deprecated and unmaintained with distinct labels but the same red classes", () => {
    render(
      <>
        <StatusPill stability="deprecated" />
        <StatusPill stability="unmaintained" />
      </>
    );
    const deprecated = screen.getByText("Deprecated");
    const unmaintained = screen.getByText("Unmaintained");
    expect(deprecated).not.toBe(unmaintained);
    expect(deprecated.className).toContain("text-red-700");
    expect(deprecated.className).toContain("dark:text-red-300");
    expect(unmaintained.className).toContain("text-red-700");
    expect(unmaintained.className).toContain("dark:text-red-300");
  });

  it("forwards className to the rendered element", () => {
    render(<StatusPill stability="stable" className="custom-class" />);
    expect(screen.getByText("Stable").className).toContain("custom-class");
  });

  // Labels resolve through `common:stability.*`: render in Spanish and assert
  // the translated label appears.
  it("renders the Spanish label when the language is switched", async () => {
    const commonEs = await import("../../../public/locales/es/common.json");
    i18n.addResourceBundle("es", "common", commonEs.default, true, true);
    await i18n.changeLanguage("es");

    try {
      render(<StatusPill stability="stable" />);
      expect(screen.getByText(i18n.t("stability.stable", { ns: "common" }))).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
