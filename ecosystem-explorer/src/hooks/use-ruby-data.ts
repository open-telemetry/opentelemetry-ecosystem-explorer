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

import type { RubyGem, RubyIndex } from "@/types/ruby";
import * as rubyData from "@/lib/api/ruby-data";
import { createPackageIndexHooks } from "./use-package-index-data";

const hooks = createPackageIndexHooks<RubyIndex, RubyGem>({
  loadIndex: () => rubyData.loadIndex(),
  loadPackage: (name, version) => rubyData.loadPackage(name, version),
});

export const useRubyIndex = hooks.useIndex;

/** Loads one release of a gem, or its latest release when `version` is omitted. */
export const useRubyGem = hooks.usePackage;
