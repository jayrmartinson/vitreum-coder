// workshop_brain_profiles.mjs — Brain Profiles: named, secret-free brain setups (Dec 5, 2026). Part of the Workshop Lead.
// No imports at all: workshop_config.mjs checks the "profiles" list in workshop_config.json with checkProfiles() below, the
// server lists them for the page and swaps brains with swapBrainProfile(), and the self-test drives every piece with
// made-up settings and made-up stop/save/start functions.
//
// A profile is { id, name, group, backend, preset, model, baseUrl, sampling }:
//   id        a short slug, [a-z0-9_-]{1,40}, unique in the list
//   name      what the LCD's list shows ("Q4 Dual-3090Ti", "Cloud Fallback")
//   group     an optional heading in that list ("Local GPU", "Cloud")
//   backend   llamacpp | ollama | lmstudio | openai-compat (the same four as workshop_config.mjs; "openai" is read as
//             openai-compat)
//   preset    llama.cpp only: a preset key from backend.presets ("Q4", "S0"); empty = the launcher's own pick
//   model     Ollama / LM Studio / custom API only: the model name the server knows ("qwen3:8b") — never a file path
//   baseUrl   optional, not llama.cpp's own: where that server answers (plain http(s), no name, password or ?query)
//   sampling  llama.cpp only: temp, top_p, top_k, min_p, repeat_penalty, presence_penalty ("temperature" is read as
//             temp); written into that preset's own sampling when the profile is applied
// A profile never holds a secret: apiKey, apiKeyFile, keyFile, token, password and the like are refused in the settings
// file (checkProfiles) and stripped anywhere else (sanitizeProfile), so a profile list is always safe to export. The API key
// file stays where it is, in backend.apiKeyFile, and switching profiles never removes it.
// With no saved profiles, the llama.cpp presets already in the settings are offered as read-only profiles
// ("preset:<key>"), so one-click switching works on an existing workshop_config.json without changing it first.

const PROFILE_BACKENDS = Object.freeze(["llamacpp", "ollama", "lmstudio", "openai-compat"]);
const BACKEND_ALIASES = Object.freeze({ openai: "openai-compat" });
// where each kind of brain answers when nothing else is set (the same as workshop_config.mjs's DEFAULT_URLS; the self-test compares them)
const PROFILE_DEFAULT_URLS = Object.freeze({ llamacpp: "http://127.0.0.1:28505", ollama: "http://127.0.0.1:11434/v1", lmstudio: "http://127.0.0.1:1234/v1", "openai-compat": "" });
const SAMPLING_LIMITS = Object.freeze({ temp: [0, 5], top_p: [0, 1], top_k: [0, 1000], min_p: [0, 1], repeat_penalty: [0, 2], presence_penalty: [-2, 2] });   // as workshop_config.mjs
const SAMPLING_ALIASES = Object.freeze({ temperature: "temp" });
const PROFILE_KEYS = Object.freeze(["id", "name", "group", "backend", "preset", "model", "baseUrl", "sampling"]);
const ID_RE = /^[a-z0-9_-]{1,40}$/;
const VIRTUAL_RE = /^preset:[A-Za-z0-9]{1,8}$/;
const PRESET_RE = /^[A-Za-z0-9]{1,8}$/;
const MAX_PROFILES = 32;
// any field that names key material, wherever it sits in a profile (apiKey, api_key_file, keyFile, token, accessToken…)
const SECRET_RE = /(api[_-]?key|key[_-]?file|token$|secret|password|passwd|credential|bearer|authorization|cookie)/i;   // "max_tokens" is not one
const LOOPBACK = ["127.0.0.1", "localhost", "[::1]"];

class ProfileError extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isSecretKey = (k) => SECRET_RE.test(String(k));
// a full path on this PC or anywhere (C:\…, \\server\…, /home/…, ~/…, or a climb with ..): never inside a profile
const looksLikePath = (v) => /^[A-Za-z]:[\\/]/.test(v) || /^[\\/]/.test(v) || /^~[\\/]/.test(v) || /(^|[\\/])\.\.([\\/]|$)/.test(v);
const text = (v, max) => typeof v === "string" && v.length <= max && !/[\u0000-\u001f\u007f]/.test(v);

// one field at a time; each answer is [value] when good, or a reason (string) when not
function fieldId(v) { return typeof v === "string" && ID_RE.test(v) ? [v] : `id must be a short slug of a-z, 0-9, _ and - (1 to 40 characters), got ${JSON.stringify(v)}`; }
function fieldBackend(v) {
  const b = typeof v === "string" ? (BACKEND_ALIASES[v] || v) : v;
  return PROFILE_BACKENDS.includes(b) ? [b] : `backend must be one of ${PROFILE_BACKENDS.join(", ")} (got ${JSON.stringify(v)})`;
}
function fieldName(v, id) {
  if (v === undefined || v === null || v === "") return [id];
  return text(v, 60) && v.trim() ? [v.trim()] : "name must be plain text of at most 60 characters";
}
function fieldGroup(v) { if (v === undefined || v === null) return [""]; return text(v, 40) ? [v.trim()] : "group must be plain text of at most 40 characters"; }
function fieldPreset(v, backend) {
  if (v === undefined || v === null || v === "") return [""];
  if (backend !== "llamacpp") return "preset is for llama.cpp profiles only";
  return typeof v === "string" && PRESET_RE.test(v) ? [v] : `preset must be a preset key like Q4 (got ${JSON.stringify(v)})`;
}
function fieldModel(v, backend) {
  if (v === undefined || v === null || v === "") return [""];
  if (backend === "llamacpp") return "model is for Ollama, LM Studio and custom API profiles (a llama.cpp profile picks its model through its preset)";
  if (!text(v, 200)) return "model must be plain text of at most 200 characters";
  if (looksLikePath(v)) return "model must be the name the server knows, not a file path";
  return [v.trim()];
}
function fieldUrl(v, backend) {
  if (v === undefined || v === null || v === "") return [""];
  if (!text(v, 200)) return "baseUrl must be a web address of at most 200 characters";
  let u; try { u = new URL(v); } catch { return `baseUrl is not a web address: ${JSON.stringify(v)}`; }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.search || u.hash) return "baseUrl must be a plain http(s) address with no name, password or ?query";
  const p = u.pathname.replace(/\/+$/, "");
  if (backend === "llamacpp" && (p || !LOOPBACK.includes(u.hostname))) return "a llama.cpp profile's address must be on this PC with no path, like http://127.0.0.1:28505";
  if ((backend === "ollama" || backend === "lmstudio") && !["", "/v1"].includes(p)) return `baseUrl: give ${backend === "ollama" ? "Ollama" : "LM Studio"}'s own address, like ${PROFILE_DEFAULT_URLS[backend]}`;
  return [`${u.protocol}//${u.host}${p}`];
}
// sampling: [clean, dropped keys] (lenient) — strict callers turn the first problem into an error
function fieldSampling(v, backend) {
  if (v === undefined || v === null) return { out: {}, problems: [] };
  if (!isObj(v)) return { out: {}, problems: ["sampling must be a set of \"name\": number pairs"] };
  const out = {}, problems = [];
  for (const [k0, x] of Object.entries(v)) {
    const k1 = k0.replace(/-/g, "_"), k = SAMPLING_ALIASES[k1] || k1, lim = SAMPLING_LIMITS[k];
    if (isSecretKey(k0)) { problems.push({ key: k0, why: `sampling.${k0}: a profile never holds API keys, key files or tokens`, secret: true }); continue; }
    if (!lim) { problems.push({ key: k0, why: `sampling: unknown setting "${k0}" (known: ${Object.keys(SAMPLING_LIMITS).join(", ")})` }); continue; }
    if (typeof x !== "number" || !(x >= lim[0] && x <= lim[1]) || (k === "top_k" && !Number.isInteger(x))) { problems.push({ key: k0, why: `sampling.${k} must be a number from ${lim[0]} to ${lim[1]}` }); continue; }
    out[k] = x;
  }
  if (Object.keys(out).length && backend !== "llamacpp") return { out: {}, problems: [...problems, { key: "sampling", why: "sampling is for llama.cpp profiles only (it is written into the preset)" }] };
  return { out, problems };
}

// one profile -> { profile, dropped } (lenient: secret, unknown and wrong optional fields are left out and named in dropped).
// A profile with no usable id or backend cannot be kept: ProfileError.
function sanitizeProfile(raw) {
  if (!isObj(raw)) throw new ProfileError("a profile must be a set of settings");
  const dropped = [];
  for (const k of Object.keys(raw)) if (!PROFILE_KEYS.includes(k)) dropped.push(k);
  const must = (r) => { if (typeof r === "string") throw new ProfileError(r); return r[0]; };
  const id = must(fieldId(raw.id)), backend = must(fieldBackend(raw.backend));
  const keep = (r, k, empty) => { if (typeof r === "string") { dropped.push(k); return empty; } return r[0]; };
  const s = fieldSampling(raw.sampling, backend);
  for (const p of s.problems) dropped.push(p.key === "sampling" ? "sampling" : `sampling.${p.key}`);
  const profile = {
    id, name: keep(fieldName(raw.name, id), "name", id), group: keep(fieldGroup(raw.group), "group", ""), backend,
    preset: keep(fieldPreset(raw.preset, backend), "preset", ""), model: keep(fieldModel(raw.model, backend), "model", ""),
    baseUrl: keep(fieldUrl(raw.baseUrl, backend), "baseUrl", ""), sampling: s.out,
  };
  return { profile, dropped: [...new Set(dropped)] };
}

// the settings file's list, strictly (workshop_config.mjs): a secret, an unknown field or a wrong value refuses the whole
// file with the reason, the same as every other setting (a typo must never be quietly dropped)
function checkProfiles(list, where = "profiles") {
  if (!Array.isArray(list)) throw new ProfileError(`${where} must be a list`);
  if (list.length > MAX_PROFILES) throw new ProfileError(`${where} has more than ${MAX_PROFILES} entries`);
  const seen = new Set();
  return list.map((raw, i) => {
    const w = `${where}[${i}]`;
    if (!isObj(raw)) throw new ProfileError(`${w} must be a set of settings`);
    for (const k of Object.keys(raw)) {
      if (isSecretKey(k)) throw new ProfileError(`${w}.${k}: a profile never holds API keys, key files or tokens (the key file stays in backend.apiKeyFile)`);
      if (!PROFILE_KEYS.includes(k)) throw new ProfileError(`${w}: unknown setting "${k}" (known: ${PROFILE_KEYS.join(", ")})`);
    }
    const one = (r, k) => { if (typeof r === "string") throw new ProfileError(`${w}${k ? "." + k : ""}: ${r}`); return r[0]; };
    const id = one(fieldId(raw.id)), backend = one(fieldBackend(raw.backend));
    if (seen.has(id)) throw new ProfileError(`${w}: two profiles have the id "${id}"`);
    seen.add(id);
    const s = fieldSampling(raw.sampling, backend);
    if (s.problems.length) throw new ProfileError(`${w}.${s.problems[0].why}`);
    return { id, name: one(fieldName(raw.name, id), "name"), group: one(fieldGroup(raw.group), "group"), backend, preset: one(fieldPreset(raw.preset, backend), "preset"),
      model: one(fieldModel(raw.model, backend), "model"), baseUrl: one(fieldUrl(raw.baseUrl, backend), "baseUrl"), sampling: s.out };
  });
}
const checkActiveProfile = (v) => {
  if (v === undefined || v === null || v === "") return "";
  if (typeof v === "string" && (ID_RE.test(v) || VIRTUAL_RE.test(v))) return v;
  throw new ProfileError(`activeProfile must be a profile id like "q4-dual" or "preset:Q4" (got ${JSON.stringify(v)})`);
};

const presetList = (presets) => (Array.isArray(presets) ? presets.filter((p) => isObj(p) && typeof p.key === "string" && PRESET_RE.test(p.key)) : []);
const findPreset = (presets, key) => presetList(presets).find((p) => p.key.toUpperCase() === String(key || "").toUpperCase()) || null;
function virtualProfile(p) {
  const label = typeof p.label === "string" ? p.label.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 60) : "";
  return { id: `preset:${p.key}`, name: label ? `${p.key} · ${label}` : p.key, group: "", backend: "llamacpp", preset: p.key, model: "", baseUrl: "", sampling: {}, virtual: true };
}
// saved profiles, checked and secret-free (one that can't be kept is left out; the same id twice keeps the first). A llama.cpp
// profile whose preset is gone is kept and marked missing. No saved profiles: the presets, as read-only profiles.
function normalizeProfiles(rawProfiles, presets = []) {
  const out = [], seen = new Set();
  for (const raw of Array.isArray(rawProfiles) ? rawProfiles.slice(0, MAX_PROFILES) : []) {
    let p; try { p = sanitizeProfile(raw).profile; } catch { continue; }
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    if (p.backend === "llamacpp" && p.preset && !findPreset(presets, p.preset)) p.missing = true;
    out.push(p);
  }
  if (out.length) return out;
  return presetList(presets).map(virtualProfile);
}
// a saved profile by id, or "preset:<key>" (always, saved profiles or not); null when there is none
function resolveProfile(cfg, profileId) {
  const c = isObj(cfg) ? cfg : {}, presets = isObj(c.backend) ? c.backend.presets : [];
  if (typeof profileId !== "string") return null;
  if (VIRTUAL_RE.test(profileId)) { const p = findPreset(presets, profileId.slice(7)); return p ? virtualProfile(p) : null; }
  if (!ID_RE.test(profileId)) return null;
  const saved = Array.isArray(c.profiles) && c.profiles.length ? normalizeProfiles(c.profiles, presets).filter((p) => !p.virtual) : [];
  return saved.find((p) => p.id === profileId) || null;
}
// Which preset is the live llama.cpp brain running? (Dec 5, 2026 fix: the LCD's dot follows the brain that is really up, not
// only the preset Start brain would use.) brain is /api/status's own reading: { ok, model, ctx }, where model is the running
// .gguf's file name (llama-server /props model_path). Matched, case-insensitive: a preset's alias first (if a preset has one),
// then the model's file name, then the same name without its split-file suffix (-00001-of-00002) and .gguf. Two presets that
// share a model file (S0 and S, 1 and 0) are told apart by the live context size, then the remembered profile's preset,
// then backend.preset, then the list order. "" when the brain is not up or no preset matches.
const fileOf = (s) => String(s || "").trim().split(/[\\/]/).pop().toLowerCase();
const stemOf = (s) => fileOf(s).replace(/\.gguf$/, "").replace(/-\d{5}-of-\d{5}$/, "");
const sameKey = (a, b) => !!a && !!b && String(a).toUpperCase() === String(b).toUpperCase();
function livePresetKey(presets, brain, prefer = []) {
  if (!isObj(brain) || !brain.ok || typeof brain.model !== "string" || !brain.model.trim()) return "";
  const list = presetList(presets), m = brain.model.trim().toLowerCase();
  let hit = list.filter((p) => typeof p.alias === "string" && p.alias.trim() && p.alias.trim().toLowerCase() === m);
  if (!hit.length) hit = list.filter((p) => fileOf(p.model) && fileOf(p.model) === fileOf(m));
  if (!hit.length) hit = list.filter((p) => stemOf(p.model) && stemOf(p.model) === stemOf(m));
  if (hit.length > 1 && Number.isInteger(brain.ctx) && brain.ctx > 0) { const byCtx = hit.filter((p) => p.ctx === brain.ctx); if (byCtx.length) hit = byCtx; }
  if (hit.length > 1) for (const k of prefer) { const x = hit.find((p) => sameKey(p.key, k)); if (x) return x.key; }
  return hit.length ? hit[0].key : "";
}
// which profile the LCD's list marks as active:
//   llama.cpp, brain up and its model matches a preset: the saved profile on that preset (the remembered one first), or
//   preset:<key> when the presets are the list
//   otherwise (brain off, or a model no preset names): the remembered activeProfile if it is still in the list, then the
//   profile on backend.preset (the preset Start brain uses), then the profile on the first preset
//   Ollama, LM Studio, custom API: the remembered one if it matches the settings' kind and model, else the first that does
function activeProfileId(cfg, list, brain = null) {
  const c = isObj(cfg) ? cfg : {}, be = isObj(c.backend) ? c.backend : {}, type = be.type || "llamacpp";
  const ok = list.filter((p) => !p.missing), remembered = ok.find((p) => p.id === c.activeProfile) || null;
  if (type !== "llamacpp") {
    const same = (p) => p.backend === type && (!p.model || p.model === be.model);
    if (remembered && same(remembered)) return remembered.id;
    const m = ok.find(same);
    return m ? m.id : "";
  }
  const onPreset = (key) => { if (!key) return ""; const all = ok.filter((p) => p.backend === "llamacpp" && sameKey(p.preset, key)); return (remembered && all.includes(remembered) ? remembered : all[0] || {}).id || ""; };
  const liveKey = livePresetKey(be.presets, brain, [remembered && remembered.preset, be.preset]);
  if (liveKey) { const id = onPreset(liveKey); if (id) return id; }
  if (remembered) return remembered.id;
  const first = presetList(be.presets)[0];
  return onPreset(be.preset) || onPreset(first && first.key) || "";
}
// what the page is shown: no address, no sampling numbers — only what the list needs
const publicProfile = (p) => ({ id: p.id, name: p.name, group: p.group || "", backend: p.backend, preset: p.preset || "", model: p.model || "", ...(p.virtual ? { virtual: true } : {}), ...(p.missing ? { missing: true } : {}) });
// brain: /api/status's reading of the live brain ({ ok, model, ctx }), so the active dot follows the brain that is really up
function profilesForPage(cfg, brain = null) {
  const c = isObj(cfg) ? cfg : {}, presets = isObj(c.backend) ? c.backend.presets : [];
  const list = normalizeProfiles(c.profiles, presets);
  return { profiles: list.map(publicProfile), activeProfile: activeProfileId(c, list, brain), livePreset: (c.backend || {}).type === "llamacpp" || !(c.backend || {}).type ? livePresetKey(presets, brain) : "" };
}

// the change a profile makes to the settings, as a patch for saveConfig() (which merges backend into what the file holds):
// the kind of brain, its preset or model, its address, and the preset's sampling. Every other preset, the API key file, the
// folders and the privacy lists are not in the patch, so they stay exactly as they are.
function applyProfileToConfig(rawCfg, profile) {
  const raw = isObj(rawCfg) ? rawCfg : {}, be = isObj(raw.backend) ? raw.backend : {};
  if (isObj(profile) && profile.missing) throw new ProfileError(`the profile "${profile.name}" uses the preset "${profile.preset}", which is no longer in Settings → Advanced`);
  const p = isObj(profile) && profile.virtual ? profile : sanitizeProfile(profile).profile;   // re-checked: nothing secret goes into the patch
  const curType = typeof be.type === "string" ? be.type : "llamacpp", curUrl = typeof be.baseUrl === "string" ? be.baseUrl : "";
  const patch = { type: p.backend };
  if (p.baseUrl) patch.baseUrl = p.baseUrl;
  else if (p.backend !== curType) {
    // a new kind of brain answers at its own address, unless this one is a custom API (it has none to fall back on)
    if (p.backend !== "openai-compat") patch.baseUrl = PROFILE_DEFAULT_URLS[p.backend];
  }
  if (p.backend === "llamacpp") {
    const presets = Array.isArray(be.presets) ? be.presets : [];
    if (p.preset && !findPreset(presets, p.preset)) throw new ProfileError(`there is no llama.cpp preset "${p.preset}"`);
    patch.preset = p.preset ? findPreset(presets, p.preset).key : "";
    if (Object.keys(p.sampling || {}).length && p.preset) {
      patch.presets = presets.map((x) => (isObj(x) && x.key === patch.preset ? { ...x, sampling: { ...(isObj(x.sampling) ? x.sampling : {}), ...p.sampling } } : x));
    }
  } else if (p.model) patch.model = p.model;
  return { activeProfile: p.id, backend: patch };
}

// Swap the brain to a profile. Every outside effect comes in as a function, so the self-test can watch the order:
//   isBusy()          true while a Coder task, a benchmark or a llama.cpp update runs -> 409, nothing touched
//   readCfg()         what workshop_config.json holds now (raw)
//   isBrainRunning()  optional: is the Workshop's own llama.cpp brain up? (without it: the current brain is llama.cpp)
//   stopBrain()       the Workshop's own stop (its brain's port, by PID) — never anything matched by program name
//   saveCfg(patch)    the checked save (workshop_config_store.mjs saveConfig); a ConfigError comes back as 400
//   startBrain(key)   llama.cpp only, with the profile's preset; Ollama, LM Studio and custom APIs are not started here
async function swapBrainProfile({ profileId, readCfg, saveCfg, stopBrain, startBrain, isBusy, isBrainRunning = null, settleMs = 0, sleep = null }) {
  const fail = (status, error, extra = {}) => ({ ok: false, status, error, ...extra });
  if (typeof profileId !== "string" || !(ID_RE.test(profileId) || VIRTUAL_RE.test(profileId))) return fail(400, "bad profile id");
  if (isBusy && (await isBusy())) return fail(409, "A Coder task, benchmark or llama.cpp update is running; wait for it to finish (or stop it) before switching brains.");
  let raw; try { raw = await readCfg(); } catch (e) { return fail(500, `the settings can't be read (${e.message})`); }
  const profile = resolveProfile(raw, profileId);
  if (!profile) return fail(404, `there is no brain profile "${profileId}"`);
  let patch; try { patch = applyProfileToConfig(raw, profile); } catch (e) { return fail(e.status || 400, e.message); }
  const shown = publicProfile(profile);
  const curType = isObj(raw.backend) && typeof raw.backend.type === "string" ? raw.backend.type : "llamacpp";
  let stoppedBrain = false;
  try {
    const up = isBrainRunning ? !!(await isBrainRunning()) : curType === "llamacpp";
    if (up) { const st = await stopBrain(); stoppedBrain = !(st && Array.isArray(st.stopped) && st.stopped.length === 0); }
  } catch (e) { return fail(500, `the running brain could not be stopped (${e.message}); nothing was changed`); }
  try { await saveCfg(patch); }
  catch (e) { return fail(e && e.constructor && e.constructor.name === "ConfigError" ? 400 : (e && e.status) || 500, e.message, { stoppedBrain }); }
  if (profile.backend !== "llamacpp") {
    const note = profile.backend === "ollama" ? "Ollama loads the model on the first task (or press the switch to load it now)." : "This brain runs in its own app or service; the Workshop does not start or stop it.";
    return { ok: true, status: 200, profile: shown, stoppedBrain, startedBrain: false, note };
  }
  if (stoppedBrain && settleMs > 0 && sleep) await sleep(settleMs);
  try {
    const st = await startBrain(profile.preset || undefined);
    return { ok: true, status: 200, profile: shown, stoppedBrain, startedBrain: !!(st && st.started), note: st && st.note ? st.note : "" };
  } catch (e) { return fail(500, `the profile was saved, but the brain did not start (${e.message})`, { saved: true, profile: shown, stoppedBrain, startedBrain: false }); }
}

export { BACKEND_ALIASES, MAX_PROFILES, PROFILE_BACKENDS, PROFILE_DEFAULT_URLS, PROFILE_KEYS, ProfileError, SAMPLING_LIMITS, activeProfileId, applyProfileToConfig, checkActiveProfile, checkProfiles,
  isSecretKey, livePresetKey, normalizeProfiles, profilesForPage, publicProfile, resolveProfile, sanitizeProfile, swapBrainProfile };
