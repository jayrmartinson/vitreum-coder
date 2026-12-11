// workshop_page_css_preview.mjs — the styles of the Collapsible Live Preview Drawer (v1.2, Dec 11, 2026). Every colour
// comes from the theme's own CSS variables with the workshop defaults as fallbacks, so all five looks (lab, clean-dark,
// clean-light, terminal, custom) stay readable; nothing here hardcodes a dark background.
const CSS_PREVIEW = String.raw`
/* ---- Live Preview Drawer (v1.2) ---- */
#pvBtn{padding:0 10px;transition:color .18s,border-color .18s,background .18s,box-shadow .18s}
#pvBtn::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--c-muted,var(--muted));opacity:.4;transition:background .18s,box-shadow .18s,opacity .18s}
#pvBtn.ready::before{opacity:.85}
#pvBtn[aria-pressed=true]{border-color:var(--c-accent,var(--amber));color:var(--c-accent,var(--amber));background:color-mix(in srgb,var(--c-accent,var(--amber)) 14%,transparent);box-shadow:0 0 0 1px var(--c-accent,var(--amber)) inset}
#pvBtn[aria-pressed=true]::before{background:var(--c-accent,var(--amber));opacity:1;box-shadow:0 0 7px 1px var(--c-accent,var(--amber))}
#pvWrap{position:relative;z-index:1;flex:1 1 auto;display:flex;gap:10px;align-items:stretch;min-height:0}
#pvWrap #scroller{flex:1 1 auto;min-width:0}
a.pvBtn{text-decoration:none;display:inline-block}
#pvDrawer{flex:0 0 clamp(280px,38%,520px);display:flex;flex-direction:column;min-height:0;border:1px solid var(--c-line,var(--line2));border-radius:8px;background:var(--c-surface2,var(--walnut));overflow:hidden}
#pvDrawer[hidden]{display:none}
.pvHead{display:flex;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid var(--c-line,var(--line2));background:var(--c-surface2,var(--walnut))}
.pvName{flex:1 1 auto;min-width:0;font:600 12px var(--sans,sans-serif);color:var(--c-text,var(--ink));white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pvBtn{flex:0 0 auto;font:11px var(--sans,sans-serif);padding:3px 8px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:transparent;color:var(--c-text,var(--ink));cursor:pointer}
.pvBtn:hover{border-color:var(--c-accent,var(--amber));color:var(--c-accent,var(--amber))}
.pvBtn.pvDanger:hover{border-color:var(--c-danger,var(--ember2));color:var(--c-danger,var(--ember2))}
#pvFrame{flex:1 1 auto;width:100%;min-height:260px;border:0;background:#fff}
.pvNote{padding:14px;font:12px/1.5 var(--sans,sans-serif);color:var(--c-muted,var(--muted));text-align:center}
#pvErr{flex:0 0 auto;max-height:120px;overflow:auto;border-top:1px solid var(--c-line,var(--line2));background:var(--c-bg,var(--obs))}
#pvErr[hidden]{display:none}
.pvErrHead{display:flex;align-items:center;gap:6px;padding:4px 8px;border-bottom:1px solid var(--c-line,var(--line2))}
.pvErrTitle{flex:1 1 auto;font:600 11px var(--sans,sans-serif);color:var(--c-danger,var(--ember2))}
.pvErrLine{padding:3px 8px;font:11px/1.45 var(--mono,monospace);color:var(--c-text,var(--ink));border-bottom:1px dotted var(--c-line,var(--line2));white-space:pre-wrap;word-break:break-word}
.pvErrLine .pvSrc{color:var(--c-muted,var(--muted))}
@media (max-width:900px){#pvWrap{flex-direction:column}#pvDrawer{flex:0 0 auto}}
`;
export { CSS_PREVIEW };