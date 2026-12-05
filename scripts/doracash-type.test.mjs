import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

test("Doracash shares bundled Latin Modern across app text, navigation and portals", () => {
  const css = readFileSync(new URL("../src/editorial.css", import.meta.url), "utf8");
  assert.match(css, /--font-sans:\s*"Latin Modern Roman"/);
  assert.match(css, /--font-display:\s*var\(--font-sans\)/);
  assert.match(css, /html, body\s*\{\s*font-family:\s*var\(--font-sans\)/);
  assert.match(css, /\.mobile-navigation \.nav-item > span\s*\{\s*font-family:\s*var\(--font-sans\)/);
  assert.match(css, /\[data-sonner-toast\]\s*\{\s*font-family:\s*var\(--font-sans\)/);
  for (const asset of ["lmroman12-regular.otf", "lmroman12-bold.otf"]) {
    assert.ok(existsSync(new URL("../src/fonts/latin-modern/" + asset, import.meta.url)));
  }
});
