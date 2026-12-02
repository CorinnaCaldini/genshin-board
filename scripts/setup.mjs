#!/usr/bin/env node
/**
 * Setup completo in un comando per Genshin Board:
 * 1. Installa le dipendenze Node in mcp/
 * 2. Scarica le icone in mcp/assets/icons/ (saltando quelle già presenti)
 * 3. Compila mcp/dist/dashboard.html
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);
const MCP_DIR = path.join(ROOT, "mcp");
const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
const skipIcons = process.argv.includes("--no-icons");

function run(cmd, args, cwd, label) {
  console.log(`\n==> ${label}`);
  const res = spawnSync(cmd, args, {
    cwd,
    stdio: "inherit",
    shell: process.platform === "win32"
  });
  if (res.status !== 0) {
    throw new Error(`Comando fallito (${label}), codice ${res.status}`);
  }
}

try {
  fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "profile"), { recursive: true });

  run(npmCmd, ["install"], MCP_DIR, "Installazione dipendenze MCP App (mcp/)");

  if (!skipIcons) {
    try {
      run("node", [path.join(ROOT, "scripts", "fetch_icons.mjs")], ROOT, "Download icone materiali ed elementi");
    } catch (err) {
      console.warn(`Avviso: download icone incompleto (${err.message}). La dashboard funzionerà comunque.`);
    }
  }

  run("node", [path.join(MCP_DIR, "build.mjs")], ROOT, "Compilazione mcp/dist/dashboard.html");

  console.log("\nSetup completato.");
  console.log("- Apri questa cartella in Antigravity per attivare automaticamente il plugin Genshin Dashboard.");
  console.log("- Per provare subito con un account fittizio di esempio: npm run demo:load");
  console.log("- Per usare il tuo account: inserisci il tuo UID nelle Impostazioni o esporta data/good.json da Inventory Kamera.");
} catch (err) {
  console.error(`\nErrore durante il setup: ${err.message}`);
  process.exit(1);
}
