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
import { isEnabled } from "@/lib/feature-flags";

/*
 * Runtime opt-in to the V1 redesign on builds where `V1_REDESIGN` is off
 * (production). Every build already ships both sub-apps, so the choice is
 * per browser: `?v1=on` / `?v1=off` or the footer toggles persist it in
 * localStorage, and a reload applies it. Delete this module with the
 * `V1_REDESIGN` boundary in the go-live cleanup.
 */

const STORAGE_KEY = "explorer-v1-preview";
const QUERY_PARAM = "v1";
const TRUTHY = ["on", "true", "1", "yes"];

function readStored(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "on";
  } catch {
    // localStorage throws when storage is disabled (e.g. Safari private browsing).
    return false;
  }
}

function writeStored(enabled: boolean): void {
  try {
    if (enabled) {
      window.localStorage.setItem(STORAGE_KEY, "on");
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // Without storage the preview lasts only while `?v1=on` stays in the URL.
  }
}

/** The visitor opted in, via `?v1=` (which is persisted) or an earlier visit. */
export function isV1PreviewEnabled(): boolean {
  const param = new URLSearchParams(window.location.search).get(QUERY_PARAM);
  if (param !== null) {
    const enabled = TRUTHY.includes(param.toLowerCase());
    writeStored(enabled);
    return enabled;
  }
  return readStored();
}

/** True when this build renders the legacy app unless the visitor opts in. */
export function isV1PreviewAvailable(): boolean {
  return !isEnabled("V1_REDESIGN");
}

/** Which sub-app to render. Read once per page load: switching reloads. */
export function shouldRenderV1(): boolean {
  return isEnabled("V1_REDESIGN") || isV1PreviewEnabled();
}

export function setV1Preview(enabled: boolean): void {
  writeStored(enabled);
  const url = new URL(window.location.href);
  if (readStored() === enabled) {
    url.searchParams.delete(QUERY_PARAM);
  } else {
    url.searchParams.set(QUERY_PARAM, enabled ? "on" : "off");
  }
  window.history.replaceState(window.history.state, "", url.toString());
  window.location.reload();
}
