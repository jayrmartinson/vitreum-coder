// workshop_consts.mjs — settings that every part shares: ports, folders, caps, the page token
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import path from "node:path";
import crypto from "node:crypto";
import { CONFIG } from "./workshop_config.mjs";

const W = path.win32;                         // the Demo lives on Windows; the fence always reasons in Windows paths
// ports and folders come from the settings (workshop_config.mjs); with the Demo's settings they are exactly as before:
// lead 28506, brain http://127.0.0.1:28505, D:\Demo, Program, Workshop, Archive, Workshop\Sessions
// --port=NNNN (Day 3B) runs the Lead on another port for this start only (the self-test's fresh-folder boot uses it)
const portArg = () => { const a = process.argv.find((x) => /^--port=\d{4,5}$/.test(x)); const n = a ? Number(a.slice(7)) : 0; return n >= 1024 && n <= 65535 ? n : null; };
const PORT = portArg() ?? CONFIG.leadPort;
const BRAIN = CONFIG.backend.baseUrl;
const BRAIN_PORT = Number(new URL(BRAIN).port) || (new URL(BRAIN).protocol === "https:" ? 443 : 80);
const DEMO = CONFIG.root;
const PROGRAM = W.join(DEMO, CONFIG.folders.code);
const WORKSHOP = W.join(DEMO, CONFIG.folders.app);
const WORKSHOP_FWD = WORKSHOP.replace(/\\/g, "/");
const ARCHIVE = W.join(DEMO, CONFIG.folders.archive);
const SESSIONS = W.join(WORKSHOP, "Sessions");
// lowercase prefixes used to recognise test files and the demo check (were spelled out as "d:\demo\program\tests\")
const PROGRAM_TESTS_LOW = W.join(PROGRAM, "tests").toLowerCase() + "\\";
const WORKSHOP_TESTS_LOW = W.join(WORKSHOP, "tests").toLowerCase() + "\\";
const HOUSE_CHECK_LOW = W.join(PROGRAM, "house_check.mjs").toLowerCase();
const escRx = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ROOT_PREFIX_RE = new RegExp("^" + escRx(DEMO) + "\\\\", "i");               // "D:\Demo\" at the start, any case
const ROOT_PREFIX_FWD_RE = new RegExp("^" + escRx(DEMO.replace(/\\/g, "/")) + "/", "i");
const OWNER = CONFIG.ownerName || "you";
const MAX_ROUNDS_BUILD = 24;                   // tool rounds per turn, by mode
const MAX_ROUNDS_INSPECT = 16;
const MAX_TOKENS = 16384;                      // the most room kept for the Coder's answer (64k windows and up)
// the Coder's answer room by its real window n_ctx (Dec 8, 2026): a quarter of it, 1,024 at least, MAX_TOKENS at most, never
// more than half of a tiny window; promptBudget = n_ctx - this (workshop_window.mjs), and every Coder request asks for it as
// max_tokens (workshop_coder.mjs), so the two always add up to the window. An unknown window counts as 32k here.
const outputBudgetOf = (nCtx) => { const n = Number(nCtx) > 0 ? Number(nCtx) : 32768; return Math.min(MAX_TOKENS, Math.max(1024, Math.floor(n / 4)), Math.floor(n / 2)); };
const PRUNE_AT = 0.72, SLIDE_AT = 0.82, SLIDE_TO = 0.48, WRAP_AT = 0.88, FORCE_AT = 0.93;   // shares of promptBudget
const KEEP_TOOL_RESULTS = 4;                   // Tier 1 keeps the last 4 tool results whole (counted one by one, not by round:
const KEEP_TOOL_RESULTS_MIN = 2;               // the Coder fires 3-7 calls a round), and down to the last 2 if still over 72%
const DESK_MAX_TOKENS = 600, INDEX_LINES = 12; // the Thread Desk, and its turn index
const READ_MAX_LINES = 450, READ_MAX_CHARS = 36000;
const OUT_CAP = 8000;                          // search_code and run_test output (head + tail)
const TOOL_MSG_CAP = 40000;
const WORKSHOP_MEM = { indexDir: "Index", indexPaths: ["Shelf/*.md"], hybrid: true, rerank: true, rerankTop: 20, results: 5 };
const IS_WIN = process.platform === "win32";
const BRAIN_OWNED = process.argv.includes("--brain-owned");
const TOKEN = crypto.randomBytes(24).toString("hex");

export { ARCHIVE, BRAIN, BRAIN_OWNED, BRAIN_PORT, CONFIG, DESK_MAX_TOKENS, FORCE_AT, DEMO, HOUSE_CHECK_LOW, INDEX_LINES, IS_WIN, KEEP_TOOL_RESULTS, KEEP_TOOL_RESULTS_MIN, MAX_ROUNDS_BUILD, MAX_ROUNDS_INSPECT, MAX_TOKENS, OUT_CAP, outputBudgetOf, OWNER, PORT, PROGRAM, PROGRAM_TESTS_LOW, PRUNE_AT, READ_MAX_CHARS, READ_MAX_LINES, ROOT_PREFIX_FWD_RE, ROOT_PREFIX_RE, SESSIONS, SLIDE_AT, SLIDE_TO, TOKEN, TOOL_MSG_CAP, W, WORKSHOP, WORKSHOP_FWD, WORKSHOP_MEM, WORKSHOP_TESTS_LOW, WRAP_AT };
