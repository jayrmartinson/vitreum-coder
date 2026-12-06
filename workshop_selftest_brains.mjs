// workshop_selftest_brains.mjs — 11. the self-test, part 7 (Day 2): the brains. llama.cpp start lines from presets (the
// Demo's five give the old launcher's lines), LoRAs and flags, the automatic pick, the four kinds of brain (requests, Ollama's
// num_ctx, API keys never shown), the settings store (checks, backup, privacy that only grows), probes and the .gguf scan.
// Throwaway folders and two pretend brains on this PC only; no real brain is started.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import os from "node:os";
import { ConfigError, buildConfig, fenceProfile } from "./workshop_config.mjs";
import { presetArgs, pickPreset } from "./workshop_launch_args.mjs";
import { chatRequest, label, ollamaLine, ollamaLoadBody, readKey, scanGguf, scrub, toOllamaMessages } from "./workshop_backends.mjs";
import { sanitized, saveConfig } from "./workshop_config_store.mjs";
import { probeRequest, settingsRoute } from "./workshop_settings_api.mjs";
import { makeFence } from "./workshop_fence.mjs";
import { chat } from "./workshop_coder.mjs";
import { HOUSE_PROFILE } from "./workshop_selftest_profile.mjs";

const BB = "E:\\Demo\\Brains\\coder\\", LORA = BB + "loras\\Qwen3.8-27B-opencode-lora-F16.gguf";
const SM = { temp: 0.3, top_p: 0.9, top_k: 40, min_p: 0.01 };
// the Demo's presets as they stand in its workshop_config.json (Day 2)
const HOUSE_PRESETS = [
  { key: "L", model: BB + "Qwen3.8-27B-Q8_0.gguf", gpus: "0,1", ctx: 65536, tensorSplit: "18,22", loras: [{ path: LORA, scale: 1, enabled: true }], enableThinking: false, sampling: { temp: 0.8, top_p: 1.0 }, minFreeMB: [18000, 20000] },
  { key: "Q", model: BB + "Qwen3-Coder-Next-UD-Q5_K_XL\\Qwen3-Coder-Next-UD-Q5_K_XL-00001-of-00003.gguf", gpus: "0,1", ctx: 65536, tensorSplit: "33,15", nCpuMoe: 22, sampling: SM, extraArgs: ["--load-mode", "none", "-t", "16"], auto: false },
  { key: "B", model: BB + "Qwen3-Coder-Next-UD-IQ4_XS.gguf", gpus: "0,1", ctx: 65536, tensorSplit: "18,22", sampling: SM, auto: false },
  { key: "0", model: BB + "Qwen3-Coder-30B-A3B-Instruct-UD-Q4_K_XL.gguf", gpus: "0", ctx: 32768, sampling: SM, minFreeMB: 18000 },
  { key: "1", model: BB + "Qwen3-Coder-30B-A3B-Instruct-UD-Q4_K_XL.gguf", gpus: "1", ctx: 32768, sampling: SM, minFreeMB: 18000 },
];
// what the old launcher (Archive\2026-11-20-day2-themes-wizard\launch_workshop_brain.cjs) passed, preset by preset
const base = (m, c) => ["--host", "127.0.0.1", "--port", "28505", "-m", m, "--alias", "coder", "-ngl", "99", "-c", c, "-fa", "on", "-ctk", "q8_0", "-ctv", "q8_0", "--jinja"];
const smOld = ["--temp", "0.3", "--top-p", "0.9", "--top-k", "40", "--min-p", "0.01"];
const OLD = {
  L: [...base(HOUSE_PRESETS[0].model, "65536"), "--lora", LORA, "--chat-template-kwargs", '{"enable_thinking": false}', "--tensor-split", "18,22", "--temp", "0.8", "--top-p", "1.0"],
  Q: [...base(HOUSE_PRESETS[1].model, "65536"), "--n-cpu-moe", "22", "--tensor-split", "33,15", "--load-mode", "none", "-t", "16", ...smOld],
  B: [...base(HOUSE_PRESETS[2].model, "65536"), "--tensor-split", "18,22", ...smOld],
  0: [...base(HOUSE_PRESETS[3].model, "32768"), ...smOld], 1: [...base(HOUSE_PRESETS[4].model, "32768"), ...smOld],
};
// a start line as flag/value pairs, numbers and JSON compared by value, order ignored
function pairs(args) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    const f = args[i], v = args[i + 1];
    if (v !== undefined && !/^--?[a-z]/i.test(v)) { let n = v; if (/^-?\d+(\.\d+)?$/.test(v)) n = String(parseFloat(v)); else if (/^\{/.test(v)) { try { n = JSON.stringify(JSON.parse(v)); } catch {} } out.push(f + "=" + n); i++; }
    else out.push(f);
  }
  return out.sort().join(" ");
}
function listen(handler) { return new Promise((r) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => r(s)); }); }

async function brainsTests(check) {
  const cfg = (raw) => buildConfig(raw, "Q:\\x\\Workshop");
  const demo = cfg({ ...HOUSE_PROFILE, backend: { ...HOUSE_PROFILE.backend, preset: "L", presets: HOUSE_PRESETS } });
  // ---- llama.cpp start lines ----
  for (const p of demo.backend.presets) {
    const r = presetArgs(demo.backend, p);
    check(`launcher: preset ${p.key} starts llama-server exactly as the old launcher did`, pairs(r.args) === pairs(OLD[p.key]) && r.env.CUDA_VISIBLE_DEVICES === p.gpus && r.env.CUDA_DEVICE_ORDER === "PCI_BUS_ID", r.args.join(" "));
  }
  const one = (over) => presetArgs({ baseUrl: "http://127.0.0.1:28600", model: "", serverArgs: [] }, cfg({ backend: { presets: [{ key: "T", model: "Q:\\m.gguf", ...over }] } }).backend.presets[0]).args.join(" ");
  check("launcher: a LoRA at scale 1 -> --lora; another scale -> --lora-scaled <path> <scale>; a LoRA switched off is left out", one({ loras: [{ path: "Q:\\a.gguf" }, { path: "Q:\\b.gguf", scale: 0.5 }, { path: "Q:\\c.gguf", enabled: false }] }).includes("--lora Q:\\a.gguf --lora-scaled Q:\\b.gguf 0.5") && !one({ loras: [{ path: "Q:\\c.gguf", enabled: false }] }).includes("c.gguf"), one({ loras: [{ path: "Q:\\a.gguf" }, { path: "Q:\\b.gguf", scale: 0.5 }] }));
  check("launcher: KV cache, CPU MoE, flash attention, GPU layers, thinking, sampling and the address follow the preset", one({ kvQuant: "f16", nCpuMoe: 12, flashAttn: false, gpuLayers: 40, enableThinking: true, sampling: { min_p: 0.05 } }) === "--host 127.0.0.1 --port 28600 -m Q:\\m.gguf --alias coder -ngl 40 -c 32768 -fa off -ctk f16 -ctv f16 --jinja --chat-template-kwargs {\"enable_thinking\":true} --n-cpu-moe 12 --min-p 0.05"
    && !/-ctk|--chat-template|--n-cpu-moe/.test(one({ kvQuant: "", nCpuMoe: 0 })), one({ kvQuant: "f16", nCpuMoe: 12, flashAttn: false, gpuLayers: 40, enableThinking: true, sampling: { min_p: 0.05 } }));
  const g = (a, b) => [{ idx: 0, freeMB: a }, { idx: 1, freeMB: b }], pk = (a, b) => (pickPreset(demo.backend.presets, g(a, b), { selected: "L" }) || {}).key;
  const oldRule = (a, b) => (a >= 18000 && b >= 20000 ? "L" : a >= 18000 ? "0" : b >= 18000 ? "1" : a >= b ? "0" : "1");
  const cases = [[24000, 24000], [19000, 19000], [18000, 20000], [10000, 19000], [10000, 9000], [9000, 10000], [17999, 17999], [24000, 19999]];
  check(`launcher: the automatic pick is the old rule (${cases.length} card situations)`, cases.every(([a, b]) => pk(a, b) === oldRule(a, b)), cases.map(([a, b]) => `${a}/${b}:${pk(a, b)}≠${oldRule(a, b)}`).filter((x) => !/^[^:]*:(\w)≠\1$/.test(x)).join(" "));
  check("launcher: no card readings -> nothing picked; a key given -> that preset; an unknown key -> none", pickPreset(demo.backend.presets, [], { selected: "L" }) === null && pickPreset(demo.backend.presets, [], { choice: "q" }).key === "Q" && pickPreset(demo.backend.presets, g(1, 1), { choice: "Z" }) === null, "");
  // ---- settings for the brains: refused and accepted ----
  const refused = [{ backend: { presets: [{ key: "A", model: "m.gguf", extraArgs: ["--host", "0.0.0.0"] }] } }, { backend: { serverArgs: ["--port=9"] } }, { backend: { presets: [{ key: "A", loras: ["x.bin"] }] } },
    { backend: { presets: [{ key: "A", loras: [{ path: "a.gguf", scale: 9 }] }] } }, { backend: { presets: [{ key: "A", kvQuant: "q9" }] } }, { backend: { presets: [{ key: "A", sampling: { rep_pen: 1 } }] } },
    { backend: { presets: [{ key: "A", minFreeMB: "x" }] } }, { backend: { baseUrl: "http://10.0.0.5:28505" } }, { backend: { type: "openai-compat", baseUrl: "https://me:pw@api.example.com/v1" } },
    { backend: { type: "openai-compat" } }, { backend: { preset: "Z" } }, { backend: { apiKeyFile: "key.txt" } }, { backend: { type: "ollama", baseUrl: "http://127.0.0.1:11434/api" } }, { backend: { ctx: -1 } }];
  const slipped = refused.filter((r) => { try { cfg(r); return true; } catch (e) { return !(e instanceof ConfigError); } });
  check(`settings: wrong brain settings are refused (${refused.length}: a --host/--port in the arguments, a llama.cpp address off this PC, a name and password in an address, …)`, !slipped.length, JSON.stringify(slipped));
  const ol = cfg({ backend: { type: "ollama" } }), lm = cfg({ backend: { type: "lmstudio" } }), oa = cfg({ backend: { type: "openai-compat", baseUrl: "https://api.example.com/v1/" } });
  const old = cfg({ backend: { presets: [{ key: "A", model: "m.gguf", loras: ["Q:\\a.gguf"], sampling: { "top-p": 0.9 } }] } }).backend.presets[0];
  check("settings: each kind of brain gets its own address when none is given; old-style LoRAs and \"top-p\" still read", ol.backend.baseUrl === "http://127.0.0.1:11434/v1" && lm.backend.baseUrl === "http://127.0.0.1:1234/v1" && oa.backend.baseUrl === "https://api.example.com/v1"
    && JSON.stringify(old.loras) === '[{"path":"Q:\\\\a.gguf","scale":1,"enabled":true}]' && old.sampling.top_p === 0.9, JSON.stringify([ol.backend.baseUrl, lm.backend.baseUrl, oa.backend.baseUrl, old.loras, old.sampling]));
  // ---- requests for each kind of brain ----
  const body = { model: "coder", messages: [{ role: "user", content: "hi" }, { role: "assistant", content: null, tool_calls: [{ id: "c1", type: "function", function: { name: "read_file", arguments: '{"path":"x"}' } }] }, { role: "tool", tool_call_id: "c1", content: "file" }], stream: true, max_tokens: 8192, tools: [{ type: "function", function: { name: "read_file" } }] };
  const rl = chatRequest(demo.backend, body), rlm = chatRequest({ ...lm.backend, model: "qwen" }, body), roa = chatRequest({ ...oa.backend, model: "m1" }, body, "sk-TEST"), rbare = chatRequest({ type: "openai-compat", baseUrl: "https://x.example.com", model: "m" }, body);
  check("brains: llama.cpp, LM Studio and custom APIs get OpenAI-style requests at the right address; only the custom API gets the key",
    rl.url === "http://127.0.0.1:28505/v1/chat/completions" && JSON.parse(rl.body).model === "coder" && !rl.headers.Authorization && rlm.url === "http://127.0.0.1:1234/v1/chat/completions" && JSON.parse(rlm.body).model === "qwen"
    && roa.url === "https://api.example.com/v1/chat/completions" && roa.headers.Authorization === "Bearer sk-TEST" && rbare.url === "https://x.example.com/v1/chat/completions" && !rl.native, [rl.url, rlm.url, roa.url, rbare.url].join(" "));
  const ro = chatRequest({ ...ol.backend, model: "qwen3:32b", ctx: 49152 }, body, "sk-TEST"), ob = JSON.parse(ro.body), ro0 = JSON.parse(chatRequest({ ...ol.backend, model: "q", ctx: 0 }, body).body);
  check("brains: Ollama gets its own /api/chat with options.num_ctx on every request, the answer limit, the tools, and no key", ro.native && ro.url === "http://127.0.0.1:11434/api/chat" && ob.options.num_ctx === 49152 && ob.options.num_predict === 8192
    && ob.model === "qwen3:32b" && ob.tools.length === 1 && !ro.headers.Authorization && !("num_ctx" in ro0.options), ro.body.slice(0, 200));
  const om = toOllamaMessages(body.messages);
  check("brains: tool calls go to Ollama as objects, and each tool answer carries its tool's name", om[1].content === "" && om[1].tool_calls[0].function.arguments.path === "x" && om[2].tool_name === "read_file", JSON.stringify(om));
  const l1 = ollamaLine({ message: { content: "ok", thinking: "hmm", tool_calls: [{ function: { name: "list_dir", arguments: { path: "Program" } } }] } }, 3), l2 = ollamaLine({ done: true, done_reason: "length", prompt_eval_count: 1200, eval_count: 30 });
  check("brains: Ollama's lines read back as text, thinking, tool calls (arguments as JSON text) and the counts", l1.content === "ok" && l1.thinking === "hmm" && l1.toolCalls[0].function.arguments === '{"path":"Program"}' && l1.toolCalls[0].id === "call_ollama_3_0" && l2.done && l2.finish === "length" && l2.usage.prompt_tokens === 1200, JSON.stringify([l1, l2]));
  const ob0 = JSON.parse(ollamaLoadBody({ model: "q", ctx: 8192 }, true)), ob1 = JSON.parse(ollamaLoadBody({ model: "q", ctx: 8192 }, false));
  check("brains: Ollama's Stop unloads the model (keep_alive: 0); its Start loads it with the context size", ob0.keep_alive === 0 && !ob0.options && ob1.options.num_ctx === 8192 && ob1.keep_alive === "30m", JSON.stringify([ob0, ob1]));
  check("brains: the LCD names the brain from its address, never a fixed port", label(demo.backend).line === "CODER :28505" && label(ol.backend).line === "OLLAMA :11434" && label(lm.backend).line === "LM STUDIO :1234" && label(oa.backend).line === "API api.example.com", [label(ol.backend).line, label(oa.backend).line].join(" | "));
  // ---- the API key: read for a request, never shown ----
  const dir = mkdtempSync(path.join(os.tmpdir(), "workshop-brains-"));
  try {
    const keyFile = path.join(dir, "api-key.txt"); writeFileSync(keyFile, "\uFEFFsk-live-SECRET-1234\n");
    const kb = { ...oa.backend, apiKeyFile: keyFile, model: "m1" }, kc = { ...oa, backend: kb };
    const shown = JSON.stringify(sanitized(kc));
    check("brains: the key is read from its file for a request, but the page only learns that there is one", readKey(kb) === "sk-live-SECRET-1234" && !shown.includes("SECRET") && sanitized(kc).backend.apiKeySet === true, shown.slice(0, 160));
    check("brains: a key in an error message (or after Bearer) is hidden", scrub("401: bad key sk-live-SECRET-1234; Authorization: Bearer abc.def", "sk-live-SECRET-1234") === "401: bad key …[hidden]; Authorization: Bearer …[hidden]", scrub("x sk-live-SECRET-1234 Bearer abc", "sk-live-SECRET-1234"));
    const kf = makeFence(fenceProfile(buildConfig({ root: "Q:\\Projects\\Bench", folders: { app: "Lab", code: "src", archive: "Backups", allowed: ["src", "Lab", "Backups"], notes: [], noWrite: [], extraRoots: [] }, backend: { type: "openai-compat", baseUrl: "https://api.example.com/v1", apiKeyFile: "Q:\\Projects\\Bench\\src\\api-key.txt" } }, "Q:\\Projects\\Bench\\Lab")));
    const kOk = (p) => { try { kf.fence(p); return true; } catch { return false; } };
    check("fence: the brain's API key file is closed to every tool (reading too); the folder around it is not", !kOk("Q:\\Projects\\Bench\\src\\api-key.txt") && !kOk("q:/projects/bench/SRC/API-KEY.TXT") && kOk("Q:\\Projects\\Bench\\src\\app.mjs"), "");
    // two pretend brains on this PC: an Ollama and a custom API that refuses the key, with the key in its error
    let seen = null;
    const fakeOllama = await listen((req, res) => { let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => { seen = JSON.parse(b);
      res.writeHead(200, { "Content-Type": "application/x-ndjson" });
      res.end(['{"message":{"role":"assistant","thinking":"plan"}}', '{"message":{"role":"assistant","content":"Hel"}}', '{"message":{"role":"assistant","content":"lo","tool_calls":[{"function":{"name":"read_file","arguments":{"path":"Program/x.mjs"}}}]}}', '{"done":true,"done_reason":"stop","prompt_eval_count":321,"eval_count":12}'].join("\n") + "\n"); }); });
    const fakeApi = await listen((req, res) => { res.writeHead(401, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "bad key sk-live-SECRET-1234 for " + req.headers.authorization })); });
    try {
      const ev = [], ctx = { emit: (e) => ev.push(e), thinking: "", signal: AbortSignal.timeout(5000) };
      const r = await chat([{ role: "user", content: "hi" }], [{ type: "function", function: { name: "read_file" } }], ctx, { backend: { type: "ollama", baseUrl: `http://127.0.0.1:${fakeOllama.address().port}/v1`, model: "qwen3", ctx: 40960 } });
      check("brains: a whole turn through a pretend Ollama: num_ctx sent, text, thinking, a tool call and the counts come back", seen.options.num_ctx === 40960 && r.text === "Hello" && ctx.thinking === "plan" && r.toolCalls[0].function.name === "read_file" && JSON.parse(r.toolCalls[0].function.arguments).path === "Program/x.mjs" && r.usage.prompt === 321 && !r.cutOff, JSON.stringify(r));
      let err = ""; try { await chat([{ role: "user", content: "hi" }], null, { emit() {}, thinking: "", signal: AbortSignal.timeout(5000) }, { backend: { type: "openai-compat", baseUrl: `http://127.0.0.1:${fakeApi.address().port}/v1`, model: "m", apiKeyFile: keyFile } }); } catch (e) { err = e.message; }
      check("brains: a custom API that refuses: the error is shown without the key", /401/.test(err) && !err.includes("SECRET") && err.includes("…[hidden]"), err);
    } finally { fakeOllama.close(); fakeApi.close(); }
    // ---- the settings store ----
    const sf = path.join(dir, "workshop_config.json"), read = () => readFileSync(sf, "utf8"), bak = path.join(dir, "workshop_config.bak.json"), appDir = "Q:\\x\\Workshop";
    const save = (patch) => saveConfig(patch, { file: sf, appDir, apply: false, running: demo });
    const first = save({ ...HOUSE_PROFILE, backend: { ...HOUSE_PROFILE.backend, presets: HOUSE_PRESETS, preset: "L" } });
    check("store: a first save makes the file (no backup yet, no .tmp left)", first.created && existsSync(sf) && !existsSync(bak) && !existsSync(sf + ".tmp"), JSON.stringify(first.restart));
    const f1 = read(), t1 = save({ theme: "terminal" });
    check("store: a change is merged into the file, the old file goes to workshop_config.bak.json, and a look needs no restart", JSON.parse(read()).theme === "terminal" && existsSync(bak) && readFileSync(bak, "utf8") === f1 && !t1.restart.length && JSON.parse(read()).privacy.companions.length === 4, JSON.stringify(t1.restart));
    const f2 = read(), bad = [{ themes: "x" }, { leadPort: "x" }, { backend: { apiKeySet: true } }, { privacy: { companions: ["alice", "nico", "nova"] } }, { privacy: { extraPrivateWords: [] } }, { folders: { noWrite: [] } }, { privacy: { extraPrivateFolderWords: ["mind"] } }, null, []];
    const leaked = bad.filter((p) => { try { save(p); return true; } catch (e) { return !(e instanceof ConfigError); } });
    check(`store: unknown keys, wrong values and any removal from the Demo's privacy are refused, and the file is untouched (${bad.length} tries)`, !leaked.length && read() === f2, JSON.stringify(leaked));
    let why = ""; try { save({ privacy: { companions: ["alice"] } }); } catch (e) { why = e.message; }
    check("store: a refused removal says what and how", /privacy can't be removed from the page \(privacy\.companions: nico, nova, remy\)/.test(why), why);
    const grow = save({ privacy: { companions: ["alice", "nico", "nova", "remy", "kai"], customPrivateFolders: ["notes"] }, folders: { protect: ["Program\\data"] } });
    const shrink = save({ privacy: { customPrivateFolders: [] }, folders: { protect: [] } });
    check("store: privacy can grow from the page; the extra protected paths and private folders can also be taken off again; folder and privacy changes ask for a restart",
      JSON.parse(read()).privacy.companions.includes("kai") && grow.restart.includes("privacy") && grow.restart.includes("folders") && shrink.config.folders.protect.length === 0, JSON.stringify([grow.restart, shrink.restart]));
    // ---- probes and the .gguf scan ----
    const probes = [[{ type: "nope" }, false], [{ type: "llamacpp", baseUrl: "http://10.0.0.5:28505" }, false], [{ type: "llamacpp", folder: "models" }, false], [{ type: "openai-compat", baseUrl: "https://api.example.com/v1", apiKeyFile: "key.txt" }, false], [{ type: "ollama" }, true], [{ type: "llamacpp", folder: "Q:\\Models" }, true]];
    const wrong = probes.filter(([b, ok]) => { let r = null; try { r = probeRequest(b); } catch { return ok; } return !ok || (b.type === "ollama" && r.baseUrl !== "http://127.0.0.1:11434/v1"); });
    check("probe: only the four kinds, checked addresses, full paths; Ollama's address filled in when none is given", !wrong.length, JSON.stringify(wrong));
    // M4: apiKeyFile guarded against companion private folders / Secrets traversal, and cross-platform secretFiles
    const badKeys = [
      "D:\\Demo\\Alice\\Journal\\day.md", "D:\\Demo\\Alice\\Desk\\anchor.md", "D:\\Demo\\Secrets\\xai-key.txt",
      "D:\\Demo\\Program\\..\\Secrets\\xai-key.txt", "D:\\Demo\\Workshop\\Sessions\\t.json",
      "/home/me/Secrets/api-key.txt", "D:\\Demo\\Archive\\2026-10-31\\web.sealed",
    ];
    const leakedKeys = badKeys.filter((k) => { try { probeRequest({ type: "openai-compat", baseUrl: "https://api.example.com/v1", apiKeyFile: k }); return true; } catch { return false; } });
    const okWinKey = probeRequest({ type: "openai-compat", baseUrl: "https://api.example.com/v1", apiKeyFile: "Q:\\Keys\\api-key.txt" });
    const okPosixKey = probeRequest({ type: "openai-compat", baseUrl: "https://api.example.com/v1", apiKeyFile: "/home/me/keys/api-key.txt" });
    const posixFence = fenceProfile(buildConfig({ backend: { type: "openai-compat", baseUrl: "https://api.example.com/v1", apiKeyFile: "/home/me/keys/api-key.txt" } }, "/home/me/Workshop"));
    check("M4: probeRequest blocks companion/Secrets/traversal apiKeyFile paths and secretFiles works cross-platform",
      !leakedKeys.length && okWinKey.apiKeyFile === "Q:\\Keys\\api-key.txt" && okPosixKey.apiKeyFile === "/home/me/keys/api-key.txt"
      && posixFence.secretFiles.includes("/home/me/keys/api-key.txt"),
      JSON.stringify({ leakedKeys, posixSecret: posixFence.secretFiles }));
    const gd = path.join(dir, "models"); mkdirSync(path.join(gd, "big", "loras", "deep1", "deep2", "deep3", "deep4"), { recursive: true });
    for (const f of ["coder-Q4_K_M.gguf", "big/coder-00001-of-00003.gguf", "big/coder-00002-of-00003.gguf", "big/loras/style.gguf", "my-lora-F16.gguf", "mmproj-coder.gguf", "notes.txt", "big/loras/deep1/deep2/deep3/deep4/too-deep.gguf"]) writeFileSync(path.join(gd, f), "x");
    const sc = scanGguf(gd);
    check("probe: the .gguf scan lists models (a split model once), LoRAs by name or folder, skips vision projectors, other files and too-deep folders", sc.ok && JSON.stringify(sc.models.map((m) => m.name + ":" + m.parts)) === '["coder-00001-of-00003.gguf:3","coder-Q4_K_M.gguf:1"]' && JSON.stringify(sc.loras.map((m) => m.name)) === '["my-lora-F16.gguf","style.gguf"]' && scanGguf(path.join(dir, "nothing-here")).ok === false, JSON.stringify(sc));
    check("routes: /api/config (GET, PUT), /api/hardware and /api/backend/probe are in one place, behind the page token like every /api/ route", ["/api/config", "/api/hardware", "/api/backend/probe"].every((r) => String(settingsRoute).includes('"' + r + '"')), "");
  } finally { try { rmSync(dir, { recursive: true, force: true }); } catch {} }
}

export { HOUSE_PRESETS, brainsTests, pairs };
