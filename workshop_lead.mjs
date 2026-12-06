// workshop_lead.mjs — the Workshop Lead (Nov 18, 2026)
//
// You paste a task (often written with a cloud assistant). The local Coder (by default llama-server on 127.0.0.1:28505,
// alias "coder") inspects the workspace's code, searches the Workshop Shelf, and in Build mode makes archived,
// syntax-checked edits. Then it writes a Lead Report you can copy back with one click. Page: http://127.0.0.1:28506
// (this PC only; both ports come from workshop_config.json).
//
// Safety lives here in the code, never in the model's good behavior:
//  - every file tool goes through fence(): allowed roots only. Private folders (and any companions' rooms named in the
//    settings) are refused by name, and that check is run again on the real path after ".." and junctions are resolved.
//    A companion's Desk folder opens only when you tick the box.
//  - there is no delete tool. Before a write or edit changes a file, the untouched file is copied to Archive\YYYY-MM-DD-workshop\HHMMSS-name.
//  - .mjs/.js/.cjs get `node --check` and .json gets JSON.parse. A failed check is rolled back from the archive copy.
//  - tests run inside Node's permission sandbox (reads: Program, Workshop, temp; writes: temp). Program\tests\ (and the
//    Workshop self-test) intentionally add --allow-child-process so DPAPI/node subprocess tests can run; Node's permission
//    model restricts the test process's own fs calls, but does not carry into child processes spawned by those tests.
//
// The Coder's window (section 5b): 24 tool rounds in Build, 16 in Inspect. Old tool outputs are stubbed in one sweep at 72%
// of the prompt budget, finished turns slide onto the Thread Desk at 82%, a wrap-up reminder comes at 88%, and the report
// is forced at 93%. The system prompt never changes within a mode (so the prompt cache holds); the time, follow-up number
// and Desk ride on your latest message only. Every message is kept word for word in Sessions\<id>.record.jsonl, and each
// thread (minus Desk-open turns) is summarized to Workshop\Shelf\20_session_<id>.md for recall.
//
// Run (from this folder):  node workshop_lead.mjs [--open] [--brain-owned]
// Self-test:               node workshop_lead.mjs --self-test
// Check paths:             echo C:\Projects\Demo\Journal | node workshop_lead.mjs --fence-check

import { readFileSync } from "node:fs";
import { fence } from "./workshop_fence.mjs";
import { startServer } from "./workshop_server.mjs";
import { selfTest } from "./workshop_selftest.mjs";

// The rest of the Lead lives in the workshop_*.mjs modules beside this file (split Nov 20, 2026, no behaviour change).
// ======================================================================================================================
if (process.argv.includes("--self-test")) selfTest().then((ok) => process.exit(ok ? 0 : 1), (e) => { console.error(e); process.exit(1); });
else if (process.argv.includes("--fence-check")) {
  const opts = { allowDesk: process.argv.includes("--desk"), write: process.argv.includes("--write") };
  const lines = readFileSync(0, "utf8").split(/\r?\n/).filter(Boolean);
  for (const p of lines) { try { fence(p, opts); console.log(`ALLOW  ${p}`); } catch (e) { console.log(`BLOCK  ${p}  — ${e.message}`); } }
} else startServer();
