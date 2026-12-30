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
import { afterEach, describe, expect, it } from "vite-plus/test";
import { SITE_NAME, SITE_ORIGIN } from "@/lib/seo/constants";
import { NotFoundPage } from "./not-found-page";

const metaContent = (attr: "name" | "property", key: string) =>
  document.head.querySelector(`meta[${attr}="${key}"]`)?.getAttribute("content");

afterEach(() => {
  document.head.innerHTML = "";
  document.title = "";
});

describe("NotFoundPage", () => {
  it("renders the 404 heading, description, and home link", () => {
    render(
      <MemoryRouter initialEntries={["/does-not-exist"]}>
        <NotFoundPage />
      </MemoryRouter>
    );

    expect(
      screen.getByRole("heading", { name: "404 - Page Not Found", level: 1 })
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Return to Home" })).toHaveAttribute("href", "/");
  });

  it("updates document SEO metadata on client-side unmatched routes", () => {
    document.title = "Previous Route — OpenTelemetry Ecosystem Explorer";

    render(
      <MemoryRouter initialEntries={["/does-not-exist"]}>
        <NotFoundPage />
      </MemoryRouter>
    );

    const expectedTitle = `404 - Page Not Found — ${SITE_NAME}`;
    const expectedDescription =
      "The page you're looking for doesn't exist. You may have mistyped the address or the page may have moved.";

    expect(document.title).toBe(expectedTitle);
    expect(metaContent("name", "description")).toBe(expectedDescription);
    expect(metaContent("property", "og:title")).toBe(expectedTitle);
    expect(metaContent("property", "og:description")).toBe(expectedDescription);
    expect(metaContent("property", "og:url")).toBe(`${SITE_ORIGIN}/does-not-exist`);
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      `${SITE_ORIGIN}/does-not-exist`
    );
  });
});
