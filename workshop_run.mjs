// workshop_run.mjs — 6. a thread, one turn at a time: runTask, thread files, the Lead Report
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { CONFIG, DEMO, OWNER, FORCE_AT, KEEP_TOOL_RESULTS, KEEP_TOOL_RESULTS_MIN, PRUNE_AT, READ_MAX_CHARS, SESSIONS, SLIDE_AT, TOOL_MSG_CAP, W, WORKSHOP, WRAP_AT } from "./workshop_consts.mjs";
import { FenceError, fence, rel } from "./workshop_fence.mjs";
import { cardsIn, cut, dayOf, hms, nice, recallShelf, redact, tail } from "./workshop_helpers.mjs";
import { BUILD_TOOLS, READ_TOOLS, readNumbered } from "./workshop_tools.mjs";
import { runTool } from "./workshop_tools_more.mjs";
import { finalizeTurnSnapshot } from "./workshop_snapshots.mjs";
import { isHouse, publicTools } from "./workshop_prompt_generic.mjs";
import { brainInfo, chat } from "./workshop_coder.mjs";
import { BLOCK_STREAK, RECALL_MARK, REPEAT_MSG, TRACKED, WITHDRAW_STREAK, assemble, callKey, charsOf, estimatePrompt, hardRedirect, pctOf, promptBudgetOf, pruneBatch, readTurn, roundsFor, sessionSummary, shouldExportToShelf, slideTurns, smallArgs, stripDeskMessages, summaryPath, systemPrompt, turnHeader } from "./workshop_window.mjs";

// who is talking to the Coder: the owner's name from the settings (the Demo: Riley, word for word as before), or "the user"
const WHO = OWNER === "you" ? "the user" : OWNER, WHO_CAP = WHO.charAt(0).toUpperCase() + WHO.slice(1), WHOSE = OWNER === "you" ? "The user's" : `${OWNER}'s`;

// ======================================================================================================================
// 6. A THREAD, ONE TURN AT A TIME
// ======================================================================================================================
// A thread is one file in Workshop\Sessions\. Each time Riley sends something (the task, then any follow-ups) is a turn.
// The thread keeps the Coder's whole conversation (messages), so a follow-up can say "go ahead and build it" or
// "now look at X", and the Coder still knows what it read, did and reported earlier in the thread.

function addStep(ctx, s) {
  const step = { n: ctx.steps.length + 1, t: Date.now(), icon: s.icon || "•", label: redact(s.label || ""), tool: s.tool || null,
    input: s.input ? redact(cut(typeof s.input === "string" ? s.input : JSON.stringify(s.input, null, 2), 6000)) : null,
    output: s.output ? redact(cut(s.output, 20000)) : null, diff: s.diff ? redact(s.diff) : null, archive: s.archive || null, cards: s.cards || null };
  ctx.steps.push(step);
  ctx.emit({ type: "step", ...step });
  return step;
}

// a thread's first name: the first line of the task that says something (Advisor blocks often open with a header)
const GENERIC_LINE = /^(task( instruction)?( block)?|instructions?|from (the |your )?advisor|advisor|context|goal|hi|hello)\b[\s:.\-—]*$/i;
function autoTitle(task) {
  for (let l of String(task || "").split(/\r?\n/)) {
    l = l.replace(/^[#>*\-\s\d.)]+/, "").replace(/\*\*|__|`/g, "").trim();
    if (!l || GENERIC_LINE.test(l)) continue;
    l = l.replace(/^(goal|task|title|subject)\s*[:\-—]\s*/i, "").trim();
    if (!l) continue;
    return l.length > 70 ? l.slice(0, 68).replace(/\s+\S*$/, "") + "…" : l;
  }
  return "Untitled task";
}
const threadFile = (id) => W.join(SESSIONS, `${id}.json`);
function asThread(s) {                                                          // the first runs (Nov 18 morning) were saved one run per file
  if (Array.isArray(s.turns)) return s;
  const { id, title, ...turn } = s;
  return { v: 2, id, title: title || autoTitle(s.task), created: s.started, updated: s.finished || s.started, messages: null, changed: s.changed || [], turns: [{ n: 1, ...turn }] };
}
function readThread(id) {
  if (!/^[\w-]+$/.test(String(id || ""))) throw new Error("That is not a thread id.");
  const f = threadFile(id);
  if (!existsSync(f)) throw new Error("That thread was not found (it may have been deleted).");
  return asThread(JSON.parse(readFileSync(f, "utf8")));
}
function saveThread(t) {
  mkdirSync(SESSIONS, { recursive: true });
  const f = threadFile(t.id), tmp = f + ".tmp";
  writeFileSync(tmp, JSON.stringify(t, null, 2), "utf8");
  renameSync(tmp, f);
}
const earlierSummary = (thread, lastN = 2, allowDesk = false) => {
  const shown = thread.turns.slice(-lastN), hidden = thread.turns.length - shown.length;
  return (hidden ? `(Turns 1–${hidden}: use read_turn)\n\n` : "") + shown.map((t) => (t.allowDesk && !allowDesk
    ? `## Turn ${t.n} (${t.mode}, ${t.status}, Desk open)\n(Desk-open turn withheld while Desk is closed.)`
    : `## Turn ${t.n} (${t.mode}, ${t.status})\n${WHO_CAP} asked:\n${cut(t.task, 3000)}\n\nYour Lead Report:\n${cut(t.report, 6000)}`)).join("\n\n");
};

// the real disk and Coder; the self-test swaps in made-up ones (no brain, no files)
const recordFile = (id) => W.join(SESSIONS, `${id}.record.jsonl`);
const REAL_IO = {
  chat, brainInfo, recall: (q) => recallShelf(q), runTool, readThread, saveThread, now: () => new Date(),
  readAgents() { const f = W.join(WORKSHOP, "AGENTS.md"); return existsSync(f) ? readFileSync(f, "utf8").replace(/^﻿/, "").trim() : ""; },
  appendRecord(id, entries) {
    mkdirSync(SESSIONS, { recursive: true });
    appendFileSync(recordFile(id), entries.map((e) => JSON.stringify(e)).join("\n") + "\n", "utf8");
  },
  hasRecord: (id) => existsSync(recordFile(id)),
  writeSummary(id, text) {
    const f = summaryPath(id), tmp = f + ".tmp";
    mkdirSync(W.dirname(f), { recursive: true });
    writeFileSync(tmp, text, "utf8"); renameSync(tmp, f);
    return f;
  },
};

async function runTask(job, emit, signal, over = {}) {
  const io = { ...REAL_IO, ...over };
  const started = io.now();
  const thread = job.threadId ? io.readThread(job.threadId) : {
    v: 3, id: `${dayOf(started)}_${hms(started)}_${(autoTitle(job.task).toLowerCase().match(/[a-z0-9]+/g) || ["task"]).slice(0, 6).join("-").slice(0, 40)}`,
    title: autoTitle(job.task), created: started.toISOString(), updated: started.toISOString(), messages: null, changed: [], turns: [], desk: {},
  };
  thread.desk ??= {};
  job.onThread?.(thread.id);
  const turnNo = thread.turns.length + 1;
  const before = new Set((thread.changed || []).map((c) => String(c).toLowerCase()));
  const ctx = {
    id: thread.id, turn: turnNo, title: thread.title, mode: job.mode === "build" ? "build" : "inspect", allowDesk: !!job.allowDesk, emit, signal,
    steps: [], archives: [], changed: new Set(before), snapshot: new Map(), tests: [], thinking: "", report: "", status: "running", error: null, brain: null, rounds: 0,
    now: started, seen: new Set(), streak: new Map(), withdrawn: new Set(), meter: null, toolChars: 0, header: "", userMsg: null, wrapped: false, peak: 0, budget: 0, maxRounds: 0,
  };
  ctx.maxRounds = roundsFor(ctx.mode);
  const label = ctx.mode === "build" ? "Build, Archive & Test" : "Inspect & Plan (read-only)";
  const record = (...ms) => { try { io.appendRecord(thread.id, ms.map((m) => ({ t: io.now().toISOString(), turn: turnNo, ...m, content: redact(cut(m.content, 400000)), ...(m.reasoning_content ? { reasoning_content: redact(cut(m.reasoning_content, 200000)) } : {}) }))); } catch {} };
  let messages = null;
  emit({ type: "start", id: ctx.id, turn: turnNo, title: thread.title, mode: ctx.mode, allowDesk: ctx.allowDesk });
  try {
    emit({ type: "status", text: "Checking the Coder…" });
    ctx.brain = await io.brainInfo();
    if (!ctx.brain.ok) throw new Error(ctx.brain.loading ? `The Coder is still loading (${ctx.brain.line || "the brain"}). Try again in a moment.` : `The Coder is offline (nothing answering at ${ctx.brain.line || "the brain's address"}${ctx.brain.note ? ": " + ctx.brain.note : ""}). Start it with the Start brain switch, Start Workshop.bat, or the brain's own app.`);
    const B = (ctx.budget = promptBudgetOf(ctx.brain.ctx));
    ctx.readChars = Math.min(READ_MAX_CHARS, Math.floor(B * 0.25 * 3.2));               // one read never takes more than a quarter of the window
    addStep(ctx, { icon: "🧠", label: `Coder connected: ${ctx.brain.model || "coder"}${ctx.brain.ctx ? ` (${ctx.brain.ctx.toLocaleString()} context, ${B.toLocaleString()} for the prompt)` : ""} · ${label}${ctx.allowDesk ? " · Desk open" : ""}${turnNo > 1 ? ` · follow-up ${turnNo}` : ""}` });

    emit({ type: "status", text: "Pre-flight: searching the Workshop Shelf…" });
    let recall = "";
    try {
      recall = await io.recall(job.task);
      const cards = cardsIn(recall);
      addStep(ctx, { icon: "📚", label: `Recalled ${cards.length} cards from Workshop Shelf (pre-flight; librarian stopped, VRAM freed)`, tool: "recall_workshop", input: { query: cut(job.task, 600) }, output: recall, cards });
    } catch (e) { addStep(ctx, { icon: "⚠️", label: `Shelf recall unavailable (${e.message}); continuing without it` }); }
    if (signal.aborted) throw new Error("Stopped.");

    const agents = io.readAgents();
    if (agents && turnNo === 1) addStep(ctx, { icon: "📜", label: "Read Workshop/AGENTS.md (workspace rules)" });

    const pinned = [];
    for (const pin of (job.pins || []).slice(0, 12)) {
      const m = String(pin).trim().match(/^(.*?)(?::(\d+)(?:-(\d+))?)?$/);
      try {
        const abs = fence(m[1], { allowDesk: ctx.allowDesk });
        const a = Number(m[2]) || 1, b = Number(m[3]) || (m[2] ? a + 60 : 300);
        const r = readNumbered(abs, a, b, 400, 30000);
        pinned.push(`## ${abs} (lines ${r.a}-${r.b} of ${r.total})\n${r.text}${r.b < r.total ? `(… more lines; use read_file)\n` : ""}`);
        addStep(ctx, { icon: "📌", label: `Pinned ${rel(abs)} (lines ${r.a}-${r.b} of ${r.total})` });
      } catch (e) { addStep(ctx, { icon: e instanceof FenceError ? "🚫" : "⚠️", label: `Pin ${pin} not attached: ${e.message}` }); }
    }

    const tools0 = ctx.mode === "build" ? [...READ_TOOLS, ...BUILD_TOOLS] : READ_TOOLS;
    const tools = isHouse() ? tools0 : publicTools(tools0, { root: DEMO, code: CONFIG.folders.code, app: CONFIG.folders.app });   // the Demo keeps its texts
    const toolsChars = JSON.stringify(tools).length;
    const what = turnNo === 1 ? "Task" : `Follow-up (turn ${turnNo})`;
    let userText = `# ${what} from ${WHO}\n${job.task}${RECALL_MARK} for this ${turnNo === 1 ? "task" : "follow-up"} (pre-flight, top 5)\n${recall ? cut(recall, 16000) : "(not available)"}${pinned.length ? `\n\n# Files ${WHO} pinned\n${pinned.join("\n\n")}` : ""}`;
    const system = { role: "system", content: systemPrompt(ctx.mode, agents) };          // the same text every turn of a mode
    const hasWindow = Array.isArray(thread.messages) && thread.messages.length;
    if (!hasWindow && thread.turns.length) userText = `# Earlier in this thread\n${earlierSummary(thread, 2, ctx.allowDesk)}\n\n${userText}`;
    ctx.userMsg = { role: "user", content: userText, user: true, turn: turnNo };
    const prevMsgs = hasWindow ? thread.messages.slice(1).filter((m) => !m.note) : [];
    messages = hasWindow ? [system, ...(ctx.allowDesk ? prevMsgs : stripDeskMessages(prevMsgs, thread)), ctx.userMsg] : [system, ctx.userMsg];
    ctx.header = turnHeader(thread, ctx);
    try { if (hasWindow && io.hasRecord && !io.hasRecord(thread.id)) record(...thread.messages.slice(1).map((m) => ({ ...m, seed: true }))); } catch {}
    record({ role: "user", content: userText, user: true });

    let final = null, cutOff = false;
    for (let round = 0; ; round++) {
      if (signal.aborted) throw new Error("Stopped.");
      const offered = ctx.withdrawn.size ? tools.filter((t) => !ctx.withdrawn.has(t.function.name)) : tools;
      ctx.toolChars = offered === tools ? toolsChars : JSON.stringify(offered).length;
      let est = estimatePrompt(ctx, assemble(messages, ctx));
      if (est >= PRUNE_AT * B) {
        const was = est, p = pruneBatch(messages, ctx, KEEP_TOOL_RESULTS);
        est = estimatePrompt(ctx, assemble(messages, ctx));
        let kept = KEEP_TOOL_RESULTS;
        if (est >= PRUNE_AT * B) {                                                       // a big parallel batch: go down to the last 2
          const q = pruneBatch(messages, ctx, KEEP_TOOL_RESULTS_MIN);
          for (const k of ["stubbed", "args", "trimmed"]) p[k] += q[k];
          est = estimatePrompt(ctx, assemble(messages, ctx)); kept = KEEP_TOOL_RESULTS_MIN;
        }
        if (p.stubbed || p.args || p.trimmed) addStep(ctx, { icon: "🗂️", label: `Pruned ${p.stubbed} older tool output${p.stubbed === 1 ? "" : "s"} in one sweep, keeping the last ${kept} tool results${p.args ? ` (+${p.args} old edit texts)` : ""}${p.trimmed ? ` (+${p.trimmed} earlier recalls)` : ""}: context ${pctOf(was, B)}% → ${pctOf(est, B)}%` });
      }
      if (est >= SLIDE_AT * B) {
        const was = est;
        emit({ type: "status", text: "Folding earlier turns onto the Thread Desk…" });
        const s = await slideTurns(messages, ctx, io, thread, B);
        if (s) {
          ctx.header = turnHeader(thread, ctx);
          est = estimatePrompt(ctx, assemble(messages, ctx));
          addStep(ctx, { icon: "🗂️", label: `Slid ${s.turns.length ? `turn${s.turns.length > 1 ? "s" : ""} ${s.turns.join(", ")}` : "earlier material"} out of the Coder's window (${s.removed} messages; all kept on disk): context ${pctOf(was, B)}% → ${pctOf(est, B)}%${s.folded ? "; Thread Desk updated" : `; Desk not updated (${s.why})`}` });
        }
      }
      const left = ctx.maxRounds - round;
      const forced = left <= 0 || est >= FORCE_AT * B;
      if (forced) {
        const note = { role: "user", note: true, content: left <= 0
          ? `You have used all ${ctx.maxRounds} tool rounds for this turn. Write the Lead Report now, in the four sections, from what you found.`
          : `The Coder's window is ${pctOf(est, B)}% full. Stop using tools and write the Lead Report now, in the four sections, from what you found; say what you did not get to.` };
        messages.push(note); record(note);
        ctx.toolChars = 0;
        est = estimatePrompt(ctx, assemble(messages, ctx));
        for (const [keep, hard] of [[1, false], [0, false], [0, true]]) {                    // the report must fit: shrink harder if needed
          if (est <= 0.97 * B) break;
          const p = pruneBatch(messages, ctx, keep, hard);
          est = estimatePrompt(ctx, assemble(messages, ctx));
          if (p.stubbed) addStep(ctx, { icon: "🗂️", label: `Pruned ${p.stubbed} more tool outputs so the report fits: context now ${pctOf(est, B)}%` });
        }
        if (est > 0.97 * B && String(ctx.userMsg.content).includes(RECALL_MARK)) {
          ctx.userMsg.content = ctx.userMsg.content.split(RECALL_MARK)[0] + "\n\n[this turn's recall and pins trimmed so the report fits]";
          est = estimatePrompt(ctx, assemble(messages, ctx));
        }
      } else if (!ctx.wrapped && (est >= WRAP_AT * B || left <= 2)) {
        const note = { role: "user", note: true, content: `Wrap-up: ${left <= 2 ? `${left} tool round${left === 1 ? "" : "s"} left` : `the window is ${pctOf(est, B)}% full`}. Finish the step you are on (apply the edit, or run the one test that matters), then write the Lead Report.` };
        messages.push(note); record(note);
        ctx.wrapped = true;
        est = estimatePrompt(ctx, assemble(messages, ctx));
        addStep(ctx, { icon: "⚠️", label: `Wrap-up reminder sent (${left <= 2 ? `${left} rounds left` : `context ${pctOf(est, B)}%`})` });
      }
      ctx.peak = Math.max(ctx.peak, est);
      emit({ type: "status", text: forced ? "Coder writing the report…" : `Coder working (round ${round + 1} of ${ctx.maxRounds} · context ${pctOf(est, B)}%)…` });
      emit({ type: "round", n: round + 1 });
      emit({ type: "meter", est, peak: ctx.peak, budget: B });
      const out = assemble(messages, ctx);
      const r = await io.chat(out, forced ? null : offered, ctx);
      if (Number.isFinite(r.usage?.prompt)) { ctx.meter = { tokens: r.usage.prompt, chars: charsOf(out) + (forced ? 0 : ctx.toolChars) }; ctx.peak = Math.max(ctx.peak, r.usage.prompt); emit({ type: "meter", est: r.usage.prompt, peak: ctx.peak, budget: B }); }
      if (!r.toolCalls?.length || forced) { final = r.text; ctx.finalReasoning = r.reasoning || ""; cutOff = r.cutOff; break; }
      ctx.rounds = round + 1;
      if (r.text) addStep(ctx, { icon: "💬", label: `Coder: ${r.text.replace(/\s+/g, " ").slice(0, 140)}`, output: r.text });
      const asst = { role: "assistant", content: r.text || "", tool_calls: r.toolCalls, turn: turnNo };
      if (r.reasoning) asst.reasoning_content = redact(r.reasoning);
      messages.push(asst); record(asst);
      for (const call of r.toolCalls) {
        const name = call.function.name;
        let args = {}, out = null, key = null;
        if (signal.aborted) out = { content: `Stopped by ${WHO} before this tool ran.` };
        else { try { args = JSON.parse(call.function.arguments || "{}"); if (!args || typeof args !== "object") args = {}; } catch { out = { content: "Error: the tool arguments were not valid JSON." }; } }
        if (!out && ctx.withdrawn.has(name)) out = { content: "", repeat: true };           // called anyway while switched off
        if (!out && TRACKED.has(name)) {
          key = callKey(name, args);
          if (ctx.seen.has(key)) { out = { content: REPEAT_MSG, label: `🔁 Skipped a repeat ${name} (nothing changed since it last ran)`, repeat: true }; key = null; }
        }
        if (!out) {
          emit({ type: "status", text: `Running ${name}…` });
          out = name === "read_turn" ? readTurn(thread, args, ctx) : await io.runTool(name, args, ctx);
          if (key && !out.usageError && !out.blocked) ctx.seen.add(key);                    // a refused call is not a run
          if ((name === "edit_file" || name === "write_file") && out.ok) { ctx.seen.clear(); ctx.streak.clear(); ctx.withdrawn.clear(); }   // files changed: every read and test may run again
        }
        if (out.repeat || out.usageError) {                                                  // blocked: count it, and redirect at 2 in a row
          const n = (ctx.streak.get(name) || 0) + 1; ctx.streak.set(name, n);
          if (n >= BLOCK_STREAK) {
            const off = name === "run_test" && n >= WITHDRAW_STREAK;
            if (off) ctx.withdrawn.add(name);
            out = { content: hardRedirect(name, n, ctx.mode, off), label: `⛔ ${name} blocked ${n} times in a row; told the Coder to stop calling it${off ? " (run_test switched off until a file changes)" : ""}` };
          }
        } else if (!out.blocked) ctx.streak.set(name, 0);
        const shownInput = { ...args };
        if (typeof shownInput.content === "string" && shownInput.content.length > 600) shownInput.content = shownInput.content.slice(0, 600) + ` … (${shownInput.content.length} characters)`;
        if (out.steps) for (const s of out.steps) addStep(ctx, { ...s, tool: name, input: shownInput });
        else {
          const icon = out.label ? out.label.match(/^\S+/)[0] : String(out.content).startsWith("Error") ? "⚠️" : "🔧";
          const text = out.label ? out.label.replace(/^\S+\s+/, "") : `${name}: ${String(out.content).split("\n")[0].slice(0, 140)}`;
          addStep(ctx, { icon, label: text, tool: name, input: shownInput, output: out.content, diff: out.diff, cards: out.cards });
        }
        if (out.test) ctx.tests.push(out.test);
        const tm = { role: "tool", tool_call_id: call.id, content: cut(out.content, TOOL_MSG_CAP), tool: name, args: smallArgs(args), key, turn: turnNo };
        messages.push(tm); record({ ...tm, content: out.content });
      }
      if (signal.aborted) throw new Error("Stopped.");
    }
    ctx.report = final || "(The Coder returned an empty report.)";
    if (cutOff) ctx.report += "\n\n_(The report was cut off at the Coder's output limit.)_";
    const fin = { role: "assistant", content: ctx.report, turn: turnNo };
    if (ctx.finalReasoning) fin.reasoning_content = redact(ctx.finalReasoning);
    messages.push(fin); record(fin);
    ctx.status = "done";
  } catch (e) {
    const stopped = signal.aborted || e.name === "AbortError" || e.message === "Stopped.";
    ctx.status = stopped ? "stopped" : "error";
    ctx.error = stopped ? `Stopped by ${WHO} before the Coder finished.` : e.message;
    addStep(ctx, { icon: stopped ? "■" : "⚠️", label: ctx.error });
    if (!ctx.report) ctx.report = `_(No final report: ${ctx.error})_`;
  } finally {
    const finished = io.now();
    // the window that is kept: a turn that ended early keeps Riley's message and a note of what was done
    let keep = thread.messages;
    const at = messages && ctx.userMsg ? messages.indexOf(ctx.userMsg) : -1;
    if (at >= 0) {
      keep = ctx.status === "done" ? messages : [...messages.slice(0, at + 1),
        { role: "assistant", content: `(This turn ended before a report: ${ctx.error}. Steps taken: ${ctx.steps.slice(-14).map((s) => s.label).join("; ")})`, turn: turnNo }];
      keep = keep.filter((m) => !m.note).map((m) => (m.reasoning_content ? { ...m, reasoning_content: redact(m.reasoning_content) } : m));
    }
    const copy = composeReport(ctx, job, started, finished, thread);
    const snapshot = finalizeTurnSnapshot(ctx.snapshot);                                    // Time Machine: null when no file changed
    thread.turns.push({
      n: turnNo, started: started.toISOString(), finished: finished.toISOString(), mode: ctx.mode, allowDesk: ctx.allowDesk,
      task: job.task, pins: job.pins || [], brain: ctx.brain, rounds: ctx.rounds, status: ctx.status, error: ctx.error,
      context: ctx.budget ? { budget: ctx.budget, peak: ctx.peak } : null,
      steps: ctx.steps, archives: ctx.archives.map((a) => ({ file: a.file, archive: a.archive })), changed: [...ctx.changed].filter((c) => !before.has(c)),
      tests: ctx.tests, thinking: redact(cut(ctx.thinking, 200000)), report: redact(ctx.report), copy, snapshot,
    });
    thread.v = 3;
    thread.messages = keep;
    thread.changed = [...ctx.changed];
    thread.updated = finished.toISOString();
    try { io.saveThread(thread); }
    catch (e) { emit({ type: "step", n: ctx.steps.length + 1, icon: "⚠️", label: `Could not save this thread: ${e.message}` }); }
    if (!ctx.allowDesk && shouldExportToShelf(thread)) {                                    // only file-modifying or pinned Desk-closed threads write to Shelf
      try { const text = sessionSummary(thread); if (text) io.writeSummary(thread.id, text); }
      catch (e) { emit({ type: "step", n: ctx.steps.length + 1, icon: "⚠️", label: `Could not write the Shelf summary: ${e.message}` }); }
    }
    emit({ type: "report", copy, reply: redact(ctx.report), id: ctx.id, turn: turnNo, status: ctx.status });
    emit({ type: "done", id: ctx.id, turn: turnNo, status: ctx.status, title: thread.title, hasSnapshot: Boolean(snapshot) });
  }
}

function composeReport(ctx, job, started, finished, thread) {
  const F = "```";
  const L = [];
  L.push(`# Workshop Lead Report — ${nice(finished)}`);
  L.push(`**Thread:** ${thread.title}${ctx.turn > 1 ? ` · follow-up ${ctx.turn}` : ""} · **Mode:** ${ctx.mode === "build" ? "Build, Archive & Test" : "Inspect & Plan (read-only)"} · **Desk access:** ${ctx.allowDesk ? "open" : "closed"} · **Coder:** ${ctx.brain?.model || "unknown"} · **Tool rounds:** ${ctx.rounds} of ${ctx.maxRounds}${ctx.budget ? ` · **Context peak:** ${pctOf(ctx.peak, ctx.budget)}% of ${ctx.budget.toLocaleString()}` : ""} · **Status:** ${ctx.status} · **Took:** ${Math.round((finished - started) / 1000)} s`);
  if (thread.turns.length) {
    L.push("", "## Earlier in this thread");
    for (const t of thread.turns) L.push(`- Turn ${t.n} (${t.mode}, ${t.status}): ${autoTitle(t.task)}`);
  }
  L.push("", ctx.turn > 1 ? `## ${WHOSE} follow-up` : "## Task", F + "text", job.task.trim(), F);
  L.push("", "## Coder's Lead Report", "", ctx.report.trim());
  L.push("", "---", "", "## Tool & Archive Log (recorded by the Workshop)");
  ctx.steps.forEach((s, i) => {
    L.push(`${i + 1}. ${s.icon} ${s.label}`);
    if (s.cards?.length) for (const c of s.cards) L.push(`   - ${c}`);
  });
  if (ctx.archives.length) {
    L.push("", "## Archived originals");
    for (const a of ctx.archives) L.push(`- ${a.file} → ${a.archive}`);
  }
  const diffs = ctx.steps.filter((s) => s.diff);
  if (diffs.length) {
    L.push("", "## Diffs");
    let budget = 1500;
    for (const s of diffs) {
      const lines = s.diff.split("\n"), take = lines.slice(0, Math.max(0, budget));
      budget -= take.length;
      L.push(`**${s.label}**`, F + "diff", ...take, ...(take.length < lines.length ? [`… (${lines.length - take.length} more lines; see the session file)`] : []), F);
    }
  }
  if (ctx.tests.length) {
    L.push("", "## Tests & checks (raw)");
    for (const t of ctx.tests) L.push(`**${t.name}: ${t.summary || (t.ok ? "OK" : "FAILED")}${t.sandboxed ? " (sandboxed)" : ""}**`, F + "text", tail(t.out || "", 3000).trim(), F);
  }
  L.push("", `_Thread saved as Workshop\\Sessions\\${ctx.id}.json_`);
  return redact(L.join("\n"));
}

export { asThread, autoTitle, composeReport, readThread, runTask, saveThread };
