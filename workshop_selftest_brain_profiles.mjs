// workshop_selftest_brain_profiles.mjs — 11. the self-test: Brain Profiles (Dec 5, 2026; workshop_brain_profiles.mjs).
// Made-up settings and made-up stop/save/start functions only: no brain is stopped or started, and the one settings file
// written lives in a throwaway folder (never Workshop\workshop_config.json).
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { BACKENDS, ConfigError, DEFAULT_URLS, buildConfig, fenceProfile, profileKey } from "./workshop_config.mjs";
import { merge, sanitized, saveConfig } from "./workshop_config_store.mjs";
import { PROFILE_BACKENDS, PROFILE_DEFAULT_URLS, activeProfileId, applyProfileToConfig, checkProfiles, normalizeProfiles, profilesForPage, resolveProfile, sanitizeProfile, swapBrainProfile } from "./workshop_brain_profiles.mjs";
import { PAGE } from "./workshop_page.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const APP = "Q:\\Bench\\Workshop";                                            // a made-up app folder: root Q:\Bench
const throwsOf = (fn) => { try { fn(); return null; } catch (e) { return e; } };
const presetOf = (key, label, sampling = {}) => ({ key, label, model: `Q:\\Models\\made-up-${key.toLowerCase()}.gguf`, gpus: "0", ctx: 32768, tensorSplit: "", loras: [], kvQuant: "q8_0", nCpuMoe: 0, flashAttn: true, gpuLayers: 99, enableThinking: null, sampling, extraArgs: [], auto: true, minFreeMB: 0 });
// a made-up settings file: three presets, an API key file, privacy lists and protected folders that a swap must never touch
const RAW = () => ({
  setupComplete: true, workspaceName: "Made-up Bench",
  folders: { app: "Workshop", code: "Program", archive: "Archive", allowed: ["Program", "Workshop", "Archive"], noWrite: ["Program\\node_modules"], protect: ["Program\\data"] },
  privacy: { basePrivate: true, companions: ["maddie"], extraPrivateWords: ["sealedbox"], extraPrivateFolderWords: ["notebook"], customPrivateFolders: [] },
  backend: { type: "llamacpp", baseUrl: "http://127.0.0.1:28505", apiKeyFile: "Q:\\Keys\\made-up-key.txt", llamaServer: "Q:\\Engine\\llama-server.exe", preset: "Q4",
    presets: [presetOf("Q4", "Big dual-card", { temp: 0.7, top_p: 0.9 }), presetOf("Q1", "Small single-card", { temp: 0.6, min_p: 0.05 }), presetOf("S0", "Scout", {})] },
});

async function brainProfilesTests(check) {
  // ---- the same four kinds of brain, and the same default addresses, as workshop_config.mjs ----
  check("profiles: the module's kinds of brain and default addresses are workshop_config.mjs's own", JSON.stringify(PROFILE_BACKENDS) === JSON.stringify(BACKENDS) && JSON.stringify(PROFILE_DEFAULT_URLS) === JSON.stringify(DEFAULT_URLS), JSON.stringify(PROFILE_BACKENDS));

  // ---- 1) the sanitizer: valid profiles in, wrong ids and backends out, secrets stripped ----
  const good = sanitizeProfile({ id: "q4-dual", name: "Q4 Dual-3090Ti", group: "Local GPU", backend: "llamacpp", preset: "Q4", sampling: { temperature: 0.4, "top-p": 0.8 } });
  check("profiles 1: a valid llama.cpp profile is kept as is ('temperature' read as temp, 'top-p' as top_p)", JSON.stringify(good.profile) === JSON.stringify({ id: "q4-dual", name: "Q4 Dual-3090Ti", group: "Local GPU", backend: "llamacpp", preset: "Q4", model: "", baseUrl: "", sampling: { temp: 0.4, top_p: 0.8 } }) && !good.dropped.length, JSON.stringify(good));
  const cloud = sanitizeProfile({ id: "cloud", name: "Cloud Fallback", group: "Cloud", backend: "openai", model: "made-up-model", baseUrl: "https://api.example.invalid/v1/" });
  check("profiles 1: a cloud profile is kept ('openai' read as openai-compat, its address tidied)", cloud.profile.backend === "openai-compat" && cloud.profile.baseUrl === "https://api.example.invalid/v1" && cloud.profile.model === "made-up-model" && !cloud.dropped.length, JSON.stringify(cloud));
  const badIds = ["Q4", "../x", "", "a b", "x".repeat(41), "preset:Q4", "con/x", 7, null];
  const idErrs = badIds.map((id) => throwsOf(() => sanitizeProfile({ id, backend: "llamacpp" })));
  check(`profiles 1: wrong ids are refused (${badIds.length}: capitals, .., empty, spaces, 41 characters, the preset: names, slashes, not text)`, idErrs.every((e) => e && /id must be/.test(e.message)), idErrs.map((e) => (e ? "refused" : "KEPT")).join(" "));
  const beErrs = ["gpt", "", "LLAMACPP", "openai-compat ", undefined].map((backend) => throwsOf(() => sanitizeProfile({ id: "x", backend })));
  check("profiles 1: wrong backends are refused", beErrs.every((e) => e && /backend must be one of/.test(e.message)), beErrs.map((e) => (e ? "refused" : "KEPT")).join(" "));
  const leaky = { id: "leaky", name: "Leaky", backend: "openai-compat", baseUrl: "https://api.example.invalid/v1", model: "m", apiKey: "sk-made-up-0000", keyFile: "Q:\\Keys\\k.txt", token: "tok-made-up", apiKeyFile: "Q:\\Keys\\k2.txt", accessToken: "x", sampling: { token: "y" } };
  const st = sanitizeProfile(leaky), stText = JSON.stringify(st.profile);
  check("profiles 1: apiKey, keyFile, token (and apiKeyFile, accessToken) are stripped, the rest of the profile kept", ["apiKey", "keyFile", "token", "apiKeyFile", "accessToken"].every((k) => st.dropped.includes(k)) && !/sk-made-up|tok-made-up|Keys|apiKey|keyFile|token/i.test(stText) && st.profile.model === "m" && st.profile.id === "leaky", stText + " dropped " + st.dropped.join());
  const norm = normalizeProfiles([leaky, { id: "bad id", backend: "llamacpp" }, { id: "x", backend: "nope" }, { id: "q4-dual", backend: "llamacpp", preset: "Q4" }, { id: "q4-dual", backend: "ollama" }], RAW().backend.presets);
  check("profiles 1: normalizeProfiles keeps the good ones (secrets stripped), leaves out wrong ids, wrong backends and a second copy of an id", norm.map((p) => p.id).join() === "leaky,q4-dual" && !/sk-made-up|tok-made-up|Keys/.test(JSON.stringify(norm)), JSON.stringify(norm));
  const strictSecret = throwsOf(() => checkProfiles([{ id: "c", backend: "openai-compat", baseUrl: "https://api.example.invalid/v1", apiKey: "sk-made-up" }]));
  const cfgSecret = throwsOf(() => buildConfig({ ...RAW(), profiles: [{ id: "c", backend: "ollama", token: "made-up" }] }, APP));
  const cfgUnknown = throwsOf(() => buildConfig({ ...RAW(), profiles: [{ id: "c", backend: "ollama", colour: "red" }] }, APP));
  check("profiles 1: in workshop_config.json a secret or an unknown field refuses the file with the reason (never quietly dropped)", strictSecret && /never holds API keys/.test(strictSecret.message) && cfgSecret instanceof ConfigError && /profiles\[0\]\.token/.test(cfgSecret.message) && cfgUnknown instanceof ConfigError && /unknown setting "colour"/.test(cfgUnknown.message), `${strictSecret?.message} | ${cfgSecret?.message} | ${cfgUnknown?.message}`);
  const others = [
    ["a model that is a file path", { id: "p", backend: "ollama", model: "C:\\Models\\x.gguf" }, /not a file path/],
    ["a preset on an Ollama profile", { id: "p", backend: "ollama", preset: "Q4" }, /llama\.cpp profiles only/],
    ["sampling on a cloud profile", { id: "p", backend: "openai-compat", baseUrl: "https://api.example.invalid/v1", sampling: { temp: 1 } }, /llama\.cpp profiles only/],
    ["an address with a name and password", { id: "p", backend: "openai-compat", baseUrl: "https://me:pw@api.example.invalid/v1" }, /no name, password/],
    ["a llama.cpp address off this PC", { id: "p", backend: "llamacpp", baseUrl: "http://10.0.0.5:28505" }, /on this PC/],
    ["top_k that is not whole", { id: "p", backend: "llamacpp", preset: "Q4", sampling: { top_k: 2.5 } }, /top_k must be/],
    ["max_tokens (no such setting; not mistaken for a secret)", { id: "p", backend: "llamacpp", preset: "Q4", sampling: { max_tokens: 512 } }, /unknown setting "max_tokens"/],
    ["the same id twice", [{ id: "p", backend: "ollama" }, { id: "p", backend: "lmstudio" }], /same id|two profiles/],
  ].map(([what, p, re]) => [what, throwsOf(() => checkProfiles(Array.isArray(p) ? p : [p])), re]);
  check(`profiles 1: the settings file's other wrong values are refused with the reason (${others.length})`, others.every(([, e, re]) => e && re.test(e.message)), others.filter(([, e, re]) => !(e && re.test(e.message))).map(([w, e]) => `${w}: ${e ? e.message : "accepted"}`).join(" | "));

  // ---- 2) no saved profiles: the llama.cpp presets, as read-only profiles ----
  const presets = RAW().backend.presets, v = normalizeProfiles([], presets), vu = normalizeProfiles(undefined, presets);
  check("profiles 2: no saved profiles (empty or missing) -> one read-only profile per llama.cpp preset (preset:<key>)", v.map((p) => p.id).join() === "preset:Q4,preset:Q1,preset:S0" && v.every((p) => p.virtual === true && p.backend === "llamacpp") && v[0].name === "Q4 · Big dual-card" && JSON.stringify(vu) === JSON.stringify(v), JSON.stringify(v));
  const vcfg = buildConfig(RAW(), APP), page = profilesForPage(vcfg);
  check("profiles 2: an existing settings file with no profiles works unchanged (profiles [] and activeProfile \"\"), and the page gets the presets with the current one active", JSON.stringify(vcfg.profiles) === "[]" && vcfg.activeProfile === "" && page.profiles.length === 3 && page.activeProfile === "preset:Q4" && page.profiles.every((p) => !("baseUrl" in p) && !("sampling" in p)), JSON.stringify(page));
  check("profiles 2: resolveProfile finds preset:<key> (any case), and a saved profile by id; nothing for an unknown one", resolveProfile(RAW(), "preset:q1")?.preset === "Q1" && resolveProfile({ ...RAW(), profiles: [{ id: "small", backend: "llamacpp", preset: "Q1" }] }, "small")?.preset === "Q1" && resolveProfile(RAW(), "preset:ZZ") === null && resolveProfile(RAW(), "nobody") === null, "");
  const saved = normalizeProfiles([{ id: "small", backend: "llamacpp", preset: "Q1" }, { id: "gone", backend: "llamacpp", preset: "X9" }], presets);
  check("profiles 2: once a profile is saved the presets are not listed too; a profile whose preset was deleted is marked missing", saved.length === 2 && saved.every((p) => !p.virtual) && saved[1].missing === true && !saved[0].missing, JSON.stringify(saved));

  // ---- 3) applying a profile: backend, preset and sampling change; nothing else does ----
  const raw0 = RAW(), before = buildConfig(raw0, APP);
  const small = { id: "small", name: "Q1 Single-GPU", group: "Local GPU", backend: "llamacpp", preset: "Q1", sampling: { temp: 0.3 } };
  const patch1 = applyProfileToConfig(raw0, small), after1 = buildConfig(merge(raw0, patch1), APP);
  const p1 = (c, k) => c.backend.presets.find((p) => p.key === k);
  check("profiles 3: a llama.cpp profile sets activeProfile, the preset, and only that preset's sampling (the rest of its sampling kept)", after1.activeProfile === "small" && after1.backend.type === "llamacpp" && after1.backend.preset === "Q1" && JSON.stringify(p1(after1, "Q1").sampling) === JSON.stringify({ temp: 0.3, min_p: 0.05 }), JSON.stringify(after1.backend.presets.map((p) => [p.key, p.sampling])));
  check("profiles 3: the other presets, the API key file, llama-server, the folders and the privacy lists are untouched", JSON.stringify(p1(after1, "Q4")) === JSON.stringify(p1(before, "Q4")) && JSON.stringify(p1(after1, "S0")) === JSON.stringify(p1(before, "S0")) && after1.backend.apiKeyFile === before.backend.apiKeyFile && after1.backend.llamaServer === before.backend.llamaServer
    && JSON.stringify(after1.folders) === JSON.stringify(before.folders) && JSON.stringify(after1.privacy) === JSON.stringify(before.privacy) && profileKey(fenceProfile(after1)) === profileKey(fenceProfile(before)), "something else changed");
  check("profiles 3: the patch names only activeProfile and backend (type, preset, presets) — no key file, folders or privacy", JSON.stringify(Object.keys(patch1)) === '["activeProfile","backend"]' && Object.keys(patch1.backend).sort().join() === "preset,presets,type", JSON.stringify(patch1));
  const olla = applyProfileToConfig(raw0, { id: "olla", backend: "ollama", model: "made-up:8b" }), after2 = buildConfig(merge(raw0, olla), APP);
  check("profiles 3: an Ollama profile moves to Ollama's own address and model; every llama.cpp preset and the key file stay for the way back", after2.backend.type === "ollama" && after2.backend.baseUrl === DEFAULT_URLS.ollama && after2.backend.model === "made-up:8b" && JSON.stringify(after2.backend.presets) === JSON.stringify(before.backend.presets) && after2.backend.apiKeyFile === before.backend.apiKeyFile && !("presets" in olla.backend), JSON.stringify(olla));
  const raw2 = merge(raw0, olla), back = buildConfig(merge(raw2, applyProfileToConfig(raw2, resolveProfile(raw2, "preset:S0"))), APP);
  check("profiles 3: back to llama.cpp from Ollama: llama.cpp's own address, the preset picked, no sampling written for a preset profile", back.backend.type === "llamacpp" && back.backend.baseUrl === DEFAULT_URLS.llamacpp && back.backend.preset === "S0" && back.activeProfile === "preset:S0" && JSON.stringify(back.backend.presets) === JSON.stringify(before.backend.presets), JSON.stringify(back.backend).slice(0, 200));
  check("profiles 3: a profile whose preset is gone is refused before anything changes", /no longer|no llama\.cpp preset/.test(throwsOf(() => applyProfileToConfig(raw0, saved[1]))?.message || ""), "accepted");

  // the settings store: profiles saved with the rest of the file (a throwaway file), a secret refused with nothing written
  const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-profiles-")), file = path.join(dir, "workshop_config.json");
  try {
    writeFileSync(file, JSON.stringify(RAW(), null, 2));
    const r = saveConfig({ profiles: [{ id: "small", name: "Q1 Single-GPU", group: "Local GPU", backend: "llamacpp", preset: "Q1", model: "", baseUrl: "", sampling: {} }], activeProfile: "small" }, { file, appDir: APP, apply: false, running: before });
    const onDisk = JSON.parse(readFileSync(file, "utf8"));
    check("profiles store: profiles and activeProfile are saved through saveConfig; presets, key file and privacy are as they were", r.config.profiles.length === 1 && onDisk.activeProfile === "small" && JSON.stringify(onDisk.backend.presets) === JSON.stringify(RAW().backend.presets) && onDisk.backend.apiKeyFile === RAW().backend.apiKeyFile && JSON.stringify(onDisk.privacy) === JSON.stringify(RAW().privacy), JSON.stringify(onDisk).slice(0, 200));
    const text0 = readFileSync(file, "utf8"), e = throwsOf(() => saveConfig({ profiles: [{ id: "c", backend: "openai-compat", baseUrl: "https://api.example.invalid/v1", apiKey: "sk-made-up" }] }, { file, appDir: APP, apply: false, running: before }));
    check("profiles store: a profile holding an API key is refused (ConfigError) and the file is not touched", e instanceof ConfigError && readFileSync(file, "utf8") === text0, e ? e.message : "saved");
    const view = sanitized(buildConfig({ ...RAW(), profiles: [{ id: "c", backend: "openai-compat", baseUrl: "https://api.example.invalid/v1" }] }, APP));
    check("profiles store: GET /api/config's view carries profiles and activeProfile, and never the key itself", Array.isArray(view.profiles) && view.profiles[0].id === "c" && typeof view.activeProfile === "string" && !("apiKey" in view.profiles[0]) && view.backend.apiKeyFile === RAW().backend.apiKeyFile, JSON.stringify(view.profiles));
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }

  // ---- 4) 5) 6) swapping, with made-up stop / save / start ----
  const world = (o = {}) => {
    const ev = []; let cfg = o.raw || { ...RAW(), profiles: [{ id: "small", name: "Q1 Single-GPU", backend: "llamacpp", preset: "Q1", sampling: { temp: 0.3 } }, { id: "olla", name: "Local Ollama", backend: "ollama", model: "made-up:8b" },
      { id: "cloud", name: "Cloud Fallback", backend: "openai-compat", baseUrl: "https://api.example.invalid/v1", model: "m" }] };
    return { ev, get cfg() { return cfg; }, deps: {
      readCfg: () => { ev.push("read"); return JSON.parse(JSON.stringify(cfg)); },
      isBusy: () => !!o.busy, isBrainRunning: o.running === undefined ? undefined : async () => o.running,
      stopBrain: async () => { ev.push("stop"); return { stopped: [4242] }; },
      saveCfg: async (patch) => { ev.push(`save:${patch.backend.type}:${patch.backend.preset ?? ""}`); if (o.saveFails) throw o.saveFails; cfg = merge(cfg, patch); },
      startBrain: async (k) => { ev.push(`start:${k}`); if (o.startFails) throw new Error("launcher not found"); return { started: true, pid: 1 }; },
    } };
  };
  for (const why of ["a Coder task", "a benchmark", "a llama.cpp update"]) {
    const w = world({ busy: true, running: true }), r = await swapBrainProfile({ profileId: "small", ...w.deps });
    check(`profiles 4: refused with 409 while ${why} runs; nothing read, stopped, saved or started`, r.ok === false && r.status === 409 && !w.ev.length, JSON.stringify(r) + " " + w.ev.join());
  }
  const w5 = world({ running: true }), r5 = await swapBrainProfile({ profileId: "small", ...w5.deps });
  check("profiles 5: local llama.cpp: stopBrain, then saveCfg, then startBrain(preset), in that order", w5.ev.join(" ") === "read stop save:llamacpp:Q1 start:Q1" && r5.ok && r5.status === 200 && r5.stoppedBrain === true && r5.startedBrain === true, w5.ev.join(" ") + " " + JSON.stringify(r5));
  check("profiles 5: the answer is { ok, profile: { id, name, group, backend, preset, model }, stoppedBrain, startedBrain, note } with no address or sampling", JSON.stringify(Object.keys(r5.profile)) === '["id","name","group","backend","preset","model"]' && r5.profile.id === "small" && typeof r5.note === "string" && w5.cfg.activeProfile === "small", JSON.stringify(r5));
  const w5b = world({ running: true }), r5b = await swapBrainProfile({ profileId: "olla", ...w5b.deps });
  const w5c = world({ running: true }), r5c = await swapBrainProfile({ profileId: "cloud", ...w5c.deps });
  check("profiles 5: Ollama and cloud profiles: the Workshop's brain is stopped and the settings saved, but nothing is started (started: false, with a note)", w5b.ev.join(" ") === "read stop save:ollama:" && w5c.ev.join(" ") === "read stop save:openai-compat:" && r5b.ok && r5c.ok && r5b.startedBrain === false && r5c.startedBrain === false && !!r5b.note && !!r5c.note, `${w5b.ev.join(" ")} | ${w5c.ev.join(" ")}`);
  const w5d = world({ running: false }), r5d = await swapBrainProfile({ profileId: "preset:S0", ...w5d.deps });
  check("profiles 5: no brain running: nothing is stopped; saved, then started with the preset (a preset:<key> profile)", w5d.ev.join(" ") === "read save:llamacpp:S0 start:S0" && r5d.ok && r5d.stoppedBrain === false && w5d.cfg.activeProfile === "preset:S0", w5d.ev.join(" "));
  const bad = new ConfigError("made-up refusal"), w5e = world({ running: true, saveFails: bad }), r5e = await swapBrainProfile({ profileId: "small", ...w5e.deps });
  const w5f = world({ running: true, startFails: true }), r5f = await swapBrainProfile({ profileId: "small", ...w5f.deps });
  check("profiles 5: a refused save answers 400 and starts nothing; a start that fails answers 500, saying the profile was saved", r5e.status === 400 && !w5e.ev.some((x) => x.startsWith("start")) && r5f.status === 500 && r5f.saved === true && /saved/.test(r5f.error), `${JSON.stringify(r5e)} | ${JSON.stringify(r5f)}`);
  const w6 = world({ running: true }), r6 = await swapBrainProfile({ profileId: "nobody", ...w6.deps });
  const w6b = world({ running: true }), r6b = await swapBrainProfile({ profileId: "preset:ZZ", ...w6b.deps });
  check("profiles 6: an unknown profile id answers 404, and the running brain is not stopped (nothing saved or started)", r6.status === 404 && r6.ok === false && w6.ev.join() === "read" && r6b.status === 404 && w6b.ev.join() === "read", `${JSON.stringify(r6)} ${w6.ev.join()}`);
  const w6c = world({ running: true }), r6c = await swapBrainProfile({ profileId: "../etc", ...w6c.deps });
  check("profiles 6: an id that is not a profile id at all answers 400 before anything is read", r6c.status === 400 && !w6c.ev.length, JSON.stringify(r6c));
  // ---- the server, the page and the words ----
  const srv = readFileSync(path.join(HERE, "workshop_server.mjs"), "utf8"), mod = readFileSync(path.join(HERE, "workshop_brain_profiles.mjs"), "utf8");
  check("profiles server: POST /api/brain/swap is wired (409 while a task, benchmark, update or another swap runs; stopBrain is the Workshop's own stopBrainAndLibrarian; saveConfig saves)", /u\.pathname === "\/api\/brain\/swap"/.test(srv) && /if \(swapBusy\) return json\(409/.test(srv) && /isBusy: \(\) => !!active \|\| benchBusy \|\| engineBusy/.test(srv)
    && /stopBrain: stopBrainAndLibrarian, startBrain/.test(srv) && /saveCfg: \(patch\) => saveConfig\(patch\)/.test(srv) && /profiles: pr\.profiles, activeProfile: pr\.activeProfile/.test(srv), "a piece of the route is missing");
  check("profiles server: brain cleanup on exit tracks mutable ownership — brainOwned starts from BRAIN_OWNED, startBrain marks a spawned llamacpp as owned, shutdown stops only the owned port, and a synchronous process.on(\"exit\", …) fallback covers abrupt console exits",
    /let brainOwned = BRAIN_OWNED;/.test(srv) && /brainOwned = true;[^\n]*\n\s*return \{ started: true, pid: child\.pid \};/.test(srv)
    && /if \(brainOwned\) \{ const p = stopPortSync\(ownedBrainPort\(\)\);/.test(srv) && /function ownedBrainPort\(\)/.test(srv)
    && /process\.on\("exit", \(\) => \{ if \(!shuttingDown && brainOwned\) \{ shuttingDown = true; stopPortSync\(ownedBrainPort\(\)\); \} \}\);/.test(srv), "brain cleanup on exit is missing or wrong");
  check("profiles server: stopPortSync kills by PID only — never /IM (by image name), which would kill unrelated processes",
    !/\/IM\b/.test(srv) && /taskkill", \["\/PID", String\(pid\)/.test(srv), "a taskkill /IM slipped in");
  check("profiles server: the profile module has no imports, never kills by program name, and runs nothing itself", !/^\s*import\b/m.test(mod) && !/taskkill|child_process|execFile|spawn\(/.test(mod) && !/\bfetch\(/.test(mod), "an import or a process call");
  const plateAt = PAGE.indexOf('<header class="plate">'), header = PAGE.slice(plateAt, PAGE.indexOf("</header>", plateAt));
  check("profiles page: the LCD is the button (role, tabindex, aria-haspopup=listbox, aria-expanded) with its ▾ inside it; no select or new widget in the top bar", /<div class="lcd" id="lcd" role="button" tabindex="0" aria-haspopup="listbox" aria-expanded="false" aria-controls="brainPop"[^>]*>[\s\S]*?<i class="lcdchev" aria-hidden="true"><\/i><\/div>/.test(header) && !/<select/.test(header) && (header.match(/<button/g) || []).length === 3, "the LCD markup or the header changed");
  check("profiles page: the list (#brainPop, a listbox) sits right after the plate, starts hidden, and the switch is held while swapping", /<\/header>\n<div class="brainpop" id="brainPop" role="listbox"[^>]*hidden><\/div>/.test(PAGE) && /lcd\.classList\.add\("swapping"\)/.test(PAGE) && /b\.classList\.add\("thrown", "swapping"\); b\.disabled = true;/.test(PAGE) && /post\("\/api\/brain\/swap", \{ id: p\.id \}\)/.test(PAGE) && /if \(pendingSwap\) return throwSwap\(\);/.test(PAGE)
    && /\.breaker\.swap-armed \.ks\{transform:translateY\(2px\)\}/.test(PAGE) && /\.bpopt\.staged\{/.test(PAGE) && /@media \(prefers-reduced-motion:reduce\)\{\.breaker \.ks,\.breaker \.kimg\{transition:none\}\}/.test(PAGE), "");
  check("profiles page: Escape and a click outside close the list; Start brain sends the active profile's preset", /e\.key === "Escape" && !\$\("brainPop"\)\.hidden\) brainPopClose\(true\)/.test(PAGE) && /addEventListener\("pointerdown"[^\n]*brainPopClose\(false\)/.test(PAGE) && /api\("\/api\/start-brain", \{ method: "POST", headers: \{ "Content-Type": "application\/json" \}, body: pick \}\)/.test(PAGE), "");
  check("profiles page: a running swap no longer pulses or fades the switch's tape (the LCD's warming light shows it), and there is no SVG or picture in the new parts", !/lcdSwap/.test(PAGE) && !/\.breaker\.swapping \.bv\{[^}]*(animation|opacity)/.test(PAGE) && !/\.(brainpop|bp\w+|lcdchev)[^{}<]*\{[^}]*url\(/.test(PAGE) && !/<svg[^>]*>[^<]*<\/svg>\s*<\/div>\s*<div class="brainpop"/.test(PAGE), "");
  check("profiles page: Settings → Advanced has the Brain Profiles section (name, group, save, list) and Save sends profiles with the settings", ["pList", "pName", "pGroup", "pSave", "pCancel", "pMsg"].every((id) => PAGE.includes(`id="${id}"`)) && /profiles: \(d\.profiles \|\| \[\]\)\.map\(/.test(PAGE) && /advSafety\(\); profReset\(\);/.test(PAGE), "");
  const loc = path.join(HERE, "locales"), en = JSON.parse(readFileSync(path.join(loc, "en.json"), "utf8").replace(/^\uFEFF/, ""));
  const keys = Object.keys(en).filter((k) => /^prof\./.test(k) || /^brain\.swap/.test(k)), ph = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join();
  const files = readdirSync(loc).filter((f) => f.endsWith(".json"));
  const missing = files.flatMap((f) => { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8").replace(/^\uFEFF/, "")); return keys.filter((k) => typeof d[k] !== "string" || !d[k] || ph(d[k]) !== ph(en[k])).map((k) => `${f}:${k}`); });
  const asked = [...new Set([...PAGE.matchAll(/\bt\("((?:prof|brain\.swap)[\w.]*)"/g), ...PAGE.matchAll(/data-i18n(?:-aria)?="((?:prof|brain\.swap)[\w.]*)"/g)].map((m) => m[1]))].filter((k) => !(k in en));
  check(`profiles words: all ${keys.length} prof.* / brain.swap* words are in all ${files.length} language files with the same {placeholders}, and every one the page asks for exists`, keys.length === 36 && files.length === 13 && !missing.length && !asked.length, missing.concat(asked).join(", "));
}

export { RAW, brainProfilesTests, presetOf };
