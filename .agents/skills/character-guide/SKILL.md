---
name: character-guide
description: Ricerca su Game8 e Genshin Impact Wiki le build, priorità talenti e materiali esatti di un personaggio (inclusi nuovi usciti o futuri 7.x), aggiornando sia cache/guides/<nome>.md sia data/catalog.json per la dashboard.
---

# Guida personaggio e catalogo materiali

Usa questa skill quando analizzi un personaggio senza scheda in `cache/guides/`, quando l'utente vuole aggiornare una build o quando escono i materiali ufficiali di un personaggio futuro (es. Tsaritsa, Columbina).

## Procedura
1. Controlla se esiste già `cache/guides/<nome_lowercase>.md` e se il personaggio è presente in `data/catalog.json`.
2. Cerca con `search_web` su **Game8** (`game8.co/games/Genshin-Impact`), **Icy Veins** (`icy-veins.com/genshin-impact`) e **Genshin Impact Wiki** (più KQM Quick Guides se serve verificare soglie ER/rotazioni):
   - Ruolo, scaling e migliori team (incrociandoli col roster reale in `data/good.json`).
   - Priorità talenti (`E > Q > NA`, indicando quali talenti si possono lasciare al Lv.1 per risparmiare Mora).
   - Materiali esatti di ascensione e talenti (gemme, boss mondo, specialità locale, drop comuni, serie libri talenti + dominio + giorni apertura, drop weekly boss).
   - Migliori set artefatti, main stat (Sabbia/Calice/Corona), priorità substat, soglia ER% e top armi 5★/4★/F2P.
3. Scrivi o aggiorna la scheda sintetica in `cache/guides/<nome_lowercase>.md` con data e patch di riferimento.
4. Aggiungi o aggiorna la voce strutturata corrispondente dentro `data/catalog.json` (usando le chiavi PascalCase esatte di `good.json` per i materiali, verificate con `node scripts/analyze_good.mjs materials <filtro>`).
5. Se il personaggio è nella coda in `profile/plan.json`, verifica subito i nuovi conteggi con `node scripts/calc_planner.mjs queue`.
