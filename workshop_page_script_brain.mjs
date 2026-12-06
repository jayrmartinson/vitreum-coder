// workshop_page_script_brain.mjs — the page's own script: Brain Profiles (Dec 5, 2026). The LCD's list of profiles (#brainPop)
// and the staged swap thrown with the knife switch. Its state (PROFILES, activeProf, swapping, pendingSwap, swapErrUntil) and
// the hooks into scene(), poll() and the switch's click stay in workshop_page_script_core.mjs; this part is sent later in the
// same <script> (workshop_page.mjs joins the parts), so core's functions call these by name once the page has loaded.
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const SCRIPT_BRAIN = String.raw`// ---- Brain Profiles (Dec 5, 2026): the LCD is a button. Its list (#brainPop) shows the profiles by group, a dot on the
// active one (the one the live brain is running). Picking another stages it and arms the knife switch ("Swap to Q4 — throw
// switch"); throwing the switch runs the swap (POST /api/brain/swap: the Lead stops only the Workshop's own brain, saves, and
// starts llama.cpp with the profile's preset). Picking the active one again lets a staged swap go ----
const PROF_BE = { llamacpp: "llama.cpp", ollama: "Ollama", lmstudio: "LM Studio", "openai-compat": "API" };
function brainPopRender() {
  const pop = $("brainPop"), busy = !!running || leadBusy;
  if (!PROFILES.length) { pop.innerHTML = "<div class='bpnote'>" + esc(t("prof.none")) + "</div>"; return; }
  const groups = [], at = {};
  PROFILES.forEach((p) => { const g = p.virtual ? t("prof.virtual") : (p.group || t("prof.ungrouped")); if (!(g in at)) { at[g] = groups.length; groups.push({ g: g, list: [] }); } groups[at[g]].list.push(p); });
  pop.innerHTML = (busy ? "<div class='bpnote'>" + esc(t("brain.swapBusy")) + "</div>" : "") + groups.map((x) => "<div class='bpgroup' role='group' aria-label='" + esc(x.g) + "'><div class='bphead' aria-hidden='true'>" + esc(x.g) + "</div>" + x.list.map((p) => {
    const on = p.id === activeProf, staged = !!pendingSwap && pendingSwap.id === p.id, off = busy || !!p.missing, sub = (p.missing ? t("prof.missing") : (PROF_BE[p.backend] || p.backend) + (p.backend === "llamacpp" ? (p.preset ? " · " + p.preset : "") : (p.model ? " · " + p.model : ""))) + (staged ? " · " + t("prof.staged") : "");
    return "<div class='bpopt" + (on ? " on" : "") + (staged ? " staged" : "") + "' role='option' tabindex='-1' aria-selected='" + on + "' aria-disabled='" + off + "' data-id='" + esc(p.id) + "'><i class='bpdot' aria-hidden='true'></i><span class='bpname'>" + esc(p.name) + "</span><span class='bpsub'>" + esc(sub) + "</span></div>";
  }).join("") + "</div>").join("");
}
function brainPopPlace() {
  const r = $("lcd").getBoundingClientRect(), pop = $("brainPop"), w = Math.max(220, Math.round(r.width));
  pop.style.minWidth = w + "px"; pop.style.top = Math.round(r.bottom + 6) + "px";
  pop.style.left = Math.max(8, Math.min(Math.round(r.left), innerWidth - pop.offsetWidth - 8)) + "px";
}
function brainPopOpen(focusList) {
  if (swapping) return;
  brainPopRender(); const pop = $("brainPop"); pop.hidden = false; brainPopPlace(); $("lcd").setAttribute("aria-expanded", "true");
  const o = pop.querySelector(".bpopt.on") || pop.querySelector(".bpopt");
  if (focusList) (o || pop).focus();
}
function brainPopClose(back) { const pop = $("brainPop"); if (pop.hidden) return; pop.hidden = true; $("lcd").setAttribute("aria-expanded", "false"); if (back) $("lcd").focus(); }
// ---- the staged swap ----
// the switch's short name for a profile: a preset's key ("Q4"), else the profile's name, kept short for the tape
function profShort(p) { const n = p.virtual && p.preset ? p.preset : String(p.name || p.id); return n.length > 22 ? n.slice(0, 21) + "…" : n; }
// the LCD's own words over the live reading (lcdLive, from poll): a staged swap says its target and what to do ("STAGED: Q4" /
// "THROW SWITCH TO SWAP", or "TO START" with the brain off), and #lcd carries .staged; a brain on its way (a swap running, the
// brain loading, or booting after a start, before llama-server answers) says WARMING with the target if known, and #lcd
// carries .warming until the brain answers or is cut. Nothing to say: the live reading as it is
function lcdPaint() {
  const lcd = $("lcd"), cut = Date.now() - cutAt < 6000, booting = !brainOk && !cut && Date.now() - bootAt < 90000;
  const warming = swapping || (!brainOk && !cut && !lcdDown && (brainLoading || booting));
  if (brainOk && !swapping) warmTarget = "";
  lcd.classList.toggle("staged", !!pendingSwap); lcd.classList.toggle("warming", warming);
  if (pendingSwap) lcdPut(t("lcd.staged", { name: profShort(pendingSwap) }), t(document.body.dataset.lamp === "off" ? "lcd.throwStart" : "lcd.throwSwap"));
  else if (warming) lcdPut(brainLine + "  " + t("lcd.warming"), warmTarget ? t("lcd.warmingTo", { name: warmTarget }) : t("lcd.warmingUp"));
  else lcdPut(lcdLive[0], lcdLive[1]);
}
function stageSwap(p) {
  const b = $("stopBrain"); pendingSwap = p; clearTimeout(armT);
  b.classList.remove("armed", "thrown"); b.classList.add("swap-armed"); scene();
  state(t("brain.swapArmedTip", { name: profShort(p) }));
}
function unstageSwap(quiet) {
  if (!pendingSwap) return;
  pendingSwap = null; $("stopBrain").classList.remove("swap-armed"); scene();
  if (!quiet) state(t("brain.swapCanceled"));
}
// a pick in the list: another profile is staged (nothing is sent yet); the active one lets a staged swap go
function brainPick(o) {
  const id = o.dataset.id, p = PROFILES.find((x) => x.id === id);
  if (!p || o.getAttribute("aria-disabled") === "true" || swapping) return;
  brainPopClose(true);
  if (id === activeProf) { unstageSwap(); return; }
  stageSwap(p);
}
// the switch thrown with a swap staged: the blade goes down (.thrown, the painted knife_off) while the Lead swaps, stays down
// at least 350 ms so the throw is seen, and comes back up when the new brain is on its way. The LCD and the switch are held
// meanwhile; a refused or failed swap says so on the tape and in the status line, and the next poll sets the switch right
async function throwSwap() {
  const p = pendingSwap, b = $("stopBrain"), lcd = $("lcd");
  if (!p || swapping) return null;
  pendingSwap = null; swapping = true;
  let j = null, err = null;
  // whatever happens before the answer (a throw while painting included), the switch is unlocked and swapping ends (Dec 6, 2026)
  try {
    clearTimeout(armT); brainPopClose(false);
    b.classList.remove("armed", "swap-armed"); b.classList.add("thrown", "swapping"); b.disabled = true;
    lcd.classList.add("swapping"); lcd.setAttribute("aria-busy", "true"); lcd.setAttribute("aria-disabled", "true");
    $("brkText").textContent = t("brain.swapThrowing", { name: profShort(p) }); state(t("brain.swappingTo", { name: p.name }));
    warmTarget = profShort(p); lcdPaint();
    const t0 = Date.now();
    try { j = await post("/api/brain/swap", { id: p.id }); } catch (e) { err = e; }
    const rest = 350 - (Date.now() - t0); if (rest > 0) await new Promise((r) => setTimeout(r, rest));
  } catch (e) { err = err || e; }
  finally {
    swapping = false; lcd.classList.remove("swapping"); lcd.removeAttribute("aria-busy"); lcd.removeAttribute("aria-disabled");
    b.classList.remove("swapping", "thrown"); b.disabled = false;
  }
  if (err) { warmTarget = ""; swapErrUntil = Date.now() + 4000; $("brkText").textContent = t("brain.swapFailedShort"); state(t("brain.swapFailed", { error: err.message })); }
  else {
    activeProf = (j && j.profile && j.profile.id) || p.id; cutAt = 0;
    if (p.backend === "llamacpp") { brainOk = false; bootAt = Date.now(); }   // the old brain is down; the new one is booting
    else { warmTarget = ""; if (j && j.stoppedBrain) bootAt = 0; }
    state(p.backend === "llamacpp" ? t("brain.swapped", { name: p.name }) : t("brain.swappedExternal", { name: p.name }));
  }
  scene();
  poll();
  return j;
}
// ---- end of the staged swap ----
$("lcd").addEventListener("click", () => { if ($("brainPop").hidden) brainPopOpen(false); else brainPopClose(false); });
$("lcd").addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " " || e.key === "ArrowDown") { e.preventDefault(); brainPopOpen(true); } });
$("brainPop").addEventListener("click", (e) => { const o = e.target.closest(".bpopt"); if (o) brainPick(o); });
$("brainPop").addEventListener("keydown", (e) => {
  const opts = [...$("brainPop").querySelectorAll(".bpopt")], n = opts.length, i = opts.indexOf(document.activeElement), down = e.key === "ArrowDown";
  if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); brainPopClose(true); }
  else if ((down || e.key === "ArrowUp") && n) { e.preventDefault(); opts[i < 0 ? (down ? 0 : n - 1) : (i + (down ? 1 : n - 1)) % n].focus(); }
  else if ((e.key === "Home" || e.key === "End") && n) { e.preventDefault(); opts[e.key === "Home" ? 0 : n - 1].focus(); }
  else if ((e.key === "Enter" || e.key === " ") && i >= 0) { e.preventDefault(); brainPick(opts[i]); }
  else if (e.key === "Tab") brainPopClose(false);
});
document.addEventListener("pointerdown", (e) => { const pop = $("brainPop"); if (!pop.hidden && !pop.contains(e.target) && !$("lcd").contains(e.target)) brainPopClose(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !$("brainPop").hidden) brainPopClose(true); });
addEventListener("resize", () => brainPopClose(false));`;

export { SCRIPT_BRAIN };
