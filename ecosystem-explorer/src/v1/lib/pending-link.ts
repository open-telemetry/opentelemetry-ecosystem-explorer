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
import type { MouseEvent } from "react";

function blockNavigation(event: MouseEvent) {
  event.preventDefault();
}

// A detail page saves the current list URL for its breadcrumb. Until the
// query catches up with the input, that URL would lose the user's edit.
export function pendingLinkProps(pending = false) {
  return {
    "aria-disabled": pending,
    tabIndex: pending ? -1 : undefined,
    onClick: pending ? blockNavigation : undefined,
    onAuxClick: pending ? blockNavigation : undefined,
  };
}
