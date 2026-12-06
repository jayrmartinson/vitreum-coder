// workshop_codex_shim.mjs — a small loopback OpenAI Responses-API shim for the Codex CLI harness (Dec 5, 2026). Part of the Workshop Lead.
// Codex CLI speaks the Responses API (POST /v1/responses, a stream of response.* events). Local brains — llama-server,
// Ollama, LM Studio, any OpenAI-style server — speak Chat Completions. For one Codex run, this shim listens on
// 127.0.0.1 (a free port, never another address) and translates:
//   Responses request  -> instructions + input items (message, function_call, function_call_output, reasoning, and the
//                         local_shell / custom tool variants) become Chat Completions messages; only type "function"
//                         tools go upstream (llama-server answers 400 "'type' of tool must be 'function'" otherwise)
//   Chat Completions   -> response.created, response.output_item.added, response.output_text.delta,
//   (stream or JSON)      response.reasoning_text.delta, response.function_call_arguments.delta, response.output_item.done,
//                         response.completed (or response.failed), so Codex can run tool call after tool call
// Each run gets a random token: a request without "Authorization: Bearer <token>" is refused (other programs on this PC
// cannot borrow the brain through it). The upstream API key is only ever put in the upstream request's header and is
// taken out of any error text. Nothing is logged: no key, no prompt, no reply. Zero dependencies (node:http, node:crypto).
import http from "node:http";
import { randomBytes } from "node:crypto";

const BODY_MAX = 32 * 1024 * 1024;                                              // Codex resends the whole history every round
const textOf = (c) => {
  if (c == null) return "";
  if (typeof c === "string") return c;
  if (Array.isArray(c)) return c.map((p) => (typeof p === "string" ? p : p?.text ?? p?.output ?? "")).filter(Boolean).join("\n");
  if (typeof c === "object") return typeof c.content === "string" ? c.content : Array.isArray(c.content) ? textOf(c.content) : typeof c.text === "string" ? c.text : JSON.stringify(c);
  return String(c);
};
const argStr = (a) => (typeof a === "string" ? a : JSON.stringify(a ?? {}));
const scrubKey = (t, key) => { let s = String(t ?? ""); if (key) s = s.split(key).join("…[hidden]"); return s.replace(/(Bearer\s+)[^\s"']+/gi, "$1…[hidden]").slice(0, 600); };

// ---- request: Responses -> Chat Completions ----
function toChatMessages(body) {
  const system = [], msgs = [];
  if (typeof body.instructions === "string" && body.instructions.trim()) system.push(body.instructions);
  const input = typeof body.input === "string" ? [{ type: "message", role: "user", content: body.input }] : Array.isArray(body.input) ? body.input : [];
  let pendingReasoning = "";
  const lastAssistant = () => { const m = msgs.at(-1); if (m && m.role === "assistant" && !m._closed) return m; const n = { role: "assistant", content: null }; if (pendingReasoning) { n.reasoning_content = pendingReasoning; pendingReasoning = ""; } msgs.push(n); return n; };
  const addCall = (id, name, args) => { const a = lastAssistant(); (a.tool_calls ||= []).push({ id: String(id || `call_${msgs.length}`), type: "function", function: { name: String(name || "tool"), arguments: argStr(args) } }); };
  for (const it of input) {
    if (!it || typeof it !== "object") continue;
    const type = it.type || (it.role ? "message" : "");
    if (type === "message") {
      const role = it.role === "developer" || it.role === "system" ? "system" : it.role === "assistant" ? "assistant" : "user";
      const text = Array.isArray(it.content) ? it.content.map((p) => (typeof p === "string" ? p : p?.type === "input_image" ? "[image omitted]" : p?.text ?? "")).filter(Boolean).join("\n") : textOf(it.content);
      if (role === "system") { if (text.trim()) system.push(text); continue; }
      if (role === "assistant") { const a = lastAssistant(); a.content = (a.content ? a.content + "\n" : "") + text; continue; }
      msgs.push({ role: "user", content: text });
    } else if (type === "function_call") addCall(it.call_id || it.id, it.name, it.arguments);
    else if (type === "custom_tool_call") addCall(it.call_id || it.id, it.name, { input: it.input ?? "" });
    else if (type === "local_shell_call") addCall(it.call_id || it.id, "shell", { command: it.action?.command ?? [] });
    else if (type === "function_call_output" || type === "custom_tool_call_output" || type === "local_shell_call_output") {
      const a = msgs.at(-1); if (a && a.role === "assistant") a._closed = true;
      msgs.push({ role: "tool", tool_call_id: String(it.call_id || ""), content: textOf(it.output) });
    } else if (type === "reasoning") {
      const r = [...(it.content || []), ...(it.summary || [])].map((p) => p?.text || "").filter(Boolean).join("\n");
      if (r) pendingReasoning += (pendingReasoning ? "\n" : "") + r;
    }
    // anything else (web_search_call, images, …) has no Chat Completions form and is left out
  }
  for (const m of msgs) { delete m._closed; if (m.role === "assistant" && m.content == null && !m.tool_calls) m.content = ""; }
  return [...(system.length ? [{ role: "system", content: system.join("\n\n") }] : []), ...msgs];
}
// only function tools go upstream (Responses' flat { type, name, parameters } -> Chat's { type, function: {…} })
function toChatTools(tools) {
  if (!Array.isArray(tools)) return [];
  return tools.filter((t) => t && t.type === "function" && (t.name || t.function?.name)).map((t) => (t.function
    ? { type: "function", function: { name: t.function.name, description: t.function.description || "", parameters: t.function.parameters || { type: "object", properties: {} } } }
    : { type: "function", function: { name: t.name, description: t.description || "", parameters: t.parameters || { type: "object", properties: {} } } }));
}
function toChatRequest(body, model) {
  const req = { model: model || body.model || "default", messages: toChatMessages(body), stream: body.stream !== false };
  const tools = toChatTools(body.tools);
  if (tools.length) { req.tools = tools; req.tool_choice = typeof body.tool_choice === "string" ? body.tool_choice : "auto"; if (typeof body.parallel_tool_calls === "boolean") req.parallel_tool_calls = body.parallel_tool_calls; }
  if (Number.isFinite(body.temperature)) req.temperature = body.temperature;
  if (Number.isFinite(body.top_p)) req.top_p = body.top_p;
  if (Number.isFinite(body.max_output_tokens)) req.max_tokens = body.max_output_tokens;
  if (req.stream) req.stream_options = { include_usage: true };
  return req;
}

// ---- reply: Chat Completions -> Responses events ----
function responder(write, model) {
  const id = `resp_${randomBytes(8).toString("hex")}`, created = Math.floor(Date.now() / 1000), output = [];
  let seq = 0, msg = null, rsn = null, usage = null, ended = false;
  const calls = new Map();                                                        // tool_calls index -> { item, oi }
  let lastKey = null;                                                             // the call a delta without an index belongs to
  const ev = (type, o = {}) => write(type, { type, sequence_number: seq++, ...o });
  const base = (status) => ({ id, object: "response", created_at: created, status, model, output: status === "in_progress" ? [] : output.filter(Boolean) });
  const closeReasoning = () => {
    if (!rsn) return; const r = rsn; rsn = null;
    ev("response.reasoning_text.done", { item_id: r.item.id, output_index: r.oi, content_index: 0, text: r.text });
    output[r.oi] = { ...r.item, content: [{ type: "reasoning_text", text: r.text }] };
    ev("response.output_item.done", { output_index: r.oi, item: output[r.oi] });
  };
  const closeMessage = () => {
    if (!msg) return; const m = msg; msg = null;
    const part = { type: "output_text", text: m.text, annotations: [] };
    ev("response.output_text.done", { item_id: m.item.id, output_index: m.oi, content_index: 0, text: m.text });
    ev("response.content_part.done", { item_id: m.item.id, output_index: m.oi, content_index: 0, part });
    output[m.oi] = { ...m.item, status: "completed", content: [part] };
    ev("response.output_item.done", { output_index: m.oi, item: output[m.oi] });
  };
  const api = {
    start() { ev("response.created", { response: base("in_progress") }); ev("response.in_progress", { response: base("in_progress") }); },
    reasoning(d) {
      if (!d) return;
      if (!rsn) { const oi = output.push(null) - 1; rsn = { oi, text: "", item: { type: "reasoning", id: `rs_${id.slice(5)}_${oi}`, summary: [] } }; ev("response.output_item.added", { output_index: oi, item: { ...rsn.item, content: [] } }); }
      rsn.text += d; ev("response.reasoning_text.delta", { item_id: rsn.item.id, output_index: rsn.oi, content_index: 0, delta: d });
    },
    text(d) {
      if (!d) return; closeReasoning();
      if (!msg) {
        const oi = output.push(null) - 1; msg = { oi, text: "", item: { type: "message", id: `msg_${id.slice(5)}_${oi}`, role: "assistant", status: "in_progress", content: [] } };
        ev("response.output_item.added", { output_index: oi, item: msg.item });
        ev("response.content_part.added", { item_id: msg.item.id, output_index: oi, content_index: 0, part: { type: "output_text", text: "", annotations: [] } });
      }
      msg.text += d; ev("response.output_text.delta", { item_id: msg.item.id, output_index: msg.oi, content_index: 0, delta: d });
    },
    toolDelta(tc) {
      // no index (some servers): the open call goes on, unless the delta names a different call id (then it is a new call)
      const k = Number.isInteger(tc.index) ? tc.index : lastKey !== null && !(tc.id && calls.get(lastKey)?.item.call_id !== tc.id) ? lastKey : calls.size;
      lastKey = k;
      let c = calls.get(k);
      if (!c) {
        closeReasoning(); closeMessage();
        const oi = output.push(null) - 1, callId = tc.id || `call_${id.slice(5)}_${k}`;
        c = { oi, args: "", item: { type: "function_call", id: `fc_${id.slice(5)}_${oi}`, call_id: callId, name: tc.function?.name || "", arguments: "", status: "in_progress" } };
        calls.set(k, c); ev("response.output_item.added", { output_index: oi, item: { ...c.item } });
      } else if (tc.function?.name && !c.item.name) c.item.name = tc.function.name;
      const d = tc.function?.arguments;
      if (d) { const s = typeof d === "string" ? d : JSON.stringify(d); c.args += s; ev("response.function_call_arguments.delta", { item_id: c.item.id, output_index: c.oi, delta: s }); }
    },
    usage(u) { if (u) usage = u; },
    finish() {
      if (ended) return; ended = true;
      closeReasoning(); closeMessage();
      for (const c of calls.values()) {
        const args = c.args || "{}";
        ev("response.function_call_arguments.done", { item_id: c.item.id, output_index: c.oi, arguments: args });
        output[c.oi] = { ...c.item, arguments: args, status: "completed" };
        ev("response.output_item.done", { output_index: c.oi, item: output[c.oi] });
      }
      const inT = usage?.prompt_tokens ?? 0, outT = usage?.completion_tokens ?? 0;
      const done = { ...base("completed"), usage: { input_tokens: inT, input_tokens_details: { cached_tokens: usage?.prompt_tokens_details?.cached_tokens ?? 0 }, output_tokens: outT, output_tokens_details: { reasoning_tokens: usage?.completion_tokens_details?.reasoning_tokens ?? 0 }, total_tokens: usage?.total_tokens ?? inT + outT } };
      ev("response.completed", { response: done });
      return done;
    },
    fail(message, code = "upstream_error") {
      if (ended) return; ended = true;
      const f = { ...base("failed"), error: { code, message } };
      ev("response.failed", { response: f });
      return f;
    },
  };
  return api;
}
// one Chat Completions choice delta (streamed chunk or a whole message) into the responder. A whole message's calls are
// complete, so a missing index is their place in the list; a streamed delta without one is left to toolDelta (Dec 6, 2026)
function feedChoice(r, m, streamed = false) {
  if (!m) return;
  const think = m.reasoning_content ?? m.reasoning ?? m.thinking;
  if (typeof think === "string") r.reasoning(think);
  if (typeof m.content === "string") r.text(m.content);
  if (Array.isArray(m.tool_calls)) m.tool_calls.forEach((tc, i) => r.toolDelta(streamed || Number.isInteger(tc.index) ? tc : { ...tc, index: i }));
}

// ---- the server ----
async function startCodexShim({ upstreamBaseUrl, model = "", apiKey = "", fetchImpl = globalThis.fetch, token = randomBytes(24).toString("hex"), host = "127.0.0.1" } = {}) {
  if (host !== "127.0.0.1") throw new Error("the Codex shim listens on 127.0.0.1 only");
  let up; try { up = new URL(String(upstreamBaseUrl || "")); } catch { throw new Error("the Codex shim needs the brain's address (like http://127.0.0.1:28505/v1)"); }
  if (!["http:", "https:"].includes(up.protocol) || up.username || up.password) throw new Error("the brain's address must be a plain http(s) address");
  const chatUrl = `${String(upstreamBaseUrl).replace(/\/+$/, "")}/chat/completions`;
  const inflight = new Set();

  async function handleResponses(req, res, raw) {
    let body; try { body = JSON.parse(raw); } catch { res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: { message: "bad JSON" } })); return; }
    let chat;
    try { chat = toChatRequest(body, model); }                                     // a request it can't translate: a clean 400, not a blank 500
    catch (e) { res.writeHead(400, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: { message: `could not translate the request: ${e.message}` } })); return; }
    const wantStream = body.stream !== false, useModel = chat.model;
    const ac = new AbortController(); inflight.add(ac);
    res.on("close", () => ac.abort());                                           // Codex hung up (or was stopped): stop the brain too
    const sse = (type, data) => { if (!res.writableEnded) res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`); };
    let collected = null;
    const r = responder(wantStream ? sse : () => {}, useModel);
    if (wantStream) { res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" }); res.flushHeaders?.(); }
    r.start();
    try {
      const headers = { "Content-Type": "application/json", Accept: chat.stream ? "text/event-stream" : "application/json" };
      if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
      const ur = await fetchImpl(chatUrl, { method: "POST", headers, body: JSON.stringify(chat), signal: ac.signal });
      if (!ur.ok) {
        const t = await ur.text().catch(() => "");
        let why = t; try { why = JSON.parse(t)?.error?.message || JSON.parse(t)?.error || t; } catch {}
        throw Object.assign(new Error(`the brain answered ${ur.status}: ${scrubKey(typeof why === "string" ? why : JSON.stringify(why), apiKey)}`), { status: ur.status });
      }
      const ct = String(ur.headers.get("content-type") || "");
      if (chat.stream && /event-stream/i.test(ct) && ur.body) {
        const dec = new TextDecoder(); let buf = "";
        const onLine = (l) => {
          if (!l.startsWith("data:")) return;
          const d = l.slice(5).trim(); if (!d || d === "[DONE]") return;
          let j; try { j = JSON.parse(d); } catch { return; }
          if (j.error) throw new Error(`the brain reported: ${scrubKey(j.error.message || JSON.stringify(j.error), apiKey)}`);
          if (j.usage) r.usage(j.usage);
          feedChoice(r, j.choices?.[0]?.delta, true);
        };
        for await (const chunk of ur.body) {
          buf += dec.decode(chunk, { stream: true }); let i;
          while ((i = buf.indexOf("\n")) >= 0) { const l = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1); onLine(l); }
        }
        buf += dec.decode(); if (buf.trim()) onLine(buf.trim());
      } else {
        const j = JSON.parse(await ur.text());                                   // a brain that answers in one piece
        r.usage(j.usage); feedChoice(r, j.choices?.[0]?.message);
      }
      collected = r.finish();
    } catch (e) {
      if (ac.signal.aborted && res.destroyed) { inflight.delete(ac); return; }
      collected = r.fail(ac.signal.aborted ? "stopped" : scrubKey(e.message, apiKey), e.status ? `http_${e.status}` : "upstream_error");
      if (!wantStream) { inflight.delete(ac); res.writeHead(e.status && e.status < 500 ? e.status : 502, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: collected.error })); return; }
    }
    inflight.delete(ac);
    if (wantStream) res.end();
    else { res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify(collected)); }
  }

  const srv = http.createServer((req, res) => {
    const url = new URL(req.url || "/", "http://127.0.0.1"), p = url.pathname.replace(/\/+$/, "");
    if ((req.headers.authorization || "") !== `Bearer ${token}`) { res.writeHead(401, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: { message: "unauthorized" } })); req.resume(); return; }
    if (req.method === "GET" && (p === "/v1/models" || p === "/models")) {
      res.writeHead(200, { "Content-Type": "application/json" }); res.end(JSON.stringify({ object: "list", data: [{ id: model || "default", object: "model", owned_by: "vitreum" }], models: [] })); return;
    }
    if (req.method !== "POST" || (p !== "/v1/responses" && p !== "/responses")) { res.writeHead(404, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: { message: "not found" } })); req.resume(); return; }
    const parts = []; let n = 0, over = false;
    req.on("data", (c) => { if (over) return; n += c.length; if (n > BODY_MAX) { over = true; res.writeHead(413); res.end(); req.destroy(); return; } parts.push(c); });
    req.on("end", () => { if (!over) handleResponses(req, res, Buffer.concat(parts).toString("utf8")).catch(() => { try { if (!res.headersSent) res.writeHead(500); res.end(); } catch {} }); });
  });
  await new Promise((resolve, reject) => { srv.once("error", reject); srv.listen(0, host, () => { srv.off("error", reject); resolve(); }); });
  const addr = srv.address();
  if (!addr || addr.address !== "127.0.0.1") { srv.close(); throw new Error("the Codex shim did not bind to 127.0.0.1"); }
  let closed = false;
  const close = () => new Promise((resolve) => {
    if (closed) return resolve(); closed = true;
    for (const ac of inflight) { try { ac.abort(); } catch {} }
    srv.close(() => resolve()); srv.closeAllConnections?.();
  });
  return { url: `http://127.0.0.1:${addr.port}`, token, close, get closed() { return closed; }, server: srv };
}

export { startCodexShim, toChatMessages, toChatRequest, toChatTools };
