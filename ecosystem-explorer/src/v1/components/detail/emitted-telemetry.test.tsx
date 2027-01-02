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
import { describe, it, expect } from "vite-plus/test";

import type { CollectorMetric } from "@/types/collector";
import { EmittedTelemetry } from "./emitted-telemetry";

const metrics: Record<string, CollectorMetric> = {
  otelcol_receiver_refused_spans: {
    description: "Spans that could not be pushed into the pipeline.",
    enabled: true,
    unit: "{spans}",
    sum: { value_type: "int", monotonic: true },
  },
  otelcol_process_memory_rss: {
    description: "Total physical memory (resident set size).",
    enabled: false,
    unit: "By",
    stability: "deprecated",
    gauge: { value_type: "int" },
  },
  otelcol_exporter_queue_latency: {
    description: "Time spent in the queue.",
    enabled: true,
    unit: "",
    histogram: { value_type: "double" },
  },
  custom_untyped: {
    description: "",
    enabled: true,
    unit: "1",
  },
};

describe("EmittedTelemetry", () => {
  it("lists each metric with its type, unit, default and description", () => {
    render(<EmittedTelemetry metrics={metrics} />);

    expect(screen.getByRole("heading", { name: "Emitted Telemetry" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Emitted Telemetry" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent)
    ).toEqual(["Metric", "Type", "Unit", "Stability", "Default", "Description"]);

    const row = within(table).getByRole("row", { name: /otelcol_receiver_refused_spans/ });
    expect(within(row).getByText("Sum")).toBeInTheDocument();
    expect(within(row).getByText("{spans}")).toBeInTheDocument();
    expect(within(row).getByText("Enabled")).toBeInTheDocument();
    expect(
      within(row).getByText("Spans that could not be pushed into the pipeline.")
    ).toBeInTheDocument();

    const gauge = within(table).getByRole("row", { name: /otelcol_process_memory_rss/ });
    expect(within(gauge).getByText("Gauge")).toBeInTheDocument();
    expect(within(gauge).getByText("By")).toBeInTheDocument();
    expect(within(gauge).getByText("Deprecated")).toHaveClass("td-pill--deprecated");
    expect(within(gauge).getByText("Disabled (opt-in)")).toBeInTheDocument();

    const histogram = within(table).getByRole("row", { name: /otelcol_exporter_queue_latency/ });
    expect(within(histogram).getByText("Histogram")).toBeInTheDocument();
  });

  it("sorts metrics by name and falls back for missing type, unit, stability and description", () => {
    render(<EmittedTelemetry metrics={metrics} />);

    const rows = screen.getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual([
      "custom_untyped",
      "otelcol_exporter_queue_latency",
      "otelcol_process_memory_rss",
      "otelcol_receiver_refused_spans",
    ]);

    const untyped = rows[0];
    expect(within(untyped).getAllByText("—")).toHaveLength(3);
    // An empty unit means dimensionless.
    expect(within(rows[1]).getByText("1")).toBeInTheDocument();
  });

  it("keeps the scrolling wrapper keyboard reachable", () => {
    render(<EmittedTelemetry metrics={metrics} />);

    expect(screen.getByRole("group", { name: "Emitted Telemetry" })).toHaveAttribute(
      "tabindex",
      "0"
    );
  });

  it("renders nothing when the component emits no metrics", () => {
    const { container } = render(<EmittedTelemetry metrics={{}} />);
    expect(container).toBeEmptyDOMElement();
  });
});
