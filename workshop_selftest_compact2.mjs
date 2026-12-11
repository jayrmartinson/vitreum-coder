// workshop_selftest_compact2.mjs — 11. the self-test: Compact Mode's auto guards (Dec 8, 2026): the Already Read ledger, the
// plain-word search tip, the Shelf recall cap and the forced report's raw tool calls (workshop_compact.mjs). Run from workshop_selftest_compact.mjs, which passes the runs and helpers it shares.
import { copyFileSync, mkdirSync, realpathSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { runTool } from "./workshop_tools_more.mjs";
import { FOLD_PROMPT, assemble, estimatePrompt, pruneBatch } from "./workshop_window.mjs";
import { COMPACT, CompactLoopGuard, CompactNotes, FINAL_RETRY, LEDGER_HEAD, NOTES_HEAD, NOTE_NUDGE, NO_REPORT, RECALL_STOP, RECALL_TIP, ReadLedger, SEARCH_TIP, guardRead, trackReadOrEdit, afterTool, looksLikeRawToolCall, mergeRanges, stripToolCallBlocks } from "./workshop_compact.mjs";
import { REPORT, fileOut, lastThread, mockWorld, runMock } from "./workshop_selftest_mock.mjs";
import { activeProject, createProject, listProjects, setProjectsDir, switchProject } from "./workshop_projects.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
// the real reads and searches run in a throwaway project: a copy of two Workshop files in the computer's temp folder (one
// fixed folder, reused run after run), so the fence allows them on any install, the Demo's or a fresh public one
function scratchProject() {
  const base = path.join(realpathSync.native(os.tmpdir()), "vitreum-compact-selftest"), work = path.join(base, "work"), meta = path.join(base, "meta");
  mkdirSync(work, { recursive: true }); mkdirSync(meta, { recursive: true });
  for (const f of ["workshop_window.mjs", "workshop_compact.mjs"]) copyFileSync(path.join(HERE, f), path.join(work, f));
  const before = setProjectsDir(meta);
  try { const p = listProjects().find((x) => x.ok && String(x.root).toLowerCase() === work.toLowerCase()) || createProject({ name: "Compact Reads", root: work }); return { work, meta, id: p.id }; }
  finally { setProjectsDir(before); }
}
function enterProject(sp) {                                                         // that project active until leave() is called
  const before = setProjectsDir(sp.meta), was = activeProject().id;
  switchProject(sp.id);
  return () => { switchProject(was); setProjectsDir(before); };
}
async function inProject(sp, fn) { const leave = enterProject(sp); try { return await fn(); } finally { leave(); } }

async function compactGuardTests(check, { user, msgs, big, sp, mockRead, w4, w5, validOrder }) {
  // ---- the auto guards (Dec 8, 2026): the Already Read ledger, and the plain-word tip after 2 searches with no match ----
  const L = new ReadLedger();
  L.read("Program\\rooms.json", 795, 850); L.read("Program/home.mjs", 830, 850); L.read("program/ROOMS.json", 840, 925); L.read("Program/rooms.json", 1, 40); L.read("Program/rooms.json", 41, 60);
  check("ledger: several slices per file, merged and sorted, one line per file (any case, / or \\), the most recent file last",
    L.formatBlock() === `${LEDGER_HEAD}\n- Program/home.mjs (lines 830-850)\n- Program/rooms.json (lines 1-60, 795-925)` && mergeRanges([[5, 9], [1, 3], [4, 4], [20, 30]]).join("|") === "1,9|20,30", L.formatBlock());
  L.edited("PROGRAM/home.mjs"); const edNo = L.formatBlock(); L.read("Program/home.mjs", 1, 40); const edRe = L.formatBlock();
  L.edited("Program/home.mjs"); L.edited("Program/new.mjs");
  check("ledger: an edited file says so, a read after the edit shows apart (\"edited, re-read 1-40\"), and a second edit makes that read old too",
    edNo.endsWith("- Program/home.mjs (lines 830-850; edited, not re-read since)") && edRe.endsWith("- Program/home.mjs (lines 830-850; edited, re-read 1-40)")
      && L.formatBlock().includes("- Program/home.mjs (lines 1-40, 830-850; edited, not re-read since)") && L.formatBlock().endsWith("- Program/new.mjs (edited, not re-read since)"), L.formatBlock());
  const L2 = new ReadLedger();
  for (let i = 1; i <= 20; i++) L2.read(`Program/some/deeper/folder/file_number_${i}.mjs`, i, i + 30);
  const b2 = L2.formatBlock(), kept2 = b2.split("\n").filter((l) => l.startsWith("- "));
  check(`ledger: at most 12 files and about 600 characters (${b2.length}); the newest kept, and how many earlier ones were left out`,
    kept2.length <= 12 && b2.length <= 620 && b2.includes("file_number_20.mjs") && !b2.includes("file_number_1.mjs") && new RegExp(`\\(\\+${20 - kept2.length} earlier files left out\\)$`).test(b2), b2);
  const lctx = { compact: true, notes: new CompactNotes(), userMsg: user, seen: new Set(), toolChars: 0 }, lplain = { ...lctx, notes: null };
  lctx.notes.ledger.read("Program/f0.mjs", 1, 80);
  const lmsgs = msgs.map((m) => ({ ...m, pruned: false, content: m.role === "tool" ? fileOut("Program/f.mjs", 1, 3000) : m.content }));
  const lWith = estimatePrompt(lctx, assemble(lmsgs, lctx)), lWithout = estimatePrompt(lplain, assemble(lmsgs, lplain));
  pruneBatch(lmsgs, lctx, 0, true);
  const lAfter = assemble(lmsgs, lctx);
  check("ledger: in the pinned block (alone when there are no notes), counted in the estimate, never stored, and still there after every read is pruned",
    lWith > lWithout && lAfter.filter((m) => String(m.content).includes(LEDGER_HEAD)).length === 1 && lAfter.some((m) => String(m.content).includes("- Program/f0.mjs (lines 1-80)"))
      && !lAfter.some((m) => String(m.content).includes(NOTES_HEAD)) && lmsgs.every((m) => !String(m.content).includes(LEDGER_HEAD)) && lmsgs.filter((m) => m.role === "tool").every((m) => m.pruned), `${lWith} vs ${lWithout}`);
  const both = new CompactNotes(); both.save("rooms.json", "line 812 sets spawn: true"); both.ledger.read("Program/rooms.json", 795, 925);
  check("ledger: with notes, the block is the Verified Notes, then Already Read", both.formatBlock() === `${NOTES_HEAD}\n- rooms.json: line 812 sets spawn: true\n\n${LEDGER_HEAD}\n- Program/rooms.json (lines 795-925)`, both.formatBlock());
  const ectx = { compact: true, allowDesk: false, mode: "build", notes: new CompactNotes(), compactGuard: new CompactLoopGuard() };
  const leaveE = enterProject(sp);                                                   // the ledger names files as the active project's fence sees them
  afterTool(ectx, "read_file", { path: big, start_line: 1, end_line: 80 }, { content: "File: x (lines 1-37 of 363)\n1| a" }, "r1");
  afterTool(ectx, "edit_file", { path: big }, { ok: true }, "e1");
  afterTool(ectx, "read_file", { path: big, start_line: 1, end_line: 20 }, { content: "File: x (lines 1-20 of 363)\n1| a" }, "r2");
  leaveE();
  check("ledger (through the run's hook): the lines read_file returned, then the edit, then the read after it", ectx.notes.formatBlock().endsWith("workshop_window.mjs (lines 1-37; edited, re-read 1-20)"), ectx.notes.formatBlock());
  const zg = new CompactLoopGuard(), zs = [zg.noteSearch(0), zg.noteSearch(0), zg.noteSearch(0), zg.noteSearch(2), zg.noteSearch(0)];
  zg.noteToolResult("read_file", 0); const zAfterRead = zg.noteSearch(0);
  check("search tip: from the 2nd search in a row with 0 matches; a search that matches, or another tool, starts the count again",
    zs.join("|") === `|${SEARCH_TIP}|${SEARCH_TIP}||` && zAfterRead === "", JSON.stringify(zs));
  const sctx = { compact: true, allowDesk: false, mode: "inspect", notes: new CompactNotes(), compactGuard: new CompactLoopGuard() }, run = (name, out) => (afterTool(sctx, name, {}, out, "x"), out.nudge || "");
  const sq = [run("read_file", { content: "" }), run("search_code", { content: "", matches: 0 }), run("read_file", { content: "" }), run("search_code", { content: "", matches: 0 }), run("search_code", { content: "", matches: 0 }), run("search_code", { content: "", matches: 4 }), run("search_code", { content: "", matches: 0 }), run("list_dir", { content: "" }), run("search_code", { content: "", matches: 0 })];
  check("search tip: one tip at most on a 0-match result (the plain-word tip, never the save_note tip too); a search with matches still counts toward the save_note tip",
    sq.join("|") === `|||${""}|${SEARCH_TIP}|${NOTE_NUDGE}|||` && sctx.compactGuard.readsSinceNote === 0, JSON.stringify(sq));
  const zeroPat = ["zq", "x", "9vk"].join("_"), ztx = { allowDesk: false, mode: "inspect" };
  const [z0, z1] = await inProject(sp, async () => [await runTool("search_code", { pattern: zeroPat, folder: sp.work }, ztx), await runTool("search_code", { pattern: "class ReadLedger", folder: sp.work }, ztx)]);
  check("search tip: search_code itself reports its count (matches: 0 / 1 or more), not a guess from the text", z0.matches === 0 && /: 0 matches\.$/.test(String(z0.content).split("\n")[0]) && z1.matches >= 1, `${z0.matches} / ${z1.matches}`);
  const plan8 = [null, ["read_file", { path: "Program/zz_mock.mjs", start_line: 1, end_line: 40 }], ["search_code", { pattern: "spawn\\(true" }], ["search_code", { pattern: "qwen|brain" }]];
  const w8 = mockWorld({ nCtx: 16384, script: (n) => (plan8[n] ? { calls: [plan8[n]] } : {}),
    tool: (name, a) => (name === "search_code" ? { content: `Searched 9 files under Program for the pattern "${a.pattern}": 0 matches.`, matches: 0 } : mockRead(name, a)) });
  await runMock(w8, { task: "find spawn", mode: "inspect" });
  const t8 = lastThread(w8), last8 = (i) => w8.log.main[i].messages.filter((m) => m.role === "tool").at(-1);
  check("auto guards in a mock run: the 2nd empty search gets the plain-word tip as its own tool reply (once, inside the cap); the ledger is shown from the next request on and never stored",
    last8(3).content.endsWith(SEARCH_TIP) && last8(3).content.split("[Compact tip").length === 2 && last8(3).content.length <= COMPACT.toolCap && !last8(2).content.includes("[Compact tip")
      && w8.log.main.slice(1).every((r) => r.messages.some((m) => String(m.content).includes(`${LEDGER_HEAD}\n- Program/zz_mock.mjs (lines 1-40)`))) && !JSON.stringify(t8.messages).includes(LEDGER_HEAD) && w8.log.main.every((r) => validOrder(r.messages)), last8(3).content);
  check("auto guards: a run over 24k has no compact tips", !w4.log.main.concat(w5.log.main).some((r) => r.messages.some((m) => /\[Compact tip/.test(String(m.content)))), "");

  // ---- full-size runs (Dec 10, 2026): the same ledger and repeat-read guard, with none of the compact caps ----
  {
    const aMsgs = [{ role: "user", content: "first" }, { role: "user", content: "second" }];
    const lnFull = new CompactNotes(); lnFull.ledger.read("Program\\a.mjs", 1, 10);
    check("non-compact assemble: the [Already Read] block rides along when the ledger has entries, and is left out when it is empty",
      assemble(aMsgs, { compact: false, notes: lnFull }).some((m) => String(m.content).includes(LEDGER_HEAD))
        && !assemble(aMsgs, { compact: false, notes: new CompactNotes() }).some((m) => String(m.content).includes(LEDGER_HEAD)), "");
    await inProject(sp, () => {
      const fctx = { compactGuard: new CompactLoopGuard({ readLines: Infinity, readMaxLines: Infinity }), notes: new CompactNotes(), allowDesk: false };
      const fArgs = { path: "workshop_compact.mjs", start_line: 1, end_line: 80 };
      const fOut = { content: "File: workshop_compact.mjs (lines 1-80 of 900)\n1| // a stand-in read for the guard tests\n" };
      trackReadOrEdit(fctx, "read_file", fArgs, fOut, "f1");
      check("full-size guard: a repeat or overlapping live read is skipped, and re-reads are allowed once that tool message is pruned",
        guardRead(fctx, { path: "workshop_compact.mjs", start_line: 40, end_line: 60 }, [{ role: "tool", tool_call_id: "f1", content: fOut.content }]) !== null
          && guardRead(fctx, fArgs, [{ role: "tool", tool_call_id: "f1", content: fOut.content, pruned: true }]) === null, "");
      trackReadOrEdit(fctx, "edit_file", { path: "workshop_compact.mjs" }, { ok: true }, "f2");
      check("full-size guard: a successful edit_file lets the file be read again", guardRead(fctx, fArgs, []) === null, "");
      trackReadOrEdit(fctx, "read_file", fArgs, fOut, "f3");
      check("full-size guard: a whole-file read (no end_line) is not skipped after only lines 1-80 of a 900-line file were read",
        guardRead(fctx, { path: "workshop_compact.mjs", start_line: 1 }, [{ role: "tool", tool_call_id: "f3", content: fOut.content }]) === null, "");
    });
  }

  // ---- the Shelf recall cap (Dec 8, 2026): 3 recall_workshop calls that ran, a tip on the 2nd, the rest redirected ----
  const recalls = (nCtx) => mockWorld({ nCtx, script: (n) => (n <= 5 ? { calls: [["recall_workshop", { query: `topic ${n}` }]] } : {}) });
  const w9 = recalls(16384); await runMock(w9, { task: "history", mode: "inspect" });
  const st9 = lastThread(w9).turns[0].steps.map((s) => s.label), last9 = (i) => w9.log.main[i].messages.filter((m) => m.role === "tool").at(-1);
  check("recall cap: 3 recall_workshop calls run (the pre-flight recall not counted), the 2nd carries the move-on tip, the 4th and 5th get the redirect",
    w9.log.toolRuns.filter((r) => r.name === "recall_workshop").length === 3 && last9(2).content.endsWith(RECALL_TIP) && !last9(1).content.includes("[Compact tip") && !last9(3).content.includes("[Compact tip")
      && last9(4).content === RECALL_STOP && last9(5).content === RECALL_STOP && st9.filter((l) => l === "Skipped recall_workshop (compact limit 3/3)").length === 2
      && RECALL_STOP === "Skipped: recall_workshop limit reached in compact mode (3/3 used). Move on to inspecting the code directly with search_code and read_file." && !/Demo|A:\\/.test(RECALL_STOP + RECALL_TIP), st9.join(" | "));
  const w10 = recalls(32768); await runMock(w10, { task: "history", mode: "inspect" });
  check("recall cap: a run over 24k runs every recall_workshop call, with no tip", w10.log.toolRuns.filter((r) => r.name === "recall_workshop").length === 5 && !w10.log.main.some((r) => r.messages.some((m) => /\[Compact tip|recall_workshop limit/.test(String(m.content)))), "");

  // ---- raw <tool_call> on the forced report (Dec 8, 2026) ----
  const RAW = "<tool_call>\n<function=read_file>\n<parameter=path>\nProgram/a.mjs\n</parameter>\n</function>\n</tool_call>";
  check("raw tool call: Qwen's <tool_call> output (XML or JSON, a few words around it, or the bare closing tag) is spotted",
    looksLikeRawToolCall(RAW) && looksLikeRawToolCall('<tool_call>{"name":"read_file","arguments":{"path":"x"}}</tool_call>') && looksLikeRawToolCall(`Let me check one more file.\n${RAW}`) && looksLikeRawToolCall("</tool_call>"), "");
  const quoted = `${REPORT}\nThe model wrote \`<tool_call>\` tags last time; read_file and search_code were used.`, fenced = "```xml\n" + RAW + "\n```";
  check("raw tool call: a real report that names tools, quotes a tag in backticks or shows one in a code fence is not mistaken for one",
    !looksLikeRawToolCall(REPORT) && !looksLikeRawToolCall(quoted) && !looksLikeRawToolCall(fenced) && !looksLikeRawToolCall("I used read_file and search_code."), "");
  check("raw tool call: a stray tag block next to prose is cut; quoted and fenced tags stay",
    stripToolCallBlocks(`${REPORT}\n${RAW}`) === REPORT && stripToolCallBlocks(quoted) === quoted && stripToolCallBlocks(fenced) === fenced, stripToolCallBlocks(`${REPORT}\n${RAW}`).slice(-80));
  // a made-up Coder whose forced report (tools withdrawn) is raw tool calls for its first `rawTimes` answers
  const forcedWorld = (nCtx, replies) => {
    const w = mockWorld({ nCtx }), base = w.io.chat, forced = [];
    w.io.chat = async (m, tools, ctx, opts) => {
      if (tools || m[0].content === FOLD_PROMPT) return base(m, tools, ctx, opts);
      forced.push(m); const text = replies[forced.length - 1];
      return text === undefined ? base(m, tools, ctx, opts) : { text, reasoning: "", toolCalls: [], usage: { prompt: 100 }, cutOff: false };
    };
    return { w, forced };
  };
  const bigTask = (n) => "Check everything. ".repeat(n);
  const f1 = forcedWorld(8192, [RAW]); await runMock(f1.w, { task: bigTask(1100), mode: "inspect" });
  const t1 = lastThread(f1.w).turns[0], s1 = t1.steps.map((s) => s.label);
  check("forced report: raw tool calls get one retry, still without tools and inside the budget, with the plain-words instruction; the clean report is saved",
    f1.forced.length === 2 && t1.report === REPORT && f1.forced[1].at(-1).content.endsWith(FINAL_RETRY) && f1.forced[1].at(-1).role === "user" && f1.forced[1].length === f1.forced[0].length
      && s1.some((l) => /^Final report came back as tool calls with tools closed; asked once more/.test(l)) && !lastThread(f1.w).messages.some((m) => String(m.content).includes(FINAL_RETRY)), s1.slice(-3).join(" | "));
  const f2 = forcedWorld(8192, [RAW, `Sure.\n${RAW}`]); await runMock(f2.w, { task: bigTask(1100), mode: "inspect" });
  const t2 = lastThread(f2.w).turns[0];
  check("forced report: tool calls twice: one retry only, then an honest short report (no raw tags saved)",
    f2.forced.length === 2 && t2.report === NO_REPORT && !/<tool_call>/.test(t2.report) && t2.steps.some((s) => /^The second try was tool calls again/.test(s.label)), t2.report.slice(0, 80));
  const f3 = forcedWorld(8192, [`${REPORT}\n${RAW}`]); await runMock(f3.w, { task: bigTask(1100), mode: "inspect" });
  check("forced report: a full report with a stray tag block is kept without the block, with no retry", f3.forced.length === 1 && lastThread(f3.w).turns[0].report === REPORT, lastThread(f3.w).turns[0].report.slice(-80));
  const f4 = forcedWorld(32768, [RAW]); await runMock(f4.w, { task: bigTask(4500), mode: "inspect" });
  check("forced report over 24k: unchanged (no retry; the reply is saved as it came)", f4.forced.length === 1 && lastThread(f4.w).turns[0].report === RAW, String(f4.forced.length));
}

export { compactGuardTests, enterProject, inProject, scratchProject };
