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
import i18n from "i18next";
import { describe, it, expect, vi } from "vite-plus/test";
import { ErrorBoundary } from "./error-boundary";
import * as chunkReload from "@/lib/chunk-reload";

function ThrowingComponent({
  shouldThrow,
  message = "Test error",
}: {
  shouldThrow: boolean;
  message?: string;
}) {
  if (shouldThrow) {
    throw new Error(message);
  }
  return <div>Child content</div>;
}

describe("ErrorBoundary", () => {
  it("renders children when there is no error", () => {
    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={false} />
      </ErrorBoundary>
    );
    expect(screen.getByText("Child content")).toBeInTheDocument();
  });

  it("renders default fallback UI when a child throws", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByRole("alert")).toBeInTheDocument();
    expect(screen.getByText("Something went wrong")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Refresh page" })).toBeInTheDocument();

    consoleError.mockRestore();
  });

  it("renders the default fallback in Spanish when the language is switched", async () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const commonEs = await import("../../../public/locales/es/common.json");
    i18n.addResourceBundle("es", "common", commonEs.default, true, true);
    await i18n.changeLanguage("es");

    try {
      render(
        <ErrorBoundary>
          <ThrowingComponent shouldThrow={true} />
        </ErrorBoundary>
      );

      expect(screen.getByRole("alert")).toBeInTheDocument();
      expect(screen.getByText("Algo salió mal")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Recargar página" })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
      consoleError.mockRestore();
    }
  });

  it("renders custom fallback when provided and a child throws", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary fallback={<div>Custom fallback</div>}>
        <ThrowingComponent shouldThrow={true} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Custom fallback")).toBeInTheDocument();
    expect(screen.queryByText("Something went wrong")).not.toBeInTheDocument();

    consoleError.mockRestore();
  });

  it("reloads instead of logging when a lazy chunk fails to load", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.spyOn(chunkReload, "reloadForChunkError").mockReturnValue(true);
    try {
      render(
        <ErrorBoundary>
          <ThrowingComponent
            shouldThrow={true}
            message="Failed to fetch dynamically imported module: https://x/a.js"
          />
        </ErrorBoundary>
      );

      expect(reload).toHaveBeenCalledTimes(1);
      expect(consoleError).not.toHaveBeenCalledWith(
        "ErrorBoundary caught an error:",
        expect.anything(),
        expect.anything()
      );
    } finally {
      reload.mockRestore();
      consoleError.mockRestore();
    }
  });
});
