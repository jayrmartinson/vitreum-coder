// workshop_page_css_projects.mjs — the page's styles for Multi-Project Workspaces (Dec 7, 2026): the project pill under
// SANDBOX in the plate, its list (#projPop, the Brain Profiles list's frame), the Library's project bar and the
// New Project window. Every colour is the clean palette's if the look has one, else the Lab's (var(--c-…, Lab colour)).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const CSS_PROJECTS = String.raw`/* ---- Multi-Project Workspaces (Dec 7, 2026) ---- */
/* the pill: one more strip of label tape under SANDBOX, brass-dark, with a small chevron; a button */
.tape.projpill{--tc:#3b2a14;display:inline-flex;align-items:center;gap:.55em;max-width:min(26ch,30vw);border:0;margin:0;cursor:pointer;text-align:left}
.projpill .projname{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.projpill .projchev{flex:none;font-style:normal;letter-spacing:0;opacity:.75;transform:translateY(-.05em)}
.projpill:hover,.projpill[aria-expanded=true]{filter:brightness(1.18)}
.projpill:focus-visible{outline:1px solid var(--c-accent,var(--amber));outline-offset:2px}
.projpill.demo{--tc:#2a2118}
:root:not([data-theme=lab]) .tape.projpill{color:var(--c-text);cursor:pointer}
:root:not([data-theme=lab]) .tape.projpill:hover,:root:not([data-theme=lab]) .tape.projpill[aria-expanded=true]{filter:none;border-color:var(--c-muted)}
/* the list under the pill: the Brain Profiles frame (.brainpop), a dot on the active project, + New Project at the foot */
.projpop .projnew{display:block;width:100%;margin-top:4px;padding:6px 8px;border:0;border-top:1px solid var(--c-line,var(--line2));border-radius:0 0 5px 5px;background:none;color:var(--c-accent,var(--amber2));font:600 12.5px/1.3 var(--sans);text-align:left;cursor:pointer}
.projpop .projnew:hover,.projpop .projnew:focus-visible{outline:none;background:var(--c-surface2,rgba(255,226,170,.07))}
.projpop .bpnote.err{color:var(--c-danger,var(--ember2))}
/* the Library's project bar: which project's threads these are, and + New Project */
.libproj{display:inline-flex;align-items:center;gap:8px;min-width:0}
#libProjSelect{max-width:min(240px,40vw);padding:6px 8px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:var(--c-bg,var(--obs));color:var(--c-text,var(--ink));font:12.5px var(--mono)}
#libProjSelect:focus{outline:none;border-color:var(--c-accent,var(--amber))}
#libNewProj{padding:5px 10px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:none;color:var(--c-text,var(--ink));font:12.5px var(--sans);cursor:pointer;white-space:nowrap}
#libNewProj:hover{border-color:var(--c-accent,var(--amber))}
#libRenProj,#libRemProj{padding:5px 9px;border:1px solid var(--c-line,var(--line2));border-radius:6px;background:none;color:var(--c-muted,var(--muted));font:12.5px var(--sans);cursor:pointer;white-space:nowrap}
#libRenProj:hover:not(:disabled){border-color:var(--c-accent,var(--amber));color:var(--c-text,var(--ink))}
#libRemProj:hover:not(:disabled){border-color:var(--c-danger,var(--ember2));color:var(--c-danger,var(--ember2))}
#libRenProj:disabled,#libRemProj:disabled{opacity:.4;cursor:default}
/* Settings → Safety while a project is active: its own harness; the main workspace's own controls step aside */
#settings.projmode #aProjSafety~*{display:none!important}
.projbanner{margin:8px 0 12px;padding:9px 12px;border:1px solid var(--c-accent,var(--brass3));border-radius:7px;background:var(--c-surface2,rgba(255,226,170,.06));color:var(--c-text,var(--ink));font:13px/1.4 var(--sans)}
#aProjSafety .npin{flex:1 1 240px;display:flex;gap:8px;min-width:0}
#aProjSafety .npin input{flex:1 1 auto;min-width:0}
#aProjSafety .npbrowse{flex:none;padding:6px 12px;border:1px solid var(--c-line,var(--brass));border-radius:6px;background:var(--c-surface2,linear-gradient(180deg,#2a1d12,#160f09));color:var(--c-text,var(--amber2));font:600 12.5px/1 var(--sans);cursor:pointer}
#aProjSafety .psRoot{opacity:.8;cursor:not-allowed}
#aProjSafety .psMsg{font:12.5px/1.35 var(--sans);color:var(--c-muted,var(--muted))}
#aProjSafety .psMsg.ok{color:var(--c-ok,var(--verdi2))}
#aProjSafety .psMsg.err{color:var(--c-danger,var(--ember2))}
.projrules{color:var(--c-accent,var(--amber2))!important;font-weight:600}
.libprojmsg{color:var(--c-danger,var(--ember2));font:12px/1.3 var(--sans)}
.libprojmsg:empty{display:none}
#lib .libhead .libx{margin-left:auto}
/* the New Project window: the Settings frame, smaller */
.setwin .nppanel{width:min(680px,calc(100vw - 40px));height:auto;max-height:calc(100vh - 48px)}
.nppanel .setbody{padding-top:6px}
.nppanel .frow>label{flex-basis:170px}
.nppanel .fnote{margin-left:182px}
.nppanel p.fnote{margin:6px 0 10px}
.nppanel .libhead .libx{margin-left:auto}
/* a path and its Browse… button on one line: the input takes the room, the button keeps its size */
.nppanel .npin{flex:1 1 240px;display:flex;align-items:stretch;gap:8px;min-width:0}
.nppanel .npin input{flex:1 1 auto;min-width:0}
.nppanel .npbrowse{flex:none;padding:6px 12px;border:1px solid var(--c-line,var(--brass));border-radius:6px;background:var(--c-surface2,linear-gradient(180deg,#2a1d12,#160f09));color:var(--c-text,var(--amber2));font:600 12.5px/1 var(--sans);white-space:nowrap;cursor:pointer}
.nppanel .npbrowse:hover:not(:disabled){border-color:var(--c-accent,var(--brass3));color:var(--c-accent,var(--amber))}
.nppanel .npbrowse:disabled{opacity:.55;cursor:progress}
.nppanel .npbrowse[hidden]{display:none}
/* Advanced options: closed by default; a quiet summary line with a turning chevron */
.nppanel .npadv{margin:14px 0 4px;border-top:1px solid var(--c-line,var(--line2));padding-top:8px}
.nppanel .npadv>summary{display:flex;align-items:center;gap:8px;width:max-content;padding:4px 2px;cursor:pointer;list-style:none;color:var(--c-muted,var(--muted));font:600 13px var(--sans)}
.nppanel .npadv>summary::-webkit-details-marker{display:none}
.nppanel .npadv>summary::before{content:"▸";display:inline-block;transition:transform .15s}
.nppanel .npadv[open]>summary::before{transform:rotate(90deg)}
.nppanel .npadv>summary:hover,.nppanel .npadv>summary:focus-visible{outline:none;color:var(--c-accent,var(--amber))}
#npMsg{min-width:0;font:12.5px/1.35 var(--sans);color:var(--c-muted,var(--muted))}
#npMsg.err{color:var(--c-danger,var(--ember2))}
#npMsg.ok{color:var(--c-ok,var(--verdi2))}
@media (max-width:700px){.nppanel .frow>label{flex-basis:100%}.nppanel .fnote{margin-left:0}}`;

export { CSS_PROJECTS };
