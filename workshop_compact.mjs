// workshop_compact.mjs — Compact Mode for small Coders (Dec 8, 2026): switched on by itself when the brain's window is
// 24,576 tokens or less (8k, 16k and 24k: 2B–4B models, small-VRAM setups; 16,384 until the evening of Dec 8). Part of the
// Workshop Lead; the program starts from workshop_lead.mjs.
// Bigger windows never come here: their system prompt and tool texts (workshop_window.mjs systemPrompt, workshop_tools.mjs
// READ_TOOLS / BUILD_TOOLS) stay byte for byte, and so do their read limits and pruning (the pinned hashes depend on them).
// What a small window gets instead (workshop_run.mjs reads ctx.compact):
//   - a short prompt that teaches one tool call at a time, search before read, save_note for verified facts;
//   - five or eight short tool texts (new arrays, built here; the big ones are never touched);
//   - 2 Shelf cards at most before round 1, cut to 2,400 characters; reads of 80 lines (120 at most) and 3,600 characters;
//   - one tool call per assistant turn (save_note may ride along with one other); the rest get a "Skipped" reply each;
//   - pruning that keeps the last 2, then the last 1 tool results, so the newest result always reaches the model;
//   - Verified Notes: save_note keeps up to 12 short notes in memory for this run (never on disk), shown on every request.
import { statSync } from "node:fs";
import { CONFIG, DEMO, OWNER, READ_MAX_CHARS, W } from "./workshop_consts.mjs";
import { fence, rel } from "./workshop_fence.mjs";
import { isHouse, publicText } from "./workshop_prompt_generic.mjs";
import { projectTools } from "./workshop_prompt_project.mjs";

const COMPACT_MAX_CTX = 24576;                 // a 4B model's recommended window (workshop_catalog.mjs PARAM_TIERS) gets it out of the box
const isCompactCtx = (nCtx) => Number(nCtx) > 0 && Number(nCtx) <= COMPACT_MAX_CTX;
const COMPACT = Object.freeze({
  recallCards: 2, recallChars: 2400,           // the pre-flight Shelf recall (and a recall_workshop call)
  readLines: 80, readMaxLines: 120, readChars: 3600,
  keep: Object.freeze([2, 1]),                 // tool results kept whole by Tier 1 (the big windows keep 4, then 2)
  toolCap: 4000,                               // the most one tool result may put in the window
  pins: 3,                                     // pinned files attached (each one read like read_file)
  notes: 12, noteChars: 350,
  agentsChars: 1200,
});
const compactReadChars = (budget) => Math.min(COMPACT.readChars, Math.floor(budget * 0.25 * 3.2), READ_MAX_CHARS);
const SEARCH_TOOL = "search_code";
const SKIP_MSG = "Skipped: compact mode runs one tool call at a time. Call this next if still needed.";
const READ_HINT = `[Compact mode: use ${SEARCH_TOOL} to jump to keywords instead of reading linearly.]`;
const NOTES_HEAD = "[Verified Notes — kept across pruning]";

// ---- the tools ---------------------------------------------------------------------------------------------------------
const T = (name, description, properties, required) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const where = (project, c = CONFIG) => {
  if (project && !project.isHouse) return { kind: "project", R: project.root.replace(/[\\/]+$/, ""), code: project.root.replace(/[\\/]+$/, "") };
  if (isHouse(c)) return { kind: "demo", R: DEMO, code: W.join(DEMO, "Program") };
  const R = String(c.root || DEMO).replace(/[\\/]+$/, "");
  return { kind: "public", R, code: `${R}\\${c.folders.code}`, app: c.folders.app, codeName: c.folders.code };
};
const SAVE_NOTE = T("save_note", "Pin a fact you verified so it stays in view when older reads are pruned (12 notes, 350 characters each; the same key updates a note).",
  { key: { type: "string", description: "short topic or file label" }, note: { type: "string", description: "verified facts: exact file paths, line numbers, values" } }, ["key", "note"]);

// new arrays every call; READ_TOOLS and BUILD_TOOLS are never read or changed here
function compactTools(mode, project, c = CONFIG) {
  const w = where(project, c), build = mode === "build";
  const inspect = [
    T(SEARCH_TOOL, `Find text or a regex in code files (case-insensitive); returns file:line: snippet. Default folder ${w.code}. Use it first to jump to a keyword.`, { pattern: { type: "string" }, folder: { type: "string" } }, ["pattern"]),
    T("read_file", `Read a text file with line numbers: ${COMPACT.readLines} lines by default, ${COMPACT.readMaxLines} at most. Start near a search hit.`, { path: { type: "string" }, start_line: { type: "integer" }, end_line: { type: "integer" } }, ["path"]),
    T("list_dir", "List a folder: names, sizes, modified times.", { path: { type: "string" } }, ["path"]),
    T("recall_workshop", "Search the Workshop Shelf for history: why things are as they are, what was tried and rolled back.", { query: { type: "string" } }, ["query"]),
    SAVE_NOTE,
  ];
  if (!build) return inspect;
  const out = [...inspect,
    T("edit_file", "Replace one exact block of text in a file (archived and syntax-checked automatically). old_text must match once: copy it from read_file without the \"N| \" prefix.", { path: { type: "string" }, old_text: { type: "string" }, new_text: { type: "string" } }, ["path", "old_text", "new_text"]),
    T("write_file", "Create a new file, or replace a small one (under 64 KB) with its complete content (archived and checked automatically).", { path: { type: "string" }, content: { type: "string" } }, ["path", "content"]),
  ];
  // run_test as the big tool list has it: always at the Demo and on a public install; in a project only when its testMode
  // runs tests, and then with the project's own words (projectTools)
  if (w.kind === "project") {
    if (project.testMode === "python") out.push(projectTools([T("run_test", "", { command_or_test_file: { type: "string" } }, ["command_or_test_file"])], project)[0]);
  } else {
    const d = "Run ONE test file, 60 s limit: node D:\\Demo\\Program\\tests\\<name>.mjs, node D:\\Demo\\Workshop\\tests\\<name>.mjs, node D:\\Demo\\Program\\house_check.mjs, or node --check <file>. Not a shell.";
    out.push(T("run_test", w.kind === "demo" ? d : publicText(d, { root: w.R, code: w.codeName, app: w.app }), { command_or_test_file: { type: "string" } }, ["command_or_test_file"]));
  }
  return out;
}

// ---- the prompt --------------------------------------------------------------------------------------------------------
function agentsExcerpt(agents, file, kind) {
  const a = String(agents || "").trim();
  if (!a) return "";
  if (a.length <= COMPACT.agentsChars) return a;
  let s = a.slice(0, COMPACT.agentsChars);
  const nl = s.lastIndexOf("\n");
  if (nl > COMPACT.agentsChars * 0.6) s = s.slice(0, nl);
  const more = kind === "project" ? "the rest is in the project's AGENTS.md; ask the user if a rule seems missing" : `read_file ${file} for the full rules if needed`;
  return `${s.trimEnd()}\n(… trimmed for compact mode; ${more}.)`;
}
// the Demo keeps its owner's name (as its big prompt does); a project and a public install name no one
function compactSystemPrompt(mode, agents, project, { rounds = 16, c = CONFIG } = {}) {
  const w = where(project, c), build = mode === "build", demo = w.kind === "demo";
  const who = demo && OWNER !== "you" ? OWNER : "the user";
  const subject = w.kind === "project" ? ` for the project "${project.name}" in ${w.R}` : demo ? ` for ${w.R}` : ` for the project in ${w.R}`;
  const writable = w.kind === "project" ? `files inside ${w.R} with these extensions: ${project.writeExt.join(" ")}` : "files the Workshop allows";
  const testStep = build ? (w.kind === "project" && project.testMode !== "python" ? " Tests are off here; say which tests to run by hand." : " Then run the matching test.") : "";
  const agentsFile = w.kind === "project" ? "AGENTS.md" : project?.agentsFile || W.join(w.R, w.kind === "public" ? w.app : "Workshop", "AGENTS.md");
  const ex = agentsExcerpt(agents, agentsFile, w.kind);
  return `You are the Workshop Lead, a local engineering helper${subject}. ${who === "the user" ? "The user" : who} gives you a task; you check the real files, ${build ? "make careful edits" : "plan exact changes"}, and report back. Your context window is small, so work in small steps.

Mode: ${build
    ? `BUILD. edit_file and write_file may change ${writable}. Every file is archived first and syntax-checked after; a failed check is rolled back. Make the smallest change that does the job.${testStep}`
    : "INSPECT (read-only). You cannot change files. Put exact proposed edits in your report (file, line numbers, old text, new text)."}

The small-model loop:
1. Call ONE tool at a time. Extra calls in the same turn are skipped.
2. Use ${SEARCH_TOOL} to jump straight to a keyword in a large file, then read_file only the lines around the hit. Don't read big files from line 1.
3. After you verify a fact or line number, call save_note (key: file or topic; note: exact paths, line numbers, values). Notes stay in view when older reads are pruned.
4. Base the final report strictly on files you read and your saved notes. Never invent line numbers or values you did not read; say what you did not check.

Rules:
- Paths: full, or relative to ${w.R}.${w.kind === "project" ? ` Your tools open ${w.R} and nothing outside it.` : ""} If a tool says Blocked, don't try another way; mention it if it matters.
- Don't repeat a call when nothing changed. You have at most ${rounds} tool rounds.
- recall_workshop searches the Shelf for history; newer entries win.

${w.kind === "project" ? "Project rules (AGENTS.md, excerpt)" : "Workspace rules (AGENTS.md, excerpt)"}:
${ex || "(no AGENTS.md)"}

End with the Lead Report in exactly these four sections:
## 1. Summary (in Plain Words)
## 2. What Was Read / Changed (with Archive Paths & Diffs)
## 3. Tests & Verification Results
## 4. Decisions or Next Steps${demo && who !== "the user" ? ` for ${who} & Advisor` : ""}
Use plain words and real facts: file names, line numbers, values.`;
}

// ---- Verified Notes: this run only, in memory, never written to disk -------------------------------------------------
// (it also carries the Already Read ledger, so one pinned block holds both: workshop_window.mjs assemble → withNotes)
class CompactNotes {
  constructor(max = COMPACT.notes, cap = COMPACT.noteChars) { this.max = max; this.cap = cap; this.map = new Map(); this.ledger = new ReadLedger(); }
  get size() { return this.map.size; }
  save(key, note) {
    const k = String(key ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || "note";
    let n = String(note ?? "").replace(/\s+/g, " ").trim();
    if (!n) return `Error: save_note needs note text (verified facts, paths, line numbers).`;
    if (n.length > this.cap) n = n.slice(0, this.cap - 1) + "…";
    if (!this.map.has(k) && this.map.size >= this.max) return `Not saved: all ${this.max} notes are used. Save under an existing key to update it: ${[...this.map.keys()].join(", ")}.`;
    this.map.set(k, n);
    return `Saved note "${k}" (${this.map.size}/${this.max}).`;
  }
  formatBlock() {
    const notes = this.map.size ? `${NOTES_HEAD}\n${[...this.map].map(([k, v]) => `- ${k}: ${v}`).join("\n")}` : "";
    return [notes, this.ledger.formatBlock()].filter(Boolean).join("\n\n");
  }
}

// ---- Already Read: every slice read_file returned this run, merged per file, kept for the whole run (Dec 8, 2026) -------
// Unlike the repeat-read guard (which lets go of pruned slices so they can be read again), this list never forgets, so the
// model never reports a file it read earlier as "not read". An edit marks the file; reads after it are shown apart.
const LEDGER_HEAD = "[Already Read in This Run — kept across pruning]";
function mergeRanges(rs) {
  const out = [];
  for (const r of rs.map((x) => [...x]).sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    const l = out.at(-1);
    if (l && r[0] <= l[1] + 1) l[1] = Math.max(l[1], r[1]); else out.push(r);
  }
  return out;
}
const rangeText = (rs) => { const m = mergeRanges(rs).map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)); return m.length > 6 ? `${m.slice(0, 6).join(", ")}, …` : m.join(", "); };
class ReadLedger {
  constructor(maxFiles = 12, maxChars = 600) { this.maxFiles = maxFiles; this.maxChars = maxChars; this.files = new Map(); }
  get size() { return this.files.size; }
  touch(path) {                                                                       // the most recent file goes last
    const k = pathKey(path), f = this.files.get(k) || { shown: String(path).replace(/\\/g, "/"), before: [], after: [], edited: false };
    this.files.delete(k); this.files.set(k, f);
    return f;
  }
  read(path, a, b) { a = Number(a); b = Number(b); if (!(b >= a && a >= 1)) return; const f = this.touch(path); (f.edited ? f.after : f.before).push([a, b]); }
  edited(path) { const f = this.touch(path); f.before.push(...f.after); f.after = []; f.edited = true; }   // what was read before this edit is the old version
  line(f) {
    const old = f.before.length ? `lines ${rangeText(f.before)}` : "";
    const now = !f.edited ? "" : f.after.length ? `edited, re-read ${rangeText(f.after)}` : "edited, not re-read since";
    const s = `- ${f.shown} (${[old, now].filter(Boolean).join("; ")})`;
    return s.length > 180 ? `${s.slice(0, 178)}…)` : s;
  }
  formatBlock() {
    if (!this.files.size) return "";
    const all = [...this.files.values()].map((f) => this.line(f)), kept = [];
    let room = this.maxChars - LEDGER_HEAD.length - 32;
    for (let i = all.length - 1; i >= 0 && kept.length < this.maxFiles; i--) {
      if (all[i].length + 1 > room && kept.length) break;
      kept.unshift(all[i]); room -= all[i].length + 1;
    }
    const left = all.length - kept.length;
    return `${LEDGER_HEAD}\n${kept.join("\n")}${left ? `\n(+${left} earlier file${left === 1 ? "" : "s"} left out)` : ""}`;
  }
}

// which calls of one assistant turn run: the first non-note call, plus the first save_note (by index)
function compactPick(calls) {
  const run = new Set();
  const n = (calls || []).findIndex((c) => c?.function?.name === "save_note"), o = (calls || []).findIndex((c) => c?.function?.name !== "save_note");
  if (o >= 0) run.add(o);
  if (n >= 0) run.add(n);
  return run;
}

// the Verified Notes in a request (a copy; the stored messages never hold them). They go just before the final turn: into
// the last user message when the request ends with one, else before the assistant message whose tool results end it
// (merged into the user message right before it, if there is one, so no two user messages follow each other)
function withNotes(out, block) {
  if (!block || out.length < 2) return out;
  let k = out.length - 1;
  while (k > 1 && out[k].role === "tool") k--;
  const res = out.slice();
  if (res[k].role === "user") { res[k] = { ...res[k], content: `${block}\n\n${res[k].content}` }; return res; }
  if (res[k].role === "assistant" && k + 1 < res.length && res[k - 1]?.role === "user") { res[k - 1] = { ...res[k - 1], content: `${res[k - 1].content}\n\n${block}` }; return res; }
  if (res[k].role === "assistant" && k + 1 < res.length) { res.splice(k, 0, { role: "user", content: block }); return res; }
  res.push({ role: "user", content: block });
  return res;
}

// ---- the tune (Dec 8, 2026): more rounds, no re-reading the same lines, and a nudge to save notes ------------------------
// one call per round needs more rounds: Inspect 28, Build 36 (a higher cap is never lowered)
const compactMaxRounds = (mode, baseMax) => Math.max(Number(baseMax) || 0, mode === "build" ? 36 : 28);
const NOTE_NUDGE = "\n[Compact tip: call save_note(key, note) now to pin exact file paths, line numbers, and values before older reads prune.]";
const SEARCH_TIP = "\n[Compact tip: 2 searches returned 0 matches — drop regex/punctuation and search one plain word (e.g. 'spawn' or 'qwen') instead.]";
const WRAP_LINE ="Base your report only on files you read and your Verified Notes; never guess or mix up file names or line numbers.";
const pathKey = (p) => String(p ?? "").trim().replace(/\//g, "\\").replace(/\\+$/, "").toLowerCase();   // as the fence compares: Windows, any case, / or \

class CompactLoopGuard {
  constructor({ readLines = COMPACT.readLines, readMaxLines = COMPACT.readMaxLines } = {}) {
    this.readLines = readLines; this.readMaxLines = readMaxLines; this.files = new Map(); this.readsSinceNote = 0;
  }
  // the lines a read_file call asks for, as toolRead reads them in Compact Mode
  span(startLine, endLine) {
    const s = Math.max(1, Math.floor(Number(startLine) || 1));
    // full-size mode (readLines Infinity) with no end_line asked for: cover from s to end-of-file;
    // in checkRead this only hits when a prior live slice reached eof (r.eof && s <= r.b)
    if (this.readLines === Infinity && !endLine) return [s, Infinity];
    let e = Math.floor(Number(endLine) || s + this.readLines - 1);
    if (e < s) e = s + this.readLines - 1;
    return [s, Math.min(e, s + this.readMaxLines - 1)];
  }
  // stamp (size:mtime) differs from the one the slices were read at: the file changed, so nothing is a repeat any more
  // isLive(slice): false once that read's result was pruned or slid out of the window (the model no longer has those lines)
  checkRead(relPath, startLine, endLine, stamp, isLive = () => true) {
    const k = pathKey(relPath), f = this.files.get(k);
    if (!f) return null;
    if (stamp !== undefined && f.stamp !== stamp) { this.files.delete(k); return null; }
    f.slices = f.slices.filter((r) => isLive(r));
    const [s, e] = this.span(startLine, endLine);
    const hit = f.slices.find((r) => s >= r.a && (e <= r.b || (r.eof && s <= r.b)));   // a slice that reached the end covers all after it
    return hit ? `Skipped repeat read: you already read ${relPath} lines ${hit.a}-${hit.b} in this run. Use ${SEARCH_TOOL} with a specific keyword or read a different line range.` : null;
  }
  // the lines read_file actually returned (the character cap can stop it before the end line asked for)
  recordRead(relPath, a, b, total, stamp, id) {
    if (!(Number(b) >= Number(a))) return;
    const k = pathKey(relPath);
    let f = this.files.get(k);
    if (!f || f.stamp !== stamp) this.files.set(k, (f = { stamp, slices: [] }));
    f.slices.push({ a: Number(a), b: Number(b), eof: Number(b) >= Number(total), id });
  }
  invalidateFile(relPath) { this.files.delete(pathKey(relPath)); }
  // read_file / search_code results since the last save_note: a tip after 3 (no notes yet) or 4 (some notes), then count again
  // search_code calls in a row that found nothing (out.matches === 0, from toolSearch itself): the plain-word tip from 2 on;
  // a search that finds something, or any other tool that runs, starts the count again
  noteSearch(matches) {
    if (Number(matches) > 0) { this.zeroSearches = 0; return ""; }
    this.zeroSearches = (this.zeroSearches || 0) + 1;
    return this.zeroSearches >= 2 ? SEARCH_TIP : "";
  }
  noteToolResult(toolName, notesCount) {
    if (toolName !== SEARCH_TOOL) this.zeroSearches = 0;
    if (toolName === "save_note") { this.readsSinceNote = 0; return ""; }
    if (toolName !== "read_file" && toolName !== SEARCH_TOOL) return "";
    this.readsSinceNote++;
    if (this.readsSinceNote >= (Number(notesCount) > 0 ? 4 : 3)) { this.readsSinceNote = 0; return NOTE_NUDGE; }
    return "";
  }
}

// the run's side of the guard (workshop_run.mjs): the path the fence resolves, and the file's size:mtime (none if missing)
function readTarget(path, ctx) {
  let abs; try { abs = fence(path, { allowDesk: ctx.allowDesk }); } catch { return null; }   // blocked: runTool says so
  let stamp; try { const st = statSync(abs); stamp = `${st.size}:${st.mtimeMs}`; } catch {}
  return { abs, shown: rel(abs), stamp };
}
// before read_file: a repeat of lines already returned (and unchanged on disk) gets the redirect instead of a read
function guardRead(ctx, args, messages = []) {
  const t = readTarget(args.path, ctx), live = (r) => !r.id || messages.some((m) => m.tool_call_id === r.id && !m.pruned);
  const said = t && ctx.compactGuard.checkRead(t.shown, args.start_line, args.end_line, t.stamp, live);
  if (!said) return null;
  const [s, e] = ctx.compactGuard.span(args.start_line, args.end_line);
  return { content: said, label: `🔁 Skipped repeat read of ${t.shown} ${e === Infinity ? `(from line ${s})` : `(lines ${s}-${e})`}` };
}
// before any tool in Compact Mode (workshop_run.mjs): a repeat read, or a recall_workshop past the cap, gets a redirect
function guardCall(ctx, name, args, messages) {
  if (name === "read_file") return guardRead(ctx, args, messages);
  if (name === "recall_workshop" && ctx.compactGuard.recalls >= RECALL_CAP) return { content: RECALL_STOP, label: `🔁 Skipped recall_workshop (compact limit ${RECALL_CAP}/${RECALL_CAP})` };
  return null;
}
// the read/edit bookkeeping shared by Compact Mode's afterTool and full-size runs (workshop_run.mjs)
function trackReadOrEdit(ctx, name, args, out, callId) {
  const g = ctx.compactGuard;
  if (name === "read_file") {
    const m = String(out.content || "").match(/^File: .*? \(lines (\d+)-(\d+) of (\d+)\)/), t = m && readTarget(args.path, ctx);
    if (t) { g.recordRead(t.shown, m[1], m[2], m[3], t.stamp, callId); ctx.notes.ledger.read(t.shown, m[1], m[2]); }   // the lines returned
  }
  if ((name === "edit_file" || name === "write_file") && out.ok) { const t = readTarget(args.path, ctx); if (t) { g.invalidateFile(t.shown); ctx.notes.ledger.edited(t.shown); } }
}
// after a tool ran: record the lines read_file returned, forget a file edit_file/write_file changed, and the save_note tip
function afterTool(ctx, name, args, out, callId) {
  const g = ctx.compactGuard;
  if (name === "recall_workshop") { g.recalls = (g.recalls || 0) + 1; g.zeroSearches = 0; if (g.recalls === 2) out.nudge = RECALL_TIP; return; }   // only calls that ran count
  trackReadOrEdit(ctx, name, args, out, callId);
  // a search that found nothing: only the plain-word tip (it is no read worth a note); one tip at most per result
  if (name === SEARCH_TOOL && Number.isFinite(out.matches)) { const tip = g.noteSearch(out.matches); if (out.matches === 0) { out.nudge = tip; return; } }
  if (name === "read_file" || name === SEARCH_TOOL) out.nudge = g.noteToolResult(name, ctx.notes.size);
  else g.zeroSearches = 0;                                                            // any other tool that ran
}
// ---- Shelf recall cap and the forced report's raw tool calls (Dec 8, 2026, from live 4B runs) --------------------------
const RECALL_CAP = 3;
const RECALL_STOP = `Skipped: recall_workshop limit reached in compact mode (${RECALL_CAP}/${RECALL_CAP} used). Move on to inspecting the code directly with ${SEARCH_TOOL} and read_file.`;
const RECALL_TIP = `\n[Compact tip: 2 of ${RECALL_CAP} recalls used — move on to ${SEARCH_TOOL} / read_file on the actual code files next.]`;
const FINAL_RETRY = "Tools are closed for this final turn. Do NOT output <tool_call> or XML tool tags. Write your plain-text Lead Report now using only the files you already read and your Verified Notes.";
const TAG_BLOCK = /<tool_call>[\s\S]*?(?:<\/tool_call>|$)|<function=[\w-]+>[\s\S]*?(?:<\/function>|$)|<\/?tool_call>/g;   // as workshop_coder.mjs textToolCalls reads them
// code fences and `inline code` are set aside first: a report may quote a tag on purpose
function outsideCode(text, fn) {
  const saved = [];
  const masked = String(text ?? "").replace(/```[\s\S]*?```|`[^`\r\n]*`/g, (m) => `\u0000C${saved.push(m) - 1}\u0000`);
  return fn(masked).replace(/\u0000C(\d+)\u0000/g, (_, i) => saved[Number(i)] ?? "");
}
const stripToolCallBlocks = (text) => outsideCode(text, (t) => t.replace(TAG_BLOCK, "")).replace(/\n{3,}/g, "\n\n").trim();
// a reply that is tool-call tags with little or no report around them (under 160 characters of prose once they are gone)
function looksLikeRawToolCall(text) {
  let tagged = false;
  outsideCode(text, (t) => { tagged = /<\/?tool_call>|<function=[\w-]+>/.test(t); return t; });
  return tagged && stripToolCallBlocks(text).replace(/\s+/g, " ").length < 160;
}
const NO_REPORT = "## 1. Summary (in Plain Words)\nThe Coder did not write a Lead Report: on its final turn it answered with tool calls again instead of text, although tools were closed. What it did is in the Tool & Archive Log below.\n## 2. What Was Read / Changed (with Archive Paths & Diffs)\nSee the Tool & Archive Log below.\n## 3. Tests & Verification Results\nNone reported.\n## 4. Decisions or Next Steps\nAsk again as a follow-up, or use a bigger Coder for this task.";
// the forced report came back as tool calls (as text, or parsed): ask once more, still without tools, inside the budget like
// any request; a second try that is still only tool calls gets an honest fallback, and a stray tag block next to prose is cut
async function guardFinalReport(r, { ctx, messages, io, B, record, step, assemble, estimatePrompt, pruneBatch }) {
  const raw = (x) => looksLikeRawToolCall(x.text) || (!String(x.text || "").trim() && x.toolCalls?.length > 0);
  if (!raw(r)) return { text: stripToolCallBlocks(r.text), r };
  step({ icon: "↩️", label: "Final report came back as tool calls with tools closed; asked once more for a plain-text report" });
  const last = messages.at(-1);
  if (last?.role === "user" && last.note) last.content = `${last.content}\n\n${FINAL_RETRY}`;      // no two user messages in a row
  else messages.push({ role: "user", note: true, content: FINAL_RETRY });
  record({ role: "user", note: true, content: FINAL_RETRY });
  let est = estimatePrompt(ctx, assemble(messages, ctx));
  for (const [keep, hard] of [[1, false], [0, false], [0, true]]) { if (est <= 0.97 * B) break; pruneBatch(messages, ctx, keep, hard); est = estimatePrompt(ctx, assemble(messages, ctx)); }
  const r2 = await io.chat(assemble(messages, ctx), null, ctx);
  if (raw(r2)) { step({ icon: "⚠️", label: "The second try was tool calls again; saved a short note instead of a report" }); return { text: NO_REPORT, r: r2 }; }
  return { text: stripToolCallBlocks(r2.text), r: r2 };
}

// a tool result inside COMPACT.toolCap, the tip included (the result is cut, never the tip)
function compactResult(content, nudge = "") {
  const c = String(content ?? ""), room = COMPACT.toolCap - nudge.length;
  if (c.length <= room) return c + nudge;
  const keep = Math.max(0, room - 40);
  return `${c.slice(0, keep)}\n… (${c.length - keep} more characters cut)${nudge}`;
}

export { COMPACT, COMPACT_MAX_CTX, CompactLoopGuard, CompactNotes, FINAL_RETRY, LEDGER_HEAD, NOTES_HEAD, NOTE_NUDGE, NO_REPORT, READ_HINT, RECALL_CAP, RECALL_STOP, RECALL_TIP, ReadLedger, SEARCH_TIP, SEARCH_TOOL, SKIP_MSG, WRAP_LINE, guardCall, guardFinalReport, looksLikeRawToolCall, mergeRanges, stripToolCallBlocks, afterTool, agentsExcerpt, compactMaxRounds, compactPick, compactReadChars, compactResult, compactSystemPrompt, compactTools, guardRead, isCompactCtx, pathKey, trackReadOrEdit, withNotes };
