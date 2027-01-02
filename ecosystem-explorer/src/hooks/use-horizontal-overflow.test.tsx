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

import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { useHorizontalOverflow } from "./use-horizontal-overflow";

let resize: () => void;
const observe = vi.fn();
const disconnect = vi.fn();

/** jsdom has no layout, so this sets the width of the content and of the box around it. */
function setWidths({ content, box }: { content: number; box: number }) {
  vi.spyOn(Element.prototype, "scrollWidth", "get").mockReturnValue(content);
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(box);
}

function Box({ shown = true }: { shown?: boolean }) {
  const { ref, overflows } = useHorizontalOverflow();
  return shown ? (
    <div ref={ref} data-testid="box">
      <p>{overflows ? "overflows" : "fits"}</p>
    </div>
  ) : null;
}

describe("useHorizontalOverflow", () => {
  beforeEach(() => {
    observe.mockClear();
    disconnect.mockClear();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe = observe;
        disconnect = disconnect;
        constructor(callback: () => void) {
          resize = callback;
        }
      }
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("follows the width of the box and of its content", () => {
    setWidths({ content: 754, box: 642 });
    render(<Box />);
    const box = screen.getByTestId("box");
    expect(observe.mock.calls).toEqual([[box], [box.firstElementChild]]);

    act(() => resize());
    expect(box).toHaveTextContent("overflows");

    setWidths({ content: 642, box: 642 });
    act(() => resize());
    expect(box).toHaveTextContent("fits");
  });

  it("watches a box that appears later and stops when it goes away", () => {
    const { rerender } = render(<Box shown={false} />);
    expect(observe).not.toHaveBeenCalled();

    rerender(<Box />);
    expect(observe).toHaveBeenCalledTimes(2);

    rerender(<Box shown={false} />);
    expect(disconnect).toHaveBeenCalledTimes(1);
  });
});
