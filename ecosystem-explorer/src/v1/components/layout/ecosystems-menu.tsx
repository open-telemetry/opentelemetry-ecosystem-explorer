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
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { matchPath, NavLink, useLocation } from "react-router-dom";
import { useTranslation } from "react-i18next";

const ECOSYSTEMS = [
  { id: "collector", to: "/collector" },
  { id: "javaAgent", to: "/java-agent" },
  { id: "python", to: "/python/instrumentation" },
  { id: "javascript", to: "/javascript/instrumentation" },
  { id: "semanticConventions", to: "/semantic-conventions" },
] as const;

interface EcosystemsMenuProps {
  /** Called when a link is chosen, so that the mobile panel can close as well. */
  onNavigate: (event: MouseEvent<HTMLAnchorElement>) => void;
}

/*
 * Ecosystems menu for the v1 navbar. It looks and closes like LanguageToggle and
 * ThemeToggle, but its rows are pages and not choices. So it's a disclosure (a
 * button and a list of links inside the primary `<nav>`) and not a Radix menu.
 *
 * Below `md` the mobile panel shows the same list under a heading, without the
 * button. That switch and all other visuals live in
 * `src/v1/styles/ecosystems-menu.css`.
 */
export function EcosystemsMenu({ onNavigate }: EcosystemsMenuProps) {
  const { t } = useTranslation("layout");
  const { pathname } = useLocation();
  const [isOpen, setIsOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setIsOpen(false);
      triggerRef.current?.focus();
    };
    // Closes on a press outside and when the focus lands outside. A blur isn't enough for that:
    // Safari doesn't focus a clicked button, so there is nothing to blur.
    const onOutside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setIsOpen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onOutside);
    document.addEventListener("focusin", onOutside);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onOutside);
      document.removeEventListener("focusin", onOutside);
    };
  }, [isOpen]);

  // Same match as the links below, so the button is active whenever one of them is.
  const isActive = ECOSYSTEMS.some(({ to }) => matchPath({ path: to, end: false }, pathname));

  return (
    <div ref={rootRef} className="td-ecosystems-menu">
      <button
        ref={triggerRef}
        type="button"
        className={`nav-link td-ecosystems-menu__trigger${isActive ? " active" : ""}`}
        aria-controls="td-ecosystems-menu-list"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((open) => !open)}
      >
        {t("v1.navBar.ecosystems.title")}
      </button>
      <h2 id="td-ecosystems-menu-heading" className="td-ecosystems-menu__heading">
        {t("v1.navBar.ecosystems.title")}
      </h2>
      <ul
        id="td-ecosystems-menu-list"
        className="td-ecosystems-menu__list"
        aria-labelledby="td-ecosystems-menu-heading"
        data-state={isOpen ? "open" : "closed"}
      >
        {ECOSYSTEMS.map(({ id, to }) => (
          <li key={id}>
            <NavLink
              to={to}
              className="nav-link td-ecosystems-menu__link"
              // Not "page": the link also counts as current on every page below it.
              aria-current="true"
              onClick={(event) => {
                setIsOpen(false);
                // A keyboard user would lose the focus with the closing list, so the button gets
                // it. Not after a mouse click: Space would open the menu instead of scrolling.
                if (event.currentTarget.matches(":focus-visible")) triggerRef.current?.focus();
                onNavigate(event);
              }}
            >
              {t(`v1.navBar.ecosystems.${id}`)}
            </NavLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
