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

import type { JavascriptIndexPackage, JavascriptPackageConformance } from "../../types/javascript";

const text = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const texts = (value: unknown): value is string[] => Array.isArray(value) && value.every(text);

export function matchesReportMetadata(
  entry: JavascriptIndexPackage,
  data: JavascriptPackageConformance
): boolean {
  const ref = entry.conformance;
  if (
    !ref ||
    !data ||
    data.name !== entry.name ||
    !entry.npm_package ||
    data.npm_package !== entry.npm_package
  )
    return false;
  const { source, registry, target } = data;
  if (
    !source ||
    !text(source.repository) ||
    !text(source.report_path) ||
    !text(source.revision) ||
    !/^[a-f0-9]{40}$/i.test(source.revision) ||
    !text(source.digest) ||
    !/^sha256:[a-f0-9]{64}$/i.test(source.digest) ||
    !Number.isInteger(source.schema_version) ||
    !text(registry?.repository) ||
    !text(registry.ref) ||
    registry.ref !== ref.registry_ref ||
    (registry.dir !== undefined && !text(registry.dir))
  )
    return false;
  if (
    target?.domain !== "browser" ||
    target.language !== "js" ||
    !text(target.id) ||
    !target.id.startsWith("browser/js/") ||
    target.path !== `scenarios/${target.id}` ||
    (target.runner !== null && !text(target.runner)) ||
    (target.instrumented_library !== null && !text(target.instrumented_library)) ||
    (data.package_version !== null && !text(data.package_version))
  )
    return false;
  if (
    !texts(target.scenario_classes) ||
    !texts(ref.scenario_classes) ||
    target.scenario_classes.length !== ref.scenario_classes.length ||
    !target.scenario_classes.every((name, i) => name === ref.scenario_classes[i])
  )
    return false;

  const { signals, findings, summary } = target;
  if (
    !Array.isArray(signals) ||
    !signals.every((s) => text(s?.type) && text(s.name) && texts(s.emitted) && texts(s.missing)) ||
    !Array.isArray(findings) ||
    !findings.every((f) => text(f?.id) && text(f.message)) ||
    summary?.findings !== findings.length ||
    ref.summary?.findings !== findings.length
  )
    return false;

  // Compare counts independently of the order of the JSON object keys.
  if (Object.keys(summary).length !== Object.keys(ref.summary).length) return false;
  return Object.entries(summary).every(([key, value]) => {
    if (key === "findings") return true;
    const expected = ref.summary[key as keyof typeof ref.summary];
    return (
      !!value &&
      Number.isInteger(value.declared) &&
      Number.isInteger(value.emitted) &&
      !!expected &&
      typeof expected === "object" &&
      value.declared === expected.declared &&
      value.emitted === expected.emitted
    );
  });
}
