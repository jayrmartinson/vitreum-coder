// workshop_page_script_gpu_pop.mjs — the page's own script for the GPU & VRAM Process Inspector Popover (v1.2,
// Dec 11, 2026). Clicking the GPU cluster meters (#rack, #gpuRows, #pro) toggles a floating popover near the top-right
// header. It fetches GET /api/gpu/procs, renders one card per GPU and one row per process, and offers a Stop button
// ONLY for procs whose stoppable flag is true (confirmed via the page's vConfirm dialog when present). Stopping posts
// to /api/gpu/stop-pid. Every dynamic string goes in through textContent, so nothing can inject markup.
const SCRIPT_GPU_POP = String.raw`// ---- GPU & VRAM Process Inspector Popover (v1.2, Dec 11, 2026) ----
(function () {
  // the page's words (workshop_i18n.mjs): the chosen language, else the English given here; {name} slots filled from v
  var word = function (k, en, v) { var d = (typeof I18N === "object" && I18N && I18N.dict) || {}; var s = String(Object.prototype.hasOwnProperty.call(d, k) ? d[k] : en); if (v) s = s.replace(/\{(\w+)\}/g, function (m, n) { return v[n] !== undefined && v[n] !== null ? String(v[n]) : m; }); return s; };
  // the server's role names (workshop_gpu_procs.mjs) in the chosen language; anything else as the server said it
  var ROLE_KEYS = { "Workshop Coder": ["gpu.roleCoder", "Workshop Coder"], "External LLM (protected)": ["gpu.roleExternal", "External LLM (protected)"], "System / App": ["gpu.roleSystem", "System / App"] };
  function roleWord(r) { var k = ROLE_KEYS[r]; return k ? word(k[0], k[1]) : String(r); }
  var pop = document.createElement("div");
  pop.id = "gpuPop";
  pop.hidden = true;
  pop.innerHTML =
    "<div class='gpuHead'>" +
      "<span class='gpuTitle' data-i18n='gpu.title'></span>" +
      "<button type='button' class='gpuBtn' id='gpuRefresh' data-i18n='gpu.refresh' data-i18n-title='gpu.refreshTip'></button>" +
      "<button type='button' class='gpuBtn' id='gpuClose' data-i18n-title='gpu.close' data-i18n-aria='gpu.close'>×</button>" +
    "</div>" +
    "<div id='gpuMsg'></div>" +
    "<div id='gpuCards'></div>" +
    "<div id='gpuProcs'></div>";
  document.body.appendChild(pop);
  // the popover's fixed words: English here, the chosen language on top (data-i18n keeps them in step on a language switch)
  pop.querySelector(".gpuTitle").textContent = word("gpu.title", "GPU & VRAM");
  pop.querySelector("#gpuRefresh").textContent = word("gpu.refresh", "Refresh");
  pop.querySelector("#gpuRefresh").title = word("gpu.refreshTip", "Refresh the GPU process list");
  pop.querySelector("#gpuClose").title = word("gpu.close", "Close");
  pop.querySelector("#gpuClose").setAttribute("aria-label", word("gpu.close", "Close"));

  function gpuEl(id) { return document.getElementById(id); }
  function gpuMiBtoGiB(m) { return (m / 1024).toFixed(1); }

  function gpuMsg(text, cls) {
    var box = gpuEl("gpuMsg");
    box.textContent = "";
    if (!text) return;
    var d = document.createElement("div");
    d.className = cls || "gpuNote";
    d.textContent = text;
    box.appendChild(d);
  }

  function gpuCard(g) {
    var card = document.createElement("div");
    card.className = "gpuCard";
    var name = document.createElement("div");
    name.className = "gpuCardName";
    name.textContent = "GPU " + g.index + ": " + (g.name || word("gpu.unknown", "unknown"));
    card.appendChild(name);
    var meta = document.createElement("div");
    meta.className = "gpuCardMeta";
    var bits = [];
    if (g.usedMiB != null && g.totalMiB != null) bits.push(word("gpu.used", "{used} / {total} GiB used", { used: gpuMiBtoGiB(g.usedMiB), total: gpuMiBtoGiB(g.totalMiB) }));
    if (g.tempC != null) bits.push(g.tempC + "°C");
    if (g.utilPct != null) bits.push(word("gpu.util", "{pct}% util", { pct: g.utilPct }));
    meta.textContent = bits.join("  ·  ") || word("gpu.noReading", "no reading");
    card.appendChild(meta);
    if (g.usedMiB != null && g.totalMiB > 0) {
      var bar = document.createElement("div");
      bar.className = "gpuBar";
      var fill = document.createElement("div");
      fill.className = "gpuBarFill";
      fill.style.width = Math.min(100, Math.round((g.usedMiB / g.totalMiB) * 100)) + "%";
      bar.appendChild(fill);
      card.appendChild(bar);
    }
    return card;
  }

  function gpuProcRow(p, load) {
    var row = document.createElement("div");
    row.className = "gpuProc";
    var pid = document.createElement("span");
    pid.className = "gpuPid";
    pid.textContent = "PID " + p.pid;
    row.appendChild(pid);
    var name = document.createElement("span");
    name.className = "gpuProcName";
    name.textContent = p.name || word("gpu.unknownProc", "(unknown)");
    name.title = p.name || "";
    row.appendChild(name);
    var bits = [];
    if (p.port != null) bits.push(":" + p.port);
    if (p.vramMiB != null) bits.push(gpuMiBtoGiB(p.vramMiB) + " GiB");
    if (bits.length) {
      var meta = document.createElement("span");
      meta.className = "gpuProcMeta";
      meta.textContent = bits.join("  ");
      row.appendChild(meta);
    }
    var role = document.createElement("span");
    role.className = "gpuRole" + (p.stoppable === true ? "" : " guarded");
    role.textContent = p.role ? roleWord(p.role) : (p.stoppable === true ? word("gpu.roleCoder", "Workshop Coder") : word("gpu.roleProtected", "protected"));
    row.appendChild(role);
    if (p.stoppable === true) {
      var stop = document.createElement("button");
      stop.type = "button";
      stop.className = "gpuStop";
      stop.textContent = word("gpu.stop", "Stop");
      stop.onclick = function () { gpuStop(p, stop, load); };
      row.appendChild(stop);
    }
    return row;
  }

  function gpuStop(p, btn, load) {
    function doStop() {
      btn.disabled = true;
      api("/api/gpu/stop-pid", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pid: p.pid }) })
        .then(function (r) { return r.json().then(function (j) { return { code: r.status, j: j }; }); })
        .then(function (x) {
          if (x.code === 200) { gpuMsg(word("gpu.stopped", "Stopped PID {pid}.", { pid: p.pid }), "gpuOk"); load(); return; }
          // the refusals the page can name in the chosen language; any other answer as the server wrote it
          var said = (x.j && x.j.error) ? x.j.error : word("gpu.stopFailedHttp", "Stop failed (HTTP {code}).", { code: x.code });
          if (x.code === 403) said = word("gpu.stopRefused", "PID {pid} is protected; the Workshop only stops its own Coder.", { pid: p.pid });
          else if (x.code === 404) said = word("gpu.stopGone", "PID {pid} is no longer running.", { pid: p.pid });
          else if (x.code === 409) said = word("gpu.stopBusy", "A task, benchmark, brain switch or update is running; wait for it to finish first.");
          gpuMsg(said, "gpuErr"); btn.disabled = false;
        })
        .catch(function (er) { gpuMsg(word("gpu.stopFailed", "Stop failed: {error}", { error: er && er.message ? er.message : String(er) }), "gpuErr"); btn.disabled = false; });
    }
    if (typeof window.vConfirm === "function") {
      window.vConfirm({ title: word("gpu.stopTitle", "Stop process?"), message: word("gpu.stopMsg", "Stop {name} (PID {pid})?", { name: p.name || word("gpu.process", "process"), pid: p.pid }), confirmLabel: word("gpu.stop", "Stop"), danger: true }).then(function (yes) { if (yes) doStop(); });
    }
  }

  function gpuLoad() {
    gpuMsg(word("gpu.loading", "Loading…"), "gpuNote");
    api("/api/gpu/procs").then(function (r) { return r.json(); }).then(function (j) {
      var cards = gpuEl("gpuCards");
      var procs = gpuEl("gpuProcs");
      cards.textContent = "";
      procs.textContent = "";
      if (!j || !j.ok) { gpuMsg((j && j.error) ? j.error : word("gpu.readFailed", "Could not read GPU processes."), "gpuErr"); return; }
      gpuMsg("");
      var gpus = Array.isArray(j.gpus) ? j.gpus : [];
      if (gpus.length === 0) {
        gpuMsg(j.note ? word("gpu.noSmi", j.note) : word("gpu.noGpu", "No GPU reading."), "gpuNote");
      } else {
        gpus.forEach(function (g) { cards.appendChild(gpuCard(g)); });
      }
      if (j.coderPort != null) {
        var coder = document.createElement("div");
        coder.className = "gpuNote";
        coder.textContent = word("gpu.coderPort", "Coder port: {port}", { port: j.coderPort });
        cards.appendChild(coder);
      }
      var list = Array.isArray(j.procs) ? j.procs : [];
      if (list.length === 0) { gpuMsg(gpus.length ? word("gpu.noProcs", "No processes reporting VRAM.") : "", "gpuNote"); return; }
      list.forEach(function (p) { procs.appendChild(gpuProcRow(p, gpuLoad)); });
    }).catch(function (er) {
      gpuMsg(word("gpu.readFailed", "Could not read GPU processes.") + " " + (er && er.message ? er.message : String(er)), "gpuErr");
    });
  }

  function gpuOpen() { pop.hidden = false; gpuLoad(); }
  function gpuClose() { pop.hidden = true; }
  gpuEl("gpuRefresh").onclick = function () { gpuLoad(); };
  gpuEl("gpuClose").onclick = gpuClose;
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && !pop.hidden) gpuClose(); });
  document.addEventListener("pointerdown", function (e) {
    if (pop.hidden) return;
    if (pop.contains(e.target)) return;
    var t = e.target;
    while (t && t !== document.body) {
      if (t.id === "rack" || t.id === "readout" || t.id === "pro" || (t.closest && t.closest("#gpuPop"))) return;
      t = t.parentNode;
    }
    gpuClose();
  });

  // attach to the GPU cluster meters in the header (all five themes share these ids)
  ["rack", "readout", "pro"].forEach(function (id) {
    var el = gpuEl(id);
    if (!el) return;
    el.style.cursor = "pointer";
    el.title = word("gpu.clusterTip", "GPU & VRAM processes — click to inspect");
    el.onclick = function () { pop.hidden ? gpuOpen() : gpuClose(); };
  });
})();
`;
export { SCRIPT_GPU_POP };