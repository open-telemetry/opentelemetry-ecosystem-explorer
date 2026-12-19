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
import { act, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it, vi } from "vite-plus/test";
import { LegacyApp } from "@/LegacyApp";
import { ThemeProvider } from "@/theme-context";
import { V1App } from "@/v1/V1App";

vi.mock("@/lib/search", () => ({
  search: vi.fn().mockResolvedValue([]),
}));

async function renderApp(app: React.ReactNode, path: string) {
  render(
    <ThemeProvider>
      <MemoryRouter initialEntries={[path]}>{app}</MemoryRouter>
    </ThemeProvider>
  );
  // A first visit imports its lazy page; flush the import and the suspended transition.
  await act(async () => {
    await vi.dynamicImportSettled();
  });
}

describe("/search route", () => {
  it("serves the results page in V1", async () => {
    await renderApp(<V1App />, "/search?q=kafka");

    expect(
      await screen.findByRole("heading", { level: 1, name: 'Results for "kafka"' })
    ).toBeInTheDocument();
  });

  it("stays a 404 in LegacyApp, which has no GlobalSearch to link to it", async () => {
    await renderApp(<LegacyApp />, "/search?q=kafka");

    expect(
      await screen.findByRole("heading", { level: 1, name: "404 - Page Not Found" })
    ).toBeInTheDocument();
  });
});
