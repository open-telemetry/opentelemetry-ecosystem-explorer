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

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";
import { JavascriptListPageV1 } from "@/v1/features/javascript/javascript-list-page";

beforeAll(() => installFetchInterceptor());
afterAll(() => uninstallFetchInterceptor());

function renderIntegration(initialEntry = "/javascript/instrumentation") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/javascript/instrumentation" element={<JavascriptListPageV1 />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("JavascriptListPageV1 — integration", () => {
  it("loads the real JavaScript database and filters by browser platform and module_names", async () => {
    const user = userEvent.setup();
    renderIntegration();

    await waitFor(() => {
      expect(screen.getByText(/Showing \d+ of \d+ \(\d+ total\)/)).toBeInTheDocument();
    });

    expect(
      screen.getByRole("link", { name: "@opentelemetry/browser-instrumentation" })
    ).toHaveAttribute("href", "/javascript/instrumentation/browser-instrumentation");

    await user.click(screen.getByRole("checkbox", { name: /Browser/i }));
    await waitFor(() => {
      expect(screen.getByText(/Showing 6 of 6 \(\d+ total\)/)).toBeInTheDocument();
    });

    const search = screen.getByRole("searchbox", { name: "Search" });
    await user.type(search, "web-vitals");
    await waitFor(() => {
      expect(screen.getByText(/Showing 1 of 1 \(\d+ total\)/)).toBeInTheDocument();
    });
    expect(screen.getByText("Matched modules: web-vitals")).toBeInTheDocument();
  });
});
