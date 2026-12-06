// workshop_backends.mjs — the four kinds of brain the Coder can talk to (Day 2, Nov 20, 2026). Part of the Workshop Lead.
//   llamacpp       llama-server started here from a preset (launch_workshop_brain.cjs); OpenAI-style /v1/chat/completions
//   ollama         Ollama's own /api/chat, because only it takes options.num_ctx (its /v1 ignores the context size) and
//                  keep_alive (Stop unloads the model with keep_alive: 0)
//   lmstudio       LM Studio's OpenAI-style server (/v1/models lists what is loaded)
//   openai-compat  any OpenAI-style server: an address, a model id and, if it needs one, an API key file
// An API key is read from its file only when a request is made. It is never stored, never sent to the page, never
// shown to the Coder, and taken out of any error text.
import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from "node:fs";
import path from "node:path";
import { ConfigError, FENCE } from "./workshop_config.mjs";

const NAMES = { llamacpp: "CODER", ollama: "OLLAMA", lmstudio: "LM STUDIO", "openai-compat": "API" };
const isOpenAi = (b) => b.type !== "ollama";
// /v1 style root: an address with a path is used as it is (…/v1); a bare address gets /v1
function apiRoot(b) { const u = new URL(b.baseUrl); return u.pathname.replace(/\/+$/, "") ? b.baseUrl.replace(/\/+$/, "") : `${u.origin}/v1`; }
const origin = (b) => new URL(b.baseUrl).origin;
// what the LCD and the messages call the brain: "CODER :28505", "OLLAMA :11434", "API api.example.com"
function label(b) {
  let u = null; try { u = new URL(b.baseUrl); } catch {}
  const port = u ? (u.port || (u.protocol === "https:" ? "443" : "80")) : "";
  const local = u && ["127.0.0.1", "localhost", "[::1]"].includes(u.hostname);
  return { type: b.type, name: NAMES[b.type] || "BRAIN", port: Number(port) || null, line: `${NAMES[b.type] || "BRAIN"} ${local ? ":" + port : u ? u.host : "?"}` };
}
// Guard apiKeyFile against companion private folders, Secrets traversal, Sessions, and symlink/junction escapes
function checkApiKeyFile(filePath, fence = FENCE, { exists = existsSync, realpath = realpathSync.native } = {}) {
  const raw = String(filePath ?? "").trim();
  if (!raw || raw.length > 260 || /[\u0000-\u001f*?"<>|]/.test(raw)) throw new ConfigError("apiKeyFile must be a valid local file path");
  if (/^[\\/]{2}/.test(raw)) throw new ConfigError("apiKeyFile must be a local file, not a network or device path");
  const winAbs = /^[A-Za-z]:\\[^\\]/.test(raw), posixAbs = /^\/[^/]/.test(raw);
  if (!winAbs && !posixAbs) throw new ConfigError("apiKeyFile must be a full path");
  if (raw.split(/[\\/]/).some((s) => s === "." || s === "..")) throw new ConfigError('apiKeyFile cannot contain "." or ".." segments');
  if (winAbs && raw.indexOf(":", 2) >= 0) throw new ConfigError("apiKeyFile cannot use alternate data streams");
  const P = winAbs ? path.win32 : path.posix, norm = P.normalize(raw);
  const key = (s) => s.replaceAll("/", "\\").replace(/\\+$/, "").toLowerCase();
  const words = (seg) => seg.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  const rootLow = key(fence.rootLow), appLow = key(fence.appLow);
  const sessLow = `${appLow}\\sessions`, delLow = `${rootLow}\\${key(fence.archiveLow)}\\deleted-threads`;
  const guard = (where, shown) => {
    const n = key(where), underRoot = n === rootLow || n.startsWith(rootLow + "\\");
    if (n === sessLow || n.startsWith(sessLow + "\\") || n === delLow || n.startsWith(delLow + "\\"))
      throw new ConfigError(`apiKeyFile${shown} cannot point into Workshop Sessions or deleted threads`);
    const parts = where.split(/[\\/]+/).filter(Boolean);
    const segs = /^[A-Za-z]:$/.test(parts[0] || "") ? parts.slice(1) : parts;
    const dirs = segs.slice(0, -1), base = segs.at(-1) || "";
    for (const d of dirs) {
      if (fence.companions.has(d.toLowerCase()) || words(d).some((w) => fence.privateFolder.has(w)))
        throw new ConfigError(`apiKeyFile${shown} cannot point into a private or companion folder (${d})`);
    }
    if (underRoot && words(base).some((w) => fence.privateFile.has(w)))
      throw new ConfigError(`apiKeyFile${shown} cannot point to a private file (${base})`);
    if (words(base).some((w) => w === "sealed" || w === "soul"))
      throw new ConfigError(`apiKeyFile${shown} cannot point to a private file (${base})`);
  };
  guard(norm, "");
  let probePath = norm; const rest = [];
  while (!exists(probePath)) { const up = P.dirname(probePath); if (up === probePath) return norm; rest.unshift(P.basename(probePath)); probePath = up; }
  let real;
  try { real = P.join(realpath(probePath), ...rest); } catch { throw new ConfigError("apiKeyFile could not be resolved safely"); }
  if (key(real) !== key(norm)) guard(real, ` (resolves to ${real})`);
  return norm;
}
function readKey(b, fence = FENCE) {
  if (!b.apiKeyFile) return "";
  try { return readFileSync(checkApiKeyFile(b.apiKeyFile, fence), "utf8").replace(/^﻿/, "").trim().slice(0, 4096); } catch { return ""; }
}
const keySet = (b) => !!readKey(b);
// takes the key (and anything after "Bearer ") out of a text before it goes anywhere
function scrub(text, key) {
  let t = String(text ?? "");
  if (key) t = t.split(key).join("…[hidden]");
  return t.replace(/(Bearer\s+)[^\s"']+/gi, "$1…[hidden]");
}
function headersFor(b, key) { const h = { "Content-Type": "application/json" }; if (key && b.type !== "ollama") h.Authorization = `Bearer ${key}`; return h; }

// ---- Ollama's own chat: OpenAI-style messages in, its NDJSON lines out ----
function toOllamaMessages(messages) {
  const names = {};                                                             // tool_call_id -> tool name, for the tool replies
  return messages.map((m) => {
    const out = { role: m.role, content: typeof m.content === "string" ? m.content : m.content == null ? "" : JSON.stringify(m.content) };
    if (m.reasoning_content) out.thinking = m.reasoning_content;
    if (m.tool_calls && m.tool_calls.length) out.tool_calls = m.tool_calls.map((c) => {
      names[c.id] = c.function?.name;
      let args = c.function?.arguments; try { args = typeof args === "string" ? JSON.parse(args || "{}") : args || {}; } catch { args = {}; }
      return { function: { name: c.function?.name || "", arguments: args } };
    });
    if (m.role === "tool" && names[m.tool_call_id]) out.tool_name = names[m.tool_call_id];
    return out;
  });
}
function ollamaLine(j, n = 0) {
  const msg = j.message || {};
  return {
    content: typeof msg.content === "string" ? msg.content : "", thinking: typeof msg.thinking === "string" ? msg.thinking : "",
    toolCalls: (msg.tool_calls || []).map((c, i) => ({ id: `call_ollama_${n}_${i}`, type: "function", function: { name: c.function?.name || "", arguments: typeof c.function?.arguments === "string" ? c.function.arguments : JSON.stringify(c.function?.arguments || {}) } })),
    done: !!j.done, finish: j.done_reason || null,
    usage: j.done ? { prompt_tokens: Number.isFinite(j.prompt_eval_count) ? j.prompt_eval_count : undefined, completion_tokens: Number.isFinite(j.eval_count) ? j.eval_count : undefined } : null,
  };
}
// one chat request for this brain: { url, headers, body, native } (native: Ollama's NDJSON stream, not OpenAI's SSE)
function chatRequest(b, req, key = "") {
  if (b.type === "ollama") {
    const body = { model: b.model, messages: toOllamaMessages(req.messages), stream: req.stream !== false, options: {} };
    if (req.tools) body.tools = req.tools;
    if (b.ctx) body.options.num_ctx = b.ctx;                                    // the context size, on every request
    if (req.max_tokens) body.options.num_predict = req.max_tokens;
    return { url: `${origin(b)}/api/chat`, headers: headersFor(b, key), body: JSON.stringify(body), native: true };
  }
  const body = { ...req, model: b.model || (b.type === "llamacpp" ? "coder" : req.model) };
  return { url: `${apiRoot(b)}/chat/completions`, headers: headersFor(b, key), body: JSON.stringify(body), native: false };
}

// ---- is it there, what is loaded, how big is its window ----
async function getJson(url, headers = {}, ms = 2500) {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(ms) });
  let j = null; try { j = await r.json(); } catch {}
  return { ok: r.ok, status: r.status, json: j };
}
const infoCache = new Map();
async function brainInfoFor(b, W = path.win32) {
  const info = { ok: false, model: null, ctx: null, ...label(b) };
  if (b.type === "llamacpp") {
    try { const h = await fetch(`${origin(b)}/health`, { signal: AbortSignal.timeout(1500) }); info.ok = h.ok; if (!h.ok) info.loading = h.status === 503; } catch { return info; }
    try { const p = (await getJson(`${origin(b)}/props`, {}, 1500)).json || {}; if (p.model_path) info.model = W.basename(String(p.model_path)); info.ctx = p.default_generation_settings?.n_ctx ?? p.n_ctx ?? null; } catch {}
    if (!info.model) { try { const m = (await getJson(`${origin(b)}/v1/models`, {}, 1500)).json || {}; info.model = m.data?.[0]?.meta?.model_path ? W.basename(m.data[0].meta.model_path) : m.data?.[0]?.id || null; } catch {} }
    return info;
  }
  // the others are asked at most every 15 s (a remote API is not polled every few seconds)
  const ck = JSON.stringify([b.type, b.baseUrl, b.model, b.apiKeyFile]), hit = infoCache.get(ck);
  if (hit && Date.now() - hit.t < 15000) return hit.v;
  info.model = b.model || null; info.ctx = b.ctx || null;
  try {
    if (b.type === "ollama") {
      const tags = await getJson(`${origin(b)}/api/tags`);
      info.ok = tags.ok && (!b.model || (tags.json?.models || []).some((m) => m.name === b.model || m.model === b.model));
      if (tags.ok && !info.ok) info.note = "model not installed";
      try { const ps = await getJson(`${origin(b)}/api/ps`); info.loaded = (ps.json?.models || []).some((m) => m.name === b.model || m.model === b.model); } catch {}
    } else {
      const key = readKey(b), r = await getJson(`${apiRoot(b)}/models`, key ? { Authorization: `Bearer ${key}` } : {});
      const ids = (r.json?.data || []).map((m) => m.id);
      info.ok = r.ok && (!b.model || !ids.length || ids.includes(b.model));
      if (!r.ok) info.note = r.status === 401 || r.status === 403 ? "the API key was refused" : `answered ${r.status}`;
      if (!info.model) info.model = ids[0] || null;
    }
  } catch { info.ok = false; }
  infoCache.set(ck, { t: Date.now(), v: info });
  return info;
}
// Ollama: load the model now (with the context size), or let it go (keep_alive: 0 frees its memory)
function ollamaLoadBody(b, unload) { return JSON.stringify(unload ? { model: b.model, keep_alive: 0 } : { model: b.model, keep_alive: "30m", ...(b.ctx ? { options: { num_ctx: b.ctx } } : {}) }); }
async function ollamaLoad(b, unload = false) {
  if (!b.model) throw new Error("no Ollama model is chosen (Settings → General)");
  const r = await fetch(`${origin(b)}/api/generate`, { method: "POST", headers: { "Content-Type": "application/json" }, body: ollamaLoadBody(b, unload), signal: AbortSignal.timeout(unload ? 8000 : 120000) });
  if (!r.ok) throw new Error(`Ollama answered ${r.status}`);
  infoCache.clear();
  return true;
}

// ---- finding models: what a server offers, or the .gguf files in a folder ----
async function probe({ type, baseUrl, apiKeyFile = "", folder = "" }, fence = FENCE) {
  if (type === "llamacpp") {
    const out = { ok: true, models: [], loras: [] };
    if (folder) Object.assign(out, scanGguf(folder));
    if (baseUrl) { try { out.running = (await fetch(`${new URL(baseUrl).origin}/health`, { signal: AbortSignal.timeout(1500) })).ok; } catch { out.running = false; } }
    return out;
  }
  const safeKeyFile = apiKeyFile ? checkApiKeyFile(apiKeyFile, fence) : "";
  const b = { type, baseUrl, apiKeyFile: safeKeyFile }, key = readKey(b, fence);
  try {
    if (type === "ollama") {
      const r = await getJson(`${origin(b)}/api/tags`, {}, 4000);
      if (!r.ok) return { ok: false, error: `Ollama answered ${r.status}` };
      return { ok: true, models: (r.json?.models || []).slice(0, 300).map((m) => ({ id: m.name || m.model, note: [m.details?.parameter_size, m.details?.quantization_level, m.size ? (m.size / 1073741824).toFixed(1) + " GB" : ""].filter(Boolean).join(" · ") })) };
    }
    const r = await getJson(`${apiRoot(b)}/models`, key ? { Authorization: `Bearer ${key}` } : {}, 6000);
    if (!r.ok) return { ok: false, error: r.status === 401 || r.status === 403 ? "the server refused the API key" : `the server answered ${r.status}` };
    return { ok: true, models: (r.json?.data || []).slice(0, 300).map((m) => ({ id: String(m.id), note: m.owned_by ? String(m.owned_by) : "" })) };
  } catch (e) { return { ok: false, error: scrub(e.cause?.code || e.message, key) }; }
}
// .gguf files under a folder (4 levels, 600 files at most): split models show once (part 1 of N); LoRA adapters and vision
// projectors are told apart by their names
function scanGguf(folder, { depth = 4, max = 600 } = {}) {
  const models = [], loras = [];
  let seen = 0;
  const walk = (dir, d) => {
    let names; try { names = readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of names) {
      if (seen >= max) return;
      const full = path.join(dir, e.name);
      if (e.isDirectory()) { if (d < depth && !e.name.startsWith(".")) walk(full, d + 1); continue; }
      if (!e.isFile() || !/\.gguf$/i.test(e.name)) continue;
      const part = e.name.match(/-(\d{5})-of-(\d{5})\.gguf$/i);
      if (part && part[1] !== "00001") continue;
      seen++;
      let size = 0; try { size = statSync(full).size; } catch {}
      const item = { path: full, name: e.name, sizeGB: Math.round(size / 107374182.4) / 10, parts: part ? Number(part[2]) : 1 };
      if (/mmproj/i.test(e.name)) continue;
      (/lora|adapter/i.test(e.name) || /[\\/]loras?[\\/]/i.test(full) ? loras : models).push(item);
    }
  };
  let ok = false; try { ok = statSync(folder).isDirectory(); } catch {}
  if (!ok) return { ok: false, error: "that folder was not found", models, loras };
  walk(folder, 0);
  const byName = (a, b) => a.name.localeCompare(b.name);
  return { ok: true, models: models.sort(byName), loras: loras.sort(byName), truncated: seen >= max };
}

export { NAMES, apiRoot, brainInfoFor, chatRequest, checkApiKeyFile, isOpenAi, keySet, label, ollamaLine, ollamaLoad, ollamaLoadBody, origin, probe, readKey, scanGguf, scrub, toOllamaMessages };
