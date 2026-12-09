// workshop_selftest_compact.mjs — 11. the self-test: Compact Mode for small Coders (Dec 8, 2026; workshop_compact.mjs).
// Made-up Coder and made-up tools (workshop_selftest_mock.mjs); the only real files are read, never written.
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildConfig } from "./workshop_config.mjs";
import { BUILD_TOOLS, READ_TOOLS, readNumbered } from "./workshop_tools.mjs";
import { runTool } from "./workshop_tools_more.mjs";
import { assemble, estimatePrompt, promptBudgetOf, pruneBatch, systemPrompt } from "./workshop_window.mjs";
import { projectTools } from "./workshop_prompt_project.mjs";
import { activeProject } from "./workshop_projects.mjs";
import { compactGuardTests, enterProject, inProject, scratchProject } from "./workshop_selftest_compact2.mjs";
import { COMPACT, CompactLoopGuard, CompactNotes, NOTES_HEAD, NOTE_NUDGE, READ_HINT, SKIP_MSG, WRAP_LINE, afterTool, compactMaxRounds, compactPick, compactResult, compactSystemPrompt, compactTools, guardRead, isCompactCtx, withNotes } from "./workshop_compact.mjs";
import { fileOut, lastThread, mockWorld, runMock } from "./workshop_selftest_mock.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const sha = (s) => createHash("sha256").update(s).digest("hex");
const LEAKS = /\bRiley\b|\bAlice\b|\bNico\b|\bNova\b|\bRemy\b|Advisor|D:\\Demo|A:\\\\Demo|The Demo\b/;
const tok = (chars) => Math.ceil(chars / 3.2);
const names = (ts) => ts.map((t) => t.function.name).join(",");
const MADE_UP_RULES = "(made-up Demo rules for the self-test)";
// a request is valid for llama-server / OpenAI: every run of role "tool" messages answers the assistant turn right before it,
// one reply per tool_call_id, in the same order
function validOrder(msgs) {
  for (let i = 0; i < msgs.length; i++) {
    if (msgs[i].role !== "assistant" || !msgs[i].tool_calls?.length) { if (msgs[i].role === "tool" && msgs[i - 1]?.role !== "tool" && !(msgs[i - 1]?.role === "assistant" && msgs[i - 1].tool_calls)) return false; continue; }
    const ids = msgs[i].tool_calls.map((c) => c.id), got = [];
    for (let j = i + 1; j < msgs.length && msgs[j].role === "tool"; j++) got.push(msgs[j].tool_call_id);
    if (got.join("|") !== ids.join("|")) return false;
  }
  return true;
}
const mkCall = (id, name, args = {}) => ({ id, type: "function", function: { name, arguments: JSON.stringify(args) } });

async function compactTests(check) {
  // ---- when it is on ----
  check("compact: isCompactCtx is on for 4,096 / 8,192 / 16,384 / 24,576 and off for 0 / 24,577 / 32,768 / 65,536 (and an unknown window)",
    [4096, 8192, 16384, 24576].every(isCompactCtx) && ![0, 24577, 32768, 65536, undefined, null, "x", -1].some(isCompactCtx), "");

  // ---- the tools: new arrays, the Workshop's own names, a project's own rules ----
  const demo = activeProject(), bigBefore = sha(JSON.stringify([...READ_TOOLS, ...BUILD_TOOLS]));
  const ti = compactTools("inspect", demo), tb = compactTools("build", demo);
  check("compact tools: Inspect is search_code, read_file, list_dir, recall_workshop, save_note; Build adds edit_file, write_file, run_test",
    names(ti) === "search_code,read_file,list_dir,recall_workshop,save_note" && names(tb) === `${names(ti)},edit_file,write_file,run_test`, names(tb));
  const sn = ti.find((t) => t.function.name === "save_note").function.parameters;
  check("compact tools: save_note takes { key: string, note: string }, both required",
    sn.properties.key.type === "string" && sn.properties.note.type === "string" && sn.required.join(",") === "key,note" && Object.keys(sn.properties).join(",") === "key,note", JSON.stringify(sn));
  check("compact tools: new arrays every call; READ_TOOLS and BUILD_TOOLS are untouched",
    sha(JSON.stringify([...READ_TOOLS, ...BUILD_TOOLS])) === bigBefore && ti !== READ_TOOLS && !ti.some((t) => READ_TOOLS.includes(t) || BUILD_TOOLS.includes(t)) && compactTools("inspect", demo) !== ti, "");
  check("compact tools: much smaller than the big lists (Inspect under 2,000 characters, Build under 3,000)",
    JSON.stringify(ti).length < 2000 && JSON.stringify(tb).length < 3000 && JSON.stringify(ti).length < JSON.stringify(READ_TOOLS).length / 1.5, `${JSON.stringify(ti).length} / ${JSON.stringify(tb).length}`);
  const proj = { isHouse: false, id: "demo", name: "Demo", root: "C:\\Demo\\", writeExt: [".py", ".md"], testMode: "none" }, projPy = { ...proj, testMode: "python" };
  const pb = compactTools("build", proj), pbPy = compactTools("build", projPy), pi = compactTools("inspect", proj);
  const projOwn = projectTools([...READ_TOOLS, ...BUILD_TOOLS], projPy), projNames = new Set(projOwn.map((t) => t.function.name));
  check("compact tools in a project: run_test only when its testMode is python, in the project's own words; nothing the project's own list lacks (but save_note); no Demo path",
    !names(pb).includes("run_test") && names(pbPy).endsWith(",run_test") && pbPy.at(-1).function.description === projOwn.find((t) => t.function.name === "run_test").function.description
      && [...pi, ...pb, ...pbPy].every((t) => t.function.name === "save_note" || projNames.has(t.function.name)) && !LEAKS.test(JSON.stringify([...pi, ...pb, ...pbPy])) && JSON.stringify(pi).includes("C:\\\\Demo"), names(pbPy));
  const fresh = buildConfig({}, "/home/me/vitreum/Workshop"), pubTools = compactTools("build", null, fresh), pubPrompt = compactSystemPrompt("build", "", null, { c: fresh }) + compactSystemPrompt("inspect", "", null, { c: fresh });
  check("compact on a fresh install: the prompt and tool texts name no person, companion, Advisor or Demo path", !LEAKS.test(pubPrompt) && !LEAKS.test(JSON.stringify(pubTools)) && names(pubTools).endsWith(",run_test"), (pubPrompt.match(LEAKS) || JSON.stringify(pubTools).match(LEAKS) || [""])[0]);

  // ---- the prompt ----
  const agents = existsSync(demo.agentsFile) ? readFileSync(demo.agentsFile, "utf8").replace(/^\uFEFF/, "").trim() : "A made-up rule for the self-test.\n".repeat(140);
  const hp = compactSystemPrompt("inspect", agents, demo), bare = compactSystemPrompt("inspect", "", demo);
  check("compact prompt: teaches the four steps (one tool at a time, search_code first, save_note, report only from what was read)",
    /1\. Call ONE tool at a time/.test(hp) && /2\. Use search_code to jump straight to a keyword/.test(hp) && /3\. After you verify a fact .*call save_note/.test(hp) && /4\. Base the final report strictly on files you read and your saved notes\. Never invent line numbers/.test(hp), "");
  check(`compact prompt: ${bare.length.toLocaleString()} characters without AGENTS.md (1,500–2,000); AGENTS.md cut to about 1,200 with a pointer to the full file`,
    bare.length >= 1500 && bare.length <= 2000 && (agents.length <= COMPACT.agentsChars || (hp.length - bare.length <= COMPACT.agentsChars + 160 && hp.includes(`read_file ${demo.agentsFile} for the full rules`))) && /## 4\. Decisions or Next Steps/.test(hp), hp.length - bare.length);
  const pp = compactSystemPrompt("build", "Project rule: keep functions small.", proj);
  check("compact prompt in a project: its root, its writable types and its test rule; no names and no Demo path",
    pp.includes('the project "Demo" in C:\\Demo') && pp.includes(".py .md") && pp.includes("Tests are off here") && !LEAKS.test(pp) && pp.includes("Project rule: keep functions small.") && /## 4\. Decisions or Next Steps\n/.test(pp), (pp.match(LEAKS) || [""])[0]);
  check("compact prompt: the big prompts stay as they were (systemPrompt is not the compact one)", systemPrompt("inspect", "RULES-X") !== compactSystemPrompt("inspect", "RULES-X", demo) && !systemPrompt("inspect", "RULES-X").includes("save_note"), "");

  // ---- cold start: compact prompt + compact Inspect tools + a 2,400-character recall ----
  for (const [label, p, ts] of [["Demo", hp, ti], ["project", compactSystemPrompt("inspect", agents, proj), pi]]) {
    const t = tok(p.length + JSON.stringify(ts).length + COMPACT.recallChars), b16 = promptBudgetOf(16384), b8 = promptBudgetOf(8192), b24 = promptBudgetOf(24576);
    check(`compact cold start (${label}): ${t.toLocaleString()} tokens = ${Math.round((100 * t) / b24)}% of ${b24.toLocaleString()} (24k), ${Math.round((100 * t) / b16)}% of ${b16.toLocaleString()} (16k; under 40%) and ${Math.round((100 * t) / b8)}% of ${b8.toLocaleString()} (8k; under 65%)`,
      t < 0.4 * b16 && t < 0.65 * b8 && t < 0.25 * b24, t);
  }

  // ---- Verified Notes ----
  const notes = new CompactNotes();
  const s1 = notes.formatBlock(), r1 = notes.save("run.mjs", "line 117 sets ctx.budget"), r2 = notes.save("run.mjs", "line 118 sets ctx.readChars");
  check("notes: empty block is \"\"; save confirms with a count; the same key updates the note",
    s1 === "" && r1 === 'Saved note "run.mjs" (1/12).' && r2 === 'Saved note "run.mjs" (1/12).' && notes.size === 1 && notes.formatBlock() === `${NOTES_HEAD}\n- run.mjs: line 118 sets ctx.readChars`, notes.formatBlock());
  notes.save("long", "y".repeat(1000));
  for (let i = 0; i < 20; i++) notes.save(`k${i}`, `fact ${i}`);
  const r13 = notes.save("one-too-many", "x"), rUpd = notes.save("k3", "fact 3, checked again");
  check("notes: 12 notes at most (a 13th key is refused, an old key still updates); each note cut to 350 characters",
    notes.size === 12 && /^Not saved: all 12 notes are used/.test(r13) && rUpd === 'Saved note "k3" (12/12).' && notes.map.get("long").length === 350 && !notes.formatBlock().includes("one-too-many") && notes.save("x", "  ").startsWith("Error"), r13);
  const user = { role: "user", content: "# Task from Riley\nlook", user: true };
  const msgs = [{ role: "system", content: "S" }, user, { role: "assistant", content: "", tool_calls: [0, 1, 2, 3].map((i) => mkCall(`c${i}`, "read_file", { path: `Program/f${i}.mjs` })) },
    ...[0, 1, 2, 3].map((i) => ({ role: "tool", tool_call_id: `c${i}`, tool: "read_file", args: { path: `Program/f${i}.mjs` }, content: fileOut(`Program/f${i}.mjs`, 1, 3000) }))];
  const nctx = { compact: true, notes, userMsg: user, seen: new Set(), toolChars: 0 }, plainCtx = { ...nctx, compact: false };
  const withN = estimatePrompt(nctx, assemble(msgs, nctx)), without = estimatePrompt(plainCtx, assemble(msgs, plainCtx));
  pruneBatch(msgs, nctx, 0, true);
  const after = assemble(msgs, nctx);
  check("notes: shown in every request, counted in the estimate, never in the stored messages, and pruning can't remove them",
    withN > without && after.filter((m) => String(m.content).includes(NOTES_HEAD)).length === 1 && msgs.every((m) => !String(m.content).includes(NOTES_HEAD))
      && msgs.filter((m) => m.role === "tool").every((m) => m.pruned) && after.some((m) => String(m.content).includes("fact 3, checked again")), `${withN} vs ${without}`);
  check("notes: placed just before the final turn and the request stays valid (merged into the user message before the tool round, no two user messages in a row)",
    validOrder(after) && after[1].content.endsWith(notes.formatBlock()) && after.length === msgs.length, after.map((m) => m.role).join(","));
  const two = [...msgs, { role: "assistant", content: "", tool_calls: [mkCall("d0", "search_code", { pattern: "x" })] }, { role: "tool", tool_call_id: "d0", content: "hits" }];
  const twoOut = assemble(two, nctx), noteAt = twoOut.findIndex((m) => String(m.content).includes(NOTES_HEAD));
  const forcedOut = assemble([...two, { role: "user", note: true, content: "Write the report now." }], nctx);
  check("notes: after earlier tool rounds they go in a user message right before the last assistant turn; with a closing note, into that note",
    validOrder(twoOut) && noteAt === two.length - 2 && twoOut[noteAt].role === "user" && twoOut.length === two.length + 1
      && validOrder(forcedOut) && forcedOut.at(-1).content.startsWith(NOTES_HEAD) && forcedOut.length === two.length + 1, twoOut.map((m) => m.role).join(","));
  check("notes: withNotes leaves a request alone when there are no notes", withNotes(after, "") === after && assemble(msgs, { ...nctx, notes: new CompactNotes() }).length === msgs.length, "");

  // ---- reads: 80 lines by default, 120 at most, 3,600 characters, and the search hint ----
  const SP = scratchProject(), big = path.join(SP.work, "workshop_window.mjs");    // a copy in a throwaway project: these reads run on any install
  const rctx = { compact: true, readLines: COMPACT.readLines, readMaxLines: COMPACT.readMaxLines, readChars: 3600, allowDesk: false, mode: "inspect" };
  const lc = readNumbered(big, 1, undefined, COMPACT.readMaxLines, 1e6, COMPACT.readLines), lw = readNumbered(big, 100, 900, COMPACT.readMaxLines, 1e6, COMPACT.readLines);
  check("compact read: 80 lines by default and 120 at most per call", lc.a === 1 && lc.b === 80 && lw.a === 100 && lw.b === 219, `${lc.a}-${lc.b} / ${lw.a}-${lw.b}`);
  const [cr, cr2] = await inProject(SP, async () => [await runTool("read_file", { path: big }, rctx), await runTool("read_file", { path: big, start_line: 1, end_line: 600 }, rctx)]);
  const body = (c) => String(c).split("\n").filter((l) => /^\d+\| /.test(l)).join("\n");
  const range = (c) => (String(c).match(/\(lines (\d+)-(\d+) of/) || []).slice(1).map(Number);
  check("compact read_file: at most 3,600 characters of lines, within 80 lines (120 when asked), and the search hint when the file goes on",
    body(cr.content).length <= 3600 && range(cr.content)[1] <= 80 && range(cr2.content)[1] - range(cr2.content)[0] < 120 && String(cr.content).endsWith(READ_HINT) && String(cr2.content).includes(READ_HINT), String(cr.content).slice(-200));
  const nr = await inProject(SP, () => runTool("read_file", { path: big }, { allowDesk: false, mode: "inspect" }));
  check("read_file outside Compact Mode: unchanged (lines 1-250, no hint)", range(nr.content).join("-") === "1-250" && !String(nr.content).includes(READ_HINT), range(nr.content).join("-"));

  // ---- one tool call at a time ----
  check("compact: which calls run: the first non-note call, plus one save_note",
    [...compactPick([mkCall("a", "read_file"), mkCall("b", "list_dir"), mkCall("c", "search_code")])].join() === "0"
      && [...compactPick([mkCall("a", "save_note"), mkCall("b", "read_file"), mkCall("c", "list_dir"), mkCall("d", "save_note")])].sort().join() === "0,1", "");
  const w1 = mockWorld({ nCtx: 16384, script: (n) => (n === 1 ? { calls: [["read_file", { path: "Program/a.mjs" }], ["read_file", { path: "Program/b.mjs" }], ["search_code", { pattern: "x" }]] }
    : n === 2 ? { calls: [["save_note", { key: "a.mjs", note: "line 12 sets X = 3" }], ["read_file", { path: "Program/c.mjs" }], ["list_dir", { path: "Program" }]] }
    : n === 3 ? { calls: [["run_suite", { target: "program" }]] } : {}) });
  await runMock(w1, { task: "look around", mode: "inspect" });
  const t1 = lastThread(w1), st1 = t1.turns[0].steps.map((s) => s.label), q2 = w1.log.main[1].messages, a2 = q2.find((m) => m.tool_calls?.length === 3);
  const tr2 = q2.slice(q2.indexOf(a2) + 1, q2.indexOf(a2) + 4);
  check("compact run: one call per turn; the other calls get a role \"tool\" Skipped reply each, in order, so every request stays valid",
    w1.log.toolRuns.map((r) => `${r.name}:${r.args.path || ""}`).join() === "read_file:Program/a.mjs,read_file:Program/c.mjs" && tr2.map((m) => m.tool_call_id).join() === a2.tool_calls.map((c) => c.id).join()
      && tr2[1].content === SKIP_MSG && tr2[2].content === SKIP_MSG && tr2[0].content.startsWith("made-up read_file") && w1.log.main.every((r) => validOrder(r.messages)), JSON.stringify(w1.log.toolRuns));
  const q3 = w1.log.main[2].messages, q4 = w1.log.main[3].messages;
  check("compact run: save_note plus one other tool both run; the note is shown from the next request on, never saved in the thread",
    st1.includes("Saved note: a.mjs") && q3.some((m) => String(m.content).includes(`${NOTES_HEAD}\n- a.mjs: line 12 sets X = 3`)) && q4.some((m) => String(m.content).includes(NOTES_HEAD))
      && !JSON.stringify(t1.messages).includes(NOTES_HEAD) && st1.some((l) => /^Skipped 2 extra tool calls/.test(l)), st1.join(" | "));
  check("compact run: a tool not on the compact list is refused, not run (run_suite)", !w1.log.toolRuns.some((r) => r.name === "run_suite") && q4.some((m) => m.role === "tool" && /run_suite is not available in compact mode/.test(m.content)), "");
  check("compact run: the brain line says compact mode; the compact prompt and tools are what the Coder gets; recall says top 2",
    st1.some((l) => /16,384 context, 12,288 for the prompt · compact mode\)/.test(l)) && w1.log.main[0].messages[0].content === compactSystemPrompt("inspect", MADE_UP_RULES, demo, { rounds: 28 })
      && w1.log.main[0].toolNames.join(",") === names(ti) && w1.log.main[0].messages[1].content.includes("(pre-flight, top 2)"), st1[0]);

  // ---- the round-1 overflow of Dec 8 (3 big reads on a 16k budget, an 11.5k-character recall) ----
  const bigRecall = "— 09_LOGBOOK.md (made up), from line 1\n" + "r".repeat(11500);
  const w2 = mockWorld({ nCtx: 16384, script: (n) => (n === 1 ? { calls: [["read_file", { path: "Program/a.mjs" }], ["read_file", { path: "Program/b.mjs" }], ["read_file", { path: "Program/c.mjs" }]] } : {}),
    tool: (name, args) => ({ content: fileOut(args.path, 1, 9900) }) });
  w2.io.recall = async () => bigRecall; w2.io.readAgents = () => agents;
  await runMock(w2, { task: "T".repeat(1028), mode: "inspect" });
  const t2 = lastThread(w2), q22 = w2.log.main[1];
  const fresh2 = q22?.messages.filter((m) => m.role === "tool") || [];
  check(`compact run: the round-1 overflow no longer forces the report before a read is seen (peak ${Math.round((100 * t2.turns[0].context.peak) / t2.turns[0].context.budget)}% of 12,288)`,
    w2.log.main.length >= 2 && q22.tools && fresh2[0]?.content.startsWith("File: D:\\Demo\\Program/a.mjs") && !fresh2[0].content.startsWith("[Pruned") && fresh2[0].content.length <= COMPACT.toolCap + 60
      && !w2.log.main.some((r) => r.messages.some((m) => /Stop using tools/.test(m.content))) && t2.turns[0].status === "done" && t2.turns[0].context.peak < 0.72 * 12288, JSON.stringify(t2.turns[0].context));
  // round after round of reads on an 8k window: pruning keeps the newest whole and never locks the tools
  const w3 = mockWorld({ nCtx: 8192, script: (n) => (n <= 8 ? { calls: [["read_file", { path: `Program/r${n}.mjs` }]] } : {}), tool: (name, args) => ({ content: fileOut(args.path, 1, 3900) }) });
  w3.io.readAgents = () => agents;
  await runMock(w3, { task: "read many", mode: "inspect" });
  const st3 = lastThread(w3).turns[0].steps.map((s) => s.label), lastTool = (r) => r.messages.filter((m) => m.role === "tool").at(-1);
  check("compact run (8k): prunes to the last 2, then 1 result, and the newest read always reaches the Coder whole; no forced stop",
    w3.log.toolRuns.length === 8 && st3.some((l) => /keeping the last [12] tool results/.test(l)) && !st3.some((l) => /keeping the last 4/.test(l))
      && w3.log.main.slice(1).every((r) => r.tools && lastTool(r) && !lastTool(r).content.startsWith("[Pruned")) && !w3.log.main.some((r) => r.messages.some((m) => /Stop using tools/.test(m.content))), st3.filter((l) => /Pruned/.test(l)).join(" | "));

  // ---- over 24k: nothing changes ----
  const w4 = mockWorld({ nCtx: 32768, script: (n) => (n === 1 ? { calls: [["read_file", { path: "Program/a.mjs" }], ["read_file", { path: "Program/b.mjs" }]] } : {}) });
  await runMock(w4, { task: "look around", mode: "inspect" });
  const st4 = lastThread(w4).turns[0].steps.map((s) => s.label), q41 = w4.log.main[0];
  check("over 24k: the same prompt, tools, recall and calls as before (no compact mode, no notes, no skips)",
    q41.messages[0].content === systemPrompt("inspect", MADE_UP_RULES) && q41.toolNames.join(",") === names(READ_TOOLS) && q41.messages[1].content.includes("(pre-flight, top 5)")
      && w4.log.toolRuns.length === 2 && !st4.some((l) => /compact mode/.test(l)) && !w4.log.main.some((r) => r.messages.some((m) => String(m.content).includes(NOTES_HEAD) || m.content === SKIP_MSG)), st4[0]);
  const w5 = mockWorld({ nCtx: 32768, script: (n) => (n === 1 ? { calls: [1, 2, 3, 4, 5, 6].map((i) => ["read_file", { path: `Program/p${i}.mjs` }]) } : {}), tool: (name, args) => ({ content: fileOut(args.path, 1, 9000) }) });
  await runMock(w5, { task: "six reads", mode: "inspect" });
  const st5 = lastThread(w5).turns[0].steps.map((s) => s.label);
  check("over 24k: pruning is as before (the last 4, then 2 tool results)", w5.log.toolRuns.length === 6 && st5.some((l) => /keeping the last [42] tool results/.test(l)) && !st5.some((l) => /keeping the last 1 tool/.test(l)), st5.filter((l) => /Pruned/.test(l)).join(" | "));

  // ---- the tune (Dec 8, 2026): more rounds, no repeat reads, the save_note tip ----
  check("tune: compactMaxRounds gives Inspect 28 and Build 36, and never lowers a higher cap",
    compactMaxRounds("inspect", 16) === 28 && compactMaxRounds("build", 24) === 36 && compactMaxRounds("inspect", 40) === 40 && compactMaxRounds("build", 50) === 50 && compactMaxRounds("inspect") === 28, "");
  check("tune: the compact run's header and prompt say 28 rounds; a run over 24k keeps 16",
    w1.log.main[0].messages[1].content.includes("Inspect mode, up to 28 tool rounds") && w4.log.main[0].messages[1].content.includes("Inspect mode, up to 16 tool rounds") && !w4.log.main.some((r) => r.messages.some((m) => String(m.content).includes(WRAP_LINE))), "");
  const g = new CompactLoopGuard();
  g.recordRead("Program/x.mjs", 1, 80, 900, "s1", "c1");
  const gIn = g.checkRead("program\\X.mjs", 1, 50, "s1"), gSame = g.checkRead("PROGRAM/x.mjs", 1, 80, "s1"), gDef = g.checkRead("Program\\x.mjs", undefined, undefined, "s1"), gNew = g.checkRead("Program/x.mjs", 260, 330, "s1"), gOver = g.checkRead("Program/x.mjs", 40, 100, "s1");
  check("tune: a read inside lines already returned is skipped (1-50 or 1-80 after 1-80, any case, / or \\); a new or longer range reads",
    gIn === "Skipped repeat read: you already read program\\X.mjs lines 1-80 in this run. Use search_code with a specific keyword or read a different line range." && !!gSame && !!gDef && gNew === null && gOver === null, gIn);
  g.invalidateFile("PROGRAM\\X.MJS");
  const gAfterEdit = g.checkRead("Program/x.mjs", 1, 80, "s1");
  g.recordRead("Program/x.mjs", 1, 80, 900, "s1", "c2");
  const gChanged = g.checkRead("Program/x.mjs", 1, 80, "s2"), gChangedAgain = g.checkRead("Program/x.mjs", 1, 80, "s1");
  g.recordRead("Program/y.mjs", 300, 330, 330, "t", "c3");
  const gEof = g.checkRead("Program/y.mjs", 310, 400, "t"), gGone = g.checkRead("Program/y.mjs", 310, 400, "t", () => false);
  check("tune: re-read allowed after edit_file/write_file (invalidateFile), after the file changes on disk, and once the read was pruned; a slice that reached the end covers what follows",
    gAfterEdit === null && gChanged === null && gChangedAgain === null && !!gEof && gGone === null, JSON.stringify([gAfterEdit, gChanged, gEof, gGone]));
  const gctx = { compact: true, readLines: COMPACT.readLines, readMaxLines: COMPACT.readMaxLines, readChars: 3600, allowDesk: false, mode: "inspect", notes: new CompactNotes(), compactGuard: new CompactLoopGuard() };
  const leaveG = enterProject(SP), gr = await runTool("read_file", { path: big, start_line: 1, end_line: 80 }, gctx), [ga, gb] = range(gr.content);   // the read and its guard, in the throwaway project
  afterTool(gctx, "read_file", { path: big, start_line: 1, end_line: 80 }, gr, "r1");
  const live = [{ role: "tool", tool_call_id: "r1" }], other = big.replace(/\\/g, "/").toUpperCase();
  const sk = guardRead(gctx, { path: other, start_line: 1, end_line: gb }, live), rest = guardRead(gctx, { path: big, start_line: gb + 1, end_line: 80 }, live), whole = guardRead(gctx, { path: big, start_line: 1, end_line: 80 }, live);
  const pruned = guardRead(gctx, { path: big, start_line: 1, end_line: gb }, [{ role: "tool", tool_call_id: "r1", pruned: true }]);
  leaveG();
  check(`tune: a read cut short by the character cap (asked 1-80, got ${ga}-${gb}) records only the lines it returned`,
    ga === 1 && gb < 80 && !!sk && sk.content.includes(`lines 1-${gb} in this run`) && /^🔁 Skipped repeat read of /.test(sk.label) && rest === null && whole === null && pruned === null, JSON.stringify([gb, sk, rest, whole]));
  const n2 = new CompactLoopGuard(), seq = [["read_file", 0], ["search_code", 0], ["list_dir", 0], ["read_file", 0], ["save_note", 1], ["read_file", 1], ["search_code", 1], ["read_file", 1], ["read_file", 1], ["read_file", 1]].map(([t, c]) => n2.noteToolResult(t, c));
  check("tune: the save_note tip comes after 3 reads/searches with no notes, resets on save_note, and comes again after 4 more",
    seq.map((s) => (s ? "T" : "-")).join("") === "---T----T-" && seq[3] === NOTE_NUDGE, seq.map((s) => (s ? "T" : "-")).join(""));
  const mockRead = (name, a) => { if (name !== "read_file") return { content: "Searched: 3 matches." }; const s = Number(a.start_line) || 1, e = Number(a.end_line) || s + 79; return { content: `File: D:\\Demo\\${a.path} (lines ${s}-${e} of 900)\n` + `${s}| ${"z".repeat(70)}\n`.repeat(e - s + 1) }; };
  const plan6 = [null, ["read_file", { path: "Program/zz_mock.mjs" }], ["read_file", { path: "program\\ZZ_MOCK.mjs", start_line: 1, end_line: 50 }], ["search_code", { pattern: "x" }], ["read_file", { path: "Program/zz_mock.mjs", start_line: 200, end_line: 260 }]];
  const w6 = mockWorld({ nCtx: 16384, tool: mockRead, script: (n) => (plan6[n] ? { calls: [plan6[n]] } : {}) });
  await runMock(w6, { task: "audit", mode: "inspect" });
  const st6 = lastThread(w6).turns[0].steps.map((s) => s.label), lastT = (i) => w6.log.main[i].messages.filter((m) => m.role === "tool").at(-1), asstOf = (i) => w6.log.main[i].messages.filter((m) => m.tool_calls).at(-1);
  check("tune: a mock compact run answers the repeat read with the Skip and puts the tip on the 3rd read/search, each as the tool reply paired with its tool_call_id",
    w6.log.toolRuns.length === 3 && lastT(2).content.startsWith("Skipped repeat read: you already read") && lastT(2).tool_call_id === asstOf(2).tool_calls[0].id
      && lastT(4).content.endsWith(NOTE_NUDGE) && lastT(4).content.length <= COMPACT.toolCap && lastT(4).tool_call_id === asstOf(4).tool_calls[0].id && !lastT(3).content.includes(NOTE_NUDGE)
      && st6.some((l) => /^Skipped repeat read of .*zz_mock\.mjs \(lines 1-50\)$/i.test(l)) && w6.log.main.every((r) => validOrder(r.messages)), st6.join(" | "));
  const w7 = mockWorld({ nCtx: 16384, script: (n) => ({ calls: [["list_dir", { path: `Program/d${n}` }]] }) });
  await runMock(w7, { task: "long audit", mode: "inspect" });
  const all7 = w7.log.main.flatMap((r) => r.messages.map((m) => String(m.content)));
  check("tune: a compact run uses all 28 rounds; the 2-rounds-left reminder adds the report rule; the force says 28",
    w7.log.toolRuns.length === 28 && all7.some((c) => c.startsWith("Wrap-up: 2 tool rounds left") && c.endsWith(WRAP_LINE)) && all7.some((c) => c.includes("You have used all 28 tool rounds")), w7.log.toolRuns.length);
  const cutTip = compactResult("q".repeat(9000), NOTE_NUDGE);
  check("tune: a cut result keeps the tip and stays inside the compact cap", cutTip.length <= COMPACT.toolCap && cutTip.endsWith(NOTE_NUDGE) && cutTip.includes("more characters cut"), cutTip.length);

  // ---- the auto guards (Dec 8, 2026): workshop_selftest_compact2.mjs ----
  await compactGuardTests(check, { user, msgs, big, sp: SP, mockRead, w4, w5, validOrder });

  // ---- the pinned hashes (workshop_selftest_final.mjs) ----
  const finalSrc = readFileSync(path.join(HERE, "workshop_selftest_final.mjs"), "utf8");
  const H = [...finalSrc.matchAll(/=== "([0-9a-f]{64})"/g)].map((m) => m[1]);        // the three pins, as that file has them on this install
  check("compact: the pinned prompt and tool hashes are still the ones workshop_selftest_final.mjs checks, and that file still checks them",
    sha(systemPrompt("build", "RULES-X")) === H[0] && sha(systemPrompt("inspect", "RULES-X")) === H[1] && sha(JSON.stringify([...READ_TOOLS, ...BUILD_TOOLS])) === H[2] && H.length === 3, sha(systemPrompt("build", "RULES-X")));
}

export { compactTests };
