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
import i18n from "i18next";
import javaAgentEs from "../../../../public/locales/es/java-agent.json";
import { describe, it, expect, afterEach } from "vite-plus/test";
import { render, screen } from "@testing-library/react";
import { BrowserRouter } from "react-router-dom";
import userEvent from "@testing-library/user-event";
import { InstrumentationGroupCard } from "./instrumentation-group-card";
import type { InstrumentationGroup } from "../utils/group-instrumentations";
import type { FilterState } from "./instrumentation-filter-bar";

function renderGroupCard(
  group: InstrumentationGroup,
  activeFilters?: FilterState,
  version = "2.0.0"
) {
  return render(
    <BrowserRouter>
      <InstrumentationGroupCard group={group} activeFilters={activeFilters} version={version} />
    </BrowserRouter>
  );
}

const defaultFilters: FilterState = {
  search: "",
  telemetry: new Set(),
  target: new Set(),
  semantic: [],
  features: [],
};

describe("InstrumentationGroupCard", () => {
  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  describe("singleton group (1 instrumentation)", () => {
    const singletonGroup: InstrumentationGroup = {
      displayName: "JDBC",
      instrumentations: [
        {
          name: "jdbc",
          display_name: "JDBC",
          description: "Database instrumentation",
          scope: { name: "jdbc" },
          has_standalone_library: true,
          has_metrics: true,
          has_spans: false,
          _is_custom: false,
        },
      ],
    };

    it("renders as a regular InstrumentationCard link", () => {
      renderGroupCard(singletonGroup, defaultFilters);

      expect(screen.getByText("JDBC")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "View details for JDBC" })).toBeInTheDocument();
    });

    it("localizes the accessible name of the detail link in Spanish", async () => {
      i18n.addResourceBundle("es", "java-agent", javaAgentEs);
      await i18n.changeLanguage("es");
      renderGroupCard(singletonGroup, defaultFilters);

      expect(screen.getByRole("link", { name: "Ver detalles de JDBC" })).toBeInTheDocument();
    });

    it("does not show version count badge", () => {
      renderGroupCard(singletonGroup, defaultFilters);

      expect(screen.queryByText(/versions/)).not.toBeInTheDocument();
    });

    it("does not show expand/collapse button", () => {
      renderGroupCard(singletonGroup, defaultFilters);

      expect(screen.queryByRole("button")).not.toBeInTheDocument();
    });
  });

  describe("multi-instrumentation group", () => {
    const multiGroup: InstrumentationGroup = {
      displayName: "Apache HttpClient",
      instrumentations: [
        {
          name: "apache-httpclient-4.0",
          display_name: "Apache HttpClient",
          description: "Instrumentation for Apache HttpClient version 4",
          scope: { name: "io.opentelemetry.apache-httpclient-4.0" },
          has_javaagent: true,
          has_spans: true,
          has_metrics: false,
          _is_custom: false,
        },
        {
          name: "apache-httpclient-5.0",
          display_name: "Apache HttpClient",
          description: "Instrumentation for Apache HttpClient version 5",
          scope: { name: "io.opentelemetry.apache-httpclient-5.0" },
          has_javaagent: true,
          has_standalone_library: true,
          has_spans: true,
          has_metrics: true,
          _is_custom: false,
        },
      ],
    };

    it("renders group display name", () => {
      renderGroupCard(multiGroup, defaultFilters);

      expect(screen.getByText("Apache HttpClient")).toBeInTheDocument();
    });

    it("localizes the accessible name of the group button in Spanish", async () => {
      i18n.addResourceBundle("es", "java-agent", javaAgentEs);
      await i18n.changeLanguage("es");
      renderGroupCard(multiGroup, defaultFilters);

      expect(
        screen.getByRole("button", { name: "Grupo Apache HttpClient con 2 instrumentaciones" })
      ).toBeInTheDocument();
    });

    it("shows version count badge", () => {
      renderGroupCard(multiGroup, defaultFilters);

      expect(screen.getByText("2 versions")).toBeInTheDocument();
    });

    it("renders as a button (expandable), not a link", () => {
      renderGroupCard(multiGroup, defaultFilters);

      const button = screen.getByRole("button", {
        name: /Apache HttpClient group with 2 instrumentations/,
      });
      expect(button).toBeInTheDocument();
    });

    it("sub-items are not rendered when collapsed", () => {
      renderGroupCard(multiGroup, defaultFilters);

      expect(
        screen.queryByRole("link", { name: "View details for apache-httpclient-4.0" })
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: "View details for apache-httpclient-5.0" })
      ).not.toBeInTheDocument();
    });

    it("expands to show sub-items when clicked", async () => {
      const user = userEvent.setup();
      renderGroupCard(multiGroup, defaultFilters);

      const button = screen.getByRole("button", {
        name: /Apache HttpClient group with 2 instrumentations/,
      });
      await user.click(button);

      expect(
        screen.getByRole("link", { name: "View details for apache-httpclient-4.0" })
      ).toBeVisible();
      expect(
        screen.getByRole("link", { name: "View details for apache-httpclient-5.0" })
      ).toBeVisible();
    });

    it("collapses sub-items when clicked again", async () => {
      const user = userEvent.setup();
      renderGroupCard(multiGroup, defaultFilters);

      const button = screen.getByRole("button", {
        name: /Apache HttpClient group with 2 instrumentations/,
      });

      await user.click(button);
      expect(
        screen.getByRole("link", { name: "View details for apache-httpclient-4.0" })
      ).toBeInTheDocument();

      await user.click(button);
      expect(
        screen.queryByRole("link", { name: "View details for apache-httpclient-4.0" })
      ).not.toBeInTheDocument();
    });

    it("sets aria-expanded correctly", async () => {
      const user = userEvent.setup();
      renderGroupCard(multiGroup, defaultFilters);

      const button = screen.getByRole("button", {
        name: /Apache HttpClient group with 2 instrumentations/,
      });

      expect(button).toHaveAttribute("aria-expanded", "false");

      await user.click(button);
      expect(button).toHaveAttribute("aria-expanded", "true");

      await user.click(button);
      expect(button).toHaveAttribute("aria-expanded", "false");
    });

    it("shows aggregated Agent badge when any instrumentation has javaagent target", () => {
      renderGroupCard(multiGroup, defaultFilters);

      expect(screen.getByLabelText("Has Java Agent target")).toBeInTheDocument();
    });

    it("shows aggregated Library badge when any instrumentation has standalone library", () => {
      renderGroupCard(multiGroup, defaultFilters);

      expect(screen.getByLabelText("Has standalone library target")).toBeInTheDocument();
    });

    it("shows aggregated Spans badge when any instrumentation has spans", () => {
      renderGroupCard(multiGroup, defaultFilters);

      const spansBadges = screen.getAllByText("Spans");
      expect(spansBadges.length).toBeGreaterThanOrEqual(1);
    });

    it("shows aggregated Metrics badge when any instrumentation has metrics", () => {
      renderGroupCard(multiGroup, defaultFilters);

      const metricsBadges = screen.getAllByText("Metrics");
      expect(metricsBadges.length).toBeGreaterThanOrEqual(1);
    });

    it("sub-items link to correct detail URLs", async () => {
      const user = userEvent.setup();
      renderGroupCard(multiGroup, defaultFilters, "2.26.1");

      const button = screen.getByRole("button", {
        name: /Apache HttpClient group with 2 instrumentations/,
      });
      await user.click(button);

      const link40 = screen.getByRole("link", {
        name: "View details for apache-httpclient-4.0",
      });
      expect(link40).toHaveAttribute(
        "href",
        "/java-agent/instrumentation/apache-httpclient-4.0?version=2.26.1"
      );

      const link50 = screen.getByRole("link", {
        name: "View details for apache-httpclient-5.0",
      });
      expect(link50).toHaveAttribute(
        "href",
        "/java-agent/instrumentation/apache-httpclient-5.0?version=2.26.1"
      );
    });

    it("shows group description from first instrumentation with a description", () => {
      renderGroupCard(multiGroup, defaultFilters);

      expect(
        screen.getByText("Instrumentation for Apache HttpClient version 4")
      ).toBeInTheDocument();
    });
  });

  describe("group with no telemetry or targets", () => {
    const bareGroup: InstrumentationGroup = {
      displayName: "Bare Group",
      instrumentations: [
        {
          name: "bare-1.0",
          scope: { name: "bare" },
          has_spans: false,
          has_metrics: false,
          _is_custom: false,
        },
        {
          name: "bare-2.0",
          scope: { name: "bare" },
          has_spans: false,
          has_metrics: false,
          _is_custom: false,
        },
      ],
    };

    it("does not show Agent, Library, Spans, or Metrics badges", () => {
      renderGroupCard(bareGroup, defaultFilters);

      expect(screen.queryByText("Agent")).not.toBeInTheDocument();
      expect(screen.queryByText("Library")).not.toBeInTheDocument();
      expect(screen.queryByText("Spans")).not.toBeInTheDocument();
      expect(screen.queryByText("Metrics")).not.toBeInTheDocument();
    });
  });
});
