// workshop_coder.mjs — 5. talking to the Coder (llama.cpp, Ollama, LM Studio or another OpenAI-style server, picked in
// Settings): status, streaming chat, text tool calls
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { MAX_TOKENS, W, outputBudgetOf } from "./workshop_consts.mjs";
import { live } from "./workshop_config.mjs";
import { brainInfoFor, chatRequest, ollamaLine, readKey, scrub } from "./workshop_backends.mjs";

// ======================================================================================================================
// 5. TALKING TO THE CODER
// ======================================================================================================================
// is the brain there, which model, how big a window: asked of whichever brain is picked in Settings (workshop_backends.mjs)
async function brainInfo() { return brainInfoFor(live().backend, W); }

// splits a stream into what is shown and what is thinking (<think>…</think>), even when a tag arrives in pieces
function stripUnquotedEndThink(text) {
  const saved = [];
  let masked = String(text || "").replace(/```[\s\S]*?```|`[^`\r\n]*<\/think>[^`\r\n]*`/gi, (m) => {
    const id = saved.push(m) - 1;
    return "\u0000CODE_" + id + "\u0000";
  });
  if (/<\/think>/i.test(masked)) masked = masked.split(/<\/think>/i).pop();
  return masked.replace(/\u0000CODE_(\d+)\u0000/g, (_, i) => saved[Number(i)] ?? "");
}

function thinkSplitter(onText, onThink) {
  let inThink = false, pend = "", lastChar = "";
  const partial = (s, tag) => { for (let k = Math.min(tag.length - 1, s.length); k > 0; k--) if (tag.startsWith(s.slice(-k))) return k; return 0; };
  const send = (chunk, isThink) => { if (!chunk) return; lastChar = chunk[chunk.length - 1]; (isThink ? onThink : onText)(chunk); };
  return {
    feed(s) {
      pend += s;
      for (;;) {
        const tag = inThink ? "</think>" : "<think>", i = pend.indexOf(tag);
        if (i < 0) { const keep = partial(pend, tag), out = pend.slice(0, pend.length - keep); send(out, inThink); pend = pend.slice(pend.length - keep); return; }
        const before = i > 0 ? pend[i - 1] : lastChar;
        if (before === "`") {
          send(pend.slice(0, i + tag.length), inThink);
          pend = pend.slice(i + tag.length);
          continue;
        }
        if (i) send(pend.slice(0, i), inThink);
        pend = pend.slice(i + tag.length); inThink = !inThink;
      }
    },
    end() { if (pend) send(pend, inThink); pend = ""; },
  };
}

// Qwen3-Coder sometimes writes its tool call as text; this reads both of its text forms
function textToolCalls(text) {
  const calls = [];
  let blocks = text.match(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/g) || [];
  if (!blocks.length && /<function=[\w-]+>/.test(text)) blocks = text.match(/<function=[\w-]+>[\s\S]*?(?:<\/function>|$)/g) || [];
  for (const b of blocks) {
    const inner = b.replace(/^<tool_call>/, "").replace(/<\/tool_call>$/, "").trim();
    try { const j = JSON.parse(inner); if (j.name) { calls.push({ name: j.name, arguments: typeof j.arguments === "string" ? j.arguments : JSON.stringify(j.arguments || {}) }); continue; } } catch {}
    const fm = inner.match(/<function=([\w-]+)>([\s\S]*?)(?:<\/function>|$)/);
    if (!fm) continue;
    const a = {};
    for (const pmatch of fm[2].matchAll(/<parameter=([\w-]+)>\r?\n?([\s\S]*?)\r?\n?<\/parameter>/g)) a[pmatch[1]] = pmatch[2];
    calls.push({ name: fm[1], arguments: JSON.stringify(a) });
  }
  return { calls: calls.map((c, i) => ({ id: `call_txt_${Date.now()}_${i}`, type: "function", function: c })), rest: text.replace(/<tool_call>[\s\S]*?(?:<\/tool_call>|$)/g, "").replace(/<function=[\w-]+>[\s\S]*?(?:<\/function>|$)/g, "").trim() };
}

// the real prompt size the Coder counted: usage.prompt_tokens is the whole prompt; timings.prompt_n is only the part it
// had to read fresh, so the cached part (timings.cache_n) is added back
function usageOf(usage, timings) {
  const prompt = Number.isFinite(usage?.prompt_tokens) ? usage.prompt_tokens
    : Number.isFinite(timings?.prompt_n) ? timings.prompt_n + (Number(timings.cache_n) || 0) : null;
  const completion = Number.isFinite(usage?.completion_tokens) ? usage.completion_tokens : Number.isFinite(timings?.predicted_n) ? timings.predicted_n : null;
  return { prompt, completion };
}

// max_tokens: an explicit opts.maxTokens (the Thread Desk fold's 900, the memory keeper's cards) as given; else the answer room
// for the same window the prompt budget used (ctx.brain.ctx, what promptBudgetOf got in workshop_run.mjs; Dec 8, 2026), so
// prompt + answer fit it; MAX_TOKENS when the window is not known
const answerRoom = (ctx, opts) => opts.maxTokens || (Number(ctx && ctx.brain && ctx.brain.ctx) > 0 ? outputBudgetOf(ctx.brain.ctx) : MAX_TOKENS);
async function chat(messages, tools, ctx, opts = {}) {
  const body = { model: "coder", messages, stream: true, max_tokens: answerRoom(ctx, opts), stream_options: { include_usage: true } };
  if (tools) { body.tools = tools; body.tool_choice = "auto"; }
  const b = opts.backend || live().backend, key = readKey(b), rq = chatRequest(b, body, key);
  const res = await fetch(rq.url, { method: "POST", headers: rq.headers, body: rq.body, signal: ctx.signal });
  if (!res.ok) throw new Error(`The Coder answered with an error (${res.status}): ${scrub((await res.text()).slice(0, 500), key)}`);
  let text = "", reasoning = "", finish = null, usage = null, timings = null, sawReasoningField = false; const calls = [];
  const emitText = (t) => { text += t; ctx.emit({ type: "text", t }); };
  const emitThink = (t) => { reasoning += t; ctx.thinking += t; ctx.emit({ type: "think", t }); };
  const sp = thinkSplitter(emitText, emitThink);
  if (rq.native) {
    // Ollama's own stream: one JSON object a line; thinking and tool calls come whole, the last line has the counts
    const dec = new TextDecoder(); let buf = "", n = 0;
    const take = (line) => {
      if (!line.trim()) return;
      let j; try { j = JSON.parse(line); } catch { return; }
      if (j.error) throw new Error(`The Coder answered with an error: ${scrub(j.error, key)}`);
      const o = ollamaLine(j, n++);
      if (o.thinking) { sawReasoningField = true; emitThink(o.thinking); }
      if (o.content) { if (sawReasoningField) emitText(o.content); else sp.feed(o.content); }
      for (const c of o.toolCalls) calls.push(c);
      if (o.done) { finish = o.finish === "length" ? "length" : "stop"; usage = o.usage; }
    };
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let k; while ((k = buf.indexOf("\n")) >= 0) { const line = buf.slice(0, k); buf = buf.slice(k + 1); take(line); }
    }
    take(buf);
  } else if (/event-stream/i.test(res.headers.get("content-type") || "")) {
    const dec = new TextDecoder(); let buf = "";
    for await (const chunk of res.body) {
      buf += dec.decode(chunk, { stream: true });
      let k;
      while ((k = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, k).trim(); buf = buf.slice(k + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim(); if (data === "[DONE]") continue;
        let j; try { j = JSON.parse(data); } catch { continue; }
        if (j.usage) usage = j.usage;
        if (j.timings) timings = j.timings;
        const ch = j.choices?.[0]; if (!ch) continue;
        if (ch.finish_reason) finish = ch.finish_reason;
        const d = ch.delta || {};
        if (typeof d.reasoning_content === "string" && d.reasoning_content) { sawReasoningField = true; emitThink(d.reasoning_content); }
        if (typeof d.content === "string" && d.content) { if (sawReasoningField) emitText(d.content); else sp.feed(d.content); }
        for (const tc of d.tool_calls || []) {
          const i = tc.index ?? calls.length;
          calls[i] ??= { id: "", type: "function", function: { name: "", arguments: "" } };
          if (tc.id) calls[i].id = tc.id;
          if (tc.function?.name) calls[i].function.name += tc.function.name;
          if (tc.function?.arguments) calls[i].function.arguments += tc.function.arguments;
        }
      }
    }
  } else {
    const j = await res.json(), msg = j.choices?.[0]?.message || {};
    finish = j.choices?.[0]?.finish_reason; usage = j.usage || null; timings = j.timings || null;
    if (msg.reasoning_content) { sawReasoningField = true; emitThink(msg.reasoning_content); }
    if (msg.content) { if (sawReasoningField) emitText(msg.content); else sp.feed(msg.content); }
    for (const c of msg.tool_calls || []) calls.push(c);
  }
  sp.end();
  if (!sawReasoningField && text.includes("</think>")) text = stripUnquotedEndThink(text);           // Qwen's rule: strip real </think> preamble, never backticked/fenced prose
  let toolCalls = calls.filter((c) => c && c.function?.name).map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
  if (!toolCalls.length && tools && /<tool_call>|<function=/.test(text)) { const t = textToolCalls(text); toolCalls = t.calls; text = t.rest; }
  return { text: text.trim(), reasoning: reasoning.trim(), toolCalls, cutOff: finish === "length", usage: usageOf(usage, timings) };
}

export { answerRoom, brainInfo, chat, stripUnquotedEndThink, textToolCalls, thinkSplitter, usageOf };
