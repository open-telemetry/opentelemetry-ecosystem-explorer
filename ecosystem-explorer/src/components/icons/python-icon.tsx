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
const BODY = "M 138 58 H 78 C 48 58 48 101 78 101 H 122 C 152 101 152 146 122 146 H 48";

export function PythonIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 200" className={className} aria-hidden="true" focusable="false">
      {/* Keeps only the rim of the body stroke, so the snake reads as an outline */}
      <defs>
        <mask id="python-body-rim" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
          <path d={BODY} fill="none" stroke="white" strokeWidth="26" strokeLinecap="round" />
          <path d={BODY} fill="none" stroke="black" strokeWidth="18" strokeLinecap="round" />
        </mask>
      </defs>

      {/* faint body tint */}
      <path
        d={BODY}
        fill="none"
        stroke="hsl(var(--otel-orange-hsl))"
        strokeWidth="26"
        strokeLinecap="round"
        opacity="0.15"
      />

      {/* Body outline */}
      <rect
        width="200"
        height="200"
        fill="hsl(var(--otel-orange-hsl))"
        mask="url(#python-body-rim)"
      />

      {/* Head */}
      <rect
        x="122"
        y="38"
        width="46"
        height="40"
        rx="18"
        fill="none"
        stroke="hsl(var(--otel-orange-hsl))"
        strokeWidth="4"
      />
      <circle cx="150" cy="52" r="5" fill="hsl(var(--otel-orange-hsl))" />

      {/* Forked tongue */}
      <path
        d="M 170 60 H 180 L 190 52 M 180 60 L 190 68"
        fill="none"
        stroke="hsl(var(--otel-orange-hsl))"
        strokeWidth="4"
        strokeLinecap="round"
        opacity="0.7"
      />

      {/* Metric points along the body */}
      <circle cx="82" cy="101" r="5" fill="hsl(var(--otel-orange-hsl))" opacity="0.45" />
      <circle cx="102" cy="101" r="5" fill="hsl(var(--otel-orange-hsl))" opacity="0.6" />
      <circle cx="122" cy="101" r="5" fill="hsl(var(--otel-orange-hsl))" opacity="0.45" />
    </svg>
  );
}
