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
import { describe, it, expect } from "vite-plus/test";

import { DistributionAvailability } from "./distribution-availability";

describe("DistributionAvailability", () => {
  it("renders a card per distribution with its docker pull command and docs link", () => {
    render(<DistributionAvailability distributions={["core", "contrib"]} />);

    expect(screen.getByRole("heading", { name: "Distribution Availability" })).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "OpenTelemetry Collector Core" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "OpenTelemetry Collector Contrib" })
    ).toBeInTheDocument();
    expect(screen.getByRole("list")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getByText("docker pull otel/opentelemetry-collector:latest")).toBeInTheDocument();
    expect(
      screen.getByText("docker pull otel/opentelemetry-collector-contrib:latest")
    ).toBeInTheDocument();

    const links = screen.getAllByRole("link", { name: /View Documentation/ });
    expect(links).toHaveLength(2);
    expect(links[0]).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-collector"
    );
    expect(links[0]).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("omits the command for a distribution without a known image", () => {
    render(<DistributionAvailability distributions={["my-distro"]} />);

    expect(screen.getByRole("heading", { name: "my-distro" })).toBeInTheDocument();
    expect(screen.queryByText(/docker pull/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /View Documentation/ })).toHaveAttribute(
      "href",
      "https://opentelemetry.io/docs/collector/installation/"
    );
  });

  it.each([[undefined], [[]]])("shows the empty state for %j", (distributions) => {
    render(<DistributionAvailability distributions={distributions} />);

    expect(
      screen.getByText("No distribution information is currently available for this component.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
