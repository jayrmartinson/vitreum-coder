// workshop_bundles.mjs — shareable setup bundles (Dec 5, 2026). Part of the Workshop Lead.
// Settings → General → Export setup… / Import setup…: one small JSON file another install can take in.
//   { format: "vitreum-setup-bundle", version: 1, look, sampling, profiles, activeProfile, presets }
//  - look: theme, customPalette, skin (the pack's folder id only) and visualDiffs
//  - sampling: each llama.cpp preset's sampling (temp, top_p, top_k, min_p, repeat_penalty, presence_penalty), by preset key
//    (the settings keep sampling per preset; there is no backend-wide sampling)
//  - profiles: the Brain Profiles, through sanitizeProfile (they are secret-free by design)
//  - presets: each llama.cpp preset's tuning (ctx, GPUs, KV cache, layers…) with its model and LoRA files as bare file names,
//    and its extra arguments without key/token flags and with any path cut to its file name (or left out when it is a folder)
// Never in a bundle: root, folders, privacy, the lead's port, the workspace or owner's name, the brain's address or key file,
// the llama-server path or arguments, the harness, recall or GPU labels. Labels and names that mention the owner, the
// workspace, the root folder or a private word are replaced; a preset whose files carry one is left out. A last check walks
// the whole bundle and refuses to hand out any absolute path or secret-like key, so a bug here can never leak one.
// Importing goes the other way, and only ever adds or tunes: the same checks refuse a bundle with a secret-like key, a path,
// control characters, a wrong format or version, more than 128 KB, or any setting it may not touch (privacy, folders, root…).
// A preset already here (same key) keeps its own model, LoRA and extra arguments and takes the bundle's tuning; a new one is
// added only when its files are found beside the models the presets here already use (else it is skipped, with a warning
// naming the .gguf it needs). A skin pack that is not installed falls back to none, with a warning.
import { existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { APP_DIR, ConfigError, PRESET_KEYS, SAMPLING_KEYS, buildConfig } from "./workshop_config.mjs";
import { MAX_PROFILES, checkProfiles, isSecretKey, sanitizeProfile } from "./workshop_brain_profiles.mjs";
import { isSkinId, listSkins } from "./workshop_skins.mjs";

const BUNDLE_FORMAT = "vitreum-setup-bundle", BUNDLE_VERSION = 1, BUNDLE_MAX_BYTES = 128 * 1024;
const BUNDLE_FILE = "vitreum-setup-bundle.json";
const BUNDLE_KEYS = ["format", "version", "look", "sampling", "profiles", "activeProfile", "presets"];
const LOOK_KEYS = ["theme", "customPalette", "skin", "visualDiffs"];
// what a bundle may never set (named, so the refusal can say so plainly)
const NEVER = ["root", "folders", "privacy", "leadPort", "backend", "apiKeyFile", "apiKey", "llamaServer", "serverArgs", "server", "modelDir", "harness", "recall",
  "gpuLabels", "workspaceName", "ownerName", "appName", "language", "setupComplete"];
const TUNING = ["label", "gpus", "ctx", "tensorSplit", "kvQuant", "nCpuMoe", "flashAttn", "gpuLayers", "enableThinking", "auto", "minFreeMB"];
const MAX_PRESETS = 20, PRESET_RE = /^[A-Za-z0-9]{1,8}$/;
const CTRL = /[\u0000-\u001f\u007f]/;
// an absolute path anywhere in a text: C:\ or C:/ (not the "p:/" of http://), \\server, ~/ , or a POSIX root folder
const ABS = /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]|\\\\[^\\\s]|(^|[\s"'=(,])~[\\/]|(^|[\s"'=(,])\/(home|users|mnt|root|var|etc|opt|srv|media|tmp|private|volumes|usr)(\/|\b)|^\/[^/]/i;
const looksLikePath = (v) => /^[A-Za-z]:[\\/]/.test(v) || /^[\\/]/.test(v) || /^~[\\/]/.test(v) || /(^|[\\/])\.\.([\\/]|$)/.test(v);
const RELPATH = /^[\w .-]+([\\/][\w .-]+)+[\\/]?$/;                               // a plain relative path like models/x.gguf
const FILENAME = /^[\w.+-]+\.[A-Za-z][A-Za-z0-9]{1,7}$/;                          // x.gguf, mm-proj.f16.gguf, t.jinja (not 0.5)
const BAD_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const clone = (o) => JSON.parse(JSON.stringify(o));
const bad = (why) => { throw new ConfigError(why); };
const fileOf = (s) => String(s || "").trim().replace(/[\\/]+$/, "").split(/[\\/]/).pop();
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// ---------------------------------------------------------------- export ----------------------------------------------------
// the words a bundle must not carry: the owner, the workspace, the root folder's own name, the companions and private words
function personalWords(cfg) {
  const root = String(cfg.root || "").replace(/[\\/]+$/, ""), rootName = root.split(/[\\/]/).pop() || "";
  const pv = cfg.privacy || {};
  const list = [cfg.ownerName, cfg.workspaceName, rootName, ...(pv.companions || []), ...(pv.extraPrivateWords || []), ...(pv.extraPrivateFolderWords || []), ...(pv.customPrivateFolders || [])]
    .map((w) => String(w || "").trim()).filter((w) => w.length >= 2 && !/^vitreum$/i.test(w) && !/^[A-Za-z]:$/.test(w));
  return [...new Set(list.map((w) => w.toLowerCase()))].map((w) => new RegExp(`(^|[^\\p{L}\\p{N}])${escRe(w)}($|[^\\p{L}\\p{N}])`, "iu"));
}
const hasWord = (s, words) => words.some((re) => re.test(String(s)));
// a label or a name: kept unless it holds a path or a personal word (then the plain fallback goes out instead)
const cleanText = (s, fallback, words) => (typeof s === "string" && !ABS.test(s) && !CTRL.test(s) && !hasWord(s, words) ? s : fallback);
// a preset's extra arguments, made portable: key/token flags go with their value; a path becomes its file name, or goes
// (with its flag) when it names a folder
function portableArgs(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const tok = String(args[i]);
    if (/^--?[A-Za-z]/.test(tok)) {
      const [flag, val] = tok.split(/=(.*)/s);
      if (isSecretKey(flag.replace(/^-+/, ""))) { if (val === undefined && i + 1 < args.length && !/^--?[A-Za-z]/.test(String(args[i + 1]))) i++; continue; }
      if (val !== undefined && (looksLikePath(val) || RELPATH.test(val))) { const f = fileOf(val); if (FILENAME.test(f)) out.push(`${flag}=${f}`); continue; }
      out.push(tok); continue;
    }
    if (looksLikePath(tok) || RELPATH.test(tok) || ABS.test(tok)) {
      const f = fileOf(tok);
      if (FILENAME.test(f)) out.push(f); else if (out.length && /^--?[A-Za-z]/.test(out[out.length - 1])) out.pop();
      continue;
    }
    out.push(tok);
  }
  return out;
}
// the last wall: no secret-like key and no absolute path anywhere, no personal word in what a person wrote
function assertPortable(v, words, where = "bundle") {
  if (typeof v === "string") {
    if (ABS.test(v) || CTRL.test(v)) throw new Error(`setup bundle: ${where} would carry a path (refused)`);
    if (where !== "bundle.format" && hasWord(v, words)) throw new Error(`setup bundle: ${where} would carry a personal word (refused)`);
    return;
  }
  if (Array.isArray(v)) { v.forEach((x, i) => assertPortable(x, words, `${where}[${i}]`)); return; }
  if (isObj(v)) for (const [k, x] of Object.entries(v)) {
    if (isSecretKey(k) || BAD_KEYS.has(k) || (where === "bundle" && NEVER.includes(k))) throw new Error(`setup bundle: ${where}.${k} may never be exported (refused)`);
    assertPortable(x, words, `${where}.${k}`);
  }
}
// the live settings -> the bundle. notes (optional) collects what was left out, in plain words.
function exportBundle(cfg, notes = []) {
  const words = personalWords(cfg), presets = [], sampling = {};
  for (const p of (cfg.backend && cfg.backend.presets) || []) {
    const out = { key: p.key, label: cleanText(p.label, `Preset ${p.key}`, words), model: fileOf(p.model),
      loras: (p.loras || []).map((l) => ({ path: fileOf(l.path), scale: l.scale, enabled: l.enabled })).filter((l) => l.path) };
    for (const k of TUNING.slice(1)) if (p[k] !== undefined) out[k] = clone(p[k]);
    out.extraArgs = portableArgs(p.extraArgs || []);
    const s = Object.fromEntries(Object.entries(p.sampling || {}).filter(([k, x]) => SAMPLING_KEYS.includes(k) && typeof x === "number"));
    try { assertPortable(out, words, "preset"); } catch { notes.push(`Preset ${p.key} was left out: its file names mention a private or personal word.`); continue; }
    presets.push(out);
    if (Object.keys(s).length) sampling[p.key] = s;
  }
  const profiles = [];
  for (const raw of cfg.profiles || []) {
    let pr; try { pr = sanitizeProfile(raw).profile; } catch { continue; }
    pr.name = cleanText(pr.name, pr.id, words); pr.group = cleanText(pr.group, "", words);
    try { assertPortable(pr, words, "profile"); } catch { notes.push(`Profile ${pr.id} was left out: it mentions a private or personal word or a path.`); continue; }
    profiles.push(pr);
  }
  const look = { theme: cfg.theme, customPalette: { ...(cfg.customPalette || {}) }, skin: cfg.skin || "", visualDiffs: cfg.visualDiffs !== false };
  const bundle = { format: BUNDLE_FORMAT, version: BUNDLE_VERSION, look, sampling, profiles, activeProfile: profiles.some((p) => p.id === cfg.activeProfile) ? cfg.activeProfile : "", presets };
  assertPortable(bundle, words);
  return bundle;
}

// ---------------------------------------------------------------- import ----------------------------------------------------
// every key and every text in the bundle, before anything else: no secret-like key, no path, no control characters
function scan(v, where, depth = 0) {
  if (depth > 8) bad(`${where} nests too deep`);
  if (typeof v === "string") {
    if (CTRL.test(v)) bad(`${where} has control characters`);
    if (ABS.test(v) || looksLikePath(v)) bad(`${where} holds a folder path; a setup bundle never carries paths (only file names)`);
    return;
  }
  if (Array.isArray(v)) { v.forEach((x, i) => scan(x, `${where}[${i}]`, depth + 1)); return; }
  if (isObj(v)) for (const [k, x] of Object.entries(v)) {
    if (BAD_KEYS.has(k)) bad(`${where}: "${k}" is not a setting`);
    if (isSecretKey(k)) bad(`${where}.${k}: a setup bundle never carries API keys, key files, tokens or passwords`);
    if (CTRL.test(k)) bad(`${where} has a key with control characters`);
    scan(x, `${where}.${k}`, depth + 1);
  }
}
const checked = (raw, where, appDir) => { try { return buildConfig(raw, appDir); } catch (e) { bad(`${where}: ${e.message}`); } };
// where models live here: the folders the presets' model and LoRA files are in, and the folders above those
function modelDirs(cfg) {
  const dirs = [], add = (d) => { if (d && !dirs.some((x) => x.toLowerCase() === d.toLowerCase())) dirs.push(d); };
  if (typeof cfg.backend?.modelDir === "string" && cfg.backend.modelDir) add(cfg.backend.modelDir);
  for (const p of cfg.backend?.presets || []) for (const f of [p.model, ...(p.loras || []).map((l) => l.path)]) {
    if (typeof f !== "string" || !/^([A-Za-z]:[\\/]|\/)/.test(f)) continue;
    const d = path.dirname(f); add(d); add(path.dirname(d));
  }
  return dirs.slice(0, 16);
}
// a bare file name -> its full path in one of those folders (or one folder down), or ""
function locate(name, dirs) {
  if (!name || !FILENAME.test(name)) return "";
  for (const d of dirs) {
    const here = [d];
    try { for (const e of readdirSync(d, { withFileTypes: true }).slice(0, 400)) if (e.isDirectory()) here.push(path.join(d, e.name)); } catch { continue; }
    for (const h of here) { const f = path.join(h, name); try { if (existsSync(f) && statSync(f).isFile()) return f; } catch {} }
  }
  return "";
}
// the file an extra argument names: "mm.gguf" or the value of "--mmproj=mm.gguf" ("" for anything else)
const argFile = (a) => { const m = /^--?[A-Za-z][\w-]*=(.+)$/.exec(a), f = m ? m[1] : /^--?[A-Za-z]/.test(a) ? "" : a; return f && FILENAME.test(f) ? f : ""; };
const findPreset = (list, key) => list.find((p) => p.key.toUpperCase() === String(key).toUpperCase()) || null;

// the bundle (text or object) + the live settings -> { patch, summary, warnings }; ConfigError (plain words) when refused
function parseAndPlanImport(rawBundle, currentCfg, { appDir = APP_DIR } = {}) {
  let b = rawBundle;
  if (typeof b === "string") {
    if (Buffer.byteLength(b, "utf8") > BUNDLE_MAX_BYTES) bad("The setup bundle is bigger than 128 KB.");
    try { b = JSON.parse(b.replace(/^\uFEFF/, "")); } catch { bad("The setup bundle is not valid JSON."); }
  }
  if (!isObj(b)) bad("A setup bundle must be one { … } object.");
  if (Buffer.byteLength(JSON.stringify(b), "utf8") > BUNDLE_MAX_BYTES) bad("The setup bundle is bigger than 128 KB.");
  if (b.format !== BUNDLE_FORMAT) bad(`This is not a Vitreum setup bundle (format must be "${BUNDLE_FORMAT}").`);
  if (b.version !== BUNDLE_VERSION) bad(`This setup bundle is version ${JSON.stringify(b.version)}; this Workshop reads version ${BUNDLE_VERSION}.`);
  const never = Object.keys(b).filter((k) => NEVER.includes(k));
  if (never.length) bad(`A setup bundle can't change ${never.join(", ")}: privacy, folders, paths, ports and keys only change on this PC.`);
  const unknown = Object.keys(b).filter((k) => !BUNDLE_KEYS.includes(k));
  if (unknown.length) bad(`The setup bundle has settings this Workshop doesn't know: ${unknown.join(", ")}.`);
  scan(b, "bundle");

  const patch = {}, warnings = [], cur = currentCfg || {};
  const summary = { look: [], sampling: [], profilesAdded: [], profilesUpdated: [], presetsUpdated: [], presetsAdded: [], presetsSkipped: [] };
  // ---- look ----
  if (b.look !== undefined) {
    if (!isObj(b.look)) bad("look must be a set of settings.");
    const odd = Object.keys(b.look).filter((k) => !LOOK_KEYS.includes(k));
    if (odd.length) bad(`look: unknown setting ${odd.join(", ")} (known: ${LOOK_KEYS.join(", ")}).`);
    const part = Object.fromEntries(["theme", "customPalette", "visualDiffs"].filter((k) => b.look[k] !== undefined).map((k) => [k, b.look[k]]));
    const c = checked(part, "look", appDir);
    for (const k of Object.keys(part)) patch[k] = clone(c[k]);
    if (b.look.skin !== undefined) {
      const s = b.look.skin;
      if (s !== "" && !isSkinId(s)) bad(`look.skin must be a skin pack's folder name (got ${JSON.stringify(s)}).`);
      if (s && !listSkins(appDir).some((x) => x.id === s)) { patch.skin = ""; warnings.push(`The skin pack "${s}" is not installed here, so the built-in look is used. Drop its folder into skins\\ and pick it in Settings.`); }
      else patch.skin = s;
    }
    for (const k of LOOK_KEYS) if (patch[k] !== undefined && JSON.stringify(patch[k]) !== JSON.stringify(cur[k] ?? (k === "skin" ? "" : undefined))) summary.look.push(k);
  }
  // ---- presets: tune the ones here, add new ones only when their files are found ----
  const presets = clone((cur.backend && cur.backend.presets) || []);
  let touchedPresets = false;
  if (b.presets !== undefined) {
    if (!Array.isArray(b.presets) || b.presets.length > 64) bad("presets must be a list of at most 64 presets.");
    const dirs = modelDirs(cur), seen = new Set();
    b.presets.forEach((p, i) => {
      const w = `presets[${i}]`;
      if (!isObj(p)) bad(`${w} must be a set of settings.`);
      const odd = Object.keys(p).filter((k) => !PRESET_KEYS.includes(k));
      if (odd.length) bad(`${w}: unknown setting ${odd.join(", ")}.`);
      if (typeof p.key !== "string" || !PRESET_RE.test(p.key)) bad(`${w}.key must be a short key like Q4 or 0.`);
      if (seen.has(p.key.toUpperCase())) bad(`${w}: two presets have the key "${p.key}".`);
      seen.add(p.key.toUpperCase());
      for (const f of [p.model, ...(Array.isArray(p.loras) ? p.loras.map((l) => (isObj(l) ? l.path : l)) : [])]) if (f !== undefined && f !== "" && (typeof f !== "string" || /[\\/]/.test(f))) bad(`${w}: model and LoRA files must be bare file names like model.gguf.`);
      const c = checked({ backend: { presets: [{ ...p, model: p.model || "x.gguf" }] } }, `preset ${p.key}`, appDir).backend.presets[0];
      const mine = findPreset(presets, p.key);
      touchedPresets = true;
      if (mine) {
        for (const k of TUNING) if (p[k] !== undefined) mine[k] = clone(c[k]);
        if (p.sampling !== undefined) mine.sampling = clone(c.sampling);
        summary.presetsUpdated.push(mine.key);
        if (p.model && fileOf(mine.model).toLowerCase() !== p.model.toLowerCase()) warnings.push(`Preset ${mine.key} kept your own model file (${fileOf(mine.model) || "none"}); the bundle's preset uses ${p.model}. Only its tuning was taken.`);
        return;
      }
      const need = [p.model || "", ...c.loras.map((l) => l.path), ...c.extraArgs.map(argFile).filter(Boolean)];
      const found = need.map((n) => (n ? locate(n, dirs) : ""));
      const missing = need.filter((n, j) => !found[j]);
      if (!p.model || missing.length) {
        const what = !p.model ? "(no model file named)" : missing.join(", ");
        summary.presetsSkipped.push({ key: p.key, needs: what });
        warnings.push(`Preset ${p.key} (${c.label || p.model || "no label"}) was not added: ${what} was not found beside the models your presets here use. Put the file there, then import again.`);
        return;
      }
      if (presets.length >= MAX_PRESETS) { summary.presetsSkipped.push({ key: p.key, needs: "room (20 presets at most)" }); warnings.push(`Preset ${p.key} was not added: there are already ${MAX_PRESETS} presets.`); return; }
      let j = 0; const at = () => found[j++];
      const model = at(), loras = c.loras.map((l) => ({ ...l, path: at() }));
      const extraArgs = c.extraArgs.map((a) => { const f = argFile(a); if (!f) return a; const full = at(); return a === f ? full : a.slice(0, a.length - f.length) + full; });
      presets.push({ ...clone(c), model, loras, extraArgs });
      summary.presetsAdded.push(p.key);
    });
  }
  // ---- sampling, by preset key ----
  if (b.sampling !== undefined) {
    if (!isObj(b.sampling)) bad("sampling must be a set of \"<preset key>\": { … } pairs.");
    for (const [key, s] of Object.entries(b.sampling)) {
      if (!PRESET_RE.test(key)) bad(`sampling: "${key}" is not a preset key.`);
      const c = checked({ backend: { presets: [{ key, model: "x.gguf", sampling: s }] } }, `sampling for ${key}`, appDir).backend.presets[0];
      const target = findPreset(presets, key);
      if (!target) { warnings.push(`The sampling for preset ${key} was left out: there is no preset ${key} here.`); continue; }
      target.sampling = clone(c.sampling); touchedPresets = true; summary.sampling.push(target.key);
    }
  }
  if (touchedPresets) patch.backend = { presets };
  // ---- Brain Profiles: same id -> replaced, new -> added ----
  let profiles = clone(cur.profiles || []);
  if (b.profiles !== undefined) {
    let list; try { list = checkProfiles(b.profiles, "profiles"); } catch (e) { bad(e.message); }
    for (const p of list) {
      const at = profiles.findIndex((x) => x.id === p.id);
      if (at >= 0) { profiles[at] = p; summary.profilesUpdated.push(p.id); }
      else if (profiles.length < MAX_PROFILES) { profiles.push(p); summary.profilesAdded.push(p.id); }
      else warnings.push(`Profile ${p.id} was not added: there are already ${MAX_PROFILES} profiles.`);
      if (p.backend === "llamacpp" && p.preset && !findPreset(presets, p.preset)) warnings.push(`Profile ${p.id} uses preset ${p.preset}, which is not on this PC yet.`);
    }
    patch.profiles = profiles;
  }
  if (b.activeProfile !== undefined && b.activeProfile !== "") {
    if (typeof b.activeProfile === "string" && profiles.some((p) => p.id === b.activeProfile)) patch.activeProfile = b.activeProfile;
    else warnings.push(`The bundle's active profile ${JSON.stringify(b.activeProfile)} is not one of the profiles here, so the active profile was left as it is.`);
  }
  // the whole change, checked once more the way the settings file is (so the save can't fail on it)
  checked({ ...Object.fromEntries(["theme", "customPalette", "visualDiffs", "skin", "profiles", "activeProfile"].filter((k) => patch[k] !== undefined).map((k) => [k, patch[k]])),
    ...(patch.backend ? { backend: { presets: patch.backend.presets } } : {}) }, "the imported settings", appDir);
  return { patch, summary, warnings };
}

export { BUNDLE_FILE, BUNDLE_FORMAT, BUNDLE_MAX_BYTES, BUNDLE_VERSION, exportBundle, modelDirs, parseAndPlanImport, portableArgs };
