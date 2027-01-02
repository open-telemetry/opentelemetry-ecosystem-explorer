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
import { render } from "@testing-library/react";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";
import type { CollectorComponentType } from "@/components/ui/type-stripe-colors";
import { loadAllComponents } from "@/lib/api/collector-data";
import { DetailHeader } from "@/v1/components/detail/detail-header";

beforeAll(() => installFetchInterceptor());
afterAll(() => uninstallFetchInterceptor());

describe("Collector detail header — integration", () => {
  it("shows no Markdown link source for any component of the latest release", async () => {
    const withLinks = (await loadAllComponents()).filter((c) => c.description?.includes("]("));
    expect(withLinks.length).toBeGreaterThan(0);

    const showingSource = withLinks.filter((component) => {
      const { container, unmount } = render(
        <DetailHeader
          type={component.type as CollectorComponentType}
          distribution={component.distribution}
          displayName={component.display_name ?? component.name}
          slug={component.name}
          description={component.description}
          stability="beta"
          version="0.0.0"
          signals={[]}
        />
      );
      const text = container.querySelector(".td-detail-header__description")?.textContent;
      unmount();
      return !text || text.includes("](");
    });

    expect(showingSource.map((c) => c.name)).toEqual([]);
  });
});
