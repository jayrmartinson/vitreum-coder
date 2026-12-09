// workshop_tools_more.mjs — 4. more tools: diff_files, run_suite, and runTool (the one place a tool call is carried out)
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import os from "node:os";
import { execFile, spawn } from "node:child_process";
import { DEMO, IS_WIN, OWNER, PROGRAM, W, WORKSHOP } from "./workshop_consts.mjs";
const WHO = OWNER === "you" ? "the user" : OWNER, WHO_CAP = WHO.charAt(0).toUpperCase() + WHO.slice(1);   // the owner from the settings
import { FenceError, fence, rel } from "./workshop_fence.mjs";
import { activeProject } from "./workshop_projects.mjs";
import { cardsIn, cut, fmtSize, isBinary, recallShelf, tail } from "./workshop_helpers.mjs";
import { childFlags, sandboxNote, sandboxOf, toolEdit, toolList, toolRead, toolSearch, toolTest, toolWrite } from "./workshop_tools.mjs";

// ---- diff_files: one unified diff instead of reading two whole files (Nov 19) ----
// Both paths go through the same fence as read_file. git diff --no-index does the work (CR at line ends ignored, so a
// CRLF copy of the same text isn't "every line changed"); without git, the same unified diff is made here (Myers).
const DIFF_CAP = 12000;
const splitForDiff = (text) => {
  const t = String(text).replace(/^﻿/, "").replace(/\r\n/g, "\n");
  if (t === "") return { lines: [], noEol: false };
  const noEol = !t.endsWith("\n"), lines = (noEol ? t : t.slice(0, -1)).split("\n");
  return { lines, noEol };
};
function diffOps(A, B, maxWork = 4e7) {           // [' ' | '-' | '+', index in A, index in B]
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let ea = A.length, eb = B.length; while (ea > s && eb > s && A[ea - 1] === B[eb - 1]) { ea--; eb--; }
  const a = A.slice(s, ea), b = B.slice(s, eb), N = a.length, M = b.length, MAX = N + M, off = MAX + 1;
  const mid = [];
  if (N && !M) for (let i = 0; i < N; i++) mid.push(["-", s + i, s]);
  else if (M && !N) for (let j = 0; j < M; j++) mid.push(["+", s, s + j]);
  else if (N && M) {
    const v = new Int32Array(2 * MAX + 3), trace = [];
    let done = false;
    for (let d = 0; d <= MAX && !done; d++) {
      if ((d + 1) * (2 * MAX + 3) > maxWork) return null;                              // far too different to diff here
      trace.push(v.slice());
      for (let k = -d; k <= d; k += 2) {
        let x = k === -d || (k !== d && v[off + k - 1] < v[off + k + 1]) ? v[off + k + 1] : v[off + k - 1] + 1, y = x - k;
        while (x < N && y < M && a[x] === b[y]) { x++; y++; }
        v[off + k] = x;
        if (x >= N && y >= M) { done = true; break; }
      }
    }
    let x = N, y = M;
    for (let d = trace.length - 1; d >= 0; d--) {
      const vv = trace[d], k = x - y;
      const pk = k === -d || (k !== d && vv[off + k - 1] < vv[off + k + 1]) ? k + 1 : k - 1;
      const px = vv[off + pk], py = px - pk;
      while (x > px && y > py) { mid.push([" ", s + x - 1, s + y - 1]); x--; y--; }
      if (d > 0) { if (x === px) mid.push(["+", s + x, s + y - 1]); else mid.push(["-", s + x - 1, s + y]); }
      x = px; y = py;
    }
    mid.reverse();
  }
  const ops = [];
  for (let i = 0; i < s; i++) ops.push([" ", i, i]);
  ops.push(...mid);
  for (let i = 0; i < A.length - ea; i++) ops.push([" ", ea + i, eb + i]);
  return ops;
}
function fileDiff(textA, textB, nameA = "a", nameB = "b", context = 3) {
  const A = splitForDiff(textA), B = splitForDiff(textB);
  const key = (L, i) => L.lines[i] + (L.noEol && i === L.lines.length - 1 ? "\u0000" : "");   // a missing last newline is a change
  const ka = A.lines.map((_, i) => key(A, i)), kb = B.lines.map((_, i) => key(B, i));
  const ops = diffOps(ka, kb);
  if (!ops) return null;
  const changed = ops.map((o, i) => (o[0] !== " " ? i : -1)).filter((i) => i >= 0);
  if (!changed.length) return "";
  const hunks = [];
  let start = Math.max(0, changed[0] - context), end = Math.min(ops.length, changed[0] + context + 1);
  for (const c of changed.slice(1)) {
    if (c - context <= end) end = Math.min(ops.length, c + context + 1);
    else { hunks.push([start, end]); start = Math.max(0, c - context); end = Math.min(ops.length, c + context + 1); }
  }
  hunks.push([start, end]);
  const range = (first, len) => (len === 1 ? `${first}` : `${len === 0 ? first - 1 : first},${len}`);
  const out = [`--- ${nameA}`, `+++ ${nameB}`];
  for (const [h0, h1] of hunks) {
    const part = ops.slice(h0, h1);
    const la = part.filter((o) => o[0] !== "+").length, lb = part.filter((o) => o[0] !== "-").length;
    const fa = (part.find((o) => o[0] !== "+")?.[1] ?? part[0][1]) + 1, fb = (part.find((o) => o[0] !== "-")?.[2] ?? part[0][2]) + 1;
    out.push(`@@ -${range(la ? fa : part[0][1] + 1, la)} +${range(lb ? fb : part[0][2] + 1, lb)} @@`);
    for (const [t, i, j] of part) {
      const L = t === "+" ? B : A, n = t === "+" ? j : i;
      out.push(`${t}${L.lines[n]}`);
      if (L.noEol && n === L.lines.length - 1) out.push("\\ No newline at end of file");
    }
  }
  return out.join("\n") + "\n";
}
// the diff of two real files: git when it's there, the same diff made here when it isn't
function diffPaths(a, b, { useGit = true } = {}) {
  const viaNode = () => {
    const ta = readFileSync(a, "utf8"), tb = readFileSync(b, "utf8");
    const d = fileDiff(ta, tb, `a/${a.replace(/\\/g, "/")}`, `b/${b.replace(/\\/g, "/")}`);
    return d === null ? { engine: "node", error: "the files are too different to diff in one go; compare smaller line ranges with read_file" } : { engine: "node", text: d };
  };
  if (!useGit) return Promise.resolve(viaNode());
  return new Promise((resolve) => {
    execFile("git", ["-c", "core.quotepath=off", "diff", "--no-index", "--no-color", "--no-ext-diff", "--ignore-cr-at-eol", "--unified=3", "--", a, b],
      { cwd: os.tmpdir(), windowsHide: true, maxBuffer: 64 * 1048576, timeout: 30000, env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_PAGER: "cat" } },
      (err, stdout) => {
        if (!err) return resolve({ engine: "git", text: "" });                                  // exit 0: no differences
        if (err.code === 1 && typeof stdout === "string") {                                       // exit 1: here are the differences
          const t = stdout.replace(/\r(?=\n)/g, "");
          if (!/^@@ /m.test(t)) return resolve({ engine: "git", text: "" });                     // only line endings differed
          const body = t.slice(Math.max(0, t.indexOf("\n--- ") + 1));                             // git's own header lines first
          return resolve({ engine: "git", text: /^--- /.test(body) ? body : t });
        }
        try { resolve(viaNode()); } catch (e) { resolve({ engine: "node", error: e.message }); }
      });
  });
}
function capDiff(text, cap = DIFF_CAP) {
  if (text.length <= cap) return text;
  const lines = text.split("\n"), head = [], tailL = [];
  let n = 0, i = 0;
  for (; i < lines.length && n + lines[i].length + 1 <= cap * 0.6; i++) { head.push(lines[i]); n += lines[i].length + 1; }
  let j = lines.length - 1, m = 0;
  for (; j > i && m + lines[j].length + 1 <= cap * 0.35; j--) { tailL.unshift(lines[j]); m += lines[j].length + 1; }
  const hidden = lines.slice(i, j + 1), hh = hidden.filter((l) => l.startsWith("@@ "));
  const shown = hh.slice(0, 30).join("  "), more = hh.length > 30 ? ` (+${hh.length - 30} more)` : "";
  return `${head.join("\n")}\n… [diff truncated: ${hidden.length} lines (${text.length - n - m} characters) not shown${hh.length ? `; hunks not shown: ${shown}${more}` : ", inside one hunk"}. Read those line ranges with read_file if you need them.] …\n${tailL.join("\n")}`;
}
async function toolDiff(args, ctx) {
  if (!String(args.path_a || "").trim() || !String(args.path_b || "").trim()) return { content: "Error: give both path_a and path_b.", usageError: true };
  const a = fence(args.path_a, { allowDesk: ctx.allowDesk }), b = fence(args.path_b, { allowDesk: ctx.allowDesk });
  const info = [];
  for (const p of [a, b]) {
    if (!existsSync(p)) return { content: `Error: ${rel(p)} does not exist.` };
    const st = statSync(p);
    if (st.isDirectory()) return { content: `Error: ${rel(p)} is a folder; diff_files compares two files.` };
    if (st.size > 5 * 1048576) return { content: `Error: ${rel(p)} is ${fmtSize(st.size)}, too big to diff.` };
    const buf = readFileSync(p);
    if (isBinary(buf)) return { content: `Error: ${rel(p)} is not a text file.` };
    const t = buf.toString("utf8");
    info.push({ lines: splitForDiff(t).lines.length, crlf: t.includes("\r\n") });
  }
  const r = await diffPaths(a, b, { useGit: ctx.diffGit !== false });
  const names = `${rel(a)} (${info[0].lines} lines${info[0].crlf ? ", CRLF" : ""}) → ${rel(b)} (${info[1].lines} lines${info[1].crlf ? ", CRLF" : ""})`;
  if (r.error) return { content: `Error: ${r.error}`, label: `⚠️ diff_files ${rel(a)} ↔ ${rel(b)}: ${r.error.slice(0, 80)}` };
  if (!r.text) return { content: `diff_files ${names}: the files are identical${info[0].crlf !== info[1].crlf ? " apart from line endings" : ""}.`, label: `🔀 Diffed ${rel(a)} ↔ ${rel(b)}: identical` };
  const ls = r.text.split("\n"), plus = ls.filter((l) => l.startsWith("+") && !l.startsWith("+++")).length, minus = ls.filter((l) => l.startsWith("-") && !l.startsWith("---")).length;
  const hunks = ls.filter((l) => l.startsWith("@@ ")).length;
  return {
    content: `diff_files ${names}: ${hunks} hunk${hunks === 1 ? "" : "s"}, +${plus} −${minus} lines (${r.engine === "git" ? "git diff --no-index" : "Workshop diff"}, 3 lines of context; each @@ -a,b +c,d @@ gives the line numbers in A and B)\n${capDiff(r.text)}`,
    label: `🔀 Diffed ${rel(a)} ↔ ${rel(b)}: ${hunks} hunks, +${plus} −${minus}`,
  };
}

// ---- run_suite: a whole suite in one call, only the failures shown (Nov 19) ----
const SUITE_FILE_TIMEOUT = 120000, SUITE_CAP = 8000;
function runNodeFile(abs, flags, ctx, timeoutMs = 60000, extraArgs = []) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [...flags, abs, ...extraArgs], { cwd: existsSync(DEMO) ? DEMO : os.tmpdir(), windowsHide: true, env: { ...process.env, NODE_OPTIONS: "" } });
    let out = "", killed = false;
    const add = (d) => { out += d; if (out.length > 400000) out = out.slice(-200000); };
    child.stdout.on("data", add); child.stderr.on("data", add);
    const kill = () => { killed = true; if (IS_WIN) execFile("taskkill", ["/PID", String(child.pid), "/T", "/F"], () => {}); else child.kill("SIGKILL"); };
    const timer = setTimeout(kill, timeoutMs);
    const onAbort = () => kill(); ctx.signal?.addEventListener("abort", onAbort, { once: true });
    child.on("close", (code) => { clearTimeout(timer); ctx.signal?.removeEventListener("abort", onAbort); resolve({ code, out, killed }); });
    child.on("error", (e) => { clearTimeout(timer); resolve({ code: -1, out: e.message, killed }); });
  });
}
// counts from one test file's output: PASS/FAIL lines, or its own "N passed, M failed" line
function suiteCounts(out) {
  const pass = (out.match(/^PASS\b/gm) || []).length, fail = (out.match(/^FAIL\b/gm) || []).length;
  const sums = [...out.matchAll(/(\d+)\s+pass(?:ed)?,\s*(\d+)\s+fail(?:ed)?/gi)], s = sums[sums.length - 1];
  if (s) return { pass: Number(s[1]), fail: Number(s[2]) };
  return pass + fail ? { pass, fail } : null;
}
function failingPart(out, cap) {
  const fails = out.split(/\r?\n/).filter((l) => /^FAIL\b|Error|ERR_|Assertion|at .*:\d+:\d+/.test(l)).slice(0, 40).join("\n");
  const rest = Math.max(400, cap - fails.length - 40);
  return `${fails ? cut(fails, Math.floor(cap * 0.5)) + "\n--- end of output ---\n" : ""}${tail(out, rest)}`;
}
// list (self-test only): () => ({ files: [absolute paths], houseCheck: absolute path or null })
async function toolSuite(args, ctx, run = runNodeFile, list = null) {
  const target = String(args.target || "program").trim().toLowerCase();
  // Multi-Project Workspaces (Dec 7, 2026): run_suite runs the Demo's own suites, so a project never starts them
  if (!activeProject().isHouse) return { content: "Error: run_suite runs the Demo's own test suites; in this project use run_test on one test file.", usageError: true, label: "⚠️ run_suite refused: not in this project" };
  if (!["program", "workshop"].includes(target)) return { content: `Error: run_suite target is "program" (every Program\\tests\\*.mjs plus Program\\house_check.mjs) or "workshop" (the Workshop Lead's self-test).`, usageError: true };
  const changedHere = ctx.changed?.size > 0;
  if (!sandboxOf(ctx) && changedHere && !list) return { content: `Error: files were changed in this task and the test sandbox is ${sandboxNote}, so suites won't run the changed code here. ${WHO_CAP} can run them by hand.` };
  const jobs = [];
  if (target === "program") {
    const L = list ? list() : { files: readdirSync(W.join(PROGRAM, "tests")).filter((f) => /\.mjs$/i.test(f)).sort().map((f) => W.join(PROGRAM, "tests", f)), houseCheck: W.join(PROGRAM, "house_check.mjs") };
    for (const f of L.files) jobs.push({ name: f.split(/[\\/]/).pop(), abs: f, flags: childFlags(ctx) || [] });
    const hc = L.houseCheck;
    if (hc && ctx.changed?.has(hc.toLowerCase())) jobs.push({ name: "house_check.mjs", skip: `changed in this task; ${WHO} looks at it first` });
    else if (hc) jobs.push({ name: "house_check.mjs", abs: hc, flags: [], houseCheck: true });   // reads the Program through Git; imports only Node's own modules
  } else jobs.push({ name: "workshop_lead.mjs --self-test", abs: W.join(WORKSHOP, "workshop_lead.mjs"), flags: childFlags(ctx) || [], args: ["--self-test"] });   // its own checks start git and node
  const rows = [];
  for (let i = 0; i < jobs.length; i++) {
    const j = jobs[i];
    if (ctx.signal?.aborted) break;
    if (j.skip) { rows.push({ ...j, ok: true, skipped: true }); continue; }
    ctx.emit?.({ type: "status", text: `run_suite ${target}: ${j.name} (${i + 1} of ${jobs.length})…` });
    const r = await run(j.abs, j.flags, ctx, ctx.suiteTimeout || SUITE_FILE_TIMEOUT, j.args || []);
    const c = suiteCounts(r.out);
    const ok = !r.killed && r.code === 0 && !(c && c.fail);
    rows.push({ ...j, ok, counts: c, code: r.code, killed: r.killed, out: r.out, denied: /ERR_ACCESS_DENIED/.test(r.out) });
  }
  const ran = rows.filter((r) => !r.skipped), bad = ran.filter((r) => !r.ok);
  const ap = ran.reduce((n, r) => n + (r.counts?.pass || 0), 0), af = ran.reduce((n, r) => n + (r.counts?.fail || 0), 0);
  const head = `run_suite("${target}"): ${ran.length - bad.length}/${ran.length} suites passed${bad.length ? `, ${bad.length} failed` : ""}${ap + af ? ` · assertions: ${ap} passed, ${af} failed` : ""}${rows.length < jobs.length ? " · stopped early" : ""}`;
  const line = rows.map((r) => `${r.name.replace(/-tests\.mjs$|\.mjs$/, "")} ${r.skipped ? "skipped" : r.counts ? `${r.counts.pass}/${r.counts.pass + r.counts.fail}` : r.ok ? "ok" : `exit ${r.code}`}${r.skipped ? "" : r.ok ? " ✓" : " ✗"}`).join(" · ");
  const hcRow = rows.find((r) => r.houseCheck && !r.skipped);
  const hcLine = hcRow ? `\nhouse_check.mjs says: ${cut(hcRow.out.trim().split(/\r?\n/).filter(Boolean).pop() || `(exit ${hcRow.code})`, 300)}` : "";
  let fails = "";
  if (bad.length) {
    const per = Math.max(600, Math.floor((SUITE_CAP - 200) / bad.length));
    fails = "\n\nFailing output only (passing suites are left out):" + bad.map((r) => `\n--- ${r.name}: ${r.killed ? `stopped after ${(ctx.suiteTimeout || SUITE_FILE_TIMEOUT) / 1000} s` : `exit ${r.code}`}${r.counts ? `, ${r.counts.fail} failed of ${r.counts.pass + r.counts.fail}` : ""}${r.denied ? " (the sandbox refused an access)" : ""} ---\n${failingPart(r.out, per)}`).join("");
    fails = cut(fails, SUITE_CAP);
  }
  const ok = bad.length === 0 && rows.length === jobs.length;
  const summary = `${ran.length - bad.length}/${ran.length} suites${ap + af ? `, ${ap}/${ap + af} assertions` : ""}`;
  return {
    content: `${head}\n${line}${hcLine}${fails}`,
    label: `🧪 run_suite ${target}: ${summary}${ok ? "" : " — failures"}`, ok,
    test: { name: `run_suite ${target}`, ok, summary, out: cut(fails, 6000), sandboxed: !!sandboxOf(ctx) },
  };
}

async function runTool(name, args, ctx) {
  const build = ctx.mode === "build";
  try {
    switch (name) {
      case "recall_workshop": {
        const q = String(args.query || "").trim();
        if (!q) return { content: "Error: give a query." };
        const out = await recallShelf(q, ctx.compact ? 2 : 5), cards = cardsIn(out);   // Compact Mode: 2 cards, 2,400 characters
        return { content: cut(out, ctx.compact ? 2400 : 16000), label: `📚 Recalled ${cards.length} cards from Workshop Shelf ("${q.slice(0, 60)}")`, cards };
      }
      case "list_dir": return toolList(args, ctx);
      case "read_file": return toolRead(args, ctx);
      case "search_code": return await toolSearch(args, ctx);
      case "run_test": return await toolTest(args, ctx);
      case "diff_files": return await toolDiff(args, ctx);
      case "run_suite": return await toolSuite(args, ctx);
      case "edit_file": if (!build) return { content: "Error: this task is in Inspect & Plan (read-only) mode. Describe the edit in your report instead.", label: "🔒 Edit refused (read-only mode)" }; return await toolEdit(args, ctx);
      case "write_file": if (!build) return { content: "Error: this task is in Inspect & Plan (read-only) mode. Describe the file in your report instead.", label: "🔒 Write refused (read-only mode)" }; return await toolWrite(args, ctx);
      default: return { content: `Error: there is no tool called ${name}.` };
    }
  } catch (e) {
    const where = String(args.path || args.path_a || args.folder || args.command_or_test_file || "").slice(0, 160);
    if (e instanceof FenceError) return { content: `Blocked by the Workshop fence: ${e.message} Don't look for another way in; note it in your report if it matters.`, label: `🚫 Blocked ${name}${where ? ` ${where}` : ""}: ${e.message}`, blocked: true };
    return { content: `Error: ${e.message}` };
  }
}

export { DIFF_CAP, SUITE_CAP, capDiff, diffPaths, fileDiff, runNodeFile, runTool, splitForDiff, toolSuite };
