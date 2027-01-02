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
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vite-plus/test";

const STYLES_DIR = dirname(fileURLToPath(import.meta.url));
const TOKENS = readFileSync(join(STYLES_DIR, "tokens.css"), "utf8");
const V1_TOKENS = readFileSync(join(STYLES_DIR, "../v1/styles/tokens.css"), "utf8");
const V1_BUTTONS = readFileSync(join(STYLES_DIR, "../v1/styles/buttons.css"), "utf8");

// WCAG 2.1 AA minimum for normal-size text (1.4.3).
const AA_TEXT = 4.5;

const AA_NON_TEXT = 3;

/** Custom properties declared in the first rule whose selector ends with `selector`. */
function declarations(css: string, selector: string): Map<string, string> {
  const rules = css.replace(/\/\*[\s\S]*?\*\//g, ""); // comments can contain braces
  const start = rules.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`No rule for ${selector}`);
  const body = rules.slice(start, rules.indexOf("}", start));
  const tokens = new Map<string, string>();
  for (const [, name, value] of body.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    tokens.set(name, value.trim());
  }
  return tokens;
}

function resolve(tokens: Map<string, string>, name: string): string {
  const value = tokens.get(name);
  if (value === undefined) throw new Error(`${name} is not declared`);
  const reference = /^var\((--[\w-]+)\)$/.exec(value);
  return reference ? resolve(tokens, reference[1]) : value;
}

/** Red, green and blue of an `H S% L%` triplet, each from 0 to 1. */
function toRgb(triplet: string): number[] {
  const [h, s, l] = triplet.split(/\s+/).map((part) => Number.parseFloat(part));
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  return [0, 8, 4].map((n) => {
    const k = (n + h / 30) % 12;
    return l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  });
}

/** Relative luminance, per WCAG 2.1. */
function luminance(rgb: number[]): number {
  const [r, g, b] = rgb.map((value) =>
    value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contrast of two triplets. With `tint`, the second one has that color over it at 10% opacity. */
function contrast(a: string, b: string, tint = b): number {
  const over = toRgb(tint);
  const back = toRgb(b).map((value, i) => 0.9 * value + 0.1 * over[i]);
  const [lighter, darker] = [luminance(toRgb(a)), luminance(back)].sort((x, y) => y - x);
  return (lighter + 0.05) / (darker + 0.05);
}

function outlineToken(selector: string): string {
  const start = V1_BUTTONS.indexOf(`\n${selector} {`);
  if (start === -1) throw new Error(`No rule for ${selector}`);
  const body = V1_BUTTONS.slice(start, V1_BUTTONS.indexOf("}", start));
  const token = /outline(?:-color)?:[^;]*var\((--[\w-]+)\)/.exec(body);
  if (!token) throw new Error(`${selector} has no outline color`);
  return token[1];
}

const SURFACES = ["--background-hsl", "--card-hsl", "--card-secondary-hsl", "--muted-hsl"] as const;

const THEMES = [
  {
    theme: "dark",
    tokens: declarations(TOKENS, '[data-theme="dark"]'),
    v1Background: resolve(declarations(V1_TOKENS, ".v1-app"), "--background-hsl"),
  },
  {
    theme: "light",
    tokens: declarations(TOKENS, '[data-theme="light"]'),
    v1Background: resolve(
      declarations(V1_TOKENS, '[data-theme="light"] .v1-app'),
      "--background-hsl"
    ),
  },
];

describe("primary color tokens", () => {
  describe.each(THEMES)("$theme theme", ({ tokens, v1Background }) => {
    const primary = resolve(tokens, "--primary-hsl");

    it.each(SURFACES)("primary text clears WCAG AA on %s", (surface) => {
      expect(contrast(primary, resolve(tokens, surface))).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it("primary text clears WCAG AA on the V1 page background", () => {
      expect(contrast(primary, v1Background)).toBeGreaterThanOrEqual(AA_TEXT);
    });

    it("primary-foreground text clears WCAG AA on a primary fill", () => {
      expect(contrast(resolve(tokens, "--primary-foreground-hsl"), primary)).toBeGreaterThanOrEqual(
        AA_TEXT
      );
    });
  });
});

describe("navbar accent", () => {
  it.each(THEMES)("clears WCAG AA as text on the navbar in the $theme theme", ({ tokens }) => {
    const navbar = new Map([...tokens, ...declarations(TOKENS, ":root")]);

    expect(
      contrast(resolve(navbar, "--navbar-accent-hsl"), resolve(navbar, "--navbar-bg-hsl"))
    ).toBeGreaterThanOrEqual(AA_TEXT);
  });
});

describe("V1 button focus ring", () => {
  it.each(THEMES)("clears WCAG AA on the $theme page background", ({ tokens, v1Background }) => {
    const ring = resolve(tokens, outlineToken(".td-btn:focus-visible"));

    expect(contrast(ring, v1Background)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });

  it.each(THEMES)("clears WCAG AA on the hero in the $theme theme", ({ tokens }) => {
    const ring = resolve(tokens, outlineToken(".td-cover-block .td-btn:focus-visible"));
    const hero = resolve(declarations(V1_TOKENS, ".v1-app"), "--cover-block-bg-from-hsl");

    expect(contrast(ring, hero)).toBeGreaterThanOrEqual(AA_NON_TEXT);
  });
});

describe("V1 YAML colors", () => {
  // In light mode both V1 blocks apply, and the light one wins.
  const v1Themes = [
    { theme: "dark", base: '[data-theme="dark"]', v1: [".v1-app"] },
    {
      theme: "light",
      base: '[data-theme="light"]',
      v1: [".v1-app", '[data-theme="light"] .v1-app'],
    },
  ].map(({ theme, base, v1 }) => ({
    theme,
    tokens: new Map([
      ...declarations(TOKENS, base),
      ...v1.flatMap((block) => [...declarations(V1_TOKENS, block)]),
    ]),
  }));

  it.each(v1Themes)(
    "clear WCAG AA in the highlighted section in the $theme theme",
    ({ tokens }) => {
      const background = resolve(tokens, "--code-bg-hsl");
      const highlight = resolve(tokens, "--otel-orange-hsl");
      const colors = [...tokens.keys()].filter((name) => name.startsWith("--syntax-"));

      expect(colors).toHaveLength(6);
      for (const name of [...colors, "--foreground-hsl"]) {
        expect(contrast(resolve(tokens, name), background, highlight), name).toBeGreaterThanOrEqual(
          AA_TEXT
        );
      }
    }
  );
});
