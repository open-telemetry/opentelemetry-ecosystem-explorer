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
import type { RubyComponentType } from "@/types/ruby";

export function TypeBadge({ type }: { type: RubyComponentType }) {
  const { t } = useTranslation("ruby");
  return (
    <span className="border-primary/30 bg-primary/10 text-foreground inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium">
      {t(`types.${type}`)}
    </span>
  );
}
