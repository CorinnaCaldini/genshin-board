#!/usr/bin/env node
/**
 * Controllo automatico anti-leak prima di commit o pubblicazione su GitHub.
 * Legge dinamicamente eventuali UID e username locali a runtime (senza salvarli nel codice)
 * e verifica che nessun file personale o percorso macchina sia tracciato o pronto per il commit.
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(
  path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")),
  ".."
);

const FORBIDDEN_PATH_PATTERNS = [
  /^data\/(?!catalog\.json$|README\.md$).+/i,
  /^profile\/(?!\.gitkeep$).+/i,
  /^cache\/guides\/(?!README\.md$).+/i,
  /^\.agents\/rules\/local\.md$/i,
  /^\.env(\..+)?$/i,
  /^local\.config\.json$/i,
  /(^|\/)node_modules\//i,
  /^mcp\/assets\/icons\//i,
  /^mcp\/dist\//i
];

function getLocalSensitiveTokens() {
  const tokens = [];
  try {
    const planPath = path.join(ROOT, "profile", "plan.json");
    if (fs.existsSync(planPath)) {
      const plan = JSON.parse(fs.readFileSync(planPath, "utf8"));
      const uid = String(plan?.settings?.uid || "").trim();
      if (uid && uid !== "000000000" && /^\d{6,}$/.test(uid)) {
        tokens.push({ label: "UID personale locale", value: uid });
      }
    }
  } catch {
    // ignore malformed local file
  }
  try {
    const username = os.userInfo().username;
    if (username && username.length >= 3) {
      tokens.push({ label: "Percorso utente locale (Windows)", value: `Users\\${username}` });
      tokens.push({ label: "Percorso utente locale (slash)", value: `Users/${username}` });
    }
  } catch {
    // ignore
  }
  return tokens;
}

function listCandidateFiles() {
  const isGitRepo = fs.existsSync(path.join(ROOT, ".git"));
  if (isGitRepo) {
    const out = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard"],
      { cwd: ROOT, encoding: "utf8" }
    );
    return out
      .split(/\r?\n/)
      .map((f) => f.trim().replace(/\\/g, "/"))
      .filter(Boolean);
  }
  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === ".git" || entry.name === "node_modules") continue;
      const full = path.join(dir, entry.name);
      const rel = path.relative(ROOT, full).replace(/\\/g, "/");
      if (entry.isDirectory()) walk(full);
      else files.push(rel);
    }
  };
  walk(ROOT);
  return files;
}

const GENERIC_CONTENT_RULES = [
  { label: "Percorso assoluto Windows C:\\Users\\", regex: /[A-Za-z]:\\Users\\[^\\\s"']+/g },
  { label: "Percorso assoluto Windows C:/Users/", regex: /[A-Za-z]:\/Users\/[^/\s"']+/g },
  { label: "Percorso assoluto macOS /Users/", regex: /\/Users\/[A-Za-z0-9._-]+\//g },
  { label: "Nota personale account", regex: /sull['’]account/gi },
  {
    label: "Email personale (non noreply GitHub)",
    regex: /[A-Za-z0-9._%+-]+@(?!users\.noreply\.github\.com|example\.com|localhost)[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g
  }
];

const TEXT_EXTENSIONS = new Set([
  ".md", ".json", ".mjs", ".js", ".ts", ".css", ".html", ".ps1", ".sh", ".svg", ".txt", ".yml", ".yaml", ""
]);

export function runPrivacyCheck() {
  const files = listCandidateFiles();
  const sensitiveTokens = getLocalSensitiveTokens();
  const issues = [];

  for (const rel of files) {
    for (const pat of FORBIDDEN_PATH_PATTERNS) {
      if (pat.test(rel)) {
        issues.push({ file: rel, reason: `File escluso dalla pubblicazione (${pat})` });
        break;
      }
    }

    const full = path.join(ROOT, rel);
    if (!fs.existsSync(full) || fs.statSync(full).isDirectory()) continue;
    const ext = path.extname(rel).toLowerCase();
    if (!TEXT_EXTENSIONS.has(ext) && path.basename(rel) !== "LICENSE" && path.basename(rel) !== ".gitignore") {
      continue;
    }

    // Skip inspecting this checker script against its own regex strings
    if (rel === "scripts/check_privacy.mjs") continue;

    const text = fs.readFileSync(full, "utf8");

    for (const tok of sensitiveTokens) {
      if (text.toLowerCase().includes(tok.value.toLowerCase())) {
        issues.push({ file: rel, reason: `Trovato riferimento sensibile: ${tok.label}` });
      }
    }

    // Skip generic email check inside official GPL-3.0 LICENSE text
    for (const rule of GENERIC_CONTENT_RULES) {
      if (rel === "LICENSE" && rule.label.startsWith("Email")) continue;
      if (rule.regex.test(text)) {
        rule.regex.lastIndex = 0;
        issues.push({ file: rel, reason: `Pattern sensibile rilevato: ${rule.label}` });
      }
    }
  }

  return { ok: issues.length === 0, checkedFiles: files.length, files, issues };
}

const isCli =
  process.argv[1] &&
  path.resolve(process.argv[1]) ===
    path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));

if (isCli) {
  const res = runPrivacyCheck();
  if (res.ok) {
    console.log(`OK: controllo anti-leak superato su ${res.checkedFiles} file pubblicabili.`);
    if (process.argv.includes("--list")) {
      for (const f of res.files) console.log(`  + ${f}`);
    }
    process.exit(0);
  } else {
    console.error(`BLOCCATO: rilevate ${res.issues.length} possibili esposizioni di dati privati:`);
    for (const iss of res.issues) {
      console.error(`  - ${iss.file}: ${iss.reason}`);
    }
    process.exit(1);
  }
}
