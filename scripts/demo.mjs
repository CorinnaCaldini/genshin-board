#!/usr/bin/env node
/**
 * Carica o rimuove in sicurezza il profilo demo fittizio (examples/demo/).
 * Protegge sempre eventuali file reali dell'account (rifiuta di sovrascrivere o eliminare file non marcati demo).
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);
const DEMO_DIR = path.join(ROOT, "examples", "demo");
const TARGETS = [
  { src: path.join(DEMO_DIR, "good.demo.json"), dst: path.join(ROOT, "data", "good.json") },
  { src: path.join(DEMO_DIR, "plan.demo.json"), dst: path.join(ROOT, "profile", "plan.json") },
  { src: path.join(DEMO_DIR, "wishes.demo.json"), dst: path.join(ROOT, "data", "wishes.json") }
];

function readJsonSafe(filePath) {
  try {
    if (!fs.existsSync(filePath)) return null;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function isDemoFile(filePath) {
  const obj = readJsonSafe(filePath);
  if (!obj) return false;
  return Boolean(obj.isDemo === true || obj.meta?.isDemo === true || obj.settings?.uid === "000000000");
}

export function loadDemoData({ force = false } = {}) {
  for (const { dst } of TARGETS) {
    if (fs.existsSync(dst) && !isDemoFile(dst) && !force) {
      return {
        ok: false,
        message: `Operazione annullata per sicurezza: ${path.relative(ROOT, dst)} contiene dati reali. Spostalo prima di caricare la demo.`
      };
    }
  }
  fs.mkdirSync(path.join(ROOT, "data"), { recursive: true });
  fs.mkdirSync(path.join(ROOT, "profile"), { recursive: true });
  for (const { src, dst } of TARGETS) {
    fs.copyFileSync(src, dst);
  }
  return {
    ok: true,
    message: "Profilo demo fittizio caricato in data/ e profile/. Puoi rimuoverlo in qualsiasi momento con un clic o con npm run demo:clear."
  };
}

export function clearDemoData() {
  let removed = 0;
  let skippedReal = 0;
  for (const { dst } of TARGETS) {
    if (!fs.existsSync(dst)) continue;
    if (isDemoFile(dst)) {
      fs.unlinkSync(dst);
      removed++;
    } else {
      skippedReal++;
    }
  }
  if (removed === 0 && skippedReal > 0) {
    return {
      ok: false,
      message: "Nessun file demo trovato: i tuoi file reali non sono stati toccati."
    };
  }
  return {
    ok: true,
    message: removed > 0
      ? `Rimossi ${removed} file demo. Ora puoi collegare il tuo UID Enka o importare Inventory Kamera.`
      : "Nessun file demo presente."
  };
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (isCli) {
  const cmd = process.argv[2] || "status";
  if (cmd === "load") {
    const res = loadDemoData({ force: process.argv.includes("--force") });
    console.log(res.message);
    process.exit(res.ok ? 0 : 1);
  } else if (cmd === "clear") {
    const res = clearDemoData();
    console.log(res.message);
    process.exit(res.ok ? 0 : 1);
  } else {
    const active = TARGETS.some(({ dst }) => isDemoFile(dst));
    console.log(active ? "Modalità demo attiva." : "Modalità demo non attiva.");
  }
}
