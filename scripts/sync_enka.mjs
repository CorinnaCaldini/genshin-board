#!/usr/bin/env node
/**
 * Sync rapido via Enka.Network (UID) per aggiornare livelli, ascensioni, talenti, armi e artefatti
 * dei personaggi messi in vetrina nel profilo in-game senza lanciare Inventory Kamera.
 *
 * Uso: node scripts/sync_enka.mjs [UID]
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
const PLAN_FILE = path.join(ROOT, "profile", "plan.json");
const ENKA_CACHE = path.join(ROOT, "data", "enka_cache.json");

// Mapping Enka avatarId -> GOOD character key (estendibile automaticamente via Enka store o overrides)
const AVATAR_ID_MAP = {
  10000002: "KamisatoAyaka", 10000003: "Jean", 10000005: "Traveler", 10000006: "Lisa",
  10000007: "Traveler", 10000014: "Barbara", 10000015: "Kaeya", 10000016: "Diluc",
  10000020: "Razor", 10000021: "Amber", 10000022: "Venti", 10000023: "Xiangling",
  10000024: "Beidou", 10000025: "Xingqiu", 10000026: "Xiao", 10000027: "Ningguang",
  10000029: "Klee", 10000030: "Zhongli", 10000031: "Fischl", 10000032: "Bennett",
  10000033: "Tartaglia", 10000034: "Noelle", 10000035: "Qiqi", 10000036: "Chongyun",
  10000037: "Ganyu", 10000038: "Albedo", 10000039: "Diona", 10000041: "Mona",
  10000042: "Keqing", 10000043: "Sucrose", 10000044: "Xinyan", 10000045: "Rosaria",
  10000046: "HuTao", 10000047: "KaedeharaKazuha", 10000048: "Yanfei", 10000049: "Yoimiya",
  10000050: "Thoma", 10000051: "Eula", 10000052: "RaidenShogun", 10000053: "Sayu",
  10000054: "SangonomiyaKokomi", 10000055: "Gorou", 10000056: "KujouSara", 10000057: "AratakiItto",
  10000058: "YaeMiko", 10000059: "ShikanoinHeizou", 10000060: "Yelan", 10000061: "Kirara",
  10000062: "Aloy", 10000063: "Shenhe", 10000064: "YunJin", 10000065: "KukiShinobu",
  10000066: "KamisatoAyato", 10000067: "Collei", 10000068: "Dori", 10000069: "Tighnari",
  10000070: "Nilou", 10000071: "Cyno", 10000072: "Candace", 10000073: "Nahida",
  10000074: "Layla", 10000075: "Wanderer", 10000076: "Faruzan", 10000077: "Yaoyao",
  10000078: "Alhaitham", 10000079: "Dehya", 10000080: "Mika", 10000081: "Kaveh",
  10000082: "Baizhu", 10000083: "Lynette", 10000084: "Lyney", 10000085: "Freminet",
  10000086: "Wriothesley", 10000087: "Neuvillette", 10000088: "Charlotte", 10000089: "Furina",
  10000090: "Chevreuse", 10000091: "Navia", 10000092: "Gaming", 10000093: "Xianyun",
  10000094: "Chiori", 10000095: "Sigewinne", 10000096: "Arlecchino", 10000097: "Sethos",
  10000098: "Clorinde", 10000099: "Emilie", 10000100: "Kachina", 10000101: "Kinich",
  10000102: "Mualani", 10000103: "Xilonen", 10000104: "Chasca", 10000105: "Ororon",
  10000106: "Mavuika", 10000107: "Citlali", 10000108: "LanYan",
  10000150: "Odette"
};

const ENKA_PROP_MAP = {
  FIGHT_PROP_HP: "hp",
  FIGHT_PROP_HP_PERCENT: "hp_",
  FIGHT_PROP_ATTACK: "atk",
  FIGHT_PROP_ATTACK_PERCENT: "atk_",
  FIGHT_PROP_DEFENSE: "def",
  FIGHT_PROP_DEFENSE_PERCENT: "def_",
  FIGHT_PROP_ELEMENT_MASTERY: "eleMas",
  FIGHT_PROP_CHARGE_EFFICIENCY: "enerRech_",
  FIGHT_PROP_HEAL_ADD: "heal_",
  FIGHT_PROP_CRITICAL: "critRate_",
  FIGHT_PROP_CRITICAL_HURT: "critDMG_",
  FIGHT_PROP_PHYSICAL_ADD_HURT: "physical_dmg_",
  FIGHT_PROP_FIRE_ADD_HURT: "pyro_dmg_",
  FIGHT_PROP_WATER_ADD_HURT: "hydro_dmg_",
  FIGHT_PROP_ELEC_ADD_HURT: "electro_dmg_",
  FIGHT_PROP_ICE_ADD_HURT: "cryo_dmg_",
  FIGHT_PROP_WIND_ADD_HURT: "anemo_dmg_",
  FIGHT_PROP_ROCK_ADD_HURT: "geo_dmg_",
  FIGHT_PROP_GRASS_ADD_HURT: "dendro_dmg_"
};

const SLOT_MAP = {
  EQUIP_BRACER: "flower",
  EQUIP_NECKLACE: "plume",
  EQUIP_SHOES: "sands",
  EQUIP_RING: "goblet",
  EQUIP_DRESS: "circlet"
};

export async function syncEnka(explicitUid) {
  const plan = fs.existsSync(PLAN_FILE) ? JSON.parse(fs.readFileSync(PLAN_FILE, "utf8")) : null;
  const uid = String(explicitUid || plan?.settings?.uid || "").trim();
  if (!/^\d{9,10}$/.test(uid)) {
    return { ok: false, error: "UID non valido. Imposta un UID numerico di 9-10 cifre nelle impostazioni." };
  }

  const url = `https://enka.network/api/uid/${uid}/`;
  let res;
  try {
    res = await fetch(url, {
      headers: { "User-Agent": "GenshinPersonalDashboard/1.0" },
      signal: AbortSignal.timeout(12000)
    });
  } catch (err) {
    return {
      ok: false,
      error: `Impossibile raggiungere Enka.Network (${err.message}). Controlla la connessione o riprova più tardi.`
    };
  }

  if (!res.ok) {
    const reasons = {
      400: "UID malformato.",
      404: "Giocatore non trovato su Enka.Network.",
      424: "Server di Genshin in manutenzione, riprova più tardi.",
      429: "Troppi tentativi verso Enka.Network, attendi 1 minuto.",
      500: "Errore temporaneo di Enka.Network."
    };
    return { ok: false, status: res.status, error: reasons[res.status] || `Errore HTTP ${res.status}` };
  }

  const raw = await res.json();
  const player = {
    nickname: raw.playerInfo?.nickname || "",
    level: raw.playerInfo?.level || null,
    worldLevel: raw.playerInfo?.worldLevel || null,
    finishAchievementNum: raw.playerInfo?.finishAchievementNum || null,
    towerFloorIndex: raw.playerInfo?.towerFloorIndex || null,
    towerLevelIndex: raw.playerInfo?.towerLevelIndex || null
  };

  const showcase = (raw.avatarInfoList || []).map((av) => {
    const charKey = AVATAR_ID_MAP[av.avatarId] || `Avatar_${av.avatarId}`;
    const level = Number(av.propMap?.["4001"]?.val || 1);
    const ascension = Number(av.propMap?.["1002"]?.val || 0);
    const constellation = Array.isArray(av.talentIdList) ? av.talentIdList.length : 0;
    const skillVals = Object.entries(av.skillLevelMap || {})
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([, v]) => Number(v));
    const talents = {
      auto: skillVals[0] || 1,
      skill: skillVals[1] || 1,
      burst: (skillVals.length >= 4 ? skillVals[skillVals.length - 1] : skillVals[2]) || 1
    };
    const equipList = av.equipList || [];
    const weaponEq = equipList.find((e) => e.weapon);
    const weapon = weaponEq
      ? {
          itemId: weaponEq.itemId,
          level: weaponEq.weapon.level || 1,
          ascension: weaponEq.weapon.promoteLevel || 0,
          refinement: (Object.values(weaponEq.weapon.affixMap || {})[0] || 0) + 1
        }
      : null;

    const artifacts = equipList
      .filter((e) => e.reliquary)
      .map((e) => ({
        slotKey: SLOT_MAP[e.flat?.equipType] || "unknown",
        level: Math.max(0, (e.reliquary.level || 1) - 1),
        rarity: e.flat?.rankLevel || 5,
        mainStatKey: ENKA_PROP_MAP[e.flat?.reliquaryMainstat?.mainPropId] || e.flat?.reliquaryMainstat?.mainPropId,
        substats: (e.flat?.reliquarySubstats || []).map((s) => ({
          key: ENKA_PROP_MAP[s.appendPropId] || s.appendPropId,
          value: s.statValue
        }))
      }));

    const fight = av.fightPropMap || {};
    return {
      avatarId: av.avatarId,
      key: charKey,
      level,
      ascension,
      constellation,
      talents,
      weapon,
      artifacts,
      stats: {
        hp: Math.round(fight["2000"] || 0),
        atk: Math.round(fight["2001"] || 0),
        def: Math.round(fight["2002"] || 0),
        em: Math.round(fight["28"] || 0),
        cr: +((fight["20"] || 0) * 100).toFixed(1),
        cd: +((fight["22"] || 0) * 100).toFixed(1),
        er: +((fight["23"] || 0) * 100).toFixed(1)
      }
    };
  });

  const payload = {
    uid,
    fetchedAt: new Date().toISOString(),
    ttl: raw.ttl || 60,
    player,
    showcase
  };
  fs.writeFileSync(ENKA_CACHE, JSON.stringify(payload, null, 2), "utf8");

  // Merge known showcased character levels/asc/talents into plan.overrides.characters
  const updatedChars = [];
  if (plan) {
    plan.overrides = plan.overrides || { sinceScan: "", characters: {}, materials: {}, notes: [] };
    plan.overrides.characters = plan.overrides.characters || {};
    for (const sc of showcase) {
      if (sc.key.startsWith("Avatar_")) continue;
      plan.overrides.characters[sc.key] = {
        ...(plan.overrides.characters[sc.key] || {}),
        level: sc.level,
        ascension: sc.ascension,
        constellation: sc.constellation,
        talent: sc.talents,
        enkaStats: sc.stats,
        syncedAt: payload.fetchedAt
      };
      updatedChars.push(`${sc.key} Lv.${sc.level} (${sc.talents.auto}/${sc.talents.skill}/${sc.talents.burst})`);
    }
    plan.updatedAt = new Date().toISOString().slice(0, 10);
    fs.writeFileSync(PLAN_FILE, JSON.stringify(plan, null, 2), "utf8");
  }

  return {
    ok: true,
    uid,
    player,
    showcaseCount: showcase.length,
    updatedChars,
    message: showcase.length
      ? `Sync Enka completato per ${player.nickname || uid}: ${showcase.length} personaggi in vetrina letti.`
      : `Profilo ${player.nickname || uid} letto, ma la vetrina personaggi in gioco risulta nascosta o vuota (attiva "Mostra dettagli personaggio" nel profilo di Genshin).`
  };
}

if (import.meta.url === `file:///${process.argv[1]?.replace(/\\/g, "/")}`) {
  syncEnka(process.argv[2]).then((r) => console.log(JSON.stringify(r, null, 2)));
}
