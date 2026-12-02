#!/usr/bin/env node
/**
 * Scarica le icone ufficiali (KPI, 7 elementi, libri talenti, materiali armi,
 * boss mondo, boss settimanali, specialità/fiori e gemme) in mcp/assets/icons/
 * per incorporarle nel bundle HTML della MCP App.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);
const OUT_DIR = path.join(ROOT, "mcp", "assets", "icons");
const CATALOG = JSON.parse(fs.readFileSync(path.join(ROOT, "data", "catalog.json"), "utf8"));
fs.mkdirSync(OUT_DIR, { recursive: true });

function camelToSlug(key) {
  return String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();
}

function camelToWikiTitle(key) {
  const spaced = String(key)
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2");
  // Handle common minor words in Genshin Wiki file names
  const words = spaced.split(" ").map((w, i) => {
    const low = w.toLowerCase();
    if (i > 0 && ["of", "to", "the", "from", "in", "a", "an", "and"].includes(low)) return low;
    return w;
  });
  return words.join("_");
}

const EXTRA_URLS = {
  // KPI
  OriginalResin: ["https://paimon.moe/images/resin.png", "https://gi.yatta.moe/assets/UI/UI_ItemIcon_210.png"],
  IntertwinedFate: ["https://paimon.moe/images/intertwined_fate.png", "https://gi.yatta.moe/assets/UI/UI_ItemIcon_223.png"],
  // 7 Elements
  Element_Pyro: ["https://paimon.moe/images/elements/pyro.png"],
  Element_Hydro: ["https://paimon.moe/images/elements/hydro.png"],
  Element_Anemo: ["https://paimon.moe/images/elements/anemo.png"],
  Element_Electro: ["https://paimon.moe/images/elements/electro.png"],
  Element_Dendro: ["https://paimon.moe/images/elements/dendro.png"],
  Element_Cryo: ["https://paimon.moe/images/elements/cryo.png"],
  Element_Geo: ["https://paimon.moe/images/elements/geo.png"],
  // Specific wiki/yatta overrides for apostrophes or 6.x/7.x items
  HerosWit: ["https://paimon.moe/images/items/heros_wit.png"],
  BorealWolfsMilkTooth: ["https://paimon.moe/images/items/boreal_wolfs_milk_tooth.png"],
  BorealWolfsCrackedTooth: ["https://paimon.moe/images/items/boreal_wolfs_cracked_tooth.png"],
  BorealWolfsBrokenFang: ["https://paimon.moe/images/items/boreal_wolfs_broken_fang.png"],
  BorealWolfsNostalgia: ["https://paimon.moe/images/items/boreal_wolfs_nostalgia.png"],
  TileOfDecarabiansTower: ["https://paimon.moe/images/items/tile_of_decarabians_tower.png"],
  DebrisOfDecarabiansCity: ["https://paimon.moe/images/items/debris_of_decarabians_city.png"],
  FragmentOfDecarabiansEpic: ["https://paimon.moe/images/items/fragment_of_decarabians_epic.png"],
  ScatteredPieceOfDecarabiansDream: ["https://paimon.moe/images/items/scattered_piece_of_decarabians_dream.png"],
  DvalinsPlume: ["https://paimon.moe/images/items/dvalins_plume.png"],
  DragonLordsCrown: ["https://paimon.moe/images/items/dragon_lords_crown.png"],
  DragonheirsFalseFin: ["https://paimon.moe/images/items/dragonheirs_false_fin.png"],
  DakasBell: ["https://paimon.moe/images/items/dakas_bell.png"],
  AscendedSampleQueen: [
    "https://paimon.moe/images/items/ascended_sample_queen.png",
    "https://gi.yatta.moe/assets/UI/UI_ItemIcon_113075.png"
  ],
  GuideToElysium: ["https://gi.yatta.moe/assets/UI/UI_ItemIcon_104359.png"],
  PhilosophiesOfElysium: ["https://gi.yatta.moe/assets/UI/UI_ItemIcon_104360.png"],
  GuideToVagrancy: ["https://gi.yatta.moe/assets/UI/UI_ItemIcon_104362.png"],
  PhilosophiesOfVagrancy: ["https://gi.yatta.moe/assets/UI/UI_ItemIcon_104363.png"]
};

const WIKI_OVERRIDES = {
  Element_Pyro: "Element_Pyro.png",
  Element_Hydro: "Element_Hydro.png",
  Element_Anemo: "Element_Anemo.png",
  Element_Electro: "Element_Electro.png",
  Element_Dendro: "Element_Dendro.png",
  Element_Cryo: "Element_Cryo.png",
  Element_Geo: "Element_Geo.png",
  AscendedSampleQueen: "Item_Ascended_Sample:_Queen.png",
  BorealWolfsMilkTooth: "Item_Boreal_Wolf%27s_Milk_Tooth.png",
  BorealWolfsCrackedTooth: "Item_Boreal_Wolf%27s_Cracked_Tooth.png",
  BorealWolfsBrokenFang: "Item_Boreal_Wolf%27s_Broken_Fang.png",
  BorealWolfsNostalgia: "Item_Boreal_Wolf%27s_Nostalgia.png",
  TileOfDecarabiansTower: "Item_Tile_of_Decarabian%27s_Tower.png",
  DebrisOfDecarabiansCity: "Item_Debris_of_Decarabian%27s_City.png",
  FragmentOfDecarabiansEpic: "Item_Fragment_of_Decarabian%27s_Epic.png",
  ScatteredPieceOfDecarabiansDream: "Item_Scattered_Piece_of_Decarabian%27s_Dream.png",
  DvalinsPlume: "Item_Dvalin%27s_Plume.png",
  DragonLordsCrown: "Item_Dragon_Lord%27s_Crown.png",
  DragonheirsFalseFin: "Item_Dragonheir%27s_False_Fin.png",
  DakasBell: "Item_Daka%27s_Bell.png",
  SeveredTailOfTheSkyRoamer: "Item_Severed_Tail_of_the_Sky-Roamer.png",
  TheMeaningOfAeons: "Item_The_Meaning_of_Aeons.png"
};

// Build full deduplicated target list from catalog + elements + KPIs
const itemKeys = new Set([
  "Mora", "HerosWit", "OriginalResin", "IntertwinedFate", "CrownOfInsight",
  "Element_Pyro", "Element_Hydro", "Element_Anemo", "Element_Electro", "Element_Dendro", "Element_Cryo", "Element_Geo"
]);

for (const dom of Object.values(CATALOG.bookDomains || {})) {
  for (const k of dom.keys || []) itemKeys.add(k);
}
for (const dom of Object.values(CATALOG.weaponDomains || {})) {
  for (const k of dom.keys || []) itemKeys.add(k);
}
for (const arr of Object.values(CATALOG.gems || {})) {
  for (const k of arr) itemKeys.add(k);
}
for (const ch of Object.values(CATALOG.characters || {})) {
  if (ch.boss && !ch.boss.startsWith("TBD_")) itemKeys.add(ch.boss);
  if (ch.weekly && !ch.weekly.startsWith("TBD_")) itemKeys.add(ch.weekly);
  if (ch.specialty && !ch.specialty.startsWith("TBD_")) itemKeys.add(ch.specialty);
}

async function tryFetchImage(url) {
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) GenshinDashboard/1.1" },
      signal: AbortSignal.timeout(9000)
    });
    if (!res.ok) return null;
    const ct = res.headers.get("content-type") || "";
    if (!ct.includes("image")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 200) return null;
    const ext = ct.includes("webp") ? "webp" : "png";
    return { buf, ext };
  } catch {
    return null;
  }
}

async function fetchWikiImage(fileName) {
  try {
    const api = `https://genshin-impact.fandom.com/api.php?action=query&titles=File:${fileName}&prop=imageinfo&iiprop=url&iiurlwidth=64&format=json`;
    const res = await fetch(api, {
      headers: { "User-Agent": "GenshinDashboard/1.1" },
      signal: AbortSignal.timeout(9000)
    });
    if (!res.ok) return null;
    const data = await res.json();
    const pages = Object.values(data?.query?.pages || {});
    const info = pages[0]?.imageinfo?.[0];
    const url = info?.thumburl || info?.url;
    if (!url) return null;
    return await tryFetchImage(url);
  } catch {
    return null;
  }
}

async function processKey(key) {
  for (const ext of ["png", "webp", "svg"]) {
    if (fs.existsSync(path.join(OUT_DIR, `${key}.${ext}`))) {
      return { key, ok: true, cached: true };
    }
  }

  let got = null;
  for (const u of EXTRA_URLS[key] || []) {
    got = await tryFetchImage(u);
    if (got) break;
  }

  if (!got && !key.startsWith("Element_")) {
    const slug = camelToSlug(key);
    got =
      (await tryFetchImage(`https://paimon.moe/images/items/${slug}.png`)) ||
      (await tryFetchImage(`https://paimon.moe/images/items/${slug}.webp`));
  }

  if (!got) {
    const wikiFile = WIKI_OVERRIDES[key] || `Item_${camelToWikiTitle(key)}.png`;
    got = await fetchWikiImage(wikiFile);
  }

  if (got) {
    fs.writeFileSync(path.join(OUT_DIR, `${key}.${got.ext}`), got.buf);
    return { key, ok: true, cached: false };
  }
  return { key, ok: false };
}

// Run in parallel batches of 8 for speed
const keysArr = [...itemKeys];
const okList = [];
const missList = [];
for (let i = 0; i < keysArr.length; i += 8) {
  const batch = await Promise.all(keysArr.slice(i, i + 8).map(processKey));
  for (const r of batch) {
    if (r.ok) okList.push(r.key);
    else missList.push(r.key);
  }
}

console.log(JSON.stringify({ downloadedOrCached: okList.length, total: keysArr.length, missing: missList }, null, 2));
