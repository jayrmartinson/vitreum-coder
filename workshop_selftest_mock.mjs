// workshop_selftest_mock.mjs — 11. the self-test: the made-up Coder, tools and disk used by the other parts
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import path from "node:path";
import { FOLD_PROMPT, charsOf } from "./workshop_window.mjs";
import { runTask } from "./workshop_run.mjs";

const REPORT = "## 1. Summary (in Plain Words)\nAll good.\n## 2. What Was Read / Changed (with Archive Paths & Diffs)\nx\n## 3. Tests & Verification Results\nx\n## 4. Decisions or Next Steps for Riley & Advisor\nNothing.";
function mockWorld({ nCtx = 32768, script, tool, threads = new Map(), foldText } = {}) {
  const log = { requests: [], main: [], folds: [], summaries: [], records: [], toolRuns: [] };
  const io = {
    brainInfo: async () => ({ ok: true, model: "pretend-coder.gguf", ctx: nCtx }),
    recall: async () => "— 09_LOGBOOK.md (made up), from line 1\nmade-up recall",
    readAgents: () => "(made-up Demo rules for the self-test)",
    readThread: (id) => { if (!threads.has(id)) throw new Error("not found"); return JSON.parse(threads.get(id)); },
    saveThread: (t) => threads.set(t.id, JSON.stringify(t)),
    appendRecord: (id, entries) => log.records.push(...entries),
    hasRecord: () => true,
    writeSummary: (id, text) => log.summaries.push({ id, text }),
    now: () => new Date("2026-11-18T19:30:00"),
    runTool: async (name, args, ctx) => { log.toolRuns.push({ name, args }); return tool ? tool(name, args, ctx) : { content: `made-up ${name} output` }; },
    chat: async (messages, tools, ctx, opts) => {
      const real = Math.ceil((charsOf(messages) + (tools ? JSON.stringify(tools).length : 0)) / 3.2);
      const req = { messages, tools: !!tools, toolNames: (tools || []).map((t) => t.function.name), real };
      log.requests.push(req);
      if (messages[0].content === FOLD_PROMPT) { log.folds.push(req); return { text: foldText ?? "## Current Goal\nPort the made-up change.\n## Decisions & Dead Ends\n- tried A, rolled back\n## Open Next Steps\n- run the tests", toolCalls: [], usage: { prompt: real } }; }
      log.main.push(req);
      const r = (tools && script) ? script(log.main.length, messages) : {};
      return { text: r.text ?? (r.calls ? "" : REPORT), reasoning: r.reasoning || "", toolCalls: (r.calls || []).map((c, i) => ({ id: `m${log.main.length}_${i}`, type: "function", function: { name: c[0], arguments: JSON.stringify(c[1] || {}) } })), usage: { prompt: real }, cutOff: false };
    },
  };
  return { io, log, threads };
}
const runMock = (w, job) => runTask({ mode: "build", allowDesk: false, pins: [], ...job }, () => {}, new AbortController().signal, w.io);
const lastThread = (w) => JSON.parse([...w.threads.values()].pop());
const fileOut = (path, n, size) => `File: D:\\Demo\\${path} (lines 1-250 of 900)\n` + `${n}| ${"x".repeat(60)}\n`.repeat(Math.ceil(size / 66)).slice(0, size);

export { REPORT, fileOut, lastThread, mockWorld, runMock };
