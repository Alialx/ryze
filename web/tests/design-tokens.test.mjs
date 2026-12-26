import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { readdirSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const tokens = read("../lib/tokens.css");
const theme = read("../app/globals.css");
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
  const match = tokens.match(new RegExp(`^\\s*${name}:\\s*(#[0-9a-f]{6});?\\s*(?:/\\*.*\\*/)?$`, "im"));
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
    "--bg": "#f8f9fd",
    "--brain-light": "#dadffc",
    "--blue": "#77acf8",
    "--blue-soft": "#9bcaf8",
    "--blue-tint": "#c3ddf8",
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
  assert.ok(contrast(colorValue("--faint"), white) >= 4.5, "small labels should meet AA on white cards");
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

/** Every source file of the web app, for checks that apply everywhere. */
function webSources(dir = new URL("../", import.meta.url)) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (["node_modules", ".next", "public", "tests"].includes(entry.name)) return [];
    const url = new URL(entry.name + (entry.isDirectory() ? "/" : ""), dir);
    if (entry.isDirectory()) return webSources(url);
    return /\.(tsx?|css)$/.test(entry.name) ? [{ name: url.pathname, text: readFileSync(url, "utf8") }] : [];
  });
}

test("solid fills only: no gradients or lime anywhere in the app", () => {
  const files = webSources();
  assert.ok(files.length > 40, "the scan should see the whole app");
  for (const { name, text } of files) {
    assert.doesNotMatch(text, /gradient\(|bg-gradient|bg-linear|bg-radial|bg-conic|from-\[|ai-gradient/i, name);
  }
  assert.doesNotMatch(`${tokens}\n${theme}\n${brief}`, /#d4f04a|lime|AI gradient/i);
  assert.match(card, /bg-card[^"]*text-card-foreground/);
});

test("Home colour pairings meet WCAG AA, and icons 3:1", () => {
  const c = (name) => colorValue(name);
  const white = "#ffffff";
  // Text pairings: [foreground, background]
  const text = [
    [white, c("--purple-strong")], // Up next card
    [c("--purple"), c("--bg")], // greeting subtitle
    [c("--purple-strong"), white], // white buttons and question chips
    [c("--purple-strong"), c("--brain-light")], // Suggested, change badges, date chip, Ask Ryze card
    [c("--purple-strong"), c("--blue-tint")], // Scheduled, Medium
    [c("--purple-strong"), c("--blue-soft")], // In progress
    [c("--success-text"), c("--success-tint")], // Completed
    [c("--danger-text"), c("--danger-tint")], // Overdue, High, negative change
    [c("--low-text"), c("--bg")], // Low
  ];
  for (const [foreground, background] of text) {
    assert.ok(contrast(foreground, background) >= 4.5, `${foreground} on ${background}`);
  }
  // Icon pairings: tiles and icons
  const icons = [
    [white, c("--purple")],
    [white, c("--purple-strong")],
    [c("--purple-strong"), c("--blue-tint")],
    [c("--purple"), c("--brain-light")],
    [c("--purple-strong"), c("--blue")], // call and meeting tiles
    [c("--purple-strong"), c("--purple-soft")], // note tiles
    [c("--purple"), white], // check circles in Highlights
  ];
  for (const [foreground, background] of icons) {
    assert.ok(contrast(foreground, background) >= 3, `icon ${foreground} on ${background}`);
  }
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
