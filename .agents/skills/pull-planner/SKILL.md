---
name: pull-planner
description: Analizza lo storico desideri Paimon.moe (data/wishes.json), simula le probabilità dei prossimi banner con primogemme e pity attuali, valuta chi pullare sul roster reale e calcola il pre-farming.
---

# Pianificatore pull e pre-farming

Usa questa skill quando l'utente chiede chi pullare tra due personaggi, quante probabilità ha di ottenere un obiettivo futuro (es. Tsaritsa, Columbina), o vuole preparare il pre-farming.

## Procedura
1. Se c'è un file `data/paimon-moe-local-data.json` più recente di `data/wishes.json`, esegui `node scripts/import_paimon_wishes.mjs`.
2. Esegui `node scripts/calc_planner.mjs wishes` per ottenere pity attuale, storico 5★, percentuale 50/50 vinti e probabilità C0/C1 esatte sulle risorse attuali.
3. Leggi `profile/wishlist.md`, `profile/teams.md` e `profile/roster_notes.md`, e controlla le prossime fasi/rerun su **`https://www.icy-veins.com/genshin-impact/banner-leaks`** (marcando sempre i dati non confermati come **LEAK** e salvando `isLeak: true` in `profile/plan.json`). Verifica armi libere e compagni di team reali con `node scripts/analyze_good.mjs summary` e `node scripts/analyze_good.mjs weapons --unequipped`.
4. Se si valuta un personaggio non ancora in cache, usa prima la skill `character-guide`.
5. Fornisci una raccomandazione personalizzata sulle preferenze e sul budget dell'account (priorità ai personaggi che aprono o completano team reali, stima pull mancanti e risorse da pre-farmare).
