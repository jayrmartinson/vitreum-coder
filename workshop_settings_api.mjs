// workshop_settings_api.mjs — the routes behind Settings and the setup wizard (Day 2, Nov 20, 2026). Part of the Workshop Lead.
// All of them sit behind the page token like every /api/ route, and none is a Coder tool:
//   GET  /api/config          the settings as the page may see them (no API key, only whether one is set), the four looks,
//                             the languages in Workshop\locales\, what the code always protects, whether this is a first run
//   PUT  /api/config          { patch } -> checked and saved by workshop_config_store.mjs (400 with the reason if not)
//   GET  /api/hardware        NVIDIA cards (none, honestly, when nvidia-smi does not answer), CPU threads, memory
//   POST /api/backend/probe   { type, baseUrl, apiKeyFile, folder } -> the models a server offers, or the .gguf files in a folder
//   GET  /api/rules           the Built-In Coder's instructions (Workshop\AGENTS.md) (Day 3B)
//   PUT  /api/rules           { text } -> AGENTS.md (the old one is copied to AGENTS.bak.md first; .tmp -> rename)
//   POST /api/harness/probe   { type, url, cmd } -> is OpenCode / Pi / Codex CLI there? (plain words when not)
//   POST /api/harness/install { type } -> Codex CLI or Pi into <app>\bin\harnesses\<type> with Node's npm, no shell
//                             (workshop_harness_install.mjs, Dec 6, 2026): 400 not installable, 409 one is running already
//   GET  /api/skins           { skins, active, css }: the skin packs in <app>\skins\ that pass the checks, the one the settings
//                             name, and that one's checked css ("" when none, missing or broken) (workshop_skins.mjs, Dec 5, 2026)
//   GET  /api/bundle/export   { ok, filename, bundle, notes }: the shareable setup bundle (look, sampling, profiles, portable
//                             preset tuning; never a key, a path, a folder or a privacy rule) (workshop_bundles.mjs, Dec 5, 2026)
//   POST /api/bundle/import   { bundle, dryRun } -> { ok, dryRun, summary, warnings, config, skinCss }; saved through saveConfig
//                             (backup, .tmp -> rename, live at once) unless dryRun; 400 with the reason when refused
import os from "node:os";
import { BACKENDS, ConfigError, DEFAULT_URLS, FENCE, HARNESSES, KV_QUANTS, baseUrlFor, live, needsSetup } from "./workshop_config.mjs";
import { codeProtections, sanitized, saveConfig } from "./workshop_config_store.mjs";
import { listLocales, loadLocale } from "./workshop_i18n.mjs";
import { THEMES } from "./workshop_themes.mjs";
import { checkApiKeyFile, probe, scrub } from "./workshop_backends.mjs";
import { readCapped } from "./workshop_cards.mjs";
import { copyFileSync, existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { APP_DIR } from "./workshop_config.mjs";
import { activeProject } from "./workshop_projects.mjs";
import { getHarness } from "./workshop_harness.mjs";
import { INSTALLABLE, installHarness } from "./workshop_harness_install.mjs";
import { canBrowse } from "./workshop_wizard_browse.mjs";
import { openCodeUrl } from "./workshop_harness_opencode.mjs";
import { listSkins, pageSkin } from "./workshop_skins.mjs";
import { BUNDLE_FILE, BUNDLE_MAX_BYTES, exportBundle, parseAndPlanImport } from "./workshop_bundles.mjs";

const CONFIG_BODY = 64 * 1024, RULES_MAX = 64 * 1024;
// the harness installer the route uses (the self-test swaps in a made-up one: no npm, no network)
let harnessInstall = (type) => installHarness(type);
const setHarnessInstaller = (fn) => { harnessInstall = typeof fn === "function" ? fn : (type) => installHarness(type); };
// the rules file: plain text, at most 64 KB, no control characters but tabs and line ends. Multi-Project Workspaces (Dec 7,
// 2026): the active project's AGENTS.md (the Demo: Workshop\AGENTS.md, as before; a project: Workshop\Projects\<id>\AGENTS.md)
const rulesDir = () => (activeProject().isHouse ? APP_DIR : path.dirname(activeProject().agentsFile));
const rulesFor = () => ({ projectId: activeProject().id, projectName: activeProject().name });
function rulesSave(text, dir = rulesDir()) {
  if (typeof text !== "string") throw new ConfigError("the rules must be text");
  if (Buffer.byteLength(text, "utf8") > RULES_MAX) throw new ConfigError("the rules are longer than 64 KB");
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(text)) throw new ConfigError("the rules contain control characters");
  const f = path.join(dir, "AGENTS.md"), tmp = f + ".tmp";
  if (existsSync(f)) copyFileSync(f, path.join(dir, "AGENTS.bak.md"));
  writeFileSync(tmp, text.replace(/\r\n/g, "\n"), "utf8"); renameSync(tmp, f);
  return { ok: true, bytes: Buffer.byteLength(text, "utf8") };
}
function rulesRead(dir = rulesDir()) { const f = path.join(dir, "AGENTS.md"); return { text: existsSync(f) ? readFileSync(f, "utf8") : "", file: "AGENTS.md", backup: existsSync(path.join(dir, "AGENTS.bak.md")) }; }
function hardwareInfo(gpuList, labels = {}) {
  const cpus = os.cpus() || [];
  return {
    gpus: (gpuList || []).map((g) => ({ idx: g.idx, name: g.name, usedMB: g.used, freeMB: g.free, totalMB: g.total, label: labels[String(g.idx)] || "" })),
    nvidia: !!(gpuList && gpuList.length),
    vram: { totalGB: Math.round((gpuList || []).reduce((s, g) => s + (g.total || 0), 0) / 102.4) / 10, freeGB: Math.round((gpuList || []).reduce((s, g) => s + (g.free || 0), 0) / 102.4) / 10 },
    cpu: { model: cpus[0]?.model?.trim() || "", threads: cpus.length },
    ram: { totalGB: Math.round(os.totalmem() / 107374182.4) / 10, freeGB: Math.round(os.freemem() / 107374182.4) / 10 },
    platform: process.platform,
  };
}
function configView() {
  const c = live();
  return { config: sanitized(c), firstRun: needsSetup(), themes: THEMES, locales: listLocales(), protections: codeProtections(c),
    kvQuants: KV_QUANTS, backends: BACKENDS, defaultUrls: DEFAULT_URLS, canBrowse: canBrowse(), skins: listSkins() };   // canBrowse: Settings' Browse… buttons (Nov 23, 2026)
}
// a probe request from the page: the kind and the address are checked the same way the settings are
function probeRequest(b, fence = FENCE) {
  if (!b || typeof b !== "object") throw new ConfigError("bad request");
  if (!BACKENDS.includes(b.type)) throw new ConfigError(`type must be one of ${BACKENDS.join(", ")}`);
  const req = { type: b.type, baseUrl: "", apiKeyFile: "", folder: "" };
  if (b.baseUrl) req.baseUrl = baseUrlFor(b.type, String(b.baseUrl));
  else if (b.type !== "llamacpp") req.baseUrl = baseUrlFor(b.type, DEFAULT_URLS[b.type]);
  if (b.apiKeyFile) req.apiKeyFile = checkApiKeyFile(String(b.apiKeyFile), fence);
  if (b.folder) { req.folder = String(b.folder).slice(0, 260); if (!/^([A-Za-z]:\\|\/)/.test(req.folder)) throw new ConfigError("give the folder as a full path, like B:\\Models"); }
  return req;
}
async function settingsRoute(req, u, json, gpus) {
  const p = u.pathname;
  if (p === "/api/config" && req.method === "GET") { json(200, configView()); return true; }
  if (p === "/api/config" && req.method === "PUT") {
    const text = await readCapped(req, CONFIG_BODY);
    if (text.length > CONFIG_BODY) { json(413, { error: "too big" }); return true; }
    let b; try { b = JSON.parse(text); } catch { json(400, { error: "bad request" }); return true; }
    try { const r = saveConfig(b && b.patch, { allowWeaken: !!(b && b.allowSafetyEdit) }); json(200, { ok: true, restart: r.restart, created: r.created, ...configView() }); }
    catch (e) { json(e instanceof ConfigError ? 400 : 500, { error: e.message }); }
    return true;
  }
  if (p === "/api/skins" && req.method === "GET") { const active = live().skin || ""; json(200, { skins: listSkins(), active, css: pageSkin(active).skinCss }); return true; }
  if (p === "/api/bundle/export" && req.method === "GET") {
    try { const notes = []; json(200, { ok: true, filename: BUNDLE_FILE, bundle: exportBundle(live(), notes), notes }); } catch (e) { json(500, { error: e.message }); }
    return true;
  }
  if (p === "/api/bundle/import" && req.method === "POST") {
    const text = await readCapped(req, BUNDLE_MAX_BYTES + 1024);
    if (text.length > BUNDLE_MAX_BYTES + 1024) { json(413, { error: "The setup bundle is bigger than 128 KB." }); return true; }
    let b; try { b = JSON.parse(text); } catch { json(400, { error: "The setup bundle is not valid JSON." }); return true; }
    const dryRun = !!(b && b.dryRun === true);
    try {
      const plan = parseAndPlanImport(b && typeof b === "object" && b.bundle !== undefined ? b.bundle : b, live());
      const cfg = dryRun || !Object.keys(plan.patch).length ? live() : saveConfig(plan.patch).config;
      json(200, { ok: true, dryRun, summary: plan.summary, warnings: plan.warnings, config: sanitized(cfg), skinCss: pageSkin(cfg.skin).skinCss });
    } catch (e) { json(e instanceof ConfigError ? 400 : 500, { error: e.message }); }
    return true;
  }
  if (p === "/api/hardware" && req.method === "GET") { json(200, hardwareInfo(await gpus(), live().gpuLabels)); return true; }
  if (p === "/api/locale" && req.method === "GET") { const l = loadLocale(u.searchParams.get("lang") || "en"); json(200, { lang: l.lang, dict: l.dict }); return true; }
  if (p === "/api/backend/probe" && req.method === "POST") {
    let b; try { b = JSON.parse(await readCapped(req, 8192)); } catch { json(400, { error: "bad request" }); return true; }
    let r; try { r = probeRequest(b); } catch (e) { json(400, { error: e.message }); return true; }
    try { json(200, await probe(r)); } catch (e) { json(200, { ok: false, error: scrub(e.message) }); }
    return true;
  }
  if (p === "/api/harness/install" && req.method === "POST") {
    let b; try { b = JSON.parse(await readCapped(req, 1024)); } catch { json(400, { ok: false, error: "bad request" }); return true; }
    const type = b && typeof b.type === "string" && Object.prototype.hasOwnProperty.call(INSTALLABLE, b.type) ? b.type : "";
    if (!type) { json(400, { ok: false, error: `only ${Object.keys(INSTALLABLE).join(" and ")} can be installed here` }); return true; }
    try { json(200, await harnessInstall(type)); } catch (e) { json(e.status === 409 ? 409 : e.status === 400 ? 400 : 500, { ok: false, error: e.message }); }
    return true;
  }
  if (p === "/api/rules" && req.method === "GET") { json(200, { ...rulesRead(), ...rulesFor() }); return true; }
  if (p === "/api/rules" && req.method === "PUT") {
    const text = await readCapped(req, RULES_MAX * 2 + 1024);
    let b; try { b = JSON.parse(text); } catch { json(400, { error: "bad request" }); return true; }
    try { json(200, { ...rulesSave(b && b.text), ...rulesFor() }); } catch (e) { json(e instanceof ConfigError ? 400 : 500, { error: e.message }); }
    return true;
  }
  if (p === "/api/harness/probe" && req.method === "POST") {
    let b; try { b = JSON.parse(await readCapped(req, 4096)); } catch { json(400, { error: "bad request" }); return true; }
    const type = HARNESSES.includes(b && b.type) ? b.type : "";
    if (!type) { json(400, { error: `type must be one of ${HARNESSES.join(", ")}` }); return true; }
    if (type === "opencode" && b.url) { try { openCodeUrl(b.url); } catch (e) { json(400, { error: e.message }); return true; } }
    json(200, await getHarness({ root: live().root, harness: { type, externalUrl: String(b.url || "").slice(0, 200), externalCmd: String(b.cmd || "").slice(0, 260) } }).probe());
    return true;
  }
  return false;
}

export { configView, hardwareInfo, probeRequest, rulesRead, rulesSave, setHarnessInstaller, settingsRoute };
