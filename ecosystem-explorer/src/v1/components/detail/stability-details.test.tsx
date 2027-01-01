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
import i18n from "i18next";
import { describe, it, expect } from "vite-plus/test";

import { StabilityDetails } from "./stability-details";

describe("StabilityDetails", () => {
  it("maps each signal to its stability level and describes the levels in use", () => {
    render(<StabilityDetails stability={{ beta: ["traces", "metrics"], alpha: ["logs"] }} />);

    expect(screen.getByRole("heading", { name: "Stability Levels" })).toBeInTheDocument();

    const table = screen.getByRole("table", { name: "Stability Levels" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent)
    ).toEqual(["Traces", "Metrics", "Logs"]);
    expect(
      within(table)
        .getAllByRole("cell")
        .map((td) => td.textContent)
    ).toEqual(["Beta", "Beta", "Alpha"]);

    expect(screen.getByRole("heading", { name: "Stability Legend" })).toBeInTheDocument();
    const legend = screen.getAllByRole("listitem");
    expect(legend).toHaveLength(2);
    expect(legend[0]).toHaveTextContent(/Beta/);
    expect(legend[0]).toHaveTextContent("Same as Alpha, but the configuration options");
    expect(legend[1]).toHaveTextContent(/Alpha/);
  });

  it("shows every level of a signal declared at multiple levels", () => {
    render(<StabilityDetails stability={{ beta: ["traces", "metrics"], alpha: ["metrics"] }} />);

    const [traces, metrics] = screen.getAllByRole("cell");
    expect(within(traces).getByText("Beta")).toBeInTheDocument();
    expect(within(traces).queryByText("Alpha")).not.toBeInTheDocument();
    expect(within(metrics).getByText("Beta")).toBeInTheDocument();
    expect(within(metrics).getByText("Alpha")).toBeInTheDocument();
  });

  it("makes the scrollable table reachable from the keyboard", () => {
    render(<StabilityDetails stability={{ beta: ["traces"] }} />);

    const scroller = screen.getByRole("group", { name: "Stability Levels" });
    expect(scroller).toHaveAttribute("tabindex", "0");
    expect(within(scroller).getByRole("table")).toBeInTheDocument();
  });

  it("translates known signal names and falls back to the registry name", async () => {
    const collectorEs = await import("../../../../public/locales/es/collector.json");
    i18n.addResourceBundle("es", "collector", collectorEs.default, true, true);
    await i18n.changeLanguage("es");

    try {
      render(<StabilityDetails stability={{ beta: ["traces", "metrics", "entity_events"] }} />);

      expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
        "Trazas",
        "Métricas",
        "entity events",
      ]);
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("translates connector pairs and the extension signal", async () => {
    const collectorEs = await import("../../../../public/locales/es/collector.json");
    i18n.addResourceBundle("es", "collector", collectorEs.default, true, true);
    await i18n.changeLanguage("es");

    try {
      render(
        <StabilityDetails
          stability={{ alpha: ["logs_to_metrics", "traces_to_foo"], beta: ["extension"] }}
        />
      );

      expect(screen.getAllByRole("columnheader").map((th) => th.textContent)).toEqual([
        "Registros → Métricas",
        "traces to foo",
        "Extensión",
      ]);
    } finally {
      await i18n.changeLanguage("en");
    }
  });

  it("labels connector pairs from the English badge labels", () => {
    render(<StabilityDetails stability={{ alpha: ["logs_to_metrics"], beta: ["extension"] }} />);

    expect(screen.getByRole("columnheader", { name: "Logs → Metrics" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Extension" })).toBeInTheDocument();
  });

  it("replaces underscores in signal names", () => {
    render(<StabilityDetails stability={{ development: ["entity_events"] }} />);

    expect(screen.getByRole("columnheader", { name: "entity events" })).toBeInTheDocument();
    expect(screen.getByText("In Development", { selector: "td span" })).toBeInTheDocument();
  });

  it("skips legend entries for levels without a description", () => {
    render(<StabilityDetails stability={{ experimental: ["traces"] }} />);

    expect(screen.getByText("experimental", { selector: "td span" })).toBeInTheDocument();
    expect(screen.queryByRole("listitem")).not.toBeInTheDocument();
  });

  it.each([[undefined], [{}]])("shows the empty state for %j", (stability) => {
    render(<StabilityDetails stability={stability} />);

    expect(
      screen.getByText("No stability information available for this version.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
