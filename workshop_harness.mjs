// workshop_harness.mjs — which program does the coding work for a task (Day 3B, Nov 20, 2026). Part of the Workshop Lead.
// getHarness(cfg) gives one adapter: { id, label, isExternal, probe(), runTask(ctx, callbacks), abort(ctx) }
//   builtin   Vitreum's own Coder loop (workshop_run.mjs), unchanged: the fence, archive-before-edit, the tests
//   opencode  a local OpenCode server (opencode serve), workshop_harness_opencode.mjs
//   pi        the Pi coding agent in RPC mode (pi --mode rpc), workshop_harness_pi.mjs
//   codex     the Codex CLI (codex exec --json), pointed at Vitreum's brain through a loopback Responses-API shim,
//             workshop_harness_codex.mjs + workshop_codex_shim.mjs (Dec 5, 2026)
// ctx = { job, signal } (the page's task, and the Stop button's signal); callbacks = { emit } (the page's live events).
// An external harness works with its own tools and permissions: Vitreum's fence and automatic archive do not apply to
// it. The thread is still kept in Workshop\Sessions\ and shown on the bench like any other.
import { dayOf, hms, nice, redact } from "./workshop_helpers.mjs";
import { autoTitle, readThread, runTask, saveThread } from "./workshop_run.mjs";
import { openCodeDriver } from "./workshop_harness_opencode.mjs";
import { piDriver } from "./workshop_harness_pi.mjs";
import { codexDriver } from "./workshop_harness_codex.mjs";

const LABELS = { builtin: "Vitreum Built-In", opencode: "OpenCode", pi: "Pi", codex: "Codex CLI" };
const cut = (s, n) => (String(s ?? "").length > n ? String(s).slice(0, n) + "…" : String(s ?? ""));

// one turn through an external harness: the same thread file and page events as a built-in turn
async function runExternal(id, driver, job, emit, signal, io = { readThread, saveThread, now: () => new Date() }) {
  const started = io.now();
  const thread = job.threadId ? io.readThread(job.threadId) : {
    v: 3, id: `${dayOf(started)}_${hms(started)}_${(autoTitle(job.task).toLowerCase().match(/[a-z0-9]+/g) || ["task"]).slice(0, 6).join("-").slice(0, 40)}`,
    title: autoTitle(job.task), created: started.toISOString(), updated: started.toISOString(), messages: null, changed: [], turns: [], desk: {},
  };
  job.onThread?.(thread.id);
  const turnNo = thread.turns.length + 1, mode = job.mode === "build" ? "build" : "inspect", steps = [], open = new Map();
  let text = "", thinking = "", status = "running", error = null;
  emit({ type: "start", id: thread.id, turn: turnNo, title: thread.title, mode, allowDesk: false });
  emit({ type: "status", text: `${LABELS[id]} is working…` });
  const step = (s) => { const st = { n: steps.length + 1, t: Date.now(), icon: s.icon || "•", label: redact(cut(s.label, 300)), tool: s.tool || null, input: s.input ? redact(cut(s.input, 6000)) : null, output: s.output ? redact(cut(s.output, 20000)) : null }; steps.push(st); emit({ type: "step", ...st }); return st; };
  const hooks = {
    text: (t) => { text += t; emit({ type: "text", t }); },
    think: (t) => { thinking += t; emit({ type: "think", t }); },
    tool: ({ key, name, input, output, done, isError }) => {                    // a tool call starts, then finishes
      if (!done) { if (!open.has(key)) open.set(key, step({ icon: "🔧", label: `${name}`, tool: name, input: typeof input === "string" ? input : JSON.stringify(input ?? {}, null, 2) })); return; }
      open.delete(key);
      step({ icon: isError ? "⚠️" : "✓", label: `${name} ${isError ? "failed" : "done"}`, tool: name, output: typeof output === "string" ? output : JSON.stringify(output ?? "", null, 2) });
    },
    status: (t) => emit({ type: "status", text: t }),
  };
  const openTurns = thread.turns.filter((t) => !t.allowDesk);
  const earlier = openTurns.length ? `Earlier in this thread:\n${openTurns.slice(-3).map((t) => `- Turn ${t.n}: ${autoTitle(t.task)} -> ${cut(t.report, 600)}`).join("\n")}\n\n` : "";
  try {
    const r = await driver.run({ task: earlier + job.task, mode, signal, hooks, session: thread.external?.harness === id ? thread.external.session : null });
    if (r?.session) thread.external = { harness: id, session: r.session };
    status = signal.aborted ? "stopped" : "done";
  } catch (e) {
    status = signal.aborted ? "stopped" : "error"; error = signal.aborted ? "Stopped before the harness finished." : e.message;
    step({ icon: signal.aborted ? "■" : "⚠️", label: error });
  }
  const finished = io.now(), report = text.trim() || `_(No reply from ${LABELS[id]}${error ? `: ${error}` : ""})_`;
  const copy = redact([`# Workshop Lead Report — ${nice(finished)}`, `**Thread:** ${thread.title}${turnNo > 1 ? ` · follow-up ${turnNo}` : ""} · **Mode:** ${mode} · **Harness:** ${LABELS[id]} (its own permissions; no Vitreum archive or fence)`,
    "", "## Task", "```text", job.task.trim(), "```", "", `## ${LABELS[id]}'s reply`, "", report, "", "## Tool log (as the harness reported it)", ...steps.map((s, i) => `${i + 1}. ${s.icon} ${s.label}`)].join("\n"));
  thread.turns.push({ n: turnNo, started: started.toISOString(), finished: finished.toISOString(), mode, allowDesk: false, harness: id, task: job.task, pins: job.pins || [],
    status, error, steps, archives: [], changed: [], tests: [], thinking: redact(cut(thinking, 200000)), report: redact(report), copy });
  thread.v = 3; thread.updated = finished.toISOString();
  try { io.saveThread(thread); } catch (e) { emit({ type: "step", n: steps.length + 1, icon: "⚠️", label: `Could not save this thread: ${e.message}` }); }
  emit({ type: "report", copy, reply: redact(report), id: thread.id, turn: turnNo, status });
  emit({ type: "done", id: thread.id, turn: turnNo, status, title: thread.title });
}

function getHarness(cfg, deps = {}) {
  const h = cfg.harness || { type: "builtin" }, id = LABELS[h.type] ? h.type : "builtin";
  if (id === "builtin") {
    return { id, label: LABELS.builtin, isExternal: false, probe: async () => ({ ok: true, note: "built in" }),
      runTask: (ctx, cb) => (deps.runTask || runTask)(ctx.job, cb.emit, ctx.signal), abort: () => {} };
  }
  const driver = id === "opencode" ? openCodeDriver(h.externalUrl, deps)
    : id === "codex" ? codexDriver(h.externalCmd, { cwd: cfg.root, backend: cfg.backend || null, ...deps })
    : piDriver(h.externalCmd, { cwd: cfg.root, backend: cfg.backend || null, ...deps });
  return { id, label: LABELS[id], isExternal: true, probe: () => driver.probe(),
    runTask: (ctx, cb) => runExternal(id, driver, { ...ctx.job, allowDesk: false }, cb.emit, ctx.signal, deps.io),
    abort: (ctx) => { try { ctx.abort?.(); } catch {} } };
}

export { LABELS, getHarness, runExternal };
