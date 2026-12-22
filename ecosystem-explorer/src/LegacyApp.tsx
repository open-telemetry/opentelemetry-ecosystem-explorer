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
import { lazy, Suspense } from "react";
import { Navigate, Route } from "react-router-dom";
import { Header } from "@/components/layout/header";
import { Footer } from "@/components/layout/footer";
import { isEnabled } from "@/lib/feature-flags";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { Loader } from "@/components/ui/loader";
import { TrackedRoutes } from "@/lib/tracked-routes";
import { InstrumentationHandler } from "@/features/java-agent/instrumentation-handler";
import { LegacyNameVersionRedirect } from "@/features/java-agent/legacy-name-version-redirect";

const HomePage = lazy(() =>
  import("@/features/home/home-page").then((m) => ({ default: m.HomePage }))
);
const JavaAgentPage = lazy(() =>
  import("@/features/java-agent/java-agent-page").then((m) => ({
    default: m.JavaAgentPage,
  }))
);
const CollectorPage = lazy(() =>
  import("@/features/collector/collector-page").then((m) => ({
    default: m.CollectorPage,
  }))
);
const CollectorComponentsPage = lazy(() =>
  import("@/features/collector/collector-components-page").then((m) => ({
    default: m.CollectorComponentsPage,
  }))
);
const CollectorDetailPage = lazy(() =>
  import("@/features/collector/collector-detail-page").then((m) => ({
    default: m.CollectorDetailPage,
  }))
);
// v1-only route: the diff page has no legacy counterpart, so both route tables
// import the v1 component (same pattern as /_dev/components below). Kept in
// sync per the route-table mirror rule until this file is deleted.
const CollectorDiffPage = lazy(() =>
  import("@/v1/features/detail/diff-page").then((m) => ({
    default: m.CollectorDiffPageV1,
  }))
);
const NotFoundPage = lazy(() =>
  import("@/features/not-found/not-found-page").then((m) => ({
    default: m.NotFoundPage,
  }))
);
const JavaInstrumentationListPage = lazy(() =>
  import("@/features/java-agent/java-instrumentation-list-page").then((m) => ({
    default: m.JavaInstrumentationListPage,
  }))
);
const JavaConfigurationListPage = lazy(() =>
  import("@/features/java-agent/java-configuration-list-page").then((m) => ({
    default: m.JavaConfigurationListPage,
  }))
);
const JavaReleaseComparisonPage = lazy(() =>
  import("@/features/java-agent/java-release-comparison-page").then((m) => ({
    default: m.JavaReleaseComparisonPage,
  }))
);

const ConfigurationBuilderPage = lazy(() =>
  import("@/features/java-agent/configuration/configuration-builder-page").then((m) => ({
    default: m.ConfigurationBuilderPage,
  }))
);
const PythonListPage = lazy(() =>
  import("@/features/python/python-list-page").then((m) => ({ default: m.PythonListPage }))
);
const RubyListPage = lazy(() =>
  import("@/features/ruby/ruby-list-page").then((m) => ({ default: m.RubyListPage }))
);
const RubyDetailPage = lazy(() =>
  import("@/features/ruby/ruby-detail-page").then((m) => ({ default: m.RubyDetailPage }))
);
const PythonDetailPage = lazy(() =>
  import("@/features/python/python-detail-page").then((m) => ({ default: m.PythonDetailPage }))
);
const AboutPage = lazy(() =>
  import("@/features/about/about-page").then((m) => ({ default: m.AboutPage }))
);
const SemanticConventionsPage = lazy(() =>
  import("@/features/semantic-conventions/semantic-conventions-page").then((m) => ({
    default: m.SemanticConventionsPage,
  }))
);
const SemanticConventionsTimelinePage = lazy(() =>
  import("@/features/semantic-conventions/timeline-page").then((m) => ({
    default: m.SemanticConventionsTimelinePage,
  }))
);
const DevComponentsPage = lazy(() =>
  import("@/v1/features/_dev/components-page").then((m) => ({
    default: m.DevComponentsPage,
  }))
);

/*
 * Pre-pivot router subtree, reached when `isEnabled("V1_REDESIGN")` is false in
 * `src/App.tsx`. The route table below MUST stay in sync with the table in
 * `src/v1/V1App.tsx` until the cleanup deletes this file. Any new global
 * route added here must also be added there, otherwise it's reachable only in
 * legacy builds and 404s on `v1-migration-*` preview deploys.
 *
 * When the cleanup PR removes this file, the route-sync warning becomes moot:
 * v1's table becomes the only table.
 */
export function LegacyApp() {
  return (
    <div className="bg-background flex min-h-screen flex-col">
      <Header />
      <main className="flex-1 pt-16">
        <ErrorBoundary>
          <Suspense fallback={<Loader label="Loading…" />}>
            <TrackedRoutes>
              <Route path="/" element={<HomePage />} />
              <Route path="/java-agent" element={<JavaAgentPage />} />
              <Route path="/java-agent/instrumentation" element={<JavaInstrumentationListPage />} />

              <Route
                path="/java-agent/instrumentation/:param"
                element={<InstrumentationHandler />}
              />
              <Route
                path="/java-agent/instrumentation/:version/:name"
                element={<LegacyNameVersionRedirect />}
              />
              <Route path="/java-agent/configuration" element={<JavaConfigurationListPage />} />
              <Route path="/java-agent/releases" element={<JavaReleaseComparisonPage />} />
              <Route
                path="/java-agent/configuration/builder"
                element={<ConfigurationBuilderPage />}
              />
              <Route path="/collector" element={<CollectorPage />} />
              <Route path="/collector/components" element={<CollectorComponentsPage />} />
              <Route path="/collector/components/:version" element={<CollectorComponentsPage />} />
              <Route
                path="/collector/components/:distribution/:name"
                element={<CollectorDetailPage />}
              />
              <Route
                path="/collector/components/:distribution/:name/diff"
                element={<CollectorDiffPage />}
              />
              <Route path="/python/instrumentation" element={<PythonListPage />} />
              <Route path="/python/instrumentation/:name" element={<PythonDetailPage />} />
              <Route path="/ruby" element={<Navigate to="/ruby/components" replace />} />
              <Route path="/ruby/components" element={<RubyListPage />} />
              <Route path="/ruby/components/:name" element={<RubyDetailPage />} />
              <Route path="/semantic-conventions" element={<SemanticConventionsPage />} />
              <Route
                path="/semantic-conventions/timeline"
                element={<SemanticConventionsTimelinePage />}
              />
              <Route path="/about" element={<AboutPage />} />
              {isEnabled("DEV_SHOWCASE") && (
                <Route path="/_dev/components" element={<DevComponentsPage />} />
              )}
              <Route path="*" element={<NotFoundPage />} />
            </TrackedRoutes>
          </Suspense>
        </ErrorBoundary>
      </main>
      <Footer />
    </div>
  );
}
