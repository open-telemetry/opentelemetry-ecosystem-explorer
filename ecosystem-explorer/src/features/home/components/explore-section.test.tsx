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
import { MemoryRouter } from "react-router-dom";
import { describe, expect, it } from "vite-plus/test";
import { ExploreSection } from "./explore-section";

describe("ExploreSection", () => {
  it("links to every ecosystem, including the Python catalogue", () => {
    render(
      <MemoryRouter>
        <ExploreSection />
      </MemoryRouter>
    );

    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/java-agent",
      "/collector",
      "/python/instrumentation",
      "/ruby/components",
      "/semantic-conventions",
    ]);
    expect(
      screen.getByRole("heading", { name: "OpenTelemetry Python Instrumentation" })
    ).toBeInTheDocument();
    // The icon is decorative, so it must not add untranslated text to the link's name.
    expect(screen.getByRole("link", { name: /Python/ })).not.toHaveAccessibleName(/Icon/);
  });
});
