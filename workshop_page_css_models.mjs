// workshop_page_css_models.mjs — the page's styles for Settings → General → Coder Models (Dec 7, 2026). Every colour is the
// clean palette's if the look has one, else the Lab's (var(--c-…, Lab colour)). String.raw: no ${…} and no backticks inside.

const CSS_MODELS = String.raw`/* ---- Settings → General → Coder Models (Dec 7, 2026) ---- */
#sModelsBox{margin:10px 0 14px;padding:10px 12px;border:1px solid var(--c-line,var(--line2));border-radius:8px;background:var(--c-surface2,rgba(255,226,170,.03))}
#sModelsBox[hidden]{display:none}
#sModelsBox .mhead{display:flex;align-items:center;gap:10px}
#sModelsBox .mhead h4{margin:0;font:600 14px var(--sans);color:var(--c-text,var(--ink))}
#sModelsBox .madd{padding:6px 14px;font-weight:600}
#sModelsBox .madd:disabled{opacity:.5;cursor:not-allowed}
#sModelsBox .mlist{display:flex;flex-direction:column;gap:6px;margin-top:10px}
#sModelsBox .mrow{display:flex;align-items:center;gap:12px;padding:8px 10px;border:1px solid var(--c-line,var(--line2));border-radius:7px;background:var(--c-bg,rgba(0,0,0,.25))}
#sModelsBox .mtext{flex:1 1 auto;min-width:0}
#sModelsBox .mname{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--c-text,var(--ink));font:600 13.5px var(--sans)}
#sModelsBox .msum{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--c-muted,var(--muted));font:12px var(--mono)}
#sModelsBox .mdef,#sModelsBox .mrun{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:9px;font:600 10.5px/1.5 var(--sans);vertical-align:1px}
#sModelsBox .mdef{border:1px solid var(--c-accent,var(--brass3));color:var(--c-accent,var(--amber2))}
#sModelsBox .mrun{border:1px solid var(--c-ok,var(--verdi2));color:var(--c-ok,var(--verdi2))}
#sModelsBox .macts{flex:none;display:flex;gap:6px}
#sModelsBox .macts .sbtn{padding:4px 9px;font-size:12px}
#sModelsBox .mrm:hover{border-color:var(--c-danger,var(--ember2));color:var(--c-danger,var(--ember2))}
#sModelsBox .mpanel{margin-top:10px;padding:10px;border:1px dashed var(--c-accent,var(--brass3));border-radius:7px}
#sModelsBox .mpanel .frow>label{flex:0 0 60px}
#sModelsBox .mpanel .mpath{flex:1 1 260px;min-width:0}
#sModelsBox .mfile{flex-wrap:nowrap}
#sModelsBox .mbrowse{flex:none;white-space:nowrap}
#sModelsBox .mbrowse[hidden]{display:none}
#sModelsBox .manyway{display:inline-flex;align-items:center;gap:7px;margin:2px 0 8px;color:var(--c-danger,var(--ember2));font:600 13px var(--sans);cursor:pointer}
#sModelsBox .manyway input{width:16px;height:16px;accent-color:var(--c-danger,var(--ember2))}
#sModelsBox .mfit{margin:6px 0;color:var(--c-text,var(--ink));font:13px/1.45 var(--sans)}
#sModelsBox .mfit.tight{color:var(--c-warn,var(--amber2))}
#sModelsBox .mfit.too-big{color:var(--c-danger,var(--ember2))}
#sModelsBox .mmsg{margin-top:6px;min-height:1em;color:var(--c-muted,var(--muted));font:12.5px/1.35 var(--sans)}
#sModelsBox .mmsg.ok{color:var(--c-ok,var(--verdi2))}
#sModelsBox .mmsg.err{color:var(--c-danger,var(--ember2))}
@media (max-width:700px){#sModelsBox .mrow{flex-wrap:wrap}#sModelsBox .macts{width:100%;justify-content:flex-end}}`;

export { CSS_MODELS };
