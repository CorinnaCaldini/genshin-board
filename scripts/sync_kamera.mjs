#!/usr/bin/env node
/**
 * Rileva automaticamente l'ultima scansione genshinData_GOOD_*.json (in data/ o Downloads),
 * esegue un MERGE intelligente per sezioni (characters, weapons, artifacts, materials) così gli scan
 * parziali di Inventory Kamera non cancellano mai i personaggi/armi/artefatti/materiali dello scan precedente,
 * salva data/good.json completo e pulisce solo gli override relativi alle sezioni realmente riscansionate.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);
const DATA_DIR = path.join(ROOT, "data");
const GOOD_FILE = path.join(DATA_DIR, "good.json");
const PLAN_FILE = path.join(ROOT, "profile", "plan.json");

function extractScanDate(fileName, mtimeMs) {
  const m = String(fileName || "").match(/(\d{4})_(\d{2})_(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : new Date(mtimeMs || Date.now()).toISOString().slice(0, 10);
}

function listScansInDir(dir) {
  if (!dir || !fs.existsSync(dir)) return [];
  try {
    return fs
      .readdirSync(dir)
      .filter((f) => /^genshinData_GOOD_.*\.json$/i.test(f))
      .map((f) => {
        const full = path.join(dir, f);
        const stat = fs.statSync(full);
        return { name: f, full, mtimeMs: stat.mtimeMs, size: stat.size, date: extractScanDate(f, stat.mtimeMs) };
      });
  } catch {
    return [];
  }
}

function hasSection(data, section) {
  if (!data) return false;
  if (section === "materials") return data.materials && Object.keys(data.materials).length > 0;
  return Array.isArray(data[section]) && data[section].length > 0;
}

function summarizeDiff(oldD, newD) {
  const changes = { characters: [], weapons: [], artifactsChanged: 0, moraDelta: 0, witDelta: 0 };
  if (!oldD) return changes;
  const oldChars = Object.fromEntries((oldD.characters || []).map((c) => [c.key, c]));
  for (const c of newD.characters || []) {
    const o = oldChars[c.key];
    if (!o) {
      changes.characters.push(`+ Nuovo: ${c.key} Lv.${c.level} C${c.constellation}`);
    } else {
      const parts = [];
      if (o.level !== c.level || o.ascension !== c.ascension) parts.push(`Lv.${o.level}(${o.ascension}) -> Lv.${c.level}(${c.ascension})`);
      if (o.constellation !== c.constellation) parts.push(`C${o.constellation} -> C${c.constellation}`);
      const ot = `${o.talent?.auto}/${o.talent?.skill}/${o.talent?.burst}`;
      const nt = `${c.talent?.auto}/${c.talent?.skill}/${c.talent?.burst}`;
      if (ot !== nt) parts.push(`Talenti ${ot} -> ${nt}`);
      if (parts.length) changes.characters.push(`${c.key}: ${parts.join(", ")}`);
    }
  }
  const oldW = Object.fromEntries((oldD.weapons || []).filter((w) => w.location).map((w) => [w.location, w]));
  const newW = Object.fromEntries((newD.weapons || []).filter((w) => w.location).map((w) => [w.location, w]));
  for (const loc of new Set([...Object.keys(oldW), ...Object.keys(newW)])) {
    const ow = oldW[loc];
    const nw = newW[loc];
    const osStr = ow ? `${ow.key} Lv.${ow.level} R${ow.refinement}` : "Nessuna";
    const nsStr = nw ? `${nw.key} Lv.${nw.level} R${nw.refinement}` : "Nessuna";
    if (osStr !== nsStr) changes.weapons.push(`${loc}: ${osStr} -> ${nsStr}`);
  }
  changes.moraDelta = (newD.materials?.Mora || 0) - (oldD.materials?.Mora || 0);
  changes.witDelta = (newD.materials?.HerosWit || 0) - (oldD.materials?.HerosWit || 0);
  changes.artifactsChanged = (newD.artifacts?.length || 0) - (oldD.artifacts?.length || 0);
  return changes;
}

export function syncKamera() {
  const plan = fs.existsSync(PLAN_FILE) ? JSON.parse(fs.readFileSync(PLAN_FILE, "utf8")) : null;
  const searchDirs = new Set([DATA_DIR]);
  if (plan?.settings?.kameraExportDir) {
    searchDirs.add(path.resolve(ROOT, plan.settings.kameraExportDir));
  }
  const downloads = path.join(os.homedir(), "Downloads");
  if (fs.existsSync(downloads)) searchDirs.add(downloads);

  const discovered = [];
  for (const d of searchDirs) discovered.push(...listScansInDir(d));
  discovered.sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);

  if (discovered.length === 0) {
    return { updated: false, message: "Nessuna scansione genshinData_GOOD_*.json trovata in data/ o Downloads." };
  }

  // Copy newest external scan into data/ if it came from Downloads or custom export dir
  const newestDiscovered = discovered[0];
  const destInData = path.join(DATA_DIR, newestDiscovered.name);
  if (path.resolve(newestDiscovered.full) !== path.resolve(destInData)) {
    fs.copyFileSync(newestDiscovered.full, destInData);
  }

  // Now merge across all timestamped scans in data/ (newest first) section by section
  const dataScans = listScansInDir(DATA_DIR).sort((a, b) => b.name.localeCompare(a.name) || b.mtimeMs - a.mtimeMs);
  const latestMeta = dataScans[0];
  const prevGood = fs.existsSync(GOOD_FILE) ? JSON.parse(fs.readFileSync(GOOD_FILE, "utf8")) : null;

  const sections = ["characters", "weapons", "artifacts", "materials"];
  const sectionLabels = { characters: "Personaggi", weapons: "Armi", artifacts: "Artefatti", materials: "Materiali" };
  const merged = {
    format: "GOOD",
    version: 2,
    source: "Inventory_Kamera",
    characters: [],
    weapons: [],
    artifacts: [],
    materials: {}
  };
  const sectionDates = {};
  const sectionSources = {};
  const updatedInLatest = [];
  const preservedFromOlder = [];

  // Pre-parse scans lazily (usually 2-5 files)
  const parsedScans = dataScans.map((s) => ({
    ...s,
    data: JSON.parse(fs.readFileSync(s.full, "utf8"))
  }));

  if (parsedScans[0]?.data?.version) merged.version = parsedScans[0].data.version;
  if (parsedScans[0]?.data?.source) merged.source = parsedScans[0].data.source;

  for (const sec of sections) {
    const found = parsedScans.find((s) => hasSection(s.data, sec));
    if (found) {
      merged[sec] = found.data[sec];
      sectionDates[sec] = found.date;
      sectionSources[sec] = found.name;
      if (found.name === latestMeta.name) {
        updatedInLatest.push(sectionLabels[sec]);
      } else {
        preservedFromOlder.push(`${sectionLabels[sec]} (${found.date})`);
      }
    } else if (prevGood && hasSection(prevGood, sec)) {
      merged[sec] = prevGood[sec];
      sectionDates[sec] = plan?.sectionDates?.[sec] || "";
      sectionSources[sec] = "good.json";
      preservedFromOlder.push(sectionLabels[sec]);
    }
  }

  const prevSerialized = prevGood ? JSON.stringify(prevGood) : "";
  const nextSerialized = JSON.stringify(merged);
  const changed = prevSerialized !== nextSerialized;

  if (changed) {
    fs.writeFileSync(GOOD_FILE, nextSerialized, "utf8");
  }

  // Compute diff against previous scan (or prevGood)
  const diffBase =
    changed && prevGood && hasSection(prevGood, "characters")
      ? prevGood
      : parsedScans.length >= 2
      ? parsedScans[1].data
      : prevGood;
  const diff = summarizeDiff(diffBase, merged);

  // Selective override cleanup: only reset overrides for sections that were actually re-scanned newer than override timestamp
  let overridesCleared = [];
  if (plan) {
    plan.sectionDates = sectionDates;
    plan.overrides = plan.overrides || { sinceScan: latestMeta.date, characters: {}, materials: {}, notes: [] };

    const prevCharDate = plan.overrides.sinceCharScan || plan.overrides.sinceScan || "";
    const prevMatDate = plan.overrides.sinceMatScan || plan.overrides.sinceScan || "";

    if (sectionSources.characters === latestMeta.name && sectionDates.characters > prevCharDate) {
      if (Object.keys(plan.overrides.characters || {}).length > 0) {
        plan.overrides.characters = {};
        overridesCleared.push("personaggi");
      }
      plan.overrides.sinceCharScan = sectionDates.characters;
    }

    if (sectionSources.materials === latestMeta.name && sectionDates.materials > prevMatDate) {
      if (Object.keys(plan.overrides.materials || {}).length > 0) {
        plan.overrides.materials = {};
        overridesCleared.push("materiali/Mora");
      }
      plan.overrides.sinceMatScan = sectionDates.materials;
    }

    plan.overrides.sinceScan = latestMeta.date;
    plan.updatedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 2), "utf8");
  }

  const isPartial = preservedFromOlder.length > 0;
  const message = isPartial
    ? `Scan parziale ${latestMeta.date} unito: aggiornati ${updatedInLatest.join(", ")}; mantenuti ${preservedFromOlder.join(", ")}.`
    : changed
    ? `Importata scansione completa ${latestMeta.name} (${latestMeta.date}).`
    : `good.json è già allineato all'ultima scansione (${latestMeta.name}).`;

  return {
    updated: changed,
    partial: isPartial,
    latestFile: latestMeta.name,
    scanDate: latestMeta.date,
    sectionDates,
    overridesCleared,
    counts: {
      characters: merged.characters.length,
      weapons: merged.weapons.length,
      artifacts: merged.artifacts.length,
      mora: merged.materials?.Mora || 0,
      herosWit: merged.materials?.HerosWit || 0
    },
    diff,
    message
  };
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  const res = syncKamera();
  console.log(JSON.stringify(res, null, 2));
}
