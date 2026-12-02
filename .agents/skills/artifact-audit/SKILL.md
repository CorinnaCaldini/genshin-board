---
name: artifact-audit
description: Analizza i 1.200+ artefatti di data/good.json contro i target di data/catalog.json per scovare upgrade già pronti in borsa, pezzi più deboli da sostituire e scarti sicuri per lo Strongbox.
---

# Audit artefatti e piano Strongbox

Usa questa skill quando l'utente chiede come migliorare gli artefatti di uno o più personaggi, se ha già upgrade in borsa o cosa riciclare nello Strongbox.

## Procedura
1. Esegui `node scripts/calc_planner.mjs artifacts` per ottenere:
   - Lista degli upgrade già presenti tra gli artefatti 5★ liberi per i personaggi attivi e in coda.
   - Conteggio esatto dei pezzi 5★ `+0` non bloccati riciclabili nello Strongbox e tiri disponibili.
2. Se l'utente nomina un personaggio specifico, esegui anche:
   - `node scripts/analyze_good.mjs inspect <personaggio>`
   - `node scripts/analyze_good.mjs artifacts --unequipped --set <set> --slot <slot>` per controllare anche eventuali pezzi `+0` con doppio Crit o ER% alta da testare.
3. Controlla sempre la disponibilità di Mora (`Mora` in `data/good.json`) prima di suggerire di livellare nuovi pezzi a `+20` (un pezzo 5★ costa 270.475 Mora).
4. Presenta un piano ordinato per impatto:
   - Upgrade immediati già pronti in borsa (slot, stat, perché batte il pezzo attuale).
   - Pezzo più debole da rimpiazzare per primo sui personaggi richiesti.
   - Ordine di priorità dei set da selezionare nello Strongbox in base a `profile/plan.json`.
