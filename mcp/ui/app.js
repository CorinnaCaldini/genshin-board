import { App, applyDocumentTheme, applyHostStyleVariables } from "@modelcontextprotocol/ext-apps";

const app = new App({ name: "Genshin Dashboard", version: "1.1.0" }, {});
const DAY_SHORT = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const ICONS = window.__GENSHIN_ICONS__ || {};

const SKILL_META = {
  "sync-account": {
    label: "Sync e Diff Account",
    title: "Sincronizza account e mostra i progressi",
    desc: "Importa l'ultima scansione di Inventory Kamera (o aggiorna la vetrina via Enka UID), confronta cosa è cambiato rispetto allo scan precedente, ripulisce le spunte temporanee e allinea note e dashboard.",
    when: "Usala subito dopo aver fatto uno scan Kamera o migliorato i personaggi in vetrina.",
    prompt: "Esegui la skill sync-account: importa eventuali nuovi dati da Inventory Kamera ed Enka UID, mostra il diff dei progressi e aggiorna le note del profilo."
  },
  "character-guide": {
    label: "Aggiorna Guida PG",
    title: "Ricerca build Game8/Wiki e aggiorna ricette",
    desc: "Cerca su Game8 e Genshin Wiki priorità talenti, migliori set, armi e materiali esatti di un personaggio (anche nuovo o futuro 7.x), salvando sia la scheda in cache/guides/ sia i dati nel catalogo della dashboard.",
    when: "Usala per un personaggio nuovo o quando escono i materiali ufficiali di un personaggio futuro.",
    prompt: "Usa la skill character-guide per aggiornare la scheda Game8/Wiki e il catalogo materiali di un personaggio (chiedimi quale personaggio o aggiorna la prossima priorità in coda)."
  },
  "artifact-audit": {
    label: "Audit Artefatti e Strongbox",
    title: "Trova upgrade in borsa e piano Strongbox",
    desc: "Analizza tutti gli artefatti di good.json rispetto ai tuoi personaggi attivi e in coda: segnala i pezzi liberi migliori di quelli equipaggiati e conta gli scarti sicuri da mettere nello Strongbox.",
    when: "Usala prima di riciclare artefatti 5★ o quando vuoi migliorare un personaggio senza farmare.",
    prompt: "Esegui la skill artifact-audit sui miei artefatti: trova i migliori upgrade già in borsa per i personaggi attivi/in coda e dimmi quali 5★ riciclare nello Strongbox."
  },
  "pull-planner": {
    label: "Simula Piano Pull",
    title: "Probabilità banner e piano pre-farming",
    desc: "Usa il tuo storico Paimon.moe, le primogemme e il pity attuale per simulare le probabilità reali sui prossimi banner, valutare chi conviene pullare sul tuo roster e calcolare il pre-farming.",
    when: "Usala prima di decidere un banner o per pianificare i pull verso i tuoi obiettivi in wishlist.",
    prompt: "Esegui la skill pull-planner usando il mio storico Paimon.moe e le primogemme attuali: valuta le probabilità per i prossimi banner in wishlist e cosa conviene pre-farmare."
  },
  "achievement-primos": {
    label: "Caccia Primos Achievement",
    title: "Primogemme rapide dagli achievement",
    desc: "Legge i file achievement di Inventory Kamera in data/ per individuare le categorie ancora a zero e proporre gli obiettivi più veloci da completare per fare scorta di primogemme.",
    when: "Usala quando ti mancano pochi pull per un banner e cerchi primogemme facili.",
    prompt: "Esegui la skill achievement-primos sui miei file achievement in data/ e dimmi le primogemme più veloci da sbloccare adesso."
  }
};

let state = null;
let activeTab = "today";
let busy = false;
let toastMsg = "";
let toastTimer = null;
let showSettings = false;
let matFilter = "all";
let editingQueueKey = null;
let progressQueueKey = null;
let editingMora = false;
let canMessage = false;

function esc(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString("it-IT");
}

function getIconHtml(key, cls = "item-icon") {
  const src = ICONS[key];
  if (!src) return "";
  return `<img class="${cls}" src="${src}" alt="" />`;
}

function renderElementLogo(element) {
  const src = ICONS[`Element_${element}`];
  if (src) return `<img class="el-icon" src="${src}" alt="${esc(element)}" />`;
  return "";
}

function formatWishlistDate(dateStr) {
  if (!dateStr) return "";
  const parts = String(dateStr).split("-").map(Number);
  if (parts.length !== 3 || parts.some(isNaN)) return esc(dateStr);
  const [y, m, d] = parts;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const diff = Math.round((target - today) / 86400000);
  const formatted = `${String(d).padStart(2, "0")}/${String(m).padStart(2, "0")}/${y}`;
  if (diff > 1) return `${formatted} (mancano ${diff} giorni)`;
  if (diff === 1) return `${formatted} (domani)`;
  if (diff === 0) return `${formatted} (oggi)`;
  return `${formatted} (uscita)`;
}

function showToast(msg) {
  toastMsg = msg;
  render();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastMsg = "";
    render();
  }, 4500);
}

async function callTool(name, args = {}) {
  if (busy) return;
  busy = true;
  render();
  try {
    const res = await app.callServerTool({ name, arguments: args });
    if (res?.structuredContent) {
      state = res.structuredContent;
      if (res.structuredContent.toast) showToast(res.structuredContent.toast);
    }
  } catch (err) {
    showToast(`Errore: ${err.message || err}`);
  } finally {
    busy = false;
    render();
  }
}

async function launchSkill(promptText, label) {
  const caps = app.getHostCapabilities?.() || {};
  if (caps.message) {
    try {
      await app.sendMessage({ role: "user", content: { type: "text", text: promptText } });
      showToast(`Skill avviata in chat: ${label}`);
      return;
    } catch {
      // fallback below
    }
  }
  try {
    await navigator.clipboard.writeText(promptText);
    showToast(`Vista a schermo intero: comando copiato negli appunti ("${label}"). Incollalo in chat.`);
  } catch {
    showToast(`Scrivi in chat: ${promptText}`);
  }
}

/* Floating Tooltip Engine (never clips in side pane or full screen) */
let popoverEl = null;
function ensurePopover() {
  if (!popoverEl) {
    popoverEl = document.createElement("div");
    popoverEl.className = "hover-popover";
    document.body.appendChild(popoverEl);
  }
  return popoverEl;
}

function showPopover(anchorEl, title, badge, body, hint = "") {
  const pop = ensurePopover();
  pop.innerHTML = `
    <div class="hover-popover-title">
      <span>${esc(title)}</span>
      ${badge ? `<span class="skill-tag">${esc(badge)}</span>` : ""}
    </div>
    <div class="hover-popover-body">${esc(body)}</div>
    ${hint ? `<div class="hover-popover-hint">${esc(hint)}</div>` : ""}
  `;
  pop.classList.add("visible");
  const rect = anchorEl.getBoundingClientRect();
  const pw = pop.offsetWidth || 260;
  const ph = pop.offsetHeight || 90;
  let left = rect.left + rect.width / 2 - pw / 2;
  left = Math.max(10, Math.min(window.innerWidth - pw - 10, left));
  let top = rect.bottom + 8;
  if (top + ph > window.innerHeight - 10 && rect.top - ph - 8 > 10) {
    top = rect.top - ph - 8;
  }
  pop.style.left = `${Math.round(left)}px`;
  pop.style.top = `${Math.round(top)}px`;
}

function hidePopover() {
  if (popoverEl) popoverEl.classList.remove("visible");
}

function renderKpiIcon(key, fallbackSymbol) {
  const src = ICONS[key];
  return `<div class="kpi-icon-box">${src ? `<img src="${src}" alt="${esc(key)}" />` : `<span>${fallbackSymbol}</span>`}</div>`;
}

function renderTopbar() {
  const m = state.meta;
  const w = state.wishes;
  const sd = m.sectionDates || {};
  const partialNote =
    sd.characters && m.scanDate && sd.characters !== m.scanDate
      ? ` (PG: ${sd.characters})`
      : "";
  return `
    <div class="topbar">
      <div class="brand">
        <div class="brand-dot">G</div>
        <div>
          <h1>Genshin Dashboard</h1>
          <div class="brand-sub">UID ${esc(m.uid || "-")} • Scan ${esc(m.scanDate || "-")}${esc(partialNote)} • ${esc(m.dayName)}</div>
        </div>
      </div>
      <div class="top-actions">
        <button class="btn" data-action="sync-kamera" ${busy ? "disabled" : ""}>Sync Kamera</button>
        <button class="btn" data-action="sync-enka" ${busy ? "disabled" : ""}>Sync UID Enka</button>
        <button class="btn" data-action="sync-wishes" ${busy ? "disabled" : ""}>Leggi Pull PC</button>
        <button class="btn" data-action="toggle-settings">Impostazioni</button>
      </div>
    </div>

    ${showSettings ? renderSettingsDrawer() : ""}

    <div class="kpi-strip">
      <div class="kpi ${m.moraAlert ? "alert" : ""}">
        ${renderKpiIcon("Mora", "M")}
        <div class="kpi-body">
          <div class="kpi-label">
            <span>Mora disponibili</span>
            <button class="kpi-edit-btn" data-action="toggle-mora-edit" title="Aggiorna i Mora manualmente">${editingMora ? "Chiudi" : "Aggiorna"}</button>
          </div>
          ${
            editingMora
              ? `<div class="kpi-mora-edit">
                  <input id="quick-mora-input" type="number" min="0" step="1000" value="${m.moraOwned}" />
                  <button class="btn btn-primary btn-sm" data-action="save-mora">OK</button>
                </div>`
              : `<div class="kpi-val">${fmtNum(m.moraOwned)}</div>
                 <div class="kpi-sub">${m.grandMoraMissing > 0 ? `Mancano ${fmtNum(m.grandMoraMissing)}` : "Copertura ok"}</div>`
          }
        </div>
      </div>
      <div class="kpi">
        ${renderKpiIcon("HerosWit", "E")}
        <div class="kpi-body">
          <div class="kpi-label">Hero's Wit</div>
          <div class="kpi-val">${fmtNum(m.herosWitOwned)}</div>
          <div class="kpi-sub">${m.grandHerosWitMissing > 0 ? `Servono altri ${fmtNum(m.grandHerosWitMissing)}` : "EXP sufficiente"}</div>
        </div>
      </div>
      <div class="kpi">
        ${renderKpiIcon("OriginalResin", "R")}
        <div class="kpi-body">
          <div class="kpi-label">Resina coda attiva</div>
          <div class="kpi-val">${fmtNum(m.totalResinNeeded)}</div>
          <div class="kpi-sub">~${m.totalDaysNeeded} giorni (${m.resinPerDay}/gg)</div>
        </div>
      </div>
      <div class="kpi gold">
        ${renderKpiIcon("IntertwinedFate", "★")}
        <div class="kpi-body">
          <div class="kpi-label">Desideri pronti</div>
          <div class="kpi-val">${w.totalPullsReady} pull</div>
          <div class="kpi-sub">Pity ${w.banners.character.pity5}/90 (${w.banners.character.guaranteed ? "Gar." : "50/50"}) • C0 ${w.simulator.probC0}%</div>
        </div>
      </div>
    </div>

    <div class="skills-bar">
      <div class="skills-head">
        <span>Skill rapide di progetto (passa il mouse per i dettagli)</span>
        <span>${m.overridesActiveCount > 0 ? `${m.overridesActiveCount} spunte attive` : "Allineato allo scan"}</span>
      </div>
      <div class="skills-grid">
        ${Object.entries(SKILL_META)
          .map(
            ([id, info]) => `
            <button class="skill-btn" data-skill="${id}" data-tip-skill="${id}">
              <span>${esc(info.label)}</span>
              <span class="skill-tag">${esc(id)}</span>
              <span class="skill-q">?</span>
            </button>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderSettingsDrawer() {
  const m = state.meta;
  const w = state.wishes;
  return `
    <div class="drawer">
      <div class="card-title">
        <span>Impostazioni account e risorse</span>
        <button class="btn btn-sm" data-action="toggle-settings">Chiudi</button>
      </div>
      <div class="form-row">
        <label>UID: <input id="set-uid" value="${esc(m.uid)}" style="width:110px" /></label>
        <label>Primogemme: <input id="set-primos" type="number" value="${w.primogems}" style="width:90px" /></label>
        <label>Fate Evento: <input id="set-fates" type="number" value="${w.intertwinedFates}" style="width:65px" /></label>
        <button class="btn btn-primary btn-sm" data-action="save-settings">Salva</button>
        <button class="btn btn-sm" data-action="reload-paimon">Ricarica Paimon.moe JSON</button>
        ${m.overridesActiveCount > 0 ? `<button class="btn btn-sm" data-action="clear-overrides">Azzera spunte temporanee</button>` : ""}
      </div>
    </div>
  `;
}

function renderTabs() {
  const items = [
    ["today", `Oggi (${DAY_SHORT[state.meta.dayOfWeek]})`],
    ["materials", "Materiali e Coda"],
    ["characters", "Personaggi e Team"],
    ["wishes", "Desideri (Paimon.moe)"],
    ["artifacts", "Artefatti e Achievement"]
  ];
  return `<div class="tabs">${items
    .map(([id, label]) => `<button class="tab ${activeTab === id ? "active" : ""}" data-tab="${id}">${label}</button>`)
    .join("")}</div>`;
}

function renderTodayTab() {
  const t = state.today;
  const m = state.meta;
  const daysOrder = [1, 2, 3, 4, 5, 6, 0];

  return `
    <div class="day-row">
      ${daysOrder
        .map(
          (d) =>
            `<button class="day-pill ${m.dayOfWeek === d ? "active" : ""}" data-day="${d}">${DAY_SHORT[d]}</button>`
        )
        .join("")}
    </div>

    ${
      m.moraAlert
        ? `<div class="card" style="border-color: rgba(239,91,91,0.55)">
            <div class="card-title"><span>Priorità immediata: Mora ed EXP</span><span class="pill pill-err">Ley Line</span></div>
            <div>Hai <strong>${fmtNum(m.moraOwned)} Mora</strong>. Per la coda attiva mancano <strong>${fmtNum(m.grandMoraMissing)} Mora</strong> (${t.leyLineRunsMora} Ley Line Oro)${
              t.leyLineRunsExp > 0 ? ` e <strong>${fmtNum(m.grandHerosWitMissing)} Hero's Wit</strong> (${t.leyLineRunsExp} Ley Line Blu)` : ""
            }. Fai almeno 2-3 giri di Ley Line Mora al giorno finché resti sotto 1.5M.</div>
          </div>`
        : ""
    }

    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>Domini aperti ${esc(t.dayName)}</span>
          <span class="pill ${t.openBookDomains.length + t.openWeaponDomains.length > 0 ? "pill-ok" : ""}">${t.openBookDomains.length + t.openWeaponDomains.length} attivi</span>
        </div>
        ${
          t.openBookDomains.length + t.openWeaponDomains.length === 0
            ? `<div class="muted">Nessun libro talenti o materiale arma mancante aperto oggi per la coda attiva. Ottimo giorno per Ley Line Mora, Boss Mondo o artefatti.</div>`
            : [...t.openBookDomains, ...t.openWeaponDomains]
                .map(
                  (d) => `
                  <div style="padding:7px 0; border-bottom:1px solid var(--pm-border)">
                    <div style="display:flex; justify-content:space-between; align-items:center">
                      <strong>${esc(d.domain)}</strong>
                      <span class="pill">${esc(d.days)}</span>
                    </div>
                    <div class="muted">Per: ${esc(d.usedBy.join(", "))} • Stima ~${d.resinEst} Resina</div>
                    <div style="margin-top:6px; display:flex; flex-wrap:wrap; gap:6px">
                      ${d.items
                        .map(
                          (it) =>
                            `<span class="pill pill-warn" style="padding:3px 9px 3px 4px">${getIconHtml(it.key, "item-icon-today")}<span>${esc(it.label)}: mancano <strong>${it.missing}</strong>${it.craftable ? ` (+${it.craftable} alchimia)` : ""}</span></span>`
                        )
                        .join("")}
                    </div>
                  </div>`
                )
                .join("")
        }
      </div>

      <div class="card">
        <div class="card-title">
          <span>Boss Mondo e Settimanali</span>
          ${t.isMonday ? `<span class="pill pill-5">Reset Lunedì: 3 Trounce scontati</span>` : `<span class="pill">Sempre disponibili</span>`}
        </div>
        ${
          t.weeklyBosses.length + t.worldBosses.length === 0
            ? `<div class="muted">Tutti i drop boss della coda attiva sono già in borsa.</div>`
            : [...t.weeklyBosses, ...t.worldBosses]
                .map(
                  (b) => `
                  <div style="padding:6px 0; border-bottom:1px solid var(--pm-border); display:flex; justify-content:space-between; align-items:center; gap:8px">
                    <div style="display:flex; align-items:center; gap:8px; min-width:0">
                      ${getIconHtml(b.key, "item-icon-lg")}
                      <div style="min-width:0">
                        <strong>${esc(b.label)}</strong> <span class="pill ${b.category === "weekly" ? "pill-4" : ""}">${b.category === "weekly" ? "Settimanale" : "40 Resina"}</span>
                        <div class="muted">${esc(b.source)} • ${esc(b.usedBy.join(", "))}</div>
                      </div>
                    </div>
                    <div style="text-align:right; white-space:nowrap">
                      <div class="mat-miss">-${b.missing}</div>
                      <div class="muted">${b.owned}/${b.needed} (~${b.resinEst}R)</div>
                    </div>
                  </div>`
                )
                .join("")
        }
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Raccolta fiori Open World (0 Resina, respawn 48h)</span>
        <span class="pill pill-ok">Gratis</span>
      </div>
      <div class="mat-grid">
        ${
          t.specialties.length === 0
            ? `<div class="muted">Hai già tutte le specialità locali per la coda attiva.</div>`
            : t.specialties
                .map(
                  (s) => `
                  <div class="mat-tile">
                    <div class="mat-tile-head">
                      ${getIconHtml(s.key, "item-icon-lg")}
                      <div style="min-width:0">
                        <div class="mat-name">${esc(s.label)}</div>
                        <div class="muted">${esc(s.source)}</div>
                      </div>
                    </div>
                    <div class="mat-nums">
                      <span>${s.owned} / ${s.needed} (${esc(s.usedBy.join(", "))})</span>
                      <span class="mat-miss">-${s.missing}</span>
                    </div>
                  </div>`
                )
                .join("")
        }
      </div>
    </div>
  `;
}

function renderMaterialsTab() {
  const m = state.meta;
  const filters = [
    ["all", "Tutti"],
    ["books", "Libri Talenti"],
    ["weapon_domain", "Armi"],
    ["boss", "Boss Mondo"],
    ["weekly", "Settimanali"],
    ["specialty", "Fiori"],
    ["gems", "Gemme"],
    ["common", "Drop Comuni"]
  ];
  const mats = state.aggregatedMaterials.filter((x) => matFilter === "all" || x.category === matFilter);

  return `
    <div class="card">
      <div class="card-title">
        <span>Coda priorità personaggi</span>
        <label class="switch-row">
          <input type="checkbox" data-action="toggle-art-mora" ${m.includeArtifactMora ? "checked" : ""} />
          <span>Includi Mora artefatti +20 (+${fmtNum(m.totalArtifactMoraNeeded)})</span>
        </label>
      </div>
      <div class="muted" style="margin-bottom:8px">L'inventario viene scalato in ordine di priorità: il #1 prenota per primo i materiali condivisi tra più personaggi.</div>

      ${state.queue
        .map(
          (q, idx) => `
          <div class="q-card ${q.enabled ? "" : "disabled"}">
            <div class="q-head">
              <div class="q-left">
                <span class="q-rank">${q.priority}</span>
                <strong>${esc(q.name)}</strong>
                <span class="pill el-${esc(q.element)}">${esc(q.element)}</span>
                <span class="pill ${q.rarity === 5 ? "pill-5" : "pill-4"}">${q.rarity}★</span>
                <span class="pill">${q.enabled ? "In coda" : esc(q.status)}</span>
                <span class="muted">Lv.${q.current.level} -> ${q.target.level} (Asc ${q.target.ascension}) • Talenti ${q.current.talents.auto}/${q.current.talents.skill}/${q.current.talents.burst} -> ${q.target.talents.auto}/${q.target.talents.skill}/${q.target.talents.burst}</span>
              </div>
              <div class="q-controls">
                <button class="btn btn-sm btn-icon" data-qmove="up" data-key="${esc(q.key)}" ${idx === 0 ? "disabled" : ""} title="Alza priorità">▲</button>
                <button class="btn btn-sm btn-icon" data-qmove="down" data-key="${esc(q.key)}" ${idx === state.queue.length - 1 ? "disabled" : ""} title="Abbassa priorità">▼</button>
                <button class="btn btn-sm" data-qtoggle="${esc(q.key)}">${q.enabled ? "Metti in pausa" : "Attiva"}</button>
                <button class="btn btn-sm" data-qedit="${esc(q.key)}">Target</button>
                <button class="btn btn-sm btn-gold" data-qprog="${esc(q.key)}">Segna progresso</button>
              </div>
            </div>

            <div style="display:flex; align-items:center; gap:10px; margin-bottom:5px">
              <div class="bar" style="flex:1"><div class="bar-fill ${q.completionPct >= 80 ? "" : "gold"}" style="width:${q.completionPct}%"></div></div>
              <span style="font-weight:700; font-size:11.5px; min-width:34px">${q.completionPct}%</span>
              <span class="muted">~${fmtNum(q.resinEstimate)} Resina (${q.daysEstimate} gg) • Mora: ${fmtNum(q.moraNeeded)}${q.artifactMora > 0 ? ` (+${fmtNum(q.artifactMora)} art. +20)` : ""}</span>
            </div>
            ${q.notes ? `<div class="muted" style="margin-bottom:4px">${esc(q.notes)}</div>` : ""}

            ${
              editingQueueKey === q.key
                ? `<div class="inline-edit">
                    <label>Lv Target <input id="ed-lv" type="number" min="1" max="90" value="${q.target.level}" /></label>
                    <label>Asc <input id="ed-asc" type="number" min="0" max="6" value="${q.target.ascension}" /></label>
                    <label>NA <input id="ed-na" type="number" min="1" max="10" value="${q.target.talents.auto}" /></label>
                    <label>E <input id="ed-e" type="number" min="1" max="10" value="${q.target.talents.skill}" /></label>
                    <label>Q <input id="ed-q" type="number" min="1" max="10" value="${q.target.talents.burst}" /></label>
                    <button class="btn btn-primary btn-sm" data-qsave="${esc(q.key)}">Salva target</button>
                    <button class="btn btn-sm" data-qedit="">Annulla</button>
                  </div>`
                : ""
            }

            ${
              progressQueueKey === q.key
                ? `<div class="inline-edit">
                    <span class="muted">Progresso attuale in gioco:</span>
                    <label>Lv <input id="pr-lv" type="number" min="1" max="90" value="${q.current.level}" /></label>
                    <label>Asc <input id="pr-asc" type="number" min="0" max="6" value="${q.current.ascension}" /></label>
                    <label>NA <input id="pr-na" type="number" min="1" max="10" value="${q.current.talents.auto}" /></label>
                    <label>E <input id="pr-e" type="number" min="1" max="10" value="${q.current.talents.skill}" /></label>
                    <label>Q <input id="pr-q" type="number" min="1" max="10" value="${q.current.talents.burst}" /></label>
                    <button class="btn btn-primary btn-sm" data-qprogsave="${esc(q.key)}">Salva spunta</button>
                    <button class="btn btn-sm" data-qprog="">Chiudi</button>
                  </div>`
                : ""
            }

            <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:5px">
              ${q.materials
                .filter((x) => x.missing > 0)
                .slice(0, 8)
                .map(
                  (x) =>
                    `<span class="pill ${x.openToday && (x.category === "books" || x.category === "weapon_domain") ? "pill-ok" : ""}">${getIconHtml(x.key, "item-icon")}${esc(x.label)} <strong>-${x.missing}</strong>${x.craftable ? ` (+${x.craftable} 3:1)` : ""}</span>`
                )
                .join("") || `<span class="pill pill-ok">Materiali pronti!</span>`}
            </div>
          </div>`
        )
        .join("")}
    </div>

    <div class="card">
      <div class="card-title">
        <span>Lista materiali aggregata (con sintesi alchemica 3:1)</span>
        <span class="muted">${mats.filter((x) => x.missing > 0).length} mancanti</span>
      </div>
      <div class="day-row">
        ${filters
          .map(
            ([id, lbl]) =>
              `<button class="day-pill ${matFilter === id ? "active" : ""}" data-matfilter="${id}">${lbl}</button>`
          )
          .join("")}
      </div>
      <div class="mat-grid">
        ${mats
          .map(
            (x) => `
            <div class="mat-tile ${x.missing === 0 ? "done" : x.openToday && (x.category === "books" || x.category === "weapon_domain") ? "open" : ""}">
              <div class="mat-tile-head">
                ${getIconHtml(x.key, "item-icon-lg")}
                <div style="min-width:0">
                  <div class="mat-name">${esc(x.label)}</div>
                  <div class="muted">${esc(x.usedBy.join(", "))}${x.days ? ` • ${esc(x.days)}` : ""}</div>
                </div>
              </div>
              <div class="mat-nums">
                <span>${x.owned} / ${x.needed}</span>
                ${x.missing > 0 ? `<span class="mat-miss">Mancano ${x.missing}</span>` : `<span class="mat-ok">Pronto</span>`}
              </div>
              ${x.craftable > 0 ? `<div class="mat-craft">Sintetizzabili 3:1: +${x.craftable}</div>` : ""}
            </div>`
          )
          .join("")}
      </div>
    </div>
  `;
}

function renderCharactersTab() {
  const charMeta = state.charMeta || {};
  return `
    <div class="card">
      <div class="card-title"><span>Team attivi e in progetto</span></div>
      <div class="grid-2">
        ${state.teams
          .map(
            (tm) => `
            <div style="background:var(--pm-surface-2); border:1px solid var(--pm-border); border-radius:9px; padding:10px">
              <div style="font-weight:700; margin-bottom:6px">${esc(tm.name)}</div>
              <div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px">
                ${tm.members
                  .map((mem, idx) => {
                    const info = charMeta[mem] || {
                      name: mem.replace(/([a-z])([A-Z])/g, "$1 $2"),
                      element: "Unknown",
                      role: "Support"
                    };
                    const teamRole = tm.roles?.[mem] || info.role || "Support";
                    const slotLabel = idx === 0 ? "Slot 1 • Main DPS" : idx === tm.members.length - 1 ? "Slot 4 • Healer / Supporto" : `Slot ${idx + 1} • Sub-DPS / Supporto`;
                    return `<span class="team-chip el-${esc(info.element)}" style="cursor:default" data-char-title="${esc(info.name)}" data-char-badge="${esc(info.element)}" data-char-body="Ruolo: ${esc(teamRole)}" data-char-hint="${slotLabel}">${renderElementLogo(info.element)}${esc(info.name)}</span>`;
                  })
                  .join("")}
              </div>
              <div class="muted">${esc(tm.note || "")}</div>
            </div>`
          )
          .join("")}
      </div>
    </div>

    <div class="card">
      <div class="card-title">
        <span>Stato personaggi attivi e in coda</span>
        <span class="muted">Pezzo più debole calcolato da good.json + catalogo</span>
      </div>
      <div style="overflow-x:auto">
        <table class="tbl">
          <thead>
            <tr>
              <th>Personaggio</th>
              <th>Lv / C</th>
              <th>Talenti</th>
              <th>Arma</th>
              <th>Set / CV / ER</th>
              <th>Pezzo più debole / Nota</th>
              <th>Azioni</th>
            </tr>
          </thead>
          <tbody>
            ${state.characters
              .filter((c) => c.owned)
              .map(
                (c) => `
                <tr>
                  <td><span class="team-chip el-${esc(c.element)}">${renderElementLogo(c.element)}${esc(c.name)}</span></td>
                  <td>Lv.${c.level} C${c.constellation}</td>
                  <td>${c.talents.auto}/${c.talents.skill}/${c.talents.burst}</td>
                  <td>${esc(c.weapon)}</td>
                  <td>
                    <div>${esc(c.sets)}</div>
                    <div class="muted">CV ${c.subCV} • ER ~${c.estER}%${c.erTarget ? ` (target ${c.erTarget}%)` : ""}</div>
                  </td>
                  <td>
                    <div><strong>${esc(c.weakestArtifact?.slot || "-")}</strong>: ${esc(c.weakestArtifact?.reason || "-")}</div>
                    ${c.quickFix ? `<div class="muted">${esc(c.quickFix)}</div>` : ""}
                  </td>
                  <td style="white-space:nowrap">
                    <button class="btn btn-sm" data-askchar="${esc(c.name)}">Analizza</button>
                    <button class="btn btn-sm" data-guidechar="${esc(c.name)}">Guida</button>
                  </td>
                </tr>`
              )
              .join("")}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderLuckChart(charBanner) {
  const fivesChrono = [...(charBanner.fiveStars || [])].reverse();
  if (fivesChrono.length === 0) return "";

  const W = 680;
  const H = 205;
  const padL = 34;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const n = fivesChrono.length;

  const xAt = (i) => padL + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);
  const yAt = (pity) => padT + plotH - (Math.min(90, Math.max(0, pity)) / 90) * plotH;

  const luckColors = { green: "#38c976", blue: "#38bdf8", yellow: "#f0b429", red: "#ef5b5b" };
  const polyPts = fivesChrono.map((f, i) => `${xAt(i).toFixed(1)},${yAt(f.pity).toFixed(1)}`).join(" ");
  const areaPts = `${xAt(0).toFixed(1)},${yAt(0).toFixed(1)} ${polyPts} ${xAt(n - 1).toFixed(1)},${yAt(0).toFixed(1)}`;

  const earlyCount = fivesChrono.filter((f) => f.pity <= 35).length;
  const bestPull = [...fivesChrono].sort((a, b) => a.pity - b.pity)[0];
  const avgDiff = +(62.5 - (charBanner.avgPity || 62.5)).toFixed(1);
  const verdict =
    charBanner.winRate5050 >= 55 && charBanner.avgPity <= 65
      ? "Sopra media sui 50:50"
      : charBanner.avgPity <= 58
      ? "Pity molto fortunato"
      : charBanner.avgPity >= 70
      ? "Pity alto (zona soft pity)"
      : "In linea con la media";

  const ySoft = yAt(74);
  const yAvgGlobal = yAt(62.5);
  const yAvgUser = yAt(charBanner.avgPity || 62.5);

  return `
    <div class="card">
      <div class="card-title">
        <span>Andamento fortuna 5★ (Banner Personaggi)</span>
        <span class="pill ${avgDiff >= 0 || (charBanner.winRate5050 || 0) >= 55 ? "pill-ok" : "pill-warn"}">${verdict}</span>
      </div>
      <div class="luck-wrap">
        <div class="luck-metrics">
          <div class="luck-metric">
            <div class="muted">Media pity 5★</div>
            <strong style="font-size:16px">${charBanner.avgPity}</strong>
            <span class="muted"> (globale 62.5)</span>
          </div>
          <div class="luck-metric">
            <div class="muted">50:50 vinti</div>
            <strong style="font-size:16px; color:var(--pm-gold-bright)">${charBanner.winRate5050 ?? "-"}%</strong>
            <span class="muted"> (${charBanner.totalWon}/${charBanner.total5050})</span>
          </div>
          <div class="luck-metric">
            <div class="muted">Colpi Early (&le;35)</div>
            <strong style="font-size:16px; color:var(--pm-green)">${earlyCount}</strong>
            <span class="muted"> • Record: ${esc(bestPull.name)} a ${bestPull.pity}</span>
          </div>
        </div>

        <div class="luck-svg-box">
          <svg viewBox="0 0 ${W} ${H}" width="100%" style="display:block; min-width:460px; overflow:visible">
            <defs>
              <linearGradient id="luckArea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color="#4e7cff" stop-opacity="0.25"/>
                <stop offset="100%" stop-color="#4e7cff" stop-opacity="0.02"/>
              </linearGradient>
            </defs>

            <!-- Soft Pity Zone (74-90) -->
            <rect x="${padL}" y="${padT}" width="${plotW}" height="${(ySoft - padT).toFixed(1)}" fill="rgba(239,91,91,0.10)" rx="4" />
            <text x="${W - padR - 4}" y="${padT + 12}" text-anchor="end" fill="#f87171" font-size="10" font-weight="600">Zona Soft Pity (74-90)</text>

            <!-- Horizontal grid lines -->
            ${[0, 30, 60, 74, 90]
              .map(
                (v) => `
                <line x1="${padL}" y1="${yAt(v).toFixed(1)}" x2="${W - padR}" y2="${yAt(v).toFixed(1)}" stroke="rgba(156,163,190,0.18)" stroke-dasharray="${v === 74 ? "3 3" : "none"}" />
                <text x="${padL - 6}" y="${(yAt(v) + 3.5).toFixed(1)}" text-anchor="end" fill="#9ca3be" font-size="10">${v}</text>`
              )
              .join("")}

            <!-- Global Average 62.5 -->
            <line x1="${padL}" y1="${yAvgGlobal.toFixed(1)}" x2="${W - padR}" y2="${yAvgGlobal.toFixed(1)}" stroke="#94a3b8" stroke-width="1" stroke-dasharray="4 4" />
            <!-- User Average -->
            <line x1="${padL}" y1="${yAvgUser.toFixed(1)}" x2="${W - padR}" y2="${yAvgUser.toFixed(1)}" stroke="#4e7cff" stroke-width="1.5" stroke-dasharray="6 3" />

            <!-- Area & Trend polyline -->
            <polygon points="${areaPts}" fill="url(#luckArea)" />
            <polyline points="${polyPts}" fill="none" stroke="#648bff" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />

            <!-- Lollipop stems + points -->
            ${fivesChrono
              .map((f, i) => {
                const cx = xAt(i);
                const cy = yAt(f.pity);
                const col = luckColors[f.luck] || "#38bdf8";
                const isWon = f.status5050 === "won";
                const shortName = f.name.split(" ")[0].slice(0, 7);
                const statusTxt = f.status5050 === "won" ? "50:50 Vinto" : f.status5050 === "guaranteed" ? "Garantito" : "50:50 Perso";
                return `
                  <g class="luck-pt" style="cursor:pointer" data-wish-title="${esc(f.name)}" data-wish-badge="Pity ${f.pity}/90" data-wish-body="Esito: ${statusTxt} • Data: ${esc(f.time.slice(0, 10))}" data-wish-hint="${isWon ? "Vinto al 50:50" : f.pity <= 35 ? "Pull Early molto fortunato" : ""}">
                    <line x1="${cx.toFixed(1)}" y1="${yAt(0).toFixed(1)}" x2="${cx.toFixed(1)}" y2="${cy.toFixed(1)}" stroke="${col}" stroke-opacity="0.32" stroke-width="2" />
                    ${isWon ? `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8.5" fill="none" stroke="#f5c542" stroke-width="2.5" />` : ""}
                    <circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="${col}" stroke="#171926" stroke-width="1.5" />
                    <text x="${cx.toFixed(1)}" y="${(cy - 11).toFixed(1)}" text-anchor="middle" fill="${col}" font-size="9.5" font-weight="700">${f.pity}</text>
                    <text x="${cx.toFixed(1)}" y="${H - 12}" text-anchor="middle" fill="#9ca3be" font-size="9" transform="rotate(-24 ${cx.toFixed(1)} ${H - 12})">${esc(shortName)}</text>
                  </g>`;
              })
              .join("")}
          </svg>
          <div class="luck-legend">
            <span class="legend-item"><span class="legend-dot" style="background:#38c976"></span>Early (&le;35)</span>
            <span class="legend-item"><span class="legend-dot" style="background:#38bdf8"></span>Buono (36-73)</span>
            <span class="legend-item"><span class="legend-dot" style="background:#f0b429"></span>Soft Pity (74-79)</span>
            <span class="legend-item"><span class="legend-dot" style="background:#ef5b5b"></span>Alto (80+)</span>
            <span class="legend-item"><span class="legend-dot" style="background:transparent; border:2.5px solid #f5c542"></span>50:50 Vinto</span>
            <span class="legend-item"><span style="display:inline-block; width:14px; border-top:2px dashed #4e7cff"></span>Tua media (${charBanner.avgPity})</span>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderBannerCard(title, b, isChar) {
  const pct = Math.min(100, Math.round((b.pity5 / 90) * 100));
  return `
    <div class="card">
      <div class="card-title">
        <span>${title}</span>
        <span class="pill ${b.pity5 >= 74 ? "pill-warn" : isChar && b.guaranteed ? "pill-ok" : "pill-5"}">
          Pity 5★: ${b.pity5}/90 ${isChar ? (b.guaranteed ? "• Garantito" : "• 50/50") : ""}
        </span>
      </div>
      <div class="bar" style="margin-bottom:8px"><div class="bar-fill ${b.pity5 >= 74 ? "warn" : "gold"}" style="width:${pct}%"></div></div>
      <div style="display:flex; flex-wrap:wrap; gap:12px; font-size:12px; margin-bottom:6px">
        <span>Totale: <strong>${fmtNum(b.total)}</strong> pull</span>
        <span>Pity 4★: <strong>${b.pity4}/10</strong></span>
        <span>5★ trovati: <strong>${b.fiveStars.length}</strong></span>
        <span>Media pity: <strong>${b.avgPity || "-"}</strong></span>
        ${b.winRate5050 !== null ? `<span>50/50 vinti: <strong style="color:var(--pm-gold-bright)">${b.winRate5050}%</strong> (${b.totalWon}/${b.total5050})</span>` : ""}
      </div>
      ${isChar ? `<div class="muted" style="font-size:11px">Cornice gialla spessa = 50:50 vinto. Passa il mouse per la data esatta.</div>` : ""}
      <div class="wish-list">
        ${b.fiveStars
          .map(
            (f) => `
            <span class="wish-chip ${f.status5050 === "won" ? "won-5050" : ""}" data-wish-title="${esc(f.name)}" data-wish-badge="Pity ${f.pity}/90" data-wish-body="Data: ${esc(f.time)}${f.status5050 ? ` • ${f.status5050 === "won" ? "50:50 Vinto" : f.status5050 === "guaranteed" ? "Garantito" : "50:50 Perso"}` : ""}">
              <span>${esc(f.name)}</span>
              ${
                f.status5050
                  ? `<span class="${f.status5050 === "won" ? "win-tag" : "muted"}">${f.status5050 === "won" ? "50:50" : f.status5050 === "guaranteed" ? "Gar." : "Perso"}</span>`
                  : ""
              }
              <span class="pity-badge luck-${f.luck}">${f.pity}</span>
            </span>`
          )
          .join("") || `<span class="muted">Nessun 5★ registrato.</span>`}
      </div>
    </div>
  `;
}

function renderWishesTab() {
  const w = state.wishes;
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>Simulatore banner e risorse</span>
          <button class="btn btn-sm" data-skill="pull-planner" data-tip-skill="pull-planner">Analisi Pull AI</button>
        </div>
        <div style="display:flex; gap:14px; flex-wrap:wrap; margin-bottom:8px">
          <div><div class="muted">Primogemme</div><strong style="font-size:16px">${fmtNum(w.primogems)}</strong></div>
          <div><div class="muted">Pull immediati</div><strong style="font-size:16px; color:var(--pm-gold)">${w.totalPullsReady}</strong></div>
          <div><div class="muted">Prob. C0</div><strong style="font-size:16px; color:var(--pm-green)">${w.simulator.probC0}%</strong></div>
          <div><div class="muted">Prob. C1</div><strong style="font-size:16px; color:var(--pm-cyan)">${w.simulator.probC1}%</strong></div>
        </div>
        <div class="muted">Calcolato su soft pity dal 74, hard pity 90, 50/50 + Capturing Radiance (pity attuale ${w.banners.character.pity5}/90).</div>
      </div>

      <div class="card">
        <div class="card-title"><span>Wishlist e pre-farming</span></div>
        ${w.wishlist
          .map(
            (item) => {
              const releaseTxt = item.expectedDate ? formatWishlistDate(item.expectedDate) : "";
              const isLeak = Boolean(item.isLeak);
              const leakAttrs = isLeak
                ? `data-wish-title="Dato da Leak (non confermato)" data-wish-badge="LEAK" data-wish-body="Fonte: ${esc(item.leakSource || "Icy Veins Banner Leaks")}. Date e fasi possono cambiare fino all'annuncio ufficiale HoYoverse."`
                : "";
              return `
            <div style="padding:6px 0; border-bottom:1px solid var(--pm-border); display:flex; justify-content:space-between; gap:8px">
              <div>
                <strong>${esc(item.name)}</strong>
                <span class="pill ${item.status === "obtained" ? "pill-ok" : "pill-5"}">${esc(item.expectedPatch || item.obtainedDate || item.status)}</span>
                ${isLeak ? `<span class="pill pill-leak" style="margin-left:4px; cursor:help" ${leakAttrs}>LEAK</span>` : ""}
                ${releaseTxt ? `<span class="pill ${isLeak ? "leak-date" : ""}" style="margin-left:4px" ${leakAttrs}>${esc(releaseTxt)}</span>` : ""}
                <div class="muted">${esc(item.note || "")}</div>
              </div>
            </div>`;
            }
          )
          .join("")}
      </div>
    </div>

    ${renderLuckChart(w.banners.character)}
    ${renderBannerCard("Banner Personaggi Evento (Paimon.moe)", w.banners.character, true)}
    ${renderBannerCard("Banner Standard", w.banners.standard, false)}
    ${w.banners.weapon.total > 0 ? renderBannerCard("Banner Armi", w.banners.weapon, false) : ""}
  `;
}

function renderArtifactsTab() {
  const a = state.artifacts;
  const ac = state.achievements;
  return `
    <div class="grid-2">
      <div class="card">
        <div class="card-title">
          <span>Strongbox pronto</span>
          <button class="btn btn-sm" data-skill="artifact-audit" data-tip-skill="artifact-audit">Audit completo AI</button>
        </div>
        <div style="margin-bottom:8px">
          Artefatti 5★ liberi: <strong>${a.unequipped5Count}</strong> • Scarti sicuri (+0 non bloccati senza Crit/main rare): <strong>${a.fodderCount}</strong> (<strong>${a.strongboxRolls} tiri Strongbox</strong>).
        </div>
        ${a.strongboxTargets
          .map(
            (st, i) => `
            <div style="padding:5px 0; border-bottom:1px solid var(--pm-border)">
              <strong>#${i + 1} ${esc(st.setKey.replace(/([a-z])([A-Z])/g, "$1 $2"))}</strong>
              <span class="muted">per ${esc(st.forChar)}: ${esc(st.goal)}</span>
            </div>`
          )
          .join("")}
      </div>

      <div class="card">
        <div class="card-title">
          <span>Achievement e Primogemme veloci</span>
          <button class="btn btn-sm" data-skill="achievement-primos" data-tip-skill="achievement-primos">Trova Primos AI</button>
        </div>
        <div style="margin-bottom:6px">Completati nel report Kamera: <strong>${fmtNum(ac.completedTotal)}</strong></div>
        <div style="display:flex; flex-wrap:wrap; gap:5px; margin-bottom:8px">
          ${ac.lowCompletionCats
            .slice(0, 6)
            .map((c) => `<span class="pill pill-warn">${esc(c.name)}: ${c.completed}</span>`)
            .join("")}
        </div>
        <ul style="margin:0; padding-left:16px" class="muted">
          ${ac.quickPrimosHints.map((h) => `<li>${esc(h)}</li>`).join("")}
        </ul>
      </div>
    </div>

    <div class="card">
      <div class="card-title"><span>Radar upgrade già pronti in borsa</span></div>
      ${
        a.upgrades.length === 0
          ? `<div class="muted">Nessun upgrade evidente trovato tra gli artefatti liberi per i personaggi tracciati.</div>`
          : `<div style="overflow-x:auto">
              <table class="tbl">
                <thead>
                  <tr><th>Personaggio</th><th>Slot</th><th>Attuale</th><th>Candidato in borsa</th><th>Substat</th></tr>
                </thead>
                <tbody>
                  ${a.upgrades
                    .map(
                      (u) => `
                      <tr>
                        <td><strong>${esc(u.charName)}</strong></td>
                        <td>${esc(u.slot)}</td>
                        <td class="muted">${esc(u.current)}</td>
                        <td style="color:var(--pm-green); font-weight:600">${esc(u.candidate)}</td>
                        <td class="muted">${esc(u.substats)}</td>
                      </tr>`
                    )
                    .join("")}
                </tbody>
              </table>
            </div>`
      }
    </div>
  `;
}

function renderOnboardingBanner() {
  const m = state?.meta || {};
  if (m.isDemoMode) {
    return `
      <div class="card" style="border-color: var(--pm-gold); margin-bottom: 12px; display:flex; align-items:center; justify-content:space-between; gap:12px; flex-wrap:wrap">
        <div>
          <strong>Modalità Demo attiva</strong>
          <span class="muted">Stai visualizzando un account fittizio di esempio (UID 000000000).</span>
        </div>
        <div style="display:flex; gap:8px">
          <button class="btn btn-sm" data-action="clear-demo">Rimuovi dati demo</button>
          <button class="btn btn-sm" data-action="toggle-settings">Configura il mio UID</button>
        </div>
      </div>`;
  }
  if (!m.hasAccountData) {
    return `
      <div class="card" style="border-color: var(--pm-accent); margin-bottom: 12px">
        <div class="card-title"><span>Benvenuto su Genshin Board</span></div>
        <div class="muted" style="margin-bottom:10px">
          Nessun dato account trovato in <code>data/</code> o <code>profile/</code>. Inserisci il tuo UID Enka nelle Impostazioni oppure esporta <code>data/good.json</code> con Inventory Kamera. Se vuoi esplorare subito l'interfaccia, carica il profilo demo fittizio.
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap">
          <button class="btn btn-sm" data-action="load-demo">Prova con dati demo</button>
          <button class="btn btn-sm" data-action="toggle-settings">Imposta UID Enka</button>
          <button class="btn btn-sm" data-action="sync-kamera">Cerca scan Kamera</button>
        </div>
      </div>`;
  }
  return "";
}

function render() {
  hidePopover();
  const root = document.getElementById("root");
  if (!state) {
    root.innerHTML = `<div class="loading-box">Connessione al server Genshin Dashboard...</div>`;
    return;
  }
  let body = "";
  if (activeTab === "today") body = renderTodayTab();
  else if (activeTab === "materials") body = renderMaterialsTab();
  else if (activeTab === "characters") body = renderCharactersTab();
  else if (activeTab === "wishes") body = renderWishesTab();
  else if (activeTab === "artifacts") body = renderArtifactsTab();

  root.innerHTML = `
    <div class="app">
      ${renderTopbar()}
      ${renderOnboardingBanner()}
      ${renderTabs()}
      ${body}
    </div>
    ${toastMsg ? `<div class="toast">${esc(toastMsg)}</div>` : ""}
  `;
}

/* Hover / focus tooltip delegation */
document.addEventListener("mouseover", (e) => {
  const skillEl = e.target.closest("[data-tip-skill]");
  if (skillEl) {
    const info = SKILL_META[skillEl.dataset.tipSkill];
    if (info) showPopover(skillEl, info.title, skillEl.dataset.tipSkill, info.desc, info.when);
    return;
  }
  const charEl = e.target.closest("[data-char-title]");
  if (charEl) {
    showPopover(
      charEl,
      charEl.dataset.charTitle,
      charEl.dataset.charBadge || "",
      charEl.dataset.charBody || "",
      charEl.dataset.charHint || ""
    );
    return;
  }
  const wishEl = e.target.closest("[data-wish-title]");
  if (wishEl) {
    showPopover(
      wishEl,
      wishEl.dataset.wishTitle,
      wishEl.dataset.wishBadge || "",
      wishEl.dataset.wishBody || "",
      wishEl.dataset.wishHint || ""
    );
    return;
  }
  hidePopover();
});

document.addEventListener("mouseout", (e) => {
  const from = e.target.closest("[data-tip-skill],[data-wish-title],[data-char-title]");
  if (from && !from.contains(e.relatedTarget)) hidePopover();
});

document.addEventListener("focusin", (e) => {
  const skillEl = e.target.closest("[data-tip-skill]");
  if (skillEl) {
    const info = SKILL_META[skillEl.dataset.tipSkill];
    if (info) showPopover(skillEl, info.title, skillEl.dataset.tipSkill, info.desc, info.when);
  }
});

document.addEventListener("focusout", () => hidePopover());

/* Delegated click handler */
document.addEventListener("click", (e) => {
  const el = e.target.closest("[data-tab],[data-action],[data-day],[data-matfilter],[data-qmove],[data-qtoggle],[data-qedit],[data-qsave],[data-qprog],[data-qprogsave],[data-skill],[data-askchar],[data-guidechar]");
  if (!el) return;

  if (el.dataset.tab) { activeTab = el.dataset.tab; render(); return; }
  if (el.dataset.day !== undefined) { callTool("app_get_state", { dayOfWeek: Number(el.dataset.day) }); return; }
  if (el.dataset.matfilter) { matFilter = el.dataset.matfilter; render(); return; }
  if (el.dataset.action === "sync-kamera") { callTool("app_sync_kamera", {}); return; }
  if (el.dataset.action === "sync-enka") { callTool("app_sync_enka", {}); return; }
  if (el.dataset.action === "sync-wishes") { callTool("app_sync_wishes", { mode: "pc_cache" }); return; }
  if (el.dataset.action === "reload-paimon") { callTool("app_sync_wishes", { mode: "paimon_json" }); return; }
  if (el.dataset.action === "load-demo") { callTool("app_demo_mode", { action: "load" }); return; }
  if (el.dataset.action === "clear-demo") { callTool("app_demo_mode", { action: "clear" }); return; }
  if (el.dataset.action === "toggle-settings") { showSettings = !showSettings; render(); return; }
  if (el.dataset.action === "toggle-mora-edit") {
    editingMora = !editingMora;
    render();
    if (editingMora) {
      const inp = document.getElementById("quick-mora-input");
      if (inp) { inp.focus(); inp.select(); }
    }
    return;
  }
  if (el.dataset.action === "save-mora") {
    const val = Number(document.getElementById("quick-mora-input")?.value || 0);
    editingMora = false;
    callTool("app_quick_override", { action: "set_mora", mora: val });
    return;
  }
  if (el.dataset.action === "save-settings") {
    const uid = document.getElementById("set-uid")?.value || "";
    const primogems = Number(document.getElementById("set-primos")?.value || 0);
    const intertwinedFates = Number(document.getElementById("set-fates")?.value || 0);
    showSettings = false;
    callTool("app_quick_override", { action: "update_settings", uid }).then(() =>
      callTool("app_quick_override", { action: "update_resources", primogems, intertwinedFates })
    );
    return;
  }
  if (el.dataset.action === "clear-overrides") { callTool("app_quick_override", { action: "clear_overrides" }); return; }
  if (el.dataset.qmove) { callTool("app_update_queue", { action: "move", key: el.dataset.key, direction: el.dataset.qmove }); return; }
  if (el.dataset.qtoggle) { callTool("app_update_queue", { action: "toggle", key: el.dataset.qtoggle }); return; }
  if (el.dataset.qedit !== undefined) { editingQueueKey = el.dataset.qedit || null; progressQueueKey = null; render(); return; }
  if (el.dataset.qsave) {
    const key = el.dataset.qsave;
    editingQueueKey = null;
    callTool("app_update_queue", {
      action: "update_target",
      key,
      targetLevel: Number(document.getElementById("ed-lv")?.value || 80),
      targetAscension: Number(document.getElementById("ed-asc")?.value || 6),
      targetTalents: {
        auto: Number(document.getElementById("ed-na")?.value || 1),
        skill: Number(document.getElementById("ed-e")?.value || 8),
        burst: Number(document.getElementById("ed-q")?.value || 8)
      }
    });
    return;
  }
  if (el.dataset.qprog !== undefined) { progressQueueKey = el.dataset.qprog || null; editingQueueKey = null; render(); return; }
  if (el.dataset.qprogsave) {
    const key = el.dataset.qprogsave;
    progressQueueKey = null;
    callTool("app_quick_override", {
      action: "char_progress",
      key,
      level: Number(document.getElementById("pr-lv")?.value || 1),
      ascension: Number(document.getElementById("pr-asc")?.value || 0),
      talent: {
        auto: Number(document.getElementById("pr-na")?.value || 1),
        skill: Number(document.getElementById("pr-e")?.value || 1),
        burst: Number(document.getElementById("pr-q")?.value || 1)
      }
    });
    return;
  }
  if (el.dataset.skill) {
    const info = SKILL_META[el.dataset.skill];
    if (info) launchSkill(info.prompt, el.dataset.skill);
    return;
  }
  if (el.dataset.askchar) {
    launchSkill(
      `Analizza ${el.dataset.askchar} sul mio account (talenti, artefatto più debole e possibili upgrade in borsa) e dimmi cosa fare subito.`,
      `Analisi ${el.dataset.askchar}`
    );
    return;
  }
  if (el.dataset.guidechar) {
    launchSkill(
      `Usa la skill character-guide per aggiornare guida e catalogo materiali/build di ${el.dataset.guidechar}.`,
      `Guida ${el.dataset.guidechar}`
    );
  }
});

document.addEventListener("keydown", (e) => {
  if (e.target?.id === "quick-mora-input") {
    if (e.key === "Enter") {
      const val = Number(e.target.value || 0);
      editingMora = false;
      callTool("app_quick_override", { action: "set_mora", mora: val });
    } else if (e.key === "Escape") {
      editingMora = false;
      render();
    }
  }
});

document.addEventListener("change", (e) => {
  if (e.target.dataset?.action === "toggle-art-mora") {
    callTool("app_quick_override", {
      action: "toggle_artifact_mora",
      includeArtifactMora: e.target.checked
    });
  }
});

app.ontoolresult = (result) => {
  if (result?.structuredContent) {
    state = result.structuredContent;
    if (result.structuredContent.initialTab) activeTab = result.structuredContent.initialTab;
    render();
  }
};

app.onhostcontextchanged = (ctx) => {
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
};

async function init() {
  try {
    await app.connect();
    const ctx = app.getHostContext();
    if (ctx?.theme) applyDocumentTheme(ctx.theme);
    if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
    canMessage = Boolean(app.getHostCapabilities?.()?.message);
    if (!state) {
      await callTool("app_get_state", {});
    } else {
      render();
    }
  } catch (err) {
    document.getElementById("root").innerHTML = `<div class="loading-box">Errore connessione MCP App: ${esc(err.message)}</div>`;
  }
}

init();
