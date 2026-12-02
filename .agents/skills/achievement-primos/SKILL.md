---
name: achievement-primos
description: Legge i report achievement di Inventory Kamera e Paimon.moe in data/ per individuare categorie indietro e obiettivi rapidi da completare per ottenere primogemme extra.
---

# Caccia primogemme dagli achievement

Usa questa skill quando l'utente vuole fare scorta rapida di primogemme per un banner imminente sfruttando gli achievement non completati.

## Procedura
1. Esegui `node scripts/calc_planner.mjs achievements` per leggere i conteggi dai file `kamera_achievements_report_*.json` e `paimon-moe_achievements_*.json` in `data/`.
2. Incrocia le categorie a bassa percentuale con lo stato di esplorazione in `profile/wishlist.md` (dando priorità alle regioni ancora poco esplorate).
3. Proponi una lista pratica di 5-8 azioni ordinate per **primogemme al minuto** (es. attivazione Statue/Teletrasporti delle regioni nuove, serie *Elemental Specialist II*, *Challenger* su boss rapidi, finali Hangout in *Memories of the Heart*, boss in co-op *Meetings in Outrealm*).
