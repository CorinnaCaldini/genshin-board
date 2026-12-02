# Genshin Board

Dashboard interattiva MCP App per [Antigravity](https://antigravity.google) dedicata alla gestione dell'account di Genshin Impact: pianificazione materiali con sintesi 3:1, domini del giorno, audit artefatti, storico desideri Paimon.moe e simulatore di pull.

[English version below](#english-overview)

## Anteprima (dati demo fittizi)

Tutte le schermate sotto usano il profilo dimostrativo incluso in `examples/demo/` (`UID 000000000`).

### 1. Oggi: domini aperti, boss e raccolta open world
![Scheda Oggi con domini del giorno e boss](docs/screenshots/01-today.png)

### 2. Materiali e Coda priorità con sintesi 3:1
![Scheda Materiali con coda priorità e sintesi alchemica 3:1](docs/screenshots/02-materials.png)

### 3. Personaggi, team e stato build
![Scheda Personaggi e Team](docs/screenshots/03-characters.png)

### 4. Desideri, storico Paimon.moe e simulatore pull
![Scheda Desideri con grafico fortuna 5 stelle e probabilità banner](docs/screenshots/04-wishes.png)

### 5. Artefatti, Strongbox e achievement
![Scheda Artefatti con radar upgrade in borsa e Strongbox](docs/screenshots/05-artifacts.png)

## Cosa include

- **Dashboard interattiva (`open_dashboard`)** con 5 schede: Oggi, Materiali 3:1, Personaggi e Team, Desideri e Pity, Artefatti e Strongbox.
- **5 skill dedicate in `.agents/skills/`**: `sync-account`, `character-guide`, `artifact-audit`, `pull-planner`, `achievement-primos`.
- **Sync locale e sicuro**: import automatico da Inventory Kamera (`GOOD` JSON), aggiornamento rapido vetrina via Enka.Network (UID) e import storico Paimon.moe o cache PC Windows.
- **Privacy locale**: tutti i dati personali (`data/good.json`, `data/wishes.json`, `profile/plan.json`, note e guide personali) restano solo sul tuo computer e sono esclusi da Git tramite `.gitignore` e `npm run privacy:check`.
- **Modalità demo opzionale**: un profilo fittizio (`UID 000000000`) attivabile con un clic per provare subito tutte le schermate prima di collegare il tuo account.

## Requisiti

- Node.js 18 o superiore
- Antigravity (per aprire il plugin MCP App e usare le skill)
- Opzionale: Inventory Kamera (per esportare l'inventario completo in formato `GOOD`) e Paimon.moe (per lo storico pull)

## Installazione rapida

```bash
git clone https://github.com/CorinnaCaldini/genshin-board.git
cd genshin-board
npm run setup
```

Il comando `npm run setup` esegue tre operazioni in sequenza:
1. Installa le dipendenze Node dentro `mcp/`.
2. Scarica le icone locali in `mcp/assets/icons/`.
3. Compila il file HTML self-contained in `mcp/dist/dashboard.html`.

Apri la cartella `genshin-board` in Antigravity: il plugin in `.agents/plugins/genshin-dashboard/` viene riconosciuto automaticamente.

## Primo avvio

1. Apri la **Genshin Dashboard** dal pannello laterale destro o chiedi in chat *"Apri la Genshin Dashboard"*.
2. Scegli come iniziare:
   - **Provare l'interfaccia subito**: clicca **Prova con dati demo** (oppure esegui `npm run demo:load`). Puoi rimuovere i dati di prova in qualsiasi momento con **Rimuovi dati demo** o `npm run demo:clear`.
   - **Collegare il tuo account**: clicca **Imposta UID Enka** per sincronizzare i personaggi in vetrina, oppure esporta il tuo inventario con Inventory Kamera dentro `data/good.json` e clicca **Cerca scan Kamera**.
   - **Importare lo storico pull**: salva il backup JSON di Paimon.moe in `data/paimon-moe-local-data.json` e lancia il sync dalla scheda Desideri.

## Comandi utili

| Comando | Effetto |
| :--- | :--- |
| `npm run setup` | Installa dipendenze, scarica icone e compila la dashboard |
| `npm run build` | Ricompila `mcp/dist/dashboard.html` dopo modifiche a UI o CSS |
| `npm run demo:load` | Carica il profilo demo fittizio (si ferma se rileva file reali) |
| `npm run demo:clear` | Rimuove i file demo senza toccare mai file reali |
| `npm run privacy:check` | Controlla che nessun dato personale o percorso locale sia tracciato in Git |
| `node scripts/calc_planner.mjs today` | Mostra domini aperti oggi e priorità di farming da terminale |

## Struttura delle cartelle

- `.agents/plugins/genshin-dashboard/`: manifest e configurazione portabile del plugin MCP App.
- `.agents/skills/`: le 5 skill dell'assistente Genshin Impact.
- `mcp/`: server MCP (`server.mjs`), UI (`ui/app.js`, `ui/styles.css`) e bundler (`build.mjs`).
- `scripts/`: calcolo priorità e sintesi 3:1 (`lib/planner.mjs`), analisi inventario, sync Kamera/Enka/Paimon.moe, setup e controllo privacy.
- `data/catalog.json`: catalogo condiviso con costi di gioco, domini settimanali e ricette materiali.
- `examples/demo/`: profilo fittizio usato dalla modalità demo.

## Licenza

Distribuito sotto licenza **GNU General Public License v3.0 (GPL-3.0)**. Vedi [LICENSE](LICENSE).

Genshin Impact e i relativi nomi/marchi appartengono a COGNOSPHERE PTE. LTD. / HoYoverse. Questo progetto è uno strumento indipendente creato dalla community e non include asset di gioco nel repository.

## English overview

**Genshin Board** is an interactive MCP App dashboard and personal assistant workspace for [Antigravity](https://antigravity.google) designed to manage a Genshin Impact account locally. The dashboard UI and agent skills are currently in **Italian**.

### Features

- **5-tab interactive MCP App (`open_dashboard`)**: Today's domains and resin plan, 3:1 material synthesis priority queue, Characters & Teams, Paimon.moe Wish Tracker & pull probability simulator, Artifact upgrade radar & Strongbox planner.
- **5 workspace skills** in `.agents/skills/`: `sync-account`, `character-guide`, `artifact-audit`, `pull-planner`, and `achievement-primos`.
- **Local-first privacy**: personal files (`data/good.json`, `data/wishes.json`, `profile/plan.json`, notes, cached guides) stay on your machine and are blocked from Git commits via `.gitignore` and `npm run privacy:check`.
- **Optional fictional demo mode**: load a sample account (`UID 000000000`) with one click to test all tabs before connecting your own UID or Inventory Kamera scan.

### Quick start

```bash
git clone https://github.com/CorinnaCaldini/genshin-board.git
cd genshin-board
npm run setup
```

Open the cloned folder in Antigravity to load `.agents/plugins/genshin-dashboard/` automatically. From the dashboard welcome banner you can either click **Prova con dati demo** (`npm run demo:load`) to preview the interface, enter your Enka.Network UID, or drop your Inventory Kamera `GOOD` export into `data/good.json`.

### License

Licensed under **GNU GPL-3.0**. See [LICENSE](LICENSE) for full terms.
