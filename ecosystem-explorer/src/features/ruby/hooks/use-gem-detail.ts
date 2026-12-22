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

import { useRubyGem, useRubyIndex } from "@/hooks/use-ruby-data";
import { resolveVersion } from "@/features/python/utils/catalogue";
import type { RubyGem, RubyIndexGem } from "@/types/ruby";

export type GemDetail =
  | { status: "loading" }
  | { status: "error"; error: Error }
  | { status: "not-found" }
  | {
      status: "ready";
      entry: RubyIndexGem;
      gem: RubyGem;
      version: string;
      /** A version was requested that isn't recorded, so the latest is shown. */
      invalidVersion: boolean;
    };

/** Everything a gem's detail page needs, for the release named in `?version=`. */
export function useGemDetail(name: string, requestedVersion: string | null) {
  const index = useRubyIndex();
  const entry = index.data?.packages.find((gem) => gem.name === name);
  const resolved = entry ? resolveVersion(entry.releases, requestedVersion) : null;
  // An empty name makes the hook skip loading until the index has resolved the gem.
  const gem = useRubyGem(entry && resolved ? entry.name : "", resolved?.version);

  let detail: GemDetail;
  const error = index.error ?? gem.error;
  if (error) detail = { status: "error", error };
  else if (!index.data) detail = { status: "loading" };
  else if (!entry || !resolved) detail = { status: "not-found" };
  else if (!gem.data) detail = { status: "loading" };
  else
    detail = {
      status: "ready",
      entry,
      gem: gem.data,
      version: resolved.version,
      invalidVersion: resolved.invalid,
    };

  return { detail, gems: index.data?.packages ?? [] };
}
