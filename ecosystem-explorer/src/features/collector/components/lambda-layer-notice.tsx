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
import { Layers } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { LambdaLayerRelease } from "@/lib/lambda-layer";

/** States which Lambda layer is being viewed and the Collector release it is built on. */
export function LambdaLayerNotice({ layer }: { layer: LambdaLayerRelease }) {
  const { t } = useTranslation("collector");
  return (
    <div
      role="note"
      className="border-border/60 bg-card/80 flex items-start gap-3 rounded-lg border p-4 text-sm"
    >
      <Layers className="text-primary mt-0.5 h-5 w-5 flex-none" aria-hidden="true" />
      <div className="min-w-0 space-y-1">
        <p className="font-semibold">
          {t("lambdaLayer.title", {
            layerVersion: layer.layerVersion,
            collectorVersion: layer.collectorVersion,
          })}
        </p>
        <p className="text-muted-foreground">{t("lambdaLayer.description")}</p>
        {layer.isSnapshot && <p className="text-muted-foreground">{t("lambdaLayer.snapshot")}</p>}
      </div>
    </div>
  );
}
