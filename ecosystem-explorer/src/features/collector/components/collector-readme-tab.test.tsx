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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { useComponentReadme } from "@/hooks/use-collector-data";
import { CollectorReadmeTab } from "./collector-readme-tab";

vi.mock("@/hooks/use-collector-data", () => ({ useComponentReadme: vi.fn() }));

describe("CollectorReadmeTab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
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
});
