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
import { Fragment } from "react";
import type { ReactNode } from "react";
import { renderWithInlineCode } from "@/lib/render-inline-code";
import { MARKDOWN_LINK } from "@/v1/lib/strip-markdown-links";

const HTTP_URL = /^https?:\/\//i;

/**
 * Renders `[text](url)` as a link and backticks as inline code. Only http(s) URLs become links:
 * registry descriptions also hold paths relative to the upstream repository, which would be broken
 * here, so those show their text alone. Do not use inside another link; strip the links there.
 */
export function renderInlineMarkdown(text: string): ReactNode {
  // The pattern's two groups make split() return [plain, label, url, plain, label, url, ..., plain].
  const parts = text.split(MARKDOWN_LINK);
  const nodes: ReactNode[] = [];
  for (let i = 0; i < parts.length; i += 3) {
    nodes.push(<Fragment key={i}>{renderWithInlineCode(parts[i])}</Fragment>);
    if (i + 2 >= parts.length) break;

    const label = renderWithInlineCode(parts[i + 1]);
    const href = parts[i + 2].trim();
    nodes.push(
      HTTP_URL.test(href) ? (
        <a
          key={i + 1}
          className="td-inline-link"
          href={href}
          target="_blank"
          rel="noopener noreferrer"
        >
          {label}
        </a>
      ) : (
        <Fragment key={i + 1}>{label}</Fragment>
      )
    );
  }
  return nodes;
}
