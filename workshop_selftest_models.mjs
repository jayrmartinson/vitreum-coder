// workshop_selftest_models.mjs — the self-test for Settings → General → Coder Models (Dec 7, 2026).
// The page parts, the page's own key / name / remove helpers (run as they are), and an immediate save against a made-up
// settings file in a throwaway folder (handed in by workshop_selftest_projects.mjs, which clears it). The live
// workshop_config.json is only read, to show it was not changed.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { W } from "./workshop_consts.mjs";
import { CONFIG_FILE, ConfigError } from "./workshop_config.mjs";
import { saveConfig } from "./workshop_config_store.mjs";
import { PAGE } from "./workshop_page.mjs";
import { SCRIPT_MODELS } from "./workshop_page_script_models.mjs";
import { recommendCustom } from "./workshop_catalog.mjs";
import { modelParams, paramsFromLabel, paramsFromName } from "./workshop_gguf_params.mjs";
import { modelFile } from "./workshop_wizard_api.mjs";
import { MAX_TOKENS } from "./workshop_consts.mjs";
import { outputBudgetOf, promptBudgetOf } from "./workshop_window.mjs";
import { answerRoom } from "./workshop_coder.mjs";

// a made-up GGUF v3 header: [key, value] pairs (string, BigInt -> uint64, number -> uint32, array of strings), then a little padding
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b; };
const u64 = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const gstr = (s) => Buffer.concat([u64(Buffer.byteLength(s)), Buffer.from(s)]);
function ggufHeader(kv) {
  const parts = [Buffer.from("GGUF"), u32(3), u64(0), u64(kv.length)];
  for (const [k, v] of kv) {
    parts.push(gstr(k));
    if (typeof v === "string") parts.push(u32(8), gstr(v));
    else if (typeof v === "bigint") parts.push(u32(10), u64(v));
    else if (Array.isArray(v)) parts.push(u32(9), u32(8), u64(v.length), ...v.map(gstr));
    else parts.push(u32(4), u32(v));
  }
  return Buffer.concat([...parts, Buffer.alloc(64)]);
}
import { CSS_MODELS } from "./workshop_page_css_models.mjs";
const EN = JSON.parse(readFileSync(new URL("./locales/en.json", import.meta.url), "utf8"));   // v1.1 i18n: the English the keys hold

// the page's pure helpers, exactly as the page runs them
function pageHelpers() {
  const a = SCRIPT_MODELS.indexOf("// ---- models: pure helpers"), b = SCRIPT_MODELS.indexOf("// ---- end of the pure helpers");
  return new Function(SCRIPT_MODELS.slice(a, b) + "\nreturn { modelKeyFor, modelLabelFrom, presetsAfterRemove, modelsCanSave, presetsAfterAdd, thinkingDefault, thinkingValue };")();
}

async function modelsTests(check, { tmp } = {}) {
  const liveBefore = existsSync(CONFIG_FILE) ? readFileSync(CONFIG_FILE) : null;
  // ---- the page ----
  check("models page: Settings → General has the Coder Models box under the preset choice, and the page loads its script and styles",
    /id="sPresetRow">[\s\S]*?<\/div><div id="sModelsBox" hidden><\/div>/.test(PAGE) && PAGE.includes(SCRIPT_MODELS) && PAGE.includes(CSS_MODELS)
    && /esc\(t\("models\.add"\)\)/.test(PAGE) && /esc\(t\("models\.browse"\)\)/.test(PAGE) && /esc\(t\("models\.setDefault"\)\)/.test(PAGE) && /data-m='tune'>" \+ esc\(t\("models\.tune"\)\)/.test(PAGE)
    && EN["models.add"] === "+ Add Model…" && EN["models.browse"] === "Browse .gguf…" && EN["models.setDefault"] === "Set Default" && EN["models.tune"] === "Tune" && /modelsReset\(\);/.test(PAGE), "");
  // ---- Browse .gguf…: on by default beside the file box, hidden only after the picker route says there is none ----
  check("models page: Browse .gguf… sits beside the file box by default (no canBrowse flag), hides only on { supported: false }, and a pick is read at once",
    /<div class='frow mfile'><input class='mpath'[\s\S]{0,300}?<button type='button' class='sbtn primary mbrowse' data-m='pick'" \+ \(modelsNoPicker \? " hidden" : ""\) \+ ">" \+ esc\(t\("models\.browse"\)\) \+ "<\/button>/.test(SCRIPT_MODELS)
    && !/canBrowse/.test(SCRIPT_MODELS) && /let modelsNoPicker = false;/.test(SCRIPT_MODELS) && /j\.supported === false\) \{ modelsNoPicker = true;/.test(SCRIPT_MODELS)
    && /if \(j\.path\) await modelsCheck\(j\.path\);/.test(SCRIPT_MODELS), "");
  // + Add Model… opens only the panel: the picker (the one /api/wizard/browse call) sits in the Browse .gguf… branch alone
  const addAt = SCRIPT_MODELS.indexOf('if (m === "add") {'), addBranch = SCRIPT_MODELS.slice(addAt, SCRIPT_MODELS.indexOf("\n  }\n", addAt));
  const pickAt = SCRIPT_MODELS.indexOf('if (m === "pick") {'), browseAt = SCRIPT_MODELS.indexOf('"/api/wizard/browse"');
  check("models page: + Add Model… only opens the panel (no picker, no click on Browse); the picker opens from Browse .gguf… only",
    addAt > 0 && addBranch.length > 20 && !/click\(\)|\/api\/wizard\/browse|postJson|modelsCheck/.test(addBranch) && /modelsAdd = \{ path: "" \}; modelsRender\(\);/.test(addBranch)
    && (SCRIPT_MODELS.match(/"\/api\/wizard\/browse"/g) || []).length === 1 && pickAt > addAt && browseAt > pickAt && !/\.click\(\)/.test(SCRIPT_MODELS), addBranch);
  check("models page: immediate saves send only backend.presets and backend.preset (never the whole Save), use the .gguf picker and model-file, and say the file stays",
    /putJson\("\/api\/config", \{ patch: \{ backend: \{ presets: res\.presets, preset: res\.preset \} \} \}\)/.test(SCRIPT_MODELS) && !/allowSafetyEdit/.test(SCRIPT_MODELS)
    && /postJson\("\/api\/wizard\/browse", \{ kind: "gguf"/.test(SCRIPT_MODELS) && /postJson\("\/api\/wizard\/model-file", \{ path: a\.path \}\)/.test(SCRIPT_MODELS)
    && /t\("models\.rmMsg", \{ name: p\.label \|\| p\.key \}\)/.test(SCRIPT_MODELS) && /Your \.gguf file on disk will NOT be deleted\./.test(EN["models.rmMsg"])
    && /t\("models\.full", \{ max: MODELS_MAX \}\)/.test(SCRIPT_MODELS) && /You have \{max\} models, the most Vitreum keeps/.test(EN["models.full"]) && /const MODELS_MAX = 20;/.test(SCRIPT_MODELS), "");
  // ---- the key and the name ----
  const H = pageHelpers(), used = ["A", "b", "qc30", "Qc302", "M", "MSS324"];
  const labels = ["Qwen3 Coder 30B", "qwen3-coder-30b", "", "!!!", "a", "Very Long Model Name With Many Words And Numbers 123456789", "Q4_K_M", "Mistral Small 3.2 24B Instruct", "Ünïcode só"];
  const keys = []; let valid = true;
  for (const l of labels) {
    const k = H.modelKeyFor(l, used.concat(keys));
    valid = valid && /^[A-Za-z0-9]{1,8}$/.test(k) && !used.concat(keys).some((x) => x.toUpperCase() === k.toUpperCase());
    keys.push(k);
  }
  const many = [];
  for (let i = 0; i < 40; i++) many.push(H.modelKeyFor("Same Name", many));
  check("models: modelKeyFor always gives 1-8 letters/digits that never match an existing key, in any case (even 40 times the same name)",
    valid && many.every((k) => /^[A-Za-z0-9]{1,8}$/.test(k)) && new Set(many.map((k) => k.toUpperCase())).size === 40 && H.modelKeyFor("Qwen3 Coder 30B", []) === "QC30", JSON.stringify({ keys, many: many.slice(0, 4) }));
  check("models: a model's name comes from its file name (split parts and .gguf left out)",
    H.modelLabelFrom("D:\\Models\\Qwen3-Coder-30B-A3B-Q4_K_M-00001-of-00002.gguf") === "Qwen3-Coder-30B-A3B-Q4 K M" && H.modelLabelFrom("/m/tiny.gguf") === "tiny" && H.modelLabelFrom("") === "My model",
    H.modelLabelFrom("D:\\Models\\Qwen3-Coder-30B-A3B-Q4_K_M-00001-of-00002.gguf"));
  // ---- the soft guardrail: too big needs "Add anyway", and never takes over the default from another model ----
  const info = { ok: true }, nw = { key: "BIG", label: "big", model: "D:\\Models\\big.gguf" }, two = [{ key: "A" }, { key: "B" }];
  check("models: Add & Save needs nothing extra for a comfortable or tight fit, but a too-big one only with Add anyway ticked",
    H.modelsCanSave({ info, fit: "easy" }) && H.modelsCanSave({ info, fit: "tight" }) && H.modelsCanSave({ info, fit: "" }) && !H.modelsCanSave({ info, fit: "too-big" })
    && !H.modelsCanSave({ info, fit: "too-big", anyway: "yes" }) && H.modelsCanSave({ info, fit: "too-big", anyway: true }) && !H.modelsCanSave({ fit: "easy" }) && !H.modelsCanSave({ info, fit: "easy", busy: true }), "");
  const t1 = H.presetsAfterAdd(two, "A", nw, "too-big"), t2 = H.presetsAfterAdd(two, "", nw, "too-big"), t3 = H.presetsAfterAdd([], "", nw, "too-big"), t4 = H.presetsAfterAdd(two, "", nw, "easy"), t5 = H.presetsAfterAdd(two, "A", nw, "easy");
  check("models: a too-big model never becomes the default while other models exist (it does when it is the only one); a fitting one fills an empty default",
    t1.preset === "A" && t2.preset === "" && t3.preset === "BIG" && t4.preset === "BIG" && t5.preset === "A" && t1.presets.length === 3 && t1.presets[2] === nw, JSON.stringify([t1.preset, t2.preset, t3.preset, t4.preset, t5.preset]));
  check("models page: the fit is said in plain words (tight: close heavy apps; too big: likely to fail or slow the PC) with an Add anyway box",
    /"models\.fitTight"/.test(SCRIPT_MODELS) && /"models\.fitTooBig"/.test(SCRIPT_MODELS) && EN["models.fitTight"] === "Tight fit — close games or other heavy apps before running."
    && EN["models.fitTooBig"] === "This model is larger than your GPU memory and will likely fail to load or make your PC very slow."
    && /<input type='checkbox' data-m='anyway'/.test(SCRIPT_MODELS) && /"> " \+ esc\(t\("models\.anyway"\)\) \+ "<\/label>"/.test(SCRIPT_MODELS) && EN["models.anyway"] === "Add anyway" && /data-m='save'" \+ \(modelsCanSave\(a\) \? "" : " disabled"\)/.test(SCRIPT_MODELS)
    && /return presetsAfterAdd\(base\.presets, base\.preset, p, a\.fit\);/.test(SCRIPT_MODELS), "");
  // ---- the context a picked .gguf gets (recommendCustom, behind /api/wizard/model-file) ----
  const HWS = [{ gpus: [{ idx: 0, totalMB: 24576, freeMB: 22000 }], ramGB: 64 }, { gpus: [{ idx: 0, totalMB: 24576, freeMB: 22000 }, { idx: 1, totalMB: 24576, freeMB: 22000 }], ramGB: 128 },
    { gpus: [{ idx: 0, totalMB: 8192, freeMB: 7000 }], ramGB: 16 }, { gpus: [], ramGB: 32 }];
  // ---- how big a picked model is (workshop_gguf_params.mjs): the header count, its size label, the file name, the file size ----
  check("models: parameters come from the header count first, then the size label (35B-A3B counts all 35B, 8x7B is 56B), then the file name, last the file size",
    JSON.stringify(modelParams({ paramCount: 2031739904, sizeLabel: "9B", fileName: "x-7B.gguf", sizeGB: 30 })) === '{"paramsB":2.032,"paramsSource":"header count"}'
    && JSON.stringify(modelParams({ sizeLabel: "35B-A3B", fileName: "x-7B.gguf", sizeGB: 30 })) === '{"paramsB":35,"paramsSource":"size label"}'
    && paramsFromLabel("8x7B") === 56 && paramsFromLabel("3.8B") === 3.8 && paramsFromLabel("30B-A3B") === 30 && paramsFromLabel("500M") === 0.5 && paramsFromLabel("") === 0
    && JSON.stringify(modelParams({ fileName: "D:\\Models\\Qwen3.5-2B-Q8_0.gguf", sizeGB: 1.9 })) === '{"paramsB":2,"paramsSource":"file name"}'
    && paramsFromName("devstral-small-2-24b-instruct-2512-Q8_0.gguf") === 24 && paramsFromName("Qwen3-Coder-30B-A3B-Instruct-Q4_K_M-00001-of-00002.gguf") === 30
    && paramsFromName("gemma-4-e4b-it-Q4_K_M.gguf") === 4 && paramsFromName("Mixtral-8x7B-v0.1.Q4_K_M.gguf") === 56 && paramsFromName("SmolLM2-135M-Instruct.gguf") === 0.135
    && paramsFromName("Qwen3.5-Q8_0.gguf") === 0 && paramsFromName("model-Q4_K_M.gguf") === 0
    && JSON.stringify(modelParams({ fileName: "model.gguf", sizeGB: 1.4 })) === '{"paramsB":2,"paramsSource":"file size"}', "");
  // ...and end to end: made-up .gguf headers in the throwaway folder, read by model-file the way a picked file is
  const gdir = tmp ? W.join(tmp, "models-gguf") : mkdtempSync(W.join(os.tmpdir(), "vitreum-gguf-"));
  mkdirSync(gdir, { recursive: true });
  const g1 = W.join(gdir, "made-up-7B-Q4_K_M.gguf"), g2 = W.join(gdir, "made-up-model.gguf"), g3 = W.join(gdir, "late-header-7B-Q8_0.gguf");
  writeFileSync(g1, ggufHeader([["general.architecture", "llama"], ["general.parameter_count", 1235814400n], ["general.size_label", "1.2B"], ["llama.context_length", 131072]]));
  writeFileSync(g2, ggufHeader([["general.architecture", "qwen3moe"], ["general.size_label", "35B-A3B"], ["qwen3moe.context_length", 262144]]));
  // general.* after a tokenizer list longer than the 128 KB the reader looks at: it stops there (fast), and the name says 7B
  writeFileSync(g3, ggufHeader([["general.architecture", "llama"], ["tokenizer.ggml.tokens", Array.from({ length: 30000 }, (_, i) => "token" + i)], ["general.parameter_count", 1n], ["llama.context_length", 32768]]));
  const t0 = Date.now(), f1 = modelFile(g1), f2 = modelFile(g2), f3 = modelFile(g3), took = Date.now() - t0;
  check("models: model-file reads the count from a .gguf header (and the size label of a 35B-A3B), and falls back to the file name when the header runs past what it reads",
    f1.ok && f1.paramsB === 1.236 && f1.paramsSource === "header count" && f1.maxCtx === 131072 && f2.paramsB === 35 && f2.paramsSource === "size label" && f2.maxCtx === 262144
    && f3.ok && f3.paramsB === 7 && f3.paramsSource === "file name" && took < 3000, JSON.stringify({ f1, f2, f3, took }));
  // ---- the context a picked .gguf gets: min(its parameter tier, what fits comfortably, its own context_length) ----
  const tiers = [[1.2, 8192], [1.5, 8192], [2, 16384], [3.5, 16384], [4, 24576], [6, 24576], [8, 32768], [11, 32768], [24, 65536], [35, 65536]];
  const tierOut = tiers.map(([b, want]) => [b, want, recommendCustom({ sizeGB: Math.max(0.5, b * 0.7), maxCtx: 262144, paramsB: b }, HWS[1]).rec.ctx]);
  check("models: the tiers by parameters: 1.2B -> 8k, 2B -> 16k, 4B -> 24k, 8B -> 32k, 24B and 35B-A3B -> 64k (two 24 GB cards, a 262k window)",
    tierOut.every(([, want, got]) => got === want), JSON.stringify(tierOut));
  check("models: the way a model is stored doesn't change its tier: a 2B at Q8_0 (1.9 GB) and at F16 (4.0 GB) both get 16k, on every card setup",
    HWS.every((hw) => recommendCustom({ sizeGB: 1.9, maxCtx: 262144, paramsB: 2 }, hw).rec.ctx <= 16384 && recommendCustom({ sizeGB: 4.0, maxCtx: 262144, paramsB: 2 }, hw).rec.ctx <= 16384)
    && recommendCustom({ sizeGB: 1.9, maxCtx: 262144, paramsB: 2 }, HWS[1]).rec.ctx === 16384 && recommendCustom({ sizeGB: 4.0, maxCtx: 262144, paramsB: 2 }, HWS[1]).rec.ctx === 16384, "");
  const natives = [0, 2048, 4096, 6000, 8192, 12000, 16384, 24576, 32768, 40960, 65536, 131072, 262144], over = [], overTier = [];
  for (const hw of HWS) for (const mx of natives) for (const [b] of tiers) {
    const c = recommendCustom({ sizeGB: Math.max(0.5, b * 0.7), maxCtx: mx, paramsB: b }, hw).rec.ctx, cap = tiers.find(([x]) => x === b)[1];
    if (mx > 0 && c > mx) over.push([b, mx, c]);
    if (c > cap) overTier.push([b, mx, c]);
  }
  check("models: on every card setup the recommended context stays within the model's tier and never above the file's own context_length",
    !over.length && !overTier.length && recommendCustom({ sizeGB: 18, maxCtx: 40960, paramsB: 24 }, HWS[1]).rec.ctx === 40960 && recommendCustom({ sizeGB: 1, maxCtx: 4096, paramsB: 1.2 }, HWS[0]).rec.ctx === 4096,
    JSON.stringify([over.slice(0, 3), overTier.slice(0, 3)]));
  check("models: a small tier is not called a tight fit (the fit is about memory), and the 8 GB card still gets a big model's tier only when it fits",
    recommendCustom({ sizeGB: 0.8, maxCtx: 131072, paramsB: 1.2 }, HWS[1]).fit === "easy" && recommendCustom({ sizeGB: 48, maxCtx: 262144, paramsB: 70 }, HWS[2]).rec.ctx < 65536, "");
  // ---- the window's split (Dec 8, 2026): the prompt budget and the answer room scale together and never pass the window ----
  const sizes = [1000, 2048, 4096, 8192, 16384, 24576, 32768, 65536, 131072], split = sizes.map((n) => [n, promptBudgetOf(n), outputBudgetOf(n)]);
  check("budget: prompt + answer never pass the window (1k to 128k); 4k: 3,072 / 1,024, 8k: 6,144 / 2,048, 16k: 12,288 / 4,096, 24k: 18,432 / 6,144, 32k: 24,576 / 8,192, 64k and up keep 16,384 for the answer",
    split.every(([n, p, o]) => p > 0 && o > 0 && p + o <= n) && JSON.stringify(split.slice(2).map(([, p, o]) => [p, o])) === JSON.stringify([[3072, 1024], [6144, 2048], [12288, 4096], [18432, 6144], [24576, 8192], [49152, 16384], [114688, 16384]])
    && promptBudgetOf(2048) + outputBudgetOf(2048) === 2048 && promptBudgetOf(0) === 32768 - MAX_TOKENS && promptBudgetOf(undefined) === 32768 - MAX_TOKENS, JSON.stringify(split));
  check("budget: every Coder request asks for the answer room of the window the prompt budget used (ctx.brain.ctx); MAX_TOKENS when unknown; an explicit maxTokens (the Desk fold's 900) wins",
    answerRoom({ brain: { ctx: 8192 } }, {}) === 2048 && answerRoom({ brain: { ctx: 16384 } }, {}) === 4096 && answerRoom({ brain: { ctx: 65536 } }, {}) === 16384
    && answerRoom({ brain: { ctx: 0 } }, {}) === MAX_TOKENS && answerRoom(null, {}) === MAX_TOKENS && answerRoom({ brain: { ctx: 8192 } }, { maxTokens: 900 }) === 900
    && /max_tokens: answerRoom\(ctx, opts\)/.test(readFileSync(new URL("./workshop_coder.mjs", import.meta.url), "utf8"))
    && sizes.every((n) => promptBudgetOf(n) + answerRoom({ brain: { ctx: n } }, {}) <= n), "");
  // ---- Thinking in Add Model: Off for 4B or less, the model's own default above; the choice is saved as false / true / null ----
  check("models: Add Model's Thinking starts Off for small models (4B or less) and at the model's default above; the choice saves as false / true / null",
    H.thinkingDefault(1.2) === "off" && H.thinkingDefault(2) === "off" && H.thinkingDefault(4) === "off" && H.thinkingDefault(4.1) === "" && H.thinkingDefault(24) === "" && H.thinkingDefault(0) === ""
    && H.thinkingValue("off") === false && H.thinkingValue("on") === true && H.thinkingValue("") === null && H.thinkingValue(undefined) === null
    && /a\.think = thinkingDefault\(j\.paramsB\);/.test(SCRIPT_MODELS) && /enableThinking: thinkingValue\(a\.think\),/.test(SCRIPT_MODELS)
    && /<label>" \+ esc\(t\("adv\.think"\)\) \+ "<\/label><select class='mthink'/.test(SCRIPT_MODELS) && EN["adv.think"] === "Thinking" && /e\.target\.closest\("\.mthink"\)\) \{ modelsAdd\.think = e\.target\.value;/.test(SCRIPT_MODELS), "");
  check("models page: Thinking sits right after Context in Settings → Advanced (same id and values)",
    /<label for="aCtx"[^\n]*\n\s*<label for="aThink" data-i18n="adv\.think">Thinking<\/label><select id="aThink"><option value="" data-i18n="adv\.thinkDefault">model default<\/option><option value="on"[^\n]*<option value="off"/.test(PAGE), "");
  // ---- Remove against a made-up settings file: the default moves on, so the settings check accepts the save ----
  const dir = tmp ? W.join(tmp, "models-cfg") : mkdtempSync(W.join(os.tmpdir(), "vitreum-models-"));
  const app = W.join(dir, "Lab"), file = W.join(app, "workshop_config.json");
  mkdirSync(app, { recursive: true });
  const pr = (key, label) => ({ key, label, model: `D:\\Models\\${label}.gguf` });
  writeFileSync(file, JSON.stringify({ backend: { type: "llamacpp", llamaServer: "D:\\llama\\llama-server.exe", serverArgs: ["--threads", "8"], presets: [pr("A", "one"), pr("B", "two"), pr("C", "three")], preset: "A" } }));
  const r1 = H.presetsAfterRemove(JSON.parse(readFileSync(file, "utf8")).backend.presets, "A", "a");
  let refused = false;
  try { saveConfig({ backend: { presets: r1.presets, preset: "A" } }, { file, appDir: app, apply: false }); } catch (e) { refused = e instanceof ConfigError; }
  saveConfig({ backend: { presets: r1.presets, preset: r1.preset } }, { file, appDir: app, apply: false });
  const s1 = JSON.parse(readFileSync(file, "utf8")).backend;
  check("models: removing the default moves it to the first model left and the save is accepted (keeping the removed one as default is refused); the rest of backend stays",
    refused && r1.preset === "B" && s1.preset === "B" && s1.presets.map((p) => p.key).join() === "B,C" && s1.llamaServer === "D:\\llama\\llama-server.exe"
    && JSON.stringify(s1.serverArgs) === '["--threads","8"]' && s1.type === "llamacpp" && existsSync(W.join(app, "workshop_config.bak.json")), JSON.stringify(s1));
  const r2 = H.presetsAfterRemove(s1.presets, s1.preset, "c");
  saveConfig({ backend: { presets: r2.presets, preset: r2.preset } }, { file, appDir: app, apply: false });
  const r3 = H.presetsAfterRemove(r2.presets, r2.preset, "B");
  saveConfig({ backend: { presets: r3.presets, preset: r3.preset } }, { file, appDir: app, apply: false });
  const s3 = JSON.parse(readFileSync(file, "utf8")).backend;
  check("models: removing another model keeps the default; removing the last one leaves no default, and both saves are accepted",
    r2.preset === "B" && r2.presets.length === 1 && r3.preset === "" && s3.preset === "" && Array.isArray(s3.presets) && s3.presets.length === 0, JSON.stringify(s3));
  const liveAfter = existsSync(CONFIG_FILE) ? readFileSync(CONFIG_FILE) : null;
  check("models: the live workshop_config.json was not changed by these checks", liveBefore === null ? liveAfter === null : !!liveAfter && liveBefore.equals(liveAfter), "");
}

export { modelsTests };
