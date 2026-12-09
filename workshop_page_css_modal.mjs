// workshop_page_css_modal.mjs — the styles of the page's own questions (vConfirm / vPrompt / vAlert, Dec 8, 2026). Every colour
// is the clean palette's if the look has one, else the Lab's (var(--c-…, Lab colour)); no animation (the clean looks stop them
// all) and nothing that needs a shadow to be read (Phosphor removes them): a border frames it in every look.
// String.raw: no ${…} and no backticks inside.

const CSS_MODAL = String.raw`/* ---- the page's own questions: <dialog class="v-modal"> (Dec 8, 2026) ---- */
dialog.v-modal{box-sizing:border-box;width:min(520px,calc(100vw - 32px));max-height:calc(100vh - 48px);margin:auto;padding:0;overflow:auto;border:1px solid var(--c-line,var(--brass3));border-radius:10px;background:var(--c-surface,#1c140d);color:var(--c-text,var(--ink));box-shadow:0 18px 48px var(--c-shade,rgba(0,0,0,.8));font:14px/1.45 var(--sans)}
dialog.v-modal.danger{border-color:color-mix(in srgb,var(--c-danger,var(--ember2)) 60%,var(--c-line,var(--brass3)))}
dialog.v-modal::backdrop{background:rgba(4,3,2,.66)}
dialog.v-modal .v-title{margin:0;padding:16px 20px 6px;font:600 16px/1.3 var(--sans);color:var(--c-text,var(--brass4))}
dialog.v-modal .v-body{padding:0 20px 4px}
dialog.v-modal .v-msg{margin:6px 0;white-space:pre-line;overflow-wrap:anywhere}
dialog.v-modal .v-detail{margin:6px 0;color:var(--c-muted,var(--muted));font-size:13px;white-space:pre-line;overflow-wrap:anywhere}
dialog.v-modal .v-input{box-sizing:border-box;width:100%;margin:8px 0 4px;padding:8px 10px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:var(--c-bg,var(--obs));color:var(--c-text,var(--ink));font:14px var(--mono)}
dialog.v-modal .v-input:focus{outline:none;border-color:var(--c-accent,var(--amber))}
dialog.v-modal .v-foot{display:flex;justify-content:flex-end;gap:10px;padding:14px 20px 18px}
dialog.v-modal .v-foot button{min-width:84px;padding:7px 16px;border:1px solid var(--c-line,var(--line2));border-radius:7px;background:transparent;color:var(--c-text,var(--ink));font:600 13px/1.2 var(--sans);cursor:pointer}
dialog.v-modal .v-foot button:hover{border-color:var(--c-muted,var(--muted))}
dialog.v-modal .v-foot .v-ok{background:var(--c-accent,var(--amber));border-color:var(--c-accent,var(--amber));color:var(--c-on-accent,#1a1208)}
dialog.v-modal .v-foot .v-ok.danger{background:var(--c-danger,var(--ember2));border-color:var(--c-danger,var(--ember2));color:#fff}
dialog.v-modal .v-foot button:focus-visible{outline:2px solid var(--c-accent,var(--amber));outline-offset:2px}`;

export { CSS_MODAL };
