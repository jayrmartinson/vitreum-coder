// workshop_config_store.mjs — changing the settings from the page (PUT /api/config) and showing them (GET /api/config).
// Part of the Workshop Lead (Day 2, Nov 20, 2026).
//  - A change is a patch: the sections it names are merged into what the file holds now (lists are replaced whole), then
//    the whole result goes through buildConfig() — an unknown key or a wrong value is refused, nothing is written.
//  - The Demo's privacy can only grow from here: no companion, private word, private-folder word or no-write folder
//    already in the file can be removed through the page (only by editing the file by hand). The rules written in the
//    code (the Workshop's own files, Sessions, the Archive, journal/diary/dreams/vault/secrets…) are not settings at all.
//  - Before writing, the old file is copied to workshop_config.bak.json; the new one is written to .tmp and renamed.
//  - The page's look, words and brain follow at once (setLive); folders, privacy and the lead's port wait for a restart,
//    and the answer says which.
//  - What goes back to the page never holds an API key: only where its file is and whether it has one.
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { APP_DIR, BASE_PRIVATE_FILE, BASE_PRIVATE_FOLDER, CONFIG, CONFIG_FILE, ConfigError, DEFAULT_WRITE_EXT, buildConfig, setLive } from "./workshop_config.mjs";
import { keySet } from "./workshop_backends.mjs";
import { sanitizeProfile } from "./workshop_brain_profiles.mjs";

const SECTIONS = ["folders", "privacy", "backend", "harness", "recall", "gpuLabels"];
const LOCKED = [["privacy", "companions"], ["privacy", "extraPrivateWords"], ["privacy", "extraPrivateFolderWords"], ["folders", "noWrite"]];
const RESTART = ["root", "leadPort", "folders", "privacy", "backend.apiKeyFile"];
const backupOf = (file) => file.replace(/\.json$/i, "") + ".bak.json";
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);

function readRaw(file = CONFIG_FILE) {
  if (!existsSync(file)) return {};
  return JSON.parse(readFileSync(file, "utf8").replace(/^﻿/, ""));
}
function merge(raw, patch) {
  if (!isObj(patch)) throw new ConfigError("a change must be one { … } object");
  const out = { ...raw };
  for (const [k, v] of Object.entries(patch)) out[k] = SECTIONS.includes(k) && isObj(v) && isObj(raw[k]) ? { ...raw[k], ...v } : v;
  return out;
}
// what the change would take away from the Demo's privacy (never allowed here)
function weakening(before, after) {
  const out = [];
  for (const [sec, key] of LOCKED) {
    const gone = before[sec][key].filter((x) => !after[sec][key].map((y) => y.toLowerCase()).includes(x.toLowerCase()));
    if (gone.length) out.push(`${sec}.${key}: ${gone.join(", ")}`);
  }
  return out;
}
function changedPaths(a, b) {
  const out = [];
  for (const k of RESTART) {
    const get = (o) => k.split(".").reduce((x, y) => (x == null ? x : x[y]), o);
    if (JSON.stringify(get(a)) !== JSON.stringify(get(b))) out.push(k);
  }
  return out;
}
// patch -> written file. Throws ConfigError (nothing written) when the change is wrong or would weaken the privacy.
function saveConfig(patch, { file = CONFIG_FILE, appDir = APP_DIR, apply = true, running = null, allowWeaken = false } = {}) {
  let raw;
  try { raw = readRaw(file); } catch (e) { throw new ConfigError(`the settings file can't be read (${e.message}); fix it by hand first`); }
  const next = merge(raw, patch), cfg = buildConfig(next, appDir);
  const had = existsSync(file);
  if (had && !allowWeaken) {
    let before = null; try { before = buildConfig(raw, appDir); } catch {}
    const weak = before ? weakening(before, cfg) : [];
    if (weak.length) throw new ConfigError(`privacy can't be removed from the page (${weak.join("; ")}). Remove it by hand in workshop_config.json if you really mean it.`);
  }
  if (next.customPalette !== undefined) next.customPalette = cfg.customPalette;   // Pass 5A: written as checked (six lower-case #rrggbb)
  if (next.skin !== undefined) next.skin = cfg.skin;                             // skin packs (Dec 5, 2026): written as checked
  if (next.visualDiffs !== undefined) next.visualDiffs = cfg.visualDiffs;       // visual diff cards (Pass B): a checked true/false
  const text = JSON.stringify(next, null, 2) + "\n";
  if (had) copyFileSync(file, backupOf(file));
  const tmp = file + ".tmp";
  writeFileSync(tmp, text, "utf8");
  renameSync(tmp, file);
  const restart = changedPaths(running || CONFIG, cfg);              // against what the Lead started with (the fence and port are fixed then)
  if (apply) setLive(cfg);
  return { config: cfg, restart, created: !had };
}
// the settings as the page may see them: everything but key material
function sanitized(cfg) {
  const c = JSON.parse(JSON.stringify(cfg));
  c.backend.apiKeySet = keySet(cfg.backend);
  // Brain Profiles are checked secret-free when the file is read; passed through the sanitizer again here all the same
  c.profiles = (cfg.profiles || []).flatMap((p) => { try { return [sanitizeProfile(p).profile]; } catch { return []; } });
  c.activeProfile = typeof cfg.activeProfile === "string" ? cfg.activeProfile : "";
  c.skin = typeof cfg.skin === "string" ? cfg.skin : "";                         // the skin pack's folder id ("" = none)
  c.visualDiffs = cfg.visualDiffs !== false;                                     // visual diff cards (Pass B, Dec 5, 2026); on unless set off
  return c;
}
// for Settings → Safety: what the code always protects (not changeable anywhere)
function codeProtections(cfg) {
  const app = cfg.folders.app;
  return {
    files: [`${app}\\workshop_*.mjs`, `${app}\\launch_workshop_brain.cjs`, `${app}\\AGENTS.md`, `${app}\\workshop_config.json`, `${app}\\prompt_cards.json`, `${app}\\locales\\`, `${app}\\skills\\`],
    folders: [`${app}\\Sessions\\ (never opened by a tool)`, `${app}\\Shelf\\ and ${app}\\Index\\ (written by the shelf builder only)`, `${cfg.folders.archive}\\ (written by the automatic backups only)`],
    words: { folders: BASE_PRIVATE_FOLDER, files: BASE_PRIVATE_FILE },
    defaults: { writeExt: DEFAULT_WRITE_EXT, noWrite: [`${cfg.folders.code}\\node_modules`] },
    note: "There is no delete tool.",
  };
}

export { LOCKED, backupOf, codeProtections, merge, readRaw, sanitized, saveConfig, weakening };
