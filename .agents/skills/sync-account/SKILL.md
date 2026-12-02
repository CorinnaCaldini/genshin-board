---
name: sync-account
description: Importa l'ultima scansione di Inventory Kamera o aggiorna i personaggi in vetrina via Enka.Network (UID), mostra il diff dei progressi, ripulisce le spunte temporanee e aggiorna profile/ e la Genshin Dashboard.
---

# Sync account Genshin Impact

Usa questa skill quando l'utente ha appena fatto una nuova scansione con Inventory Kamera, ha aggiornato i personaggi in vetrina in gioco (Enka UID) o chiede di sincronizzare e controllare i progressi.

## Procedura
1. Esegui in parallelo o sequenza:
   - `node scripts/sync_kamera.mjs` (rileva l'ultimo `genshinData_GOOD_*.json` in `data/` o `Downloads`, aggiorna `data/good.json`, calcola il diff e azzera gli override superati in `profile/plan.json`).
   - Se l'utente vuole aggiornare anche i personaggi in vetrina senza Kamera, esegui `node scripts/sync_enka.mjs` (richiede accesso di rete; usa `BypassSandbox: true` solo se il sandbox blocca la richiesta verso `enka.network`).
   - Se esiste un nuovo `data/paimon-moe-local-data.json`, esegui `node scripts/import_paimon_wishes.mjs`.
2. Esegui `node scripts/calc_planner.mjs today` e `node scripts/calc_planner.mjs queue` per ricalcolare Mora, Hero's Wit, materiali mancanti e domini aperti oggi.
3. Aggiorna le sezioni cambiate in `profile/roster_notes.md` e `profile/wishlist.md` così restano allineati a `profile/plan.json`.
4. Se il tool MCP `open_dashboard` è disponibile, richiamalo per aggiornare la vista nel pannello laterale.
5. Restituisci un riepilogo schematico con: novità rilevate dal diff, nuovo stato Mora/Hero's Wit e prossima azione prioritaria del giorno.
