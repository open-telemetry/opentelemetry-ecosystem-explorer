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
import { SwitchPill } from "./switch-pill";

function knob() {
  const thumb = screen.getByRole("switch").querySelector("span");
  if (!thumb) throw new Error("SwitchPill rendered no thumb");
  return thumb;
}

describe("SwitchPill", () => {
  it("draws the checked thumb in the primary foreground color on the primary track", () => {
    render(<SwitchPill checked onClick={vi.fn()} ariaLabel="Enabled" />);

    expect(screen.getByRole("switch")).toHaveClass("bg-primary");
    expect(knob()).toHaveClass("bg-primary-foreground");
    expect(knob()).not.toHaveClass("bg-white");
  });

  it("keeps a white thumb on the unchecked track", () => {
    render(<SwitchPill checked={false} onClick={vi.fn()} ariaLabel="Enabled" />);

    expect(screen.getByRole("switch")).toHaveClass("bg-border");
    expect(knob()).toHaveClass("bg-white");
  });
});
