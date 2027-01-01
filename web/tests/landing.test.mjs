import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const web = fileURLToPath(new URL("..", import.meta.url));
const read = (file) => readFileSync(path.join(web, file), "utf8");
const landing = readdirSync(path.join(web, "components", "landing"))
  .filter((file) => file.endsWith(".tsx"))
  .map((file) => read(path.join("components", "landing", file)))
  .join("\n")
  .replaceAll("&apos;", "'")
  .replace(/\s+/g, " ");

const mask = [...read("components/landing/brain-mask.ts").matchAll(/^\s*"([^"]*)",$/gm)].map((match) => match[1]);

function averageShade(rows) {
  const shades = rows.flatMap((row) => Array.from(row, Number)).filter((shade) => shade > 0);
  return shades.reduce((sum, shade) => sum + shade, 0) / shades.length;
}

test("the brain mask is 64 x 40 with shades 0 to 5", () => {
  assert.equal(mask.length, 40);
  for (const row of mask) assert.match(row, /^[0-5]{64}$/);
});

test("the brain gets darker toward the stem, and the stem tapers", () => {
  const [top, middle, bottom] = [mask.slice(0, 10), mask.slice(15, 25), mask.slice(30)].map(averageShade);
  assert.ok(top < middle && middle < bottom, `${top} < ${middle} < ${bottom}`);
  const width = (row) => row.replaceAll("0", "").length;
  assert.ok(width(mask[39]) < width(mask[34]));
});

test("the landing page has the agreed copy", () => {
  for (const copy of [
    "One mastermind for your whole team.",
    "Your League of Legends team's shared memory of every VOD, note and debrief. Built for coaches, analysts and players.",
    "Stop asking whoever wrote it. Ask Ryze.",
    "Built for the Sky's the Limit 2026 hackathon",
    "Ryze isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing League of Legends.",
  ]) {
    assert.ok(landing.includes(copy), copy);
  }
});

test("app links all go through APP_ROOT", () => {
  const files = readdirSync(web, { recursive: true, encoding: "utf8" }).filter(
    (file) => /^(app|components|lib)[\\/].*\.tsx?$/.test(file),
  );
  assert.ok(files.length > 20);
  for (const file of files) {
    // API calls (PATCH /insights/{id}) aren't links
    assert.doesNotMatch(read(file), /(?<!"PATCH", )["'`]\/(media|vods|players|opponents|insights|settings)\/?(["'`]|\$\{)(?!\)|[^}]*\}\/(playback|drawings))/, file);
  }
});
