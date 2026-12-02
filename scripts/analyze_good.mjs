#!/usr/bin/env node
/**
 * GOOD (Genshin Open Object Description) JSON Analyzer
 * Zero-dependency Node.js CLI for inspecting characters, artifacts, weapons, and materials.
 *
 * Usage:
 *   node scripts/analyze_good.mjs summary [--min-level 1]
 *   node scripts/analyze_good.mjs inspect <character>
 *   node scripts/analyze_good.mjs compare <char1> <char2> [char3...]
 *   node scripts/analyze_good.mjs materials [filter]
 *   node scripts/analyze_good.mjs artifacts [--set X] [--slot X] [--main X] [--unequipped] [--limit 15]
 *   node scripts/analyze_good.mjs weapons [--unequipped] [--query X]
 *
 * Optional flag on any command:
 *   --file <path>   (defaults to data/good.json)
 */

import fs from "node:fs";
import path from "node:path";

const DEFAULT_FILE = path.resolve(process.cwd(), "data", "good.json");

const CHAR_ALIASES = {
  childe: "Tartaglia",
  scaramouche: "Wanderer",
  scara: "Wanderer",
  raiden: "RaidenShogun",
  ei: "RaidenShogun",
  shogun: "RaidenShogun",
  kazuha: "KaedeharaKazuha",
  ayaka: "KamisatoAyaka",
  ayato: "KamisatoAyato",
  kokomi: "SangonomiyaKokomi",
  yae: "YaeMiko",
  sara: "KujouSara",
  shinobu: "KukiShinobu",
  kuki: "KukiShinobu",
  heizou: "ShikanoinHeizou",
  itto: "AratakiItto",
  hutao: "HuTao",
  yunjin: "YunJin",
  lan: "Yelan",
  alhaitham: "Alhaitham",
  haitham: "Alhaitham",
  neuvi: "Neuvillette",
  arle: "Arlecchino",
  wrio: "Wriothesley",
  xianyun: "Xianyun",
  cloudretainer: "Xianyun",
  mavuika: "Mavuika",
  xilonen: "Xilonen",
  citlali: "Citlali",
  skirk: "Skirk",
  escoffier: "Escoffier",
};

const STAT_LABELS = {
  hp: "HP",
  hp_: "HP%",
  atk: "ATK",
  atk_: "ATK%",
  def: "DEF",
  def_: "DEF%",
  eleMas: "EM",
  enerRech_: "ER%",
  heal_: "Healing%",
  critRate_: "CR%",
  critDMG_: "CD%",
  physical_dmg_: "Phys DMG%",
  anemo_dmg_: "Anemo DMG%",
  geo_dmg_: "Geo DMG%",
  electro_dmg_: "Electro DMG%",
  hydro_dmg_: "Hydro DMG%",
  pyro_dmg_: "Pyro DMG%",
  cryo_dmg_: "Cryo DMG%",
  dendro_dmg_: "Dendro DMG%",
};

// Max (lvl 20, 5-star) main stat values for quick estimation
const MAIN_STAT_5STAR_LV20 = {
  hp: 4780,
  atk: 311,
  hp_: 46.6,
  atk_: 46.6,
  def_: 58.3,
  eleMas: 186.5,
  enerRech_: 51.8,
  critRate_: 31.1,
  critDMG_: 62.2,
  heal_: 35.9,
  physical_dmg_: 58.3,
  anemo_dmg_: 46.6,
  geo_dmg_: 46.6,
  electro_dmg_: 46.6,
  hydro_dmg_: 46.6,
  pyro_dmg_: 46.6,
  cryo_dmg_: 46.6,
  dendro_dmg_: 46.6,
};

const SLOT_ORDER = ["flower", "plume", "sands", "goblet", "circlet"];

function norm(str) {
  return String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

function prettyKey(key) {
  if (!key) return "-";
  return String(key)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

function statLabel(key) {
  return STAT_LABELS[key] || key || "-";
}

function formatStatVal(key, val) {
  if (val === undefined || val === null) return "-";
  const isPct = String(key).endsWith("_");
  const rounded = isPct ? Number(val).toFixed(1) : Math.round(Number(val));
  return isPct ? `${rounded}%` : `${rounded}`;
}

function estimateMainStatValue(art) {
  const max5 = MAIN_STAT_5STAR_LV20[art.mainStatKey];
  if (!max5) return null;
  const rarity = art.rarity || 5;
  const level = art.level ?? 0;
  if (rarity === 5 && level === 20) return max5;
  // Simple linear approximation for non-max pieces (clearly marked as est.)
  const maxLevel = rarity === 5 ? 20 : rarity === 4 ? 16 : 12;
  const rarityFactor = rarity === 5 ? 1 : rarity === 4 ? 0.75 : 0.55;
  const baseFrac = 0.15;
  const ratio = baseFrac + (1 - baseFrac) * Math.min(level, maxLevel) / maxLevel;
  return max5 * rarityFactor * ratio;
}

function artifactSubstatCV(art) {
  let cr = 0;
  let cd = 0;
  for (const sub of art.substats || []) {
    if (sub.key === "critRate_") cr += Number(sub.value) || 0;
    if (sub.key === "critDMG_") cd += Number(sub.value) || 0;
  }
  return { cr, cd, cv: +(cr * 2 + cd).toFixed(1) };
}

function summarizeSets(artifacts) {
  const counts = {};
  for (const a of artifacts) {
    if (!a.setKey) continue;
    counts[a.setKey] = (counts[a.setKey] || 0) + 1;
  }
  const bonuses = [];
  for (const [setKey, count] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    if (count >= 4) bonuses.push(`4pc ${prettyKey(setKey)}`);
    else if (count >= 2) bonuses.push(`2pc ${prettyKey(setKey)}`);
  }
  return bonuses.length ? bonuses.join(" + ") : "Rainbow / Nessun set";
}

function aggregateArtifactStats(artifacts) {
  const subs = {};
  const totalEst = {};
  let substatCV = 0;

  for (const art of artifacts) {
    const { cv } = artifactSubstatCV(art);
    substatCV += cv;

    const mainVal = estimateMainStatValue(art);
    if (mainVal !== null) {
      totalEst[art.mainStatKey] = (totalEst[art.mainStatKey] || 0) + mainVal;
    }

    for (const sub of art.substats || []) {
      if (!sub.key) continue;
      const v = Number(sub.value) || 0;
      subs[sub.key] = (subs[sub.key] || 0) + v;
      totalEst[sub.key] = (totalEst[sub.key] || 0) + v;
    }
  }

  return {
    substatCV: +substatCV.toFixed(1),
    subs,
    totalEst,
  };
}

function findCharacter(data, query) {
  const chars = data.characters || [];
  const qNorm = norm(query);
  const aliased = CHAR_ALIASES[qNorm] ? norm(CHAR_ALIASES[qNorm]) : null;

  // Exact match
  let match = chars.find((c) => norm(c.key) === qNorm || (aliased && norm(c.key) === aliased));
  if (match) return match;

  // Partial match
  const partials = chars.filter(
    (c) => norm(c.key).includes(qNorm) || (aliased && norm(c.key).includes(aliased))
  );
  if (partials.length === 1) return partials[0];
  if (partials.length > 1) {
    return { ambiguous: partials.map((c) => c.key) };
  }
  return null;
}

function getCharacterEquipment(data, charKey) {
  const cNorm = norm(charKey);
  const weapon = (data.weapons || []).find((w) => norm(w.location) === cNorm) || null;
  const artifacts = (data.artifacts || [])
    .filter((a) => norm(a.location) === cNorm)
    .sort((a, b) => SLOT_ORDER.indexOf(a.slotKey) - SLOT_ORDER.indexOf(b.slotKey));
  return { weapon, artifacts };
}

function quickWinFlags(char, weapon, artifacts) {
  const flags = [];
  if (char.level < 80) flags.push(`Lv.${char.level} (<80)`);
  else if (char.ascension < 6) flags.push(`Asc.${char.ascension}/6 (non 80/90)`);

  const t = char.talent || {};
  const maxT = Math.max(t.auto || 1, t.skill || 1, t.burst || 1);
  if (maxT < 8) flags.push(`Talenti bassi (${t.auto || 1}/${t.skill || 1}/${t.burst || 1})`);

  if (!weapon) flags.push("Nessuna arma equipaggiata");
  else if (weapon.level < 90) flags.push(`Arma Lv.${weapon.level} (<90)`);

  if (artifacts.length < 5) {
    flags.push(`Solo ${artifacts.length}/5 artefatti`);
  } else {
    const lowArts = artifacts.filter((a) => (a.rarity === 5 && a.level < 20) || (a.rarity < 5));
    if (lowArts.length > 0) flags.push(`${lowArts.length} artefatti <Lv.20 o <5★`);
    const setStr = summarizeSets(artifacts);
    if (setStr.startsWith("Rainbow")) flags.push("Nessun bonus set");
  }
  return flags;
}

function cmdSummary(data, opts) {
  const minLevel = Number(opts["min-level"] || 1);
  const chars = (data.characters || [])
    .filter((c) => (c.level || 0) >= minLevel)
    .sort((a, b) => (b.level || 0) - (a.level || 0) || (b.ascension || 0) - (a.ascension || 0));

  console.log(`# Riepilogo Account GOOD (v${data.version || "?"}, source: ${data.source || "?"})`);
  console.log(
    `Personaggi: ${(data.characters || []).length} | Armi: ${(data.weapons || []).length} | Artefatti: ${(data.artifacts || []).length} | Materiali tracciati: ${Object.keys(data.materials || {}).length}\n`
  );

  if (chars.length === 0) {
    console.log("Nessun personaggio trovato con i filtri selezionati.");
    return;
  }

  console.log("| Personaggio | Lv (Asc) | C | Talenti | Arma | Set Artefatti | Sub CV | Main (S/G/C) |");
  console.log("| :--- | :---: | :---: | :---: | :--- | :--- | :---: | :--- |");

  for (const c of chars) {
    const { weapon, artifacts } = getCharacterEquipment(data, c.key);
    const t = c.talent || {};
    const tStr = `${t.auto ?? "?"}/${t.skill ?? "?"}/${t.burst ?? "?"}`;
    const wStr = weapon
      ? `${prettyKey(weapon.key)} R${weapon.refinement || 1} (${weapon.level})`
      : "-";
    const setStr = summarizeSets(artifacts);
    const agg = aggregateArtifactStats(artifacts);

    const bySlot = Object.fromEntries(artifacts.map((a) => [a.slotKey, a]));
    const mainSGC = ["sands", "goblet", "circlet"]
      .map((s) => (bySlot[s] ? statLabel(bySlot[s].mainStatKey) : "-"))
      .join(" / ");

    console.log(
      `| ${prettyKey(c.key)} | ${c.level} (${c.ascension ?? "?"}) | C${c.constellation ?? 0} | ${tStr} | ${wStr} | ${setStr} | ${agg.substatCV} | ${mainSGC} |`
    );
  }
}

function cmdInspect(data, query) {
  if (!query) {
    console.error("Specifica un personaggio, es: node scripts/analyze_good.mjs inspect Furina");
    process.exit(1);
  }
  const found = findCharacter(data, query);
  if (!found) {
    console.log(`Personaggio "${query}" non trovato in good.json.`);
    return;
  }
  if (found.ambiguous) {
    console.log(`Corrispondenza ambigua per "${query}": ${found.ambiguous.join(", ")}`);
    return;
  }

  const c = found;
  const { weapon, artifacts } = getCharacterEquipment(data, c.key);
  const t = c.talent || {};
  const agg = aggregateArtifactStats(artifacts);
  const flags = quickWinFlags(c, weapon, artifacts);

  console.log(`# Scheda Account: ${prettyKey(c.key)} (${c.key})`);
  console.log(
    `- **Livello:** ${c.level} (Ascensione ${c.ascension ?? "?"}/6) | **Costellazione:** C${c.constellation ?? 0}`
  );
  console.log(`- **Talenti (NA / E / Q):** ${t.auto ?? "?"} / ${t.skill ?? "?"} / ${t.burst ?? "?"}`);
  console.log(
    `- **Arma equipaggiata:** ${
      weapon
        ? `${prettyKey(weapon.key)} — Lv.${weapon.level} (Asc.${weapon.ascension ?? "?"}) R${weapon.refinement || 1}`
        : "Nessuna"
    }`
  );
  console.log(`- **Set Artefatti:** ${summarizeSets(artifacts)}`);
  console.log(
    `- **Substat CV totale (esclusa main stat corona):** ${agg.substatCV} (CR +${formatStatVal(
      "critRate_",
      agg.subs.critRate_ || 0
    )}, CD +${formatStatVal("critDMG_", agg.subs.critDMG_ || 0)})`
  );

  // Key estimated artifact stat contributions
  const keyStats = ["critRate_", "critDMG_", "enerRech_", "eleMas", "atk_", "hp_", "def_"];
  const contrib = keyStats
    .filter((k) => agg.totalEst[k])
    .map((k) => `${statLabel(k)} +${formatStatVal(k, agg.totalEst[k])}`);
  if (contrib.length) {
    console.log(`- **Contributo stimato artefatti (main+sub):** ${contrib.join(" | ")}`);
  }

  if (flags.length) {
    console.log(`- **Segnalazioni rapide:** ${flags.join(" • ")}`);
  }

  console.log("\n## Artefatti Equipaggiati");
  if (artifacts.length === 0) {
    console.log("Nessun artefatto equipaggiato.");
  } else {
    console.log("| Slot | Set | Lv (★) | Main Stat | Substats | Sub CV |");
    console.log("| :--- | :--- | :---: | :--- | :--- | :---: |");
    for (const a of artifacts) {
      const { cv } = artifactSubstatCV(a);
      const subStr = (a.substats || [])
        .map((s) => `${statLabel(s.key)} ${formatStatVal(s.key, s.value)}`)
        .join(", ");
      console.log(
        `| ${a.slotKey} | ${prettyKey(a.setKey)} | +${a.level} (${a.rarity}★) | ${statLabel(
          a.mainStatKey
        )} | ${subStr} | ${cv} |`
      );
    }
  }
}

function cmdCompare(data, names) {
  if (!names || names.length < 2) {
    console.error("Specifica almeno 2 personaggi, es: node scripts/analyze_good.mjs compare Furina Yelan Xiangling");
    process.exit(1);
  }

  console.log("# Confronto Priorità Miglioramento\n");
  console.log("| Personaggio | Lv (Asc) | C | Talenti | Arma | Set | Sub CV | ER art. | Quick Wins |");
  console.log("| :--- | :---: | :---: | :---: | :--- | :--- | :---: | :---: | :--- |");

  for (const name of names) {
    const found = findCharacter(data, name);
    if (!found) {
      console.log(`| ${name} | *non trovato* | - | - | - | - | - | - | - |`);
      continue;
    }
    if (found.ambiguous) {
      console.log(`| ${name} | *ambiguo: ${found.ambiguous.join("/")}* | - | - | - | - | - | - | - |`);
      continue;
    }
    const c = found;
    const { weapon, artifacts } = getCharacterEquipment(data, c.key);
    const t = c.talent || {};
    const agg = aggregateArtifactStats(artifacts);
    const flags = quickWinFlags(c, weapon, artifacts);
    const wStr = weapon ? `${prettyKey(weapon.key)} R${weapon.refinement || 1} (${weapon.level})` : "-";
    const erEst = agg.totalEst.enerRech_ ? `+${agg.totalEst.enerRech_.toFixed(1)}%` : "+0%";

    console.log(
      `| ${prettyKey(c.key)} | ${c.level} (${c.ascension ?? "?"}) | C${c.constellation ?? 0} | ${t.auto ?? "?"}/${t.skill ?? "?"}/${t.burst ?? "?"} | ${wStr} | ${summarizeSets(artifacts)} | ${agg.substatCV} | ${erEst} | ${flags.join("; ") || "Solido"} |`
    );
  }
}

function cmdMaterials(data, filter) {
  const mats = data.materials || {};
  const entries = Object.entries(mats);
  if (entries.length === 0) {
    console.log("Nessun materiale presente in good.json (verifica che la scansione materiali sia attiva nello scanner).");
    return;
  }

  const qNorm = filter ? norm(filter) : "";
  const filtered = entries
    .filter(([k]) => !qNorm || norm(k).includes(qNorm))
    .sort((a, b) => a[0].localeCompare(b[0]));

  console.log(`# Materiali${filter ? ` (filtro: "${filter}")` : ""} — ${filtered.length} trovati\n`);
  if (filtered.length === 0) {
    console.log("Nessun materiale corrisponde al filtro.");
    return;
  }
  const limit = filter ? 100 : 60;
  for (const [k, v] of filtered.slice(0, limit)) {
    console.log(`- **${prettyKey(k)}** (\`${k}\`): ${v}`);
  }
  if (filtered.length > limit) {
    console.log(`\n*(Mostrati ${limit} di ${filtered.length}. Passa un filtro per restringere la ricerca.)*`);
  }
}

function cmdArtifacts(data, opts) {
  let arts = data.artifacts || [];
  if (opts.unequipped) arts = arts.filter((a) => !a.location);
  if (opts.set) {
    const sNorm = norm(opts.set);
    arts = arts.filter((a) => norm(a.setKey).includes(sNorm));
  }
  if (opts.slot) {
    const slNorm = norm(opts.slot);
    arts = arts.filter((a) => norm(a.slotKey) === slNorm);
  }
  if (opts.main) {
    const mNorm = norm(opts.main);
    arts = arts.filter(
      (a) => norm(a.mainStatKey).includes(mNorm) || norm(statLabel(a.mainStatKey)).includes(mNorm)
    );
  }

  const limit = Number(opts.limit || 15);
  const scored = arts
    .map((a) => ({ art: a, ...artifactSubstatCV(a) }))
    .sort((a, b) => b.cv - a.cv || (b.art.level || 0) - (a.art.level || 0));

  console.log(`# Ricerca Artefatti (${scored.length} corrispondenti, top ${Math.min(limit, scored.length)} per CV)\n`);
  if (scored.length === 0) {
    console.log("Nessun artefatto trovato con questi filtri.");
    return;
  }

  console.log("| Set | Slot | Lv | Main | Substats | CV | Equipaggiato su |");
  console.log("| :--- | :--- | :---: | :--- | :--- | :---: | :--- |");
  for (const item of scored.slice(0, limit)) {
    const a = item.art;
    const subStr = (a.substats || [])
      .map((s) => `${statLabel(s.key)} ${formatStatVal(s.key, s.value)}`)
      .join(", ");
    console.log(
      `| ${prettyKey(a.setKey)} | ${a.slotKey} | +${a.level} | ${statLabel(a.mainStatKey)} | ${subStr} | ${item.cv} | ${a.location ? prettyKey(a.location) : "*Libero*"} |`
    );
  }
}

function cmdWeapons(data, opts) {
  let weapons = data.weapons || [];
  if (opts.unequipped) weapons = weapons.filter((w) => !w.location);
  if (opts.query) {
    const qNorm = norm(opts.query);
    weapons = weapons.filter((w) => norm(w.key).includes(qNorm));
  }

  weapons = [...weapons].sort(
    (a, b) => (b.level || 0) - (a.level || 0) || (b.refinement || 1) - (a.refinement || 1)
  );

  console.log(`# Armi (${weapons.length} trovate)\n`);
  if (weapons.length === 0) {
    console.log("Nessuna arma trovata.");
    return;
  }
  console.log("| Arma | Lv (Asc) | R | Equipaggiata su |");
  console.log("| :--- | :---: | :---: | :--- |");
  for (const w of weapons.slice(0, 60)) {
    console.log(
      `| ${prettyKey(w.key)} | ${w.level} (${w.ascension ?? "?"}) | R${w.refinement || 1} | ${
        w.location ? prettyKey(w.location) : "*Libera*"
      } |`
    );
  }
  if (weapons.length > 60) {
    console.log(`\n*(Mostrate 60 di ${weapons.length}. Usa --query o --unequipped per filtrare.)*`);
  }
}

function parseArgs(argv) {
  const positional = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg.startsWith("--")) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith("--")) {
        opts[key] = true;
      } else {
        opts[key] = next;
        i++;
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, opts };
}

function main() {
  const { positional, opts } = parseArgs(process.argv.slice(2));
  const cmd = positional[0];
  const filePath = opts.file ? path.resolve(opts.file) : DEFAULT_FILE;

  if (!cmd || cmd === "help" || opts.help) {
    console.log("Comandi disponibili: summary, inspect <char>, compare <c1> <c2>..., materials [filtro], artifacts [--set X --slot X --main X --unequipped], weapons [--unequipped --query X]");
    return;
  }

  if (!fs.existsSync(filePath)) {
    console.error(`File GOOD non trovato in: ${filePath}`);
    console.error("Esporta il tuo inventario con Inventory Kamera e salvalo come data/good.json.");
    process.exit(1);
  }

  let data;
  try {
    data = JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch (err) {
    console.error(`Errore nella lettura del JSON (${filePath}): ${err.message}`);
    process.exit(1);
  }

  switch (cmd) {
    case "summary":
      cmdSummary(data, opts);
      break;
    case "inspect":
      cmdInspect(data, positional.slice(1).join(" "));
      break;
    case "compare":
      cmdCompare(data, positional.slice(1));
      break;
    case "materials":
      cmdMaterials(data, positional.slice(1).join(" "));
      break;
    case "artifacts":
      cmdArtifacts(data, opts);
      break;
    case "weapons":
      cmdWeapons(data, opts);
      break;
    default:
      console.error(`Comando sconosciuto: ${cmd}`);
      process.exit(1);
  }
}

main();
