import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { renderWebManifest } from "./grok-pwa-shared.mjs";

test("Doracash keeps its existing install identity and has small, correctly sized icons", () => {
  const manifest = JSON.parse(renderWebManifest("finanzas-iota-beryl.vercel.app"));
  assert.deepEqual([manifest.name, manifest.id, manifest.start_url, manifest.scope, manifest.display],
    ["Doracash", "/", "/", "/", "standalone"]);
  assert.equal(manifest.theme_color, "#171f2b");
  let bytes = 0;
  const serviceWorker = readFileSync("public/sw.js", "utf8");
  for (const icon of manifest.icons) {
    const data = readFileSync(`public${icon.src}`);
    assert.equal(data.readUInt32BE(16), Number(icon.sizes.split("x")[0]));
    assert.equal(data.readUInt32BE(20), data.readUInt32BE(16));
    assert.ok(serviceWorker.includes(JSON.stringify(icon.src)));
    bytes += data.length;
  }
  assert.ok(manifest.icons.some(icon => icon.purpose.split(" ").includes("maskable")));
  assert.ok(bytes < 100_000);
});
