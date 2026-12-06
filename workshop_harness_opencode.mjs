// workshop_harness_opencode.mjs — the OpenCode bridge (Day 3B, Nov 20, 2026). Part of the Workshop Lead.
// OpenCode runs its own local server (`opencode serve`, port 4096 unless told otherwise). For each task:
//   GET /event (its live event stream) -> POST /session (a new session, or the thread's earlier one)
//   -> POST /session/:id/prompt_async { agent: "plan" | "build", parts: [{ type: "text", text }] }
//   -> text and tool parts of the assistant's messages stream to the bench until session.idle
// Stop sends POST /session/:id/abort. Inspect turns go to OpenCode's read-only "plan" agent, Build turns to "build".
// OpenCode uses its own tools and permissions; Vitreum's fence and archive do not apply to it.
const DEFAULT_URL = "http://127.0.0.1:4096";
const INSTALL = "OpenCode is not answering. Install it (see opencode.ai: npm install -g opencode-ai), then run \"opencode serve\" in your project folder and test again.";
const LOCAL = ["127.0.0.1", "localhost", "[::1]"];

// the address: empty -> OpenCode's default on this PC; otherwise a plain http(s) address on this PC
function openCodeUrl(v) {
  const s = String(v || "").trim() || DEFAULT_URL;
  let u; try { u = new URL(s); } catch { throw new Error(`the OpenCode address is not a web address: "${s}"`); }
  if (!["http:", "https:"].includes(u.protocol) || u.username || u.password || u.search || u.hash) throw new Error("the OpenCode address must be a plain http(s) address");
  if (!LOCAL.includes(u.hostname)) throw new Error("OpenCode must run on this PC (127.0.0.1)");
  return u.origin;
}

// Server-Sent Events: "data: {...}" lines, blank line between events
async function* sse(body, signal) {
  const reader = body.getReader(), dec = new TextDecoder(); let buf = "";
  try {
    for (;;) {
      if (signal?.aborted) return;
      const { value, done } = await reader.read();
      if (done) return;
      buf += dec.decode(value, { stream: true });
      let i; while ((i = buf.search(/\r?\n\r?\n/)) >= 0) {
        const block = buf.slice(0, i); buf = buf.slice(i).replace(/^\r?\n\r?\n/, "");
        const data = block.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n");
        if (data) { try { yield JSON.parse(data); } catch {} }
      }
    }
  } finally { try { reader.cancel().catch(() => {}); } catch {} }
}

function openCodeDriver(url, { fetchImpl = fetch } = {}) {
  const base = () => openCodeUrl(url);
  const call = async (p, init = {}, ms = 15000) => {
    const r = await fetchImpl(base() + p, { ...init, headers: { "Content-Type": "application/json", ...(init.headers || {}) }, signal: init.signal || AbortSignal.timeout(ms) });
    if (!r.ok) throw new Error(`OpenCode answered ${r.status} for ${p.replace(/ses_[\w-]+/, "…")}`);
    return r.status === 204 ? null : r.json().catch(() => null);
  };
  return {
    async probe() {
      try { const j = await call("/global/health", {}, 2500); return { ok: true, version: j?.version || "", note: `OpenCode ${j?.version || ""} is answering at ${base()}` }; }
      catch (e) { return { ok: false, hint: /address|PC|plain/.test(e.message) ? e.message : INSTALL }; }
    },
    async run({ task, mode, signal, hooks, session }) {
      // listen first (so no event is missed); a server that holds its headers back until the first event is not waited
      // for longer than 1.5 s
      const evP = fetchImpl(base() + "/event", { headers: { Accept: "text/event-stream" }, signal });
      evP.catch(() => {});
      let events = await Promise.race([evP, new Promise((r) => setTimeout(r, 1500, null))]).catch((e) => { if (signal.aborted) throw e; throw new Error(INSTALL); });
      if (events && (!events.ok || !events.body)) throw new Error(INSTALL);
      let id = session;
      if (id) { try { await call(`/session/${encodeURIComponent(id)}`); } catch { id = null; } }
      if (!id) id = (await call("/session", { method: "POST", body: JSON.stringify({ title: task.split("\n").find((l) => l.trim())?.slice(0, 80) || "Vitreum task" }) }))?.id;
      if (!id) throw new Error("OpenCode did not start a session");
      let stopped = null;                                                       // Stop: OpenCode is told before the turn ends
      const stop = () => { stopped = call(`/session/${encodeURIComponent(id)}/abort`, { method: "POST" }, 5000).catch(() => {}); };
      signal.addEventListener("abort", stop, { once: true });
      try {
        await call(`/session/${encodeURIComponent(id)}/prompt_async`, { method: "POST", body: JSON.stringify({ agent: mode === "build" ? "build" : "plan", parts: [{ type: "text", text: task }] }) });
        hooks.status(`OpenCode is working (${mode === "build" ? "build" : "plan"} agent)…`);
        if (!events) { events = await evP.catch((e) => { if (signal.aborted) throw e; throw new Error(INSTALL); }); if (!events.ok || !events.body) throw new Error(INSTALL); }
        const roles = new Map(), seen = new Map(), tools = new Map();
        for await (const ev of sse(events.body, signal)) {
          const p = ev.properties || {};
          if (ev.type === "message.updated" && p.info?.sessionID === id) roles.set(p.info.id, p.info.role);
          else if (ev.type === "message.part.updated" && p.part?.sessionID === id) {
            const part = p.part;
            if (roles.get(part.messageID) !== "assistant") continue;           // the user's own prompt is not echoed
            if (part.type === "text" || part.type === "reasoning") {
              const was = seen.get(part.id) || 0, full = String(part.text || "");
              const add = typeof p.delta === "string" ? p.delta : full.slice(was);
              seen.set(part.id, typeof p.delta === "string" ? was + add.length : full.length);
              if (add) (part.type === "text" ? hooks.text : hooks.think)(add);
            } else if (part.type === "tool") {
              const st = part.state || {}, key = part.callID || part.id;
              if (!tools.has(key)) { tools.set(key, 1); hooks.tool({ key, name: part.tool, input: st.input }); }
              if ((st.status === "completed" || st.status === "error") && tools.get(key) === 1) { tools.set(key, 2); hooks.tool({ key, name: part.tool, output: st.output ?? st.error, done: true, isError: st.status === "error" }); }
            }
          } else if (ev.type === "session.error" && (!p.sessionID || p.sessionID === id)) throw new Error(`OpenCode: ${p.error?.data?.message || p.error?.name || "error"}`);
          else if (ev.type === "session.idle" && p.sessionID === id) break;
        }
        if (signal.aborted) throw Object.assign(new Error("Stopped."), { name: "AbortError" });
        return { session: id };
      } finally {
        signal.removeEventListener("abort", stop); if (stopped) await stopped; try { if (events?.body && !events.body.locked) events.body.cancel().catch(() => {}); } catch {} }
    },
  };
}

export { DEFAULT_URL, openCodeDriver, openCodeUrl, sse };
