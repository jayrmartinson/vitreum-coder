// workshop_page_script_modal.mjs — the page's own questions (Dec 8, 2026): vConfirm, vPrompt and vAlert, one themed <dialog>
// in place of the browser's confirm() / prompt() / alert() boxes ("127.0.0.1:28506 says"). Part of the Workshop Lead page.
// - One <dialog id="vModal" class="v-modal"> made on first use and reused; showModal() puts it in the top layer, above
//   Settings and the Library, with the rest of the page inert behind a dimmed ::backdrop.
// - Each helper returns a Promise; a question asked while another is open waits its turn (a queue), never replaces it.
// - Every title, message, detail and button label goes in as textContent, so no model or project name can add markup.
// - Esc cancels (and stops there: the Library, Settings and the project list don't also close). danger: the confirm
//   button wears the theme's danger colour and Cancel has the focus, so a stray Enter removes nothing.
// Default words: modal.* and set.* in the language files, English when there is no dictionary. String.raw: no ${…} and no backticks inside.

const SCRIPT_MODAL = String.raw`// ---- vConfirm / vPrompt / vAlert: the page's own themed questions (Dec 8, 2026) ----
(function () {
  let dlg = null, open = false;
  const queue = [];
  const word = (k, en) => { try { const d = (typeof I18N === "object" && I18N && I18N.dict) || {}; return Object.prototype.hasOwnProperty.call(d, k) ? d[k] : en; } catch (e) { return en; } };
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined && text !== null) e.textContent = String(text); return e; };
  function dialog() {
    if (dlg) return dlg;
    dlg = el("dialog", "v-modal"); dlg.id = "vModal"; dlg.setAttribute("aria-labelledby", "vModalTitle"); dlg.setAttribute("aria-describedby", "vModalBody");
    document.body.appendChild(dlg);
    return dlg;
  }
  function ask(kind, opts) { return new Promise((resolve) => { queue.push({ kind: kind, o: opts || {}, resolve: resolve }); if (!open) next(); }); }
  function next() {
    const job = queue.shift(); if (!job) { open = false; return; }
    open = true;
    const d = dialog(), o = job.o, danger = job.kind === "confirm" && o.danger === true;
    d.replaceChildren(); d.classList.toggle("danger", danger);
    const title = el("h2", "v-title", o.title || (job.kind === "prompt" ? word("modal.prompt", "Enter a value") : job.kind === "alert" ? word("modal.notice", "Notice") : word("modal.sure", "Are you sure?"))); title.id = "vModalTitle";
    const body = el("div", "v-body"); body.id = "vModalBody";
    if (o.message) body.appendChild(el("p", "v-msg", o.message));
    if (o.detail) body.appendChild(el("p", "v-detail", o.detail));
    let input = null;
    if (job.kind === "prompt") {
      input = el("input", "v-input"); input.type = "text"; input.spellcheck = false; input.autocomplete = "off";
      input.value = o.value === undefined || o.value === null ? "" : String(o.value); input.placeholder = o.placeholder ? String(o.placeholder) : "";
      input.setAttribute("aria-label", o.title || word("modal.value", "Value")); body.appendChild(input);
    }
    const foot = el("div", "v-foot");
    let cancel = null;
    if (job.kind !== "alert") { cancel = el("button", "v-cancel", o.cancelLabel || word("set.cancel", "Cancel")); cancel.type = "button"; foot.appendChild(cancel); }
    const ok = el("button", "v-ok" + (danger ? " danger" : ""), job.kind === "alert" ? (o.okLabel || word("modal.ok", "OK")) : (o.confirmLabel || (job.kind === "prompt" ? word("set.save", "Save") : word("modal.confirm", "Confirm")))); ok.type = "button";
    foot.appendChild(ok);
    d.append(title, body, foot);
    let done = false;
    const finish = (value) => {
      if (done) return; done = true;
      d.removeEventListener("cancel", onCancel); d.removeEventListener("keydown", onKey);
      if (d.open) d.close();
      job.resolve(value);
      setTimeout(next, 0);                                                           // the next queued question, after this one settles
    };
    const yes = () => finish(job.kind === "prompt" ? input.value.trim() : true);
    const no = () => finish(job.kind === "prompt" ? null : job.kind === "alert");
    const onCancel = (e) => { e.preventDefault(); no(); };                          // Esc (the browser's own cancel)
    const onKey = (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); no(); }
      else if (e.key === "Enter" && input && e.target === input) { e.preventDefault(); yes(); }
    };
    ok.onclick = yes; if (cancel) cancel.onclick = no;
    d.addEventListener("cancel", onCancel); d.addEventListener("keydown", onKey);
    try { d.showModal(); } catch (e) { d.setAttribute("open", ""); }
    if (input) { input.focus(); input.select(); } else if (danger && cancel) cancel.focus(); else ok.focus();
  }
  window.vConfirm = (opts) => ask("confirm", opts);                               // -> true | false
  window.vPrompt = (opts) => ask("prompt", opts);                                 // -> the trimmed text | null
  window.vAlert = (opts) => ask("alert", opts);                                   // -> true
})();`;

export { SCRIPT_MODAL };
