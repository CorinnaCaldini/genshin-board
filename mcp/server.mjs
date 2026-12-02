#!/usr/bin/env node
/**
 * MCP App Server per Genshin Impact Dashboard (stile Paimon.moe)
 * Espone:
 *   - ui://genshin-dashboard/app.html (MCP App self-contained HTML)
 *   - open_dashboard (aux_pane + global entrypoint)
 *   - app_* tools (visibility: ["app"]) per azioni interattive dal pannello
 */
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema
} from "@modelcontextprotocol/sdk/types.js";
import { computeDashboardState, loadAllData, savePlan, ROOT } from "../scripts/lib/planner.mjs";
import { syncKamera } from "../scripts/sync_kamera.mjs";
import { syncEnka } from "../scripts/sync_enka.mjs";
import { importPaimonWishes } from "../scripts/import_paimon_wishes.mjs";
import { loadDemoData, clearDemoData } from "../scripts/demo.mjs";

const execFileAsync = promisify(execFile);
const APP_URI = "ui://genshin-dashboard/app.html";
const HTML_PATH = process.env.GENSHIN_APP_HTML || path.join(ROOT, "mcp", "dist", "dashboard.html");

const server = new Server(
  { name: "genshin-dashboard", version: "1.0.0" },
  { capabilities: { tools: {}, resources: {} } }
);

const TOOLS = [
  {
    name: "open_dashboard",
    title: "Genshin Dashboard",
    description:
      "Apre la dashboard interattiva di Genshin Impact (Oggi, Coda Materiali 3:1, Personaggi/Team, Storico Desideri Paimon.moe, Artefatti/Strongbox e Achievement).",
    inputSchema: {
      type: "object",
      properties: {
        tab: {
          type: "string",
          enum: ["today", "materials", "characters", "wishes", "artifacts"],
          description: "Scheda iniziale da mostrare (default: today)."
        },
        dayOfWeek: {
          type: "number",
          description: "Giorno opzionale 0 (Dom) - 6 (Sab) da simulare."
        },
        includeArtifactMora: {
          type: "boolean",
          description: "Se true include i Mora necessari per portare a +20 gli artefatti equipaggiati."
        }
      }
    },
    _meta: {
      ui: { resourceUri: APP_URI },
      "com.google.antigravity/ui": {
        entrypoints: [
          { type: "aux_pane", title: "Genshin Dashboard" },
          { type: "global", title: "Genshin Dashboard" }
        ]
      }
    }
  },
  {
    name: "app_get_state",
    title: "Refresh dashboard state",
    description: "Ricalcola lo stato della dashboard dai file locali.",
    inputSchema: {
      type: "object",
      properties: {
        dayOfWeek: { type: "number" },
        includeArtifactMora: { type: "boolean" }
      }
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "app_update_queue",
    title: "Update priority queue",
    description: "Riordina priorità, attiva/disattiva o aggiorna i target di un personaggio in coda.",
    inputSchema: {
      type: "object",
      properties: {
        action: { type: "string", enum: ["move", "toggle", "update_target", "add", "remove"] },
        key: { type: "string" },
        direction: { type: "string", enum: ["up", "down"] },
        enabled: { type: "boolean" },
        targetLevel: { type: "number" },
        targetAscension: { type: "number" },
        targetTalents: {
          type: "object",
          properties: { auto: { type: "number" }, skill: { type: "number" }, burst: { type: "number" } }
        },
        notes: { type: "string" }
      },
      required: ["action", "key"]
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "app_quick_override",
    title: "Quick progress or settings update",
    description: "Aggiorna impostazioni (UID, Mora artefatti, Primogemme) o spunta progressi rapidi tra scansioni.",
    inputSchema: {
      type: "object",
      properties: {
        action: {
          type: "string",
          enum: ["toggle_artifact_mora", "update_settings", "update_resources", "set_mora", "char_progress", "clear_overrides"]
        },
        includeArtifactMora: { type: "boolean" },
        uid: { type: "string" },
        kameraExportDir: { type: "string" },
        primogems: { type: "number" },
        intertwinedFates: { type: "number" },
        mora: { type: "number" },
        key: { type: "string" },
        level: { type: "number" },
        ascension: { type: "number" },
        talent: {
          type: "object",
          properties: { auto: { type: "number" }, skill: { type: "number" }, burst: { type: "number" } }
        }
      },
      required: ["action"]
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "app_sync_kamera",
    title: "Sync Inventory Kamera scan",
    description: "Cerca e importa automaticamente la scansione genshinData_GOOD_*.json più recente.",
    inputSchema: { type: "object", properties: {} },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "app_sync_enka",
    title: "Sync Enka.Network showcase",
    description: "Interroga Enka.Network tramite UID per aggiornare i personaggi in vetrina.",
    inputSchema: {
      type: "object",
      properties: { uid: { type: "string" } }
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "app_sync_wishes",
    title: "Sync wishes from PC cache or Paimon.moe",
    description: "Re-importa Paimon.moe JSON o legge nuovi pull dalla cache PC di Genshin Impact.",
    inputSchema: {
      type: "object",
      properties: { mode: { type: "string", enum: ["pc_cache", "paimon_json"] } }
    },
    _meta: { ui: { visibility: ["app"] } }
  },
  {
    name: "app_demo_mode",
    title: "Load or clear fictional demo profile",
    description: "Carica o rimuove il profilo demo fittizio (senza toccare file reali).",
    inputSchema: {
      type: "object",
      properties: { action: { type: "string", enum: ["load", "clear"] } },
      required: ["action"]
    },
    _meta: { ui: { visibility: ["app"] } }
  }
];

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: "Genshin Impact Dashboard",
      description: "Dashboard interattiva stile Paimon.moe per materiali, domini, build e storico desideri.",
      mimeType: "text/html;profile=mcp-app",
      _meta: { ui: { prefersBorder: false } }
    }
  ]
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri !== APP_URI) {
    throw new Error(`Risorsa sconosciuta: ${req.params.uri}`);
  }
  const html = fs.existsSync(HTML_PATH)
    ? fs.readFileSync(HTML_PATH, "utf8")
    : "<html><body><p>Dashboard HTML non ancora compilato. Esegui <code>node mcp/build.mjs</code>.</p></body></html>";
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: "text/html;profile=mcp-app",
        text: html,
        _meta: { ui: { prefersBorder: false } }
      }
    ]
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

function buildSummaryText(state) {
  const active = state.queue.filter((q) => q.enabled).map((q) => `${q.priority}. ${q.name} (${q.completionPct}%)`);
  const doms = state.today.openBookDomains.map((d) => d.domain).join(", ") || "nessun libro mancante";
  return [
    `Genshin Dashboard aperta (${state.today.dayName}).`,
    `Mora: ${state.meta.moraOwned.toLocaleString("it-IT")} | Hero's Wit: ${state.meta.herosWitOwned} | Pull pronti: ${state.wishes.totalPullsReady} (Pity ${state.wishes.banners.character.pity5}/90).`,
    `Coda attiva: ${active.join(" | ")}.`,
    `Domini talenti aperti oggi per la coda: ${doms}.`
  ].join("\n");
}

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;

  if (name === "open_dashboard" || name === "app_get_state") {
    const state = computeDashboardState({
      dayOfWeek: typeof args.dayOfWeek === "number" ? args.dayOfWeek : undefined,
      includeArtifactMora: typeof args.includeArtifactMora === "boolean" ? args.includeArtifactMora : undefined
    });
    const structured = { ...state, initialTab: args.tab || "today" };
    return {
      content: [{ type: "text", text: buildSummaryText(state) }],
      structuredContent: structured
    };
  }

  if (name === "app_update_queue") {
    const { plan } = loadAllData();
    plan.queue = (plan.queue || []).sort((a, b) => (a.priority || 99) - (b.priority || 99));
    const idx = plan.queue.findIndex((q) => q.key === args.key);

    if (args.action === "move" && idx >= 0) {
      const targetIdx = args.direction === "up" ? idx - 1 : idx + 1;
      if (targetIdx >= 0 && targetIdx < plan.queue.length) {
        const [item] = plan.queue.splice(idx, 1);
        plan.queue.splice(targetIdx, 0, item);
        plan.queue.forEach((q, i) => (q.priority = i + 1));
      }
    } else if (args.action === "toggle" && idx >= 0) {
      plan.queue[idx].enabled = typeof args.enabled === "boolean" ? args.enabled : !plan.queue[idx].enabled;
      plan.queue[idx].status = plan.queue[idx].enabled ? "active" : "standby";
    } else if (args.action === "update_target" && idx >= 0) {
      if (typeof args.targetLevel === "number") plan.queue[idx].targetLevel = args.targetLevel;
      if (typeof args.targetAscension === "number") plan.queue[idx].targetAscension = args.targetAscension;
      if (args.targetTalents) {
        plan.queue[idx].targetTalents = {
          ...plan.queue[idx].targetTalents,
          ...args.targetTalents
        };
      }
      if (typeof args.notes === "string") plan.queue[idx].notes = args.notes;
    } else if (args.action === "add" && idx < 0) {
      plan.queue.push({
        key: args.key,
        priority: plan.queue.length + 1,
        enabled: true,
        status: "active",
        targetLevel: args.targetLevel || 80,
        targetAscension: args.targetAscension || 6,
        targetTalents: args.targetTalents || { auto: 1, skill: 8, burst: 8 },
        targetWeapon: null,
        notes: args.notes || ""
      });
    } else if (args.action === "remove" && idx >= 0) {
      plan.queue.splice(idx, 1);
      plan.queue.forEach((q, i) => (q.priority = i + 1));
    }

    savePlan(plan);
    const state = computeDashboardState();
    return {
      content: [{ type: "text", text: `Coda aggiornata (${args.action} su ${args.key}).` }],
      structuredContent: { ...state, toast: `Piano aggiornato per ${args.key}.` }
    };
  }

  if (name === "app_quick_override") {
    const { plan } = loadAllData();
    plan.settings = plan.settings || {};
    plan.resources = plan.resources || {};
    plan.overrides = plan.overrides || { sinceScan: "", characters: {}, materials: {}, notes: [] };
    let toast = "Impostazioni salvate.";

    if (args.action === "toggle_artifact_mora") {
      plan.settings.includeArtifactMora =
        typeof args.includeArtifactMora === "boolean"
          ? args.includeArtifactMora
          : !plan.settings.includeArtifactMora;
      toast = plan.settings.includeArtifactMora
        ? "Mora artefatti +20 inclusi nel totale."
        : "Mora artefatti +20 separati dal totale.";
    } else if (args.action === "update_settings") {
      if (typeof args.uid === "string") plan.settings.uid = args.uid.trim();
      if (typeof args.kameraExportDir === "string") plan.settings.kameraExportDir = args.kameraExportDir.trim();
      toast = "Impostazioni salvate.";
    } else if (args.action === "update_resources") {
      if (typeof args.primogems === "number") plan.resources.primogems = Math.max(0, Math.round(args.primogems));
      if (typeof args.intertwinedFates === "number")
        plan.resources.intertwinedFates = Math.max(0, Math.round(args.intertwinedFates));
      toast = "Risorse pull aggiornate.";
    } else if (args.action === "set_mora") {
      plan.overrides.materials = plan.overrides.materials || {};
      const val = Math.max(0, Math.round(Number(args.mora) || 0));
      plan.overrides.materials.Mora = val;
      toast = `Mora aggiornati a ${val.toLocaleString("it-IT")} (spunta manuale fino al prossimo scan).`;
    } else if (args.action === "char_progress" && args.key) {
      plan.overrides.characters = plan.overrides.characters || {};
      const prev = plan.overrides.characters[args.key] || {};
      plan.overrides.characters[args.key] = {
        ...prev,
        ...(typeof args.level === "number" ? { level: args.level } : {}),
        ...(typeof args.ascension === "number" ? { ascension: args.ascension } : {}),
        ...(args.talent ? { talent: { ...(prev.talent || {}), ...args.talent } } : {}),
        updatedManuallyAt: new Date().toISOString()
      };
      toast = `Progresso rapido salvato per ${args.key} (fino alla prossima scansione Kamera).`;
    } else if (args.action === "clear_overrides") {
      plan.overrides = { sinceScan: plan.overrides.sinceScan || "", characters: {}, materials: {}, notes: [] };
      toast = "Spunte temporanee azzerate.";
    }

    savePlan(plan);
    const state = computeDashboardState();
    return {
      content: [{ type: "text", text: toast }],
      structuredContent: { ...state, toast }
    };
  }

  if (name === "app_sync_kamera") {
    const res = syncKamera();
    const state = computeDashboardState();
    return {
      content: [{ type: "text", text: res.message }],
      structuredContent: { ...state, toast: res.message, syncResult: res }
    };
  }

  if (name === "app_sync_enka") {
    const res = await syncEnka(args.uid);
    const state = computeDashboardState();
    const toast = res.ok ? res.message : `Enka: ${res.error}`;
    return {
      content: [{ type: "text", text: toast }],
      structuredContent: { ...state, toast, syncResult: res }
    };
  }

  if (name === "app_sync_wishes") {
    let toast = "";
    if (args.mode === "paimon_json") {
      try {
        const res = importPaimonWishes();
        toast = `Storico Paimon.moe ricaricato (${res.banners.character.total} pull evento).`;
      } catch (err) {
        toast = err.message;
      }
    } else {
      try {
        const psScript = path.join(ROOT, "scripts", "fetch_genshin_wishes_pc.ps1");
        const { stdout } = await execFileAsync(
          "powershell.exe",
          ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", psScript],
          { timeout: 30000 }
        );
        const parsed = JSON.parse(stdout.trim().split(/\r?\n/).pop() || "{}");
        toast = parsed.ok ? parsed.message : parsed.error || "Impossibile leggere la cache di Genshin.";
      } catch (err) {
        toast = `Lettura cache PC non riuscita: ${err.message}`;
      }
    }
    const state = computeDashboardState();
    return {
      content: [{ type: "text", text: toast }],
      structuredContent: { ...state, toast }
    };
  }

  if (name === "app_demo_mode") {
    const res = args.action === "clear" ? clearDemoData() : loadDemoData();
    const state = computeDashboardState();
    return {
      content: [{ type: "text", text: res.message }],
      structuredContent: { ...state, toast: res.message }
    };
  }

  throw new Error(`Tool sconosciuto: ${name}`);
});

const transport = new StdioServerTransport();
await server.connect(transport);
