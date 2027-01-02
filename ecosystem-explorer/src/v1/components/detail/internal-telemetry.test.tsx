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
import { describe, expect, it, vi } from "vite-plus/test";

import type { CollectorMetric, VersionInfo } from "@/types/collector";
import { InternalTelemetry } from "./internal-telemetry";

// The comparison loads registry data through its own hooks; it has its own tests.
vi.mock(
  "@/features/collector/components/telemetry-comparison/telemetry-comparison-section",
  () => ({
    TelemetryComparisonSection: ({
      distribution,
      name,
      currentVersion,
    }: {
      distribution: string;
      name: string;
      currentVersion: string;
    }) => <div data-testid="comparison">{`${distribution}/${name}@${currentVersion}`}</div>,
  })
);

const metrics: Record<string, CollectorMetric> = {
  otelcol_receiver_accepted_spans: {
    description: "Number of spans successfully pushed into the pipeline.",
    enabled: true,
    unit: "{spans}",
    sum: { value_type: "int", monotonic: true },
  },
};

const versions: VersionInfo[] = [
  { version: "0.150.0", is_latest: true },
  { version: "0.149.0", is_latest: false },
];

function renderSection(overrides: Partial<Parameters<typeof InternalTelemetry>[0]> = {}) {
  return render(
    <InternalTelemetry
      metrics={metrics}
      distribution="core"
      name="otlpreceiver"
      versions={versions}
      currentVersion="0.150.0"
      {...overrides}
    />
  );
}

describe("InternalTelemetry", () => {
  it("shows the component's internal metrics in the current view", () => {
    renderSection();

    expect(screen.getByRole("heading", { name: "Internal Telemetry" })).toBeInTheDocument();
    expect(screen.getByText("otelcol_receiver_accepted_spans")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Current View" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.queryByTestId("comparison")).not.toBeInTheDocument();
  });

  it("starts with the metric cards collapsed", async () => {
    const user = userEvent.setup();
    renderSection();

    const card = screen.getByRole("button", { name: /otelcol_receiver_accepted_spans/ });
    expect(card).toHaveAttribute("aria-expanded", "false");

    await user.click(card);
    expect(card).toHaveAttribute("aria-expanded", "true");
  });

  it("switches to the release comparison and back", async () => {
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByRole("button", { name: "Version Comparison" }));

    expect(screen.getByTestId("comparison")).toHaveTextContent("core/otlpreceiver@0.150.0");
    expect(screen.getByRole("button", { name: "Version Comparison" })).toHaveAttribute(
      "aria-pressed",
      "true"
    );
    expect(screen.queryByText("otelcol_receiver_accepted_spans")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Current View" }));

    expect(screen.queryByTestId("comparison")).not.toBeInTheDocument();
    expect(screen.getByText("otelcol_receiver_accepted_spans")).toBeInTheDocument();
  });

  it("explains when the release list could not be loaded", async () => {
    const user = userEvent.setup();
    renderSection({ versions: undefined, versionsFailed: true });

    await user.click(screen.getByRole("button", { name: "Version Comparison" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Comparison unavailable");
    expect(screen.queryByTestId("comparison")).not.toBeInTheDocument();
  });

  it("shows a loading state while the release list loads", async () => {
    const user = userEvent.setup();
    renderSection({ versions: undefined });

    await user.click(screen.getByRole("button", { name: "Version Comparison" }));

    expect(screen.getByText("Loading comparison...")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("renders nothing when there are no internal metrics", () => {
    const { container } = renderSection({ metrics: {} });
    expect(container).toBeEmptyDOMElement();
  });
});
