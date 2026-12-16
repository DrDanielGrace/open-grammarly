#!/usr/bin/env node
/** esbuild MV3 build: bundles TS entrypoints and copies static assets. */

import { build } from "esbuild";
import { cpSync, mkdirSync, rmSync, readdirSync, statSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const watch = process.argv.includes("--watch");

const WASM_SRC = join(root, "node_modules/harper.js/dist/harper_wasm_slim_bg.wasm");
const WASM_DST = join(dist, "harper_wasm_slim_bg.wasm");

const shared = {
  bundle: true,
  target: "chrome110",
  platform: "browser",
  sourcemap: false,
  minify: true,
  logLevel: "info",
  // harper.js contains a Node-only `import("fs")` behind a process check —
  // keep it external so the browser bundle never resolves it.
  external: ["fs"],
};

const entries = [
  {
    entryPoints: [join(root, "src/service_worker.ts")],
    outfile: join(dist, "service_worker.js"),
    format: "esm",
  },
  {
    entryPoints: [join(root, "src/content.ts")],
    outfile: join(dist, "content.js"),
    format: "iife",
  },
  {
    entryPoints: [join(root, "src/popup.ts")],
    outfile: join(dist, "popup.js"),
    format: "esm",
  },
];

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

function copyAssets() {
  mkdirSync(dist, { recursive: true });
  cpSync(join(root, "manifest.json"), join(dist, "manifest.json"));
  cpSync(join(root, "src/popup.html"), join(dist, "popup.html"));
  copyDir(join(root, "icons"), join(dist, "icons"));
  if (!existsSync(WASM_SRC)) {
    throw new Error(`Harper WASM not found at ${WASM_SRC} — run npm install first`);
  }
  cpSync(WASM_SRC, WASM_DST);
}

async function main() {
  rmSync(dist, { recursive: true, force: true });
  copyAssets();
  for (const opts of entries) {
    if (watch) {
      const { context } = await import("esbuild");
      const ctx = await context({ ...shared, ...opts });
      await ctx.watch();
      console.log(`[watch] ${opts.outfile}`);
    } else {
      await build({ ...shared, ...opts });
    }
  }
  console.log("build complete -> dist/");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
