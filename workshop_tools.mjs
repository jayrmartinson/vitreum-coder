// workshop_tools.mjs — 3. the test sandbox, and 4. the Coder's tools: list, search, read, edit, write, run_test
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import os from "node:os";
import { execFile } from "node:child_process";
import { Worker } from "node:worker_threads";
import { DEMO, HOUSE_CHECK_LOW, IS_WIN, OUT_CAP, OWNER, PROGRAM, PROGRAM_TESTS_LOW, READ_MAX_CHARS, READ_MAX_LINES, W, WORKSHOP, WORKSHOP_TESTS_LOW } from "./workshop_consts.mjs";
import { fence, fenceOk, rel } from "./workshop_fence.mjs";
import { archiveCopy, cut, fmtSize, headTail, hms, isBinary, nice, nodeCheck, precheckNew, restore, tail, unifiedDiff } from "./workshop_helpers.mjs";
import { runNodeFile } from "./workshop_tools_more.mjs";
import { recordTurnChange } from "./workshop_snapshots.mjs";
import { RUN_TEST_HINT } from "./workshop_window.mjs";
import { activeProject } from "./workshop_projects.mjs";
import { checkPythonSyntax, precheckPythonNew, projectRunTest } from "./workshop_python_test.mjs";
import { READ_HINT } from "./workshop_compact.mjs";
const WHO = OWNER === "you" ? "the user" : OWNER, WHO_CAP = WHO.charAt(0).toUpperCase() + WHO.slice(1);   // the owner from the settings

// ======================================================================================================================
// 3. TEST SANDBOX (Node's permission model) — probed once at start
// ======================================================================================================================
let SANDBOX = null, SANDBOX_CHILD = null, sandboxNote = "checking…";
// Program\tests (and the Workshop's own self-test) may start other programs: journal.mjs's lockForThisPC runs
// powershell for DPAPI, and nightcards-/thinkcount-tests start node. So those runs get --allow-child-process on top of the
// same read/write limits (Nov 19). Node's permission model does not carry into a program started that way.
const withChild = (flags) => (flags && flags.length ? [...flags, "--allow-child-process"] : flags);
function childFlags(ctx) {                        // ctx.sandbox: the self-test's own throwaway sandbox
  if (ctx && ctx.sandbox !== undefined) return withChild(ctx.sandbox);
  return SANDBOX_CHILD || SANDBOX;
}
const sandboxOf = (ctx) => (ctx && ctx.sandbox !== undefined ? ctx.sandbox : SANDBOX);
const testFlagsFor = (low, ctx) => (low.startsWith(PROGRAM_TESTS_LOW) ? childFlags(ctx) : sandboxOf(ctx));   // run_test: Program\tests only
// Multi-Project Workspaces (Dec 7, 2026): probed again on every project switch. The Demo: reads Program, Workshop and
// temp, as before. A project: reads its own root and temp, and Workshop\ must be refused.
async function probeSandbox() {
  const proj = activeProject(), demo = proj.isHouse;
  SANDBOX = null; SANDBOX_CHILD = null; sandboxNote = "checking…";
  if (!IS_WIN || !existsSync(demo ? PROGRAM : proj.root)) { sandboxNote = "not available on this system"; return; }
  const tmp = os.tmpdir();
  const probe = `const fs=require("fs");let a=0,b=0;try{fs.${demo ? "readFileSync" : "readdirSync"}(process.argv[1]);a=1}catch{}try{fs.readdirSync(process.argv[2]);b=1}catch(e){if(e.code!=="ERR_ACCESS_DENIED")b=1}console.log(a&&!b?"SANDBOX_OK":"SANDBOX_BAD")`;
  const target = demo ? W.join(PROGRAM, "package.json") : proj.root, outside = demo ? DEMO : WORKSHOP;   // D:\Demo itself must be refused
  const reads = demo ? [PROGRAM, WORKSHOP, tmp] : [proj.root, tmp];
  for (const perm of ["--permission", "--experimental-permission"]) {
    for (const star of ["\\*", ""]) {
      for (const net of [["--allow-net"], []]) {
        const flags = [perm, ...reads.map((d) => `--allow-fs-read=${d}${star}`), `--allow-fs-write=${tmp}${star}`, ...net];
        const ok = await new Promise((r) => execFile(process.execPath, [...flags, "-e", probe, target, outside], { timeout: 15000, windowsHide: true },
          (err, so) => r(!err && /SANDBOX_OK/.test(String(so)))));
        if (ok) {
          SANDBOX = flags;
          const child = await new Promise((r) => execFile(process.execPath, [...withChild(flags), "-e", `require("child_process").execFileSync(process.execPath, ["-e", "1"]); console.log("CHILD_OK")`], { timeout: 15000, windowsHide: true },
            (err, so) => r(!err && /CHILD_OK/.test(String(so)))));
          if (child) SANDBOX_CHILD = withChild(flags);
          sandboxNote = `on (${perm}; reads ${demo ? "Program, Workshop" : "the project"}, temp; writes temp only${child ? "; Program tests may start other programs" : "; starting other programs not available"})`;
          return;
        }
      }
    }
  }
  sandboxNote = `not available in Node ${process.version} — tests after an edit are refused`;
}

// ======================================================================================================================
// 4. THE TOOLS
// ======================================================================================================================
const T = (name, description, properties, required) => ({ type: "function", function: { name, description, parameters: { type: "object", properties, required } } });
const READ_TOOLS = [
  T("recall_workshop", "Search the Workshop Shelf: chronological history cards over the Demo docs, split domain logbooks (Logbooks\\*.md), and saved session summaries, oldest to newest. Use it to learn why something is the way it is, and what was tried and rolled back.", { query: { type: "string" } }, ["query"]),
  T("list_dir", "List a folder: names, sizes, modified times.", { path: { type: "string" } }, ["path"]),
  T("read_file", "Read a text file with line numbers (default lines 1-250, at most 450 lines per call).", { path: { type: "string" }, start_line: { type: "integer" }, end_line: { type: "integer" } }, ["path"]),
  T("search_code", "Search code files for text or a regex (case-insensitive). Default folder D:\\Demo\\Program. Returns file:line: snippet.", { pattern: { type: "string" }, folder: { type: "string" } }, ["pattern"]),
  T("diff_files", "Show a unified diff between two text files (git diff --no-index, 3 lines of context; each @@ -a,b +c,d @@ gives the line numbers in A and B), capped at about 12,000 characters. When comparing or syncing two versions of a file, ALWAYS call diff_files first instead of reading both entire files.", { path_a: { type: "string" }, path_b: { type: "string" } }, ["path_a", "path_b"]),
  T("read_turn", "Get one earlier turn of this thread back word for word: Riley's prompt and your Lead Report. The Thread Desk's turn index lists the turns.", { turn_number: { type: "integer" } }, ["turn_number"]),
  T("run_test", "Run ONE Demo test file, 60 s limit: node D:\\Demo\\Program\\tests\\<name>.mjs, node D:\\Demo\\Workshop\\tests\\<name>.mjs, node D:\\Demo\\Program\\house_check.mjs, or node --check <file>. run_test only runs a single .mjs test file; it is NOT a shell and cannot run copy/mkdir/archive commands.", { command_or_test_file: { type: "string" } }, ["command_or_test_file"]),
  T("run_suite", "Run a whole test suite in one call. target \"program\" (default): every D:\\Demo\\Program\\tests\\*.mjs one by one (2 minutes each at most), then Program\\house_check.mjs. target \"workshop\": the Workshop Lead's own self-test. Returns passed/failed per suite and assertion counts, and only the failing output. After editing any Program\\ file, run run_suite(\"program\") before writing your Lead Report.", { target: { type: "string", enum: ["program", "workshop"] } }, []),
];
const BUILD_TOOLS = [
  T("edit_file", "Replace one exact block of text in a file. The Workshop archives the file automatically before changing it (there is no archive tool or command) and syntax-checks it after. old_text must match exactly once: copy it from read_file without the \"N| \" prefix, with enough lines to be unique. Line endings (CRLF or LF) don't matter.", { path: { type: "string" }, old_text: { type: "string" }, new_text: { type: "string" } }, ["path", "old_text", "new_text"]),
  T("write_file", "Create a new file, or replace a small existing file (under 64 KB) with complete new content. The Workshop archives the old file automatically first (there is no archive tool or command) and syntax-checks the new one. For bigger files use edit_file.", { path: { type: "string" }, content: { type: "string" } }, ["path", "content"]),
];

const SKIP_DIRS = new Set(["node_modules", "llama-cpp", "models", ".git", "sessions"]);
const CODE_EXT = new Set([".mjs", ".js", ".cjs", ".json", ".md", ".txt", ".ps1", ".bat", ".py", ".html", ".css", ".ts", ".jinja", ".yml", ".yaml"]);

function walk(dir, ctx, out, depth = 0) {
  if (out.length >= 6000 || depth > 8) return;
  let ents; try { ents = readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (e.isSymbolicLink()) continue;                                           // links and junctions are never followed
    const p = W.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name.toLowerCase()) && fenceOk(p, { allowDesk: ctx.allowDesk })) walk(p, ctx, out, depth + 1); }
    else if (e.isFile() && CODE_EXT.has(W.extname(e.name).toLowerCase()) && fenceOk(p, { allowDesk: ctx.allowDesk })) {
      try { if (statSync(p).size <= 1.5 * 1048576) out.push(p); } catch {}
    }
  }
}
function searchWorker() {                                                       // runs in a worker: a bad regex can't freeze the page
  const { parentPort, workerData } = require("node:worker_threads");
  const fs = require("node:fs");
  const { files, pattern, max } = workerData;
  let re, literal = false;
  try { re = new RegExp(pattern, "i"); } catch { re = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); literal = true; }
  const hits = [];
  for (const f of files) {
    let lines; try { lines = fs.readFileSync(f, "utf8").split(/\r?\n/); } catch { continue; }
    for (let i = 0; i < lines.length; i++) {
      const l = lines[i].length > 2000 ? lines[i].slice(0, 2000) : lines[i];
      if (re.test(l)) { hits.push([f, i + 1, l.trim().slice(0, 220)]); if (hits.length >= max) { parentPort.postMessage({ hits, literal, more: true }); return; } }
    }
  }
  parentPort.postMessage({ hits, literal, more: false });
}

async function toolSearch(args, ctx) {
  const pattern = String(args.pattern || "").slice(0, 300);
  if (!pattern) return { content: "Error: give a pattern." };
  const folder = fence(args.folder || activeProject().codeDir, { allowDesk: ctx.allowDesk });   // the Demo: Program\ (a project: its root)
  if (!statSync(folder).isDirectory()) return { content: `Error: ${rel(folder)} is not a folder.` };
  const files = []; walk(folder, ctx, files);
  const res = await new Promise((resolve) => {
    const w = new Worker(`(${searchWorker.toString()})()`, { eval: true, workerData: { files, pattern, max: 80 } });
    const timer = setTimeout(() => { w.terminate(); resolve({ timeout: true, hits: [] }); }, 15000);
    w.on("message", (m) => { clearTimeout(timer); w.terminate(); resolve(m); });
    w.on("error", (e) => { clearTimeout(timer); resolve({ error: e.message, hits: [] }); });
  });
  if (res.timeout) return { content: "Error: the search took longer than 15 seconds (simplify the pattern).", label: `🔎 Search for "${pattern}" timed out` };
  if (res.error) return { content: `Error: ${res.error}` };
  const lines = res.hits.map(([f, n, t]) => `${rel(f)}:${n}: ${t}`);
  const head = `Searched ${files.length} files under ${rel(folder)} for ${res.literal ? "the exact text" : "the pattern"} "${pattern}": ${res.hits.length}${res.more ? "+" : ""} matches.`;
  return { content: headTail(head + (lines.length ? "\n" + lines.join("\n") : ""), OUT_CAP, 0.75), label: `🔎 Searched "${pattern}" in ${rel(folder)} (${res.hits.length}${res.more ? "+" : ""} matches)`, matches: res.hits.length };   // matches: Compact Mode's 0-match tip
}

function toolList(args, ctx) {
  const dir = fence(args.path, { allowDesk: ctx.allowDesk });
  const st = statSync(dir);
  if (!st.isDirectory()) return { content: `Error: ${rel(dir)} is a file, not a folder.` };
  let hidden = 0; const rows = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = W.join(dir, e.name);
    if (!fenceOk(p, { allowDesk: ctx.allowDesk })) { hidden++; continue; }
    let s; try { s = lstatSync(p); } catch { continue; }
    const when = nice(new Date(s.mtimeMs));
    if (e.isSymbolicLink()) rows.push([1, `LINK  ${e.name}  (not followed)`]);
    else if (e.isDirectory()) rows.push([0, `DIR   ${e.name}\\   ${when}`]);
    else rows.push([1, `FILE  ${e.name}   ${fmtSize(s.size)}   ${when}`]);
  }
  rows.sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1]));
  const shown = rows.slice(0, 400).map((r) => r[1]);
  const note = (rows.length > 400 ? `\n… ${rows.length - 400} more not shown` : "") + (hidden ? `\n(${hidden} private item${hidden > 1 ? "s" : ""} hidden by the fence)` : "");
  return { content: `${dir}\n${shown.join("\n")}${note}`, label: `📂 Listed ${rel(dir)} (${rows.length} items${hidden ? `, ${hidden} private hidden` : ""})` };
}

function readNumbered(abs, start, end, maxLines = READ_MAX_LINES, maxChars = READ_MAX_CHARS, span = 250) {
  const st = statSync(abs);
  if (st.isDirectory()) throw new Error(`${rel(abs)} is a folder; use list_dir.`);
  if (st.size > 8 * 1048576) throw new Error(`${rel(abs)} is ${fmtSize(st.size)}, too big to read here.`);
  const buf = readFileSync(abs);
  if (isBinary(buf)) throw new Error(`${rel(abs)} is a binary file.`);
  const lines = buf.toString("utf8").replace(/^\uFEFF/, "").split(/\r?\n/);
  const total = lines.length;
  let a = Math.max(1, Math.floor(Number(start) || 1));
  let b = Math.floor(Number(end) || a + span - 1);
  if (b < a) b = a + span - 1;
  b = Math.min(b, a + maxLines - 1, total);
  if (a > total) return { text: `(the file has only ${total} lines)`, a, b: a - 1, total };
  let text = "", shownTo = a - 1;
  for (let i = a; i <= b; i++) {
    const line = `${i}| ${lines[i - 1]}\n`;
    if (text.length + line.length > maxChars) break;
    text += line; shownTo = i;
  }
  return { text, a, b: shownTo, total };
}
function toolRead(args, ctx) {
  const abs = fence(args.path, { allowDesk: ctx.allowDesk });
  // Compact Mode (workshop_compact.mjs) sets ctx.readLines / ctx.readMaxLines (80 / 120); otherwise 250 / READ_MAX_LINES
  const r = readNumbered(abs, args.start_line, args.end_line, ctx.readMaxLines || READ_MAX_LINES, ctx.readChars || READ_MAX_CHARS, ctx.readLines || 250);
  const more = r.b < r.total ? `\n(… lines ${r.b + 1}-${r.total} not shown; ask for them with start_line/end_line)${ctx.compact ? `\n${READ_HINT}` : ""}` : "";
  return { content: `File: ${abs} (lines ${r.a}-${r.b} of ${r.total})\n${r.text}${more}`, label: `📄 Read ${rel(abs)} (lines ${r.a}-${r.b} of ${r.total})` };
}

const stripNumbers = (t) => {
  const ls = t.split("\n"), body = ls.filter((l) => l.trim());
  return body.length && body.every((l) => /^\s*\d+\| ?/.test(l)) ? ls.map((l) => l.replace(/^\s*\d+\| ?/, "")).join("\n") : t;
};
function countOf(hay, needle) { let n = 0, i = 0; while ((i = hay.indexOf(needle, i)) >= 0) { n++; i += needle.length || 1; } return n; }

async function applyChange(abs, before, after, ctx, kind) {
  // before === null: a new file
  const name = rel(abs), ext = W.extname(abs).toLowerCase(), steps = [];
  if (ext === ".json") {
    try { JSON.parse(after.replace(/^\uFEFF/, "")); }
    catch (e) { return { content: `Error: the new ${W.basename(abs)} would not be valid JSON (${e.message}). Nothing was written; the file is unchanged.`, label: `❌ JSON check failed for ${name} (nothing written)`, ok: false }; }
  }
  // the syntax check: node --check for .mjs/.js/.cjs; python -m py_compile for .py (Dec 7, 2026), with the active project's Python
  const isNode = [".mjs", ".js", ".cjs"].includes(ext), isPy = ext === ".py", isCode = isNode || isPy;
  const chkName = isPy ? "python -m py_compile" : "node --check", pyExe = activeProject().pythonExe;
  const syntaxCheck = (f) => (isPy ? checkPythonSyntax(f, pyExe) : nodeCheck(f));
  if (before === null && isCode) {
    const pre = isPy ? await precheckPythonNew(after, pyExe) : await precheckNew(abs, after);
    if (!pre.ok && !pre.unavailable) return { content: `Error: ${chkName} failed for the new file; it was not created.\n${cut(pre.out, 3000)}`, label: `❌ Syntax check failed for new ${name} (not created)`, ok: false };
  }
  let arch = null;
  if (before !== null) {
    arch = archiveCopy(abs);
    ctx.archives.push({ file: abs, archive: arch });
    steps.push({ icon: "📦", label: `Archived ${W.basename(abs)} -> ${rel(arch)}`, archive: arch });
  }
  mkdirSync(W.dirname(abs), { recursive: true });
  writeFileSync(abs, after, "utf8");
  const lowAbs = abs.toLowerCase();
  const diff = unifiedDiff(before ?? "", after, name);
  steps.push({ icon: kind === "edit" ? "✏️" : "📝", label: `${kind === "edit" ? "Edited" : before === null ? "Created" : "Rewrote"} ${name} (+${diff.added} −${diff.removed})`, diff: diff.text });
  let unchecked = false;
  if (isCode) {
    const chk = await syntaxCheck(abs);
    if (chk.unavailable) { unchecked = true; steps.push({ icon: "⚠️", label: `Syntax not checked: ${chk.out}`, output: chk.out }); }
    else if (!chk.ok) {
      let how, rolledBack = false;
      if (arch) { rolledBack = restore(arch, abs); how = rolledBack ? `restored from ${arch}` : `RESTORE FAILED: copy ${arch} back by hand`; }
      else { const moved = `${abs}.failed-${hms(new Date())}`; try { renameSync(abs, moved); rolledBack = true; how = `set aside as ${moved}`; } catch { how = "could not be set aside"; } }
      if (!rolledBack) ctx.changed.add(lowAbs);
      steps.push({ icon: "❌", label: `Syntax check failed — ${W.basename(abs)} ${how.startsWith("restored") ? "rolled back" : how}`, output: chk.out });
      return { content: `Error: ${chkName} failed after the change, so the file was ${how}. Fix the edit and try again.\n${cut(chk.out, 3000)}`, steps, ok: false, diff: diff.text };
    }
    if (!unchecked) steps.push({ icon: "✅", label: `Syntax check passed (${chkName} ${W.basename(abs)})` });
  } else if (ext === ".json") steps.push({ icon: "✅", label: `JSON check passed (${W.basename(abs)})` });
  ctx.changed.add(lowAbs);
  if (ctx.snapshot) recordTurnChange(ctx.snapshot, { file: abs, existed: before !== null, archive: arch, beforeText: before ?? "", afterText: after });   // Rewind (Dec 5, 2026)
  const archNote = arch ? `\nOriginal archived at: ${arch}` : "\n(new file, nothing to archive)";
  return { content: `${kind === "edit" ? "Edited" : "Wrote"} ${abs}: +${diff.added} −${diff.removed} lines.${archNote}\n${unchecked ? "Python was not found, so the syntax was not checked." : isCode ? `${chkName} passed.` : ext === ".json" ? "JSON is valid." : ""}\n${cut(diff.text, 4000)}`, steps, ok: true, diff: diff.text };
}

// Where old_text goes in the file. Any line ending matches any line ending (a Windows CRLF file and LF text from the
// Coder still match), and the new text gets the file's own line endings. If nothing matches, two common copying slips
// are tried: one extra space at the start of every line (left from read_file's "N| " prefix). Otherwise the error says
// what was close.
const escRe = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function findAll(raw, oldT) {
  const re = new RegExp(oldT.replace(/\r\n/g, "\n").split("\n").map(escRe).join("\\r?\\n"), "g");
  return [...raw.matchAll(re)].map((m) => ({ at: m.index, len: m[0].length, text: m[0] }));
}
function planEdit(raw, oldText, newText, name = "the file") {
  let oldT = stripNumbers(String(oldText ?? "")), newT = stripNumbers(String(newText ?? ""));
  if (!oldT) return { error: "Error: old_text is empty." };
  let hits = findAll(raw, oldT), note = "";
  if (hits.length === 0) {
    const ls = oldT.replace(/\r\n/g, "\n").split("\n"), full = ls.filter((l) => l.trim());
    if (full.length && full.every((l) => l.startsWith(" "))) {
      const o2 = ls.map((l) => (l.startsWith(" ") ? l.slice(1) : l)).join("\n"), h2 = findAll(raw, o2);
      if (h2.length === 1) {
        const nl = newT.replace(/\r\n/g, "\n").split("\n"), nfull = nl.filter((l) => l.trim());
        if (nfull.length && nfull.every((l) => l.startsWith(" "))) newT = nl.map((l) => (l.startsWith(" ") ? l.slice(1) : l)).join("\n");
        hits = h2; oldT = o2;
        note = "Note: every line of old_text started with one extra space (left over from read_file's \"N| \" prefix); it matched without that space, and the same space was taken off new_text.";
      }
    }
  }
  if (hits.length > 1) return { error: `Error: old_text matches ${hits.length} places in ${name}. Include more surrounding lines so it matches exactly one.`, label: `⚠️ Edit of ${name}: ${hits.length} matches` };
  if (hits.length === 0) return { error: missHelp(raw, oldT, name), label: `⚠️ Edit of ${name}: text not found` };
  const h = hits[0];
  const crlf = (raw.match(/\r\n/g) || []).length, lf = (raw.match(/(^|[^\r])\n/g) || []).length;
  const eol = h.text.includes("\r\n") ? "\r\n" : h.text.includes("\n") ? "\n" : crlf > lf ? "\r\n" : "\n";
  const out = newT.replace(/\r?\n/g, eol);
  const next = raw.slice(0, h.at) + out + raw.slice(h.at + h.len);
  if (next === raw) return { error: "Error: new_text is the same as old_text; nothing to change." };
  return { next, note, eol };
}
function missHelp(raw, oldT, name) {
  const fl = raw.split(/\r?\n/), ol = oldT.replace(/\r\n/g, "\n").split("\n");
  while (ol.length > 1 && !ol[ol.length - 1].trim()) ol.pop();
  const squash = (l) => l.trim().replace(/\s+/g, " ");
  const want = ol.map(squash);
  for (let i = 0; i + want.length <= fl.length; i++) {
    let k = 0; while (k < want.length && squash(fl[i + k]) === want[k]) k++;
    if (k === want.length) {
      const j = ol.findIndex((l, x) => l !== fl[i + x]);
      const show = (t) => JSON.stringify(t.length > 70 ? t.slice(0, 70) + "…" : t);
      return `Error: old_text was not found exactly in ${name}, but lines ${i + 1}-${i + want.length} match it except for spaces/tabs (indentation or trailing spaces differ). First difference, line ${i + 1 + Math.max(0, j)}: you sent ${show(ol[Math.max(0, j)] ?? "")}, the file has ${show(fl[i + Math.max(0, j)] ?? "")}. Re-read those exact lines with read_file and copy them as shown after the "N| " prefix (that prefix and the one space after it are not part of the file). For a full-file replacement of a file under 64 KB, use write_file.`;
    }
  }
  const first = ol.map((l) => l.trim()).find(Boolean) || "";
  const near = fl.map((l, i) => (first && l.includes(first) ? i + 1 : 0)).filter(Boolean).slice(0, 5);
  return `Error: old_text was not found in ${name}${near.length ? `; its first line appears near line(s) ${near.join(", ")}, so a later line differs` : ", not even its first line"}. Re-read the exact lines with read_file and copy them as shown after the "N| " prefix, with fewer lines if that helps. For a full-file replacement of a file under 64 KB, use write_file.`;
}

async function toolEdit(args, ctx) {
  const abs = fence(args.path, { allowDesk: ctx.allowDesk, write: true });
  if (!existsSync(abs)) return { content: `Error: ${rel(abs)} does not exist (use write_file to create it).` };
  const buf = readFileSync(abs);
  if (buf.length > 5 * 1048576 || isBinary(buf)) return { content: `Error: ${rel(abs)} is too big or not a text file.` };
  const raw = buf.toString("utf8");
  const plan = planEdit(raw, args.old_text, args.new_text, rel(abs));
  if (plan.error) return { content: plan.error, ...(plan.label ? { label: plan.label } : {}) };
  const r = await applyChange(abs, raw, plan.next, ctx, "edit");
  if (plan.note && r.ok) r.content = `${plan.note}\n${r.content}`;
  return r;
}

async function toolWrite(args, ctx) {
  const abs = fence(args.path, { allowDesk: ctx.allowDesk, write: true });
  let content = String(args.content ?? "");
  if (content.length > 2 * 1048576) return { content: "Error: content is over 2 MB." };
  let before = null;
  if (existsSync(abs)) {
    const st = statSync(abs);
    if (st.isDirectory()) return { content: `Error: ${rel(abs)} is a folder.` };
    if (st.size > 64 * 1024) return { content: `Error: ${rel(abs)} is ${fmtSize(st.size)}. Rewriting a big file whole risks losing parts of it; use edit_file for each change.`, label: `⚠️ write_file refused for big ${rel(abs)}` };
    const buf = readFileSync(abs);
    if (isBinary(buf)) return { content: `Error: ${rel(abs)} is not a text file.` };
    before = buf.toString("utf8");
    if (before.includes("\r\n") && !content.includes("\r\n")) content = content.replace(/\n/g, "\r\n");   // keep the file's line endings
    if (before.startsWith("\uFEFF") && !content.startsWith("\uFEFF")) content = "\uFEFF" + content;
    if (before === content) return { content: "The file already has exactly this content; nothing changed." };
  }
  return applyChange(abs, before, content, ctx, "write");
}

async function toolTest(args, ctx) {
  let s = String(args.command_or_test_file || "").trim();
  const proj = activeProject();                                                   // a project: its Python tests (node --check still works here)
  if (!proj.isHouse && !/^(node(\.exe)?\s+)?(--no-warnings\s+)?--check\s/i.test(s)) return projectRunTest(s, ctx, proj, rel);
  const m = s.match(/^node(?:\.exe)?\s+(.*)$/i); if (m) s = m[1].trim();
  s = s.replace(/^--no-warnings\s+/, "");
  let check = false;
  if (/^--check\s+/.test(s)) { check = true; s = s.replace(/^--check\s+/, ""); }
  const pm = s.match(/^"([^"]+)"$|^'([^']+)'$|^(\S+)$/);
  if (!pm) return { content: `Error: ${RUN_TEST_HINT}`, usageError: true, label: "⚠️ run_test refused: not a single test file" };
  let p = pm[1] || pm[2] || pm[3];
  if (!/^[a-z]:/i.test(p.replace(/^[\\/]/, ""))) {
    const cands = proj.isHouse ? [W.resolve(DEMO, p), W.resolve(PROGRAM, p), W.resolve(PROGRAM, "tests", p)] : [W.resolve(proj.root, p)];
    p = cands.find((c) => existsSync(c)) || cands[0];
  }
  const abs = fence(p, { allowDesk: ctx.allowDesk });
  if (!existsSync(abs)) return { content: `Error: ${rel(abs)} does not exist. ${RUN_TEST_HINT}`, usageError: true };
  const low = abs.toLowerCase(), ext = W.extname(low), name = W.basename(abs);
  if (check) {
    if (![".mjs", ".js", ".cjs"].includes(ext)) return { content: "Error: node --check is for .mjs/.js/.cjs files.", usageError: true };
    const r = await nodeCheck(abs);
    return { content: r.ok ? `node --check ${abs}: OK` : `node --check ${abs} FAILED:\n${cut(r.out, 4000)}`, label: `${r.ok ? "✅" : "❌"} node --check ${name}`, test: { name, ok: r.ok, out: r.out } };
  }
  const isHouseCheck = low === HOUSE_CHECK_LOW;
  const isTest = [".mjs", ".js", ".cjs"].includes(ext) && (low.startsWith(PROGRAM_TESTS_LOW) || low.startsWith(WORKSHOP_TESTS_LOW));
  if (!isHouseCheck && !isTest) return { content: `Error: ${rel(abs)} is not a test file. ${RUN_TEST_HINT}`, usageError: true, label: `⚠️ run_test refused: ${rel(abs)} is not a test file` };
  let flags = [];
  if (isHouseCheck) {
    // house_check.mjs reads the Program through Git and imports only Node's own modules, so edited code never runs in it
    if (ctx.changed.has(low)) return { content: `Error: house_check.mjs was changed in this task, so it won't be run until ${WHO} has looked at it.` };
  } else if (SANDBOX) flags = testFlagsFor(low, ctx);
  else if (ctx.changed.size) return { content: `Error: files were changed in this task and the test sandbox is ${sandboxNote}, so tests won't run the changed code here. ${WHO_CAP} can run it by hand: node "${abs}"` };
  const r = await runNodeFile(abs, flags, ctx, 60000);
  const pass = (r.out.match(/^PASS\b/gm) || []).length, fail = (r.out.match(/^FAIL\b/gm) || []).length;
  const denied = /ERR_ACCESS_DENIED/.test(r.out);
  const summary = r.killed ? "stopped after 60 s" : pass + fail ? `${pass}/${pass + fail} passed` : `exit ${r.code}`;
  const ok = !r.killed && r.code === 0 && fail === 0;
  const note = denied ? `\nNote: the test sandbox refused a file or program access (ERR_ACCESS_DENIED). This test reaches outside Program/Workshop/temp; ${WHO_CAP} can run it by hand.` : "";
  return {
    content: `${flags.length ? "(sandboxed) " : ""}node ${abs} → ${summary}${note}\n${headTail(r.out, OUT_CAP - 400, 0.35)}`,
    label: `🧪 Ran ${name} (${summary}${flags.length ? ", sandboxed" : ""})${denied ? " — sandbox blocked an access" : ""}`, ok,
    test: { name, ok, summary, out: tail(r.out, 6000), sandboxed: !!flags.length },
  };
}

export { BUILD_TOOLS, READ_TOOLS, childFlags, planEdit, probeSandbox, readNumbered, sandboxNote, sandboxOf, stripNumbers, testFlagsFor, toolEdit, toolList, toolRead, toolSearch, toolTest, toolWrite, withChild };
