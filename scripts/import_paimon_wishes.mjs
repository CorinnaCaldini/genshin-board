#!/usr/bin/env node
/**
 * Importa lo storico desideri da data/paimon-moe-local-data.json (o altro file Paimon.moe/UIGF)
 * e lo normalizza in data/wishes.json preservando tutti i pull storici.
 *
 * Uso: node scripts/import_paimon_wishes.mjs [percorso_json]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const DEFAULT_INPUT = path.join(ROOT, "data", "paimon-moe-local-data.json");
const OUTPUT_FILE = path.join(ROOT, "data", "wishes.json");
const PLAN_FILE = path.join(ROOT, "profile", "plan.json");

const STANDARD_5_CHARS = new Set([
  "diluc", "jean", "keqing", "mona", "qiqi", "tighnari", "dehya", "yumemizuki_mizuki", "mizuki"
]);

const KNOWN_5_CHARS = new Set([
  ...STANDARD_5_CHARS,
  "venti", "klee", "tartaglia", "zhongli", "albedo", "ganyu", "xiao", "hu_tao", "eula",
  "kaedehara_kazuha", "kamisato_ayaka", "yoimiya", "raiden_shogun", "sangonomiya_kokomi",
  "arataki_itto", "shenhe", "yae_miko", "kamisato_ayato", "yelan", "cyno", "nilou", "nahida",
  "wanderer", "alhaitham", "baizhu", "lyney", "neuvillette", "wriothesley", "furina", "navia",
  "xianyun", "chiori", "arlecchino", "clorinde", "sigewinne", "emilie", "mualani", "kinich",
  "xilonen", "chasca", "mavuika", "citlali", "varesa", "escoffier", "skirk", "ineffa", "flins",
  "lauma", "nefer", "durin", "columbina", "zibai", "odette", "varka", "linnea", "tsaritsa", "nicole", "alice"
]);

const KNOWN_5_WEAPONS = new Set([
  "amos_bow", "aquila_favonia", "lost_prayer_to_the_sacred_winds", "primordial_jade_winged-spear",
  "primordial_jade_winged_spear", "skyward_atlas", "skyward_blade", "skyward_harp", "skyward_pride",
  "skyward_spine", "wolfs_gravestone", "staff_of_homa", "mistsplitter_reforged", "engulfing_lightning",
  "thundering_pulse", "kaguras_verity", "aqua_simulacra", "freedom_sworn", "polar_star",
  "light_of_foliar_incision", "tome_of_the_eternal_flow", "splendor_of_tranquil_waters",
  "crimson_moons_semblance", "uraku_misugiri", "lightbearing_moonshard"
]);

const KNOWN_4_CHARS = new Set([
  "amber", "barbara", "beidou", "bennett", "candace", "charlotte", "chevreuse", "chongyun",
  "collei", "diona", "dori", "faruzan", "fischl", "freminet", "gaming", "gorou", "iansan",
  "ifa", "illuga", "jahoda", "kachina", "kaeya", "kaveh", "kirara", "kujou_sara", "kuki_shinobu",
  "lan_yan", "layla", "lisa", "lynette", "mika", "ningguang", "noelle", "ororon", "razor",
  "rosaria", "sayu", "sethos", "shikanoin_heizou", "sucrose", "thoma", "xiangling", "xingqiu",
  "xinyan", "yanfei", "yaoyao", "yun_jin", "alyosha", "aino", "dahlia"
]);

function prettyId(id) {
  return String(id || "")
    .replace(/[_-]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

function inferRarity(pull) {
  if (pull.rarity === 5 || pull.rarity === 4 || pull.rarity === 3) return pull.rarity;
  const id = String(pull.id || "").toLowerCase();
  if (pull.type === "character" && KNOWN_5_CHARS.has(id)) return 5;
  if (pull.type === "character" && KNOWN_4_CHARS.has(id)) return 4;
  if (pull.type === "weapon" && KNOWN_5_WEAPONS.has(id)) return 5;
  if (pull.pity > 10 && !KNOWN_4_CHARS.has(id)) return 5;
  // In Paimon.moe, 3-star pulls have pity === 1 and no rate field, while 4-star chars/weapons have rate or are characters
  if (pull.type === "character") return 4;
  if (pull.rate !== undefined || pull.pity > 1) return 4;
  // Fallback for 4-star weapons pulled at pity 1 without rate
  const fourStarWeaponHints = /(favonius|sacrificial|stringless|rust|widsith|flute|rainslasher|lions_roar|dragons_bane|eye_of_perception|bell|rust|mouun|wavebreaker|akuoumaru|xiphos|wandering_evenstar|makhaira|lithic|alley|mitternachts|dockhand|prospector|range_gauge|portable_power)/;
  if (fourStarWeaponHints.test(id)) return 4;
  return 3;
}

function normalizeBanner(raw, bannerType) {
  if (!raw || !Array.isArray(raw.pulls)) {
    return { total: 0, pity5: 0, pity4: 0, guaranteed: false, pulls: [] };
  }
  let p5 = 0;
  let p4 = 0;
  let guaranteed = false;
  const pulls = raw.pulls.map((p, idx) => {
    const rarity = inferRarity(p);
    p5 += 1;
    p4 += 1;
    const itemPity = rarity === 5 ? (p.pity || p5) : rarity === 4 ? (p.pity || p4) : 1;
    let status5050 = null;
    if (rarity === 5) {
      const id = String(p.id || "").toLowerCase();
      if (bannerType === "character") {
        if (STANDARD_5_CHARS.has(id)) {
          status5050 = "lost";
          guaranteed = true;
        } else {
          status5050 = guaranteed ? "guaranteed" : "won";
          guaranteed = false;
        }
      }
      p5 = 0;
    }
    if (rarity === 4) {
      p4 = 0;
    }
    return {
      seq: idx + 1,
      id: p.id,
      name: prettyId(p.id),
      type: p.type || "unknown",
      rarity,
      time: p.time || "",
      code: String(p.code || (bannerType === "character" ? "301" : bannerType === "weapon" ? "302" : "200")),
      pity: itemPity,
      status5050,
      uid_pull_id: p.uid_pull_id || null
    };
  });

  return {
    total: pulls.length,
    pity5: typeof raw.legendary === "number" ? raw.legendary : p5,
    pity4: typeof raw.rare === "number" ? raw.rare : p4,
    guaranteed: bannerType === "character" ? guaranteed : false,
    pulls
  };
}

export function importPaimonWishes(inputPath = DEFAULT_INPUT) {
  if (!fs.existsSync(inputPath)) {
    throw new Error(`File Paimon.moe non trovato: ${inputPath}`);
  }
  const raw = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  const banners = {
    character: normalizeBanner(raw["wish-counter-character-event"], "character"),
    weapon: normalizeBanner(raw["wish-counter-weapon-event"], "weapon"),
    standard: normalizeBanner(raw["wish-counter-standard"], "standard"),
    chronicled: normalizeBanner(raw["wish-counter-chronicled"], "chronicled")
  };

  // Merge existing newer pulls from data/wishes.json if already present and newer
  if (fs.existsSync(OUTPUT_FILE)) {
    try {
      const existing = JSON.parse(fs.readFileSync(OUTPUT_FILE, "utf8"));
      for (const bKey of Object.keys(banners)) {
        const oldPulls = existing?.banners?.[bKey]?.pulls || [];
        const newPulls = banners[bKey].pulls;
        const lastNewTime = newPulls.length ? newPulls[newPulls.length - 1].time : "";
        const extras = oldPulls.filter((op) => op.uid_pull_id && op.time > lastNewTime);
        if (extras.length > 0) {
          banners[bKey] = normalizeBanner({ pulls: [...newPulls, ...extras] }, bKey);
        }
      }
    } catch {
      // ignore corrupt previous wishes.json
    }
  }

  const out = {
    version: 1,
    source: path.basename(inputPath),
    importedAt: new Date().toISOString(),
    uid: String(raw["wish-uid"] || ""),
    server: raw.server || "Europe",
    ar: raw.ar || null,
    wl: raw.wl || null,
    banners
  };

  fs.writeFileSync(OUTPUT_FILE, JSON.stringify(out, null, 2), "utf8");

  // Sync pity & uid into profile/plan.json if it exists
  if (fs.existsSync(PLAN_FILE)) {
    const plan = JSON.parse(fs.readFileSync(PLAN_FILE, "utf8"));
    if (out.uid) plan.settings.uid = out.uid;
    plan.resources.characterPity = banners.character.pity5;
    plan.resources.characterGuaranteed = banners.character.guaranteed;
    plan.resources.weaponPity = banners.weapon.pity5;
    plan.resources.standardPity = banners.standard.pity5;
    plan.updatedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 2), "utf8");
  }

  return out;
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  const input = process.argv[2] ? path.resolve(process.argv[2]) : DEFAULT_INPUT;
  const result = importPaimonWishes(input);
  console.log(`Importati desideri da ${result.source} (UID: ${result.uid || "-"})`);
  for (const [k, b] of Object.entries(result.banners)) {
    if (b.total > 0) {
      const fives = b.pulls.filter((p) => p.rarity === 5);
      console.log(`- ${k}: ${b.total} pull | ${fives.length}x 5★ | Pity attuale: ${b.pity5}/90${k === "character" ? (b.guaranteed ? " (Garantito)" : " (50/50)") : ""}`);
    }
  }
}
