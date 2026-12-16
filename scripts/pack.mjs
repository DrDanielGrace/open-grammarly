#!/usr/bin/env node
/** Zip dist/ into release/open-grammarly-v2.0.0.zip for Chrome Web Store. */

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const dist = join(root, "dist");
const release = join(root, "release");
const zipPath = join(release, "open-grammarly-v2.0.0.zip");

if (!existsSync(join(dist, "manifest.json"))) {
  console.error("dist/ missing — run `npm run build` first");
  process.exit(1);
}
mkdirSync(release, { recursive: true });

execFileSync("zip", ["-qr", zipPath, "."], { cwd: dist, stdio: "inherit" });

const bytes = statSync(zipPath).size;
console.log(`packed -> ${zipPath} (${(bytes / 1024 / 1024).toFixed(2)} MB)`);
