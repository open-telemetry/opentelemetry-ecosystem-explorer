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
import type { ReactNode } from "react";
import { Navigate, useParams } from "react-router-dom";
import { InstrumentationDetailPage } from "./instrumentation-detail-page";

export function InstrumentationHandler({ children }: { children?: ReactNode } = {}) {
  const { param } = useParams<{ param: string }>();

  const isVersion = /^\d+\.\d+\.\d+$/.test(param as string) || param == "latest";

  if (isVersion) {
    return <Navigate to={`/java-agent/instrumentation?version=${param}`} replace />;
  }
  return <>{children ?? <InstrumentationDetailPage />}</>;
}
