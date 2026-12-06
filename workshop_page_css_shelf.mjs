// workshop_page_css_shelf.mjs — the page's styles, part 2: the side list (shelf, book stacks, plaques, magnifier, card file, thread card), the Library and the prompt card deck
// Part of the Workshop Lead page (workshop_page.mjs joins the parts; the page stays one inline file).
// The text is String.raw, exactly as it is sent: no ${…} and no backticks inside.

const CSS_SHELF = String.raw`/* ---- the walnut rack (thread list) ---- */
.body{flex:1;display:flex;min-height:0}
#side{position:relative;z-index:4;width:var(--sw);flex:none;display:flex;flex-direction:column;background:#0e0906;border-right:5px solid #080706;box-shadow:inset -1px 0 0 rgba(185,147,90,.5),1px 0 0 rgba(232,166,68,calc(.06 + .16*var(--w))),10px 0 26px rgba(0,0,0,.5)}
body.collapsed #side{display:none}
.sidewood{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;will-change:transform;opacity:.5}
.sidein{position:relative;flex:1;min-height:0;overflow-x:hidden;overflow-y:auto;scrollbar-width:thin;padding:8px 0 12px;display:flex;flex-direction:column;align-items:center}
/* one shelf, at the painting's own proportions (918 x 1476). --u is one pixel of the painting. Back to front: the shelf,
   the book stacks packed along its planks, the two front legs (their own picture, laid over the books), then the plaques */
.shelf{position:relative;z-index:0;flex:none;width:100%;margin-top:calc(var(--sw)*.045);aspect-ratio:918/1476;container-type:inline-size}
.shelf *{--u:calc(100cqw/918)}
.shback,.shlegs{position:absolute;inset:0;background:center/100% 100% no-repeat;pointer-events:none}
:where([data-theme=lab]) .shback{background-image:url(/assets/chevron_shelf_back.png)}
.shlegs{z-index:2}
:where([data-theme=lab]) .shlegs{background-image:url(/assets/chevron_shelf_front.png)}
/* three stacks to a plank, shoulder to shoulder, standing on the plank's top edge */
.bay{position:absolute;left:0;right:0;display:flex;justify-content:center;align-items:flex-end;gap:calc(3*var(--u));pointer-events:none}
.bay.r0{top:14.57%;height:21.75%}.bay.r1{top:39.63%;height:21.95%}.bay.r2{top:65.04%;height:22.36%}
.slot{position:relative;flex:none;width:min(calc(300*var(--u)),calc(278*var(--u)*var(--ar)));aspect-ratio:var(--ar)}
.stack{position:absolute;inset:0;z-index:1;margin:0;padding:0;border:0;background:none;transform-origin:50% 100%;filter:drop-shadow(0 2px 2px rgba(0,0,0,.65));pointer-events:auto;transition:transform .2s cubic-bezier(.3,1.3,.5,1),filter .2s}
.bk{position:absolute;inset:0;background:center bottom/100% 100% no-repeat;pointer-events:none}
.bs1{--ar:1.12;--lx:4.8%;--lt:3%;--lb:17%;--cx:41.4%;--ct:6.3%;--cb:13.3%;--rx:75.9%;--rt:1.3%;--rb:7.7%}:where([data-theme=lab]) .bs1 .bk{background-image:url(/assets/book_01.png)}.bs2{--ar:1.067;--lx:0.6%;--lt:0.7%;--lb:1.3%;--cx:45.9%;--ct:3.7%;--cb:8.3%;--rx:75.9%;--rt:1%;--rb:6.7%}:where([data-theme=lab]) .bs2 .bk{background-image:url(/assets/book_02.png)}.bs3{--ar:0.99;--lx:0.7%;--lt:9.4%;--lb:11%;--cx:38.5%;--ct:0.3%;--cb:4%;--rx:75.7%;--rt:23.4%;--rb:25.8%}:where([data-theme=lab]) .bs3 .bk{background-image:url(/assets/book_03.png)}.bs4{--ar:0.703;--lx:3.3%;--lt:0%;--lb:1%;--cx:44.5%;--ct:2.3%;--cb:5%;--rx:75.8%;--rt:3%;--rb:5.3%}:where([data-theme=lab]) .bs4 .bk{background-image:url(/assets/book_04.png)}.bs5{--ar:1.297;--lx:3.8%;--lt:10.5%;--lb:12%;--cx:33.9%;--ct:14.3%;--cb:17.3%;--rx:80%;--rt:15.8%;--rb:30.5%}:where([data-theme=lab]) .bs5 .bk{background-image:url(/assets/book_05.png)}.bs6{--ar:1.215;--lx:4.9%;--lt:0.4%;--lb:47.9%;--cx:34.5%;--ct:1.8%;--cb:2.5%;--rx:75.9%;--rt:2.8%;--rb:18%}:where([data-theme=lab]) .bs6 .bk{background-image:url(/assets/book_06.png)}.bs7{--ar:1.22;--lx:0.3%;--lt:22.3%;--lb:24.1%;--cx:47.4%;--ct:0.7%;--cb:6.4%;--rx:79.9%;--rt:15.2%;--rb:16%}:where([data-theme=lab]) .bs7 .bk{background-image:url(/assets/book_07.png)}.bs8{--ar:1.255;--lx:4.3%;--lt:1.5%;--lb:2.2%;--cx:40%;--ct:0.7%;--cb:1.8%;--rx:75.9%;--rt:1.1%;--rb:16.4%}:where([data-theme=lab]) .bs8 .bk{background-image:url(/assets/book_08.png)}.bs9{--ar:0.95;--lx:5.6%;--lt:3.3%;--lb:24.3%;--cx:33.7%;--ct:4.3%;--cb:4.7%;--rx:75.8%;--rt:0.3%;--rb:18.7%}:where([data-theme=lab]) .bs9 .bk{background-image:url(/assets/book_09.png)}
.stack:hover,.stack:focus-visible,.slot.hot .stack{transform:translateY(-2px) scale(1.04);filter:brightness(1.25) drop-shadow(0 0 7px rgba(255,180,80,.6))}
.stack:focus-visible{outline:none}
.slot.cur .stack{filter:brightness(1.12) drop-shadow(0 0 6px rgba(255,196,104,.85))}
/* bookmark ribbons: worn woven cloth, tucked in behind the books and standing up above them. On the left-hand stack they
   sit at its left edge, on the right-hand stack at its right edge and in the middle stack at its middle: clear of the legs */
.rib{position:absolute;width:max(6px,calc(22*var(--u)));border-radius:1px 1.5px 0 0;transform-origin:50% 100%;transform:rotate(-2.5deg);clip-path:polygon(0 3%,100% 0,100% 100%,0 100%);pointer-events:none;
  background:linear-gradient(180deg,rgba(255,255,255,.12),transparent calc(10*var(--u)),transparent calc(26*var(--u)),rgba(0,0,0,.62) calc(47*var(--u))),repeating-linear-gradient(90deg,rgba(0,0,0,.2) 0 1px,transparent 1px 2px),repeating-linear-gradient(0deg,rgba(255,255,255,.09) 0 1px,transparent 1px 3px),linear-gradient(90deg,rgba(0,0,0,.34),transparent 28%,rgba(255,255,255,.1) 52%,transparent 72%,rgba(0,0,0,.38)),var(--rc,#A88A3C)}
.rib+.rib{margin-left:max(8px,calc(29*var(--u)));margin-top:calc(9*var(--u));transform:rotate(2deg)}
.slot.c0 .rib{left:var(--lx);top:calc(var(--lt) - 44*var(--u));height:calc(var(--lb) - var(--lt) + 58*var(--u))}
.slot.c1 .rib{left:var(--cx);top:calc(var(--ct) - 44*var(--u));height:calc(var(--cb) - var(--ct) + 58*var(--u))}
.slot.c2 .rib{left:var(--rx);top:calc(var(--rt) - 44*var(--u));height:calc(var(--rb) - var(--rt) + 58*var(--u))}
.rib.gold{--rc:#A88A3C}.rib.crimson{--rc:#6E1F2B}.rib.amber{--rc:#A2632B}.rib.verdigris{--rc:#4C7B70}.rib.cobalt{--rc:#35476B}.rib.ivory{--rc:#C9BD9C}
/* the thread's short name, set into the plank's front edge under its stack */
.plaque{position:absolute;z-index:3;left:1px;right:1px;top:calc(100% - 2*var(--u));height:max(12.5px,calc(40*var(--u)));padding:0 3px;border:1px solid #8A6B3E;border-radius:2px;background:linear-gradient(180deg,#1a120b,#0b0705);color:#F1DFB0;font:600 clamp(9px,calc(27*var(--u)),12.5px)/1 var(--sans);letter-spacing:.01em;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:inset 0 1px 0 rgba(255,236,196,.16),0 1px 2px rgba(0,0,0,.8);pointer-events:auto}
.plaque:hover{color:#FFF6DC;border-color:var(--brass4)}
.slot.cur .plaque{border-color:var(--tung);background:linear-gradient(180deg,#3a2a12,#1c1408);color:#FFF4CC;box-shadow:inset 0 1px 0 rgba(255,244,214,.35),0 0 10px rgba(232,166,68,.6),0 1px 2px rgba(0,0,0,.8)}
.slot.running .plaque{animation:pulse 1.5s ease-in-out infinite}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
.tmore{position:absolute;z-index:3;top:8%;right:4%;opacity:0;border:1px solid var(--brass2);background:rgba(10,7,5,.86);color:#F4E4B8;border-radius:5px;padding:0 5px 3px;font:700 13px/1 var(--sans);letter-spacing:.06em;pointer-events:auto;transition:opacity .15s}
.slot.c0 .tmore{right:auto;left:4%}
.slot:hover .tmore,.slot:focus-within .tmore,.slot.hot .tmore{opacity:1}.tmore:hover{background:#000;border-color:var(--amber)}
.shelfnote{position:absolute;z-index:3;left:12%;right:12%;top:24%;padding:7px 10px;border-radius:4px;background:rgba(10,7,5,.84);font-size:12.5px;line-height:1.4;color:var(--muted);text-align:center}
/* the magnifying glass (search) stands on the top plank; Pass 5A moved the card wheel off the shelf (see below), so the
   plank's right-hand spot is free for a future tool */
.mag,.rolo{position:absolute;z-index:3;margin:0;padding:0;border:0;background:none;cursor:pointer}
.mag{left:21%;width:26%;bottom:89.65%;aspect-ratio:1721/679}
/* Pass 5A: the card wheel stands in the bench's lower-right gutter, beside the message box, centred under the knife
   switch's column (the bulb and Stop brain above it), turned to face the box: only its picture is mirrored, so the
   button's hit area and tooltip stay put. --rw: its size; --wgut: the room it takes from the right edge, gap included */
main{--rw:clamp(56px,var(--kw),120px);--wgut:calc(12px + (var(--kw) + var(--rw))/2 + 14px)}
.rolo{right:calc(12px + (var(--kw) - var(--rw))/2);bottom:18px;width:var(--rw);aspect-ratio:1}
@media (min-width:1025px){
  :root[data-theme=lab] body.fresh .dockwrap{padding-inline:max(32px,var(--wgut))}
  :root[data-theme=lab] body:not(.fresh) .dockwrap{padding-right:max(var(--padr),var(--wgut))}
  :root[data-theme=lab] .cardsdwr{display:none}
}
/* 1024px and narrower: no room in the gutter, so the wheel steps aside and the Cards drawer beside Library opens the deck */
@media (max-width:1024px){:root[data-theme=lab] .rolo{display:none}}
.magimg,.roloimg{position:absolute;inset:0;background:center/100% 100% no-repeat;transform-origin:50% 100%;transition:filter .2s,transform .2s cubic-bezier(.3,1.3,.5,1)}
.magimg{filter:brightness(1.3) drop-shadow(0 2px 2px rgba(0,0,0,.75));clip-path:inset(-15% -15% 4% -15%)}
:where([data-theme=lab]) .magimg{background-image:url(/assets/magnifier.png)}
.roloimg{filter:brightness(1.08) drop-shadow(0 2px 2px rgba(0,0,0,.8));transform:scaleX(-1)}
:where([data-theme=lab]) .roloimg{background-image:url(/assets/card_wheel.png)}
.mag:hover .magimg,.mag:focus-visible .magimg,.mag[aria-expanded=true] .magimg{filter:brightness(1.6) drop-shadow(0 0 5px rgba(255,190,90,.6))}
.rolo:hover .roloimg,.rolo:focus-visible .roloimg{filter:brightness(1.3) drop-shadow(0 0 6px rgba(255,190,90,.6));transform:scaleX(-1) translateY(-1px) scale(1.04)}
.rolo:active .roloimg{transform:scaleX(-1) translateY(1px) scale(.98)}
/* Pass 5A: at 860px and narrower the shelf lies over the bench; the bench behind it dims, and a click there closes it */
@media (max-width:860px){body:not(.collapsed) main::after{content:"";position:absolute;inset:0;z-index:30;background:rgba(0,0,0,.45)}}
/* the knife switch's glow and the bulb's halo reach past the right edge: clipped, so the page can't be nudged sideways */
.plate,main{overflow-x:clip}
.mag:focus-visible,.rolo:focus-visible{outline:none}
.fdot{position:absolute;left:11%;top:22%;width:max(6px,22%);aspect-ratio:1;max-width:9px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#FFF4D6,#E8A644 55%,#8a5a14);box-shadow:0 0 7px 2px rgba(232,166,68,.85);opacity:0;transition:opacity .2s}
.mag.on .fdot{opacity:1}
.searchpop{position:absolute;z-index:6;left:3%;right:3%;top:calc(214*var(--u));display:flex;align-items:center;gap:4px;padding:5px 5px 5px 9px;border:1px solid var(--brass3);border-radius:6px;background:linear-gradient(180deg,#2c1f14,#150e08);box-shadow:inset 0 1px 0 rgba(255,236,196,.2),0 10px 22px rgba(0,0,0,.8);opacity:0;visibility:hidden;transform:translateY(-7px) scale(.97);transform-origin:50% 0;transition:opacity .16s,transform .18s cubic-bezier(.3,1.3,.5,1),visibility 0s .18s}
.searchpop.open{opacity:1;visibility:visible;transform:none;transition-delay:0s}
#search{flex:1;min-width:0;height:27px;padding:0 6px;border:1px solid #33271b;border-radius:4px;background:#080604;color:var(--ink);font:13.5px var(--sans);box-shadow:inset 0 2px 4px rgba(0,0,0,.8)}
#search::placeholder{color:#93866f}#search:focus{outline:none;border-color:var(--tung)}#search::-webkit-search-cancel-button{display:none}
.popx{flex:none;width:25px;height:27px;border:0;border-radius:4px;background:none;color:var(--muted);font:16px/1 var(--sans)}.popx:hover{color:var(--ink);background:#33261a}
/* the card that opens beside the shelf for the stack under the pointer */
.tcard{position:fixed;z-index:70;width:278px;padding:11px 12px 9px;border:1px solid var(--brass3);border-radius:6px;background:linear-gradient(180deg,#2a1e13,#150e08);box-shadow:inset 0 1px 0 rgba(255,236,196,.18),inset 0 0 0 3px #1c130b,inset 0 0 0 4px rgba(185,147,90,.3),0 16px 34px rgba(0,0,0,.85);opacity:0;visibility:hidden;transform:translateX(-6px);transition:opacity .14s,transform .16s,visibility 0s .16s}
.tcard.open{opacity:1;visibility:visible;transform:none;transition-delay:0s}
.tcard .tt{font:400 19px/1.22 var(--serif);color:#F4E4B8;overflow-wrap:anywhere}
.tcard .tm,.lrow .tm{margin-top:4px;font:11px/1.4 var(--mono);letter-spacing:.03em;color:var(--muted)}
.lacts{display:flex;align-items:center;flex-wrap:wrap;gap:5px}
.tcard .lacts{margin-top:9px;padding-top:8px;border-top:1px solid var(--line2)}
.lacts>button{border:1px solid var(--line2);background:rgba(8,6,4,.6);color:var(--ink);border-radius:5px;padding:4px 9px;font:12.5px var(--sans);white-space:nowrap}
.lacts>button:hover{border-color:var(--brass3);color:#FFF6DC}.lacts>button.danger{color:var(--ember2)}.lacts>button.danger:hover{border-color:var(--ember)}
.lacts .sure{flex:1 1 100%;font-size:12.5px;line-height:1.4;color:var(--muted)}
.marks{display:inline-flex;align-items:center;gap:5px;padding:0 4px}
.marks button{display:block;flex:none;width:13px;height:19px;padding:0;border:0;border-radius:0;clip-path:polygon(0 0,100% 0,100% 100%,50% 76%,0 100%);background:var(--rc);opacity:.7}
.marks button:hover{opacity:1}
.marks button[aria-pressed=true]{opacity:1;width:16px;height:23px}
.marks button.none{clip-path:none;width:15px;height:15px;border-radius:50%;border:1.5px solid var(--muted);background:linear-gradient(135deg,transparent 45%,var(--muted) 45% 55%,transparent 55%)}
.mk.crimson{--rc:#8A2836}.mk.amber{--rc:#B87434}.mk.verdigris{--rc:#5C9486}.mk.cobalt{--rc:#445C8C}.mk.ivory{--rc:#D6CBAB}
.rn{width:100%;font:500 14px var(--sans);color:var(--ink);background:#0d0906;border:1px solid var(--brass3);border-radius:6px;padding:4px 8px}
/* ---- the Library: every saved thread, as a ledger ---- */
.lib{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(4,3,2,.74)}
.libpanel{display:flex;flex-direction:column;width:min(980px,calc(100vw - 48px));height:min(780px,calc(100vh - 64px));border:1px solid var(--brass3);border-radius:8px;background-color:#18110b;background-image:linear-gradient(180deg,rgba(255,200,116,.07),transparent 180px),var(--grain);box-shadow:inset 0 1px 0 rgba(255,236,196,.2),inset 0 0 0 4px #120c07,inset 0 0 0 5px rgba(185,147,90,.35),0 30px 80px #000}
.libhead{flex:none;display:flex;align-items:center;flex-wrap:wrap;gap:10px 14px;padding:16px 18px 13px 22px;border-bottom:1px solid rgba(0,0,0,.7);box-shadow:0 1px 0 rgba(185,147,90,.25)}
.libhead h2{margin:0 6px 0 0;font:400 28px/1 var(--serif);color:var(--brass4)}
#libSearch{flex:1 1 200px;min-width:0;height:34px;padding:0 11px;border:1px solid #6E5535;border-radius:5px;background:#080604;color:var(--ink);font:14.5px var(--sans);box-shadow:inset 0 2px 5px rgba(0,0,0,.85)}
#libSearch::placeholder{color:#93866f}#libSearch:focus{outline:none;border-color:var(--tung)}
.libtabs{display:inline-flex;padding:2px;border:1px solid var(--line2);border-radius:7px;background:rgba(0,0,0,.4)}
.libtabs button{border:0;background:none;color:var(--muted);border-radius:5px;padding:5px 12px;font:13px var(--sans)}
.libtabs button:hover{color:var(--ink)}
.libtabs button[aria-pressed=true]{background:linear-gradient(180deg,#C7A468,#8a6b3e);color:#1d1205;font-weight:600}
.libx{border:1px solid var(--line2);background:none;color:var(--muted);border-radius:6px;width:34px;height:34px;font:20px/1 var(--sans)}.libx:hover{color:var(--ink);border-color:var(--brass3)}
.liblist{flex:1;min-height:0;overflow:auto;padding:6px 12px 10px 14px}
.lrow{display:flex;align-items:center;gap:12px;padding:8px 8px 8px 6px;border-bottom:1px solid rgba(185,147,90,.14)}
.lrow:hover{background:rgba(255,214,160,.04)}
.lrow.cur{background:linear-gradient(90deg,rgba(232,166,68,.13),transparent 70%)}
.lthumb{position:relative;flex:none;width:46px;height:46px}.lthumb .bk{background-size:contain}
.lthumb .rib{left:auto;top:-4px;right:7px;width:6px;height:15px;margin:0;background:var(--rc,#A88A3C)}.lthumb .rib+.rib{right:16px;margin:0}
.lopen{flex:1 1 0;min-width:0;text-align:left;border:0;background:none;padding:0;color:inherit}
.lrow .tt{display:block;font:400 19px/1.25 var(--serif);color:#F4E4B8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lopen:hover .tt{color:#FFF6DC;text-decoration:underline;text-decoration-color:rgba(232,166,68,.6)}
.lrow .rn{flex:1 1 0;min-width:0;font:400 18px var(--serif)}
.lrow .lacts{flex:none;justify-content:flex-end;max-width:56%}
.libempty{padding:40px 20px;text-align:center;color:var(--muted)}
.libfoot{flex:none;display:flex;align-items:center;gap:10px;padding:10px 18px 12px 22px;border-top:1px solid rgba(0,0,0,.7);box-shadow:inset 0 1px 0 rgba(185,147,90,.2);font:12px var(--mono);color:var(--muted)}
.libpath{color:#F2D9B0;background:rgba(8,6,4,.7);border:1px solid var(--line2);border-radius:5px;padding:3px 8px;user-select:all}
.libfoot button{border:1px solid var(--brass2);background:none;color:var(--amber2);border-radius:6px;padding:4px 11px;font:12.5px var(--sans)}.libfoot button:hover{border-color:var(--amber)}
.libfoot button.done{color:var(--verdi2);border-color:#40705f}
.libfoot .grow2{flex:1}

/* ---- the prompt card deck: index cards from the card file on the shelf ---- */
.deckpanel{width:min(1040px,calc(100vw - 48px));height:auto;max-height:calc(100vh - 56px)}
.decksub{flex:1 1 200px;min-width:0;font:13px/1.4 var(--sans);color:var(--muted)}
.decknote{flex-basis:100%;order:3;color:var(--amber2)}.decknote:empty{display:none}
.deckgrid{flex:1 1 auto;min-height:120px;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(288px,1fr));gap:16px;padding:18px 20px 20px}
.pcard{position:relative;display:flex;flex-direction:column;min-height:158px;border-radius:3px;background-color:#D9CBA6;background-image:linear-gradient(180deg,transparent 0 39px,#A2463C 39px 40.5px,transparent 40.5px),repeating-linear-gradient(180deg,transparent 0 22px,rgba(60,84,110,.3) 22px 23px),linear-gradient(160deg,rgba(255,250,235,.5),transparent 40%,rgba(88,60,24,.24));background-position:0 0,0 44px,0 0;box-shadow:0 1px 0 rgba(255,250,235,.7) inset,0 10px 18px -8px #000,0 2px 3px rgba(0,0,0,.6);transition:transform .16s cubic-bezier(.3,1.3,.5,1),box-shadow .16s}
.pcard:hover,.pcard:focus-within{transform:translateY(-3px) rotate(-.4deg);box-shadow:0 1px 0 rgba(255,250,235,.7) inset,0 16px 22px -8px #000,0 0 0 2px var(--amber)}
.puse{flex:1;display:flex;flex-direction:column;align-items:stretch;gap:9px;border:0;background:none;padding:9px 14px 6px;text-align:left;color:#2a1d10}
.puse:focus-visible{outline:none}
.puse .pt{font:400 21px/1.15 var(--serif);color:#2a1a0c;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.puse .px{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden;font:12.5px/23px var(--mono);color:#3b2c1c;white-space:pre-wrap;overflow-wrap:anywhere}
.pacts{display:flex;justify-content:flex-end;align-items:center;gap:4px;padding:0 8px 7px}
.pacts button{border:0;background:none;border-radius:4px;padding:3px 8px;font:600 11.5px var(--sans);color:#5d4526}
.pacts button:hover{background:rgba(60,40,10,.14);color:#2a1a0c}.pacts button.danger{color:#8E2A1E}
.pacts .sure{margin-right:auto;padding-left:6px;font:12px var(--sans);color:#5d2a1e}
.padd{min-height:158px;border:1.5px dashed rgba(185,147,90,.55);border-radius:3px;background:rgba(255,220,160,.03);color:var(--brass4);font:400 21px var(--serif)}
.padd:hover{border-color:var(--amber);color:#FFF6DC;background:rgba(255,220,160,.07)}
.deckedit{flex:none;display:grid;grid-template-columns:minmax(0,1fr);gap:8px;padding:14px 20px 16px;border-top:1px solid rgba(0,0,0,.7);box-shadow:inset 0 1px 0 rgba(185,147,90,.2)}
.deckedit input,.deckedit textarea{width:100%;border:1px solid #6E5535;border-radius:5px;background:#080604;color:var(--ink);padding:7px 10px;box-shadow:inset 0 2px 5px rgba(0,0,0,.85)}
.deckedit input{font:400 19px var(--serif)}.deckedit textarea{font:13px/1.55 var(--mono);resize:vertical;min-height:74px;max-height:30vh}
.deckedit input:focus,.deckedit textarea:focus{outline:none;border-color:var(--tung)}
.deckbtns{display:flex;align-items:center;gap:8px}
.deckbtns button{border:1px solid var(--brass2);background:none;color:var(--amber2);border-radius:6px;padding:5px 13px;font:13px var(--sans)}.deckbtns button:hover{border-color:var(--amber)}
.deckbtns .primary{border-color:#2a1f10;background:linear-gradient(180deg,#FFEBBC,#F5BA58 46%,#CE8E2E);color:#1d1205;font-weight:600}
#deckNote{font:12px var(--mono);color:var(--ember2)}
`;

export { CSS_SHELF };
