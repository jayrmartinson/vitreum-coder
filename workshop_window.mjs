// workshop_window.mjs — 5b. keeping the Coder's window in bounds: budgets, pruning, sliding turns onto the Thread Desk, the system prompt
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { DESK_MAX_TOKENS, INDEX_LINES, KEEP_TOOL_RESULTS, MAX_ROUNDS_BUILD, MAX_ROUNDS_INSPECT, MAX_TOKENS, outputBudgetOf, READ_MAX_LINES, ROOT_PREFIX_FWD_RE, ROOT_PREFIX_RE, SLIDE_TO, W, WORKSHOP } from "./workshop_consts.mjs";
import { rel } from "./workshop_fence.mjs";
import { cut, estTokens, nice, redact, tail } from "./workshop_helpers.mjs";
import { autoTitle } from "./workshop_run.mjs";
import { CONFIG, DEMO, OWNER, PROGRAM } from "./workshop_consts.mjs";
// who the Coder works for: the owner's name from the settings, or "the user" (as in workshop_run.mjs)
const WHO = OWNER === "you" ? "the user" : OWNER, WHO_CAP = WHO.charAt(0).toUpperCase() + WHO.slice(1), WHOSE = OWNER === "you" ? "the user's" : `${OWNER}'s`;
import { genericSystemPrompt } from "./workshop_prompt_generic.mjs";
import { projectSystemPrompt } from "./workshop_prompt_project.mjs";
import { activeProject } from "./workshop_projects.mjs";
import { withNotes } from "./workshop_compact.mjs";

// ======================================================================================================================
// 5b. KEEPING THE CODER'S WINDOW IN BOUNDS (Nov 18 evening)
// ======================================================================================================================
// promptBudget = the Coder's real window (n_ctx from /props) minus room for its answer (outputBudgetOf(n_ctx), a quarter of
// the window up to MAX_TOKENS: workshop_consts.mjs; Dec 8, 2026, it was always MAX_TOKENS). Before every request:
//   72% -> Tier 1: one sweep stubs tool outputs older than the last 4 tool results, and older than the last 2 if the
//          window is still over 72% (edit confirmations and the user's words stay)
//   82% -> Tier 2: whole finished turns slide out of the window (down to 48%); a quick no-tools pass folds them into the
//          Thread Desk's Goal / Decisions & Dead Ends / Next Steps. The code-kept parts of the Desk are never touched.
//   88% (or 2 rounds left) -> one wrap-up reminder;  93% -> tools are withdrawn and the Lead Report is written now.
// Sizes come from the Coder's own count of the last request (usage.prompt_tokens, else timings.prompt_n + cache_n), plus
// 3.2 characters per token for whatever was added since. The full conversation is kept word for word on disk
// (Sessions\<id>.record.jsonl, append-only); `messages` is only the window the Coder sees.
const roundsFor = (mode) => (mode === "build" ? MAX_ROUNDS_BUILD : MAX_ROUNDS_INSPECT);
// the prompt's share of a known window: n_ctx minus the answer room (2,048 at least from 4k up; below 4k simply the rest, so
// prompt + answer never pass the window). An unknown window stays as before: 32k assumed, less the full MAX_TOKENS (16,384),
// matching the full MAX_TOKENS a request then asks for
const promptBudgetOf = (nCtx) => {
  const n = Number(nCtx);
  if (!(n > 0)) return 32768 - MAX_TOKENS;
  return n >= 4096 ? Math.max(2048, n - outputBudgetOf(n)) : n - outputBudgetOf(n);
};
const charsOf = (msgs) => msgs.reduce((n, m) => n + String(m.content ?? "").length + (m.reasoning_content ? String(m.reasoning_content).length : 0) + (m.tool_calls ? JSON.stringify(m.tool_calls).length : 0) + 24, 0);
const pctOf = (est, B) => Math.round((100 * est) / B);
const REPEAT_MSG = "Already ran this exact call with no file changes since. Either apply your edit or write your Lead Report.";
const RUN_TEST_HINT = `run_test only runs a single .mjs test file; it is NOT a shell and cannot run copy/mkdir/archive commands. Give exactly one of: node ${W.join(PROGRAM, "tests")}\\<name>.mjs, node ${W.join(WORKSHOP, "tests")}\\<name>.mjs, node ${W.join(PROGRAM, "house_check.mjs")}, or node --check <file> (no other arguments). To run a whole suite, use run_suite. Archiving is automatic: edit_file and write_file archive the file before changing it.`;
const BLOCK_STREAK = 2, WITHDRAW_STREAK = 3;   // blocked calls in a row to one tool: hard redirect at 2; run_test is switched off at 3
function hardRedirect(name, n, mode, off) {
  return `STOP calling ${name} now: that is ${n} blocked ${name} calls in a row and none of them did anything.${name === "run_test" ? ` ${RUN_TEST_HINT}` : ""} Your next step: ${mode === "build" ? "call edit_file or write_file to make the change, or " : ""}write your Lead Report now.${off ? ` ${name} is switched off for the rest of this turn until a file changes.` : ""}`;
}
const TRACKED = new Set(["recall_workshop", "list_dir", "read_file", "search_code", "run_test", "read_turn", "diff_files", "run_suite"]);
const USER_RE = /^# (?:Task|Follow-up \(turn \d+\)) from [^\n]+\n|^# Earlier in this thread\n/;
const isUser = (m) => !!m && m.role === "user" && !m.note && (m.user === true || (m.user === undefined && USER_RE.test(String(m.content || ""))));
const turnOfMsg = (m) => m.turn ?? (Number((String(m.content || "").match(/^# Follow-up \(turn (\d+)\)/) || [])[1]) || (/^# Task from /.test(String(m.content || "")) ? 1 : null));
const RECALL_MARK = "\n\n# Workshop Shelf recall";
function stripDeskMessages(msgs, thread) {
  const deskTurns = new Set((thread.turns || []).filter((t) => t.allowDesk).map((t) => t.n));
  if (!deskTurns.size) return msgs;
  const out = []; let curTurn = null;
  for (const m of msgs) {
    if (m.turn != null) curTurn = m.turn;
    else if (isUser(m)) curTurn = turnOfMsg(m);
    if (curTurn != null && deskTurns.has(curTurn)) continue;
    out.push(m);
  }
  return out;
}

// what the Coder's next request looks like: clean copies (no Workshop bookkeeping), with this turn's header (time,
// follow-up number, Thread Desk) on the user's latest message only. The header is fixed for the whole turn, so the Coder's
// prompt cache stays valid from round to round; it is never stored in the thread.
function assemble(messages, ctx) {
  const out = messages.map((m) => {
    const o = { role: m.role, content: m.content ?? "" };
    if (m.reasoning_content) o.reasoning_content = m.reasoning_content;
    if (m.tool_calls) o.tool_calls = m.tool_calls;
    if (m.tool_call_id) o.tool_call_id = m.tool_call_id;
    if (m === ctx.userMsg && ctx.header) o.content = `${ctx.header}\n\n${o.content}`;
    return o;
  });
  return ctx.notes ? withNotes(out, ctx.notes.formatBlock()) : out;   // the [Already Read] ledger (and compact Verified Notes): attached for both modes when non-empty
}
function estimatePrompt(ctx, out) {
  const c = charsOf(out) + (ctx.toolChars || 0);
  if (ctx.meter) return Math.max(0, Math.round(ctx.meter.tokens + (c - ctx.meter.chars) / 3.2));
  return Math.ceil(c / 3.2);
}

// the duplicate-call breaker's key: tool name + its arguments, normalized (paths, default lines, spacing, case)
const normPath = (p) => String(p ?? "").trim().replace(/\//g, "\\").replace(ROOT_PREFIX_RE, "").replace(/\\+$/, "").toLowerCase();
function callKey(name, args) {
  let a = args && typeof args === "object" ? args : {};
  if (name === "read_file") {
    const s = Math.max(1, Math.floor(Number(a.start_line) || 1)); let e = Math.floor(Number(a.end_line) || s + 249); if (e < s) e = s + 249;
    return `read_file|${normPath(a.path)}|${s}|${Math.min(e, s + READ_MAX_LINES - 1)}`;
  }
  if (name === "search_code") a = { pattern: a.pattern, folder: a.folder || "Program" };
  if (name === "run_suite") a = { target: String(a.target || "program").trim().toLowerCase() };
  if (name === "diff_files") a = { path_a: a.path_a, path_b: a.path_b };
  if (name === "read_turn") a = { turn: Math.floor(Number(a.turn_number ?? a.turn)) };
  const parts = Object.keys(a).sort().map((k) => {
    const v = a[k];
    return `${k}=${/path|folder/.test(k) ? normPath(v) : typeof v === "string" ? v.trim().replace(/\s+/g, " ").toLowerCase() : JSON.stringify(v)}`;
  });
  return `${name}|${parts.join("|")}`;
}
const SMALL_ARGS = ["path", "start_line", "end_line", "pattern", "folder", "query", "command_or_test_file", "turn_number", "path_a", "path_b", "target"];
const smallArgs = (a) => Object.fromEntries(SMALL_ARGS.filter((k) => a && a[k] !== undefined).map((k) => [k, typeof a[k] === "string" ? a[k].slice(0, 300) : a[k]]));
const shortPath = (p) => String(p ?? "?").replace(/\\/g, "/").replace(ROOT_PREFIX_FWD_RE, "");
function stubFor(name, args, content) {
  const c = String(content || ""), a = args || {};
  if (name === "read_file") {
    const m = c.match(/^File: .*? \(lines (\d+)-(\d+) of \d+\)/);
    const lines = m ? `${m[1]}-${m[2]}` : `${Number(a.start_line) || 1}-${Number(a.end_line) || (Number(a.start_line) || 1) + 249}`;
    return `[Pruned earlier read_file ${shortPath(a.path)} lines ${lines}; re-read if needed]`;
  }
  if (name === "search_code") return `[Pruned earlier search_code "${String(a.pattern || "").slice(0, 120)}" in ${shortPath(a.folder || "Program")}; re-run if needed]`;
  if (name === "list_dir") return `[Pruned earlier list_dir ${shortPath(a.path)}; re-run if needed]`;
  if (name === "recall_workshop") return `[Pruned earlier recall_workshop "${String(a.query || "").slice(0, 120)}"; re-run if needed]`;
  if (name === "run_test") return `[Pruned earlier run_test ${String(a.command_or_test_file || "").slice(0, 160)} (it said: ${c.split("\n")[0].slice(0, 160)}); re-run if needed]`;
  if (name === "read_turn") return `[Pruned earlier read_turn ${a.turn_number}; re-run if needed]`;
  if (name === "diff_files") return `[Pruned earlier diff_files ${shortPath(a.path_a)} vs ${shortPath(a.path_b)} (it said: ${c.split("\n")[0].replace(/^diff_files /, "").slice(0, 200)}); re-run if needed]`;
  if (name === "run_suite") return `[Pruned earlier run_suite ${a.target || "program"} (it said: ${c.split("\n")[0].slice(0, 200)}); re-run if needed]`;
  if (name === "edit_file" || name === "write_file") return `[Pruned earlier ${name} result: ${c.split("\n")[0].slice(0, 200)}]`;
  return `[Pruned earlier ${name} output; re-run if needed]`;
}

// Tier 1 (and the emergency fit): stub every tool output older than the last `keep` tool rounds, in one sweep
// (keep = how many of the newest tool-result messages stay whole; one round of parallel calls can hold several)
function pruneBatch(messages, ctx, keep = KEEP_TOOL_RESULTS, hard = false) {
  const calls = new Map(), results = [];
  messages.forEach((m, i) => {
    if (m.role === "assistant" && m.tool_calls?.length) for (const c of m.tool_calls) calls.set(c.id, c);
    else if (m.role === "tool") results.push(i);
  });
  const res = { stubbed: 0, saved: 0, args: 0, trimmed: 0 };
  const cutoff = results.length > keep ? (keep === 0 ? messages.length : results[results.length - keep]) : -1;
  const keptCallIds = new Set(keep > 0 ? results.slice(-keep).map((idx) => messages[idx]?.tool_call_id).filter(Boolean) : []);
  for (let i = 0; i < cutoff; i++) {
    const m = messages[i];
    if (m.role === "tool" && !m.pruned) {
      const call = calls.get(m.tool_call_id), name = m.tool || call?.function?.name || "tool";
      if (!hard && (name === "edit_file" || name === "write_file")) continue;       // edit confirmations stay
      const c = String(m.content || "");
      if (c.length <= 300) continue;
      let args = m.args; if (!args) { try { args = JSON.parse(call?.function?.arguments || "{}"); } catch { args = {}; } }
      const stub = stubFor(name, args, c);
      res.saved += c.length - stub.length; m.content = stub; m.pruned = true; res.stubbed++;
      if (m.key) ctx.seen?.delete(m.key);                                             // a pruned read may be run again
    } else if (m.role === "assistant" && (m.tool_calls?.length || m.reasoning_content)) {
      const ownsKeptTool = !!m.tool_calls?.some((tc) => keptCallIds.has(tc.id));
      if (m.reasoning_content && !ownsKeptTool) { res.saved += String(m.reasoning_content).length; delete m.reasoning_content; }
      if (m.tool_calls?.length && !m.argsPruned) {
        // the big text an old edit/write carried (the edit is done; its confirmation says what changed)
        m.tool_calls = m.tool_calls.map((tc) => {
          let a; try { a = JSON.parse(tc.function.arguments || "{}"); } catch { return tc; }
          let touched = false;
          for (const k of ["content", "old_text", "new_text"]) if (typeof a[k] === "string" && a[k].length > 1500) { res.saved += a[k].length; a[k] = `[pruned ${a[k].length} characters; this call already ran, see its result]`; touched = true; }
          if (touched) res.args++;
          return touched ? { ...tc, function: { ...tc.function, arguments: JSON.stringify(a) } } : tc;
        });
        m.argsPruned = true;
      }
    }
  }
  for (const m of messages) {                                                          // earlier turns' recall and pins (their task text stays)
    if (!isUser(m) || m === ctx.userMsg || m.recallTrimmed) continue;
    const c = String(m.content || ""), k = c.indexOf(RECALL_MARK);
    if (k > 0) { m.content = c.slice(0, k) + "\n\n[recall and pinned files from this earlier turn trimmed to save room]"; res.saved += c.length - m.content.length; res.trimmed++; }
    m.recallTrimmed = true;
  }
  return res;
}

// finished turns still in the window, oldest first: [start, end) index ranges (the current turn never slides)
function turnSpans(messages, ctx) {
  const cur = messages.indexOf(ctx.userMsg), starts = [];
  messages.forEach((m, i) => { if (i > 0 && i < cur && isUser(m)) starts.push(i); });
  if (!starts.length && cur > 1) starts.push(1);
  if (starts.length && starts[0] !== 1) starts[0] = 1;
  return starts.map((s, k) => [s, k + 1 < starts.length ? starts[k + 1] : cur]);
}

const FOLD_PROMPT = `You keep the Thread Desk for one Workshop thread: a short note that stands in for turns leaving the Coder's active window. Merge the current Desk with the turns below. Reply with exactly these three sections and nothing else:
## Current Goal
(one or two lines: what ${WHO} is trying to get done in this thread now)
## Decisions & Dead Ends
(up to 6 short bullets: what was decided, what was tried and failed or was rolled back; file names and line numbers)
## Open Next Steps
(up to 4 short bullets)
Under 220 words in all. Only facts from the text; don't invent anything.`;
function parseDesk(text) {
  const t = String(text || ""), sec = (re) => { const m = t.match(re); return m ? m[1].trim() : ""; };
  return {
    goal: sec(/##\s*Current Goal[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i),
    decisions: sec(/##\s*Decisions[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i),
    next: sec(/##\s*(?:Open )?Next Steps[^\n]*\n([\s\S]*?)(?=\n##\s|$)/i),
  };
}
function deskModelText(d) {
  d = d || {};
  return d.goal || d.decisions || d.next ? `## Current Goal\n${d.goal || "(none)"}\n## Decisions & Dead Ends\n${d.decisions || "(none)"}\n## Open Next Steps\n${d.next || "(none)"}` : "(empty: nothing has been folded into the Desk yet)";
}

// Tier 2: slide whole finished turns out until the window is back near 48%, and fold them into the Desk
async function slideTurns(messages, ctx, io, thread, B) {
  const spans = turnSpans(messages, ctx);
  if (!spans.length) return null;
  let take = 1;
  for (; take <= spans.length; take++) {
    const keep = [messages[0], ...messages.slice(spans[take - 1][1])];
    if (estimatePrompt(ctx, assemble(keep, ctx)) <= SLIDE_TO * B) break;
  }
  take = Math.min(take, spans.length);
  const end = spans[take - 1][1], out = messages.slice(1, end);
  const nums = [...new Set(out.filter(isUser).map(turnOfMsg).filter(Boolean))];
  const lines = [];
  for (const m of out) {
    if (isUser(m)) lines.push(`### ${WHO_CAP} (turn ${turnOfMsg(m) ?? "?"})\n${cut(String(m.content).split(RECALL_MARK)[0], 3000)}`);
    else if (m.role === "assistant") {
      if (String(m.content || "").trim()) lines.push(`### Coder\n${cut(m.content, 5000)}`);
      if (m.tool_calls?.length) lines.push(`(tools: ${m.tool_calls.map((tc) => `${tc.function.name} ${cut(tc.function.arguments, 140)}`).join("; ")})`);
    } else if (m.role === "tool" && (m.tool === "edit_file" || m.tool === "write_file")) lines.push(`(result: ${String(m.content).split("\n")[0].slice(0, 200)})`);
  }
  const material = tail(lines.join("\n\n"), Math.floor(B * 0.45 * 3.2));
  messages.splice(1, end - 1);
  thread.desk = thread.desk || {};
  const deskTurns = new Set((thread.turns || []).filter((t) => t.allowDesk).map((t) => t.n));
  if (nums.some((n) => deskTurns.has(n)) || out.some((m) => m.turn != null && deskTurns.has(m.turn))) thread.desk.tainted = true;
  let folded = false, why = "";
  try {
    const quiet = { signal: ctx.signal, emit: () => {}, thinking: "" };
    const r = await io.chat([{ role: "system", content: FOLD_PROMPT }, { role: "user", content: `# Current Thread Desk\n${deskModelText(thread.desk)}\n\n# Turns leaving the active window (${nums.length ? `turns ${nums.join(", ")}` : "earlier material"})\n${material}` }], null, quiet, { maxTokens: 900 });
    const d = parseDesk(r.text);
    if (d.goal || d.decisions || d.next) { Object.assign(thread.desk, { goal: d.goal || thread.desk.goal || "", decisions: d.decisions || thread.desk.decisions || "", next: d.next || "" }); folded = true; }
    else why = "the fold reply had none of the three sections";
  } catch (e) { if (ctx.signal?.aborted) throw e; why = e.message; }
  thread.desk.folded = [...new Set([...(thread.desk.folded || []), ...nums])].sort((a, b) => a - b);
  ctx.meter = null;                                                                     // the prefix changed; count afresh
  return { turns: nums, removed: end - 1, folded, why };
}

// the Thread Desk: code-kept ledger (files, archives, latest test, turn index) + model-kept notes (written on slides)
function deskText(thread, allowDesk = false) {
  const d = thread.desk || {}, turns = thread.turns || [];
  const hasDeskTurn = turns.some((t) => t.allowDesk), hideDesk = !allowDesk && (d.tainted || hasDeskTurn);
  if (!turns.length && (hideDesk || (!d.goal && !d.decisions && !d.next))) return "";
  const clip = (s, n) => { s = String(s || "").trim(); n = Math.max(40, Math.floor(n)); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; };
  const safeTurns = hideDesk ? turns.filter((t) => !t.allowDesk) : turns;
  const build = (idxN, f) => {
    const L = ["# Thread Desk (kept by the Workshop; read_turn returns any earlier turn word for word)"];
    if (!hideDesk && d.goal) L.push(`Current Goal: ${clip(d.goal, 240 * f)}`);
    if (!hideDesk && d.decisions) L.push(`Decisions & Dead Ends:\n${clip(d.decisions, 520 * f)}`);
    if (!hideDesk && d.next) L.push(`Open Next Steps:\n${clip(d.next, 320 * f)}`);
    const rawFiles = hideDesk ? safeTurns.flatMap((t) => t.changed || []) : (thread.changed || []);
    const files = [...new Set(rawFiles.map((x) => rel(String(x))))];
    if (files.length) L.push(`Files edited in this thread: ${files.slice(-6).join(", ")}${files.length > 6 ? ` (+${files.length - 6} earlier)` : ""}`);
    const arch = safeTurns.flatMap((t) => t.archives || []);
    if (arch.length) L.push(`Archive copies (latest): ${arch.slice(-3).map((a) => rel(String(a.archive))).join(", ")}${arch.length > 3 ? ` (+${arch.length - 3} earlier)` : ""}`);
    const tt = [...safeTurns].reverse().find((t) => t.tests?.length);
    if (tt) { const x = tt.tests[tt.tests.length - 1]; L.push(`Latest test: ${x.name} ${x.summary || (x.ok ? "OK" : "FAILED")} — ${x.ok ? "PASS" : "FAIL"} (turn ${tt.n})`); }
    if (turns.length) {
      const shown = turns.slice(-idxN), hidden = turns.length - shown.length;
      L.push("Turn index:");
      if (hidden) L.push(`Turns 1–${hidden}: use read_turn`);
      for (const t of shown) L.push(`T${t.n} ${t.mode} ${t.status}${t.allowDesk ? " (Desk open)" : ""}: ${t.allowDesk && !allowDesk ? "(withheld while Desk is closed)" : clip(autoTitle(t.task), 64)}`);
    }
    return L.join("\n");
  };
  let idxN = INDEX_LINES, f = 1, s = build(idxN, f);
  while (estTokens(s) > DESK_MAX_TOKENS && idxN > 4) s = build(--idxN, f);
  while (estTokens(s) > DESK_MAX_TOKENS && f > 0.3) s = build(idxN, (f -= 0.15));
  if (estTokens(s) > DESK_MAX_TOKENS) s = s.slice(0, Math.floor(DESK_MAX_TOKENS * 3.2) - 1) + "…";
  return s;
}
function turnHeader(thread, ctx) {
  const L = [`# Now: ${nice(ctx.now)} · ${ctx.turn > 1 ? `follow-up ${ctx.turn} in this thread` : "first turn of this thread"} · ${ctx.mode === "build" ? "Build" : "Inspect"} mode, up to ${ctx.maxRounds} tool rounds${ctx.allowDesk ? ` · ${WHO_CAP} opened the companions' Desk folders for this turn only` : ""}`];
  const desk = deskText(thread, !!ctx.allowDesk);
  if (desk) L.push(desk);
  return L.join("\n\n");
}

function readTurn(thread, args, ctx) {
  const n = Math.floor(Number(args.turn_number ?? args.turn));
  const t = (thread.turns || []).find((x) => x.n === n);
  const have = thread.turns?.length ? `1–${thread.turns.length}` : "none yet";
  if (!t) return { content: `Error: there is no finished turn ${Number.isFinite(n) ? n : String(args.turn_number)} in this thread (finished turns: ${have}; this is turn ${ctx.turn}).`, label: `⚠️ read_turn ${args.turn_number}: no such turn` };
  if (t.allowDesk && !ctx.allowDesk) return { content: `Turn ${n} had the companions' Desk folders open, so its text is shown only in a turn where ${WHO} opens the Desk again.`, label: `🔒 read_turn ${n} refused (that turn had the Desk open)` };
  const body = `Turn ${t.n} (${t.mode}, ${t.status}, finished ${t.finished || "?"})\n\n## ${WHOSE.charAt(0).toUpperCase() + WHOSE.slice(1)} prompt (verbatim)\n${t.task}\n\n## Lead Report (verbatim)\n${t.report}`;
  return { content: cut(body, 30000), label: `📜 Read turn ${t.n} of this thread (${WHOSE} prompt + Lead Report)` };
}

// the Shelf copy of a thread: top-level Workshop\Shelf\20_session_<id>.md (the Shelf index reads Shelf/*.md only)
const summaryPath = (id) => W.join(activeProject().shelfDir, `20_session_${id}.md`);   // a project (Dec 7, 2026): its own Shelf\
function conciseReport(r) {
  const parts = String(r || "").split(/^(?=##\s)/m);
  const pick = parts.filter((p) => /^##\s*(1|4)\./.test(p)).map((p) => cut(p.trim(), 1400));
  return pick.length ? pick.join("\n\n") : cut(String(r || "").trim(), 2200);
}
// Only export a thread to Workshop\Shelf\ if it has at least one Desk-closed turn AND either
// modified files (in a Desk-closed turn) or is pinned in the Library. Pure read-only Q&A stays in Sessions\.
function shouldExportToShelf(thread) {
  const open = (thread?.turns || []).filter((t) => !t.allowDesk);
  if (!open.length) return false;
  if (thread.pinned) return true;
  return open.some((t) => (t.changed && t.changed.length > 0) || (t.archives && t.archives.length > 0));
}
function sessionSummary(thread) {
  const open = (thread.turns || []).filter((t) => !t.allowDesk);                         // Desk-open turns never reach the Shelf
  if (!open.length) return null;
  const d = thread.desk || {}, last = open[open.length - 1], hasDeskTurn = open.length < (thread.turns || []).length, useDesk = !d.tainted && !hasDeskTurn;
  const heading = hasDeskTurn && thread.turns[0]?.allowDesk ? autoTitle(open[0].task) : thread.title;
  const L = [`# Workshop session: ${heading}`, "",
    `Thread ${thread.id} · ${thread.turns.length} turn${thread.turns.length > 1 ? "s" : ""} · updated ${nice(new Date(thread.updated))}${open.length < thread.turns.length ? ` · ${thread.turns.length - open.length} Desk-open turn(s) left out` : ""}`, "",
    "## Goal", (useDesk && d.goal) || autoTitle(open[0].task), ""];
  L.push("Turns:", ...open.map((t) => `- Turn ${t.n} (${t.mode}, ${t.status}, ${String(t.finished || "").slice(0, 10)}): ${autoTitle(t.task)}`), "");
  L.push("## Files Modified + Archive Paths");
  const arch = open.flatMap((t) => t.archives || []), archived = new Set(arch.map((a) => String(a.file).toLowerCase()));
  const files = [...new Set(open.flatMap((t) => t.changed || []).map((x) => String(x).toLowerCase()))];
  for (const a of arch) L.push(`- ${a.file} → ${a.archive}`);
  for (const f of files) if (!archived.has(f)) L.push(`- ${f} (new file, nothing to archive)`);
  if (!arch.length && !files.length) L.push("- (none)");
  L.push("", "## Decisions / Dead Ends", (useDesk && d.decisions) || "- (none folded onto the Thread Desk yet; see the Lead Report below)");
  if (useDesk && d.next) L.push("", "Open next steps:", d.next);
  L.push("", `## Lead Report (turn ${last.n}, concise)`, conciseReport(last.report), "");
  return redact(L.join("\n"));
}

// the system prompt: the generic words (workshop_prompt_generic.mjs) with this install's own paths and no names
function systemPrompt(mode, agents, c = CONFIG) {
  const p = activeProject();                                                      // a project other than the Demo: its own words
  if (!p.isHouse) return projectSystemPrompt(mode, agents, p, { readMax: READ_MAX_LINES, rounds: roundsFor(mode) });
  return genericSystemPrompt(mode, agents, { root: c.root || DEMO, code: c.folders.code, app: c.folders.app, archive: c.folders.archive, readMax: READ_MAX_LINES, rounds: roundsFor(mode) });
}

export { BLOCK_STREAK, FOLD_PROMPT, RECALL_MARK, REPEAT_MSG, RUN_TEST_HINT, TRACKED, WITHDRAW_STREAK, assemble, callKey, charsOf, deskText, estimatePrompt, hardRedirect, outputBudgetOf, pctOf, promptBudgetOf, pruneBatch, readTurn, roundsFor, sessionSummary, shouldExportToShelf, slideTurns, smallArgs, stripDeskMessages, summaryPath, systemPrompt, turnHeader };
