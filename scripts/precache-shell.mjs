// Stamp the deployed worker after Nitro has emitted Vercel's static bundle.
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";

const output = new URL("../.vercel/output/static/", import.meta.url);
const assets = (await readdir(new URL("assets/", output)))
  .filter(name => /\.(js|css|woff2?|otf)$/.test(name)).sort().map(name => `/assets/${name}`);
if (!assets.some(name => name.endsWith(".js"))) throw new Error("Faltan los módulos de Doracash");
const worker = new URL("sw.js", output);
const source = await readFile(worker, "utf8");
const version = createHash("sha256").update(source).update(JSON.stringify(assets))
  .update(process.env.VERCEL_GIT_COMMIT_SHA ?? "").digest("hex").slice(0, 16);
await writeFile(worker, source.replace("const buildAssets = [];", `const buildAssets = ${JSON.stringify(assets)};`)
  .replace("doracash-shell-dev", `doracash-shell-${version}`));
