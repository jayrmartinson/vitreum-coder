// workshop_selftest_bundles.mjs — the self-test's part for shareable setup bundles (Dec 5, 2026): exportBundle on made-up
// settings full of things that must never leave the PC (a key file, drive paths, a root, private words, a key flag in the
// extra arguments…), parseAndPlanImport's refusals and its plan (a missing skin pack, presets tuned in place, new presets
// found or skipped, sampling, profiles), and, for real, a fresh copy booted in a throwaway folder: GET /api/bundle/export,
// POST /api/bundle/import as a dry run and for real (saved with a backup), and its refusals. No brain; nothing of the app
// changed (every file is in the system's temp folder).
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import http from "node:http";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { BUNDLE_FORMAT, BUNDLE_MAX_BYTES, BUNDLE_VERSION, exportBundle, parseAndPlanImport } from "./workshop_bundles.mjs";
import { CONFIG, ConfigError, buildConfig } from "./workshop_config.mjs";
import { saveConfig } from "./workshop_config_store.mjs";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_SETTINGS } from "./workshop_page_script_settings.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const until = async (f, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return f(); };
const KEYS = ["bundle.title", "bundle.export", "bundle.import", "bundle.note", "bundle.exported", "bundle.importing", "bundle.imported", "bundle.warnings", "bundle.badJson", "bundle.tooBig", "bundle.failed"];
const PAL6 = { bg: "#101820", surface: "#18232e", text: "#e8eef3", accent: "#f2aa4c", line: "#2e3d4c", ok: "#5fd39a" };
const DRIVE = /(^|[^A-Za-z0-9])[A-Za-z]:[\\/]/;
// made-up settings: a person, a workspace, a root, private words, a key file and paths everywhere
function rawSettings(models) {
  const m = (f) => path.join(models, f);
  return {
    ownerName: "Morgan", workspaceName: "Blue Harbor", root: "C:\\Harbor", theme: "terminal", customPalette: PAL6, skin: "amber-crt", visualDiffs: false,
    privacy: { companions: ["juniper"], extraPrivateWords: ["moonbeam"] }, gpuLabels: { 0: "Top card" }, harness: { type: "builtin" }, recall: { enabled: true },
    backend: { type: "llamacpp", apiKeyFile: "C:\\Keys\\api-key.txt", llamaServer: "C:\\Tools\\llama-server.exe", serverArgs: ["--log-file", "C:\\logs\\x.log"], preset: "A",
      presets: [
        { key: "A", label: "Fast coder", model: m("local-a.gguf"), loras: [{ path: m("lora-a.gguf"), scale: 0.5 }], ctx: 32768, gpus: "0", kvQuant: "q8_0", sampling: { temp: 0.7, top_p: 0.9 },
          extraArgs: ["-np", "1", "--api-key", "sk-123", "--mmproj", m("mm.gguf"), "--slot-save-path", "C:\\slots\\", "--hf-token=abc", "--chat-template-file=C:\\t\\tpl.jinja", "-ot", "blk\\.\\d+=CPU"] },
        { key: "J", label: "Juniper's brain", model: m("plain.gguf") },
        { key: "M", label: "Moon", model: m("moonbeam-7b.gguf") },
      ] },
    profiles: [{ id: "fast", name: "Fast (Morgan)", group: "Blue Harbor", backend: "llamacpp", preset: "A", sampling: { temp: 0.6 } }, { id: "cloud", name: "Cloud", backend: "openai-compat", baseUrl: "https://api.example.com/v1", model: "gpt-x" }],
    activeProfile: "fast",
  };
}
const refusal = (f) => { try { f(); return null; } catch (e) { return e instanceof ConfigError ? e.message : `other: ${e.message}`; } };
const B = (o = {}) => ({ format: BUNDLE_FORMAT, version: BUNDLE_VERSION, ...o });

async function bundlesTests(check) {
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-bundles-")), models = path.join(tmp, "Models"), app = path.join(tmp, "app", "Workshop");
  try {
    mkdirSync(path.join(models, "big"), { recursive: true });
    for (const f of ["local-a.gguf", "lora-a.gguf", "mm.gguf", "plain.gguf", "new-lora.gguf", "mm-new.gguf"]) writeFileSync(path.join(models, f), "GGUF");
    writeFileSync(path.join(models, "big", "new-b.gguf"), "GGUF");
    cpSync(path.join(HERE, "skins", "amber-crt"), path.join(app, "skins", "amber-crt"), { recursive: true });
    const raw = rawSettings(models), cfg = buildConfig(raw, app), notes = [];
    // ---- 1. export ----
    const bundle = exportBundle(cfg, notes), text = JSON.stringify(bundle), pA = bundle.presets.find((p) => p.key === "A");
    const strings = []; JSON.parse(text, (k, v) => { if (typeof v === "string") strings.push(v); return v; });
    const leaks = [DRIVE, /Harbor|Morgan|juniper|moonbeam|sk-123|"abc"|api-key|llama-server|log-file|slots|Top card|apiKeyFile|"root"|"folders"|"privacy"|"gpuLabels"|"harness"|"recall"|"leadPort"|"workspaceName"|"ownerName"/i]
      .filter((re) => re.test(text)).concat(text.includes(tmp) || text.includes(models) ? ["the temp path"] : [], strings.some((s) => /^(\\\\|\/|~[\\/])/.test(s)) ? ["a UNC or rooted path"] : []);
    check("export: no key file, key flag, token, drive or temp path, root, folders, privacy, harness, recall, GPU label, owner, workspace or private word anywhere in the bundle",
      !leaks.length && JSON.stringify(Object.keys(bundle)) === '["format","version","look","sampling","profiles","activeProfile","presets"]', leaks.map(String).join(" | "));
    check("export: the look (theme, custom colours, skin id, visual diffs) and each preset's sampling by key are kept",
      JSON.stringify(bundle.look) === JSON.stringify({ theme: "terminal", customPalette: PAL6, skin: "amber-crt", visualDiffs: false }) && JSON.stringify(bundle.sampling) === '{"A":{"temp":0.7,"top_p":0.9}}', JSON.stringify([bundle.look, bundle.sampling]));
    check("export: presets go out with bare file names and their tuning; extra arguments lose key/token flags and folder paths, keep file names and plain values",
      pA && pA.model === "local-a.gguf" && JSON.stringify(pA.loras) === '[{"path":"lora-a.gguf","scale":0.5,"enabled":true}]' && pA.ctx === 32768 && pA.gpus === "0" && pA.kvQuant === "q8_0" && pA.label === "Fast coder" && !("sampling" in pA)
      && JSON.stringify(pA.extraArgs) === JSON.stringify(["-np", "1", "--mmproj", "mm.gguf", "--chat-template-file=tpl.jinja", "-ot", "blk\\.\\d+=CPU"]), JSON.stringify(pA));
    check("export: a label naming a private word is replaced (\"Preset J\"); a preset whose file names one is left out, with a note",
      bundle.presets.find((p) => p.key === "J")?.label === "Preset J" && !bundle.presets.some((p) => p.key === "M") && notes.some((n) => /Preset M was left out/.test(n)), JSON.stringify(notes));
    const fast = bundle.profiles.find((p) => p.id === "fast"), cloud = bundle.profiles.find((p) => p.id === "cloud");
    check("export: Brain Profiles go through sanitizeProfile (name and group naming the owner or workspace replaced) and the active profile only when it is one of them",
      fast && fast.name === "fast" && fast.group === "" && fast.preset === "A" && JSON.stringify(fast.sampling) === '{"temp":0.6}' && cloud && cloud.baseUrl === "https://api.example.com/v1" && bundle.activeProfile === "fast"
      && exportBundle({ ...cfg, activeProfile: "preset:A" }).activeProfile === "", JSON.stringify(bundle.profiles));
    const guard = [() => exportBundle({ theme: "C:\\Users\\x", backend: { presets: [] } }), () => exportBundle({ customPalette: { apiKey: "x" }, backend: { presets: [] } }), () => exportBundle({ theme: "/home/me", backend: { presets: [] } })]
      .map((f) => { try { f(); return "exported"; } catch (e) { return e.message; } });
    const demo = JSON.stringify(exportBundle(CONFIG));
    check("export: the last check refuses any path or secret-like key a bug might let through; the Demo's own settings export with no drive path or Demo word",
      guard.every((g) => /refused/.test(g)) && !DRIVE.test(demo) && !/\bHouse\b/.test(demo) && !/\b(alice|nico|nova|remy|riley)\b/i.test(demo), guard.join(" | "));

    // ---- 2. import: refusals ----
    const plan = (b, c = cfg) => parseAndPlanImport(b, c, { appDir: app });
    const ref = {
      notObject: refusal(() => plan([1])), notJson: refusal(() => plan("{ nope")), format: refusal(() => plan({ format: "other", version: 1 })), version: refusal(() => plan(B({ version: 2 }))),
      big: refusal(() => plan(B({ presets: [{ key: "A", label: "x".repeat(BUNDLE_MAX_BYTES) }] }))), bigText: refusal(() => plan(" ".repeat(BUNDLE_MAX_BYTES + 1))),
      apiKey: refusal(() => plan(B({ look: { apiKey: "x" } }))), token: refusal(() => plan(B({ presets: [{ key: "A", token: "x" }] }))), password: refusal(() => plan(B({ profiles: [{ id: "p", backend: "ollama", password: "x" }] }))),
      privacy: refusal(() => plan(B({ privacy: { companions: [] } }))), folders: refusal(() => plan(B({ folders: { noWrite: [] } }))), root: refusal(() => plan(B({ root: "D:\\Elsewhere" }))),
      leadPort: refusal(() => plan(B({ leadPort: 9999 }))), backend: refusal(() => plan(B({ backend: { apiKeyFile: "x.txt" } }))), unknown: refusal(() => plan(B({ extra: 1 }))),
      path: refusal(() => plan(B({ presets: [{ key: "N", model: "C:\\Models\\a.gguf" }] }))), relPath: refusal(() => plan(B({ presets: [{ key: "N", model: "sub/a.gguf" }] }))),
      argPath: refusal(() => plan(B({ presets: [{ key: "N", model: "a.gguf", extraArgs: ["--log-file", "/var/log/x"] }] }))), ctrl: refusal(() => plan(B({ presets: [{ key: "N", label: "a\u0007b" }] }))),
      proto: refusal(() => plan(JSON.parse('{"format":"vitreum-setup-bundle","version":1,"look":{"__proto__":{"theme":"lab"}}}'))), theme: refusal(() => plan(B({ look: { theme: "neon" } }))),
      sampling: refusal(() => plan(B({ sampling: { A: { temp: 9 } } }))), hostArg: refusal(() => plan(B({ presets: [{ key: "A", extraArgs: ["--host", "0.0.0.0"] }] }))),
    };
    const want = { notObject: /one \{ … \} object/, notJson: /not valid JSON/, format: /not a Vitreum setup bundle/, version: /version 2/, big: /bigger than 128 KB/, bigText: /bigger than 128 KB/,
      apiKey: /never carries API keys/, token: /never carries API keys/, password: /never carries API keys/, privacy: /can't change privacy/, folders: /can't change folders/, root: /can't change root/,
      leadPort: /can't change leadPort/, backend: /can't change backend/, unknown: /doesn't know: extra/, path: /folder path/, relPath: /bare file names/, argPath: /folder path/, ctrl: /control characters/,
      proto: /"__proto__" is not a setting/, theme: /look: theme must be one of/, sampling: /sampling for A: .*temp must be a number/, hostArg: /--host and --port/ };
    const wrong = Object.keys(want).filter((k) => !ref[k] || !want[k].test(ref[k]) || /^other:/.test(ref[k]));
    check(`import: ${Object.keys(want).length} bad bundles are refused with plain reasons (format, version, size, secrets, privacy/folders/root/port/backend, paths, control characters, __proto__, bad values)`,
      !wrong.length, wrong.map((k) => `${k}: ${ref[k]}`).join(" | "));

    // ---- 3. import: the plan ----
    const tuned = B({
      look: { theme: "clean-light", customPalette: PAL6, skin: "gone-skin", visualDiffs: true },
      sampling: { A: { temp: 0.2 }, Z: { temp: 1 } },
      presets: [
        { key: "a", label: "Tuned", model: "other.gguf", ctx: 8192, kvQuant: "f16", gpus: "0,1", loras: [], extraArgs: ["-np", "4"] },
        { key: "N", label: "New one", model: "new-b.gguf", loras: [{ path: "new-lora.gguf", scale: 1 }], extraArgs: ["--mmproj", "mm-new.gguf", "-np", "1"], ctx: 4096 },
        { key: "X", label: "Absent", model: "absent-model.gguf" },
        { key: "Y", label: "No lora", model: "mm.gguf", loras: [{ path: "missing-lora.gguf" }] },
      ],
      profiles: [{ id: "fast", name: "Fast 2", backend: "llamacpp", preset: "A" }, { id: "new1", backend: "ollama", model: "qwen3:8b" }, { id: "needs-x", backend: "llamacpp", preset: "X" }],
      activeProfile: "new1",
    });
    const r = plan(tuned), P = r.patch, A = P.backend?.presets.find((p) => p.key === "A"), N = P.backend?.presets.find((p) => p.key === "N");
    check("import: a skin pack that is not installed falls back to none with a warning; the rest of the look comes in checked",
      P.skin === "" && r.warnings.some((w) => /"gone-skin" is not installed/.test(w)) && P.theme === "clean-light" && P.visualDiffs === true && JSON.stringify(r.summary.look) === '["theme","skin","visualDiffs"]'
      && plan(B({ look: { skin: "amber-crt" } })).patch.skin === "amber-crt", JSON.stringify([P.skin, r.summary.look]));
    check("import: a preset already here (same key, any case) keeps its own model, LoRA and extra arguments and takes the bundle's tuning, with a note that its model was kept",
      A && A.model === path.join(models, "local-a.gguf") && A.loras[0].path === path.join(models, "lora-a.gguf") && A.extraArgs.includes(path.join(models, "mm.gguf")) && A.extraArgs.includes("--api-key")
      && A.ctx === 8192 && A.kvQuant === "f16" && A.gpus === "0,1" && A.label === "Tuned" && JSON.stringify(A.sampling) === '{"temp":0.2}' && r.warnings.some((w) => /Preset A kept your own model file \(local-a\.gguf\)/.test(w)), JSON.stringify(A));
    check("import: a new preset is added when its model, LoRA and --mmproj files are found beside the models here (one folder down too), with full paths",
      N && N.model === path.join(models, "big", "new-b.gguf") && N.loras[0].path === path.join(models, "new-lora.gguf") && JSON.stringify(N.extraArgs) === JSON.stringify(["--mmproj", path.join(models, "mm-new.gguf"), "-np", "1"]) && N.ctx === 4096
      && JSON.stringify(r.summary.presetsAdded) === '["N"]' && JSON.stringify(r.summary.presetsUpdated) === '["A"]', JSON.stringify(N));
    check("import: new presets whose files are not here are skipped, each with a warning naming the .gguf it needs, and the rest still imports",
      JSON.stringify(r.summary.presetsSkipped) === '[{"key":"X","needs":"absent-model.gguf"},{"key":"Y","needs":"missing-lora.gguf"}]' && r.warnings.some((w) => /Preset X .*absent-model\.gguf was not found/.test(w))
      && !P.backend.presets.some((p) => p.key === "X" || p.key === "Y") && P.backend.presets.length === 4, JSON.stringify(r.summary.presetsSkipped));
    check("import: sampling goes to the preset with that key (a key not here is left out with a warning); profiles with the same id are replaced, new ones added; the active profile follows only when it is one of them",
      JSON.stringify(r.summary.sampling) === '["A"]' && r.warnings.some((w) => /sampling for preset Z was left out/.test(w)) && JSON.stringify(r.summary.profilesUpdated) === '["fast"]' && JSON.stringify(r.summary.profilesAdded) === '["new1","needs-x"]'
      && P.profiles.find((p) => p.id === "fast").name === "Fast 2" && P.profiles.length === 4 && P.activeProfile === "new1" && r.warnings.some((w) => /Profile needs-x uses preset X/.test(w))
      && plan(B({ activeProfile: "nope" })).patch.activeProfile === undefined, JSON.stringify(r.summary));
    check("import: the plan never names root, folders, privacy, leadPort, harness or the brain's key file, server or address",
      JSON.stringify(Object.keys(P).sort()) === '["activeProfile","backend","customPalette","profiles","skin","theme","visualDiffs"]' && JSON.stringify(Object.keys(P.backend)) === '["presets"]', JSON.stringify(Object.keys(P)));
    const file = path.join(tmp, "cfg", "workshop_config.json"); mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, JSON.stringify(raw, null, 2)); const before = readFileSync(file, "utf8");
    const saved = saveConfig(r.patch, { file, appDir: app, apply: false }).config;
    check("import: the plan saves cleanly through saveConfig (backup written); privacy, root, the key file, llama-server and its arguments are untouched",
      readFileSync(file.replace(/\.json$/, ".bak.json"), "utf8") === before && saved.root === cfg.root && JSON.stringify(saved.privacy) === JSON.stringify(cfg.privacy) && saved.backend.apiKeyFile === "C:\\Keys\\api-key.txt"
      && saved.backend.llamaServer === cfg.backend.llamaServer && JSON.stringify(saved.backend.serverArgs) === JSON.stringify(cfg.backend.serverArgs) && saved.backend.presets.length === 4 && saved.theme === "clean-light", "");
    const back = plan(bundle);
    check("import: this PC's own export comes back as tuning only (its presets matched by key, no preset added or skipped, nothing to warn about, the look unchanged)",
      JSON.stringify(back.summary.presetsUpdated) === '["A","J"]' && !back.summary.presetsAdded.length && !back.summary.presetsSkipped.length && !back.warnings.length && !back.summary.look.length
      && JSON.stringify(back.patch.backend.presets.map((p) => p.model)) === JSON.stringify(cfg.backend.presets.map((p) => p.model)), JSON.stringify([back.summary, back.warnings]));

    // ---- 4. Settings and the words ----
    check("Settings: a Shareable setup bundle row (Export setup…, Import setup…, a hidden .json file picker, the note, a status line) below Visual diff cards",
      /id="sVisualDiffsRow">[\s\S]*?<\/div>\s*<div class="frow" id="sBundleRow"><span class="flabel" data-i18n="bundle\.title">Shareable setup bundle<\/span><button type="button" class="sbtn" id="sBundleExport" data-i18n="bundle\.export">Export setup…<\/button><button type="button" class="sbtn" id="sBundleImport" data-i18n="bundle\.import">Import setup…<\/button><input type="file" id="sBundleFile" accept="\.json,application\/json" hidden><span class="fnote" data-i18n="bundle\.note">[^<]*never holds API keys, passwords, folder paths or privacy rules\.<\/span><span class="fnote" id="sBundleMsg" role="status"><\/span><\/div>/.test(PAGE), "");
    check("Settings script: Export downloads the bundle as a Blob; Import reads the file, refuses bad JSON, posts it, and applies the look, skin and diff choice at once before refreshing the fields",
      /api\("\/api\/bundle\/export"\)/.test(SCRIPT_SETTINGS) && /new Blob\(\[JSON\.stringify\(j\.bundle, null, 2\) \+ "\\n"\], \{ type: "application\/json" \}\)/.test(SCRIPT_SETTINGS) && /a\.download = j\.filename \|\| "vitreum-setup-bundle\.json";/.test(SCRIPT_SETTINGS)
      && /\$\("sBundleImport"\)\.onclick = \(\) => \{ \$\("sBundleFile"\)\.value = ""; \$\("sBundleFile"\)\.click\(\); \};/.test(SCRIPT_SETTINGS) && /catch \(e\) \{ msg\("sBundleMsg", t\("bundle\.badJson"\), "err"\); return; \}/.test(SCRIPT_SETTINGS)
      && /postJson\("\/api\/bundle\/import", \{ bundle \}\)/.test(SCRIPT_SETTINGS) && /applyTheme\(c\.theme\); palPreview\(c\.customPalette\); document\.documentElement\.dataset\.vdiff = /.test(SCRIPT_SETTINGS)
      && /\$\("skinCss"\)\.textContent = j\.skinCss \|\| "";/.test(SCRIPT_SETTINGS) && /await loadSettings\(\); setDraft = clone\(SET\.config\); fillGeneral\(\);/.test(SCRIPT_SETTINGS), "");
    const loc = path.join(HERE, "locales"), files = readdirSync(loc).filter((f) => f.endsWith(".json")), en = JSON.parse(readFileSync(path.join(loc, "en.json"), "utf8")), lost = [];
    const ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(",");
    for (const f of files) { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8")); for (const k of KEYS) if (typeof d[k] !== "string" || !d[k].trim() || ph(d[k]) !== ph(en[k])) lost.push(`${f}:${k}`); }
    const asked = [...new Set([...SCRIPT_SETTINGS.matchAll(/["'](bundle\.\w+)["']/g), ...PAGE.matchAll(/data-i18n="(bundle\.\w+)"/g)].map((m) => m[1]))].filter((k) => !(k in en));
    check(`words: all ${KEYS.length} bundle.* words are in all ${files.length} language files with the same {placeholders}, and every one the page asks for exists`, files.length === 13 && !lost.length && !asked.length, lost.concat(asked).join(", "));
    const kb = (f) => statSync(path.join(HERE, f)).size;
    check("sizes: workshop_bundles.mjs, the settings API and script, and the dialogs at most 34 KB; workshop_page_script_core.mjs at most 30 KB",
      ["workshop_bundles.mjs", "workshop_settings_api.mjs", "workshop_page_script_settings.mjs", "workshop_page_dialogs.mjs"].every((f) => kb(f) <= 34 * 1024) && kb("workshop_page_script_core.mjs") <= 30 * 1024, `${kb("workshop_bundles.mjs")}`);
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  // ---- 5. for real: a fresh copy in a throwaway folder with presets, a key file setting and privacy words ----
  const tmp2 = mkdtempSync(path.join(os.tmpdir(), "wl-bundles-http-")), wdir = path.join(tmp2, "fresh", "Workshop"), models2 = path.join(tmp2, "Models");
  mkdirSync(path.join(wdir, "locales"), { recursive: true }); mkdirSync(models2, { recursive: true });
  for (const f of readdirSync(HERE)) if (/^workshop_.*\.mjs$|^launch_workshop_brain\.cjs$/.test(f)) copyFileSync(path.join(HERE, f), path.join(wdir, f));
  copyFileSync(path.join(HERE, "locales", "en.json"), path.join(wdir, "locales", "en.json"));
  cpSync(path.join(HERE, "skins", "amber-crt"), path.join(wdir, "skins", "amber-crt"), { recursive: true });
  for (const f of ["local-a.gguf", "lora-a.gguf", "mm.gguf", "plain.gguf", "moonbeam-7b.gguf"]) writeFileSync(path.join(models2, f), "GGUF");
  const raw2 = rawSettings(models2); delete raw2.root;
  const cfgFile = path.join(wdir, "workshop_config.json"), bakFile = path.join(wdir, "workshop_config.bak.json");
  writeFileSync(cfgFile, JSON.stringify(raw2, null, 2));
  const original = readFileSync(cfgFile, "utf8");
  const port = await new Promise((res) => { const s = http.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => res(p)); }); });
  const child = spawn(process.execPath, [path.join(wdir, "workshop_lead.mjs"), `--port=${port}`], { cwd: path.join(tmp2, "fresh"), windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
  let log = ""; child.stdout.on("data", (d) => (log += d)); child.stderr.on("data", (d) => (log += d));
  const up = await until(() => /is open on http:\/\/127\.0\.0\.1:\d+/.test(log) || child.exitCode !== null, 15000);
  const R = {};
  try {
    if (up && child.exitCode === null) {
      const base = `http://127.0.0.1:${port}`, token = ((await (await fetch(`${base}/`)).text()).match(/const TOKEN = "([0-9a-f]{48})"/) || [])[1], hd = { "x-lead-token": token, "Content-Type": "application/json" };
      const post = async (body) => { const r = await fetch(`${base}/api/bundle/import`, { method: "POST", headers: hd, body: typeof body === "string" ? body : JSON.stringify(body) }); return { status: r.status, j: await r.json().catch(() => ({})) }; };
      const ex = await fetch(`${base}/api/bundle/export`, { headers: hd }); R.ex = { status: ex.status, j: await ex.json() }; R.exText = JSON.stringify(R.ex.j);
      R.noToken = (await fetch(`${base}/api/bundle/export`)).status;
      const bundle = { ...R.ex.j.bundle, look: { ...R.ex.j.bundle.look, theme: "clean-dark", skin: "amber-crt", visualDiffs: true }, presets: R.ex.j.bundle.presets.map((p) => (p.key === "A" ? { ...p, ctx: 16384 } : p)) };
      R.dry = await post({ bundle, dryRun: true }); R.afterDry = readFileSync(cfgFile, "utf8"); R.bakAfterDry = existsSync(bakFile);
      R.bad = [await post({ bundle: { ...bundle, privacy: { companions: [] } } }), await post({ bundle: { ...bundle, look: { ...bundle.look, apiKey: "sk" } } }), await post("{ not json"), await post({ bundle: { ...bundle, version: 9 } })].map((x) => x.status);
      R.big = (await post("x".repeat(BUNDLE_MAX_BYTES + 2048))).status; R.afterBad = readFileSync(cfgFile, "utf8");
      R.real = await post({ bundle }); R.file = JSON.parse(readFileSync(cfgFile, "utf8")); R.bak = existsSync(bakFile) ? readFileSync(bakFile, "utf8") : "";
      R.html = await (await fetch(`${base}/`)).text();
    }
  } catch (e) { log += `\n(fetch: ${e.message})`; }
  finally { try { child.kill(); } catch {} }
  await until(() => child.exitCode !== null || child.signalCode !== null, 3000);
  const exB = R.ex?.j?.bundle || {};
  check("over HTTP: GET /api/bundle/export answers { ok, filename, bundle } with no path, key file, key flag or private word (a preset naming one is left out, with a note); without the page token: 403",
    R.ex?.status === 200 && R.ex.j.ok === true && R.ex.j.filename === "vitreum-setup-bundle.json" && exB.format === BUNDLE_FORMAT && !DRIVE.test(R.exText) && !R.exText.includes(models2) && !/api-key|sk-123|moonbeam|juniper|Morgan|Harbor/i.test(R.exText)
    && exB.presets?.find((p) => p.key === "A")?.model === "local-a.gguf" && R.ex.j.notes.some((n) => /Preset M/.test(n)) && R.noToken === 403, `${R.ex?.status} ${R.exText?.slice(0, 200)} ${log.slice(-300)}`);
  check("over HTTP: POST /api/bundle/import with dryRun: true answers the plan and writes nothing (no file change, no backup)",
    R.dry?.status === 200 && R.dry.j.dryRun === true && JSON.stringify(R.dry.j.summary?.presetsUpdated) === '["A","J"]' && R.afterDry === original && !R.bakAfterDry, JSON.stringify(R.dry?.j).slice(0, 300));
  check("over HTTP: privacy, a secret key, bad JSON and a wrong version are refused with 400, more than 128 KB with 413, and the settings file is untouched",
    JSON.stringify(R.bad) === "[400,400,400,400]" && R.big === 413 && R.afterBad === original, `${JSON.stringify(R.bad)} ${R.big}`);
  check("over HTTP: a real import saves with a backup of the old file, tunes preset A in place (its own model path kept), keeps privacy and the key file, and the next page shows the new look and skin",
    R.real?.status === 200 && R.real.j.dryRun === false && R.bak === original && R.file.backend.presets.find((p) => p.key === "A")?.ctx === 16384 && R.file.backend.presets.find((p) => p.key === "A")?.model === path.join(models2, "local-a.gguf")
    && JSON.stringify(R.file.privacy) === JSON.stringify(raw2.privacy) && R.file.backend.apiKeyFile === "C:\\Keys\\api-key.txt" && R.real.j.config?.theme === "clean-dark" && /^html\[data-skin="amber-crt"\]/.test(R.real.j.skinCss || "")
    && /data-theme="clean-dark" data-skin="amber-crt" data-vdiff="1">/.test(R.html || ""), `${R.real?.status} ${JSON.stringify(R.real?.j).slice(0, 300)}`);
  rmSync(tmp2, { recursive: true, force: true });
}

export { bundlesTests };
