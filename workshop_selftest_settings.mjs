// workshop_selftest_settings.mjs — 11. the self-test, part 4 (Nov 20, 2026): the settings, the fence on the Workshop's own
// files, and the fence built from another root. No brain, nothing on disk is changed.
import { readFileSync } from "node:fs";
import path from "node:path";
import { FenceError, fence, makeFence, rel } from "./workshop_fence.mjs";
import { APP_DIR, CONFIG, CONFIG_FILE, CONFIG_FROM, ConfigError, FENCE, buildConfig, fenceProfile, profileKey, publicDefaults, readConfigFile } from "./workshop_config.mjs";
import { HOUSE_PROFILE } from "./workshop_selftest_profile.mjs";
import { PAGE, escHtml, renderPage } from "./workshop_page.mjs";
import { recallMissing } from "./workshop_helpers.mjs";
import { PROGRAM, W } from "./workshop_consts.mjs";
import { existsSync } from "node:fs";

async function settingsTests(check) {
  const blockedBy = (f) => (p, opts = {}) => { try { f(p, opts); return null; } catch (e) { return e instanceof FenceError ? e.message : `other error: ${e.message}`; } };
  const blocked = blockedBy(fence), wr = { write: true };

  // ---- the Workshop's own modules, settings, prompt cards and language files: the Coder may read them, never write them ----
  const own = ["D:\\Demo\\Workshop\\workshop_config.json", "D:\\Demo\\Workshop\\workshop_config.bak.json", "D:\\Demo\\Workshop\\prompt_cards.json", "D:\\Demo\\Workshop\\prompt_cards.bak.json",
    "D:\\Demo\\Workshop\\locales\\en.json", "D:\\Demo\\Workshop\\locales\\de.json", "D:\\Demo\\Workshop\\locales\\sub\\x.json",
    "D:\\Demo\\Workshop\\workshop_lead.mjs", "D:\\Demo\\Workshop\\workshop_fence.mjs", "D:\\Demo\\Workshop\\workshop_config.mjs", "D:\\Demo\\Workshop\\workshop_server.mjs",
    "D:\\Demo\\Workshop\\workshop_cards.mjs", "D:\\Demo\\Workshop\\workshop_i18n.mjs", "D:\\Demo\\Workshop\\workshop_page_css_plate.mjs", "D:\\Demo\\Workshop\\workshop_selftest.mjs",
    "D:\\Demo\\Workshop\\workshop_brand_new.mjs", "D:\\Demo\\Workshop\\launch_workshop_brain.cjs", "D:\\Demo\\Workshop\\AGENTS.md",
    "d:/demo/workshop/WORKSHOP_CONFIG.JSON", "Workshop/prompt_cards.json", "D:\\Demo\\Workshop\\Shelf\\..\\workshop_fence.mjs", "Program\\..\\Workshop\\locales\\en.json"];
  for (const p of own) check(`write refused (the Workshop's own): ${p}`, !!blocked(p, wr) && !!blocked(p, { write: true, allowDesk: true }), "write was allowed");
  for (const p of ["D:\\Demo\\Workshop\\workshop_config.json", "D:\\Demo\\Workshop\\prompt_cards.json", "D:\\Demo\\Workshop\\locales\\en.json", "D:\\Demo\\Workshop\\workshop_fence.mjs"])
    check(`read allowed (the Workshop's own): ${p}`, !blocked(p), blocked(p));
  for (const p of ["D:\\Demo\\Workshop\\staging\\workshop_port.mjs", "D:\\Demo\\Workshop\\workshop_notes.md", "D:\\Demo\\Workshop\\localesNotes.md",
    "D:\\Demo\\Workshop\\tests\\cards-tests.mjs", "D:\\Demo\\Program\\workshop_helper.mjs", "D:\\Demo\\Program\\prompt_cards.json"])
    check(`write still allowed (look-alike): ${p}`, !blocked(p, wr), blocked(p, wr));
  check("fence: the Demo's old messages are unchanged (allowed folders, the owner's name)",
    /outside the Workshop's allowed folders \(Program, Workshop, Design, Archive, D:\\Demo\\\*\.md, A:\\NICO\)\.$/.test(blocked("C:\\Windows\\x.txt") || "")
    && /only when Riley ticks the box/.test(blocked("D:\\Demo\\Alice\\Journal") || "") && /are changed by Riley only/.test(blocked("D:\\Demo\\Workshop\\workshop_lead.mjs", wr) || ""),
    [blocked("C:\\Windows\\x.txt"), blocked("D:\\Demo\\Alice\\Journal")].join(" | "));
  check("rel(): strips the settings' root, whatever its length", rel("D:\\Demo\\Program\\home.mjs") === "Program/home.mjs" && rel("d:\\DEMO\\LOGBOOK.md") === "LOGBOOK.md" && rel("A:\\NICO\\src\\app.mjs") === "A:/NICO/src/app.mjs" && rel("A:\\Housework\\x.md") === "A:/Housework/x.md",
    [rel("D:\\Demo\\Program\\home.mjs"), rel("A:\\Housework\\x.md")].join(" "));

  // ---- the same rules on a made-up workspace whose root has three parts (Q:\Projects\Bench), not D:\Demo's two ----
  const other = makeFence(fenceProfile(buildConfig({ root: "Q:\\Projects\\Bench", ownerName: "Sam",
    folders: { app: "Lab", code: "src", archive: "Backups", allowed: ["src", "Lab", "Backups"], rootMarkdown: true, notes: ["Lab"], noWrite: ["src\\vendor"], extraRoots: ["Q:\\Shared"] },
    privacy: { companions: ["kai"], extraPrivateWords: ["leaf"], extraPrivateFolderWords: [] } }, "Q:\\Projects\\Bench\\Lab")));
  const ob = blockedBy(other.fence);
  for (const p of ["Q:\\Projects\\Bench\\src\\app.mjs", "src/app.mjs", "Q:\\Projects\\Bench\\README.md", "Q:\\Shared\\notes.txt", "Q:\\Projects\\Bench\\Backups\\2026-11-20-journal-fix\\app.mjs",
    "Q:\\Projects\\Bench\\Lab\\dreams-plan.md", "Q:\\Projects\\Bench\\src\\journal.mjs"])
    check(`other root, allowed: ${p}`, !ob(p), ob(p));
  for (const p of ["Q:\\Projects\\Bench\\kai\\notes.md", "Q:\\Projects\\Bench\\kai\\Desk\\todo.md", "Q:\\Projects\\Bench\\src\\Journal\\x.md", "Q:\\Projects\\Bench\\src\\leaf\\x.md",
    "Q:\\Projects\\Bench\\Lab\\Sessions\\x.json", "Q:\\Projects\\Bench\\other\\x.mjs", "Q:\\Projects\\x.md", "D:\\Demo\\Program\\home.mjs", "Q:\\Projects\\Bench\\src\\dreams-plan.md",
    "Q:\\Projects\\Bench\\Backups\\2026-11-20-x\\Journal\\a.md", "Q:\\Projects\\Bench", "Q:\\Projects\\Bench\\src\\..\\kai\\x.md", "Q:\\Shared\\Diary\\x.md"])
    check(`other root, blocked: ${p}`, !!ob(p), "was allowed");
  check("other root: Desk opens only with the box ticked", !ob("Q:\\Projects\\Bench\\kai\\Desk\\todo.md", { allowDesk: true }) && !!ob("Q:\\Projects\\Bench\\kai\\Journal", { allowDesk: true }), ob("Q:\\Projects\\Bench\\kai\\Desk\\todo.md", { allowDesk: true }));
  for (const p of ["Q:\\Projects\\Bench\\Lab\\workshop_config.json", "Q:\\Projects\\Bench\\Lab\\workshop_fence.mjs", "Q:\\Projects\\Bench\\Lab\\locales\\en.json", "Q:\\Projects\\Bench\\Backups\\x.md", "Q:\\Projects\\Bench\\src\\vendor\\lib.mjs"])
    check(`other root, write refused: ${p}`, !!ob(p, wr), "write was allowed");
  check("other root: an ordinary write is allowed; rel() strips the longer root; messages name its owner and folders",
    !ob("Q:\\Projects\\Bench\\src\\app.mjs", wr) && other.rel("Q:\\Projects\\Bench\\src\\app.mjs") === "src/app.mjs" && other.rel("q:\\projects\\bench\\README.md") === "README.md"
    && /only when Sam ticks the box/.test(ob("Q:\\Projects\\Bench\\kai\\notes.md") || "") && /\(src, Lab, Backups, Q:\\Projects\\Bench\\\*\.md, Q:\\Shared\)/.test(ob("Q:\\Projects\\x.md") || "")
    && /relative to Q:\\Projects\\Bench\./.test(ob("\\x.md") || ""), [ob("Q:\\Projects\\x.md"), other.rel("Q:\\Projects\\Bench\\src\\app.mjs")].join(" | "));

  // a root whose own folders hold private words (Secrets, Vault): only what is under the root is checked for them
  const vb = blockedBy(makeFence(fenceProfile(buildConfig({ root: "Q:\\Secrets\\Vault-Bench", folders: { app: "Lab", code: "src", archive: "Backups", allowed: ["src", "Lab", "Backups"], notes: [], noWrite: [], extraRoots: [] } }, "Q:\\Secrets\\Vault-Bench\\Lab"))).fence);
  check("a root named with private words still works; only what is under it is checked", !vb("Q:\\Secrets\\Vault-Bench\\src\\a.mjs") && !vb("Q:\\Secrets\\Vault-Bench\\Lab\\notes.md") && !!vb("Q:\\Secrets\\Vault-Bench\\src\\Vault\\x.md") && !!vb("Q:\\Secrets\\x.md"),
    vb("Q:\\Secrets\\Vault-Bench\\src\\a.mjs"));

  // ---- the settings ----
  check("settings: the self-test runs on its fixed Demo profile, never on the local file", /self-test's fixed Demo profile/.test(CONFIG_FROM) && CONFIG.root === "D:\\Demo", CONFIG_FROM);
  let liveSame = true, liveNote = "no local workshop_config.json (nothing to compare)";
  if (existsSync(CONFIG_FILE)) {
    try {
      const liveCfg = buildConfig(readConfigFile(CONFIG_FILE).raw, APP_DIR);
      const live = fenceProfile(liveCfg);
      if (liveCfg.root === CONFIG.root) {
        liveSame = profileKey(live) === profileKey(FENCE);
        liveNote = liveSame ? "same" : "the local file's fence differs from the tested Demo profile";
      } else {
        liveSame = typeof profileKey(live) === "string" && profileKey(live).length > 0;
        liveNote = "non-Demo local config loaded cleanly";
      }
    }
    catch (e) { liveSame = false; liveNote = `the local file would not load: ${e.message}`; }
  }
  check(`settings: the local workshop_config.json gives the same fence as the tested profile (${existsSync(CONFIG_FILE) ? "checked" : "none here"})`, liveSame, liveNote);
  check("settings: the Demo's private words are exactly the old lists",
    [...FENCE.privateFolder].sort().join() === ["journal", "journals", "diary", "diaries", "dreams", "mind", "vault", "secret", "secrets", "leaf", "voice", "attic", "workings", "soul", "shelf", "desk"].sort().join()
    && [...FENCE.privateFile].sort().join() === ["journal", "journals", "diary", "diaries", "dreams", "vault", "secret", "secrets", "leaf", "attic", "workings", "soul", "sealed", "desk"].sort().join()
    && [...FENCE.companions].sort().join() === "alice,nico,nova,remy", [...FENCE.privateFolder].join() + " / " + [...FENCE.privateFile].join());
  const pub = buildConfig({}, "Q:\\Somewhere\\Bench\\Workshop"), pubText = JSON.stringify(publicDefaults("Q:\\Somewhere\\Bench\\Workshop"));
  const src = readFileSync(path.join(APP_DIR, "workshop_config.mjs"), "utf8");
  check("settings: the public defaults hold no person, no companion and no drive letter (and workshop_config.mjs names none)",
    !/\b(riley|alice|nico|nova|remy)\b/i.test(pubText) && !/[a-z]:\\\\/i.test(pubText) && !/\b(Riley|Alice|Nico|Nova|Remy)\b|A:\\+Demo/.test(src)
    && pub.root === "Q:\\Somewhere\\Bench" && pub.privacy.companions.length === 0 && pub.ownerName === "" && pub.workspaceName === "My Workspace" && pub.appName === "Vitreum", pubText.slice(0, 200));
  const typos = [{ privacyy: {} }, { privacy: { companion: ["alice"] } }, { folders: { alowed: [] } }, { theme: "pink" }, { root: "A:\\" }, { root: "Demo" }, { leadPort: 80 }, { language: "../../x" },
    { root: "D:\\Demo", folders: { extraRoots: ["D:\\Demo\\Alice"] } }, { backend: { baseUrl: "http://127.0.0.1:28505/v1" } }, { privacy: { companions: ["Alice Journal"] } },
    { privacy: { extraPrivateWords: ["a"] } }, { folders: { allowed: ["Program"] } }, { workspaceName: 7 }, { backend: { presets: [{ key: "L", gpus: "zero" }] } }, []];
  const passed = typos.filter((t) => { try { buildConfig(t, "Q:\\x\\Workshop"); return true; } catch (e) { return !(e instanceof ConfigError); } });
  check(`settings: a typo or a wrong value is refused, never ignored (${typos.length} cases)`, !passed.length, JSON.stringify(passed));
  let pushed = false; try { CONFIG.privacy.companions.push("x"); pushed = true; } catch {}
  let set = false; try { CONFIG.root = "C:\\x"; set = true; } catch {}
  check("settings: frozen after start (lists and values cannot be changed)", !pushed && !set && Object.isFrozen(CONFIG.folders) && CONFIG.privacy.companions.length === 4, `${pushed} ${set}`);
  check("settings: the Demo profile builds the old folders and ports", CONFIG.leadPort === 28506 && CONFIG.backend.baseUrl === "http://127.0.0.1:28505" && CONFIG.folders.extraRoots.join() === "A:\\NICO"
    && FENCE.appLow === "d:\\demo\\workshop" && FENCE.rootDepth === 2 && CONFIG.gpuLabels["0"] === "Top · MSI", JSON.stringify(CONFIG.folders));

  // ---- the workspace's name on the page (Day 2's setup wizard lets anyone name theirs) ----
  check("page: the workspace name fills the title and the nameplate; the app name the title", (PAGE.match(/__WORKSPACE_NAME__/g) || []).length === 3 && (PAGE.match(/__APP_NAME__/g) || []).length === 1
    && /<title>__WORKSPACE_NAME__ · __APP_NAME__<\/title>/.test(PAGE) && /<span class="brand" title="__WORKSPACE_NAME__">__WORKSPACE_NAME__<\/span>/.test(PAGE), "placeholders not as expected");
  const demo = renderPage({ token: "T0K", fonts: "", workspaceName: CONFIG.workspaceName, appName: CONFIG.appName });
  check("page: the Demo's page says Workshop Lead on the plate and in the tab", /<title>Workshop Lead · Vitreum<\/title>/.test(demo) && />Workshop Lead<\/span>/.test(demo) && !/__WORKSPACE_NAME__|__APP_NAME__|__LEAD_TOKEN__/.test(demo), demo.slice(0, 160));
  const nasty = `<script>alert("x")</script> & $& $1 __LEAD_TOKEN__ /*__FONTS__*/ 'Bob'`, np = renderPage({ token: "T0K", fonts: "F0NTS", workspaceName: nasty, appName: "A&B" });
  check("page: a workspace name is HTML-escaped and never fills a placeholder", !np.includes("<script>alert") && np.includes(escHtml(nasty)) && np.includes("A&amp;B")
    && (np.match(/T0K/g) || []).length === 1 && np.includes('const TOKEN = "T0K"') && (np.match(/F0NTS/g) || []).length === 1 && escHtml(nasty).includes("$&") && !np.includes('const TOKEN = "__LEAD_TOKEN__"'), np.slice(0, 200));

  // ---- Shelf recall turns itself off cleanly when it is switched off or the Demo librarian is not there ----
  const libHere = existsSync(W.join(PROGRAM, "librarian.mjs")) && existsSync(W.join(PROGRAM, "rooms.json")), why = recallMissing();
  check(`recall: on when the librarian is here, otherwise a plain reason (${libHere ? "librarian here" : "no librarian here"})`, libHere ? why === null : /the memory librarian is not installed/.test(why || ""), why);

  // ---- the launcher guesses no GPUs (it used to pretend two free 24 GB RTX 3090 Ti cards when nvidia-smi failed) ----
  const launcher = readFileSync(path.join(APP_DIR, "launch_workshop_brain.cjs"), "utf8");
  check("launcher: no made-up GPUs when nvidia-smi fails; no automatic pick then; a clear 'no brain was started'", !/freeMB: 24000/.test(launcher) && /catch \{[\s\S]{0,260}return \[\];/.test(launcher)
    && /pickPreset\(presets, gpus, \{ selected: be\.preset \}\)/.test(launcher) && /\} else if \(!autoPick\) \{/.test(launcher) && /no brain was started/i.test(launcher), "the old fallback, or a missing no-GPU path");
}

export { settingsTests };
