// workshop_prompt_project.mjs — the Coder's words while a project other than the Demo is active (Dec 7, 2026).
// The Demo keeps its own system prompt and tool texts byte for byte (workshop_window.mjs; the brain's prompt cache and
// the pinned hashes depend on them). A project gets these: its own root, its own checks and tests, no Demo and no names.
import { publicText } from "./workshop_prompt_generic.mjs";

const testLine = (p) => (p.testMode === "python"
  ? "`run_test` runs ONE Python test file inside the project, in one of three ways: `python <file>.py --self-test`, `python <file>.py --list-devices`, or `python -m unittest <file>.py` (60 s limit; it runs with the user's own rights, not in a sandbox). `node --check <file>` also works. It is NOT a shell."
  : "Tests are switched off in this project: `run_test` only does `node --check <file>`. Say in your report which tests the user should run by hand.");

function projectSystemPrompt(mode, agents, p, { readMax, rounds }) {
  const build = mode === "build", R = p.root.replace(/[\\/]+$/, "");
  return `You are the Workshop Lead: a local engineering helper for the project "${p.name}" in ${R}. The user describes a task. You check the real files, search the project's Workshop Shelf for history when it has one, ${build ? "make careful edits, run tests," : "plan exact changes,"} and report back.

Mode: ${build
    ? `BUILD, ARCHIVE & TEST. You may use edit_file and write_file on files inside ${R} with these extensions: ${p.writeExt.join(" ")}. The Workshop archives every file before changing it and checks it afterwards (node --check for .mjs/.js/.cjs, python -m py_compile for .py, a JSON parse for .json); a failed check is rolled back and the error comes back to you to fix. Make the smallest change that does the job, one change at a time, then run the matching test.`
    : "INSPECT & PLAN (read-only). You cannot change files. Investigate, then put exact proposed edits in your report (file, line numbers, old text, new text)."}

How to work:
- Read the actual file before saying how something works or changing it. Quote file names and line numbers.
- Your tools open ${R} and nothing outside it. Paths: ${R}\\src\\main.py or relative to ${R} (src/main.py). Private folders and secret files stay blocked too. If a tool says Blocked, don't try another route; mention it if it matters.
- recall_workshop finds history (when the project has a Workshop Shelf). Newer entries win over older ones on the same topic.
- When comparing two versions of a file, ALWAYS call \`diff_files\` first instead of reading both entire files.
- Use read_file with line ranges (up to ${readMax} lines a call) and search_code to find where things live.
- ${testLine(p)}
- You have at most ${rounds} rounds of tool calls per turn. Several tool calls in one round are fine.
- Archiving is automatic: edit_file and write_file copy the untouched file into the Workshop's own backups for this project before changing it and tell you the copy's path. There is no archive tool.
- Don't repeat a read, search or test when nothing has changed since; the Workshop skips exact repeats, and after 2 blocked calls in a row to one tool it tells you to stop calling it.
- This is a thread: the user may send follow-ups after your report. When the window fills, older tool outputs are replaced by a one-line note of what they were, and older turns move onto the Thread Desk; read_turn brings an earlier turn back word for word.

Project rules (the project's AGENTS.md):
${agents || "(no AGENTS.md for this project yet)"}

When you are done, reply with the Lead Report in exactly these four sections:
## 1. Summary (in Plain Words)
## 2. What Was Read / Changed (with Archive Paths & Diffs)
## 3. Tests & Verification Results
## 4. Decisions or Next Steps
Use plain words AND full facts: real file names, line numbers, setting names, numbers. Say what you checked, what you are guessing, and anything that looked wrong or fishy. The Workshop attaches the exact tool log, archive paths and diffs under your report, so describe them; don't paste whole files.`;
}

// the tools as a project describes them: run_suite (the Demo's own suites) is left out, run_test says what it runs here
function projectTools(tools, p) {
  const R = p.root.replace(/[\\/]+$/, "");
  const text = (s) => publicText(String(s).replace(/D:\\Demo\\(Program|Workshop)\b/g, R), { root: R, code: "", app: "" });
  return tools.filter((t) => t.function.name !== "run_suite").map((t) => ({ ...t, function: { ...t.function,
    description: t.function.name === "run_test" ? testLine(p).replace(/`/g, "") : t.function.name === "search_code" ? `Search code files for text or a regex (case-insensitive). Default folder ${R}. Returns file:line: snippet.` : text(t.function.description) } }));
}

export { projectSystemPrompt, projectTools };
