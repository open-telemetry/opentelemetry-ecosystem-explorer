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

import { CopyButton } from "@/components/ui/copy-button";

interface InstallSectionProps {
  /** Section id, used as the in-page anchor. */
  id: string;
  title: string;
  description: string;
  command: string;
  copyLabel: string;
  className?: string;
}

/** Install command for a package, with a copy button. Text comes from the page's own namespace. */
export function InstallSection({
  id,
  title,
  description,
  command,
  copyLabel,
  className = "",
}: InstallSectionProps) {
  const headingId = `${id}-title`;
  return (
    <section
      id={id}
      aria-labelledby={headingId}
      className={`td-detail-section ${className}`.trim()}
    >
      <h2 id={headingId} className="td-detail-section__title">
        {title}
      </h2>
      <p className="td-detail-section__lead">{description}</p>
      <div className="flex flex-wrap items-center gap-2">
        <pre className="td-example__code min-w-60 flex-1 wrap-anywhere">
          <code>{command}</code>
        </pre>
        <CopyButton text={command} label={copyLabel} className="td-btn td-btn--outline-regular" />
      </div>
    </section>
  );
}
