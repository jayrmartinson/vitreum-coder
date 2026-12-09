// workshop_fence.mjs — 1. THE FENCE: which paths the Coder's tools may open or write
// Part of the Workshop Lead; the program starts from workshop_lead.mjs (split from one file on Nov 20, 2026).
import { existsSync, realpathSync } from "node:fs";
import { W } from "./workshop_consts.mjs";
import { FENCE as LIVE_FENCE } from "./workshop_config.mjs";

// ======================================================================================================================
// 1. THE FENCE
// ======================================================================================================================
// Who and what is private comes from the settings, read once at start and frozen (workshop_config.mjs → FENCE):
//  - companions: a folder under the root with one of these names is private; only its Desk opens, when the box is ticked
//  - a folder whose name contains one of the private folder words is private (journal, diary, dreams, vault, secrets on
//    every install, plus the Demo's own: mind, leaf, voice, attic, workings, soul, shelf, desk)
//  - a file whose name contains one of the private file words is private (code files like mind.mjs, check_pip_voice.mjs
//    and export_to_shelf.py stay readable; sealed = encrypted private files)
const CODE_FILE = /\.(mjs|js|cjs|ts|py|ps1|bat|cmd|jinja)$/i;
const WRITE_EXT = new Set([".mjs", ".js", ".cjs", ".json", ".md", ".txt", ".html", ".css"]);

class FenceError extends Error {}
const no = (why) => { throw new FenceError(why); };
const words = (seg) => seg.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const hasExt = (seg) => /\.[a-z0-9]{1,8}$/i.test(seg);

// the Workshop's own program and settings files: the Coder's tools never write them (Nov 20, 2026: every module,
// the settings, the prompt cards and the language files, not only workshop_lead.mjs)
const APP_OWN = new Set(["launch_workshop_brain.cjs", "build_workshop_shelf.mjs", "agents.md", "agents.bak.md", "workshop_config.json", "workshop_config.bak.json", "prompt_cards.json", "prompt_cards.bak.json"]);
const isAppOwn = (name) => APP_OWN.has(name) || /^workshop_.*\.mjs$/.test(name);

// One fence for one set of settings. The Lead uses the one built from its own settings (below); the self-test also
// builds one for a made-up workspace on another drive, to show every prefix comes from the root.
function makeFence(FENCE) {
  const DEMO = FENCE.root;
  const COMPANIONS = FENCE.companions, PRIVATE_DIR = FENCE.privateFolder, PRIVATE_FILE = FENCE.privateFile, WRITE_SET = FENCE.writeExt || WRITE_EXT;

  // turns what the model typed into one clean absolute Windows path, or refuses
  function lexical(p) {
    if (typeof p !== "string" || !p.trim()) no("No path was given.");
    let s = p.trim().replace(/^["']+|["']+$/g, "").replace(/\//g, "\\");
    if (/^\\[a-z]:\\/i.test(s)) s = s.slice(1);                                  // "/D:/Demo/..." → "D:\Demo\..."
    if (/[\u0000-\u001f*?"<>|]/.test(s)) no("The path has characters Windows paths don't use.");
    if (s.startsWith("\\\\")) no("Network and device paths (\\\\server, \\\\?\\) are not allowed.");
    if (/^[a-z]:(?!\\)/i.test(s)) no(`Drive-relative paths (like ${DEMO.replace(/^([a-z]:)\\/i, "$1")}) are not allowed; use ${DEMO}\\...`);
    if (s.startsWith("\\")) no(`Use a full path starting with a drive letter (${DEMO}\\...) or a path relative to ${DEMO}.`);
    for (const seg of s.split("\\").slice(/^[a-z]:$/i.test(s.split("\\")[0]) ? 1 : 0)) {
      if (!seg || seg === "." || seg === "..") continue;
      if (/[ .]$/.test(seg)) no(`A folder or file name ending in a dot or space ("${seg}") is not allowed.`);
      if (/~\d/.test(seg)) no(`Short 8.3 names ("${seg}") are not allowed; use the full name.`);
    }
    const abs = /^[a-z]:\\/i.test(s) ? W.normalize(s) : W.resolve(DEMO, s);
    if (abs.indexOf(":", 2) >= 0) no("Alternate data streams (name:stream) are not allowed.");
    return abs.replace(/\\+$/, "") || abs;
  }

  // the rules, on a clean absolute path. opts: { allowDesk, write }
  // Every prefix comes from the settings' root (D:\Demo for the Demo): D = how many parts the root has (["a:", "demo"]: 2)
  function rules(abs, opts = {}) {
    const low = abs.toLowerCase();
    const segs = low.split("\\").filter(Boolean);                                 // ["a:", "demo", ...]
    const under = (pre) => low === pre || low.startsWith(pre + "\\");
    const R = FENCE.rootLow, D = FENCE.rootDepth, APP = FENCE.appLow, inRoot = under(R);
    let root = null, start = D;                                                   // start: the first part checked for private words
    const extra = FENCE.extraRoots.find((x) => under(x.low));
    if (inRoot && segs.length > D && FENCE.allowed.includes(segs[D])) root = segs[D];   // the allowed folders under the root (code, app, notes, archive)
    else if (extra) { root = "extra"; start = extra.depth; }                        // a folder in folders.extraRoots
    else if (inRoot && FENCE.rootMarkdown && segs.length === D + 1 && segs[D].endsWith(".md")) root = "housemd";
    else if (inRoot && segs.length > D && COMPANIONS.has(segs[D])) {
      const who = abs.split("\\")[D];
      if (segs[D + 1] === "desk") {
        if (!opts.allowDesk) no(`${who}'s Desk is closed for this task (tick "Allow Desk folder access" to open it).`);
        root = "desk";
      } else no(`${who}'s folder is private to her. Only her Desk can be opened, and only when ${FENCE.owner} ticks the box.`);
    } else no(`${abs} is outside the Workshop's allowed folders (${[...FENCE.allowedNames, ...(FENCE.rootMarkdown ? [`${FENCE.root}\\*.md`] : []), ...FENCE.extraRoots.map((x) => x.path)].join(", ")}).`);
    const isArchive = root === FENCE.archiveLow;

    const inWorkshopShelf = under(APP + "\\shelf") || under(APP + "\\index");
    const original = abs.split("\\").filter(Boolean);
    for (let i = start; i < segs.length; i++) {
      const seg = segs[i], isLast = i === segs.length - 1;
      // dated backup folders (Archive\2026-11-10-dreams) are named for the change, and hold code and notes;
      // what is inside them is still checked one by one (Leaf\, SOUL.md and .sealed files stay closed)
      if (isArchive && i === D + 1 && !(isLast && hasExt(seg)) && /^\d{4}-\d{2}-\d{2}-/.test(seg)) continue;
      const asFile = isLast && hasExt(seg);
      const set = asFile ? PRIVATE_FILE : PRIVATE_DIR;
      const isCode = asFile && CODE_FILE.test(seg);
      for (const w of words(seg)) {
        if (!set.has(w)) continue;
        if (isCode && w !== "sealed") continue;                                   // journal.mjs is the program, not her journal
        if (asFile && w === "dreams" && FENCE.notes.includes(root)) continue;     // design notes about dreams, in the folders listed in folders.notes
        if (w === "shelf" && inWorkshopShelf) continue;                           // the Workshop's own engineering shelf
        if (w === "desk" && opts.allowDesk && root === "desk" && i === D + 1) continue;
        if (w === "desk" && opts.allowDesk && isArchive) continue;                // archived Desk copies, when Desk is open
        no(`"${original[i]}" is private (${w}). The Workshop never opens a protected ${w === "sealed" ? "sealed file" : w} or copies of it.`);
      }
    }
    // the brain's API key file (Day 2): read by the Lead itself to talk to a custom API, never by a tool
    if (FENCE.secretFiles.includes(low)) no("That file holds the brain's API key; the Workshop's tools never open it.");
    // the Workshop's own thread files hold every turn word for word, Desk-open turns included: no tool opens them
    // (the Lead reads and writes them itself; read_turn is the Coder's way back to an earlier turn)
    if (under(APP + "\\sessions")) no(`${FENCE.app}\\Sessions holds the Workshop's own thread records; tools don't open it. Use read_turn for an earlier turn of this thread.`);
    // Pass 5A (Nov 21, 2026): a thread deleted from the Library moves, word-for-word record and all, into
    // <archive>\deleted-threads\, so that folder is closed to the tools just like Sessions (reading, listing and searching)
    if (isArchive && segs[D + 1] === "deleted-threads") no(`${original[D]}\\deleted-threads holds deleted Workshop threads, word for word like Sessions; tools don't open it.`);
    // Multi-Project Workspaces (Dec 7, 2026): Workshop\Projects\ holds every other project's settings, threads, Shelf and
    // backups; the Lead reads and writes them itself, no tool opens them (a project.json changed by a tool could widen a fence)
    if (under(APP + "\\projects")) no(`${FENCE.app}\\Projects holds the Workshop's project records (settings, threads, Shelf, backups); tools don't open it.`);
    if (opts.write) {
      if (isArchive) no("The Archive is written only by the Workshop's own automatic backups.");
      if (under(APP + "\\index") || under(APP + "\\shelf")) no("The Workshop Shelf and its Index are built by build_workshop_shelf.mjs only.");
      if (under(APP + "\\sessions")) no("Session records are written by the Workshop Lead itself.");
      if (under(APP)) {
        const inApp = segs.slice(D + 1);                                          // the parts after Workshop\
        if (inApp.length === 1 && isAppOwn(inApp[0]))
          no(`The Workshop's own program and settings files (workshop_*.mjs, launch_workshop_brain.cjs, build_workshop_shelf.mjs, AGENTS.md, workshop_config.json, prompt_cards.json) are changed by ${FENCE.owner} only.`);
        if (inApp[0] === "locales") no(`The Workshop's language files (${FENCE.app}\\locales\\) are changed by ${FENCE.owner} only.`);
        if (inApp[0] === "bin") no(`The local engine (${FENCE.app}\\bin\\) is installed by the setup wizard only.`);
        if (inApp[0] === "skills") no(`The Workshop's built-in skills (${FENCE.app}\\skills\\) are read-only.`);
      }
      if (FENCE.noWrite.some((p) => under(p))) no(`${FENCE.noWriteNames.join(", ")} are not edited by the Workshop.`);
      const ext = W.extname(low);
      if (!WRITE_SET.has(ext)) no(`The Workshop only writes ${[...WRITE_SET].join(" ")} files (not "${ext || "no extension"}"; .bat/.ps1/.exe stay with ${FENCE.owner}).`);
    }
    return root;
  }

  // the whole fence: lexical → rules → real path (junctions, symlinks, 8.3 names) → rules again
  function fence(p, opts = {}) {
    const abs = lexical(p);
    rules(abs, opts);
    let probe = abs; const rest = [];
    while (!existsSync(probe)) { const up = W.dirname(probe); if (up === probe) break; rest.unshift(W.basename(probe)); probe = up; }
    if (!existsSync(probe)) return abs;                                           // nothing on disk yet (or not on Windows)
    let real;
    try { real = W.join(realpathSync.native(probe), ...rest); } catch { no("That path could not be resolved safely."); }
    if (real.toLowerCase() !== abs.toLowerCase()) {
      try { rules(lexical(real), opts); } catch (e) { no(`${abs} really points to ${real}: ${e.message}`); }
    }
    return real;
  }
  const fenceOk = (p, opts) => { try { fence(p, opts); return true; } catch { return false; } };
  const rel = (abs) => (abs.toLowerCase().startsWith(FENCE.rootLow + "\\") ? abs.slice(FENCE.root.length + 1).replace(/\\/g, "/") : abs.replace(/\\/g, "/"));
  return { lexical, rules, fence, fenceOk, rel };
}
// the Demo's fence, and the one in use: the Demo's, or the active project's (workshop_projects.mjs switches it). Every
// tool calls these five, so a project switch moves them all at once.
const HOUSE_FENCE = Object.freeze(makeFence(LIVE_FENCE));
let CURRENT = HOUSE_FENCE;
const setActiveFence = (f) => { CURRENT = f || HOUSE_FENCE; };
const lexical = (p) => CURRENT.lexical(p);
const rules = (abs, opts) => CURRENT.rules(abs, opts);
const fence = (p, opts) => CURRENT.fence(p, opts);
const fenceOk = (p, opts) => CURRENT.fenceOk(p, opts);
const rel = (abs) => CURRENT.rel(abs);

export { FenceError, HOUSE_FENCE, fence, fenceOk, isAppOwn, lexical, makeFence, rel, rules, setActiveFence };
