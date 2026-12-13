import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const tokens = read("../lib/tokens.css");
const theme = read("../app/globals.css");
const home = read("../app/app/page.tsx");
const card = read("../components/Placeholder.tsx");
const brief = read("../../docs/BRIEF.md");
const controls = [
  "../components/ui/button.tsx",
  "../components/ui/badge.tsx",
  "../components/ui/input.tsx",
  "../components/ui/input-group.tsx",
  "../components/ui/textarea.tsx",
].map(read).join("\n");

function colorValue(name) {
  const match = tokens.match(new RegExp(`^\\s*${name}:\\s*(#[0-9a-f]{6});?$`, "im"));
  assert.ok(match, `Expected ${name} to have a hex color value`);
  return match[1];
}

function luminance(hex) {
  const channels = hex.slice(1).match(/.{2}/g).map((channel) => parseInt(channel, 16) / 255);
  const [red, green, blue] = channels.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground, background) {
  const values = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}

test("the design tokens match the approved palette", () => {
  const expected = {
    "--bg": "#faf9fe",
    "--primary": "#111111",
    "--purple": "#5a55ed",
    "--purple-strong": "#3e3085",
    "--purple-soft": "#9aa0f8",
    "--purple-tint": "#ecebfd",
    "--card": "#ffffff",
    "--text": "#111111",
  };

  for (const [name, value] of Object.entries(expected)) {
    assert.equal(colorValue(name), value, `${name} should stay on the approved palette`);
  }
});

test("accessible foreground and focus pairings meet their contrast thresholds", () => {
  const white = "#ffffff";
  const primary = colorValue("--primary");
  const purple = colorValue("--purple");
  const strong = colorValue("--purple-strong");
  const soft = colorValue("--purple-soft");
  const tint = colorValue("--purple-tint");
  const muted = colorValue("--muted");
  const page = colorValue("--bg");
  const lightSurfaces = [colorValue("--card"), page, colorValue("--surface-subtle"), tint];

  assert.ok(contrast(white, primary) >= 4.5, "white on primary should meet AA");
  assert.ok(contrast(white, strong) >= 4.5, "white on purple-strong should meet AA");
  assert.ok(contrast(purple, page) >= 3, "the light-theme focus ring should be visible");
  assert.ok(contrast(soft, "#0e0f11") >= 3, "the dark-theme focus ring should be visible");
  assert.ok(contrast(colorValue("--border"), page) >= 3, "light control borders should be visible");
  assert.ok(contrast(purple, tint) >= 3, "selected navigation icons should be visible");

  const darkTheme = tokens.match(/\.theme-vod\s*\{([^}]*)\}/s)?.[1];
  assert.ok(darkTheme, "the dark VOD theme should remain defined");
  const darkValue = (name) => darkTheme.match(new RegExp(`^\\s*${name}:\\s*(#[0-9a-f]{6});`, "im"))?.[1];
  assert.ok(contrast(darkValue("--border"), darkValue("--card")) >= 3, "dark control borders should be visible");
  assert.ok(contrast(darkValue("--primary-text"), darkValue("--primary")) >= 4.5, "dark primary buttons should meet AA");
  assert.ok(contrast(darkValue("--primary-text"), soft) >= 4.5, "dark primary hover should meet AA");
  assert.ok(contrast(darkValue("--muted"), darkValue("--surface-hover")) >= 4.5, "dark disabled buttons should meet AA");

  for (const surface of lightSurfaces) {
    assert.ok(contrast(strong, surface) >= 4.5, `purple-strong should meet AA on ${surface}`);
    assert.ok(contrast(muted, surface) >= 4.5, `muted text should meet AA on ${surface}`);
  }

  assert.ok(contrast(strong, soft) < 4.5, "normal text must not use purple-strong on purple-soft");
  assert.ok(contrast(soft, page) < 3, "purple-soft must not be the only light active indicator");
});

test("the theme has no lime, gradient or blue, and Up next is a white card", () => {
  const source = `${tokens}\n${theme}\n${home}\n${brief}`;

  assert.doesNotMatch(source, /#d4f04a|lime|ai-gradient|AI gradient/i);
  assert.doesNotMatch(theme, /--color-live|--color-live-foreground|@utility bg-ai-gradient/);
  assert.doesNotMatch(source, /--(?:color-)?blue|bg-blue/);
  assert.match(home, /<Card className="[^"]*">\s*<div>\s*<h2[^>]*>\s*<span[^>]*>\s*Up next/);
  assert.match(card, /bg-card[^"]*text-card-foreground/);
});

test("shared controls use solid focus and invalid-state colors", () => {
  assert.doesNotMatch(controls, /ring-(?:ring|invalid|destructive)\/|border-destructive/);
  assert.match(controls, /focus-visible:ring-ring/);
  assert.match(controls, /aria-invalid:border-invalid/);
  assert.match(controls, /aria-invalid:ring-invalid/);
  assert.match(controls, /hover:bg-primary-hover active:bg-primary-hover/);
  assert.match(controls, /disabled:bg-accent/);
});
test("card edges are light, while control edges keep 3:1 contrast", () => {
  assert.match(tokens, /--separator: #e6e4f3/);
  assert.match(card, /border-separator/);
  assert.doesNotMatch(read("../components/ui/input.tsx"), /border-separator/);
});
