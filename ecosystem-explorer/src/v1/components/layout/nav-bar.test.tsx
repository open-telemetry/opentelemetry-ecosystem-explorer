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
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { describe, it, expect, vi } from "vite-plus/test";
import { NavBar } from "./nav-bar";
import { ThemeProvider } from "@/theme-context";

function renderNavBar(path = "/") {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <ThemeProvider>
        <NavBar />
      </ThemeProvider>
    </MemoryRouter>
  );
}

describe("NavBar", () => {
  it("renders the OpenTelemetry brand and links the logo lockup to home", () => {
    renderNavBar();

    const homeLink = screen.getByRole("link", { name: /openTelemetry.*home/i });
    expect(homeLink).toHaveAttribute("href", "/");
    expect(screen.getByLabelText("OpenTelemetry")).toBeInTheDocument();
  });

  it("links to About and closes the open navigation panel on click", () => {
    renderNavBar();

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    fireEvent.click(toggler);

    const aboutLink = screen.getByRole("link", { name: /^about$/i });
    expect(aboutLink).toHaveAttribute("href", "/about");
    fireEvent.click(aboutLink);
    expect(aboutLink).toHaveAttribute("aria-current", "page");
    expect(toggler).toHaveAttribute("aria-expanded", "false");
  });

  it("renders a single Docs link pointing to opentelemetry.io", () => {
    renderNavBar();

    const docsLink = screen.getByRole("link", { name: /^docs$/i });
    expect(docsLink).toHaveAttribute("href", "https://opentelemetry.io/docs/");
    expect(docsLink).toHaveAttribute("target", "_blank");
    expect(docsLink).toHaveAttribute("rel", "noopener noreferrer");
  });

  it("labels the primary navigation landmark", () => {
    renderNavBar();

    expect(screen.getByRole("navigation", { name: /primary/i })).toBeInTheDocument();
  });

  it("renders the theme toggle", () => {
    renderNavBar();

    expect(screen.getByRole("button", { name: /toggle theme/i })).toBeInTheDocument();
  });

  it("renders the language toggle", () => {
    renderNavBar();

    expect(screen.getByRole("button", { name: /select language/i })).toBeInTheDocument();
  });

  it("renders the hamburger toggler collapsed by default", () => {
    renderNavBar();

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    expect(toggler).toHaveAttribute("aria-expanded", "false");
    expect(toggler).toHaveAttribute("aria-controls", "td-navbar-collapse");

    const panel = document.getElementById("td-navbar-collapse");
    expect(panel).toHaveAttribute("data-state", "closed");
  });

  it("toggles the collapse panel open and closed on click", () => {
    renderNavBar();

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    fireEvent.click(toggler);
    expect(toggler).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById("td-navbar-collapse")).toHaveAttribute("data-state", "open");

    fireEvent.click(toggler);
    expect(toggler).toHaveAttribute("aria-expanded", "false");
    expect(document.getElementById("td-navbar-collapse")).toHaveAttribute("data-state", "closed");
  });

  it("closes the panel when Escape is pressed", () => {
    renderNavBar();

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    fireEvent.click(toggler);
    expect(toggler).toHaveAttribute("aria-expanded", "true");

    act(() => {
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });

    expect(toggler).toHaveAttribute("aria-expanded", "false");
    expect(toggler).toHaveFocus();
  });

  it.each([
    ["language", /select language/i],
    ["theme", /toggle theme/i],
  ])(
    "closes an open %s menu with the first Escape and the panel with the second",
    async (_, name) => {
      const user = userEvent.setup();
      renderNavBar();

      const toggler = screen.getByRole("button", { name: /toggle navigation/i });
      await user.click(toggler);
      const menuButton = screen.getByRole("button", { name });
      await user.click(menuButton);
      expect(await screen.findByRole("menu")).toBeInTheDocument();

      await user.keyboard("{Escape}");
      expect(screen.queryByRole("menu")).not.toBeInTheDocument();
      expect(toggler).toHaveAttribute("aria-expanded", "true");
      expect(menuButton).toHaveFocus();

      await user.keyboard("{Escape}");
      expect(toggler).toHaveAttribute("aria-expanded", "false");
      expect(toggler).toHaveFocus();
    }
  );

  it.each(["About", "Search"])(
    "gives the focus back to the toggler when %s is chosen in the panel with the keyboard only",
    async (name) => {
      const user = userEvent.setup();
      renderNavBar();

      const toggler = screen.getByRole("button", { name: /toggle navigation/i });
      const link = screen.getByRole("link", { name });

      // fireEvent doesn't focus what it clicks, so the link doesn't match :focus-visible here.
      fireEvent.click(toggler);
      fireEvent.click(link);
      expect(toggler).not.toHaveFocus();

      fireEvent.click(toggler);
      act(() => link.focus());
      await user.keyboard("{Enter}");
      expect(toggler).toHaveAttribute("aria-expanded", "false");
      expect(toggler).toHaveFocus();
    }
  );

  it("links to the search page and closes the open navigation panel on click", () => {
    renderNavBar();

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    fireEvent.click(toggler);

    const searchLink = screen.getByRole("link", { name: "Search" });
    // The bar hides the text, so the icon needs the label. The mobile panel shows the text.
    expect(searchLink).toHaveAttribute("aria-label", "Search");
    expect(searchLink).toHaveTextContent("Search");
    expect(searchLink).toHaveAttribute("href", "/search");
    fireEvent.click(searchLink);
    expect(searchLink).toHaveAttribute("aria-current", "page");
    expect(toggler).toHaveAttribute("aria-expanded", "false");
  });
});

describe("NavBar ecosystems menu", () => {
  const getTrigger = () => screen.getByRole("button", { name: "Ecosystems" });
  const getList = () => screen.getByRole("list", { name: "Ecosystems" });
  const getLink = (name: string) => within(getList()).getByRole("link", { name });

  function expectOpen(open: boolean) {
    expect(getTrigger()).toHaveAttribute("aria-expanded", String(open));
    expect(getList()).toHaveAttribute("data-state", open ? "open" : "closed");
  }

  it("opens a list with a link to every ecosystem", async () => {
    const user = userEvent.setup();
    renderNavBar();

    expectOpen(false);
    expect(getTrigger()).toHaveAttribute("aria-controls", getList().id);
    // The mobile panel shows this heading in place of the button.
    expect(screen.getByRole("heading", { level: 2, name: "Ecosystems" })).toBeInTheDocument();

    await user.click(getTrigger());

    expectOpen(true);
    expect(
      within(getList())
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")])
    ).toEqual([
      ["Collector", "/collector"],
      ["Java Agent", "/java-agent"],
      ["Python", "/python/instrumentation"],
      ["JavaScript", "/javascript/instrumentation"],
      ["Semantic conventions", "/semantic-conventions"],
    ]);

    await user.click(getTrigger());
    expectOpen(false);
  });

  it("closes on Escape and gives the focus back to its button", async () => {
    const user = userEvent.setup();
    renderNavBar();

    await user.click(getTrigger());
    await user.tab();
    expect(getLink("Collector")).toHaveFocus();

    await user.keyboard("{Escape}");
    expectOpen(false);
    expect(getTrigger()).toHaveFocus();
  });

  it("closes on a press outside, not on one inside", async () => {
    const user = userEvent.setup();
    renderNavBar();

    await user.click(getTrigger());
    await user.click(getList());
    expectOpen(true);

    await user.click(document.body);
    expectOpen(false);
  });

  it("closes when the focus moves on and its button never had it, as after a click in Safari", () => {
    renderNavBar();

    fireEvent.click(getTrigger());
    expect(getTrigger()).not.toHaveFocus();
    expectOpen(true);

    act(() => screen.getByRole("link", { name: "About" }).focus());
    expectOpen(false);
  });

  it("stays open while Tab moves through the links and closes when it leaves them", async () => {
    const user = userEvent.setup();
    renderNavBar();

    await user.click(getTrigger());
    await user.tab({ shift: true });
    expectOpen(false);

    await user.tab();
    await user.keyboard("{Enter}");
    for (let i = 0; i < 5; i++) await user.tab();
    expect(getLink("Semantic conventions")).toHaveFocus();
    expectOpen(true);

    await user.tab();
    expect(screen.getByRole("link", { name: "About" })).toHaveFocus();
    expectOpen(false);
  });

  it("closes with the open navigation panel when a link is chosen", async () => {
    const user = userEvent.setup();
    renderNavBar();

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    await user.click(toggler);
    await user.click(getTrigger());
    await user.click(getLink("Python"));

    expectOpen(false);
    expect(toggler).toHaveAttribute("aria-expanded", "false");
    expect(getLink("Python")).toHaveAttribute("aria-current", "true");
  });

  it("gives the focus back to its button when a link is chosen with the keyboard only", async () => {
    const user = userEvent.setup();
    renderNavBar();

    // fireEvent doesn't focus what it clicks, so no link matches :focus-visible here.
    fireEvent.click(getTrigger());
    fireEvent.click(getLink("Collector"));
    expectOpen(false);
    expect(getTrigger()).not.toHaveFocus();

    getTrigger().focus();
    await user.keyboard("{Enter}");
    await user.tab();
    await user.keyboard("{Enter}");
    expectOpen(false);
    expect(getTrigger()).toHaveFocus();
  });

  it("gives the focus to the toggler when a link is chosen in the panel with the keyboard", async () => {
    const user = userEvent.setup();
    renderNavBar();
    // The panel hides this button, and a hidden button can't take the focus.
    vi.spyOn(getTrigger(), "focus").mockImplementation(() => {});

    const toggler = screen.getByRole("button", { name: /toggle navigation/i });
    fireEvent.click(toggler);
    act(() => getLink("Python").focus());
    await user.keyboard("{Enter}");
    expect(toggler).toHaveAttribute("aria-expanded", "false");
    expect(toggler).toHaveFocus();
  });

  it.each([
    ["/collector", "Collector"],
    ["/collector/components/contrib/redisreceiver/diff", "Collector"],
    ["/java-agent", "Java Agent"],
    ["/java-agent/instrumentation/jdbc", "Java Agent"],
    ["/java-agent/configuration/builder", "Java Agent"],
    ["/python/instrumentation", "Python"],
    ["/python/instrumentation/flask", "Python"],
    ["/javascript/instrumentation/instrumentation-express", "JavaScript"],
    ["/semantic-conventions/timeline", "Semantic conventions"],
  ])("marks the current ecosystem at %s", (path, name) => {
    renderNavBar(path);

    const current = within(getList())
      .getAllByRole("link")
      .filter((link) => link.hasAttribute("aria-current"));
    expect(current).toEqual([getLink(name)]);
    expect(getTrigger()).toHaveClass("active");
    expect(getTrigger()).not.toHaveAttribute("aria-current");
  });

  it.each(["/", "/about", "/search"])("marks no ecosystem at %s", (path) => {
    renderNavBar(path);

    for (const link of within(getList()).getAllByRole("link")) {
      expect(link).not.toHaveAttribute("aria-current");
    }
    expect(getTrigger()).not.toHaveClass("active");
  });
});
