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
import { describe, it, expect } from "vite-plus/test";
import { render, screen } from "@testing-library/react";
import { GeneralSectionCard } from "./general-section-card";
import { SectionExpansionProvider } from "./section-expansion-context";

function renderCard(leading?: React.ReactNode) {
  return render(
    <SectionExpansionProvider>
      <GeneralSectionCard
        label="General"
        defaultExpanded
        emptyMessage="nothing here"
        leading={leading}
      >
        {[]}
      </GeneralSectionCard>
    </SectionExpansionProvider>
  );
}

describe("GeneralSectionCard", () => {
  it("renders leading content alongside the empty message", () => {
    renderCard(<p>leading toggle</p>);
    expect(screen.getByText("leading toggle")).toBeInTheDocument();
    expect(screen.getByText("nothing here")).toBeInTheDocument();
  });

  it("renders only the empty message without leading content", () => {
    renderCard();
    expect(screen.queryByText("leading toggle")).not.toBeInTheDocument();
    expect(screen.getByText("nothing here")).toBeInTheDocument();
  });
});
