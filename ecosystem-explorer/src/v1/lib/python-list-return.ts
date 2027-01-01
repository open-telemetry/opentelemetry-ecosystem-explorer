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

import { PYTHON_LIST_PATH } from "@/features/python/utils/catalogue";

const LIST_SEARCH_STATE_KEY = "pythonListSearch";

export interface PythonListReturnState {
  [LIST_SEARCH_STATE_KEY]: string;
}

export function pythonListReturnState(search: string): PythonListReturnState {
  return { [LIST_SEARCH_STATE_KEY]: search };
}

export function pythonListHref(state: unknown): string {
  if (state && typeof state === "object" && LIST_SEARCH_STATE_KEY in state) {
    const search = (state as Record<string, unknown>)[LIST_SEARCH_STATE_KEY];
    if (typeof search === "string" && /^\?[^#]+$/.test(search)) {
      return `${PYTHON_LIST_PATH}${search}`;
    }
  }
  return PYTHON_LIST_PATH;
}
