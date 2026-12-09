// workshop_selftest_lead.mjs — 11. the self-test, part 3: the Coder's window (caps, repeats, pruning, the Desk, read_turn)
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import os from "node:os";
import { spawnSync } from "node:child_process";
import { DESK_MAX_TOKENS, FORCE_AT, IS_WIN, KEEP_TOOL_RESULTS, KEEP_TOOL_RESULTS_MIN, MAX_TOKENS, OUT_CAP, PRUNE_AT, READ_MAX_LINES } from "./workshop_consts.mjs";
import { estTokens, headTail } from "./workshop_helpers.mjs";
import { BUILD_TOOLS, READ_TOOLS, planEdit, testFlagsFor, withChild } from "./workshop_tools.mjs";
import { DIFF_CAP, SUITE_CAP, capDiff, diffPaths, fileDiff, runNodeFile, runTool, splitForDiff, toolSuite } from "./workshop_tools_more.mjs";
import { usageOf } from "./workshop_coder.mjs";
import { RECALL_MARK, REPEAT_MSG, TRACKED, callKey, deskText, estimatePrompt, pctOf, promptBudgetOf, pruneBatch, summaryPath, systemPrompt } from "./workshop_window.mjs";
import { leadTests2 } from "./workshop_selftest_lead2.mjs";
import { REPORT, fileOut, lastThread, mockWorld, runMock } from "./workshop_selftest_mock.mjs";

async function leadTests(check) {
  // 1. caps: 24 tool rounds in Build, 16 in Inspect, then the report without tools
  for (const [mode, n] of [["build", 24], ["inspect", 16]]) {
    const w = mockWorld({ script: (k) => ({ calls: [["read_file", { path: "Program/home.mjs", start_line: k * 10 }]] }) });
    await runMock(w, { task: `cap test ${mode}`, mode });
    const t = lastThread(w).turns[0], last = w.log.main[w.log.main.length - 1];
    check(`${mode}: stops at ${n} tool rounds`, t.rounds === n && w.log.toolRuns.length === n && t.status === "done", `${t.rounds} rounds, ${w.log.toolRuns.length} runs, ${t.status}`);
    check(`${mode}: the last request has no tools and asks for the report`, !last.tools && /used all \d+ tool rounds/.test(last.messages[last.messages.length - 1].content), JSON.stringify(last.messages.at(-1)).slice(0, 200));
    check(`${mode}: wrap-up reminder at 2 rounds left`, w.log.main.some((r) => /Wrap-up: 2 tool rounds left/.test(String(r.messages.at(-1).content))), "no reminder");
  }

  // 2. duplicate-call breaker
  {
    const steps = [
      [["read_file", { path: "Program/home.mjs" }]],
      [["read_file", { path: "D:\\Demo\\Program\\home.mjs", start_line: 1, end_line: 250 }]],
      [["run_test", { command_or_test_file: "node D:\\Demo\\Program\\tests\\request-tests.mjs" }]],
      [["run_test", { command_or_test_file: "node  d:\\demo\\program\\tests\\request-tests.mjs" }]],
      [["edit_file", { path: "Program/home.mjs", old_text: "a", new_text: "b" }]],
      [["read_file", { path: "Program/home.mjs" }]],
    ];
    const w = mockWorld({ script: (k) => (k <= steps.length ? { calls: steps[k - 1] } : {}), tool: (name) => (name === "edit_file" ? { content: "Edited.", ok: true } : { content: `made-up ${name} output` }) });
    await runMock(w, { task: "breaker test" });
    const names = w.log.toolRuns.map((r) => r.name).join(",");
    check("breaker: an exact repeat (same file, default lines) is skipped", names === "read_file,run_test,edit_file,read_file", names);
    const tools = lastThread(w).messages.filter((m) => m.role === "tool");
    check("breaker: the skip says exactly what to do", tools[1].content === REPEAT_MSG && tools[3].content === REPEAT_MSG, tools.map((m) => m.content).join(" | "));
    check("breaker: an edit resets it (the same read runs again)", tools[5].content === "made-up read_file output", tools[5]?.content);
  }

  // 3. Tier 1 batch prune, edit confirmations kept, a pruned read may run again, the record keeps every word
  {
    // a 20,000-token prompt budget, as this scenario was built for (Dec 8, 2026: the answer room is now a quarter of the window,
    // so that budget comes from a 26,666 window: 26,666 - 6,666; it was MAX_TOKENS + 20000 when the room was always MAX_TOKENS)
    const nCtx = 26666, B = promptBudgetOf(nCtx);
    const w = mockWorld({ nCtx,
      script: (k) => (k === 1 ? { calls: [["edit_file", { path: "Program/a.mjs", old_text: "x", new_text: "y" }]] } : k <= 13 ? { calls: [["read_file", { path: `Program/f${k}.mjs` }]] } : k === 14 ? { calls: [["read_file", { path: "Program/f2.mjs" }]] } : {}),
      tool: (name, args) => (name === "edit_file" ? { content: "Edited D:\\Demo\\Program\\a.mjs: +1 −1 lines.\n" + "d".repeat(1800), ok: true } : { content: fileOut(String(args.path), 1, 3500) }) });
    await runMock(w, { task: "prune test" });
    const t = lastThread(w), sweeps = t.turns[0].steps.filter((s) => /^Pruned \d+ older tool output/.test(s.label));
    const first = sweeps[0] ? Number(sweeps[0].label.match(/^Pruned (\d+)/)[1]) : 0;
    check("Tier 1: one sweep stubs several old outputs at once", first >= 2, sweeps.map((s) => s.label).join(" | "));
    check("Tier 1: sweeps are batched, not every round", sweeps.length <= 4, `${sweeps.length} sweeps`);
    check("Tier 1: stub names the tool, file and lines", t.messages.some((m) => m.content === "[Pruned earlier read_file Program/f2.mjs lines 1-250; re-read if needed]"), t.messages.filter((m) => m.pruned).map((m) => m.content)[0]);
    const conf = t.messages.find((m) => m.role === "tool" && m.tool === "edit_file");
    check("Tier 1: the edit confirmation is kept whole", conf && !conf.pruned && conf.content.length > 1800, conf?.content.slice(0, 80));
    const lastFour = t.messages.filter((m) => m.role === "tool").slice(-KEEP_TOOL_RESULTS);
    check("Tier 1: the last 4 tool results stay whole", sweeps.length && lastFour.length === 4 && lastFour.every((m) => !m.pruned), lastFour.map((m) => !!m.pruned).join(","));
    // the rule itself, on a made-up window: 10 results in 2 parallel rounds -> exactly the newest 4 (then 2) stay whole
    const win = [{ role: "system", content: "s" }, { role: "user", content: "# Task from Riley\nx", user: true }];
    for (let r = 0; r < 2; r++) {
      win.push({ role: "assistant", content: "", tool_calls: Array.from({ length: 5 }, (_, j) => ({ id: `w${r}${j}`, type: "function", function: { name: "read_file", arguments: JSON.stringify({ path: `Program/w${r}${j}.mjs` }) } })) });
      for (let j = 0; j < 5; j++) win.push({ role: "tool", tool_call_id: `w${r}${j}`, tool: "read_file", args: { path: `Program/w${r}${j}.mjs` }, content: fileOut(`Program/w${r}${j}.mjs`, 1, 2000) });
    }
    const pctx = { userMsg: win[1], seen: new Set() };
    pruneBatch(win, pctx, KEEP_TOOL_RESULTS);
    const whole = win.filter((m) => m.role === "tool" && !m.pruned).map((m) => m.tool_call_id).join(",");
    check("Tier 1: counts tool results one by one (newest 4 of a 5-call round stay)", whole === "w11,w12,w13,w14", whole);
    pruneBatch(win, pctx, KEEP_TOOL_RESULTS_MIN);
    const whole2 = win.filter((m) => m.role === "tool" && !m.pruned).map((m) => m.tool_call_id).join(",");
    check("Tier 1: the deeper pass keeps only the newest 2", whole2 === "w13,w14", whole2);
    check("breaker: a pruned read runs again", w.log.toolRuns.filter((r) => r.args.path === "Program/f2.mjs").length === 2, w.log.toolRuns.map((r) => r.args.path).join(","));
    check("every request fits the prompt budget", w.log.requests.every((r) => r.real <= B), Math.max(...w.log.requests.map((r) => r.real)) + ` > ${B}`);
    check("verbatim record keeps pruned outputs in full", w.log.records.filter((r) => r.role === "tool" && r.tool === "read_file" && r.content.length >= 3500).length >= 13, w.log.records.length);
  }

  // 4. Tier 2 slide + Desk (made-up old-format window of 15 finished turns), the Desk cap, then reopening the thread
  {
    const nCtx = MAX_TOKENS + 16000, B = promptBudgetOf(nCtx), threads = new Map();
    const turns = [], msgs = [{ role: "system", content: "old system" }];
    for (let n = 1; n <= 15; n++) {
      turns.push({ n, mode: n % 2 ? "inspect" : "build", status: "done", allowDesk: false, task: `Made-up task number ${n}: check the thing`, report: `Report ${n}\n${REPORT}`, finished: "2026-11-18T10:00:00.000Z",
        archives: n === 4 ? [{ file: "D:\\Demo\\Program\\home.mjs", archive: "D:\\Demo\\Archive\\2026-11-18-workshop\\101010-home.mjs" }] : [], changed: n === 4 ? ["d:\\demo\\program\\home.mjs"] : [],
        tests: n === 4 ? [{ name: "request-tests.mjs", ok: true, summary: "25/25 passed" }] : [] });
      msgs.push({ role: "user", content: `# ${n === 1 ? "Task" : `Follow-up (turn ${n})`} from Riley\nMade-up task number ${n}${RECALL_MARK} for this task (pre-flight, top 5)\n${"r".repeat(900)}` },
        { role: "assistant", content: "", tool_calls: [{ id: `o${n}`, type: "function", function: { name: "read_file", arguments: JSON.stringify({ path: `Program/f${n}.mjs` }) } }] },
        { role: "tool", tool_call_id: `o${n}`, content: fileOut(`Program/f${n}.mjs`, n, 1400) },
        { role: "assistant", content: `Report ${n}\n${REPORT}\n${"Long made-up detail. ".repeat(155)}` });
    }
    threads.set("t-old", JSON.stringify({ v: 2, id: "t-old", title: "Old thread", created: "x", updated: "2026-11-18T10:00:00.000Z", messages: msgs, changed: ["d:\\demo\\program\\home.mjs"], turns }));
    const w = mockWorld({ nCtx, threads });
    await runMock(w, { task: "slide test", threadId: "t-old", mode: "inspect" });
    const t = JSON.parse(threads.get("t-old")), main = w.log.main[0];
    check("Tier 2: one no-tools fold pass ran", w.log.folds.length === 1 && !w.log.folds[0].tools, `${w.log.folds.length} folds`);
    check("Tier 2: oldest turns slid out, window back near 48%", main.real <= 0.6 * B && t.messages.length < msgs.length && !t.messages.some((m) => String(m.content).includes("Made-up task number 1\n")), `${main.real} of ${B}`);
    check("Tier 2: the Desk took the fold's Goal / Decisions / Next Steps", t.desk.goal === "Port the made-up change." && /rolled back/.test(t.desk.decisions) && /run the tests/.test(t.desk.next), JSON.stringify(t.desk));
    const head = main.messages.at(-1).content;
    check("Desk: code ledger kept (file, archive, latest test)", /Files edited in this thread: program\/home\.mjs/.test(head) && /101010-home\.mjs/.test(head) && /request-tests\.mjs 25\/25 passed — PASS \(turn 4\)/.test(head), head.slice(0, 600));
    check("Desk: turn index shows the last 12 and points to read_turn", /Turns 1–3: use read_turn/.test(head) && /T15 inspect done/.test(head) && !/\nT3 /.test(head), head);
    check("Desk: at most ~600 tokens", estTokens(deskText(t)) <= DESK_MAX_TOKENS, estTokens(deskText(t)));
    const big = { ...t, desk: { goal: "g".repeat(5000), decisions: "d ".repeat(4000), next: "n ".repeat(3000) }, changed: Array.from({ length: 40 }, (_, i) => `d:\\demo\\program\\f${i}.mjs`) };
    check("Desk: capped even with huge notes", estTokens(deskText(big)) <= DESK_MAX_TOKENS, estTokens(deskText(big)));
    check("static system prompt: no time or follow-up number in it", main.messages[0].content === systemPrompt("inspect", "(made-up Demo rules for the self-test)") && !/Today|follow-up \d/.test(main.messages[0].content), main.messages[0].content.slice(0, 200));
    check("the time, follow-up and Desk ride only on Riley's latest message", /^# Now: Nov 18, 2026/.test(head) && /follow-up 16/.test(head) && main.messages.slice(0, -1).every((m) => !/# Now:|# Thread Desk/.test(String(m.content))), head.slice(0, 120));
    check("nothing transient is stored in the thread", t.messages.every((m) => !/# Now:|# Thread Desk/.test(String(m.content)) && !m.note), "stored a header");
    // reopen: a second follow-up restores the Desk and the kept tail
    const w2 = mockWorld({ nCtx, threads });
    await runMock(w2, { task: "after the slide", threadId: "t-old", mode: "inspect" });
    const m2 = w2.log.main[0], t2 = JSON.parse(threads.get("t-old"));
    check("reopening restores the Desk and the active tail", /Current Goal: Port the made-up change\./.test(m2.messages.at(-1).content) && m2.messages[1].content === t.messages[1].content && w2.log.folds.length === 0, m2.messages.at(-1).content.slice(0, 300));
    check("the same system prompt both turns (cache-friendly)", m2.messages[0].content === main.messages[0].content, "changed");
    check("a later turn's Desk has the follow-up number, not stored", /follow-up 17/.test(m2.messages.at(-1).content) && !t2.messages.some((m) => /follow-up 17 in this thread/.test(String(m.content))), "");
  }

  // 5. a single long 24-round turn on a 32k window: fits every time and ends with a report
  {
    const nCtx = 32768, B = promptBudgetOf(nCtx);
    const w = mockWorld({ nCtx, script: (k) => ({ calls: [["read_file", { path: `Program/long${k}.mjs` }]] }), tool: (name, args) => ({ content: fileOut(String(args.path), 1, 9000) }) });
    await runMock(w, { task: "one long turn" });
    const t = lastThread(w).turns[0];
    check("long turn: every request fits the budget", w.log.requests.every((r) => r.real <= B), Math.max(...w.log.requests.map((r) => r.real)) + ` > ${B}`);
    check("long turn: ends with a Lead Report", t.status === "done" && t.report.startsWith("## 1. Summary") && t.rounds <= 24, `${t.status} ${t.rounds}`);
    check("long turn: wrap-up or forced report happened before overflow", t.steps.some((s) => /Wrap-up reminder/.test(s.label)) && !w.log.main.at(-1).tools, t.steps.map((s) => s.label).slice(-4).join(" | "));
    check("long turn: Tier 1 kept it in bounds", t.steps.some((s) => /^Pruned \d+ older/.test(s.label)), "no sweep");
  }

  // 5a. parallel bursts (Nov 18 test run: 4 rounds of 3-7 parallel reads hit 97% of 57,344 with nothing pruned)
  {
    const nCtx = 65536, B = promptBudgetOf(nCtx);
    const burst = (k) => Array.from({ length: 5 }, (_, j) => ["read_file", { path: `Program/burst${k}_${j}.mjs` }]);
    const w = mockWorld({ nCtx, script: (k) => (k <= 3 ? { calls: burst(k) } : k === 4 ? { calls: [["edit_file", { path: "Program/home.mjs", old_text: "a", new_text: "b" }]] } : {}),
      tool: (name, args) => (name === "edit_file" ? { content: "Edited D:\\Demo\\Program\\home.mjs: +1 −1 lines.", ok: true } : { content: fileOut(String(args.path), 1, 11000) }) });
    await runMock(w, { task: "parallel burst" });
    const t = lastThread(w).turns[0], peak = Math.max(...w.log.requests.map((r) => r.real));
    const sweep = t.steps.find((s) => /^Pruned \d+ older tool outputs? in one sweep, keeping the last 4/.test(s.label));
    check("parallel burst: Tier 1 sweeps inside the burst (3 rounds × 5 big reads)", !!sweep && w.log.main[3].real < PRUNE_AT * B, `${sweep?.label} · round 4 at ${pctOf(w.log.main[3]?.real || 0, B)}%`);
    check("parallel burst: never near 93%, no forced stop, the edit still happened", peak < 0.8 * B && !w.log.main.some((r) => /% full\. Stop using tools/.test(String(r.messages.at(-1).content))) && w.log.toolRuns.some((r) => r.name === "edit_file") && t.status === "done", `peak ${pctOf(peak, B)}%`);
    // a burst bigger than the window: keeping the last 4 is not enough, so Tier 1 goes down to the last 2
    const n2 = MAX_TOKENS + 20000, B2 = promptBudgetOf(n2);
    const w2 = mockWorld({ nCtx: n2, script: (k) => (k === 1 ? { calls: burst(k) } : k === 2 ? { calls: [["read_file", { path: "Program/after.mjs" }]] } : {}),
      tool: (name, args) => ({ content: fileOut(String(args.path), 1, String(args.path).includes("after") ? 2000 : 14400) }) });
    await runMock(w2, { task: "huge parallel burst" });
    const t2 = lastThread(w2).turns[0], s2 = t2.steps.find((s) => /keeping the last 2 tool results/.test(s.label));
    check("parallel burst over the window: Tier 1 keeps only the last 2", !!s2 && w2.log.main[1].real < PRUNE_AT * B2, `${s2?.label} · round 2 at ${pctOf(w2.log.main[1]?.real || 0, B2)}%`);
    check("parallel burst over the window: no forced stop, report written", !w2.log.main.some((r) => /% full\. Stop using tools/.test(String(r.messages.at(-1).content))) && t2.status === "done" && t2.rounds === 2 && w2.log.requests.every((r) => r.real < FORCE_AT * B2), `${t2.rounds} rounds, peak ${pctOf(Math.max(...w2.log.requests.map((r) => r.real)), B2)}%`);
  }

  // 5b. outputs so big that even the last results overflow: the report is forced at 93% and still fits
  {
    const nCtx = 32768, B = promptBudgetOf(nCtx);
    const w = mockWorld({ nCtx, script: (k) => ({ calls: [["read_file", { path: `Program/huge${k}.mjs` }]] }), tool: (name, args) => ({ content: fileOut(String(args.path), 1, 40000) }) });   // two of these are bigger than the window
    await runMock(w, { task: "huge reads" });
    const t = lastThread(w).turns[0], last = w.log.main.at(-1);
    check("forced report at 93%: tools withdrawn, report asked for", !last.tools && /% full\. Stop using tools and write the Lead Report now/.test(last.messages.at(-1).content) && t.rounds < 24, `${t.rounds} rounds; ${String(last.messages.at(-1).content).slice(0, 120)}`);
    check("forced report at 93%: every request fit, and a report came back", w.log.requests.every((r) => r.real <= B) && t.status === "done" && t.report.startsWith("## 1."), Math.max(...w.log.requests.map((r) => r.real)) + ` of ${B}`);
  }

  // 6. read_turn, Desk-open privacy, and the Shelf summary
  {
    const threads = new Map();
    let w = mockWorld({ threads, script: (k) => (k === 1 ? { calls: [["edit_file", { path: "Program/home.mjs" }]] } : { text: `${REPORT}\nDESK-TURN-SECRET` }),
      tool: (name, args, ctx) => { ctx.archives.push({ file: "D:\\Demo\\Program\\home.mjs", archive: "D:\\Demo\\Archive\\2026-11-18-workshop\\193000-home.mjs" }); ctx.changed.add("d:\\demo\\program\\home.mjs"); return { content: "Edited.", ok: true }; } });
    await runMock(w, { task: "Desk-open turn", allowDesk: true });
    const id = lastThread(w).id;
    check("summary: skipped for a Desk-open turn", w.log.summaries.length === 0, w.log.summaries.length);
    w = mockWorld({ threads, script: (k) => (k === 1 ? { calls: [["edit_file", { path: "Program/rooms.json" }]] } : {}),
      tool: (name, args, ctx) => { ctx.archives.push({ file: "D:\\Demo\\Program\\rooms.json", archive: "D:\\Demo\\Archive\\2026-11-18-workshop\\193100-rooms.json" }); ctx.changed.add("d:\\demo\\program\\rooms.json"); return { content: "Edited.\nTOOL-DUMP-MARKER", ok: true }; } });
    await runMock(w, { task: "Goal: tidy rooms.json", threadId: id });
    const sum = w.log.summaries[0]?.text || "";
    check("summary: written after a Desk-closed turn", w.log.summaries.length === 1 && w.log.summaries[0].id === id, w.log.summaries.length);
    check("summary: Goal, Files + Archive Paths, Decisions, concise Lead Report", /## Goal/.test(sum) && /rooms\.json → D:\\Demo\\Archive\\2026-11-18-workshop\\193100-rooms\.json/.test(sum) && /## Decisions \/ Dead Ends/.test(sum) && /## Lead Report \(turn 2, concise\)\n## 1\. Summary/.test(sum) && /## 4\. Decisions/.test(sum), sum);
    check("summary: no tool dumps and nothing from the Desk-open turn", !/TOOL-DUMP-MARKER|DESK-TURN-SECRET|193000-home/.test(sum) && !/## 2\. What Was Read/.test(sum), sum);
    check("summary path is top-level Workshop\\Shelf\\20_session_<id>.md", summaryPath(id) === `D:\\Demo\\Workshop\\Shelf\\20_session_${id}.md`, summaryPath(id));
    // read_turn: a finished turn verbatim; a Desk-open turn only when the Desk is open again
    w = mockWorld({ threads, script: (k) => (k === 1 ? { calls: [["read_turn", { turn_number: 2 }], ["read_turn", { turn_number: 1 }], ["read_turn", { turn_number: 9 }]] } : {}) });
    await runMock(w, { task: "what did turn 2 say?", threadId: id, mode: "inspect" });
    const rt = lastThread(w).messages.filter((m) => m.role === "tool" && m.tool === "read_turn");
    check("read_turn: prompt and Lead Report word for word", rt[0].content.includes("## Riley's prompt (verbatim)\nGoal: tidy rooms.json") && rt[0].content.includes(`## Lead Report (verbatim)\n${REPORT}`), rt[0].content.slice(0, 200));
    check("read_turn: a Desk-open turn stays closed in a Desk-closed turn", /had the companions' Desk folders open/.test(rt[1].content) && !rt[1].content.includes("DESK-TURN-SECRET"), rt[1].content);
    check("read_turn: an unknown turn is an error", /^Error: there is no finished turn 9/.test(rt[2].content), rt[2].content);
    w = mockWorld({ threads });
    await runMock(w, { task: "a Desk-open follow-up", threadId: id, allowDesk: true });
    check("summary: a Desk-open follow-up does not update it", w.log.summaries.length === 0, w.log.summaries.length);
    check("read_turn is a read-only tool in both modes", READ_TOOLS.some((t) => t.function.name === "read_turn") && !BUILD_TOOLS.some((t) => t.function.name === "read_turn"), "");
    // M2: Desk-open tool outputs and reports are withheld from later Desk-closed turns and Shelf exports
    const threadsM2 = new Map();
    let wm2 = mockWorld({ threads: threadsM2, script: (k) => (k === 1 ? { calls: [["read_file", { path: "D:\\Demo\\Alice\\Desk\\anchor.md" }]] } : { text: `${REPORT}\nDESK-REPORT-MARKER` }),
      tool: () => ({ content: "ALICE-DESK-TOOL-SECRET-BODY", ok: true }) });
    await runMock(wm2, { task: "Read Alice Desk secret", allowDesk: true });
    const idM2 = lastThread(wm2).id;
    wm2 = mockWorld({ threads: threadsM2, script: (k) => (k === 1 ? { calls: [["edit_file", { path: "Program/rooms.json" }]] } : {}),
      tool: (name, args, ctx) => { ctx.archives.push({ file: "D:\\Demo\\Program\\rooms.json", archive: "D:\\Demo\\Archive\\2026-11-26-workshop\\100000-rooms.json" }); ctx.changed.add("d:\\demo\\program\\rooms.json"); return { content: "Edited.", ok: true }; } });
    await runMock(wm2, { task: "Follow-up Desk closed", threadId: idM2, allowDesk: false });
    const turn2Prompt = JSON.stringify(wm2.log.main[0]?.messages || []);
    const sumM2 = wm2.log.summaries[0]?.text || "";
    check("M2: Desk-open tool outputs and reports never enter a later Desk-closed turn window or Shelf summary",
      !/ALICE-DESK-TOOL-SECRET-BODY|DESK-REPORT-MARKER|Read Alice Desk secret/.test(turn2Prompt) && !/ALICE-DESK-TOOL-SECRET-BODY|DESK-REPORT-MARKER|Read Alice Desk secret/.test(sumM2),
      turn2Prompt.slice(0, 200));
  }

  // 6a. Interleaved reasoning_content across tool rounds (for thinking models like Inkling / Qwen Think ON)
  {
    const w = mockWorld({
      script: (k) => (k === 1
        ? { reasoning: "Check home.mjs lines first.", calls: [["read_file", { path: "Program/home.mjs" }]] }
        : { reasoning: "Enough evidence for report.", text: REPORT }),
    });
    await runMock(w, { task: "audit with reasoning", mode: "inspect" });
    const round2Asst = w.log.main[1]?.messages?.find((m) => m.role === "assistant" && m.tool_calls?.length);
    const savedFin = lastThread(w).messages?.at(-1);
    check(
      "reasoning passthrough: tool-call round sends reasoning_content back to the next round",
      round2Asst?.reasoning_content === "Check home.mjs lines first." && savedFin?.reasoning_content === "Enough evidence for report.",
      JSON.stringify({ round2: round2Asst?.reasoning_content, fin: savedFin?.reasoning_content })
    );
    // M3: thinking and reasoning_content are redacted before saving to Sessions\
    const wSec = mockWorld({
      script: (k) => (k === 1
        ? { reasoning: "Found key xai-secretthinking1234567890 in notes.", calls: [["read_file", { path: "Program/home.mjs" }]] }
        : { reasoning: "Bearer supersecrettokenvalue1234567890", text: REPORT }),
    });
    await runMock(wSec, { task: "secret reasoning check", mode: "inspect" });
    const tSec = lastThread(wSec);
    const savedAll = JSON.stringify({ thinking: tSec.turns[0].thinking, msgs: tSec.messages, recs: wSec.log.records });
    check("M3: thinking and reasoning_content are redacted before saving to Sessions",
      !savedAll.includes("secretthinking1234567890") && !savedAll.includes("supersecrettokenvalue1234567890") && savedAll.includes("…[hidden]"),
      savedAll.slice(0, 220));

    // Non-thinking models (e.g. S0 / 1 / 0 with --reasoning off) must omit reasoning_content completely
    const wOff = mockWorld({
      script: (k) => (k === 1 ? { calls: [["read_file", { path: "Program/home.mjs" }]] } : { text: REPORT }),
    });
    await runMock(wOff, { task: "audit without reasoning", mode: "inspect" });
    const offAsst = wOff.log.main[1]?.messages?.find((m) => m.role === "assistant" && m.tool_calls?.length);
    const offFin = lastThread(wOff).messages?.at(-1);
    check(
      "reasoning passthrough: non-thinking rounds omit reasoning_content (never send empty string)",
      offAsst && !("reasoning_content" in offAsst) && offFin && !("reasoning_content" in offFin),
      JSON.stringify({ offAsst, offFin })
    );

    // pruneBatch drops stale reasoning_content from older tool rounds while keeping recent rounds intact
    const msgs = [
      { role: "system", content: "sys" },
      { role: "user", content: "# Task from Riley\ncheck", user: true },
      { role: "assistant", content: "", reasoning_content: "old scratchpad", tool_calls: [{ id: "c1", type: "function", function: { name: "read_file", arguments: "{}" } }] },
      { role: "tool", tool_call_id: "c1", content: "x".repeat(400), tool: "read_file" },
      { role: "assistant", content: "", reasoning_content: "recent scratchpad", tool_calls: [{ id: "c2", type: "function", function: { name: "read_file", arguments: "{}" } }] },
      { role: "tool", tool_call_id: "c2", content: "y".repeat(400), tool: "read_file" },
    ];
    pruneBatch(msgs, { userMsg: msgs[1], seen: new Set() }, 1);
    check(
      "reasoning passthrough: pruneBatch trims old reasoning_content and keeps recent round intact",
      !("reasoning_content" in msgs[2]) && msgs[4].reasoning_content === "recent scratchpad",
      JSON.stringify({ oldHas: "reasoning_content" in msgs[2], recent: msgs[4].reasoning_content })
    );
  }

  // 6b. the tools themselves: read_file and search_code can't open Workshop\Sessions
  {
    const tctx = { mode: "build", allowDesk: false, archives: [], changed: new Set(), steps: [], tests: [] };
    for (const p of ["D:\\Demo\\Workshop\\Sessions\\x.record.jsonl", "Workshop/Sessions/x.json"]) {
      const r = await runTool("read_file", { path: p }, tctx);
      check(`read_file refused in Workshop\\Sessions: ${p}`, r.blocked === true && /Blocked by the Workshop fence: Workshop\\Sessions/.test(r.content), r.content);
    }
    for (const f of ["D:\\Demo\\Workshop\\Sessions", "Workshop/Sessions/Deleted"]) {
      const r = await runTool("search_code", { pattern: "Lead Report", folder: f }, tctx);
      check(`search_code refused in Workshop\\Sessions: ${f}`, r.blocked === true && /Blocked by the Workshop fence: Workshop\\Sessions/.test(r.content), r.content);
    }
    const tctxDesk = { ...tctx, allowDesk: true };
    const rd = await runTool("read_file", { path: "D:\\Demo\\Workshop\\Sessions\\x.json" }, tctxDesk);
    check("read_file refused in Workshop\\Sessions even with the Desk open", rd.blocked === true, rd.content);
  }

  // the rest (edits, the archive/test loop, diff_files, run_suite, small pieces) is in workshop_selftest_lead2.mjs (split Day 3B)
  await leadTests2(check);
}

export { leadTests };
