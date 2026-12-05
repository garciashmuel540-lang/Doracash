import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { officialBanks } from "../src/lib/official-banks.ts";

test("bank shortcuts are static official HTTPS destinations in Nicaragua", () => {
  assert.deepEqual(officialBanks.map(b => [b.name, new URL(b.href).origin]), [
    ["BAC", "https://www.sucursalelectronica.com"],
    ["LAFISE", "https://www.lafise.com"],
    ["Banpro", "https://bancadigitalv2.banprogrupopromerica.com.ni"],
  ]);
  for (const bank of officialBanks) {
    const { username, password, search } = new URL(bank.href);
    assert.equal(username || password || search, "");
  }
});

test("bank links open independently without sharing an opener or referrer", () => {
  const source = readFileSync(new URL("../src/components/bank-access.tsx", import.meta.url), "utf8");
  assert.match(source, /href=\{href\}\s+target="_blank"\s+rel="noopener noreferrer"/);
  assert.doesNotMatch(source, /<form\b|<input\b|<iframe\b|localStorage|sessionStorage|setInterval|fetch\(/);
});
