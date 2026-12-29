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

import { render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect } from "vite-plus/test";

import { EcosystemsGrid } from "./ecosystems-grid";

function renderGrid() {
  return render(
    <MemoryRouter>
      <EcosystemsGrid />
    </MemoryRouter>
  );
}

describe("EcosystemsGrid", () => {
  it("labels the section via aria-labelledby pointing at the heading", () => {
    renderGrid();
    const section = screen.getByRole("region", { name: "Ecosystems" });
    expect(section).toHaveAttribute("aria-labelledby", "ecosystems-grid-title");
    expect(screen.getByRole("heading", { level: 2, name: "Ecosystems" })).toHaveAttribute(
      "id",
      "ecosystems-grid-title"
    );
  });

  it.each([
    ["OpenTelemetry Collector", "/collector"],
    ["OpenTelemetry Java Agent", "/java-agent"],
    ["OpenTelemetry Python Instrumentation", "/python/instrumentation"],
    ["OpenTelemetry JavaScript Instrumentation", "/javascript/instrumentation"],
    ["Semantic conventions", "/semantic-conventions"],
  ])("links the %s card to %s", (name, href) => {
    renderGrid();
    const card = screen.getByRole("heading", { level: 3, name }).closest("a");
    expect(card).toHaveAttribute("href", href);
  });

  it("shows no counts, versions or stability on any card", () => {
    const { container } = renderGrid();
    const cards = container.querySelector(".td-ecosystems-grid__cards")!;
    expect(cards.textContent).not.toMatch(/\d/);
    expect(cards.textContent).not.toMatch(/stable|updated this week/i);
  });

  it("renders one unlinked card naming the ecosystems that have no pages yet", () => {
    const { container } = renderGrid();
    const cards = container.querySelectorAll(".td-ecosystem-card--placeholder");
    expect(cards).toHaveLength(1);
    const card = cards[0] as HTMLElement;
    expect(
      within(card).getByRole("heading", { level: 3, name: "Not in the explorer yet" })
    ).toBeInTheDocument();
    expect(card).toHaveTextContent("Go and .NET");
    expect(card.closest("a")).toBeNull();
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
  });

  it("links 'View all projects' to opentelemetry.io with target=_blank and rel=noopener noreferrer", () => {
    renderGrid();
    const link = screen.getByRole("link", { name: /View all projects/i });
    expect(link).toHaveAttribute("href", "https://opentelemetry.io/ecosystem/");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});
