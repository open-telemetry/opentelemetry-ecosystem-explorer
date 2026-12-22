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

import { Link } from "react-router-dom";
import { rubyGemDetailPath } from "@/lib/seo/derive";
import type { RubyIndexGem } from "@/types/ruby";
import { TypeBadge } from "./type-badge";

export function RubyGemCard({ gem }: { gem: RubyIndexGem }) {
  return (
    <Link
      to={rubyGemDetailPath(gem)}
      className="group border-border bg-surface-card shadow-surface hover:border-secondary/40 hover:bg-card-secondary flex h-full flex-col gap-4 rounded-lg border p-6 transition-all duration-300"
    >
      <h2 className="text-foreground group-hover:text-primary text-lg leading-tight font-bold break-words transition-colors">
        {gem.name}
      </h2>
      {gem.description && (
        <p className="text-muted-foreground line-clamp-3 text-sm">{gem.description}</p>
      )}
      <div className="mt-auto flex items-center justify-between gap-3">
        <TypeBadge type={gem.component_type} />
        <span className="text-muted-foreground text-xs">{gem.version}</span>
      </div>
    </Link>
  );
}
