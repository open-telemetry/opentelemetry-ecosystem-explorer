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
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vite-plus/test";
import { InstallSection } from "./install-section";

const COMMAND = "npm install @opentelemetry/instrumentation-redis@0.70.0";

function renderSection() {
  render(
    <InstallSection
      id="install"
      title="Install"
      description="Install this release."
      command={COMMAND}
      copyLabel="Copy command"
      className="extra"
    />
  );
  return screen.getByRole("region", { name: "Install" });
}

describe("InstallSection", () => {
  it("renders a labelled section that can be linked to", () => {
    const section = renderSection();

    expect(section).toHaveAttribute("id", "install");
    expect(section).toHaveClass("td-detail-section", "extra");
    expect(within(section).getByRole("heading", { level: 2, name: "Install" })).toBeVisible();
    expect(within(section).getByText("Install this release.")).toBeInTheDocument();
    expect(within(section).getByText(COMMAND)).toBeInTheDocument();
  });

  it("copies the command", async () => {
    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    renderSection();

    await user.click(screen.getByRole("button", { name: "Copy command" }));

    expect(writeText).toHaveBeenCalledWith(COMMAND);
    expect(await screen.findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });
});
