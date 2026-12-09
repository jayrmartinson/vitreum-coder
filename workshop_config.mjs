// workshop_config.mjs — the Lead's settings: clean public defaults, overlaid by workshop_config.json beside this file.
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (Nov 20, 2026).
//
// - No file: the public defaults below (no names, no companions, the root is the folder that holds this app's folder).
// - A file that is not valid JSON, or has an unknown key or a wrong value: the Lead refuses to start and says why
//   (a typo must never quietly drop a privacy rule).
// - Read once at start and frozen; the Coder's tools can read workshop_config.json but never write it (the fence).
// - Day 2: the Settings screen and the setup wizard change the file through workshop_config_store.mjs (PUT /api/config):
//   the same checks, a backup, and never a removal from the Demo's privacy lists. The page's words, look and brain
//   follow at once (live()); folders and privacy are read at start only (FENCE), so those changes wait for a restart.
// - The self-test (--self-test) never reads the file: it always runs on the fixed Demo profile in
//   workshop_selftest_profile.mjs, so every fence check stays anchored to the Demo profile; one check compares that profile
//   with the real file, if there is one.
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAL } from "./workshop_palette.mjs";
import { PROFILE_BACKENDS, checkActiveProfile, checkProfiles } from "./workshop_brain_profiles.mjs";
import { isSkinId } from "./workshop_skins.mjs";

const W = path.win32;
const APP_DIR = path.dirname(fileURLToPath(import.meta.url));     // this app's own folder, as the computer spells it
const CONFIG_FILE = path.join(APP_DIR, "workshop_config.json");
const SELF_TEST = process.argv.includes("--self-test");
const THEMES = ["lab", "clean-dark", "clean-light", "terminal", "custom"];   // "custom": the six colours in customPalette (Pass 5A)
const BACKENDS = ["llamacpp", "ollama", "lmstudio", "openai-compat"];
const HARNESSES = ["builtin", "opencode", "pi", "codex"];   // "codex": Codex CLI (Dec 5, 2026)
const KV_QUANTS = ["", "f32", "f16", "bf16", "q8_0", "q5_1", "q5_0", "q4_1", "q4_0", "iq4_nl"];
// where each kind of brain answers when nothing else is set
const DEFAULT_URLS = Object.freeze({ llamacpp: "http://127.0.0.1:28505", ollama: "http://127.0.0.1:11434/v1", lmstudio: "http://127.0.0.1:1234/v1", "openai-compat": "" });
const SAMPLING_KEYS = ["temp", "top_p", "top_k", "min_p", "repeat_penalty", "presence_penalty"];

class ConfigError extends Error {}
const bad = (why) => { throw new ConfigError(why); };

// the public defaults: no person's name, no companion, no drive letter
function publicDefaults(appDir = APP_DIR) {
  const app = W.basename(appDir.replace(/\//g, "\\")) || "Workshop";
  return {
    appName: "Vitreum",
    setupComplete: false,                         // false (or no settings file): the setup wizard opens first (Day 3A)
    workspaceName: "My Workspace",
    ownerName: "",
    language: "en",
    theme: "lab",
    customPalette: { ...PAL.PRESETS["clean-dark"] },   // the "Custom" look's six colours (strict #RRGGBB; workshop_palette.mjs)
    visualDiffs: true,                            // a Coder edit's diff as a card with line numbers and +/- counts (false: the plain text)
    skin: "",                                     // a drop-in skin pack: <app>\skins\<id> ("" = none; workshop_skins.mjs, Dec 5, 2026)
    root: "",                                     // "" = the folder that holds this app's folder
    leadPort: 28506,
    folders: {
      app,                                        // this app's folder, inside the root
      code: "Program",                            // the code the Coder works on (its tests in <code>\tests)
      archive: "Archive",                         // automatic backups go here; tools never write into it
      allowed: ["Program", app, "Archive"],       // folders under the root the Coder's tools may open
      rootMarkdown: true,                         // the .md files right in the root (notes, logbook)
      notes: [app],                               // folders whose file names may mention dreams (design notes)
      noWrite: ["Program\\node_modules"],         // folders under the root that are never edited
      extraRoots: [],                             // other folders (full paths) the Coder may open
      protect: [],                                // more paths under the root the Coder may never write (Settings → Safety)
      writeExt: [...DEFAULT_WRITE_EXT],           // file extensions the Built-In Coder may write
    },
    privacy: { basePrivate: true, companions: [], extraPrivateWords: [], extraPrivateFolderWords: [], customPrivateFolders: [] },
    gpuLabels: {},
    // the brain: llama.cpp started here from a preset, or Ollama, LM Studio or any OpenAI-style server that is already running
    backend: { type: "llamacpp", baseUrl: DEFAULT_URLS.llamacpp, apiKeyFile: "", model: "", ctx: 0, llamaServer: "", serverArgs: [], preset: "", presets: [] },
    harness: { type: "builtin", externalCmd: "", externalUrl: "" },
    recall: { enabled: true },
    // Brain Profiles (Dec 5, 2026; workshop_brain_profiles.mjs): named, secret-free brain setups the LCD switches between.
    // None saved: the llama.cpp presets are offered as read-only profiles ("preset:<key>")
    profiles: [],
    activeProfile: "",
  };
}

// ---- checking ----
const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
const keysOnly = (o, allowed, where) => { for (const k of Object.keys(o)) if (!allowed.includes(k)) bad(`${where}: unknown setting "${k}" (known: ${allowed.join(", ")})`); };
const str = (v, where, max = 200) => { if (typeof v !== "string") bad(`${where} must be text`); if (v.length > max) bad(`${where} is longer than ${max} characters`); if (/[\u0000-\u001f\u007f]/.test(v)) bad(`${where} has control characters`); return v; };
const name = (v, where) => { str(v, where, 80); if (!v.trim() || /[\\/:*?"<>|]/.test(v) || v === "." || v === ".." || /[ .]$/.test(v)) bad(`${where} must be one plain folder name (got "${v}")`); return v; };
const relPath = (v, where) => { str(v, where, 200); const parts = v.split(/[\\/]/); if (!v.trim() || parts.some((p) => !p || p === "." || p === ".." || /[:*?"<>|]/.test(p))) bad(`${where} must be a path inside the root, like Program\\node_modules (got "${v}")`); return parts.join("\\"); };
const absWin = (v, where) => { str(v, where, 260); if (!/^[A-Za-z]:\\[^\\]/.test(v) || /[\u0000-\u001f*?"<>|]/.test(v) || v.split("\\").some((p) => p === "." || p === "..")) bad(`${where} must be a full Windows path with at least one folder, like D:\\Projects (got "${v}")`); return v.replace(/\\+$/, ""); };
const word = (v, where) => { if (typeof v !== "string" || !/^[a-z0-9]{2,40}$/.test(v)) bad(`${where} must be one lowercase word of letters and digits (got ${JSON.stringify(v)})`); return v; };
const folderWord = (v, where) => { if (typeof v !== "string" || !/^[a-z0-9_-]{1,40}$/.test(v)) bad(`${where} must be a lowercase folder name (got ${JSON.stringify(v)})`); return v; };
const extWord = (v, where) => { if (typeof v !== "string" || !/^\.[a-z0-9]{1,16}$/.test(v)) bad(`${where} must be a lowercase file extension like .py (got ${JSON.stringify(v)})`); return v; };
const arr = (v, where, each, max = 64) => { if (!Array.isArray(v)) bad(`${where} must be a list`); if (v.length > max) bad(`${where} has more than ${max} entries`); return v.map((x, i) => each(x, `${where}[${i}]`)); };
const port = (v, where) => { if (!Number.isInteger(v) || v < 1024 || v > 65535) bad(`${where} must be a whole number from 1024 to 65535`); return v; };
const bool = (v, where) => { if (typeof v !== "boolean") bad(`${where} must be true or false`); return v; };
const oneOf = (v, list, where) => { if (!list.includes(v)) bad(`${where} must be one of ${list.join(", ")} (got ${JSON.stringify(v)})`); return v; };
const palette = (v) => { if (!isObj(v)) bad("customPalette must be a set of six colours, like { \"bg\": \"#111315\", … }"); try { return PAL.check(v); } catch (e) { bad(`customPalette: ${e.message}`); } };
// a skin pack is named by its folder id only; one that is not installed (or was deleted) is allowed and simply not shown
const skinName = (v) => { if (v !== "" && !isSkinId(v)) bad(`skin must be "" or a skin folder name of lowercase letters, digits, _ and - (got ${JSON.stringify(v)})`); return v; };
const textMap = (v, where) => { if (!isObj(v)) bad(`${where} must be a set of "name": "text" pairs`); for (const [k, x] of Object.entries(v)) { str(k, `${where} key`, 20); str(x, `${where}.${k}`, 60); } return { ...v }; };
const argList = (v, where) => arr(v, where, (x, w) => str(x, w, 400), 80);

// the brain's own start line may not choose where it listens: that comes from backend.baseUrl (127.0.0.1 only for llama.cpp)
const noHostArgs = (list, where) => { for (const x of list) if (/^--?(host|port)(=|$)/.test(x)) bad(`${where}: --host and --port come from backend.baseUrl, not from extra arguments`); return list; };
function lora(x, where) {
  if (typeof x === "string") x = { path: x };
  if (!isObj(x)) bad(`${where} must be a LoRA: { "path": "…", "scale": 1, "enabled": true }`);
  keysOnly(x, ["path", "scale", "enabled"], where);
  const out = { path: str(x.path ?? "", `${where}.path`, 400), scale: x.scale ?? 1, enabled: x.enabled ?? true };
  if (!out.path.trim() || !/\.gguf$/i.test(out.path)) bad(`${where}.path must name a .gguf file`);
  if (typeof out.scale !== "number" || !(out.scale >= 0 && out.scale <= 4)) bad(`${where}.scale must be a number from 0 to 4`);
  bool(out.enabled, `${where}.enabled`);
  return out;
}
function sampling(v, where) {
  if (!isObj(v)) bad(`${where} must be "name": number pairs`);
  const out = {};
  for (const [k0, x] of Object.entries(v)) {
    const k = k0.replace(/-/g, "_");                                             // "top-p" (as on the command line) is top_p
    if (!SAMPLING_KEYS.includes(k)) bad(`${where}: unknown setting "${k0}" (known: ${SAMPLING_KEYS.join(", ")})`);
    const lim = { temp: [0, 5], top_p: [0, 1], top_k: [0, 1000], min_p: [0, 1], repeat_penalty: [0, 2], presence_penalty: [-2, 2] }[k];   // presence: llama.cpp's own -2..2
    if (typeof x !== "number" || !(x >= lim[0] && x <= lim[1]) || (k === "top_k" && !Number.isInteger(x))) bad(`${where}.${k} must be a number from ${lim[0]} to ${lim[1]}`);
    out[k] = x;
  }
  return out;
}
const PRESET_KEYS = ["key", "label", "model", "gpus", "ctx", "tensorSplit", "loras", "kvQuant", "nCpuMoe", "flashAttn", "gpuLayers", "enableThinking", "sampling", "extraArgs", "auto", "minFreeMB"];
function preset(p, where) {
  if (!isObj(p)) bad(`${where} must be a set of settings`);
  keysOnly(p, PRESET_KEYS, where);
  const out = {
    key: str(p.key ?? "", `${where}.key`, 8), label: str(p.label ?? "", `${where}.label`, 120), model: str(p.model ?? "", `${where}.model`, 400),
    gpus: str(p.gpus ?? "", `${where}.gpus`, 40), ctx: p.ctx ?? 0, tensorSplit: str(p.tensorSplit ?? "", `${where}.tensorSplit`, 40),
    loras: arr(p.loras ?? [], `${where}.loras`, lora, 8), kvQuant: p.kvQuant ?? "q8_0", nCpuMoe: p.nCpuMoe ?? 0, flashAttn: p.flashAttn ?? true, gpuLayers: p.gpuLayers ?? 99,
    enableThinking: p.enableThinking ?? null, sampling: sampling(p.sampling ?? {}, `${where}.sampling`), extraArgs: noHostArgs(argList(p.extraArgs ?? [], `${where}.extraArgs`), `${where}.extraArgs`),
    auto: p.auto ?? true, minFreeMB: p.minFreeMB ?? 0,
  };
  if (!/^[A-Za-z0-9]{1,8}$/.test(out.key)) bad(`${where}.key must be a short key like L or 0`);
  if (!/^(\d+(,\d+)*)?$/.test(out.gpus)) bad(`${where}.gpus must be card numbers like "0,1"`);
  if (!Number.isInteger(out.ctx) || out.ctx < 0 || out.ctx > 1048576) bad(`${where}.ctx must be a whole number of tokens`);
  if (!/^(\d+(\.\d+)?(,\d+(\.\d+)?)*)?$/.test(out.tensorSplit)) bad(`${where}.tensorSplit must look like "18,22"`);
  oneOf(out.kvQuant, KV_QUANTS, `${where}.kvQuant`);
  if (!Number.isInteger(out.nCpuMoe) || out.nCpuMoe < 0 || out.nCpuMoe > 512) bad(`${where}.nCpuMoe must be a whole number (0 = off)`);
  if (!Number.isInteger(out.gpuLayers) || out.gpuLayers < 0 || out.gpuLayers > 999) bad(`${where}.gpuLayers must be a whole number from 0 to 999`);
  bool(out.flashAttn, `${where}.flashAttn`); bool(out.auto, `${where}.auto`);
  if (out.enableThinking !== null) bool(out.enableThinking, `${where}.enableThinking`);
  const mf = Array.isArray(out.minFreeMB) ? out.minFreeMB : [out.minFreeMB];
  if (!mf.length || mf.length > 8 || mf.some((x) => !Number.isInteger(x) || x < 0 || x > 1048576)) bad(`${where}.minFreeMB must be MB of free memory per card: a number, or one per card like [18000, 20000]`);
  return out;
}
// where a brain answers: llama.cpp is started here and must stay on this PC; the others may be anywhere, never with a
// name and password inside the address (those belong in an API key file)
function baseUrlFor(type, v, where = "backend.baseUrl") {
  str(v, where, 200);
  if (!v) { if (type === "openai-compat") bad(`${where}: a custom API needs its address (like https://api.example.com/v1)`); return ""; }
  let u; try { u = new URL(v); } catch { bad(`${where} is not a web address: "${v}"`); }
  if (!["http:", "https:"].includes(u.protocol) || u.search || u.hash || u.username || u.password) bad(`${where} must be a plain http(s) address with no name, password or ?query — got "${v}"`);
  const pathPart = u.pathname.replace(/\/+$/, "");
  if (type === "llamacpp") {
    if (pathPart) bad(`${where}: llama.cpp is reached at its own address with no path, like http://127.0.0.1:28505 — got "${v}"`);
    if (!["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) bad(`${where}: the llama.cpp brain the Workshop starts must listen on this PC only (127.0.0.1) — got "${v}"`);
  }
  if ((type === "ollama" || type === "lmstudio") && !["", "/v1"].includes(pathPart)) bad(`${where}: give ${type === "ollama" ? "Ollama" : "LM Studio"}'s address, like ${DEFAULT_URLS[type]} — got "${v}"`);
  return `${u.protocol}//${u.host}${pathPart}`;
}
// the external harness (Day 3B): OpenCode's address on this PC (empty = http://127.0.0.1:4096), Pi's or Codex CLI's command
// (empty = pi / codex):
// a plain program name or path, never shell words
const harnessUrl = (v) => {
  str(v, "harness.externalUrl", 200); if (!v) return "";
  let u; try { u = new URL(v); } catch { bad(`harness.externalUrl is not a web address: "${v}"`); }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.search || u.hash || !["127.0.0.1", "localhost", "[::1]"].includes(u.hostname)) bad("harness.externalUrl must be a plain address on this PC, like http://127.0.0.1:4096");
  return u.origin;
};
const harnessCmd = (v) => { str(v, "harness.externalCmd", 260); if (v && !/^[A-Za-z0-9 _\\/:.()+-]{1,260}$/.test(v)) bad("harness.externalCmd must be a plain program name or path (no quotes, &, |, ;, %, <, >)"); return v; };
const absAny = (v, where) => { str(v, where, 260); if (v && (!/^([A-Za-z]:\\[^\\]|\/[^/])/.test(v) || v.split(/[\\/]/).some((p) => p === "." || p === ".."))) bad(`${where} must be a full path with no ".." (like A:\\Keys\\api-key.txt), or empty`); return v; };

// Brain Profiles: a secret (apiKey, keyFile, token…), an unknown field or a wrong value refuses the file, like every other setting
const brainProfiles = (v) => { try { return checkProfiles(v, "profiles"); } catch (e) { bad(e.message); } };
const activeProfileOf = (v) => { try { return checkActiveProfile(v); } catch (e) { bad(e.message); } };
if (JSON.stringify(PROFILE_BACKENDS) !== JSON.stringify(BACKENDS)) throw new Error("workshop_brain_profiles.mjs and workshop_config.mjs disagree on the kinds of brain");

// raw settings (from the file, or {}) -> one checked, complete set of settings
function buildConfig(raw = {}, appDir = APP_DIR) {
  if (!isObj(raw)) bad("the settings file must hold one { … } object");
  const d = publicDefaults(appDir);
  keysOnly(raw, [...Object.keys(d), "$comment"], "workshop_config.json");
  const sub = (k) => { const v = raw[k] ?? {}; if (!isObj(v)) bad(`${k} must be a set of settings`); keysOnly(v, Object.keys(d[k]), k); return { ...d[k], ...v }; };
  const f = sub("folders"), pv = sub("privacy"), be = sub("backend"), hn = sub("harness"), rc = sub("recall");
  const c = {
    appName: str(raw.appName ?? d.appName, "appName", 60),
    setupComplete: bool(raw.setupComplete ?? d.setupComplete, "setupComplete"),
    workspaceName: str(raw.workspaceName ?? d.workspaceName, "workspaceName", 60),
    ownerName: str(raw.ownerName ?? d.ownerName, "ownerName", 60),
    language: raw.language ?? d.language,
    theme: oneOf(raw.theme ?? d.theme, THEMES, "theme"),
    customPalette: palette(raw.customPalette ?? d.customPalette),
    visualDiffs: bool(raw.visualDiffs ?? d.visualDiffs, "visualDiffs"),     // missing (an older file): on
    skin: skinName(raw.skin ?? d.skin),
    root: raw.root ?? d.root,
    leadPort: port(raw.leadPort ?? d.leadPort, "leadPort"),
    folders: {
      app: name(f.app, "folders.app"), code: name(f.code, "folders.code"), archive: name(f.archive, "folders.archive"),
      allowed: arr(f.allowed, "folders.allowed", name), rootMarkdown: bool(f.rootMarkdown, "folders.rootMarkdown"),
      notes: arr(f.notes, "folders.notes", name), noWrite: arr(f.noWrite, "folders.noWrite", relPath), extraRoots: arr(f.extraRoots, "folders.extraRoots", absWin, 8),
      protect: arr(f.protect, "folders.protect", relPath),
      writeExt: arr(f.writeExt, "folders.writeExt", extWord),
    },
    privacy: {
      basePrivate: bool(pv.basePrivate, "privacy.basePrivate"),
      companions: arr(pv.companions, "privacy.companions", folderWord), extraPrivateWords: arr(pv.extraPrivateWords, "privacy.extraPrivateWords", word),
      extraPrivateFolderWords: arr(pv.extraPrivateFolderWords, "privacy.extraPrivateFolderWords", word),
      customPrivateFolders: arr(pv.customPrivateFolders, "privacy.customPrivateFolders", word),
    },
    gpuLabels: textMap(raw.gpuLabels ?? d.gpuLabels, "gpuLabels"),
    backend: {
      type: oneOf(be.type, BACKENDS, "backend.type"), baseUrl: be.baseUrl, apiKeyFile: absAny(be.apiKeyFile, "backend.apiKeyFile"),
      model: str(be.model, "backend.model", 200), ctx: be.ctx, llamaServer: str(be.llamaServer, "backend.llamaServer", 260),
      serverArgs: noHostArgs(argList(be.serverArgs, "backend.serverArgs"), "backend.serverArgs"), preset: str(be.preset, "backend.preset", 8), presets: arr(be.presets, "backend.presets", preset, 20),
    },
    harness: { type: oneOf(hn.type, HARNESSES, "harness.type"), externalCmd: harnessCmd(hn.externalCmd), externalUrl: harnessUrl(hn.externalUrl) },
    recall: { enabled: bool(rc.enabled, "recall.enabled") },
    profiles: brainProfiles(raw.profiles ?? d.profiles),
    activeProfile: activeProfileOf(raw.activeProfile ?? d.activeProfile),
  };
  if (typeof c.language !== "string" || !/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(c.language)) bad(`language must be a code like "en" or "pt-BR" (got ${JSON.stringify(c.language)})`);
  // an address not given follows the kind of brain (a file that says "ollama" and nothing else gets Ollama's address)
  c.backend.baseUrl = baseUrlFor(c.backend.type, raw.backend?.baseUrl === undefined ? DEFAULT_URLS[c.backend.type] : c.backend.baseUrl);
  if (!Number.isInteger(c.backend.ctx) || c.backend.ctx < 0 || c.backend.ctx > 1048576) bad("backend.ctx must be a whole number of tokens (0 = the brain's own)");
  const keys = c.backend.presets.map((p) => p.key.toUpperCase());
  if (new Set(keys).size !== keys.length) bad("backend.presets: two presets have the same key");
  if (c.backend.preset && !keys.includes(c.backend.preset.toUpperCase())) bad(`backend.preset: there is no preset "${c.backend.preset}"`);
  // the root: given, or the folder that holds this app's folder
  c.root = c.root === "" ? W.dirname(appDir.replace(/\//g, "\\")) : absWin(c.root, "root");
  const rootLow = c.root.toLowerCase();
  for (const x of c.folders.extraRoots) {
    const xl = x.toLowerCase();
    if (xl === rootLow || xl.startsWith(rootLow + "\\") || rootLow.startsWith(xl + "\\")) bad(`folders.extraRoots: "${x}" overlaps the root "${c.root}"`);
  }
  const lowNames = (l) => l.map((x) => x.toLowerCase());
  if (!lowNames(c.folders.allowed).includes(c.folders.app.toLowerCase())) bad("folders.allowed must include the app's own folder (folders.app)");
  for (const comp of c.privacy.companions) if (lowNames(c.folders.allowed).includes(comp)) bad(`privacy.companions: "${comp}" is also in folders.allowed`);
  return deepFreeze(c);
}
function deepFreeze(o) { for (const v of Object.values(o)) if (v && typeof v === "object") deepFreeze(v); return Object.freeze(o); }

// the fence's view of the settings: lowercase prefixes, word sets. The base words are always private, on every install.
const DEFAULT_WRITE_EXT = [".mjs", ".js", ".cjs", ".json", ".md", ".txt", ".html", ".css"];
const BASE_PRIVATE_FOLDER = ["journal", "journals", "diary", "diaries", "dreams", "vault", "secret", "secrets"];
const BASE_PRIVATE_FILE = ["journal", "journals", "diary", "diaries", "dreams", "vault", "secret", "secrets", "sealed"];
function fenceProfile(c) {
  const low = (s) => s.toLowerCase(), rootLow = low(c.root);
  const normSecret = (f) => (/^[A-Za-z]:[\\/]/.test(f) ? W.normalize(f).replace(/\\+$/, "") : path.posix.normalize(f).replace(/\/+$/, "")).toLowerCase();
  return Object.freeze({
    root: c.root, rootLow, rootDepth: rootLow.split("\\").filter(Boolean).length,
    allowed: Object.freeze(c.folders.allowed.map(low)), allowedNames: Object.freeze([...c.folders.allowed]),
    app: c.folders.app, appLow: `${rootLow}\\${low(c.folders.app)}`, archiveLow: low(c.folders.archive),
    notes: Object.freeze(c.folders.notes.map(low)), rootMarkdown: c.folders.rootMarkdown,
    noWrite: Object.freeze([...c.folders.noWrite, ...c.folders.protect].map((p) => `${rootLow}\\${low(p)}`)), noWriteNames: Object.freeze([...c.folders.noWrite, ...c.folders.protect]),
    secretFiles: Object.freeze(/^([A-Za-z]:[\\/][^\\/]|\/[^/])/.test(c.backend.apiKeyFile) ? [normSecret(c.backend.apiKeyFile)] : []),   // an API key file: closed to every tool
    extraRoots: Object.freeze(c.folders.extraRoots.map((x) => Object.freeze({ path: x, low: low(x), depth: low(x).split("\\").filter(Boolean).length }))),
    companions: new Set(c.privacy.companions),
    writeExt: new Set(c.folders.writeExt),
    privateFolder: new Set([...(c.privacy.basePrivate ? BASE_PRIVATE_FOLDER : []), ...c.privacy.extraPrivateWords, ...c.privacy.extraPrivateFolderWords, ...c.privacy.customPrivateFolders]),
    privateFile: new Set([...(c.privacy.basePrivate ? BASE_PRIVATE_FILE : []), ...c.privacy.extraPrivateWords]),
    owner: c.ownerName || "you",
  });
}
// for comparing two profiles in the self-test
const profileKey = (p) => JSON.stringify(p, (k, v) => (v instanceof Set ? [...v].sort() : v));

function readConfigFile(file = CONFIG_FILE) {
  if (!existsSync(file)) return { raw: {}, from: "built-in defaults (no workshop_config.json)" };
  let raw;
  try { raw = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")); }
  catch (e) { bad(`${file} is not valid JSON: ${e.message}`); }
  return { raw, from: file };
}

let CONFIG, CONFIG_FROM;
try {
  if (SELF_TEST) {
    const { HOUSE_PROFILE } = await import("./workshop_selftest_profile.mjs");
    CONFIG = buildConfig(HOUSE_PROFILE, APP_DIR); CONFIG_FROM = "the self-test's fixed Demo profile (workshop_selftest_profile.mjs)";
  } else {
    const r = readConfigFile(); CONFIG = buildConfig(r.raw, APP_DIR); CONFIG_FROM = r.from;
  }
} catch (e) {
  if (!(e instanceof ConfigError)) throw e;
  console.error(`\nThe Workshop Lead did not start: its settings are not right.\n  ${e.message}\nFix workshop_config.json (beside workshop_lead.mjs) and start it again. Nothing was changed.\n`);
  process.exit(1);
}
const FENCE = fenceProfile(CONFIG);                                     // frozen at start: the fence never changes while running
const FIRST_RUN = !SELF_TEST && (!existsSync(CONFIG_FILE) || CONFIG.setupComplete !== true);   // the page opens the setup wizard
// the settings the page and the brain follow while running (Settings → Save replaces them; the fence keeps FENCE)
let LIVE = CONFIG;
const live = () => LIVE;
const setLive = (c) => { LIVE = c; };
// the wizard opens first while setup is not done: no settings file, or setupComplete is not true (read live, so Save &
// Launch in the wizard ends it without a restart)
const needsSetup = (file = CONFIG_FILE, c = LIVE) => !existsSync(file) || c.setupComplete !== true;

export { APP_DIR, BACKENDS, BASE_PRIVATE_FILE, BASE_PRIVATE_FOLDER, DEFAULT_WRITE_EXT, CONFIG, CONFIG_FILE, CONFIG_FROM, ConfigError, DEFAULT_URLS, FENCE, FIRST_RUN, HARNESSES, KV_QUANTS, PRESET_KEYS, SAMPLING_KEYS, THEMES, baseUrlFor, buildConfig, fenceProfile, live, needsSetup, profileKey, publicDefaults, readConfigFile, setLive };
