#!/usr/bin/env node
/**
 * Compila mcp/ui/app.js (+ @modelcontextprotocol/ext-apps), mcp/ui/styles.css
 * e tutte le icone PNG/WEBP presenti in mcp/assets/icons/ (come data URI base64)
 * in un unico file HTML self-contained mcp/dist/dashboard.html conforme alla CSP MCP Apps.
 */
import fs from "node:fs";
import path from "node:path";
import * as esbuild from "esbuild";

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
const UI_DIR = path.join(DIR, "ui");
const DIST_DIR = path.join(DIR, "dist");
const ICONS_DIR = path.join(DIR, "assets", "icons");
fs.mkdirSync(DIST_DIR, { recursive: true });

// Load all local PNG/WEBP icons as base64 data URIs (CSP-safe, 0ms load, works offline)
const iconsMap = {};
if (fs.existsSync(ICONS_DIR)) {
  for (const file of fs.readdirSync(ICONS_DIR)) {
    const ext = path.extname(file).toLowerCase();
    if (![".png", ".webp", ".svg"].includes(ext)) continue;
    const key = path.basename(file, ext);
    const buf = fs.readFileSync(path.join(ICONS_DIR, file));
    const mime = ext === ".webp" ? "image/webp" : ext === ".svg" ? "image/svg+xml" : "image/png";
    iconsMap[key] = `data:${mime};base64,${buf.toString("base64")}`;
  }
}

const built = await esbuild.build({
  entryPoints: [path.join(UI_DIR, "app.js")],
  bundle: true,
  format: "iife",
  minify: true,
  write: false,
  target: ["es2022"],
  define: { "process.env.NODE_ENV": '"production"' }
});

const jsCode = built.outputFiles[0].text.replace(/<\/script>/gi, "<\\/script>");
const cssCode = fs.readFileSync(path.join(UI_DIR, "styles.css"), "utf8");
const iconsJson = JSON.stringify(iconsMap).replace(/<\/script>/gi, "<\\/script>");

const html = `<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Genshin Dashboard</title>
  <style>${cssCode}</style>
</head>
<body>
  <div id="root">
    <div class="loading-box">Caricamento dashboard Genshin...</div>
  </div>
  <script>window.__GENSHIN_ICONS__=${iconsJson};</script>
  <script>${jsCode}</script>
</body>
</html>`;

const outPath = path.join(DIST_DIR, "dashboard.html");
fs.writeFileSync(outPath, html, "utf8");
console.log(`Compilato ${outPath} (${Math.round(Buffer.byteLength(html) / 1024)} KB, ${Object.keys(iconsMap).length} icone incorporate)`);
