#!/usr/bin/env node
/**
 * CLI deterministico per il pianificatore Genshin:
 *   node scripts/calc_planner.mjs today [--day 0..6]
 *   node scripts/calc_planner.mjs queue [--include-artifacts]
 *   node scripts/calc_planner.mjs wishes
 *   node scripts/calc_planner.mjs artifacts
 *   node scripts/calc_planner.mjs achievements
 *   node scripts/calc_planner.mjs json
 */
import { computeDashboardState } from "./lib/planner.mjs";

const args = process.argv.slice(2);
const cmd = args[0] || "today";
const includeArtifacts = args.includes("--include-artifacts");
const dayIdx = args.indexOf("--day");
const dayOfWeek = dayIdx >= 0 ? Number(args[dayIdx + 1]) : undefined;

const state = computeDashboardState({ dayOfWeek, includeArtifactMora: includeArtifacts ? true : undefined });

if (cmd === "json") {
  console.log(JSON.stringify(state, null, 2));
  process.exit(0);
}

if (cmd === "today") {
  console.log(`# Piano di oggi (${state.today.dayName})`);
  console.log(`Mora: ${state.meta.moraOwned.toLocaleString("it-IT")} | Hero's Wit: ${state.meta.herosWitOwned} | Resina totale coda: ~${state.meta.totalResinNeeded} (~${state.meta.totalDaysNeeded} gg)\n`);
  if (state.meta.moraAlert) {
    console.log(`! Emergenza Mora: mancano ${state.meta.grandMoraMissing.toLocaleString("it-IT")} Mora (${state.today.leyLineRunsMora} Ley Line da 20 Resina).`);
  }
  console.log("\n## Domini talenti aperti oggi per la coda");
  if (!state.today.openBookDomains.length) console.log("- Nessun libro mancante aperto oggi.");
  for (const d of state.today.openBookDomains) {
    console.log(`- ${d.domain} (${d.days}) per ${d.usedBy.join(", ")}: ${d.items.map((i) => `${i.label} -${i.missing}`).join(" | ")}`);
  }
  console.log("\n## Boss mondo e settimanali mancanti");
  for (const b of [...state.today.weeklyBosses, ...state.today.worldBosses]) {
    console.log(`- ${b.label} (${b.source}) per ${b.usedBy.join(", ")}: posseduti ${b.owned}/${b.needed} (mancano ${b.missing}, ~${b.resinEst} Resina)`);
  }
  console.log("\n## Raccolta fiori open world (0 Resina)");
  for (const s of state.today.specialties) {
    console.log(`- ${s.label} (${s.source}) per ${s.usedBy.join(", ")}: ${s.owned}/${s.needed} (mancano ${s.missing})`);
  }
} else if (cmd === "queue") {
  console.log(`# Coda Priorità (Mora artefatti +20: ${state.meta.includeArtifactMora ? "INCLUSI" : "esclusi"})\n`);
  for (const q of state.queue) {
    console.log(`${q.priority}. [${q.enabled ? "ATTIVO" : q.status.toUpperCase()}] ${q.name}: Lv.${q.current.level} -> ${q.target.level} (Asc ${q.target.ascension}) | Talenti ${q.current.talents.auto}/${q.current.talents.skill}/${q.current.talents.burst} -> ${q.target.talents.auto}/${q.target.talents.skill}/${q.target.talents.burst} | Completamento ${q.completionPct}% | ~${q.resinEstimate} Resina`);
    const missing = q.materials.filter((m) => m.missing > 0);
    if (missing.length) {
      console.log(`   Mancano: ${missing.map((m) => `${m.label} x${m.missing}${m.craftable ? ` (+${m.craftable} sintetizzabili)` : ""}`).join(", ")}`);
    }
  }
} else if (cmd === "wishes") {
  const w = state.wishes;
  console.log(`# Storico Desideri e Simulatore\nPull pronti: ${w.totalPullsReady} (${w.primogems} Primo + ${w.intertwinedFates} Fate) | Probabilità C0: ${w.simulator.probC0}% | C1: ${w.simulator.probC1}%\n`);
  for (const [k, b] of Object.entries(w.banners)) {
    if (!b.total) continue;
    console.log(`- ${k}: ${b.total} pull | Pity 5★: ${b.pity5}/90 | Media 5★: ${b.avgPity}${b.winRate5050 !== null ? ` | 50/50 vinti: ${b.winRate5050}% (${b.totalWon}/${b.total5050})` : ""}`);
  }
} else if (cmd === "artifacts") {
  const a = state.artifacts;
  console.log(`# Radar Artefatti e Strongbox\nTotale: ${a.totalArtifacts} | 5★ liberi: ${a.unequipped5Count} | Scarti sicuri per Strongbox: ${a.fodderCount} (${a.strongboxRolls} tiri)\n`);
  for (const u of a.upgrades) {
    console.log(`- ${u.charName} (${u.slot}): ${u.current} -> ${u.candidate} [${u.substats}]`);
  }
} else if (cmd === "achievements") {
  const ac = state.achievements;
  console.log(`# Achievement (${ac.completedTotal} completati da ${ac.sourceFile || "-"})\nCategorie meno completate:`);
  for (const c of ac.lowCompletionCats) {
    console.log(`- ${c.name}: ${c.completed} completati`);
  }
}
