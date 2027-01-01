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
import { Fragment, useMemo, useEffect, useRef, type JSX } from "react";
import { tokenize, type Token } from "@/lib/yaml-highlight";
import type { StructuredYaml } from "@/lib/yaml-generator";

interface YamlCodeBlockProps {
  structured?: StructuredYaml;
  // Plain-string fallback kept for ConfigurationCard, which renders individual config snippets.
  code?: string;
  activePreviewKey?: string | null;
  /** Names a block that scrolls, and makes it focusable so the keyboard can scroll it. */
  label?: string;
  className?: string;
}

export function YamlCodeBlock({
  structured,
  code,
  activePreviewKey = null,
  label,
  className,
}: YamlCodeBlockProps): JSX.Element {
  const finalStructured = useMemo<StructuredYaml>(() => {
    if (structured) return structured;
    if (code !== undefined) {
      return {
        header: "",
        fileFormat: "",
        sections: [{ key: "legacy", content: code }],
      };
    }
    return { header: "", fileFormat: "", sections: [] };
  }, [structured, code]);

  const headerLines = useMemo(() => tokenize(finalStructured.header), [finalStructured.header]);
  const fileFormatLines = useMemo(
    () => tokenize(finalStructured.fileFormat),
    [finalStructured.fileFormat]
  );
  const sectionsWithTokens = useMemo(() => {
    return finalStructured.sections.map((sec) => ({
      key: sec.key,
      lines: tokenize(sec.content),
    }));
  }, [finalStructured.sections]);

  const isSectionActive = (secKey: string) => {
    return activePreviewKey === secKey || activePreviewKey?.startsWith(`${secKey}.`);
  };
  const renderLines = (lines: Token[][]) => {
    return lines.map((tokens, i) => (
      <Fragment key={i}>
        {tokens.map((t, j) =>
          t.kind === "ws" ? (
            t.text
          ) : (
            <span key={j} className={`y-${t.kind}`}>
              {t.text}
            </span>
          )
        )}
        {i < lines.length - 1 ? "\n" : ""}
      </Fragment>
    ));
  };

  const containerRef = useRef<HTMLPreElement>(null);

  useEffect(() => {
    if (!activePreviewKey || !containerRef.current) return;

    const sections = containerRef.current.querySelectorAll("[data-yaml-section]");
    const activeSection = Array.from(sections).find((el) => {
      const key = el.getAttribute("data-yaml-section");
      return key && (activePreviewKey === key || activePreviewKey.startsWith(`${key}.`));
    });

    if (activeSection) {
      const containerRect = containerRef.current.getBoundingClientRect();
      const sectionRect = activeSection.getBoundingClientRect();

      const isVisible =
        sectionRect.top >= containerRect.top && sectionRect.bottom <= containerRect.bottom;

      if (!isVisible) {
        const delta =
          sectionRect.top < containerRect.top
            ? sectionRect.top - containerRect.top
            : sectionRect.bottom - containerRect.bottom;
        const prefersReducedMotion = window.matchMedia?.(
          "(prefers-reduced-motion: reduce)"
        ).matches;
        containerRef.current.scrollBy({
          top: delta,
          behavior: prefersReducedMotion ? "auto" : "smooth",
        });
      }
    }
  }, [activePreviewKey]);

  return (
    <pre
      ref={containerRef}
      {...(label && { role: "region", "aria-label": label, tabIndex: 0 })}
      className={`max-w-full overflow-x-auto [overflow-wrap:anywhere] break-words whitespace-pre-wrap ${className ?? ""}`}
    >
      {headerLines.length > 0 && (
        <span className="block">
          {renderLines(headerLines)}
          {"\n"}
        </span>
      )}

      {fileFormatLines.length > 0 && (
        <span className="block">
          {renderLines(fileFormatLines)}
          {"\n"}
        </span>
      )}

      {sectionsWithTokens.map((sec) => {
        if (sec.key === "legacy") {
          return <Fragment key={sec.key}>{renderLines(sec.lines)}</Fragment>;
        }

        const isActive = isSectionActive(sec.key);
        return (
          <span
            key={sec.key}
            data-yaml-section={sec.key}
            className={`block min-w-max rounded-sm border-l pl-2 transition-colors duration-200 motion-reduce:transition-none ${
              isActive
                ? "border-l-otel-orange bg-otel-orange/10"
                : "border-l-transparent bg-transparent"
            }`}
          >
            {renderLines(sec.lines)}
          </span>
        );
      })}
    </pre>
  );
}
