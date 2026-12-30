// Patches a Next.js server internal so the server also runs on Cloudflare Workers.
//
// Next 16.5's `getMiddlewareConfig()` in next/dist/server/next-server.js loads
// `functions-config-manifest.json` with a `require()` whose path is computed at
// runtime. OpenNext bundles the server with esbuild, and esbuild turns a dynamic
// require into "Dynamic require of ... is not supported" on every request. This
// app has no Node middleware, so the method can safely return nothing.
//
// The patch is idempotent. It runs after install (postinstall) and before each
// build (prebuild), so the standalone output that OpenNext bundles gets it too.

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REL = "node_modules/next/dist/server/next-server.js";
const targets = [
  path.join(root, REL),
  path.join(root, ".next/standalone", REL),
  path.join(root, ".open-next/server-functions/default", REL),
];

const MARK = "Patched for Cloudflare Workers";
const SIGNATURE = "getMiddlewareConfig() {";
const REPLACEMENT = `getMiddlewareConfig() {
        // Patched for Cloudflare Workers: the original method loads
        // functions-config-manifest.json with a dynamic require(), which esbuild
        // (OpenNext) cannot bundle. This app has no Node middleware.
        return undefined;
    }`;

/** Returns the index of the brace that closes the block opened at `openIndex`. */
function findClosingBrace(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openIndex; i < source.length; i += 1) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      if (ch === "\\") i += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === "/" && next === "/") {
      const end = source.indexOf("\n", i);
      i = end === -1 ? source.length : end;
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      i = end === -1 ? source.length : end + 1;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "{") depth += 1;
    if (ch === "}") {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function patch(source) {
  const start = source.indexOf(SIGNATURE);
  if (start === -1) return null;
  const open = start + SIGNATURE.length - 1;
  const close = findClosingBrace(source, open);
  if (close === -1) return null;
  const method = source.slice(start, close + 1);
  if (method.includes(MARK)) return null;
  // Only touch the version that uses the runtime require.
  if (!method.includes("FUNCTIONS_CONFIG_MANIFEST")) return null;
  return source.slice(0, start) + REPLACEMENT + source.slice(close + 1);
}

let patched = 0;
for (const file of targets) {
  let source;
  try {
    source = await readFile(file, "utf-8");
  } catch {
    continue; // not built yet
  }
  const next = patch(source);
  if (next === null) continue;
  await writeFile(file, next);
  patched += 1;
  console.log(`[patch-next-workers] patched ${path.relative(root, file)}`);
}
if (patched === 0) {
  console.log("[patch-next-workers] nothing to patch");
}
