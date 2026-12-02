import fs from "node:fs";
import path from "node:path";

export const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  "..",
  ".."
);
export const DATA_DIR = path.join(ROOT, "data");
export const PROFILE_DIR = path.join(ROOT, "profile");
export const GOOD_FILE = path.join(DATA_DIR, "good.json");
export const CATALOG_FILE = path.join(DATA_DIR, "catalog.json");
export const PLAN_FILE = path.join(PROFILE_DIR, "plan.json");
export const WISHES_FILE = path.join(DATA_DIR, "wishes.json");
export const ENKA_FILE = path.join(DATA_DIR, "enka_cache.json");

const DAY_NAMES_IT = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
const DAY_SHORT_IT = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const SLOT_ORDER = ["flower", "plume", "sands", "goblet", "circlet"];
const STAT_LABELS = {
  hp: "HP", hp_: "HP%", atk: "ATK", atk_: "ATK%", def: "DEF", def_: "DEF%",
  eleMas: "EM", enerRech_: "ER%", heal_: "Healing%", critRate_: "CR%", critDMG_: "CD%",
  physical_dmg_: "Phys%", anemo_dmg_: "Anemo%", geo_dmg_: "Geo%", electro_dmg_: "Electro%",
  hydro_dmg_: "Hydro%", pyro_dmg_: "Pyro%", cryo_dmg_: "Cryo%", dendro_dmg_: "Dendro%"
};
const MAIN_5_LV20 = {
  hp: 4780, atk: 311, hp_: 46.6, atk_: 46.6, def_: 58.3, eleMas: 186.5, enerRech_: 51.8,
  critRate_: 31.1, critDMG_: 62.2, heal_: 35.9, physical_dmg_: 58.3, anemo_dmg_: 46.6,
  geo_dmg_: 46.6, electro_dmg_: 46.6, hydro_dmg_: 46.6, pyro_dmg_: 46.6, cryo_dmg_: 46.6, dendro_dmg_: 46.6
};

export function prettyKey(key) {
  if (!key) return "-";
  return String(key)
    .replace(/^TBD_/, "Da confermare: ")
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
}

function readJsonSafe(filePath, fallback = null) {
  try {
    if (!fs.existsSync(filePath)) return fallback;
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return fallback;
  }
}

export function loadAllData() {
  const good = readJsonSafe(GOOD_FILE, { characters: [], weapons: [], artifacts: [], materials: {} });
  const catalog = readJsonSafe(CATALOG_FILE, { costs: {}, bookDomains: {}, weaponDomains: {}, gems: {}, characters: {}, weapons: {} });
  const plan = readJsonSafe(PLAN_FILE, { settings: {}, resources: {}, queue: [], quickFixes: [], strongboxTargets: [], teams: [], wishlist: [], overrides: {} });
  const wishes = readJsonSafe(WISHES_FILE, null);
  const enka = readJsonSafe(ENKA_FILE, null);

  // Detect latest scan date and backfill any missing section (partial Kamera scan safety net)
  let latestScanName = "good.json";
  let scanDate = plan?.overrides?.sinceScan || "";
  const sectionDates = { ...(plan?.sectionDates || {}) };
  try {
    const scans = fs
      .readdirSync(DATA_DIR)
      .filter((f) => /^genshinData_GOOD_.*\.json$/i.test(f))
      .sort()
      .reverse();
    if (scans.length) {
      latestScanName = scans[0];
      const m = latestScanName.match(/(\d{4})_(\d{2})_(\d{2})/);
      if (m) scanDate = `${m[1]}-${m[2]}-${m[3]}`;
    }

    const needsBackfill =
      !(good.characters?.length > 0) ||
      !(good.weapons?.length > 0) ||
      !(good.artifacts?.length > 0) ||
      !(good.materials && Object.keys(good.materials).length > 0);

    if (needsBackfill && scans.length > 0) {
      for (const f of scans) {
        const d = readJsonSafe(path.join(DATA_DIR, f), null);
        if (!d) continue;
        const dm = f.match(/(\d{4})_(\d{2})_(\d{2})/);
        const dDate = dm ? `${dm[1]}-${dm[2]}-${dm[3]}` : "";
        if (!(good.characters?.length > 0) && d.characters?.length > 0) {
          good.characters = d.characters;
          sectionDates.characters = dDate;
        }
        if (!(good.weapons?.length > 0) && d.weapons?.length > 0) {
          good.weapons = d.weapons;
          sectionDates.weapons = dDate;
        }
        if (!(good.artifacts?.length > 0) && d.artifacts?.length > 0) {
          good.artifacts = d.artifacts;
          sectionDates.artifacts = dDate;
        }
        if (!(good.materials && Object.keys(good.materials).length > 0) && d.materials && Object.keys(d.materials).length > 0) {
          good.materials = d.materials;
          sectionDates.materials = dDate;
        }
        if (
          good.characters?.length > 0 &&
          good.weapons?.length > 0 &&
          good.artifacts?.length > 0 &&
          good.materials &&
          Object.keys(good.materials).length > 0
        ) {
          break;
        }
      }
    }
  } catch {
    // ignore
  }

  return { good, catalog, plan, wishes, enka, latestScanName, scanDate, sectionDates };
}

export function savePlan(plan) {
  plan.updatedAt = new Date().toISOString().slice(0, 10);
  fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 2), "utf8");
  return plan;
}

function interpolateExp(level, milestones) {
  const pts = Object.entries(milestones)
    .map(([k, v]) => [Number(k), Number(v)])
    .sort((a, b) => a[0] - b[0]);
  if (level <= pts[0][0]) return pts[0][1];
  if (level >= pts[pts.length - 1][0]) return pts[pts.length - 1][1];
  for (let i = 0; i < pts.length - 1; i++) {
    const [l1, e1] = pts[i];
    const [l2, e2] = pts[i + 1];
    if (level >= l1 && level <= l2) {
      const ratio = (level - l1) / (l2 - l1);
      return Math.round(e1 + ratio * (e2 - e1));
    }
  }
  return 0;
}

/**
 * Risolve una famiglia di materiali sintetizzabili 3:1 (es. libri [verde, blu, viola] o gemme [1..4])
 * calcolando craftabili, mancanti netti e aggiornando il pool residuo per i personaggi successivi in coda.
 */
function resolveTieredFamily(keys, neededArr, inventoryPool) {
  const n = keys.length;
  const owned = keys.map((k) => Math.max(0, Number(inventoryPool[k] || 0)));
  const remaining = [...owned];
  const directUsed = new Array(n).fill(0);
  const crafted = new Array(n).fill(0);
  const missing = new Array(n).fill(0);

  // First pass: satisfy direct needs at each tier
  for (let i = 0; i < n; i++) {
    const need = neededArr[i] || 0;
    const take = Math.min(remaining[i], need);
    directUsed[i] = take;
    remaining[i] -= take;
    missing[i] = need - take;
  }

  // Second pass: craft upwards 3:1 from lower tier surplus
  for (let i = 1; i < n; i++) {
    if (missing[i] <= 0) continue;
    // Try crafting 1 unit of tier i at a time from lower tiers (recursively)
    const canCraftOne = (tier, simRem) => {
      if (tier <= 0) return false;
      if (simRem[tier - 1] >= 3) {
        simRem[tier - 1] -= 3;
        return true;
      }
      // Need to craft more of tier - 1 first
      const deficitPrev = 3 - simRem[tier - 1];
      const temp = [...simRem];
      for (let c = 0; c < deficitPrev; c++) {
        if (!canCraftOne(tier - 1, temp)) return false;
      }
      temp[tier - 1] += deficitPrev;
      temp[tier - 1] -= 3;
      for (let j = 0; j < n; j++) simRem[j] = temp[j];
      return true;
    };

    while (missing[i] > 0) {
      if (canCraftOne(i, remaining)) {
        crafted[i] += 1;
        missing[i] -= 1;
      } else {
        break;
      }
    }
  }

  // Write updated pool back so lower-priority characters see remaining stock
  for (let i = 0; i < n; i++) {
    inventoryPool[keys[i]] = remaining[i];
  }

  // Total missing expressed in tier-0 (green/base) equivalent for resin calculation
  let missingBaseEq = 0;
  for (let i = 0; i < n; i++) {
    missingBaseEq += missing[i] * Math.pow(3, i);
  }

  return keys.map((k, i) => ({
    key: k,
    label: prettyKey(k),
    tier: i + 1,
    needed: neededArr[i] || 0,
    owned: owned[i],
    craftable: crafted[i],
    missing: missing[i]
  })).filter((x) => x.needed > 0).map((x, idx, arr) => ({ ...x, familyMissingBaseEq: idx === arr.length - 1 ? missingBaseEq : 0 }));
}

function getEffectiveCharacter(good, plan, charKey) {
  const base = (good.characters || []).find((c) => c.key === charKey);
  const ov = plan?.overrides?.characters?.[charKey] || {};
  const weapons = good.weapons || [];
  const baseWeapon = weapons.find((w) => w.location === charKey) || null;
  const artifacts = (good.artifacts || [])
    .filter((a) => a.location === charKey)
    .sort((a, b) => SLOT_ORDER.indexOf(a.slotKey) - SLOT_ORDER.indexOf(b.slotKey));

  const level = ov.level ?? base?.level ?? 1;
  const ascension = ov.ascension ?? base?.ascension ?? 0;
  const constellation = ov.constellation ?? base?.constellation ?? 0;
  const talent = {
    auto: ov.talent?.auto ?? base?.talent?.auto ?? 1,
    skill: ov.talent?.skill ?? base?.talent?.skill ?? 1,
    burst: ov.talent?.burst ?? base?.talent?.burst ?? 1
  };

  let weapon = baseWeapon ? { ...baseWeapon } : null;
  if (ov.weaponKey) {
    weapon = {
      key: ov.weaponKey,
      level: ov.weaponLevel ?? baseWeapon?.level ?? 1,
      ascension: ov.weaponAscension ?? (ov.weaponLevel >= 90 ? 6 : ov.weaponLevel >= 80 ? 5 : baseWeapon?.ascension ?? 0),
      refinement: ov.weaponRefinement ?? baseWeapon?.refinement ?? 1,
      location: charKey,
      overridden: true
    };
  }

  return {
    owned: Boolean(base),
    key: charKey,
    level,
    ascension,
    constellation,
    talent,
    weapon,
    artifacts,
    enkaStats: ov.enkaStats || null,
    hasOverride: Object.keys(ov).length > 0
  };
}

function computeArtifactMoraForChar(artifacts, artMoraCurve) {
  let mora = 0;
  let piecesUnder20 = 0;
  const max20 = artMoraCurve[20] || 270475;
  for (const a of artifacts) {
    if ((a.rarity || 5) === 5 && (a.level || 0) < 20) {
      const lv = Math.max(0, Math.min(20, a.level || 0));
      mora += max20 - (artMoraCurve[lv] || 0);
      piecesUnder20 += 1;
    }
  }
  return { mora, piecesUnder20 };
}

function artifactCV(art) {
  let cr = 0;
  let cd = 0;
  for (const s of art.substats || []) {
    if (s.key === "critRate_") cr += Number(s.value) || 0;
    if (s.key === "critDMG_") cd += Number(s.value) || 0;
  }
  return +(cr * 2 + cd).toFixed(1);
}

function scoreArtifactForBuild(art, build) {
  if (!build) return artifactCV(art);
  let score = 0;
  // Main stat check for sands/goblet/circlet
  if (["sands", "goblet", "circlet"].includes(art.slotKey)) {
    const allowed = build[art.slotKey] || [];
    if (allowed.length && !allowed.includes(art.mainStatKey)) {
      return -100; // Wrong main stat
    }
    score += 20;
  }
  const wanted = build.substats || ["critRate_", "critDMG_", "atk_", "enerRech_"];
  for (const s of art.substats || []) {
    const val = Number(s.value) || 0;
    if (s.key === "critRate_" && wanted.includes("critRate_")) score += val * 2.0;
    else if (s.key === "critDMG_" && wanted.includes("critDMG_")) score += val * 1.0;
    else if (s.key === "enerRech_" && wanted.includes("enerRech_")) score += val * 0.9;
    else if (s.key === "eleMas" && wanted.includes("eleMas")) score += val * 0.25;
    else if (["atk_", "hp_", "def_"].includes(s.key) && wanted.includes(s.key)) score += val * 0.85;
  }
  if ((build.sets || []).includes(art.setKey)) score += 10;
  return +score.toFixed(1);
}

function summarizeSets(artifacts) {
  const counts = {};
  for (const a of artifacts) counts[a.setKey] = (counts[a.setKey] || 0) + 1;
  const list = [];
  for (const [k, c] of Object.entries(counts).sort((a, b) => b[1] - a[1])) {
    if (c >= 4) list.push(`4pc ${prettyKey(k)}`);
    else if (c >= 2) list.push(`2pc ${prettyKey(k)}`);
  }
  return list.length ? list.join(" + ") : "Rainbow";
}

function findWeakestArtifact(artifacts, build) {
  if (!artifacts.length) return { slot: "Tutti", reason: "Nessun artefatto equipaggiato" };
  let worst = null;
  for (const slot of SLOT_ORDER) {
    const a = artifacts.find((x) => x.slotKey === slot);
    if (!a) return { slot, reason: `Slot ${slot} vuoto` };
    const cv = artifactCV(a);
    let penalty = 0;
    const reasons = [];
    if ((a.rarity || 5) < 5) { penalty += 60; reasons.push(`${a.rarity}★`); }
    if ((a.level || 0) < 20) { penalty += (20 - (a.level || 0)) * 2; reasons.push(`+${a.level}`); }
    if (build && ["sands", "goblet", "circlet"].includes(slot)) {
      const allowed = build[slot] || [];
      if (allowed.length && !allowed.includes(a.mainStatKey)) {
        penalty += 100;
        reasons.push(`Main ${STAT_LABELS[a.mainStatKey] || a.mainStatKey} non ideale`);
      }
    }
    const sc = scoreArtifactForBuild(a, build);
    const weakness = penalty + Math.max(0, 45 - sc);
    if (!worst || weakness > worst.weakness) {
      worst = {
        slot,
        weakness,
        level: a.level,
        cv,
        mainStat: STAT_LABELS[a.mainStatKey] || a.mainStatKey,
        setName: prettyKey(a.setKey),
        reason: reasons.length ? reasons.join(", ") : `Substat migliorabili (CV ${cv})`
      };
    }
  }
  return worst;
}

/**
 * Calcolo probabilità esatta banner personaggi Genshin (soft pity dal 74, hard 90, 50/50 + Capturing Radiance ~55%).
 */
function simulateBannerProbabilities(pullsAvailable, startPity, startGuaranteed) {
  const maxPulls = Math.max(0, Math.min(400, Math.floor(pullsAvailable)));
  // DP state: dp[copies][pity][guaranteed] = probability
  // copies: 0, 1, 2 (2 = 2+)
  let dp = new Map();
  dp.set(`0:${startPity}:${startGuaranteed ? 1 : 0}`, 1.0);

  const p5At = (pityNext) => {
    if (pityNext >= 90) return 1.0;
    if (pityNext >= 74) return Math.min(1.0, 0.006 + (pityNext - 73) * 0.06);
    return 0.006;
  };

  for (let i = 0; i < maxPulls; i++) {
    const next = new Map();
    const add = (k, v) => next.set(k, (next.get(k) || 0) + v);
    for (const [state, prob] of dp.entries()) {
      if (prob < 1e-9) continue;
      const [cStr, pStr, gStr] = state.split(":");
      const copies = Number(cStr);
      const pity = Number(pStr);
      const guar = Number(gStr);
      const p5 = p5At(pity + 1);
      const pNo5 = 1 - p5;

      if (pNo5 > 0) {
        add(`${copies}:${pity + 1}:${guar}`, prob * pNo5);
      }
      if (p5 > 0) {
        if (guar === 1) {
          add(`${Math.min(2, copies + 1)}:0:0`, prob * p5);
        } else {
          // 55% win (50/50 + Capturing Radiance), 45% lose -> guaranteed next
          add(`${Math.min(2, copies + 1)}:0:0`, prob * p5 * 0.55);
          add(`${copies}:0:1`, prob * p5 * 0.45);
        }
      }
    }
    dp = next;
  }

  let probC0 = 0;
  let probC1 = 0;
  for (const [state, prob] of dp.entries()) {
    const copies = Number(state.split(":")[0]);
    if (copies >= 1) probC0 += prob;
    if (copies >= 2) probC1 += prob;
  }
  return {
    pullsAvailable: maxPulls,
    probC0: +(probC0 * 100).toFixed(1),
    probC1: +(probC1 * 100).toFixed(1)
  };
}

function computeWishSection(wishes, plan) {
  const res = plan.resources || {};
  const totalPullsReady = Math.floor((res.primogems || 0) / 160) + (res.intertwinedFates || 0);

  const summarizeBanner = (b, type) => {
    if (!b || !b.pulls?.length) {
      return {
        total: 0, pity5: 0, pity4: 0, guaranteed: false,
        fiveStars: [], avgPity: 0, winRate5050: null, totalWon: 0, total5050: 0
      };
    }
    const fives = b.pulls.filter((p) => p.rarity === 5);
    const avgPity = fives.length ? +(fives.reduce((s, p) => s + (p.pity || 0), 0) / fives.length).toFixed(1) : 0;
    let won = 0;
    let contested = 0;
    for (const f of fives) {
      if (f.status5050 === "won") { won++; contested++; }
      else if (f.status5050 === "lost") { contested++; }
    }
    const fiveStars = [...fives].reverse().map((f) => ({
      id: f.id,
      name: f.name,
      pity: f.pity,
      time: f.time,
      status5050: f.status5050,
      luck: f.pity <= 35 ? "green" : f.pity <= 73 ? "blue" : f.pity <= 79 ? "yellow" : "red"
    }));
    return {
      total: b.total,
      pity5: b.pity5,
      pity4: b.pity4,
      guaranteed: type === "character" ? Boolean(b.guaranteed) : false,
      fiveStars,
      avgPity,
      winRate5050: contested > 0 ? Math.round((won / contested) * 100) : null,
      totalWon: won,
      total5050: contested
    };
  };

  const charBanner = summarizeBanner(wishes?.banners?.character, "character");
  const weaponBanner = summarizeBanner(wishes?.banners?.weapon, "weapon");
  const stdBanner = summarizeBanner(wishes?.banners?.standard, "standard");

  const pityForSim = wishes ? charBanner.pity5 : (res.characterPity || 0);
  const guarForSim = wishes ? charBanner.guaranteed : Boolean(res.characterGuaranteed);

  return {
    hasHistory: Boolean(wishes),
    importedAt: wishes?.importedAt || null,
    primogems: res.primogems || 0,
    intertwinedFates: res.intertwinedFates || 0,
    totalPullsReady,
    banners: {
      character: charBanner,
      weapon: weaponBanner,
      standard: stdBanner
    },
    simulator: simulateBannerProbabilities(totalPullsReady, pityForSim, guarForSim),
    wishlist: plan.wishlist || []
  };
}

function computeArtifactRadar(good, catalog, plan) {
  const allArts = good.artifacts || [];
  const unequipped5 = allArts.filter((a) => !a.location && (a.rarity || 5) === 5);

  const trackedKeys = new Set([
    ...(plan.queue || []).filter((q) => q.enabled).map((q) => q.key),
    ...(plan.teams || []).flatMap((t) => t.members || [])
  ]);

  const upgrades = [];
  for (const charKey of trackedKeys) {
    const rec = catalog.characters?.[charKey];
    if (!rec?.build) continue;
    const eqArts = allArts.filter((a) => a.location === charKey);
    const bySlot = Object.fromEntries(eqArts.map((a) => [a.slotKey, a]));

    for (const slot of SLOT_ORDER) {
      const cur = bySlot[slot];
      const curScore = cur ? scoreArtifactForBuild(cur, rec.build) : -50;
      // Find best unequipped candidate matching desired set (or off-piece with strong score)
      let bestCand = null;
      let bestScore = curScore + 8; // Require meaningful improvement
      for (const cand of unequipped5) {
        if (cand.slotKey !== slot) continue;
        const sc = scoreArtifactForBuild(cand, rec.build);
        const onSet = (rec.build.sets || []).includes(cand.setKey);
        if (!onSet && !["goblet", "circlet", "sands"].includes(slot)) continue;
        if (sc > bestScore) {
          bestScore = sc;
          bestCand = cand;
        }
      }
      if (bestCand) {
        upgrades.push({
          charKey,
          charName: rec.name,
          slot,
          current: cur
            ? `${prettyKey(cur.setKey)} +${cur.level} (${STAT_LABELS[cur.mainStatKey] || cur.mainStatKey}, CV ${artifactCV(cur)})`
            : "Vuoto",
          candidate: `${prettyKey(bestCand.setKey)} +${bestCand.level} (${STAT_LABELS[bestCand.mainStatKey] || bestCand.mainStatKey}, CV ${artifactCV(bestCand)})`,
          substats: (bestCand.substats || []).map((s) => `${STAT_LABELS[s.key] || s.key} ${s.value}`).join(", "),
          gain: +(bestScore - curScore).toFixed(1)
        });
      }
    }
  }
  upgrades.sort((a, b) => b.gain - a.gain);

  // Count safe Strongbox fodder: 5-star, unequipped, unlocked, level 0, 0-1 crit/useful substats and non-rare main stat
  const rareMains = new Set(["eleMas", "critRate_", "critDMG_", "pyro_dmg_", "hydro_dmg_", "electro_dmg_", "cryo_dmg_", "anemo_dmg_", "geo_dmg_", "dendro_dmg_"]);
  const fodder = unequipped5.filter((a) => {
    if (a.lock || (a.level || 0) > 0) return false;
    if (rareMains.has(a.mainStatKey)) return false;
    const critCount = (a.substats || []).filter((s) => s.key === "critRate_" || s.key === "critDMG_").length;
    return critCount === 0;
  });

  return {
    totalArtifacts: allArts.length,
    unequipped5Count: unequipped5.length,
    upgrades: upgrades.slice(0, 12),
    fodderCount: fodder.length,
    strongboxRolls: Math.floor(fodder.length / 3),
    strongboxTargets: plan.strongboxTargets || []
  };
}

function computeAchievements() {
  let reportFile = null;
  try {
    const files = fs.readdirSync(DATA_DIR).filter((f) => f.startsWith("kamera_achievements_report_") && f.endsWith(".json")).sort();
    if (files.length) reportFile = path.join(DATA_DIR, files[files.length - 1]);
  } catch {
    // ignore
  }
  const rep = reportFile ? readJsonSafe(reportFile, null) : null;
  const pmAchFile = fs.existsSync(DATA_DIR)
    ? fs.readdirSync(DATA_DIR).find((f) => f.startsWith("paimon-moe_achievements_") && f.endsWith(".json"))
    : null;
  const pmAch = pmAchFile ? readJsonSafe(path.join(DATA_DIR, pmAchFile), null) : null;

  const completedTotal = rep?.completedCount || Object.keys(rep?.scan?.Completed || {}).length || 0;
  const categories = (rep?.scan?.Categories || []).map((c) => {
    const doneInCat = Object.values(rep?.scan?.Completed || {}).filter((catId) => catId === c.CategoryId).length;
    return {
      id: c.CategoryId,
      name: c.Name,
      completed: doneInCat,
      pages: c.Pages
    };
  });
  const lowCompletionCats = categories
    .filter((c) => c.id !== 0 && c.completed <= 5)
    .sort((a, b) => a.completed - b.completed)
    .slice(0, 10);

  return {
    available: Boolean(rep || pmAch),
    sourceFile: reportFile ? path.basename(reportFile) : pmAchFile || null,
    completedTotal,
    categoriesCount: categories.length,
    lowCompletionCats,
    quickPrimosHints: [
      "Controlla le regioni con esplorazione bassa: attivare Statue, Teletrasporti e primi forzieri sblocca rapidamente centinaia di primogemme.",
      "Memories of the Heart (Hangout): ogni finale rapido vale 5-20 primogemme.",
      "Challenger Series & Meetings in Outrealm (boss in co-op): obiettivi da 5-10 primogemme ciascuno."
    ]
  };
}

export function computeDashboardState(options = {}) {
  const loaded = options.overrideData
    ? {
        good: options.overrideData.good,
        catalog: options.overrideData.catalog || readJsonSafe(CATALOG_FILE, { costs: {}, bookDomains: {}, weaponDomains: {}, gems: {}, characters: {}, weapons: {} }),
        plan: options.overrideData.plan,
        wishes: options.overrideData.wishes || null,
        enka: options.overrideData.enka || null,
        latestScanName: options.overrideData.latestScanName || "good.demo.json",
        scanDate: options.overrideData.scanDate || "Demo",
        sectionDates: options.overrideData.sectionDates || {}
      }
    : loadAllData();
  const { good, catalog, plan, wishes, enka, latestScanName, scanDate, sectionDates } = loaded;
  const now = new Date();
  const dayOfWeek = typeof options.dayOfWeek === "number" ? options.dayOfWeek : now.getDay();
  const includeArtifactMora =
    typeof options.includeArtifactMora === "boolean"
      ? options.includeArtifactMora
      : Boolean(plan.settings?.includeArtifactMora);

  // Build mutable inventory pool (GOOD materials + manual overrides)
  const pool = { ...(good.materials || {}) };
  for (const [k, v] of Object.entries(plan.overrides?.materials || {})) {
    pool[k] = Math.max(0, Number(v) || 0);
  }
  const initialPool = { ...pool };

  const ownedMora = Number(pool.Mora || 0);
  const ownedExp =
    Number(pool.HerosWit || 0) * 20000 +
    Number(pool.AdventurersExperience || 0) * 5000 +
    Number(pool.WanderersAdvice || 0) * 1000;

  let remMora = ownedMora;
  let remExp = ownedExp;

  const rates = catalog.costs.resinRates;
  const artMoraCurve = catalog.costs.artifact5CumulativeMora || [];

  const sortedQueue = [...(plan.queue || [])].sort((a, b) => (a.priority || 99) - (b.priority || 99));
  const queueResults = [];
  const aggMap = new Map();

  const pushAgg = (item, charName) => {
    const prev = aggMap.get(item.key);
    if (!prev) {
      aggMap.set(item.key, {
        ...item,
        usedBy: [charName]
      });
    } else {
      prev.needed += item.needed;
      prev.craftable += item.craftable || 0;
      prev.missing += item.missing;
      prev.resinEst = (prev.resinEst || 0) + (item.resinEst || 0);
      if (!prev.usedBy.includes(charName)) prev.usedBy.push(charName);
    }
  };

  let totalCharMoraNeeded = 0;
  let totalArtifactMoraNeeded = 0;
  let totalExpNeeded = 0;
  let totalResinNeeded = 0;

  for (const qItem of sortedQueue) {
    const rec = catalog.characters?.[qItem.key] || null;
    const eff = getEffectiveCharacter(good, plan, qItem.key);
    const curLv = eff.owned ? eff.level : 1;
    const curAsc = eff.owned ? eff.ascension : 0;
    const curT = eff.owned ? eff.talent : { auto: 1, skill: 1, burst: 1 };

    const tgtLv = qItem.targetLevel ?? 80;
    const tgtAsc = qItem.targetAscension ?? 6;
    const tgtT = qItem.targetTalents || { auto: 1, skill: 8, burst: 8 };

    // Calculate raw requirements
    const expNeeded = Math.max(
      0,
      interpolateExp(tgtLv, catalog.costs.charLevelExpByMilestone) -
        interpolateExp(curLv, catalog.costs.charLevelExpByMilestone)
    );
    let moraNeeded = Math.round(expNeeded / 5);

    const gemNeed = [0, 0, 0, 0];
    let bossNeed = 0;
    let specNeed = 0;
    const commonNeed = [0, 0, 0];
    const bookNeed = [0, 0, 0];
    let weeklyNeed = 0;
    let crownNeed = 0;

    // Character Ascensions
    for (const step of catalog.costs.charAscension || []) {
      if (step.asc > curAsc && step.asc <= tgtAsc) {
        moraNeeded += step.mora;
        for (let i = 0; i < 4; i++) gemNeed[i] += step.gem[i];
        bossNeed += step.boss;
        specNeed += step.specialty;
        for (let i = 0; i < 3; i++) commonNeed[i] += step.common[i];
      }
    }

    // Talents
    for (const tKey of ["auto", "skill", "burst"]) {
      const fromT = curT[tKey] || 1;
      const toT = tgtT[tKey] || fromT;
      for (const step of catalog.costs.talentLevelUp || []) {
        if (step.from >= fromT && step.to <= toT) {
          moraNeeded += step.mora;
          for (let i = 0; i < 3; i++) bookNeed[i] += step.books[i];
          for (let i = 0; i < 3; i++) commonNeed[i] += step.common[i];
          weeklyNeed += step.weekly;
          crownNeed += step.crown;
        }
      }
    }

    // Weapon costs if targetWeapon is higher than current weapon
    let weaponNeedSummary = null;
    const weapDomainNeed = [0, 0, 0, 0];
    const weapEliteNeed = [0, 0, 0];
    const weapCommonNeed = [0, 0, 0];
    let weapRec = null;
    if (qItem.targetWeapon?.key) {
      weapRec = catalog.weapons?.[qItem.targetWeapon.key] || null;
      const curWeap = eff.weapon && eff.weapon.key === qItem.targetWeapon.key ? eff.weapon : null;
      const curWLv = curWeap?.level ?? 1;
      const curWAsc = curWeap?.ascension ?? (curWLv >= 90 ? 6 : curWLv >= 80 ? 5 : curWLv >= 70 ? 4 : 0);
      const tgtWLv = qItem.targetWeapon.targetLevel ?? 90;
      const tgtWAsc = qItem.targetWeapon.targetAscension ?? 6;
      if (weapRec && (curWLv < tgtWLv || curWAsc < tgtWAsc)) {
        const is5 = weapRec.rarity === 5;
        const ascTable = is5 ? catalog.costs.weaponAscension5 : catalog.costs.weaponAscension4;
        const expTable = is5 ? catalog.costs.weaponExpByMilestone5 : catalog.costs.weaponExpByMilestone4;
        const wExp = Math.max(0, interpolateExp(tgtWLv, expTable) - interpolateExp(curWLv, expTable));
        moraNeeded += Math.round(wExp / 10);
        for (const step of ascTable) {
          if (step.asc > curWAsc && step.asc <= tgtWAsc) {
            moraNeeded += step.mora;
            for (let i = 0; i < 4; i++) weapDomainNeed[i] += step.domain[i];
            for (let i = 0; i < 3; i++) weapEliteNeed[i] += step.elite[i];
            for (let i = 0; i < 3; i++) weapCommonNeed[i] += step.common[i];
          }
        }
        weaponNeedSummary = { key: qItem.targetWeapon.key, name: weapRec.name, fromLv: curWLv, toLv: tgtWLv };
      }
    }

    const { mora: artifactMora, piecesUnder20 } = computeArtifactMoraForChar(eff.artifacts, artMoraCurve);

    // Resolve materials against inventory pool (only deduct from shared pool if qItem.enabled!)
    const workingPool = qItem.enabled ? pool : { ...initialPool };
    const mats = [];
    let charResin = 0;

    if (rec) {
      // Talent Books
      const bookDom = catalog.bookDomains?.[rec.book];
      if (bookDom && bookNeed.some((x) => x > 0)) {
        const openToday = bookDom.days.includes(dayOfWeek);
        const resolved = resolveTieredFamily(bookDom.keys, bookNeed, workingPool);
        for (const r of resolved) {
          const resinEst = r.familyMissingBaseEq > 0 ? Math.ceil(r.familyMissingBaseEq / rates.talentGreenEqPer20Resin) * 20 : 0;
          charResin += resinEst;
          mats.push({
            ...r,
            category: "books",
            source: `${bookDom.domain} (${bookDom.region})`,
            days: bookDom.days.map((d) => DAY_SHORT_IT[d]).join("/"),
            openToday,
            resinEst
          });
        }
      }

      // World Boss
      if (bossNeed > 0 && rec.boss) {
        const owned = workingPool[rec.boss] || 0;
        const used = Math.min(owned, bossNeed);
        const missing = bossNeed - used;
        workingPool[rec.boss] = owned - used;
        const resinEst = missing > 0 ? Math.ceil(missing / rates.bossDropsPer40Resin) * 40 : 0;
        charResin += resinEst;
        mats.push({
          key: rec.boss,
          label: prettyKey(rec.boss),
          category: "boss",
          needed: bossNeed,
          owned,
          craftable: 0,
          missing,
          source: rec.bossName || "World Boss",
          openToday: true,
          resinEst
        });
      }

      // Weekly Boss
      if (weeklyNeed > 0 && rec.weekly) {
        const owned = workingPool[rec.weekly] || 0;
        const used = Math.min(owned, weeklyNeed);
        const missing = weeklyNeed - used;
        workingPool[rec.weekly] = owned - used;
        const resinEst = missing > 0 ? Math.ceil(missing / 2.2) * rates.weeklyResinDiscounted : 0;
        charResin += resinEst;
        mats.push({
          key: rec.weekly,
          label: prettyKey(rec.weekly),
          category: "weekly",
          needed: weeklyNeed,
          owned,
          craftable: 0,
          missing,
          source: rec.weeklyBoss || "Trounce Domain",
          openToday: dayOfWeek === 1,
          resinEst
        });
      }

      // Local Specialty (0 resin)
      if (specNeed > 0 && rec.specialty) {
        const owned = workingPool[rec.specialty] || 0;
        const used = Math.min(owned, specNeed);
        const missing = specNeed - used;
        workingPool[rec.specialty] = owned - used;
        mats.push({
          key: rec.specialty,
          label: prettyKey(rec.specialty),
          category: "specialty",
          needed: specNeed,
          owned,
          craftable: 0,
          missing,
          source: rec.specialtyLocation || "Open world (0 Resina)",
          openToday: true,
          resinEst: 0
        });
      }

      // Elemental Gems
      const gemKeys = catalog.gems?.[rec.gem];
      if (gemKeys && gemNeed.some((x) => x > 0)) {
        const resolved = resolveTieredFamily(gemKeys, gemNeed, workingPool);
        for (const r of resolved) {
          mats.push({
            ...r,
            category: "gems",
            source: "Boss Elementali / Sintesi Azoth",
            openToday: true,
            resinEst: 0
          });
        }
      }

      // Common Enemy Drops
      if (rec.common?.length === 3 && commonNeed.some((x) => x > 0)) {
        const resolved = resolveTieredFamily(rec.common, commonNeed, workingPool);
        for (const r of resolved) {
          mats.push({
            ...r,
            category: "common",
            source: "Nemici Open World (0 Resina)",
            openToday: true,
            resinEst: 0
          });
        }
      }

      // Crowns
      if (crownNeed > 0) {
        const owned = workingPool.CrownOfInsight || 0;
        const used = Math.min(owned, crownNeed);
        workingPool.CrownOfInsight = owned - used;
        mats.push({
          key: "CrownOfInsight",
          label: "Crown of Insight",
          category: "crown",
          needed: crownNeed,
          owned,
          craftable: 0,
          missing: crownNeed - used,
          source: "Eventi / Alberi Regionali",
          openToday: false,
          resinEst: 0
        });
      }
    }

    // Weapon Domain Materials
    if (weapRec && weapDomainNeed.some((x) => x > 0)) {
      const wDom = catalog.weaponDomains?.[weapRec.domainKey];
      if (wDom) {
        const openToday = wDom.days.includes(dayOfWeek);
        const resolved = resolveTieredFamily(wDom.keys, weapDomainNeed, workingPool);
        for (const r of resolved) {
          const resinEst = r.familyMissingBaseEq > 0 ? Math.ceil(r.familyMissingBaseEq / rates.weaponGreenEqPer20Resin) * 20 : 0;
          charResin += resinEst;
          mats.push({
            ...r,
            category: "weapon_domain",
            source: `${wDom.domain} (${wDom.region})`,
            days: wDom.days.map((d) => DAY_SHORT_IT[d]).join("/"),
            openToday,
            resinEst
          });
        }
      }
      if (weapRec.elite?.length === 3 && weapEliteNeed.some((x) => x > 0)) {
        for (const r of resolveTieredFamily(weapRec.elite, weapEliteNeed, workingPool)) {
          mats.push({ ...r, category: "common", source: "Nemici Elite (0 Resina)", openToday: true, resinEst: 0 });
        }
      }
      if (weapRec.common?.length === 3 && weapCommonNeed.some((x) => x > 0)) {
        for (const r of resolveTieredFamily(weapRec.common, weapCommonNeed, workingPool)) {
          mats.push({ ...r, category: "common", source: "Nemici Open World (0 Resina)", openToday: true, resinEst: 0 });
        }
      }
    }

    // Mora & EXP deduction for enabled items
    const effectiveCharMora = moraNeeded + (includeArtifactMora ? artifactMora : 0);
    let moraMissing = 0;
    let expMissing = 0;
    if (qItem.enabled) {
      const takeMora = Math.min(remMora, effectiveCharMora);
      remMora -= takeMora;
      moraMissing = effectiveCharMora - takeMora;

      const takeExp = Math.min(remExp, expNeeded);
      remExp -= takeExp;
      expMissing = expNeeded - takeExp;

      const moraResin = moraMissing > 0 ? Math.ceil(moraMissing / rates.moraPer20Resin) * 20 : 0;
      const expResin = expMissing > 0 ? Math.ceil(expMissing / rates.expPer20Resin) * 20 : 0;
      charResin += moraResin + expResin;

      totalCharMoraNeeded += moraNeeded;
      totalArtifactMoraNeeded += artifactMora;
      totalExpNeeded += expNeeded;
      totalResinNeeded += charResin;

      for (const m of mats) pushAgg(m, rec?.name || qItem.key);
    } else {
      moraMissing = Math.max(0, effectiveCharMora - ownedMora);
      expMissing = Math.max(0, expNeeded - ownedExp);
    }

    const totalItemSlots = mats.reduce((s, m) => s + m.needed, 0) + (expNeeded > 0 ? 10 : 0) + (moraNeeded > 0 ? 10 : 0);
    const doneItemSlots =
      mats.reduce((s, m) => s + (m.needed - m.missing), 0) +
      (expNeeded > 0 ? Math.round(((expNeeded - expMissing) / expNeeded) * 10) : 0) +
      (moraNeeded > 0 ? Math.round(((Math.max(1, effectiveCharMora) - moraMissing) / Math.max(1, effectiveCharMora)) * 10) : 0);
    const completionPct = totalItemSlots > 0 ? Math.min(100, Math.round((doneItemSlots / totalItemSlots) * 100)) : 100;

    queueResults.push({
      key: qItem.key,
      name: rec?.name || prettyKey(qItem.key),
      rarity: rec?.rarity || 5,
      element: rec?.element || "Unknown",
      role: rec?.role || "",
      talentPriority: rec?.talentPriority || "",
      priority: qItem.priority,
      enabled: Boolean(qItem.enabled),
      status: qItem.status || "active",
      notes: qItem.notes || "",
      owned: eff.owned,
      current: {
        level: curLv,
        ascension: curAsc,
        constellation: eff.constellation,
        talents: curT,
        weapon: eff.weapon ? `${prettyKey(eff.weapon.key)} Lv.${eff.weapon.level} R${eff.weapon.refinement || 1}` : "-"
      },
      target: {
        level: tgtLv,
        ascension: tgtAsc,
        talents: tgtT,
        weapon: qItem.targetWeapon
      },
      weaponNeedSummary,
      moraNeeded,
      artifactMora,
      piecesUnder20,
      moraMissing,
      expNeeded,
      expMissing,
      herosWitMissing: Math.ceil(expMissing / 20000),
      resinEstimate: charResin,
      daysEstimate: +(charResin / (plan.settings?.resinPerDay || 180)).toFixed(1),
      completionPct,
      materials: mats
    });
  }

  // Grand Mora / EXP summary
  const grandMoraNeeded = totalCharMoraNeeded + (includeArtifactMora ? totalArtifactMoraNeeded : 0);
  const grandMoraMissing = Math.max(0, grandMoraNeeded - ownedMora);
  const grandExpMissing = Math.max(0, totalExpNeeded - ownedExp);

  // Build aggregated materials ordered by priority category + open today + missing > 0
  const catOrder = { books: 1, weapon_domain: 2, boss: 3, weekly: 4, specialty: 5, gems: 6, common: 7, crown: 8 };
  const aggregatedMaterials = [...aggMap.values()].sort((a, b) => {
    if ((b.missing > 0) !== (a.missing > 0)) return b.missing > 0 ? 1 : -1;
    if (a.openToday !== b.openToday) return a.openToday ? -1 : 1;
    return (catOrder[a.category] || 9) - (catOrder[b.category] || 9) || b.resinEst - a.resinEst;
  });

  // Build "Today" view
  const openBookDomainsMap = new Map();
  const openWeaponDomainsMap = new Map();
  const worldBosses = [];
  const weeklyBosses = [];
  const specialties = [];

  for (const m of aggregatedMaterials) {
    if (m.missing <= 0) continue;
    if (m.category === "books" && m.openToday) {
      const k = m.source;
      const entry = openBookDomainsMap.get(k) || { domain: m.source, days: m.days, items: [], usedBy: new Set(), resinEst: 0 };
      entry.items.push({ key: m.key, label: m.label, missing: m.missing, owned: m.owned, craftable: m.craftable });
      m.usedBy.forEach((u) => entry.usedBy.add(u));
      entry.resinEst += m.resinEst || 0;
      openBookDomainsMap.set(k, entry);
    } else if (m.category === "weapon_domain" && m.openToday) {
      const k = m.source;
      const entry = openWeaponDomainsMap.get(k) || { domain: m.source, days: m.days, items: [], usedBy: new Set(), resinEst: 0 };
      entry.items.push({ key: m.key, label: m.label, missing: m.missing, owned: m.owned, craftable: m.craftable });
      m.usedBy.forEach((u) => entry.usedBy.add(u));
      entry.resinEst += m.resinEst || 0;
      openWeaponDomainsMap.set(k, entry);
    } else if (m.category === "boss") {
      worldBosses.push(m);
    } else if (m.category === "weekly") {
      weeklyBosses.push(m);
    } else if (m.category === "specialty") {
      specialties.push(m);
    }
  }

  // Characters & Teams overview
  const activeCharKeys = [...new Set([
    ...(plan.queue || []).map((q) => q.key),
    ...(plan.teams || []).flatMap((t) => t.members || [])
  ])];
  const characters = activeCharKeys.map((charKey) => {
    const rec = catalog.characters?.[charKey] || {};
    const eff = getEffectiveCharacter(good, plan, charKey);
    const totalCV = +eff.artifacts.reduce((s, a) => s + artifactCV(a), 0).toFixed(1);
    let erBonus = 0;
    for (const a of eff.artifacts) {
      if (a.mainStatKey === "enerRech_") erBonus += (MAIN_5_LV20.enerRech_ * ((a.level || 0) / 20 || 0.2));
      for (const s of a.substats || []) if (s.key === "enerRech_") erBonus += Number(s.value) || 0;
    }
    const weakest = findWeakestArtifact(eff.artifacts, rec.build);
    const quickFix = (plan.quickFixes || []).find((f) => f.key === charKey)?.note || null;
    const { mora: artMora, piecesUnder20 } = computeArtifactMoraForChar(eff.artifacts, artMoraCurve);

    return {
      key: charKey,
      name: rec.name || prettyKey(charKey),
      rarity: rec.rarity || 5,
      element: rec.element || "Unknown",
      role: rec.role || "",
      owned: eff.owned,
      level: eff.level,
      ascension: eff.ascension,
      constellation: eff.constellation,
      talents: eff.talent,
      weapon: eff.weapon ? `${prettyKey(eff.weapon.key)} Lv.${eff.weapon.level} R${eff.weapon.refinement || 1}` : "-",
      sets: summarizeSets(eff.artifacts),
      subCV: totalCV,
      estER: eff.enkaStats?.er || Math.round(100 + erBonus),
      erTarget: rec.build?.erTarget || null,
      weakestArtifact: weakest,
      piecesUnder20,
      artifactMora: artMora,
      quickFix,
      hasOverride: eff.hasOverride,
      enkaStats: eff.enkaStats
    };
  });

  const hasAccountData = Boolean(
    fs.existsSync(GOOD_FILE) || fs.existsSync(PLAN_FILE) || fs.existsSync(WISHES_FILE)
  );
  const isDemoMode = Boolean(
    good?.isDemo === true || plan?.meta?.isDemo === true || wishes?.isDemo === true
  );

  return {
    generatedAt: new Date().toISOString(),
    meta: {
      hasAccountData,
      isDemoMode,
      uid: plan.settings?.uid || "",
      server: plan.settings?.server || "Europe",
      latestScanName,
      scanDate,
      sectionDates,
      enkaSyncedAt: enka?.fetchedAt || null,
      enkaPlayer: enka?.player || null,
      dayOfWeek,
      dayName: DAY_NAMES_IT[dayOfWeek],
      includeArtifactMora,
      resinPerDay: plan.settings?.resinPerDay || 180,
      moraOwned: ownedMora,
      herosWitOwned: Number(pool.HerosWit || 0),
      adventurersExpOwned: Number(pool.AdventurersExperience || 0),
      grandMoraNeeded,
      totalCharMoraNeeded,
      totalArtifactMoraNeeded,
      grandMoraMissing,
      grandExpNeeded: totalExpNeeded,
      grandExpMissing,
      grandHerosWitMissing: Math.ceil(grandExpMissing / 20000),
      totalResinNeeded,
      totalDaysNeeded: +(totalResinNeeded / (plan.settings?.resinPerDay || 180)).toFixed(1),
      moraAlert: ownedMora < 1500000,
      overridesActiveCount: Object.keys(plan.overrides?.characters || {}).length + Object.keys(plan.overrides?.materials || {}).length
    },
    today: {
      dayName: DAY_NAMES_IT[dayOfWeek],
      isMonday: dayOfWeek === 1,
      isSunday: dayOfWeek === 0,
      openBookDomains: [...openBookDomainsMap.values()].map((d) => ({ ...d, usedBy: [...d.usedBy] })),
      openWeaponDomains: [...openWeaponDomainsMap.values()].map((d) => ({ ...d, usedBy: [...d.usedBy] })),
      worldBosses,
      weeklyBosses,
      specialties,
      leyLineRunsMora: grandMoraMissing > 0 ? Math.ceil(grandMoraMissing / rates.moraPer20Resin) : 0,
      leyLineRunsExp: grandExpMissing > 0 ? Math.ceil(grandExpMissing / rates.expPer20Resin) : 0
    },
    queue: queueResults,
    aggregatedMaterials,
    characters,
    charMeta: Object.fromEntries(
      Object.entries(catalog.characters || {}).map(([k, v]) => [
        k,
        {
          name: v.name || prettyKey(k),
          element: v.element || "Unknown",
          rarity: v.rarity || 5,
          role: v.role || "Support"
        }
      ])
    ),
    teams: plan.teams || [],
    wishes: computeWishSection(wishes, plan),
    artifacts: computeArtifactRadar(good, catalog, plan),
    achievements: options.overrideData?.achievements || computeAchievements()
  };
}
