#!/usr/bin/env node
/**
 * Build the Open Grammarly 2.0 showcase site into site-dist/.
 *
 * Output layout (all paths relative — safe under any subpath):
 *   site-dist/index.html
 *   site-dist/app.js
 *   site-dist/harper_wasm_slim_bg.wasm
 *   site-dist/icons/*
 *   site-dist/downloads/open-grammarly-v2.0.0.zip
 */

import { build } from "esbuild";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const site = join(root, "site");
const out = join(root, "site-dist");

const WASM_SRC = join(root, "node_modules/harper.js/dist/harper_wasm_slim_bg.wasm");
const ZIP_SRC = join(root, "release/open-grammarly-v2.0.0.zip");

function copyDir(srcDir, dstDir) {
  if (!existsSync(srcDir)) return;
  mkdirSync(dstDir, { recursive: true });
  for (const name of readdirSync(srcDir)) {
    const s = join(srcDir, name);
    const d = join(dstDir, name);
    if (statSync(s).isDirectory()) copyDir(s, d);
    else cpSync(s, d);
  }
}

// Ensure the extension zip exists before packaging the site.
if (!existsSync(ZIP_SRC)) {
  console.log("release zip missing — running npm run build && npm run pack");
  execSync("npm run build && npm run pack", { cwd: root, stdio: "inherit" });
}
if (!existsSync(ZIP_SRC)) {
  throw new Error(`extension zip still missing at ${ZIP_SRC}`);
}
if (!existsSync(WASM_SRC)) {
  throw new Error(`Harper WASM not found at ${WASM_SRC} — run npm install`);
}

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, "downloads"), { recursive: true });

cpSync(join(site, "index.html"), join(out, "index.html"));
copyDir(join(root, "icons"), join(out, "icons"));
copyDir(join(site, "icons"), join(out, "icons"));
cpSync(WASM_SRC, join(out, "harper_wasm_slim_bg.wasm"));
cpSync(ZIP_SRC, join(out, "downloads/open-grammarly-v2.0.0.zip"));

await build({
  entryPoints: [join(site, "app.ts")],
  outfile: join(out, "app.js"),
  bundle: true,
  format: "esm",
  target: "chrome110",
  platform: "browser",
  sourcemap: false,
  minify: true,
  logLevel: "info",
  // harper.js contains a Node-only import("fs") behind a process check.
  external: ["fs"],
});

console.log("site build complete -> site-dist/");
