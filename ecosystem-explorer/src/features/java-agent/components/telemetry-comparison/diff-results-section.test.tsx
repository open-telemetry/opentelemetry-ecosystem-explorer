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
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { AttributeChanges, TelemetryDiffResult } from "@/types/javaagent";
import { DiffResultsSection } from "./diff-results-section";

const attributes: AttributeChanges = {
  added: [{ name: "service.peer.name", type: "STRING" }],
  removed: [{ name: "peer.service", type: "STRING" }],
  changed: [],
};

const histogram = {
  description: "A histogram.",
  data_type: "HISTOGRAM",
  instrument: "histogram",
  unit: "s",
} as const;

const diffResult: TelemetryDiffResult = {
  metrics: [
    { status: "added", metric: { name: "http.server.request.duration", ...histogram } },
    {
      status: "changed",
      metric: { name: "http.client.request.duration", ...histogram },
      changes: { attributes },
    },
  ],
  spans: [
    { status: "added", span: { span_kind: "SERVER" } },
    { status: "changed", span: { span_kind: "CLIENT" }, changes: { attributes } },
  ],
};

/** jsdom has no layout, so this sets the width of each table and of the box around it. */
function setWidths({ table, box }: { table: number; box: number }) {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(table);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(box);
}

describe("DiffResultsSection (java agent)", () => {
  beforeEach(() => {
    // Reports the size once, right away, as browsers do.
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe: () => void;
        constructor(callback: () => void) {
          this.observe = callback;
        }
        disconnect() {}
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["http.client.request.duration", "CLIENT Span"])(
    "lets the keyboard scroll the attribute changes of %s when they don't fit",
    (name) => {
      setWidths({ table: 405, box: 230 });
      render(<DiffResultsSection diffResult={diffResult} />);

      const group = screen.getByRole("group", { name: `Attribute changes of ${name}` });
      expect(group).toHaveClass("overflow-x-auto");
      expect(group).toHaveAttribute("tabindex", "0");
      expect(within(group).getByRole("table")).toBeInTheDocument();
    }
  );

  it("keeps attribute changes that fit out of the Tab order", () => {
    setWidths({ table: 490, box: 490 });
    render(<DiffResultsSection diffResult={diffResult} />);

    const groups = screen.getAllByRole("group");
    expect(groups).toHaveLength(2);
    for (const group of groups) expect(group).not.toHaveAttribute("tabindex");
  });

  // jsdom has no layout, so this reads the classes that decide the column count.
  it("puts spans next to metrics by the width of the section, not only of the window", () => {
    const { container } = render(<DiffResultsSection diffResult={diffResult} />);

    const grids = container.querySelectorAll(".grid");
    expect(grids).toHaveLength(2);
    for (const grid of grids) {
      expect(grid).toHaveClass("grid-cols-1", "lg:@5xl:grid-cols-2");
      expect(grid.closest(".\\@container")).not.toBeNull();
    }
  });
});
