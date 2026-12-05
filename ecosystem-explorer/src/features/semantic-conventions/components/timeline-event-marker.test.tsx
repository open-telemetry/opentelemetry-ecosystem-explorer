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
import { describe, expect, it, vi } from "vite-plus/test";
import type { TimelineEvent } from "../types";
import type { LaidOutMarker } from "../utils/timeline-layout";
import { TimelineEventMarker } from "./timeline-event-marker";

const RELEASE_EVENT: TimelineEvent = {
  id: "http-stable",
  lane: "http",
  revision: "semantic-conventions@v1.23.0",
  type: "stability",
  short: "Core stable",
  title: "Core HTTP semantic conventions stabilize",
  detail: "HTTP stable detail.",
  source: "https://example.com/http-stable",
  major: true,
  date: "2023-11-03",
};

const SPEC_PR_EVENT: TimelineEvent = {
  id: "http-origin",
  lane: "http",
  revision: {
    source: "opentelemetry-specification",
    commit: "4ac49aa1e86633887f49ab1f58221b78b4888e24",
  },
  pullRequest: 82,
  type: "domain",
  short: "HTTP enters the spec",
  title: "HTTP client and server conventions enter the specification",
  detail: "HTTP detail.",
  source: "https://example.com/http-origin",
  major: true,
  date: "2020-06-23",
};

function renderMarker(event: TimelineEvent, selected = false) {
  const marker: LaidOutMarker = { event, x: 0, left: 0, top: 0, row: 0 };
  render(
    <TimelineEventMarker marker={marker} selected={selected} locale="en" onSelect={vi.fn()} />
  );
  return screen.getByRole("button");
}

function visibleText(element: HTMLElement) {
  return (element.textContent ?? "").replace(/\s+/g, " ").trim();
}

describe("TimelineEventMarker", () => {
  it("starts the accessible name with the visible label, then adds the full title", () => {
    const button = renderMarker(RELEASE_EVENT);

    expect(visibleText(button)).toBe("Core stable Nov 2023 · v1.23.0");
    expect(button).toHaveAccessibleName(
      "Core stable Nov 2023 · v1.23.0, Core HTTP semantic conventions stabilize"
    );
  });

  it("keeps the visible label in the accessible name for spec PR references", () => {
    const button = renderMarker(SPEC_PR_EVENT);

    expect(visibleText(button)).toBe("HTTP enters the spec Jun 2020 · spec PR #82");
    expect(button.getAttribute("aria-label")?.startsWith(visibleText(button))).toBe(true);
  });

  it("paints selected text with the primary foreground token instead of fixed white", () => {
    const button = renderMarker(RELEASE_EVENT, true);

    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveClass("bg-primary", "text-primary-foreground");
    expect(button.className).not.toMatch(/\btext-white\b/);
    expect(screen.getByText("Nov 2023 · v1.23.0")).toHaveClass("text-primary-foreground/90");
  });
});
