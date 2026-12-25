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
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ComponentType } from "react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterAll, beforeAll, describe, expect, it } from "vite-plus/test";
import { JavaInstrumentationListPage } from "@/features/java-agent/java-instrumentation-list-page";
import { loadVersions } from "@/lib/api/javaagent-data";
import { JavaInstrumentationListPageV1 } from "@/v1/features/java-agent/java-instrumentation-list-page";
import { installFetchInterceptor, uninstallFetchInterceptor } from "./helpers/fetch-interceptor";

// TODO: remove this file with the legacy page. It opens the same links on both.

const LIST = "/java-agent/instrumentation";
const LINK = `a[href^="${LIST}/"]`;
const LEGACY_GROUP = 'button[aria-label*=" group with "]';

beforeAll(() => installFetchInterceptor());
afterAll(() => uninstallFetchInterceptor());

/** Where an entry links and every text in it. A group of several instrumentations has no link. */
interface Entry {
  href: string | null;
  texts: string[];
}

function readEntries(selector: string): Entry[] {
  return [...document.querySelectorAll(selector)].map((element) => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) texts.push(walker.currentNode.textContent!);
    return { href: element.getAttribute("href"), texts };
  });
}

/** Opens a link and returns the numbers in the page's count line once its list has loaded. */
async function open(Page: ComponentType, search: string, count: RegExp): Promise<number[]> {
  render(
    <MemoryRouter initialEntries={[LIST + search]}>
      <Routes>
        <Route path={LIST} element={<Page />} />
      </Routes>
    </MemoryRouter>
  );
  const line = await screen.findByText(count, undefined, { timeout: 20_000 });
  return line.textContent!.match(/\d+/g)!.map(Number);
}

async function readLegacy(search: string) {
  const [matching, total] = await open(
    JavaInstrumentationListPage,
    search,
    /^Showing \d+ of [1-9]\d* instrumentations$/
  );
  // The cards paint after the count, and a group's links only once it is open.
  await waitFor(() => expect(readEntries(`${LEGACY_GROUP}, ${LINK}`)).not.toHaveLength(0));
  document.querySelectorAll(LEGACY_GROUP).forEach((toggle) => fireEvent.click(toggle));
  const entries = readEntries(`${LEGACY_GROUP}, ${LINK}`);
  cleanup();
  return { matching, total, entries };
}

async function readV1(search: string) {
  const [, matching, total] = await open(
    JavaInstrumentationListPageV1,
    search,
    /^Showing \d+ of \d+ \([1-9]\d* total\)$/
  );
  const entries = readEntries(`summary, ${LINK}`);
  const pages = Number(screen.queryByText(/^Page 1 of/)?.textContent!.match(/\d+$/)![0] ?? 1);
  for (let page = 2; page <= pages; page++) {
    fireEvent.click(screen.getByRole("button", { name: "Next page" }));
    await screen.findByText(`Page ${page} of ${pages}`);
    entries.push(...readEntries(`summary, ${LINK}`));
  }
  cleanup();
  return { matching, total, entries };
}

const linksOf = (entries: Entry[]) => entries.map(({ href }) => href).filter(Boolean);

async function expectSameList(search: string) {
  const legacy = await readLegacy(search);
  const v1 = await readV1(search);

  expect(linksOf(legacy.entries)).toHaveLength(legacy.matching);
  expect(v1.entries.map(({ href }) => href)).toEqual(legacy.entries.map(({ href }) => href));
  expect(v1).toMatchObject({ matching: legacy.matching, total: legacy.total });

  const missing = legacy.entries.flatMap(({ href, texts }, i) =>
    texts.filter((text) => !v1.entries[i].texts.includes(text)).map((text) => ({ href, text }))
  );
  expect(missing).toEqual([]);
}

describe("Java Agent instrumentation list, legacy page and V1 port", () => {
  it.each([
    "",
    "?version=latest",
    "?version=0.0.1&telemetry=spans",
    // The tiles on the Java Agent landing page.
    "?search=http",
    "?search=db",
    "?search=messaging",
    "?search=framework",
    "?search=runtime",
    "?search=Spring%20Boot",
    "?telemetry=events",
    "?telemetry=spans,metrics,logs",
    "?type=library",
    "?type=javaagent,library",
    "?semantic=HTTP_CLIENT_SPANS,DATABASE_CLIENT_SPANS",
    "?features=CONTEXT_PROPAGATION,CONTROLLER_SPANS",
    "?search=apache&telemetry=spans&type=javaagent&semantic=HTTP_CLIENT_SPANS&density=cards",
  ])("lists the same for %j", expectSameList);

  it("lists the same for every published release", async () => {
    const { versions } = await loadVersions();
    for (const { version } of versions) {
      await expectSameList(`?version=${version}&telemetry=metrics`);
    }
  });
});
