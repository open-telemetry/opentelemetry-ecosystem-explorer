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
import { describe, expect, it } from "vite-plus/test";

import { renderInlineMarkdown } from "./render-inline-markdown";

function renderText(text: string) {
  return render(<p>{renderInlineMarkdown(text)}</p>).container;
}

describe("renderInlineMarkdown", () => {
  it("renders an absolute link that opens safely in a new tab", () => {
    const container = renderText("Queries the [statistics collector](https://example.com/stats).");

    const link = screen.getByRole("link", { name: "statistics collector" });
    expect(link).toHaveAttribute("href", "https://example.com/stats");
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(container).toHaveTextContent("Queries the statistics collector.");
  });

  it.each(["../../docs/rfcs/batching-migration.md", "javascript:alert(1)", "mailto:a@example.com"])(
    "shows only the text of a link to %s",
    (href) => {
      const container = renderText(`See the [migration RFC](${href}) for details.`);

      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(container).toHaveTextContent("See the migration RFC for details.");
    }
  );

  it("renders links and inline code in the same text", () => {
    const container = renderText(
      "Uses the [golang mongo driver](https://example.com/driver) and the `dbStats` command."
    );

    expect(screen.getByRole("link", { name: "golang mongo driver" })).toBeInTheDocument();
    expect(screen.getByText("dbStats", { selector: "code" })).toBeInTheDocument();
    expect(container).toHaveTextContent("Uses the golang mongo driver and the dbStats command.");
  });

  it("renders inline code inside the link text", () => {
    renderText("Use the [`queue_batch` processor](https://example.com/queue) instead.");

    const link = screen.getByRole("link", { name: "queue_batch processor" });
    expect(link.querySelector("code")).toHaveTextContent("queue_batch");
  });

  it("keeps parentheses that belong to the URL", () => {
    const container = renderText(
      "Runs a [Redfish](https://en.wikipedia.org/wiki/Redfish_(specification)) API."
    );

    expect(screen.getByRole("link", { name: "Redfish" })).toHaveAttribute(
      "href",
      "https://en.wikipedia.org/wiki/Redfish_(specification)"
    );
    expect(container).toHaveTextContent("Runs a Redfish API.");
  });

  it("accepts a space before the URL", () => {
    renderText("Receives [OTLP]( https://example.com/otlp.md) via gRPC.");

    expect(screen.getByRole("link", { name: "OTLP" })).toHaveAttribute(
      "href",
      "https://example.com/otlp.md"
    );
  });
});
