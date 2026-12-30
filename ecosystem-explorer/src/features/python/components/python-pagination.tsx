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
import { useTranslation } from "react-i18next";

const BUTTON =
  "border-border/60 bg-surface-card text-foreground rounded-md border px-3 py-1.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50";

interface PythonPaginationProps {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}

export function PythonPagination({ page, totalPages, onChange }: PythonPaginationProps) {
  const { t } = useTranslation("list");
  if (totalPages <= 1) return null;

  return (
    <nav className="flex items-center justify-center gap-4" aria-label={t("pagination.ariaLabel")}>
      <button
        type="button"
        className={BUTTON}
        disabled={page <= 1}
        onClick={() => onChange(page - 1)}
        aria-label={t("pagination.previousAriaLabel")}
      >
        {t("pagination.previous")}
      </button>
      <span className="text-muted-foreground text-sm" aria-live="polite">
        {t("pagination.status", { page, totalPages })}
      </span>
      <button
        type="button"
        className={BUTTON}
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
        aria-label={t("pagination.nextAriaLabel")}
      >
        {t("pagination.next")}
      </button>
    </nav>
  );
}
