// workshop_selftest_presence.mjs — 11. the self-test: presence_penalty in Settings → Advanced, and Compact Mode up to 24k
// (Dec 8, 2026). No files are written; the page's own load/save functions run against made-up fields.
import { ConfigError, buildConfig } from "./workshop_config.mjs";
import { presetArgs } from "./workshop_launch_args.mjs";
import { sanitizeProfile } from "./workshop_brain_profiles.mjs";
import { PAGE_DIALOGS } from "./workshop_page_dialogs.mjs";
import { SCRIPT_ADVANCED } from "./workshop_page_script_advanced.mjs";
import { SKIP_MSG, isCompactCtx } from "./workshop_compact.mjs";
import { lastThread, mockWorld, runMock } from "./workshop_selftest_mock.mjs";
import { promptBudgetOf } from "./workshop_window.mjs";

const fnOf = (src, name) => (src.match(new RegExp(`function ${name}\\(\\) \\{[\\s\\S]*?\\n\\}`)) || [""])[0];

async function presenceTests(check) {
  check("compact 24k: isCompactCtx(24576) is on, isCompactCtx(32768) is off", isCompactCtx(24576) === true && isCompactCtx(32768) === false && promptBudgetOf(24576) === 18432, "");
  const w = mockWorld({ nCtx: 24576, script: (n) => (n === 1 ? { calls: [["read_file", { path: "Program/a.mjs" }], ["list_dir", { path: "Program" }]] } : {}) });
  await runMock(w, { task: "look around", mode: "inspect" });
  const st = lastThread(w).turns[0].steps.map((s) => s.label), q1 = w.log.main[0];
  check("compact 24k: a 24,576 window runs in Compact Mode (compact prompt and tools, 28 rounds, one call per turn)",
    st.some((l) => /24,576 context, 18,432 for the prompt · compact mode\)/.test(l)) && q1.toolNames.includes("save_note") && q1.messages[1].content.includes("up to 28 tool rounds")
      && w.log.toolRuns.length === 1 && w.log.main[1].messages.some((m) => m.content === SKIP_MSG), st[0]);

  // ---- the settings: checked, kept, and refused out of range ----
  const cfg = (s) => buildConfig({ backend: { presets: [{ key: "T", model: "Q:\\m.gguf", sampling: s }] } }, "Q:\\x\\Workshop");
  const refused = (s) => { try { cfg(s); return false; } catch (e) { return e instanceof ConfigError && /presence_penalty must be a number from -2 to 2/.test(e.message); } };
  const kept = (v) => { try { return cfg({ presence_penalty: v }).backend.presets[0].sampling.presence_penalty; } catch (e) { return `error: ${e.message}`; } };
  const keptAll = [0.35, -0.5, 2, -2].map(kept), refusedAll = [2.5, -2.01, "1", null].map((v) => refused({ presence_penalty: v }));
  check("presence_penalty: -2 to 2 is kept (\"presence-penalty\" too); 2.5, -2.01, text and null are refused with the range",
    keptAll.join() === "0.35,-0.5,2,-2" && cfg({ "presence-penalty": 1 }).backend.presets[0].sampling.presence_penalty === 1 && refusedAll.every(Boolean), JSON.stringify([keptAll, refusedAll]));
  const once = cfg({ temp: 0.7, presence_penalty: 0.35 }).backend.presets[0], twice = cfg(JSON.parse(JSON.stringify(once.sampling))).backend.presets[0];
  check("presence_penalty: round-trips through the settings unchanged", JSON.stringify(twice.sampling) === JSON.stringify({ temp: 0.7, presence_penalty: 0.35 }), JSON.stringify(twice.sampling));
  const be = { baseUrl: "http://127.0.0.1:28600", model: "", serverArgs: [] }, argsOf = (s) => presetArgs(be, cfg(s).backend.presets[0]).args;
  const a1 = argsOf({ presence_penalty: 0.35 }), a2 = argsOf({ temp: 0.7 }), a3 = argsOf({ presence_penalty: -0.5 });
  check("presence_penalty: set, it reaches llama-server as --presence-penalty <n>; unset, no flag at all",
    a1.join(" ").includes("--presence-penalty 0.35") && a3.join(" ").includes("--presence-penalty -0.5") && !a2.includes("--presence-penalty"), a1.join(" "));
  const prof = sanitizeProfile({ id: "pp", backend: "llamacpp", preset: "T", sampling: { presence_penalty: -1 } }), profBad = sanitizeProfile({ id: "pp", backend: "llamacpp", preset: "T", sampling: { presence_penalty: 3 } });
  check("presence_penalty: a Brain Profile takes the same -2 to 2", prof.profile.sampling.presence_penalty === -1 && !prof.dropped.length && profBad.profile.sampling.presence_penalty === undefined && profBad.dropped.includes("sampling.presence_penalty"), JSON.stringify([prof, profBad]));

  // ---- the page: the field, and Advanced's own load and save ----
  check("Settings → Advanced: a Presence penalty field (-2 to 2, step 0.05) right after Min-p in Sampling & thinking",
    /<input id="aMinP"[^>]*>\s*<label for="aPresPen" data-i18n="adv.presence">Presence penalty<\/label><input id="aPresPen" type="number" min="-2" max="2" step="0.05">/.test(PAGE_DIALOGS), "");
  // a made-up field: like the page's, its value is always text
  const field = () => { let v = ""; return { get value() { return v; }, set value(x) { v = String(x ?? ""); }, checked: false, disabled: false, hidden: false, textContent: "", innerHTML: "" }; };
  const els = new Map(), $ = (id) => { if (!els.has(id)) els.set(id, field()); return els.get(id); };
  const commit = new Function("$", "advBe", "advAt", "num", `${fnOf(SCRIPT_ADVANCED, "advCommit")}\nadvCommit();`);
  const fill = new Function("$", "advBe", "advAt", "setBrowseShow", "t", "msg", "advGpuOptions", "advLoras", "SET", "ADV_FIELDS", "advDelArmed", `${fnOf(SCRIPT_ADVANCED, "advFill")}\nadvFill();`);
  const num = (v, d) => { const n = parseFloat(v); return isFinite(n) ? n : d; }, noop = () => {};
  const preset = { key: "T", label: "", model: "m.gguf", loras: [], sampling: { repeat_penalty: 1.05, presence_penalty: -0.5, temp: 0.6 } }, be2 = () => ({ presets: [preset] });
  fill($, be2, 0, noop, String, noop, noop, noop, {}, [], false);
  const loaded = $("aPresPen").value;
  $("aPresPen").value = " 0.4 "; commit($, be2, 0, num);
  const saved = { ...preset.sampling };
  $("aPresPen").value = ""; commit($, be2, 0, num);
  check("Settings → Advanced: the preset's presence_penalty fills the field; a number is saved, a blank field leaves it unset; repeat_penalty is kept",
    loaded === "-0.5" && saved.presence_penalty === 0.4 && saved.repeat_penalty === 1.05 && saved.temp === 0.6 && !("presence_penalty" in preset.sampling) && preset.sampling.repeat_penalty === 1.05,
    JSON.stringify({ loaded, saved, after: preset.sampling }));
  check("Settings → Advanced: Reset empties the Presence penalty field, and it is switched off with the rest when there is no preset",
    /\$\("aSampReset"\)\.onclick = [\s\S]*?\$\("aPresPen"\)\.value = "";/.test(SCRIPT_ADVANCED) && /const ADV_FIELDS = \[[^\]]*"aPresPen"/.test(SCRIPT_ADVANCED), "");
}

export { presenceTests };
