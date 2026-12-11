// workshop_selftest_qwen4_catalog.mjs — the self-test's part for the Qwen4 35B-A3B wizard presets (Step 3A, Dec 5, 2026):
// the two catalog entries (their shard URLs and sizes as Hugging Face lists them, the GPU / system-memory split, the tuned
// arguments and samplers), where they fit on made-up PCs, presetFor() and the page's wizArgs() keeping a user's own flags,
// and split-quant downloads: the plan, the route's checks, and a real two-shard download from made-up servers on this PC.
// No internet, no brain; every file is in the system's temp folder.
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { MODELS, SAMPLING, byId, byUrl, catalogFor, machine, mergeArgs, presetFor } from "./workshop_catalog.mjs";
import { WizardError, downloadPlan, makeJobs, wizardRoute } from "./workshop_wizard_api.mjs";
import { SCRIPT_WIZARD } from "./workshop_page_script_wizard.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = "https://huggingface.co/unsloth/Qwen4-35B-A3B-GGUF/resolve/main/";
const ARGS = (b, ub) => ["-np", "1", "--load-mode", "mmap", "--lazy-mode", "on", "-ot", "per_layer_token_embd=CPU", "--spec-type", "draft-mtp", "--spec-draft-n-max", "2", "--top-k", "20", "--min-p", "0.0", "--presence-penalty", "0.0", "-b", b, "-ub", ub, "--reasoning-budget", "4096"];
const card = (gb, idx = 0) => ({ idx, totalMB: gb * 1024, freeMB: gb * 1024 * 0.9 });
const fakeReq = (method, body = "") => Object.assign(Readable.from(body ? [Buffer.from(JSON.stringify(body))] : []), { method, headers: {} });
async function call(method, p, body, jobs) { let out = null; await wizardRoute(fakeReq(method, body), new URL("http://127.0.0.1" + p), (status, o) => { out = { status, body: o }; }, async () => [], jobs); return out; }
const until = async (f, ms = 6000) => { const t0 = Date.now(); while (!f() && Date.now() - t0 < ms) await new Promise((r) => setTimeout(r, 25)); return f(); };
const serve = (handler) => new Promise((res) => { const s = http.createServer(handler); s.listen(0, "127.0.0.1", () => res(s)); });

async function qwen4CatalogTests(check) {
  const iq = byId("qwen4-35b-a3b-iq4xs"), q6 = byId("qwen4-35b-a3b-q6k");
  // ---- 1. the entries ----
  const shardsOk = (m, dir, stem, sizes) => m.hf.repo === "unsloth/Qwen4-35B-A3B-GGUF" && m.hf.folder === stem && m.hf.parts.length === 2
    && m.hf.parts.every((p, i) => p.file === `${stem}-0000${i + 1}-of-00002.gguf` && p.path === `${dir}/${p.file}` && p.url === `${REPO}${dir}/${p.file}` && p.bytes === sizes[i])
    && m.hf.file === m.hf.parts[0].file && m.hf.url === m.hf.parts[0].url && m.hf.bytes === sizes[0] + sizes[1] && byUrl(m.hf.url) === m && byUrl(m.hf.parts[1].url) === null;
  check("qwen4: two catalog entries, IQ4_XS in the 24 GB tier and Q6_K_XL in the multi-GPU tier, family qwen4, thinking on (null), q8_0 KV, 256k window",
    !!iq && !!q6 && iq.tier === "big" && q6.tier === "multi" && iq.label === "Qwen4 35B-A3B · IQ4_XS" && q6.label === "Qwen4 35B-A3B · Q6_K_XL" && [iq, q6].every((m) => m.family === "qwen4" && m.thinking === null
      && m.kvQuant === "q8_0" && m.maxCtx === 262144 && m.cpuOk === false && m.ollama === "qwen4:35b-a3b" && m.lmstudio === "qwen/qwen4-35b-a3b") && MODELS.filter((m) => m.family === "qwen4").length === 2, "");
  check("qwen4: each quant is its two shards in Unsloth's repo folder, with Hugging Face's exact byte sizes (32.04 GB and 52.21 GB); shard 1 is the file and the only allowlisted URL",
    !!iq && shardsOk(iq, "UD-IQ4_XS", "Qwen4-35B-A3B-UD-IQ4_XS", [20516282464, 11520258240]) && shardsOk(q6, "UD-Q6_K_XL", "Qwen4-35B-A3B-UD-Q6_K_XL", [30450999392, 21760487616])
    && iq.hf.sizeGB === 32.04 && q6.hf.sizeGB === 52.21, JSON.stringify(iq && iq.hf).slice(0, 300));
  check("qwen4: what the cards hold (shard 1's tensors) and what stays in system memory (the per-layer embeddings) add up to the download",
    !!iq && iq.gpuGB === 20.51 && iq.cpuGB === 11.52 && q6.gpuGB === 30.44 && q6.cpuGB === 21.76 && [iq, q6].every((m) => Math.abs(m.gpuGB + m.cpuGB - m.hf.sizeGB) < 0.05), "");
  check("qwen4: the tuned extra arguments (0xSero tuning: -np 1, mmap, lazy mode, embeddings on the CPU, MTP drafting, batch 2048/2048 and 8192/1024) and SAMPLING.qwen4",
    !!iq && JSON.stringify(iq.extraArgs) === JSON.stringify(ARGS("2048", "2048")) && JSON.stringify(q6.extraArgs) === JSON.stringify(ARGS("8192", "1024"))
    && JSON.stringify(SAMPLING.qwen4) === JSON.stringify({ temp: 1.0, top_p: 0.95, top_k: 20, min_p: 0, presence_penalty: 0 }), JSON.stringify(SAMPLING.qwen4));
  const loc = path.join(HERE, "locales"), files = readdirSync(loc).filter((f) => f.endsWith(".json")), lost = [];
  for (const f of files) { const d = JSON.parse(readFileSync(path.join(loc, f), "utf8")); for (const k of ["cat.n.qwen4_35b_iq4xs", "cat.n.qwen4_35b_q6k"]) if (typeof d[k] !== "string" || !d[k].trim() || /\{\w+\}/.test(d[k])) lost.push(`${f}:${k}`); }
  check(`qwen4: both notes are in all ${files.length} language files (no placeholders)`, files.length === 13 && !lost.length && iq.noteKey === "cat.n.qwen4_35b_iq4xs" && q6.noteKey === "cat.n.qwen4_35b_q6k", lost.join(", "));

  // ---- 2. where they fit ----
  const one = catalogFor({ gpus: [card(24)], ramGB: 64 }), two = catalogFor({ gpus: [card(24), card(24, 1)], ramGB: 128 }), m = (c, id) => c.models.find((x) => x.id === id);
  check("qwen4 fit, one 24 GB card: IQ4_XS fits easily with 64k on that card (about 20.5 GB on it); Q6_K_XL needs more",
    m(one, iq.id).fit === "easy" && m(one, iq.id).rec.ctx === 65536 && m(one, iq.id).placement === "single" && m(one, iq.id).rec.gpus === "0" && m(one, iq.id).needGB < 22
    && m(one, q6.id).fit === "too-big" && m(one, q6.id).badge === "more" && m(one, q6.id).placement === "none", JSON.stringify([m(one, iq.id).rec, m(one, q6.id).fit]));
  check("qwen4 fit, two 24 GB cards: both fit with 64k; IQ4_XS stays on one card (no split), Q6_K_XL splits 24,24 across cards 0,1",
    m(two, iq.id).fit === "easy" && m(two, iq.id).rec.ctx === 65536 && m(two, iq.id).placement === "one" && m(two, iq.id).rec.tensorSplit === ""
    && m(two, q6.id).fit === "easy" && m(two, q6.id).rec.ctx === 65536 && m(two, q6.id).placement === "split" && m(two, q6.id).rec.tensorSplit === "24,24" && m(two, q6.id).rec.gpus === "0,1"
    && m(two, q6.id).summary.join(", ") === "64k context, q8_0 KV cache, dual-GPU split", JSON.stringify([m(two, iq.id).rec, m(two, q6.id).rec]));
  const lowRam = catalogFor({ gpus: [card(24), card(24, 1)], ramGB: 16 }), tinyRam = catalogFor({ gpus: [card(24)], ramGB: 12 });
  check("qwen4 fit: the embeddings kept in system memory count: Q6_K_XL with 16 GB of memory, or IQ4_XS with 12 GB, needs more (memory unknown: not held against it)",
    m(lowRam, q6.id).fit === "too-big" && m(lowRam, q6.id).placement === "none" && m(lowRam, iq.id).fit === "easy" && m(tinyRam, iq.id).fit === "too-big"
    && m(catalogFor({ gpus: [card(24)] }), iq.id).fit === "easy", "");
  const lowOne = catalogFor({ gpus: [card(24)], ramGB: 12 }), lowTwo = catalogFor({ gpus: [card(24), card(24, 1)], ramGB: 16 }), noRam = catalogFor({ gpus: [card(24)] });
  check("qwen4 recommended: #1 on one 24 GB card (IQ4_XS) and on two (Q6_K_XL) when the computer's memory holds the embeddings; also when the memory is unknown",
    one.recommended === "qwen4-35b-a3b-iq4xs" && two.recommended === "qwen4-35b-a3b-q6k" && m(one, iq.id).badge === "recommended" && m(two, q6.id).badge === "recommended" && noRam.recommended === iq.id
    && iq.rank > byId("qwen3.8-27b").rank && q6.rank > byId("qwen3.8-27b-q8").rank, `${one.recommended} ${two.recommended} ${noRam.recommended}`);
  check("qwen4 recommended: a 24 GB card with 12 GB of memory falls back to Qwen3.8 27B; two cards with 16 GB fall back to the 8-bit Qwen3.8 (Q6_K_XL's 21.8 GB of embeddings don't fit)",
    lowOne.recommended === "qwen3.8-27b" && m(lowOne, iq.id).badge === "more" && lowTwo.recommended === "qwen3.8-27b-q8" && m(lowTwo, q6.id).badge === "more" && m(lowTwo, iq.id).fit === "easy",
    `${lowOne.recommended} ${lowTwo.recommended}`);

  // ---- 3. presetFor and the page's wizArgs ----
  const mcTwo = machine({ gpus: [card(24), card(24, 1)], ramGB: 128 }), mine = ["-np", "4", "--jinja", "--batch-size", "512", "-ot", "exps=CPU", "-ot", "per_layer_token_embd=CPU", "--mlock"];
  const fresh = presetFor(q6, mcTwo), kept = presetFor(q6, mcTwo, { extraArgs: mine }), small = presetFor(iq, machine({ gpus: [card(24)], ramGB: 64 }));
  check("presetFor: the tuned arguments, q8_0 KV, Qwen4's samplers, thinking on, 64k; no House or drive path anywhere",
    JSON.stringify(fresh.extraArgs) === JSON.stringify(ARGS("8192", "1024")) && JSON.stringify(small.extraArgs) === JSON.stringify(ARGS("2048", "2048")) && fresh.kvQuant === "q8_0" && small.kvQuant === "q8_0"
    && JSON.stringify(fresh.sampling) === JSON.stringify(SAMPLING.qwen4) && fresh.enableThinking === null && fresh.ctx === 65536 && fresh.tensorSplit === "24,24" && small.gpus === "0"
    && !/[A-Za-z]:\\|House/i.test(JSON.stringify([fresh, small])), JSON.stringify(fresh));
  check("presetFor: a preset's own flags are kept after the tuning (--jinja, another -ot, --mlock); one the tuning sets (-np, --batch-size = -b) and the same -ot again are dropped",
    JSON.stringify(kept.extraArgs) === JSON.stringify([...ARGS("8192", "1024"), "--jinja", "-ot", "exps=CPU", "--mlock"]) && JSON.stringify(mergeArgs([], ["7", "--x"])) === '["7","--x"]', JSON.stringify(kept.extraArgs));
  const q35 = presetFor(byId("qwen3.5-4b"), machine({ gpus: [card(24)], ramGB: 64 })), q35s = q35.sampling, Q3 = '{"temp":0.7,"top_p":0.8,"top_k":20,"min_p":0}';
  const q38 = ["qwen3.8-27b", "qwen3.8-27b-q8"].map((id) => [byId(id).family, JSON.stringify(presetFor(byId(id), mcTwo).sampling)]);
  check("presetFor: Qwen3.5 4B gets Qwen3.5's non-thinking samplers (presence_penalty 1.5), thinking off; both Qwen3.8 27B builds keep SAMPLING.qwen3 unchanged",
    q35s.presence_penalty === 1.5 && q35s.temp === 0.7 && q35s.top_p === 0.8 && q35s.top_k === 20 && q35s.min_p === 0 && q35.enableThinking === false && byId("qwen3.5-4b").family === "qwen35"
    && JSON.stringify(SAMPLING.qwen3) === Q3 && q38.every(([f, s]) => f === "qwen3" && s === Q3), JSON.stringify([q35s, q38]));
  const src = (re) => (SCRIPT_WIZARD.match(re) || [""])[0];
  const pageJs = [src(/const WIZ_ALIAS = [^\n]*\n/), src(/const WIZ_REPEAT = [^\n]*\n/), src(/function wizArgs\(base, user\) \{[\s\S]*?\n\}\n/)].join("");
  const wizArgs = pageJs.length > 300 ? vm.runInNewContext(pageJs + "wizArgs;") : null;
  const cases = [[ARGS("8192", "1024"), mine], [ARGS("2048", "2048"), []], [[], ["-c", "4096", "--flash-attn"]], [["-b", "1"], ["--batch-size=64", "-ub", "8", "-ot", "a=CPU"]], [["-ot", "x=CPU"], ["-ot", "x=CPU", "-ot", "y=CPU"]]];
  check("page: Finish in the wizard merges extra arguments with wizArgs(), which gives exactly what mergeArgs() gives in workshop_catalog.mjs (5 cases)",
    !!wizArgs && cases.every(([b, u]) => JSON.stringify(wizArgs(b, u)) === JSON.stringify(mergeArgs(b, u))) && /extraArgs: wizArgs\(rec\.extraArgs, p\.extraArgs\) \}\);/.test(SCRIPT_WIZARD), pageJs.slice(0, 120));
  const srcs = ["workshop_catalog.mjs", "workshop_wizard_api.mjs"].map((f) => readFileSync(path.join(HERE, f), "utf8")).join("\n");
  check("qwen4: workshop_catalog.mjs and workshop_wizard_api.mjs hold no House or B:\\ drive path", !/[A-Za-z]:\\+House|B:\\+/i.test(srcs), (srcs.match(/[A-Za-z]:\\+House|B:\\+/i) || [""])[0]);

  // ---- 4. split downloads: the plan and the route ----
  const tmp = mkdtempSync(path.join(os.tmpdir(), "wl-qwen4-"));
  try {
    const single = MODELS.find((x) => !x.hf.parts), p1 = downloadPlan(single, tmp), p2 = downloadPlan(iq, tmp), sub = path.join(tmp, "Qwen4-35B-A3B-UD-IQ4_XS");
    const badPlan = (hf) => { try { downloadPlan({ hf }, tmp); return "planned"; } catch (e) { return e instanceof WizardError ? e.message : `other: ${e.message}`; } };
    check("download plan: a one-file model goes straight into the folder; a split quant's shards go into <folder>\\<quant folder>\\ and the model is shard 1",
      p1.dir === tmp && p1.parts.length === 1 && p1.target === path.join(tmp, single.hf.file) && p1.parts[0].url === single.hf.url
      && p2.dir === sub && p2.folder === "Qwen4-35B-A3B-UD-IQ4_XS" && p2.target === path.join(sub, "Qwen4-35B-A3B-UD-IQ4_XS-00001-of-00002.gguf") && p2.parts.length === 2
      && p2.parts[1].path === path.join(sub, "Qwen4-35B-A3B-UD-IQ4_XS-00002-of-00002.gguf") && p2.parts[1].url === iq.hf.parts[1].url && p2.bytes === iq.hf.bytes, JSON.stringify(p2).slice(0, 300));
    const bads = [badPlan({ file: "a.gguf", folder: "..", parts: [{ file: "a.gguf" }] }), badPlan({ file: "a.gguf", folder: "x\\y", parts: [{ file: "a.gguf" }] }), badPlan({ file: "a.gguf", folder: "x", parts: [{ file: "b.gguf" }] }), badPlan({ file: "a.gguf", parts: [{ file: "../a.gguf" }] })];
    check("download plan: a folder name with .. or a slash, a shard that isn't the file, or a bad shard name is refused", bads.every((b) => /bad catalog|first shard/.test(b)), bads.join(" | "));
    const started = [], stub = { start: (...a) => started.push(a), view: () => ({ state: "running" }), busy: () => false, cancel: () => ({}) };
    const shard = (i) => path.join(sub, `Qwen4-35B-A3B-UD-IQ4_XS-0000${i}-of-00002.gguf`);
    mkdirSync(sub, { recursive: true }); writeFileSync(shard(1), "small");
    const partial = await call("POST", "/api/wizard/download", { url: iq.hf.url, destDir: tmp }, stub);
    writeFileSync(shard(2), "small");
    const both = await call("POST", "/api/wizard/download", { url: iq.hf.url, destDir: tmp }, stub);
    const shard2 = await call("POST", "/api/wizard/download", { url: iq.hf.parts[1].url, destDir: tmp }, stub);
    check("download route: shard 2's URL is not allowlisted; with both shards there it answers 'already in this folder' with shard 1's path; a shard there at another size is refused, nothing started",
      shard2.status === 400 && both.status === 409 && both.body.exists === true && both.body.path === shard(1) && partial.status === 409 && /not at the catalog's size/.test(partial.body.error) && !started.length
      && readFileSync(shard(1), "utf8") === "small", JSON.stringify([shard2, both, partial]));

    // ---- 5. a real two-shard download from made-up servers ----
    const A = Buffer.alloc(200000, 3), B = Buffer.alloc(150000, 5), sha = (b) => createHash("sha256").update(b).digest("hex");
    let badB = false; const hits = [];
    const srv = await serve((req, res) => {
      hits.push(req.url);
      const body = req.url.startsWith("/cdn/a") ? A : B;
      if (req.url === "/a" || req.url === "/b") { const b = req.url === "/a" ? A : B; res.writeHead(302, { Location: "/cdn" + req.url, "X-Linked-Etag": `"${req.url === "/b" && badB ? "0".repeat(64) : sha(b)}"`, "X-Linked-Size": String(b.length) }); return res.end(); }
      res.writeHead(200, { "Content-Length": String(body.length) }); res.end(body);
    });
    const base = `http://127.0.0.1:${srv.address().port}`, jobs = makeJobs({ hostOk: (u) => u.hostname === "127.0.0.1" });
    const entry = { id: "fake", label: "Fake split", hf: { file: "Fake-Q4-00001-of-00002.gguf", url: base + "/a", folder: "Fake-Q4", bytes: A.length + B.length, sizeGB: 0.00035,
      parts: [{ file: "Fake-Q4-00001-of-00002.gguf", url: base + "/a", bytes: A.length }, { file: "Fake-Q4-00002-of-00002.gguf", url: base + "/b", bytes: B.length }] } };
    const d1 = mkdtempSync(path.join(tmp, "dl-")), f = (d, i) => path.join(d, "Fake-Q4", `Fake-Q4-0000${i}-of-00002.gguf`);
    await jobs.start("file", entry, d1); await until(() => jobs.view().state !== "running"); const v1 = jobs.view();
    check("split download: both shards land in <folder>\\Fake-Q4\\ (sizes and sha256 checked, no .part left), the job counts both and points at shard 1",
      v1.state === "done" && v1.verified === true && v1.parts === 2 && v1.total === A.length + B.length && v1.bytes === A.length + B.length && v1.file === f(d1, 1)
      && readFileSync(f(d1, 1)).equals(A) && readFileSync(f(d1, 2)).equals(B) && readdirSync(path.join(d1, "Fake-Q4")).length === 2 && v1.sha256 === `${sha(A)},${sha(B)}`, JSON.stringify(v1));
    rmSync(f(d1, 2)); hits.length = 0;
    await jobs.start("file", entry, d1); await until(() => jobs.view().state !== "running"); const v2 = jobs.view();
    check("split download: after a stop, shard 1 (there at its exact size) is kept and only shard 2 is fetched again (marked not fully re-checked)",
      v2.state === "done" && !hits.some((h) => /\/a$/.test(h)) && hits.includes("/b") && readFileSync(f(d1, 2)).equals(B) && v2.verified === false && v2.bytes === A.length + B.length, JSON.stringify([v2, hits]));
    badB = true; const d2 = mkdtempSync(path.join(tmp, "dl-"));
    await jobs.start("file", entry, d2); await until(() => jobs.view().state !== "running"); const v3 = jobs.view();
    check("split download: a shard whose checksum is wrong is removed (no file, no .part); the shard before it, checked, stays",
      v3.state === "error" && /checksum/.test(v3.error) && existsSync(f(d2, 1)) && !existsSync(f(d2, 2)) && !existsSync(f(d2, 2) + ".part"), JSON.stringify(v3));
    badB = false; const d3 = mkdtempSync(path.join(tmp, "dl-"));
    await jobs.start("file", entry, d3); await until(() => jobs.view().state !== "running");
    rmSync(f(d3, 2)); writeFileSync(f(d3, 2), "wrong size");
    rmSync(f(d3, 1));
    await jobs.start("file", entry, d3); await until(() => jobs.view().state !== "running"); const v4 = jobs.view();
    check("split download: a shard already there at another size is never overwritten (the download stops and says so)",
      v4.state === "error" && /another size/.test(v4.error) && readFileSync(f(d3, 2), "utf8") === "wrong size", JSON.stringify(v4));
    srv.closeAllConnections?.(); srv.close();

    // ---- 6. parallel Range downloads (workshop_wizard_dl.mjs): mocks with/without Accept-Ranges, retry and cancel ----
    const RDATA = Buffer.from(Array.from({ length: 2048 }, (_, i) => (i * 7 + 3) & 255));
    const pent = { id: "fakerange", label: "Fake range", hf: { file: "Fake-Range.gguf", url: "https://fake.test/Fake-Range.gguf", bytes: 0 } };
    const hdrs = (o) => ({ get: (k) => o[String(k).toLowerCase()] ?? null });
    const bodyOf = (buf, sig) => ({
      getReader: () => { let sent = false; return { read: async () => { if (sig) for (let i = 0; i < 80 && !sig.aborted; i++) await new Promise((r) => setTimeout(r, 25)); if (sig?.aborted) throw sig.reason || new Error("aborted"); if (sent) return { done: true, value: undefined }; sent = true; return { done: false, value: buf }; }, cancel: async () => {} }; },
      cancel: async () => {},
    });
    const head = (extra = {}) => ({ status: 200, ok: true, headers: hdrs({ "content-length": String(RDATA.length), "x-linked-etag": `"${sha(RDATA)}"`, "x-linked-size": String(RDATA.length), ...extra }), body: bodyOf(RDATA) });
    const slice = (range) => { const [, s, e] = range.match(/bytes=(\d+)-(\d+)/); const buf = RDATA.subarray(Number(s), Number(e) + 1); return { status: 206, ok: true, headers: hdrs({ "content-length": String(buf.length) }), body: bodyOf(buf) }; };
    // 6a. parallel: Accept-Ranges: bytes, 4 threads, 256-byte chunks over 2048 bytes
    let rangeCount = 0, inflight = 0, maxInflight = 0;
    const parMock = async (href, opts = {}) => {
      const range = opts.headers?.Range || "";
      if (!range) return head({ "accept-ranges": "bytes" });
      rangeCount++; inflight++; maxInflight = Math.max(maxInflight, inflight);
      await new Promise((r) => setTimeout(r, 15)); inflight--;
      return slice(range);
    };
    const pjobs = makeJobs({ fetchImpl: parMock, hostOk: (u) => u.hostname === "fake.test", threads: 4, chunkBytes: 256, minParallelBytes: 1024 });
    const dp = mkdtempSync(path.join(tmp, "dlpar-"));
    await pjobs.start("file", pent, dp); await until(() => pjobs.view().state !== "running"); const pv = pjobs.view();
    check("parallel Range download: 8 Range chunks over 4 threads (several in flight at once), file assembled byte-exact, sha256 verified, .part renamed away",
      pv.state === "done" && pv.verified === true && pv.bytes === 2048 && rangeCount === 8 && maxInflight >= 2
      && readFileSync(path.join(dp, "Fake-Range.gguf")).equals(RDATA) && !existsSync(path.join(dp, "Fake-Range.gguf.part")), JSON.stringify([pv, rangeCount, maxInflight]));
    // 6b. fallback: no Accept-Ranges -> streamTo with zero Range requests
    let plainCount = 0;
    const plainMock = async (href, opts = {}) => { if (opts.headers?.Range) plainCount++; return head(); };
    const fjobs = makeJobs({ fetchImpl: plainMock, hostOk: () => true, minParallelBytes: 1024 });
    const df = mkdtempSync(path.join(tmp, "dlplain-"));
    await fjobs.start("file", pent, df); await until(() => fjobs.view().state !== "running"); const fv = fjobs.view();
    check("single-stream fallback: without Accept-Ranges the download runs through streamTo with zero Range requests",
      fv.state === "done" && fv.verified === true && plainCount === 0 && readFileSync(path.join(df, "Fake-Range.gguf")).equals(RDATA), JSON.stringify([fv, plainCount]));
    // 6c. one transient 503 on the first Range request: retried, download still completes
    let flaked = false, flakeCount = 0;
    const flakeMock = async (href, opts = {}) => {
      const range = opts.headers?.Range || "";
      if (!range) return head({ "accept-ranges": "bytes" });
      flakeCount++;
      if (!flaked) { flaked = true; return { status: 503, ok: false, headers: hdrs({}), body: { cancel: async () => {} } }; }
      return slice(range);
    };
    const rjobs = makeJobs({ fetchImpl: flakeMock, hostOk: () => true, threads: 4, chunkBytes: 256, minParallelBytes: 1024 });
    const dr = mkdtempSync(path.join(tmp, "dlretry-"));
    await rjobs.start("file", pent, dr); await until(() => rjobs.view().state !== "running"); const rv = rjobs.view();
    check("retry: a transient 503 on one Range chunk is retried and the download still completes byte-exact",
      rv.state === "done" && rv.verified === true && flakeCount === 9 && readFileSync(path.join(dr, "Fake-Range.gguf")).equals(RDATA), JSON.stringify([rv, flakeCount]));
    // 6d. cancel mid-download: no .part left on disk
    const slowMock = async (href, opts = {}) => {
      const range = opts.headers?.Range || "";
      if (!range) return head({ "accept-ranges": "bytes" });
      const [, s, e] = range.match(/bytes=(\d+)-(\d+)/);
      return { status: 206, ok: true, headers: hdrs({}), body: bodyOf(RDATA.subarray(Number(s), Number(e) + 1), opts.signal) };
    };
    const cjobs = makeJobs({ fetchImpl: slowMock, hostOk: () => true, threads: 2, chunkBytes: 256, minParallelBytes: 1024 });
    const dcan = mkdtempSync(path.join(tmp, "dlcancel-"));
    const p = cjobs.start("file", pent, dcan); await new Promise((r) => setTimeout(r, 80)); cjobs.cancel();
    await p;
    await until(() => cjobs.view().state !== "running"); const cv = cjobs.view();
    check("cancel cleanup: cancelling a parallel download leaves no .part file behind (state cancelled)",
      cv.state === "cancelled" && !existsSync(path.join(dcan, "Fake-Range.gguf")) && !existsSync(path.join(dcan, "Fake-Range.gguf.part")), JSON.stringify(cv));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
}

export { qwen4CatalogTests };
