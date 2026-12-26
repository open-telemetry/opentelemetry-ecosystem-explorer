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
import { render, screen } from "@testing-library/react";
import i18n from "i18next";
import { afterEach, beforeEach, describe, expect, it } from "vite-plus/test";
import { Compass } from "@/components/icons/compass";
import { JavaIcon } from "@/components/icons/java-icon";
import { OtelLogo } from "@/components/icons/otel-logo";
import commonEs from "../../../public/locales/es/common.json";

describe("icon labels", () => {
  beforeEach(() => {
    i18n.addResourceBundle("es", "common", commonEs, true, true);
  });

  afterEach(async () => {
    await i18n.changeLanguage("en");
  });

  it.each([
    { Icon: Compass, en: "Animated Compass", es: "Brújula animada" },
    {
      Icon: JavaIcon,
      en: "Java Icon with Coffee Cup and Bar Chart",
      es: "Icono de Java con taza de café y gráfico de barras",
    },
    { Icon: OtelLogo, en: "OpenTelemetry Logo", es: "Logo de OpenTelemetry" },
  ])("names the $en in the active language", async ({ Icon, en, es }) => {
    const { unmount } = render(<Icon />);
    expect(screen.getByRole("img", { name: en })).toBeInTheDocument();
    unmount();

    await i18n.changeLanguage("es");
    render(<Icon />);
    expect(screen.getByRole("img", { name: es })).toBeInTheDocument();
  });
});
