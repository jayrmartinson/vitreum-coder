// workshop_page_css_composer.mjs — the page's styles, part 4: the composer (glass case, switchgear, send keys) and the window-size rules
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const CSS_COMPOSER = String.raw`/* ---- the composer: a brass-framed glass case resting on the bench ---- */
.dockwrap{position:relative;z-index:2;flex:none;padding:8px 32px 16px}
.well{max-width:min(1040px,calc(100cqw - 108px));margin:0 auto;padding:6px;border-radius:11px;background:linear-gradient(180deg,rgba(0,0,0,.72),rgba(0,0,0,.5));box-shadow:inset 0 5px 9px rgba(0,0,0,.95),inset 0 0 0 1px rgba(0,0,0,.8),inset 0 -1px 0 1px rgba(255,214,160,.07),0 1px 0 rgba(255,220,170,.16),0 -1px 0 rgba(0,0,0,.7),0 0 0 3px rgba(0,0,0,.16)}
.dock{position:relative;padding:5px;border-radius:7px;background:linear-gradient(180deg,#E6C98F 0,#B9935A 3px,#7d6136 26%,#5b4526 58%,#8A6B3E 90%,#3a2b17 100%);box-shadow:inset 0 1px 0 rgba(255,244,214,.7),inset 0 -1px 0 rgba(0,0,0,.55),inset 1px 0 0 rgba(255,236,196,.22),inset -1px 0 0 rgba(0,0,0,.35),0 3px 5px rgba(0,0,0,.85);transition:background .5s,box-shadow .5s}
.dock.build{background:linear-gradient(180deg,#F0B48C 0,#C98052 3px,#96532f 26%,#6e3a20 58%,#B87446 90%,#3f2010 100%);box-shadow:inset 0 1px 0 rgba(255,226,206,.7),inset 0 -1px 0 rgba(0,0,0,.55),0 0 0 1px rgba(201,93,66,.3),0 0 30px rgba(201,93,66,.24),0 3px 5px rgba(0,0,0,.85)}
.cnr{position:absolute;z-index:3;width:40px;height:40px;pointer-events:none;filter:drop-shadow(0 1px 1px rgba(0,0,0,.75))}
.cnr.tl{left:-5px;top:-5px}.cnr.tr{right:-5px;top:-5px;transform:scaleX(-1)}.cnr.bl{left:-5px;bottom:-5px;transform:scaleY(-1)}.cnr.br{right:-5px;bottom:-5px;transform:scale(-1)}
.case{container:case/inline-size;position:relative;display:flex;flex-direction:column;gap:8px;padding:12px 8px 8px;border-radius:3px;overflow:hidden;background:linear-gradient(180deg,rgba(20,17,14,.74),rgba(6,5,4,.9));-webkit-backdrop-filter:blur(9px) saturate(1.25);backdrop-filter:blur(9px) saturate(1.25);box-shadow:inset 0 0 0 1px rgba(0,0,0,.85),inset 0 2px 0 rgba(255,244,214,.12),inset 0 14px 24px -10px rgba(0,0,0,.85),inset 8px 0 14px -10px rgba(0,0,0,.7),inset -8px 0 14px -10px rgba(0,0,0,.7)}
.case::before{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(255,255,255,.2) 0 1px,rgba(255,255,255,.07) 1px,transparent 16px),radial-gradient(130% 46px at 50% 0,rgba(255,255,255,.1),transparent 70%),linear-gradient(114deg,rgba(255,255,255,.085),rgba(255,255,255,.026) 21%,transparent 21.4%,transparent 64%,rgba(255,255,255,.034) 64.4%,transparent 79%);pointer-events:none}
/* the light under the glass floor: an ember at rest, brighter under the cursor, brightest with words in the well */
.case::after{content:"";position:absolute;inset:0;background:linear-gradient(0deg,rgba(255,196,104,.3),rgba(240,150,56,.1) 26%,transparent 62%),radial-gradient(64% 86% at 50% 116%,rgba(255,190,96,.55),rgba(236,150,60,.16) 52%,transparent 78%);opacity:.3;transition:opacity .7s;pointer-events:none}
.dock:focus-within .case::after{opacity:.68}
.dock.typed .case::after{opacity:1}
body[data-lamp=off] .case::after{opacity:.14}
.dock.build .case::after{background:linear-gradient(0deg,rgba(255,150,104,.3),rgba(232,112,64,.1) 26%,transparent 62%),radial-gradient(64% 86% at 50% 116%,rgba(240,120,70,.55),rgba(201,93,66,.16) 52%,transparent 78%)}
.case>*{position:relative;z-index:1}
.tele{position:absolute!important;left:10px;right:10px;top:4px;height:3px;border-radius:2px;overflow:hidden;background-image:radial-gradient(circle,rgba(255,214,140,.95) 0 .8px,transparent 1.2px);background-size:8px 3px;opacity:.16;transition:opacity .6s}
/* a measuring reticle etched in the glass floor: it only shows, faintly, with the cursor in the well or words in it */
.reticle{position:absolute!important;z-index:0!important;inset:10px 10px 52px;width:calc(100% - 20px);height:calc(100% - 62px);color:#9FE0B0;opacity:0;transition:opacity .8s;pointer-events:none}
.reticle line,.reticle circle{stroke-width:1}
.dock:focus-within .reticle,.dock.typed .reticle{opacity:.1}.dock.build .reticle{color:#FFC27A}body[data-lamp=off] .reticle{opacity:0}
body.running .tele{opacity:.8}
.tele i{position:absolute;top:0;bottom:0;left:0;width:18%;background:linear-gradient(90deg,transparent,rgba(255,226,160,.95),transparent);transform:translateX(-110%)}
body.running .tele i{animation:sweep 3s linear infinite}
@keyframes sweep{to{transform:translateX(660%)}}
.dchips{display:flex;flex-wrap:wrap;gap:6px;padding:0 6px}.dchips:empty{display:none}
.ftag{display:inline-flex;align-items:center;gap:4px;font:12.5px var(--mono);color:#F2D9B0;background:rgba(42,31,20,.9);border:1px solid var(--brass2);border-radius:5px;padding:2px 2px 2px 9px}
.ftag button{border:0;background:none;color:var(--muted);padding:2px 6px;border-radius:4px;font:14px/1 var(--sans)}.ftag button:hover{color:var(--ember2)}
.pinpop{display:flex;flex-direction:column;gap:8px;padding:10px;margin:0 6px;border:1px solid var(--line2);border-radius:8px;background:rgba(8,6,4,.7)}
.pinpop input{width:100%;font:13px var(--mono);color:var(--ink);background:#0b0806;border:1px solid var(--line2);border-radius:6px;padding:7px 10px}
.pinpop input:focus{outline:none;border-color:var(--brass3)}
/* Browse… beside the pin box (Nov 23, 2026): the box keeps the row, the button its own width */
.pinrow{display:flex;align-items:stretch;gap:8px;min-width:0}
.pinrow input{flex:1 1 auto;min-width:0;width:auto}
.qps{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font:12px var(--mono);color:var(--muted)}
.qp{font:12px var(--mono);border:1px dashed var(--brass);background:none;color:var(--muted);border-radius:6px;padding:3px 9px}.qp:hover{color:var(--amber2);border-style:solid}
#task{width:100%;resize:none;border:0;background:transparent;color:var(--ink);font:15.5px/1.6 var(--sans);padding:4px 12px;min-height:54px;max-height:40vh;outline:none;display:block;transition:height .18s ease}
#task::placeholder{color:#9a8d77}
body.fresh #task{min-height:clamp(84px,15vh,150px)}
body:not(.fresh) #task{min-height:0}
body:not(.fresh) #task::placeholder{white-space:nowrap}
body:not(.fresh) .case{padding-top:9px;gap:6px}
.rail{position:relative;display:flex;align-items:center;gap:6px 7px;flex-wrap:wrap;padding:7px 15px;border-radius:9px;border:1px solid rgba(150,165,172,.17);background:linear-gradient(180deg,rgba(3,4,5,.84),rgba(16,18,19,.76));box-shadow:inset 0 2px 5px rgba(0,0,0,.95),inset 0 -1px 0 rgba(255,255,255,.07),0 1px 0 rgba(255,255,255,.05)}
.hex{position:absolute;width:9px;height:9px;filter:drop-shadow(0 1px 0 rgba(0,0,0,.9))}.hex.a{left:3px;top:3px}.hex.b{right:3px;top:3px;transform:rotate(30deg)}.hex.c{left:3px;bottom:3px;transform:rotate(12deg)}.hex.d{right:3px;bottom:3px;transform:rotate(-20deg)}
/* one riveted housing, one bat lever, a jewel lamp at each end */
.seg{position:relative;display:inline-flex;align-items:center;gap:0;height:36px;padding:0 8px;border-radius:5px;border:1px solid #0b0704;background-color:#3d2e1a;background-image:radial-gradient(circle at 4.5px 4.5px,#f0d49a 0 1px,#2a1f10 1.7px,transparent 2.2px),radial-gradient(circle at calc(100% - 4.5px) 4.5px,#f0d49a 0 1px,#2a1f10 1.7px,transparent 2.2px),radial-gradient(circle at 4.5px calc(100% - 4.5px),#f0d49a 0 1px,#2a1f10 1.7px,transparent 2.2px),radial-gradient(circle at calc(100% - 4.5px) calc(100% - 4.5px),#f0d49a 0 1px,#2a1f10 1.7px,transparent 2.2px),linear-gradient(180deg,#5d4728,#3a2b17 55%,#2b1f10);box-shadow:inset 0 1px 0 rgba(255,236,196,.38),inset 0 -1px 0 rgba(0,0,0,.6),0 2px 0 #000,0 3px 5px rgba(0,0,0,.6)}
.seg button{display:inline-flex;align-items:center;gap:7px;height:100%;border:0;background:none;color:#b3a385;padding:0 3px;font:500 12px var(--sans);white-space:nowrap;text-shadow:0 -1px 0 rgba(0,0,0,.75);transition:color .2s}
.seg button:hover{color:var(--ink)}
.seg .led{width:11px;height:11px;border-radius:50%;border:1.5px solid #1a1209;background:radial-gradient(circle at 36% 30%,#5a544a,#221e19 70%);box-shadow:0 1px 0 rgba(255,236,196,.3),inset 0 1px 2px rgba(0,0,0,.7);transition:background .2s,box-shadow .2s}
.seg button[aria-checked=true]{color:#FBF4E8}
.seg button[aria-checked=true][data-mode=inspect] .led{background:radial-gradient(circle at 36% 30%,#F0FFF9,#6FD8BC 42%,#1f7a66);box-shadow:0 1px 0 rgba(255,236,196,.3),0 0 9px 2px rgba(92,190,160,.8)}
.seg button[aria-checked=true][data-mode=build] .led{background:radial-gradient(circle at 36% 30%,#FFF0E0,#FF8A52 42%,#b3301a);box-shadow:0 1px 0 rgba(255,236,196,.3),0 0 10px 2px rgba(232,104,60,.9)}
.throw{position:relative;flex:none;width:78px;height:23px;cursor:pointer;background:center/contain no-repeat;filter:drop-shadow(0 2px 2px rgba(0,0,0,.75));transition:none}
.throw::before{content:none}
.bat{display:none}
.warn{flex:none;position:relative;display:inline-flex;flex-direction:column;justify-content:center;gap:1.5px;height:34px;padding:0 12px;border-radius:2px;border:1px solid #5b4526;background:linear-gradient(180deg,#1d1610,#0f0b07);font:500 7.8px/1.15 var(--mono);letter-spacing:.04em;color:#8f744a;white-space:nowrap;box-shadow:inset 0 1px 0 rgba(255,236,196,.1),0 1px 0 #000;transition:color .35s,border-color .35s,box-shadow .35s}
.warn b{font-weight:700;font-size:9px;letter-spacing:.22em}.warn>span{display:inline}.warn{display:inline-block;align-content:center;padding-top:7px}.warn b{display:block;margin-bottom:1.5px}
.warn::before,.warn::after{content:"";position:absolute;top:50%;width:3.5px;height:3.5px;margin-top:-1.75px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f0d49a,#5b4526 75%)}
.warn::before{left:4px}.warn::after{right:4px}
.dock.build .warn{color:#FFD9A0;border-color:#C98052;box-shadow:inset 0 1px 0 rgba(255,236,196,.14),0 0 0 1px rgba(232,104,60,.35),0 0 14px rgba(232,104,60,.45),inset 0 0 10px rgba(232,104,60,.14)}
/* Open Desk: a small flick switch with a pilot dot */
.toggle{position:relative;display:inline-flex;align-items:center;gap:6px;font:12.5px var(--sans);color:var(--muted);cursor:pointer;padding:5px 2px;border-radius:7px;white-space:nowrap}
.toggle input{position:absolute;opacity:0;width:1px;height:1px;margin:0}
.flick{position:relative;flex:none;width:28px;height:16px;border-radius:8px;border:1px solid #8A6B3E;background:#070504;box-shadow:inset 0 2px 3px #000,0 1px 0 rgba(255,236,196,.14)}
.flick i{position:absolute;left:1.5px;top:1.5px;width:13px;height:11px;border-radius:5.5px;background:linear-gradient(180deg,#F1DCA8,#B9935A 50%,#6E5535);box-shadow:inset 0 1px 0 rgba(255,255,255,.5),0 1px 2px rgba(0,0,0,.8);transition:transform .18s cubic-bezier(.34,1.7,.5,1)}
.toggle input:checked+.flick i{transform:translateX(10px)}
.toggle:has(input:focus-visible){outline:2px solid var(--amber);outline-offset:1px}
.pilot{width:6px;height:6px;border-radius:50%;background:#2c2118;box-shadow:inset 0 1px 1px rgba(0,0,0,.7)}
.toggle.on{color:var(--amber2)}.toggle.on .pilot{background:#FFD98A;box-shadow:0 0 7px 2px rgba(232,166,68,.85)}
/* Pin a file: a patch clip in a recessed iron well. The brass jaw swings shut and its pilot lights while the pin drawer is open */
.tool{position:relative;display:inline-flex;align-items:center;gap:7px;height:34px;border:1px solid #000;background:linear-gradient(180deg,#0a0a0a,#1b1c1c);color:#D8CDB8;border-radius:5px;padding:0 10px 0 6px;font:600 12px var(--sans);white-space:nowrap;box-shadow:inset 0 2px 5px #000,inset 0 0 0 1px rgba(0,0,0,.6),0 1px 0 rgba(255,255,255,.1)}
.clip{position:relative;flex:none;width:24px;height:24px;border-radius:50%}
.clip::before{content:"";position:absolute;inset:0;border-radius:50%;background:center/contain no-repeat;filter:drop-shadow(0 1px 2px rgba(0,0,0,.8));transition:none}
.clip::after{content:"";position:absolute;right:-3px;bottom:-2px;width:4px;height:4px;border-radius:50%;background:#2c2118;box-shadow:inset 0 1px 1px rgba(0,0,0,.7);transition:background .2s,box-shadow .2s}
.tool:hover{color:#FFF6DC}.tool:hover .clip::before{filter:brightness(1.2) drop-shadow(0 1px 2px rgba(0,0,0,.8))}
.tool[aria-expanded=true]{color:var(--amber2)}
.tool[aria-expanded=true] .clip::after{background:#FFD98A;box-shadow:0 0 6px 2px rgba(232,166,68,.85)}
/* the turn clock: four seven-segment digits behind dark glass. It runs with a turn and holds the last time, dimmer, after */
.tclock{flex:none;display:inline-flex;align-items:center;gap:1.5px;height:30px;margin-left:auto;padding:0 8px 0 9px;border-radius:4px;border:1px solid #000;background:linear-gradient(180deg,#050403,#12100d);box-shadow:inset 0 2px 5px #000,0 1px 0 rgba(255,255,255,.09),0 0 0 1px rgba(110,85,53,.5)}
.tclock .segs{height:16px;color:#FFB548;opacity:.2;filter:none;transition:opacity .4s}
.tclock .col{flex:none;width:3px;height:16px;margin:0 2px;background:radial-gradient(circle,#FFB548 0 1.1px,transparent 1.5px) 50% 28%/3px 3px no-repeat,radial-gradient(circle,#FFB548 0 1.1px,transparent 1.5px) 50% 74%/3px 3px no-repeat;opacity:.2;transition:opacity .4s}
.tclock.live .segs,.tclock.live .col{opacity:1}.tclock.live .segs{filter:drop-shadow(0 0 2.5px rgba(255,150,40,.85))}
.tclock.held .segs,.tclock.held .col{opacity:.5}
/* Stop: a dark-red push switch between two guard rails */
.guard{position:relative;flex:none;display:inline-flex;align-items:center;height:36px;margin:0 2px 0 3px;padding:0 9px;border-radius:5px;border:1px solid #000;background:linear-gradient(180deg,#0b0b0b,#1c1d1d);box-shadow:inset 0 2px 5px #000,0 1px 0 rgba(255,255,255,.1)}
.guard::before,.guard::after{content:"";position:absolute;top:-3px;bottom:-3px;width:6px;border-radius:3px;background:linear-gradient(90deg,#17181a,#8d9195 40%,#d7dadc 52%,#55585b 78%,#151617);box-shadow:0 1px 2px rgba(0,0,0,.9)}
.guard::before{left:-1px}.guard::after{right:-1px}
.grow{display:none}
.understrip{display:flex;justify-content:space-between;align-items:start;gap:12px;max-width:880px;margin:0 auto;padding:0 4px}
#state{justify-self:start;max-width:100%;min-width:0;margin-top:6px;padding:1px 8px;border-radius:6px;background:rgba(10,8,6,.62);font:12px/1.4 var(--mono);color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-shadow:0 1px 0 rgba(0,0,0,.8)}
#state:empty{visibility:hidden}
/* the memory light (Nov 23, 2026): a small chip between the status line and "Ctrl+Enter sends", hidden while the keeper is idle */
.mempill{flex:none;margin:1px 0 0 auto;display:inline-flex;align-items:center;gap:7px;padding:1px 9px 1px 8px;border-radius:6px;background:rgba(10,8,6,.62);font:12px/1.4 var(--mono);color:var(--muted);white-space:nowrap;text-shadow:0 1px 0 rgba(0,0,0,.8)}
.mempill[hidden]{display:none}
.mempill + .keypref{margin-left:0}
.mled{flex:none;width:7px;height:7px;border-radius:50%;background:var(--amber);box-shadow:0 0 6px rgba(232,166,68,.7)}
.mempill.busy .mled{animation:memPulse 1.4s ease-in-out infinite}
.mempill.done{color:var(--verdi2)}.mempill.done .mled{background:var(--verdi2);box-shadow:0 0 6px rgba(120,200,170,.6)}
@keyframes memPulse{0%,100%{opacity:.35}50%{opacity:1}}
.keypref{justify-self:end;margin-top:1px;border:0;background:rgba(10,8,6,.62);color:var(--muted);font:11.5px/1.45 var(--mono);padding:1px 8px;border-radius:6px;white-space:nowrap;text-shadow:0 1px 0 rgba(0,0,0,.8)}.keypref:hover{color:var(--ink);text-decoration:underline}
/* Stop and Send: bakelite keys in brass collars */
#stop{border:0;background:radial-gradient(ellipse at 50% 18%,#6a2018,#3a0f0b 55%,#1f0705);color:#a8857c;border-radius:5px;padding:5px 10px;font:700 12px var(--sans);letter-spacing:.06em;text-transform:uppercase;box-shadow:inset 0 1px 0 rgba(255,200,180,.22),inset 0 -2px 3px rgba(0,0,0,.6),0 0 0 1.5px #050303,0 2px 0 1.5px #000;transition:transform .07s}
#stop:not(:disabled){background:radial-gradient(ellipse at 50% 18%,#FF7A5C,#C22A1C 50%,#7a130c);color:#FFF1EA;text-shadow:0 0 8px rgba(255,150,120,.9),0 -1px 0 rgba(90,0,0,.6);box-shadow:inset 0 1px 0 rgba(255,220,200,.6),inset 0 -2px 3px rgba(80,0,0,.6),0 0 0 1.5px #050303,0 2px 0 1.5px #000,0 0 14px 3px rgba(232,70,40,.55)}#stop:not(:disabled):active{transform:translateY(1.5px)}#stop:disabled{cursor:default}
.send{border:0;background:linear-gradient(180deg,#FFEBBC,#F5BA58 46%,#CE8E2E);color:#1d1205;border-radius:6px;padding:6px 18px;margin:0 5px 0 4px;font:600 14px var(--sans);text-shadow:0 1px 0 rgba(255,244,214,.55);box-shadow:inset 0 1px 0 rgba(255,255,255,.7),inset 0 -2px 3px rgba(130,66,0,.35),0 0 0 2.5px #120b06,0 0 0 4px #B9935A,0 0 0 5px #2a1f10,0 2px 0 5px #000,0 0 22px 5px rgba(244,180,80,.4);transition:transform .07s}
.send:hover{background:linear-gradient(180deg,#FFF3D4,#F9C873 46%,#DA9C3C)}.send:active{transform:translateY(1.5px)}
.send:disabled{opacity:.55;box-shadow:inset 0 1px 0 rgba(255,255,255,.3),0 0 0 2.5px #120b06,0 0 0 4px #6E5535,0 0 0 5px #2a1f10,0 2px 0 5px #000;cursor:default}
body{--tbh:50px;--roh:calc(var(--ph) + var(--tbh) - 13px);--bw:190px}
/* Pass 4A: the long "Inspect & Plan" / "Build, Archive & Test" only where the row has room for them (the lever grew
   16 px in Pass 3C, so 985 px was no longer enough); the timer, Stop and Send are one group that keeps to the right
   edge, also when the row wraps on a narrow window; during a run Send is hidden and Stop takes its place */
@container case (max-width:1060px){.seg .lx{display:none}}
.gogrp{flex:none;display:inline-flex;align-items:center;column-gap:inherit;margin-left:auto}
.gogrp .tclock{margin-left:0}
.gogrp .send{margin-left:auto}
#run:disabled{display:none}
@container case (max-width:800px){.tool .lx{display:none}.send{padding-inline:14px}}
@container case (max-width:860px){.warn>span{display:block}.warn{padding-top:3px;padding-inline:11px}.warn b{margin-bottom:.5px}.toggle{gap:5px}}
@media (max-width:1500px){.plate{gap:8px 9px;padding-left:12px}.brand{font-size:21px}.tape,.badge{font-size:9.5px;letter-spacing:.08em}.tubes{height:calc(var(--ph) - 44px)}.chassis{gap:8px;padding:0 8px}.loom{margin:0 -8px;flex-basis:10px;min-width:10px}.rack{margin:0 5px}body{--tbh:44px;--bw:76px}.ttl{font-size:20px}.badge .lx{display:none}}
@media (min-width:1101px){.plate{flex-wrap:nowrap}}
@media (max-width:1100px){body{--roh:calc(var(--ph) - 14px)}main{--tpr:calc(var(--kw) + 30px)}.ro{align-self:center;margin:0}.chassis{flex:1 1 100%;flex-wrap:wrap;justify-content:center;padding:6px 8px;gap:8px}.chassis::after,.loom{display:none}.hutch{display:flex}.threadbar{grid-template-columns:minmax(0,1fr) auto}.threadbar>.badge{display:none}}
@media (min-width:1600px){body{--kh:min(38vh,400px)}}
@media (min-width:1900px){.rname{display:grid}body{--ph:132px;--tbh:58px}.brand{font-size:31px}.tape,.badge{font-size:11.5px}}
@media (min-width:2200px){body{--kh:min(36vh,470px)}}
@media (max-width:860px){#side{position:absolute;z-index:40;top:0;bottom:0}.body{position:relative}#col{padding:22px 16px}.dockwrap{padding:8px 12px 14px}.threadbar{padding-left:16px}.reply{padding:20px 18px}.pendant{opacity:.5}body{--kh:150px}.dwr{aspect-ratio:2.9}}
@media (max-height:800px){body{--ph:106px}}
@media (max-height:640px){body.fresh .bench{--H:170px}#hero h1{font-size:38px}}
@media (prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important}}
/* Day 3B: the two painted switches (painted pictures, cut out); they load only in the Lab */
/* two drawn frames each, swapped (never mirrored or animated, so nothing squishes and the light stays put); the frame
   not showing rides along as a zero-size second layer, so both are loaded before the first click */
:where([data-theme=lab]) .throw{background-image:url(/assets/inspect_build_lever.webp),url(/assets/inspect_build_lever_right.webp);background-size:contain,0 0}
:where([data-theme=lab]) .dock.build .throw{background-image:url(/assets/inspect_build_lever_right.webp),url(/assets/inspect_build_lever.webp)}
:where([data-theme=lab]) .clip::before{background-image:url(/assets/pin_lever.webp),url(/assets/pin_lever_up.webp);background-size:contain,0 0}
:where([data-theme=lab]) .tool:is(.pinned,[aria-expanded=true]) .clip::before{background-image:url(/assets/pin_lever_up.webp),url(/assets/pin_lever.webp)}
`;

export { CSS_COMPOSER };
