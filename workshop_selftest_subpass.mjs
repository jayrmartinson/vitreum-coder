// workshop_selftest_subpass.mjs — self-tests for workshop_subpass.mjs (plan_task, complete_step, inspect_subpass).
import os from "node:os";
import path from "node:path";
import { CompactNotes } from "./workshop_compact.mjs";
import { inProject, scratchProject } from "./workshop_selftest_compact2.mjs";
import { MAX_PLANNED_ROUNDS, SUBPASS_NAMES, SUBPASS_TOOLS, runSubpassTool } from "./workshop_subpass.mjs";

async function subpassTests(check) {
  check("subpass: exports 3 tools (plan_task, complete_step, inspect_subpass) with valid schemas",
    SUBPASS_TOOLS.length === 3 && ["plan_task", "complete_step", "inspect_subpass"].every((n) => SUBPASS_NAMES.has(n)), "");

  const ctx = { mode: "build", allowDesk: false, maxRounds: 24, notes: new CompactNotes() };
  const badPlan = await runSubpassTool("plan_task", { steps: ["only one"] }, { ctx, io: {} });
  check("subpass: plan_task rejects <2 steps", !!badPlan.usageError, badPlan.content);

  const okPlan = await runSubpassTool("plan_task", { steps: ["Write parser", "Write runner", "Write tests"] }, { ctx, io: {} });
  check("subpass: plan_task registers steps, extends maxRounds (capped at 64), and pins [Plan Progress]",
    okPlan.ok === true && ctx.maxRounds === 34 && ctx.maxRounds <= MAX_PLANNED_ROUNDS && ctx.notes.formatBlock().includes("[ ] 1. Write parser"),
    `maxRounds=${ctx.maxRounds}`);

  const s1 = await runSubpassTool("complete_step", { step: 1, summary: "bench_gguf.mjs ready" }, { ctx, io: {} });
  check("subpass: complete_step marks step 1 done, updates pinned note, and names step 2",
    s1.ok === true && s1.content.includes("Next step (2/3): Write runner") && ctx.notes.formatBlock().includes("[x] 1. Write parser"), s1.content);

  let chatCalls = 0;
  const fakeIo = { chat: async (msgs, tools) => { chatCalls++; return { text: `- L1: export const X = 42; (tools=${tools === null})` }; } };
  const outsidePath = path.join(os.tmpdir(), "outside-fence-secret.txt");
  const blocked = await runSubpassTool("inspect_subpass", { path: outsidePath, question: "what is inside?" }, { ctx, io: fakeIo });
  check("subpass: inspect_subpass enforces fence on outside paths without calling io.chat",
    blocked.blocked === true && chatCalls === 0, blocked.content);

  // a real read inside the fence on any install (the Demo's or a fresh public one): the self-test's throwaway project in the
  // temp folder (workshop_selftest_compact2.mjs), which holds a copy of workshop_compact.mjs
  const sp = scratchProject();
  const okSub = await inProject(sp, () => runSubpassTool("inspect_subpass", { path: path.join(sp.work, "workshop_compact.mjs"), question: "What is COMPACT_MAX_CTX?", start_line: 1, end_line: 48 }, { ctx, io: fakeIo }));
  check("subpass: inspect_subpass runs isolated io.chat(msgs, null) and pins fact into ctx.notes",
    okSub.ok === true && chatCalls === 1 && okSub.content.includes("tools=true") && ctx.notes.formatBlock().includes("sub:"), okSub.content.slice(0, 140));
}

export { subpassTests };
