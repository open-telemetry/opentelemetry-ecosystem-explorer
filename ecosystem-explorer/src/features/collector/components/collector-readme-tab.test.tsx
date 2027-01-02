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

import { useComponentReadme } from "@/hooks/use-collector-data";
import { CollectorReadmeTab } from "./collector-readme-tab";

vi.mock("@/hooks/use-collector-data", () => ({ useComponentReadme: vi.fn() }));

const README = ["```yaml", "receivers:", "```", "", "| Key |", "| --- |", "| endpoint |"].join(
  "\n"
);

/** jsdom has no layout, so this sets the width of the content and of the box around it. */
function setWidths({ content, box }: { content: number; box: number }) {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(content);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(box);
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
}

describe("CollectorReadmeTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it.each([
    ["loads", { data: null, loading: true, error: null }, "Loading component documentation..."],
    [
      "fails to load",
      { data: null, loading: false, error: new Error("404") },
      "Component documentation is not available for this version.",
    ],
  ])("says so while the README %s", (_, state, text) => {
    vi.mocked(useComponentReadme).mockReturnValue(state);
    render(<CollectorReadmeTab name="otlpreceiver" markdownHash="abc123def456" />);

    expect(screen.getByText(text)).toBeInTheDocument();
  });

  it("lets the keyboard scroll code and tables that don't fit", () => {
    setWidths({ content: 754, box: 642 });
    vi.mocked(useComponentReadme).mockReturnValue({ data: README, loading: false, error: null });
    render(<CollectorReadmeTab name="otlpreceiver" markdownHash="abc123def456" />);

    const code = screen.getByRole("group", { name: "README code" });
    expect(code).toHaveTextContent("receivers:");
    expect(code).toHaveAttribute("tabindex", "0");
    const table = screen.getByRole("group", { name: "README table" });
    expect(within(table).getByRole("table")).toBeInTheDocument();
    expect(table).toHaveAttribute("tabindex", "0");
  });

  it("treats code without a language as a block, and code in a sentence as text", () => {
    setWidths({ content: 754, box: 642 });
    const data = [
      "Set `endpoint` first.",
      "",
      "```",
      "a  b",
      "  c",
      "```",
      "",
      "    indented",
    ].join("\n");
    vi.mocked(useComponentReadme).mockReturnValue({ data, loading: false, error: null });
    render(<CollectorReadmeTab name="otlpreceiver" markdownHash="abc123def456" />);

    const blocks = screen.getAllByRole("group", { name: "README code" });
    expect(blocks.map((block) => block.textContent)).toEqual(["a  b\n  c\n", "indented\n"]);
    for (const block of blocks) expect(block).toHaveAttribute("tabindex", "0");
    const inline = screen.getByText("endpoint");
    expect(inline.closest("pre")).toBeNull();
    expect(inline).toHaveClass("px-1.5");
    expect(blocks[0].querySelector("code")).not.toHaveClass("px-1.5");
  });

  it("keeps code and tables that fit out of the Tab order", () => {
    setWidths({ content: 642, box: 642 });
    vi.mocked(useComponentReadme).mockReturnValue({ data: README, loading: false, error: null });
    const { container } = render(
      <CollectorReadmeTab name="otlpreceiver" markdownHash="abc123def456" />
    );

    expect(screen.getByRole("table")).toBeInTheDocument();
    expect(container.querySelector("[tabindex]")).toBeNull();
    expect(screen.queryByRole("group")).toBeNull();
  });
});
