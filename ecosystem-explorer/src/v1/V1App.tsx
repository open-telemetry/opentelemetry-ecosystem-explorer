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
import { useTranslation } from "react-i18next";
import {
  Navigate,
  Route,
  useLocation,
  useMatch,
  useParams,
  useSearchParams,
} from "react-router-dom";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { isEnabled } from "@/lib/feature-flags";
import { CncfCallout } from "@/v1/components/layout/cncf-callout";
import { FooterV1 } from "@/v1/components/layout/footer";
import { NavBar } from "@/v1/components/layout/nav-bar";
import { collectorReleaseContext } from "@/v1/lib/collector-release";
import { Loader } from "@/components/ui/loader";
import { TrackedRoutes } from "@/lib/tracked-routes";
import "@/v1/styles/index.css";
import { InstrumentationHandler } from "@/features/java-agent/instrumentation-handler";
import { LegacyNameVersionRedirect } from "@/features/java-agent/legacy-name-version-redirect";

/*
 * V1 sub-app entry. Reached via the V1_REDESIGN boundary read in `src/App.tsx`.
 * Owns its own `<Routes>` and v1 chrome (navbar, CNCF callout, footer).
 *
 * The `.v1-app` wrapper class scopes v1-specific surface-token overrides defined
 * in `src/v1/styles/tokens.css` so they don't leak into the legacy app.
 *
 * Route paths mirror `<LegacyApp />` verbatim — both sub-apps share the
 * canonical path space, and the boundary read decides which is reachable per
 * deploy. Phase 2-5 PRs each swap one route's component to its v1 version.
 *
 * Route-sync: the route table below mirrors `src/LegacyApp.tsx`. Any new global
 * route added here must also be added there until LegacyApp.tsx is deleted,
 * otherwise the route is reachable only in v1 builds and 404s in legacy.
 */

const HomePage = lazy(() =>
  import("@/v1/features/home/home-page").then((m) => ({ default: m.HomeV1 }))
);
const JavaAgentPage = lazy(() =>
  import("@/v1/features/ecosystem/java-agent-landing").then((m) => ({
    default: m.JavaAgentLandingV1,
  }))
);
const CollectorPage = lazy(() =>
  import("@/v1/features/ecosystem/collector-landing").then((m) => ({
    default: m.CollectorLandingV1,
  }))
);
const CollectorListPage = lazy(() =>
  import("@/v1/features/list/list-page").then((m) => ({
    default: m.CollectorListPageV1,
  }))
);
const CollectorDetailPage = lazy(() =>
  import("@/v1/features/detail/detail-page").then((m) => ({
    default: m.CollectorDetailPageV1,
  }))
);
const CollectorDiffPage = lazy(() =>
  import("@/v1/features/detail/diff-page").then((m) => ({
    default: m.CollectorDiffPageV1,
  }))
);
const JavascriptListPage = lazy(() =>
  import("@/v1/features/javascript/javascript-list-page").then((m) => ({
    default: m.JavascriptListPageV1,
  }))
);
const JavascriptDetailPage = lazy(() =>
  import("@/v1/features/javascript/javascript-detail-page").then((m) => ({
    default: m.JavascriptDetailPageV1,
  }))
);
const NotFoundPage = lazy(() =>
  import("@/features/not-found/not-found-page").then((m) => ({
    default: m.NotFoundPage,
  }))
);
const JavaInstrumentationListPage = lazy(() =>
  import("@/v1/features/java-agent/java-instrumentation-list-page").then((m) => ({
    default: m.JavaInstrumentationListPageV1,
  }))
);
const JavaInstrumentationDetailPage = lazy(() =>
  import("@/v1/features/java-agent/java-instrumentation-detail-page").then((m) => ({
    default: m.JavaInstrumentationDetailPageV1,
  }))
);
const JavaConfigurationListPage = lazy(() =>
  import("@/v1/features/java-agent/java-configuration-list-page").then((m) => ({
    default: m.JavaConfigurationListPageV1,
  }))
);
const JavaReleaseComparisonPage = lazy(() =>
  import("@/v1/features/java-agent/java-release-comparison-page").then((m) => ({
    default: m.JavaReleaseComparisonPageV1,
  }))
);
const JavaConfigurationBuilderPage = lazy(() =>
  import("@/v1/features/java-agent/java-configuration-builder-page").then((m) => ({
    default: m.JavaConfigurationBuilderPageV1,
  }))
);
const PythonListPage = lazy(() =>
  import("@/v1/features/python/python-list-page").then((m) => ({ default: m.PythonListPageV1 }))
);
const PythonDetailPage = lazy(() =>
  import("@/v1/features/python/python-detail-page").then((m) => ({
    default: m.PythonDetailPageV1,
  }))
);
const AboutPage = lazy(() =>
  import("@/v1/features/about/about-page").then((m) => ({ default: m.AboutPageV1 }))
);
// Not yet redesigned for v1: reuses the legacy component verbatim under v1 chrome.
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
const SearchPage = lazy(() =>
  import("@/v1/features/search/search-page").then((m) => ({ default: m.SearchPageV1 }))
);

function CollectorVersionRedirect() {
  const { version } = useParams<{ version: string }>();
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const release = collectorReleaseContext({
    searchParams,
    pathVersion: version,
  });
  return <Navigate to={`${release.listHref}${location.hash}`} replace state={location.state} />;
}

export function V1App() {
  const { t } = useTranslation("layout");
  // The CNCF band shows on Home and About only, like the CNCF block of the opentelemetry.io home
  // page. `useMatch("/about")` also matches `/about/`.
  const homeMatch = useMatch("/");
  const aboutMatch = useMatch("/about");
  const showCncfCallout = homeMatch !== null || aboutMatch !== null;
  return (
    <div className="v1-app bg-background flex min-h-screen flex-col">
      <NavBar />
      <main className="min-h-screen flex-1 pt-[var(--td-navbar-height)]">
        <ErrorBoundary>
          <Suspense fallback={<Loader label={t("loader.label")} />}>
            <TrackedRoutes>
              <Route path="/" element={<HomePage />} />
              <Route path="/java-agent" element={<JavaAgentPage />} />
              <Route path="/java-agent/instrumentation" element={<JavaInstrumentationListPage />} />

              <Route
                path="/java-agent/instrumentation/:param"
                element={
                  <InstrumentationHandler>
                    <JavaInstrumentationDetailPage />
                  </InstrumentationHandler>
                }
              />
              <Route
                path="/java-agent/instrumentation/:version/:name"
                element={<LegacyNameVersionRedirect />}
              />

              <Route path="/java-agent/configuration" element={<JavaConfigurationListPage />} />
              <Route path="/java-agent/releases" element={<JavaReleaseComparisonPage />} />
              <Route
                path="/java-agent/configuration/builder"
                element={<JavaConfigurationBuilderPage />}
              />
              <Route path="/collector" element={<CollectorPage />} />
              <Route path="/collector/components" element={<CollectorListPage />} />
              <Route path="/collector/components/:version" element={<CollectorVersionRedirect />} />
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
              <Route path="/javascript/instrumentation" element={<JavascriptListPage />} />
              <Route path="/javascript/instrumentation/:name" element={<JavascriptDetailPage />} />
              <Route path="/semantic-conventions" element={<SemanticConventionsPage />} />
              <Route
                path="/semantic-conventions/timeline"
                element={<SemanticConventionsTimelinePage />}
              />
              <Route path="/about" element={<AboutPage />} />
              {/* V1-only, unlike the rest of this table: only the V1 navbar and GlobalSearch
                  link to it, and LegacyApp renders neither (#1544). */}
              <Route path="/search" element={<SearchPage />} />
              {isEnabled("DEV_SHOWCASE") && (
                <Route path="/_dev/components" element={<DevComponentsPage />} />
              )}
              <Route path="*" element={<NotFoundPage />} />
            </TrackedRoutes>
          </Suspense>
        </ErrorBoundary>
      </main>
      {showCncfCallout && <CncfCallout />}
      <FooterV1 />
    </div>
  );
}
