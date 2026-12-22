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

/*
 * Links and commands for one release of a Ruby gem. Kept free of `@/` runtime imports because
 * scripts/generate-agent-docs.mjs also uses it.
 */

import type { RubyGem } from "@/types/ruby";

export interface GemLinks {
  /** Null when the registry's repository or path isn't well formed. */
  source: string | null;
  docs: string;
  rubygems: string;
}

const REPOSITORY = /^[\w.-]+\/[\w.-]+$/;
const PATH_SEGMENT = /^(?!\.{1,2}$)[\w.-]+$/;

export function gemLinks(gem: RubyGem, version: string): GemLinks {
  const name = encodeURIComponent(gem.name);
  const release = encodeURIComponent(version);
  const { repository = "", source_path: path = "" } = gem;
  const valid = REPOSITORY.test(repository) && path.split("/").every((s) => PATH_SEGMENT.test(s));
  return {
    source: valid ? `https://github.com/${repository}/tree/${name}/v${release}/${path}` : null,
    docs: `https://rubydoc.info/gems/${name}/${release}`,
    rubygems: `https://rubygems.org/gems/${name}/versions/${release}`,
  };
}

/** `bundle add` resolves to the latest release by itself, so only older ones are pinned. */
export function installCommand(name: string, version: string, latest: string): string {
  return version === latest ? `bundle add ${name}` : `bundle add ${name} --version "${version}"`;
}
