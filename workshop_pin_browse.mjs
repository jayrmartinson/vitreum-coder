// workshop_pin_browse.mjs — "Browse…" in the Pin a file popover (Nov 23, 2026). Part of the Workshop Lead.
//   POST /api/pin/browse   { typed, allowDesk } -> { ok: true, pin } | { ok: false, error } | { cancelled: true } | { supported: false }
// The computer's own file picker (the same one the wizard and Settings → LoRA use: workshop_wizard_browse.mjs, kind
// "file", any file) opens in the folder of the path typed in the box when that path passes the fence, else at the
// workspace root, so it never starts inside a private folder. The file picked goes through the very fence() call a turn
// makes on its pins (workshop_run.mjs), with the same Desk rule as /api/run: refused, the answer is the same words that
// turn would show ("Pin … not attached: <reason>") and nothing is pinned; allowed, it comes back as the pin the page
// adds — workspace-relative with forward slashes (rel(): Program/home.mjs), or the full path if it lives elsewhere.
// No new rule: this only asks the existing fence earlier than the turn does (the turn still asks again).
import { statSync } from "node:fs";
import path from "node:path";

const W = path.win32;
// where the picker opens: the typed path's folder (or the folder itself) if it passes the fence and is there, else the root
function startDir(typed, { fence, root, allowDesk, isDir = (p) => { try { return statSync(p).isDirectory(); } catch { return null; } } }) {
  const s = typeof typed === "string" ? typed.trim().replace(/:(\d+)(?:-(\d+))?$/, "") : "";      // a :start-end range is not part of the path
  if (!s) return root;
  let abs; try { abs = fence(s, { allowDesk }); } catch { return root; }
  for (let p = abs, i = 0; p && i < 2; p = W.dirname(p), i++) {
    const d = isDir(p);
    if (d === true) return p;
    if (d === false) return W.dirname(p);                                         // a file: its folder
  }
  return root;
}
async function pinBrowse(b, { browse, fence, rel, FenceError, root, allowDesk, isDir }) {
  const r = await browse("file", startDir(b && b.typed, { fence, root, allowDesk, isDir }));
  if (!r || !r.path) return r || { supported: false };
  try { return { ok: true, pin: rel(fence(r.path, { allowDesk })) }; }
  catch (e) { if (e instanceof FenceError) return { ok: false, error: `Pin ${r.path} not attached: ${e.message}` }; throw e; }
}

export { pinBrowse, startDir };
