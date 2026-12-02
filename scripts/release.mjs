#!/usr/bin/env node
/**
 * Script di rilascio controllato su GitHub (ramo main + tag opzionale).
 * Uso:
 *   npm run release -- "Descrizione aggiornamento"
 *   npm run release -- --version 1.1.0 "Descrizione aggiornamento"
 *   npm run release -- --dry-run
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { runPrivacyCheck } from "./check_privacy.mjs";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);

function git(args, opts = {}) {
  return execFileSync("git", args, {
    cwd: ROOT,
    encoding: "utf8",
    stdio: opts.inherit ? "inherit" : "pipe"
  });
}

function updateJsonVersion(filePath, version) {
  if (!fs.existsSync(filePath)) return;
  const obj = JSON.parse(fs.readFileSync(filePath, "utf8"));
  obj.version = version;
  fs.writeFileSync(filePath, JSON.stringify(obj, null, 2) + "\n", "utf8");
}

const args = process.argv.slice(2);
const dryRun = args.includes("--dry-run");
let newVersion = null;
const msgParts = [];

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--dry-run") continue;
  if (args[i] === "--version" && args[i + 1]) {
    newVersion = args[i + 1].replace(/^v/i, "");
    i++;
    continue;
  }
  msgParts.push(args[i]);
}

// 1. Controllo anti-leak obbligatorio
const privacy = runPrivacyCheck();
if (!privacy.ok) {
  console.error("Rilascio annullato: il controllo anti-leak ha trovato dati privati:");
  for (const iss of privacy.issues) {
    console.error(`  - ${iss.file}: ${iss.reason}`);
  }
  process.exit(1);
}
console.log(`Controllo anti-leak OK (${privacy.checkedFiles} file verificati).`);

// 2. Aggiornamento opzionale della versione
if (newVersion) {
  if (!/^\d+\.\d+\.\d+$/.test(newVersion)) {
    console.error(`Versione non valida: ${newVersion}. Usa il formato X.Y.Z (es. 1.1.0).`);
    process.exit(1);
  }
  if (!dryRun) {
    updateJsonVersion(path.join(ROOT, "package.json"), newVersion);
    updateJsonVersion(path.join(ROOT, "mcp", "package.json"), newVersion);
    updateJsonVersion(
      path.join(ROOT, ".agents", "plugins", "genshin-dashboard", "plugin.json"),
      newVersion
    );
  }
  console.log(`Versione aggiornata a v${newVersion}.`);
}

const status = git(["status", "--short"]).trim();
if (!status) {
  console.log("Nessuna modifica da pubblicare.");
  process.exit(0);
}

console.log("\nModifiche rilevate:");
console.log(status);

if (dryRun) {
  console.log("\nModalità --dry-run completata: nessun commit o push eseguito.");
  process.exit(0);
}

const commitMsg =
  msgParts.join(" ").trim() ||
  (newVersion ? `Release v${newVersion}` : "Update genshin-board");

git(["add", "-A"], { inherit: true });

// Secondo controllo anti-leak sui file effettivamente in staging
const stagedCheck = runPrivacyCheck();
if (!stagedCheck.ok) {
  git(["reset"], { inherit: true });
  console.error("Staging annullato per sicurezza: rilevato file privato.");
  process.exit(1);
}

git(["commit", "-m", commitMsg], { inherit: true });

if (newVersion) {
  git(["tag", "-a", `v${newVersion}`, "-m", `Release v${newVersion}`], { inherit: true });
}

const remotes = git(["remote"]).trim();
if (!remotes.includes("origin")) {
  console.log("\nCommit creato in locale. Aggiungi il remote origin e lancia git push -u origin main --tags.");
  process.exit(0);
}

git(["push", "origin", "main", "--tags"], { inherit: true });
console.log("\nPubblicazione su GitHub completata.");
