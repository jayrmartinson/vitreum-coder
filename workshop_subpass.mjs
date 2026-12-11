// workshop_subpass.mjs — Plan-and-Execute task splitter + fresh-context inspect_subpass reader.
// Runs sequentially on the already-loaded local llama-server (zero extra VRAM, zero Docker).
import { statSync } from "node:fs";
import { fence, rel } from "./workshop_fence.mjs";
import { readNumbered, toolList } from "./workshop_tools.mjs";

const T = (name, description, properties, required) => ({
  type: "function",
  function: { name, description, parameters: { type: "object", properties, required } },
});

const SUBPASS_TOOLS = [
  T(
    "plan_task",
    "For multi-file or complex builds, register a concrete 2-8 step plan BEFORE editing. Pins [Plan Progress] in view and grants +6 bonus tool rounds per step (up to 64 total) so you can finish one piece at a time.",
    { steps: { type: "array", items: { type: "string" }, description: "2 to 8 short, concrete steps (one file or edit group each)." } },
    ["steps"]
  ),
  T(
    "complete_step",
    "Mark a planned step done with a 1-line summary (exact file path + key exports/changes) so [Plan Progress] stays current before moving to the next step.",
    { step: { type: "integer", description: "1-based step number from plan_task." }, summary: { type: "string", description: "1-line summary of what was completed and verified." } },
    ["step", "summary"]
  ),
  T(
    "inspect_subpass",
    "Run a fresh, blank-context read pass on a large file or folder using the local model to extract tight, line-numbered facts into [Verified Notes] without filling the main context window.",
    {
      path: { type: "string", description: "File or directory path inside the workspace." },
      question: { type: "string", description: "Specific question or symbols/sections to extract." },
      start_line: { type: "integer", description: "Optional 1-based start line for a file (default 1)." },
      end_line: { type: "integer", description: "Optional 1-based end line for a file (default start+449)." },
    },
    ["path", "question"]
  ),
];

const SUBPASS_NAMES = new Set(SUBPASS_TOOLS.map((t) => t.function.name));
const MAX_PLANNED_ROUNDS = 64;
const BONUS_PER_STEP = 6;

function formatPlanNote(plan) {
  const lines = plan.steps.map((s, i) => {
    const done = plan.done.get(i + 1);
    return `${done ? "[x]" : "[ ]"} ${i + 1}. ${s}${done ? ` — ${done}` : ""}`;
  });
  return lines.join("\n").slice(0, 340);
}

function handlePlanTask(args, ctx, emit) {
  const raw = Array.isArray(args.steps) ? args.steps.map((s) => String(s || "").trim()).filter(Boolean) : [];
  if (raw.length < 2 || raw.length > 8) {
    return { content: "Error: plan_task needs between 2 and 8 concrete steps.", usageError: true };
  }
  ctx.plan = { steps: raw.map((s) => s.slice(0, 120)), done: new Map() };
  const targetRounds = Math.min(MAX_PLANNED_ROUNDS, Math.max(ctx.maxRounds || 24, 16 + raw.length * BONUS_PER_STEP));
  const granted = targetRounds - (ctx.maxRounds || 0);
  ctx.maxRounds = targetRounds;
  if (ctx.notes) ctx.notes.save("plan", formatPlanNote(ctx.plan));
  if (typeof emit === "function") emit({ type: "plan", steps: ctx.plan.steps, done: Object.fromEntries(ctx.plan.done) });
  return {
    ok: true,
    label: `📋 Plan registered (${raw.length} steps; round budget now ${ctx.maxRounds})`,
    content: `Plan registered (${raw.length} steps${granted > 0 ? `, +${granted} bonus rounds -> ${ctx.maxRounds} max` : ""}). Work step 1 now, verify it, then call complete_step(1, summary) before step 2.\n` +
      ctx.plan.steps.map((s, i) => `${i + 1}. ${s}`).join("\n"),
  };
}

function handleCompleteStep(args, ctx, emit) {
  if (!ctx.plan) return { content: "Error: call plan_task(steps) before complete_step.", usageError: true };
  const idx = Number(args.step);
  if (!Number.isInteger(idx) || idx < 1 || idx > ctx.plan.steps.length) {
    return { content: `Error: step must be between 1 and ${ctx.plan.steps.length}.`, usageError: true };
  }
  const summary = String(args.summary || "").trim().slice(0, 180) || "done";
  ctx.plan.done.set(idx, summary);
  if (ctx.notes) ctx.notes.save("plan", formatPlanNote(ctx.plan));
  if (typeof emit === "function") emit({ type: "plan", steps: ctx.plan.steps, done: Object.fromEntries(ctx.plan.done) });
  const nextIdx = ctx.plan.steps.findIndex((_, i) => !ctx.plan.done.has(i + 1));
  const doneCount = ctx.plan.done.size, total = ctx.plan.steps.length;
  const nextLine = nextIdx >= 0
    ? `Next step (${nextIdx + 1}/${total}): ${ctx.plan.steps[nextIdx]}`
    : `All ${total} planned steps are complete. Run final verification and write the Lead Report.`;
  return {
    ok: true,
    label: `✅ Step ${idx}/${total} done: ${summary.slice(0, 100)}`,
    content: `Step ${idx} marked done (${doneCount}/${total}).\n${nextLine}`,
  };
}

async function handleInspectSubpass(args, ctx, io) {
  const p = String(args.path || "").trim();
  const q = String(args.question || "").trim();
  if (!p || !q) return { content: "Error: inspect_subpass requires both path and question.", usageError: true };
  let abs;
  try {
    abs = fence(p, { allowDesk: ctx.allowDesk });
  } catch (e) {
    return { content: `Blocked by fence: ${e.message}`, blocked: true };
  }
  let st;
  try { st = statSync(abs); } catch (e) { return { content: `Error: cannot access ${p}: ${e.message}`, usageError: true }; }
  let body = "", span = "";
  if (st.isDirectory()) {
    const listed = toolList(abs, ctx);
    body = String(listed.content || "").slice(0, 24000);
    span = "directory listing";
  } else {
    const a = Number(args.start_line) > 0 ? Math.floor(Number(args.start_line)) : 1;
    const b = Number(args.end_line) >= a ? Math.min(Math.floor(Number(args.end_line)), a + 449) : a + 449;
    const r = readNumbered(abs, a, b, 450, 28000);
    body = r.text;
    span = `lines ${r.a}-${r.b} of ${r.total}`;
  }
  const subMsgs = [
    { role: "system", content: "You are a concise, read-only code inspector. Answer strictly from the provided text with exact line numbers, symbol names, and values. Maximum 10 bullet points, under 1200 characters. Never invent lines." },
    { role: "user", content: `Target: ${rel(abs)} (${span})\nQuestion: ${q}\n\n---\n${body}` },
  ];
  const subCtx = { ...ctx, maxTokens: 900, emit: () => {}, thinking: "" };
  const r = await io.chat(subMsgs, null, subCtx);
  const answer = String((r && r.text) || "").trim() || "(subpass returned no summary)";
  if (ctx.notes) {
    const noteKey = `sub:${rel(abs).slice(-28)}`;
    ctx.notes.save(noteKey, `${rel(abs)} (${span}): ${answer.replace(/\s+/g, " ").slice(0, 260)}`);
  }
  return {
    ok: true,
    label: `🔎 Sub-reader inspected ${rel(abs)} (${span})`,
    content: `[inspect_subpass: ${rel(abs)} (${span})]\n${answer}`,
  };
}

async function runSubpassTool(name, args, { ctx, io, emit }) {
  if (name === "plan_task") return handlePlanTask(args, ctx, emit);
  if (name === "complete_step") return handleCompleteStep(args, ctx, emit);
  if (name === "inspect_subpass") return handleInspectSubpass(args, ctx, io);
  return null;
}

export { MAX_PLANNED_ROUNDS, SUBPASS_NAMES, SUBPASS_TOOLS, runSubpassTool };
