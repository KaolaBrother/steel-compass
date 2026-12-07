import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (name) => readFileSync(new URL(`./${name}`, import.meta.url), "utf8");
const tokensCss = read("ui-tokens.css");
const kitCss = read("ui-kit.css");

function tokenValue(name) {
  const match = tokensCss.match(new RegExp(`--ui-${name}:\\s*([^;]+);`));
  assert.ok(match, `--ui-${name} is not declared`);
  return match[1].trim();
}

function parseColour(value) {
  const hex = value.trim().match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/iu);
  if (hex) {
    const digits =
      hex[1].length === 3
        ? hex[1].split("").map((c) => c + c).join("")
        : hex[1];
    return {
      r: parseInt(digits.slice(0, 2), 16),
      g: parseInt(digits.slice(2, 4), 16),
      b: parseInt(digits.slice(4, 6), 16),
      a: 1,
    };
  }
  const fn = value.trim().match(/^rgba?\(([^)]+)\)$/u);
  assert.ok(fn, `cannot parse colour ${value}`);
  const parts = fn[1].split(",").map((part) => Number(part.trim()));
  return { r: parts[0], g: parts[1], b: parts[2], a: parts.length > 3 ? parts[3] : 1 };
}

function over(fg, bg) {
  const a = fg.a + bg.a * (1 - fg.a);
  const mix = (f, b) => (f * fg.a + b * bg.a * (1 - fg.a)) / a;
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a };
}

function linear(channel) {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

function luminance({ r, g, b }) {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function ratio(fg, bg) {
  const [hi, lo] = luminance(fg) > luminance(bg) ? [luminance(fg), luminance(bg)] : [luminance(bg), luminance(fg)];
  return (hi + 0.05) / (lo + 0.05);
}

function ruleBody(css, selector) {
  for (const match of css.matchAll(/([^{}@]+)\{([^{}]*)\}/g)) {
    if (match[1].trim() === selector) return match[2];
  }
  return null;
}

function declaredPx(css, selector, property) {
  const body = ruleBody(css, selector);
  assert.ok(body, `${selector} rule is missing`);
  const decl = body.match(new RegExp(`${property}:\\s*([^;]+);`));
  assert.ok(decl, `${selector} does not declare ${property}`);
  const value = decl[1].trim().match(/^var\(--ui-([a-z-]+)\)$/u);
  const px = Number.parseFloat(value ? tokenValue(value[1]) : decl[1]);
  assert.ok(Number.isFinite(px), `${selector} ${property} is not a length: ${decl[1]}`);
  return px;
}

test("every text-on-surface token pair reaches 4.5:1", () => {
  const ink = parseColour(tokenValue("ink"));
  const surfaces = {
    ink,
    panel: over(parseColour(tokenValue("panel")), ink),
    "plate-top": parseColour(tokenValue("plate-top")),
    "plate-bottom": parseColour(tokenValue("plate-bottom")),
    "plate-player-top": parseColour(tokenValue("plate-player-top")),
    "plate-player-bottom": parseColour(tokenValue("plate-player-bottom")),
  };
  const pairs = {
    ink: ["paper", "steel", "player", "alert", "support"],
    panel: ["paper", "steel", "player", "alert", "support"],
    "plate-top": ["paper", "player"],
    "plate-bottom": ["paper", "player"],
    "plate-player-top": ["paper", "player"],
    "plate-player-bottom": ["paper", "player"],
  };
  for (const [surface, texts] of Object.entries(pairs)) {
    for (const text of texts) {
      const value = ratio(parseColour(tokenValue(text)), surfaces[surface]);
      assert.ok(value >= 4.5, `--ui-${text} on --ui-${surface} is ${value.toFixed(2)}:1`);
    }
  }
});

test("interactive components are at least 44 css px in both directions", () => {
  assert.ok(declaredPx(kitCss, ".ui-button", "min-width") >= 44);
  assert.ok(declaredPx(kitCss, ".ui-button", "min-height") >= 44);
  for (const variant of [".ui-button-primary", ".ui-button-secondary", ".ui-button-ghost"]) {
    const body = ruleBody(kitCss, variant);
    assert.ok(!/min-width|min-height/u.test(body), `${variant} shrinks the target size`);
  }
});

test("the new foundation files carry no http resource reference", () => {
  const files = [
    "ui-tokens.css",
    "ui-kit.css",
    "ui-kit.mjs",
    "ui-kit.test.mjs",
    "icons.mjs",
    "icons.test.mjs",
    "ui-gallery.html",
    "ui-gallery.js",
    "ui-contract.test.mjs",
    "hud.mjs",
    "hud.css",
    "teaching.mjs",
    "teaching.css",
    "stage-flow.mjs",
    "stage-panels.mjs",
    "screens.css",
  ];
  const pattern = /https?:\/\//u;
  for (const file of files) {
    assert.equal(pattern.test(read(file)), false, `${file} references an external URL`);
  }
});
