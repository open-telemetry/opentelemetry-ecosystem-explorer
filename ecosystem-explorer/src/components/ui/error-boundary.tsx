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
import { Component, type ErrorInfo, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { reloadForChunkError } from "@/lib/chunk-reload";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Default fallback, kept in a function component so it can use
 * `useTranslation` (the boundary itself is a class component).
 */
function DefaultErrorFallback() {
  const { t } = useTranslation("common");

  return (
    <div className="flex min-h-[400px] items-center justify-center p-8">
      <div
        role="alert"
        aria-live="assertive"
        aria-atomic="true"
        className="w-full max-w-lg rounded-lg border border-red-500/50 bg-red-500/10 p-6 text-red-600 dark:text-red-400"
      >
        <h2 className="mb-2 text-lg font-semibold">{t("errorBoundary.title")}</h2>
        <p className="mb-4 text-sm">{t("errorBoundary.description")}</p>
        <button
          onClick={() => window.location.reload()}
          className="text-sm font-medium underline hover:no-underline"
        >
          {t("errorBoundary.refresh")}
        </button>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // A stale chunk after a deploy is recovered by reloading, not reported.
    if (reloadForChunkError(error)) return;
    console.error("ErrorBoundary caught an error:", error, info);
  }

  render() {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }
      return <DefaultErrorFallback />;
    }

    return this.props.children;
  }
}
