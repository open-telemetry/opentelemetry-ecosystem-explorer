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
import userEvent from "@testing-library/user-event";
import { describe, it, expect, beforeEach } from "vite-plus/test";
import i18n from "i18next";
import { ThemeProvider } from "@/theme-context";
import { ThemeToggle } from "./theme-toggle";
import layoutEs from "../../../../public/locales/es/layout.json";

function renderToggle() {
  return render(
    <ThemeProvider>
      <ThemeToggle />
    </ThemeProvider>
  );
}

describe("ThemeToggle", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("data-theme");
  });

  it("renders an auto-mode trigger labelled for accessibility", () => {
    renderToggle();
    expect(screen.getByRole("button", { name: /toggle theme \(auto\)/i })).toBeInTheDocument();
  });

  it("opens a menu with Light, Dark, and Auto options", async () => {
    renderToggle();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /toggle theme/i }));

    expect(await screen.findByRole("menuitem", { name: /light/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /dark/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /auto/i })).toBeInTheDocument();
  });

  it("selecting Light applies data-theme=light and updates the trigger label", async () => {
    renderToggle();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /toggle theme/i }));
    await user.click(await screen.findByRole("menuitem", { name: /light/i }));

    expect(document.documentElement.dataset.theme).toBe("light");
    expect(screen.getByRole("button", { name: /toggle theme \(light\)/i })).toBeInTheDocument();
  });

  it("selecting Dark applies data-theme=dark", async () => {
    renderToggle();
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: /toggle theme/i }));
    await user.click(await screen.findByRole("menuitem", { name: /dark/i }));

    expect(document.documentElement.dataset.theme).toBe("dark");
  });

  it("renders the Spanish trigger and menu when the language is switched", async () => {
    i18n.addResourceBundle("es", "layout", layoutEs);
    await i18n.changeLanguage("es");

    try {
      renderToggle();
      const user = userEvent.setup();
      const trigger = screen.getByRole("button", { name: "Alternar tema (Automático)" });

      await user.click(trigger);
      expect(await screen.findByRole("menuitem", { name: "Claro" })).toBeInTheDocument();
      expect(screen.getByRole("menuitem", { name: "Automático" })).toBeInTheDocument();
      await user.click(screen.getByRole("menuitem", { name: "Oscuro" }));

      expect(trigger).toHaveAccessibleName("Alternar tema (Oscuro)");
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
