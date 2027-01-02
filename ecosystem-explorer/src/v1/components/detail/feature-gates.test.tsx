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
import { describe, expect, it } from "vite-plus/test";

import type { FeatureGate } from "@/types/collector";
import { FeatureGates } from "./feature-gates";

const gates: FeatureGate[] = [
  {
    id: "receiver.kafka.UseFranzGo",
    stage: "stable",
    description: "Use the `franz-go` client library.",
    from_version: "0.120.0",
    to_version: "0.150.0",
    reference_url: "https://github.com/open-telemetry/opentelemetry-collector-contrib/issues/1",
  },
  {
    id: "receiver.kafka.LegacyMode",
    stage: "deprecated",
    from_version: "0.100.0",
    to_version: "0.140.0",
    reference_url: "javascript:alert(1)",
  },
  { id: "receiver.kafka.Bare", stage: "alpha" },
];

describe("FeatureGates", () => {
  it("lists each gate with its stage, lifecycle, description and reference", () => {
    render(<FeatureGates featureGates={gates} />);

    expect(screen.getByRole("heading", { name: "Feature Gates" })).toBeInTheDocument();
    const table = screen.getByRole("table", { name: "Feature Gates" });
    expect(
      within(table)
        .getAllByRole("columnheader")
        .map((th) => th.textContent)
    ).toEqual(["Gate", "Stage", "Lifecycle", "Description"]);

    const row = within(table).getByRole("row", { name: /receiver\.kafka\.UseFranzGo/ });
    expect(within(row).getByText("Stable")).toHaveClass("td-pill--stable");
    expect(within(row).getByText("Introduced in 0.120.0")).toBeInTheDocument();
    expect(within(row).getByText("Removal planned in 0.150.0")).toBeInTheDocument();
    expect(within(row).getByText("franz-go").tagName).toBe("CODE");
    expect(within(row).getByRole("link", { name: "Reference" })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector-contrib/issues/1"
    );
  });

  it("words the end of a deprecated gate's lifecycle as its removal", () => {
    render(<FeatureGates featureGates={gates} />);

    const row = screen.getByRole("row", { name: /receiver\.kafka\.LegacyMode/ });
    expect(within(row).getByText("Deprecated")).toHaveClass("td-pill--deprecated");
    expect(within(row).getByText("Removal planned in 0.140.0")).toBeInTheDocument();
    expect(within(row).queryByText(/Deprecated in/)).not.toBeInTheDocument();
  });

  it("only links http(s) references", () => {
    render(<FeatureGates featureGates={gates} />);

    const row = screen.getByRole("row", { name: /receiver\.kafka\.LegacyMode/ });
    expect(within(row).queryByRole("link")).not.toBeInTheDocument();
  });

  it("falls back to dashes for a gate with no versions or description", () => {
    render(<FeatureGates featureGates={gates} />);

    const row = screen.getByRole("row", { name: /receiver\.kafka\.Bare/ });
    expect(within(row).getAllByText("—")).toHaveLength(2);
  });

  it("keeps the scrolling wrapper keyboard reachable", () => {
    render(<FeatureGates featureGates={gates} />);

    expect(screen.getByRole("group", { name: "Feature Gates" })).toHaveAttribute("tabindex", "0");
  });

  it("renders nothing when there are no gates", () => {
    const { container } = render(<FeatureGates featureGates={[]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
