#!/usr/bin/env node
/**
 * Compares two GOOD JSON files (default: second-latest scan in data/ vs data/good.json)
 * Usage: node scripts/diff_good.mjs [oldFile] [newFile]
 */
import fs from "node:fs";
import path from "node:path";

const dataDir = path.resolve(process.cwd(), "data");
let [oldFile, newFile] = process.argv.slice(2);

if (!oldFile || !newFile) {
  const scans = fs
    .readdirSync(dataDir)
    .filter((f) => f.startsWith("genshinData_GOOD_") && f.endsWith(".json"))
    .sort();
  if (scans.length >= 2) {
    oldFile = path.join(dataDir, scans[scans.length - 2]);
    newFile = path.join(dataDir, "good.json");
  } else {
    console.error("Specifica oldFile e newFile, o assicurati di avere almeno 2 scansioni in data/.");
    process.exit(1);
  }
}

const oldD = JSON.parse(fs.readFileSync(oldFile, "utf8"));
const newD = JSON.parse(fs.readFileSync(newFile, "utf8"));

console.log(`=== CONFRONTO SCANSIONI ===`);
console.log(`Vecchia: ${path.basename(oldFile)}`);
console.log(`Nuova:   ${path.basename(newFile)} (copia attiva)`);
console.log(`Personaggi: ${oldD.characters.length} -> ${newD.characters.length}`);
console.log(`Armi:       ${oldD.weapons.length} -> ${newD.weapons.length}`);
console.log(`Artefatti:  ${oldD.artifacts.length} -> ${newD.artifacts.length}`);
console.log(`Materiali:  ${Object.keys(oldD.materials || {}).length} -> ${Object.keys(newD.materials || {}).length}`);

const oldChars = Object.fromEntries(oldD.characters.map((c) => [c.key, c]));
console.log("\n=== NUOVI PERSONAGGI E MODIFICHE ===");
for (const c of newD.characters) {
  const o = oldChars[c.key];
  if (!o) {
    console.log(
      `+ NUOVO: ${c.key} — Lv.${c.level} (Asc.${c.ascension}) C${c.constellation} Talenti ${c.talent.auto}/${c.talent.skill}/${c.talent.burst}`
    );
  } else {
    const diffs = [];
    if (o.level !== c.level || o.ascension !== c.ascension) {
      diffs.push(`Lv ${o.level}(${o.ascension}) -> ${c.level}(${c.ascension})`);
    }
    if (o.constellation !== c.constellation) {
      diffs.push(`C${o.constellation} -> C${c.constellation}`);
    }
    const ot = `${o.talent.auto}/${o.talent.skill}/${o.talent.burst}`;
    const nt = `${c.talent.auto}/${c.talent.skill}/${c.talent.burst}`;
    if (ot !== nt) diffs.push(`Talenti ${ot} -> ${nt}`);
    if (diffs.length) console.log(`* ${c.key}: ${diffs.join(" | ")}`);
  }
}

console.log("\n=== ARMI EQUIPAGGIATE MODIFICATE ===");
const byLoc = (arr) => Object.fromEntries(arr.filter((w) => w.location).map((w) => [w.location, w]));
const owMap = byLoc(oldD.weapons);
const nwMap = byLoc(newD.weapons);
for (const loc of new Set([...Object.keys(owMap), ...Object.keys(nwMap)])) {
  const ow = owMap[loc];
  const nw = nwMap[loc];
  const os = ow ? `${ow.key} Lv.${ow.level}(${ow.ascension}) R${ow.refinement}` : "NESSUNA";
  const ns = nw ? `${nw.key} Lv.${nw.level}(${nw.ascension}) R${nw.refinement}` : "NESSUNA";
  if (os !== ns) console.log(`* ${loc}: ${os} -> ${ns}`);
}

console.log("\n=== CONTEGGIO ARMI CAMBIATO ===");
const countByKey = (arr) => {
  const m = {};
  for (const w of arr) m[w.key] = (m[w.key] || 0) + 1;
  return m;
};
const owc = countByKey(oldD.weapons);
const nwc = countByKey(newD.weapons);
for (const k of new Set([...Object.keys(owc), ...Object.keys(nwc)])) {
  if ((owc[k] || 0) !== (nwc[k] || 0)) console.log(`* ${k}: ${owc[k] || 0} -> ${nwc[k] || 0}`);
}

console.log("\n=== ARTEFATTI EQUIPAGGIATI MODIFICATI ===");
const groupArts = (d) => {
  const m = {};
  for (const a of d.artifacts || []) {
    if (!a.location) continue;
    (m[a.location] = m[a.location] || []).push(`${a.slotKey}:${a.setKey}+${a.level}(${a.mainStatKey})`);
  }
  for (const k in m) m[k].sort();
  return m;
};
const oa = groupArts(oldD);
const na = groupArts(newD);
for (const k of new Set([...Object.keys(oa), ...Object.keys(na)])) {
  const os = (oa[k] || []).join(", ");
  const ns = (na[k] || []).join(", ");
  if (os !== ns) console.log(`* ${k}:\n    PRIMA: ${os || "nessuno"}\n    ORA:   ${ns || "nessuno"}`);
}

console.log("\n=== CONTROLLO QUALITA' OCR (substat vuote su pezzi >+0) ===");
const empty = (newD.artifacts || []).filter((a) => a.level > 0 && (!a.substats || a.substats.length === 0));
console.log(
  `Totale con substat vuote: ${empty.length} | Equipaggiati: ${empty
    .filter((a) => a.location)
    .map((a) => `${a.location}:${a.slotKey}`)
    .join(", ") || "nessuno"}`
);
