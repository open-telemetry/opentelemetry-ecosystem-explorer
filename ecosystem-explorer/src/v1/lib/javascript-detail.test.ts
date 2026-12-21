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

import { describe, expect, it } from "vite-plus/test";
import type { JavascriptIndex } from "@/types/javascript";
import {
  githubPathUrl,
  githubRefUrl,
  githubRepositoryUrl,
  javascriptListHref,
  javascriptReleaseHref,
  listReturnState,
  npmReleaseUrl,
  relatedTarget,
  resolveRelease,
} from "./javascript-detail";

const RELEASES = [
  { version: "0.13.0", hash: "aaa" },
  { version: "0.12.1", hash: "aaa" },
  { version: "0.2.0", hash: "bbb" },
];

describe("resolveRelease", () => {
  it("defaults to the latest release when no version (or `latest`) is requested", () => {
    for (const requested of [null, "", "  ", "latest"]) {
      expect(resolveRelease({ releases: RELEASES }, requested)).toEqual({
        status: "found",
        version: "0.13.0",
        hash: "aaa",
        isLatest: true,
      });
    }
  });

  it("returns the requested release and whether it is the latest", () => {
    expect(resolveRelease({ releases: RELEASES }, "0.2.0")).toEqual({
      status: "found",
      version: "0.2.0",
      hash: "bbb",
      isLatest: false,
    });
  });

  it("reports an unknown release instead of falling back silently", () => {
    expect(resolveRelease({ releases: RELEASES }, "9.9.9")).toEqual({
      status: "unknown",
      requested: "9.9.9",
      latest: "0.13.0",
    });
  });

  it("returns null for a package without releases", () => {
    expect(resolveRelease({ releases: [] }, null)).toBeNull();
  });
});

describe("javascriptReleaseHref", () => {
  it("drops ?version for the latest release so the URL stays canonical", () => {
    expect(
      javascriptReleaseHref("browser-instrumentation", "0.13.0", "0.13.0", "?version=0.2.0")
    ).toBe("/javascript/instrumentation/browser-instrumentation");
  });

  it("sets only ?version and keeps other query parameters", () => {
    expect(
      javascriptReleaseHref("browser-instrumentation", "0.2.0", "0.13.0", "?utm=x&version=0.12.1")
    ).toBe("/javascript/instrumentation/browser-instrumentation?utm=x&version=0.2.0");
  });
});

describe("list return state", () => {
  it("round-trips the list filters through router state", () => {
    expect(javascriptListHref(listReturnState("?platform=browser&q=fetch"))).toBe(
      "/javascript/instrumentation?platform=browser&q=fetch"
    );
  });

  it.each([
    null,
    undefined,
    "?q=x",
    {},
    { javascriptListSearch: "" },
    { javascriptListSearch: "?" },
    { javascriptListSearch: "//evil.example" },
    { javascriptListSearch: "?q=x#frag" },
    { javascriptListSearch: 42 },
  ])("falls back to the bare list for %j", (state) => {
    expect(javascriptListHref(state)).toBe("/javascript/instrumentation");
  });
});

describe("GitHub and npm URLs", () => {
  it("builds repository and path URLs from owner/repo strings", () => {
    expect(githubRepositoryUrl("open-telemetry/opentelemetry-js-contrib")).toBe(
      "https://github.com/open-telemetry/opentelemetry-js-contrib"
    );
    expect(
      githubPathUrl("open-telemetry/opentelemetry-browser", "packages/instrumentation/src/xhr")
    ).toBe(
      "https://github.com/open-telemetry/opentelemetry-browser/tree/main/packages/instrumentation/src/xhr"
    );
    expect(
      githubPathUrl("open-telemetry/semantic-conventions-conformance", "docs/data/c.json", {
        ref: "8ab2635b",
        kind: "blob",
      })
    ).toBe(
      "https://github.com/open-telemetry/semantic-conventions-conformance/blob/8ab2635b/docs/data/c.json"
    );
    expect(githubRefUrl("open-telemetry/semantic-conventions", "v1.45.0", "model")).toBe(
      "https://github.com/open-telemetry/semantic-conventions/tree/v1.45.0/model"
    );
    expect(githubRefUrl("open-telemetry/semantic-conventions", "v1.45.0")).toBe(
      "https://github.com/open-telemetry/semantic-conventions/tree/v1.45.0"
    );
  });

  it.each([
    ["javascript:alert(1)", "packages/x"],
    ["https://evil.example/x", "packages/x"],
    ["owner/../repo", "packages/x"],
    ["owner/repo/extra", "packages/x"],
    ["owner/repo", "../../etc"],
    ["owner/repo", ""],
    [undefined, "packages/x"],
  ])("rejects unsafe repository %j or path %j", (repository, path) => {
    expect(githubPathUrl(repository, path)).toBeNull();
  });

  it("rejects unsafe refs", () => {
    expect(githubRefUrl("owner/repo", "javascript:alert(1)")).toBeNull();
    expect(githubRefUrl("owner/repo", "../main")).toBeNull();
    expect(githubRefUrl("owner/repo", null)).toBeNull();
  });

  it("pins the npm link to a release", () => {
    expect(npmReleaseUrl("@opentelemetry/instrumentation-express", "0.74.0")).toBe(
      "https://www.npmjs.com/package/@opentelemetry/instrumentation-express/v/0.74.0"
    );
    expect(npmReleaseUrl("@opentelemetry/instrumentation-express")).toBe(
      "https://www.npmjs.com/package/@opentelemetry/instrumentation-express"
    );
    expect(npmReleaseUrl(null, "1.0.0")).toBeNull();
  });
});

describe("relatedTarget", () => {
  const index: Pick<JavascriptIndex, "packages"> = {
    packages: [
      {
        name: "browser-instrumentation",
        npm_package: "@opentelemetry/browser-instrumentation",
        description: null,
        in_auto_instrumentations_node: false,
        version: "0.13.0",
        releases: [{ version: "0.13.0", hash: "aaa" }],
      },
    ],
  };

  it("links a catalogued package to its own detail page", () => {
    expect(relatedTarget({ npm_package: "@opentelemetry/browser-instrumentation" }, index)).toEqual(
      {
        kind: "internal",
        href: "/javascript/instrumentation/browser-instrumentation",
        label: "@opentelemetry/browser-instrumentation",
      }
    );
  });

  it("links other packages to npm", () => {
    expect(relatedTarget({ npm_package: "@opentelemetry/sdk-trace-web" }, index)).toEqual({
      kind: "external",
      href: "https://www.npmjs.com/package/@opentelemetry/sdk-trace-web",
      label: "@opentelemetry/sdk-trace-web",
    });
  });
});
