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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import i18n from "i18next";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";
import type { GroupNode } from "@/types/configuration";
import javaAgentEs from "../../../../public/locales/es/java-agent.json";
import { JavaConfigurationBuilderPageV1 } from "./java-configuration-builder-page";

const mocks = vi.hoisted(() => ({
  schemaVersions: {},
  schema: {},
  starter: {},
  agentVersions: {},
}));

vi.mock("@/hooks/use-configuration-data", () => ({
  useConfigVersions: () => mocks.schemaVersions,
  useConfigSchema: () => mocks.schema,
  useConfigStarter: () => mocks.starter,
}));

vi.mock("@/hooks/use-javaagent-data", () => ({
  useVersions: () => mocks.agentVersions,
  useInstrumentations: (version: string) => (version ? LOADING : loaded(null)),
}));

const LOADING = { data: null, loading: true, error: null };
const FAILED = { data: null, loading: false, error: new Error("404") };
const loaded = (data: unknown) => ({ data, loading: false, error: null });

const SCHEMA: GroupNode = {
  controlType: "group",
  key: "root",
  label: "Root",
  path: "",
  children: [
    { controlType: "group", key: "resource", label: "Resource", path: "resource", children: [] },
  ],
};

function renderPage() {
  return render(
    <MemoryRouter>
      <JavaConfigurationBuilderPageV1 />
    </MemoryRouter>
  );
}

const optionsOf = (select: HTMLElement) =>
  [...(select as HTMLSelectElement).options].map(({ value, text }) => [value, text]);

describe("JavaConfigurationBuilderPageV1", () => {
  beforeEach(() => {
    mocks.schemaVersions = loaded({
      versions: [
        { version: "1.1.0", is_latest: false },
        { version: "1.2.0", is_latest: true },
      ],
    });
    mocks.agentVersions = loaded({
      versions: [
        { version: "2.34.0", is_latest: true },
        { version: "2.33.1", is_latest: false },
      ],
    });
    mocks.schema = loaded(SCHEMA);
    mocks.starter = loaded(null);
  });

  it("renders V1 breadcrumbs, the heading and the links of the legacy page", () => {
    renderPage();

    expect(screen.getByRole("link", { name: "Explorer" })).toHaveAttribute("href", "/");
    expect(screen.getByRole("link", { name: "Java Agent" })).toHaveAttribute("href", "/java-agent");
    expect(screen.getByRole("link", { name: "Configuration" })).toHaveAttribute(
      "href",
      "/java-agent/configuration"
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Configuration Builder");
    expect(
      screen.getByRole("link", { name: "Learn more about declarative configuration" })
    ).toHaveAttribute(
      "href",
      "https://opentelemetry.io/docs/zero-code/java/agent/declarative-configuration/"
    );
    expect(screen.getByRole("link", { name: "Report an issue" })).toHaveAttribute(
      "href",
      "https://github.com/open-telemetry/opentelemetry-ecosystem-explorer/issues/new"
    );
  });

  it("shows development status and updates the YAML when editing an SDK section", () => {
    const schema: GroupNode = {
      ...SCHEMA,
      children: [
        {
          controlType: "group",
          key: "resource",
          label: "Resource",
          path: "resource",
          stability: "development",
          children: [
            {
              controlType: "text_input",
              key: "schema_url",
              label: "Schema URL",
              path: "resource.schema_url",
            },
          ],
        },
      ],
    };
    mocks.schema = loaded(schema);
    renderPage();

    expect(screen.getByRole("tab", { name: "SDK" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Development")).toBeInTheDocument();
    const toggle = screen.getByRole("switch", { name: "Enable Resource" });
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Expand Schema URL" }));
    const input = screen.getByRole("textbox", { name: "Schema URL" });
    fireEvent.change(input, { target: { value: "https://example.org/schema" } });
    fireEvent.blur(input);
    const preview = screen.getByRole("region", { name: "Generated YAML" });
    expect(preview).toHaveTextContent("https://example.org/schema");
    fireEvent.click(toggle);
    expect(preview).not.toHaveTextContent("https://example.org/schema");
  });

  it("offers every version and target, starting with the latest versions", () => {
    renderPage();

    const schema = screen.getByRole("combobox", { name: "Schema" });
    expect(schema).toHaveValue("1.2.0");
    expect(optionsOf(schema)).toEqual([
      ["1.1.0", "1.1.0"],
      ["1.2.0", "1.2.0 (latest)"],
    ]);

    const agent = screen.getByRole("combobox", { name: "Agent" });
    expect(agent).toHaveValue("2.34.0");
    expect(optionsOf(agent)).toEqual([
      ["2.34.0", "2.34.0 (latest)"],
      ["2.33.1", "2.33.1"],
    ]);

    const target = screen.getByRole("combobox", { name: "Target" });
    expect(target).toHaveValue("javaagent");
    expect(optionsOf(target)).toEqual([
      ["javaagent", "Java agent"],
      ["spring_starter", "Spring Boot starter"],
    ]);
  });

  it("disables the version selects until the versions are in", () => {
    mocks.schemaVersions = LOADING;
    mocks.agentVersions = LOADING;
    renderPage();

    expect(screen.getByRole("combobox", { name: "Schema" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Agent" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "Target" })).toBeEnabled();
  });

  it.each([
    ["schemaVersions", "Loading versions…"],
    ["schema", "Loading schema…"],
    ["starter", "Loading schema…"],
  ] as const)("shows that the page is loading while %s load", (source, message) => {
    if (source === "schemaVersions") mocks.schema = loaded(null);
    mocks[source] = LOADING;
    renderPage();

    expect(screen.getByRole("status")).toHaveTextContent(message);
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it.each([
    ["schemaVersions", "Failed to load available versions."],
    ["schema", "Failed to load schema."],
    ["starter", "Failed to load starter template."],
  ] as const)("shows an error when %s fail to load", (source, message) => {
    if (source === "schemaVersions") mocks.schema = loaded(null);
    mocks[source] = FAILED;
    renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent(message);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("keeps the editor and says so when the agent versions fail to load", () => {
    mocks.agentVersions = FAILED;
    renderPage();

    expect(screen.getByRole("combobox", { name: "Agent" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("Failed to load available versions.");
    expect(screen.getByRole("tab", { name: "SDK" })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    ["load", LOADING, "Loading instrumentations…"],
    ["fail to load", FAILED, "Failed to load instrumentations."],
  ])(
    "says so in the Instrumentation tab while the agent versions %s",
    async (_, state, message) => {
      mocks.agentVersions = state;
      renderPage();
      await userEvent.click(screen.getByRole("tab", { name: "Instrumentation" }));

      expect(screen.getByText(message)).toBeInTheDocument();
      expect(screen.queryByText("No instrumentations available.")).toBeNull();
    }
  );

  it("keeps the focus on the tabs, with a ring only after the arrow keys", async () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");
    const expectFocusOn = (name: string, focusVisible: boolean) =>
      waitFor(() => {
        expect(screen.getByRole("tab", { name, selected: true })).toHaveFocus();
        expect(focus).toHaveBeenLastCalledWith({ focusVisible });
      });
    try {
      renderPage();
      expect(document.body).toHaveFocus();

      await userEvent.click(screen.getByRole("tab", { name: "Instrumentation" }));
      await expectFocusOn("Instrumentation", false);

      await userEvent.keyboard("{ArrowLeft}");
      await expectFocusOn("SDK", true);

      await userEvent.keyboard("{ArrowRight}");
      await expectFocusOn("Instrumentation", true);

      await userEvent.click(screen.getByRole("tab", { name: "SDK" }));
      await expectFocusOn("SDK", false);
    } finally {
      focus.mockRestore();
    }
  });

  it("names the heading, the selects, the toolbar and the YAML region in Spanish", async () => {
    i18n.addResourceBundle("es", "java-agent", javaAgentEs);
    await i18n.changeLanguage("es");
    try {
      renderPage();
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
        "Constructor de configuración"
      );
      for (const name of ["Esquema", "Agente", "Destino"]) {
        expect(screen.getByRole("combobox", { name })).toBeInTheDocument();
      }
      expect(screen.getByRole("button", { name: "Expandir todo" })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Contraer todo" })).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "YAML generado" })).toBeInTheDocument();
    } finally {
      await i18n.changeLanguage("en");
    }
  });
});
