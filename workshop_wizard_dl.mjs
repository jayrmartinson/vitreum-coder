// workshop_wizard_dl.mjs — parallel multi-threaded HTTP Range downloads.
// Work-stealing byte-range queue, manual redirect following with hostOk() on
// every hop, per-chunk retries, always-closed file handle, sha256 verify.
import { createReadStream } from "node:fs";
import fsp from "node:fs/promises";
import { createHash } from "node:crypto";

export const DL_DEFAULTS = {
  threads: 6,
  chunkBytes: 16 * 1024 * 1024,
  minParallelBytes: 16 * 1024 * 1024,
  maxRetries: 2,
};

const abortErr = (signal) => signal.reason || new Error("aborted");
const sleepMs = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortErr(signal));
    const t = setTimeout(resolve, ms);
    signal?.addEventListener?.("abort", () => { clearTimeout(t); reject(abortErr(signal)); }, { once: true });
  });

// Fetch one byte range, following redirects manually so hostOk() gates every hop.
async function fetchRange({ url, start, end, signal, fetchImpl, hostOk, who, maxHops }) {
  let u = new URL(url);
  for (let hops = 0; ; hops++) {
    if (signal?.aborted) throw abortErr(signal);
    if (!hostOk(u)) throw new Error(`${who}: host not allowed: ${u.host}`);
    const r = await fetchImpl(u.href, {
      headers: { "User-Agent": "Vitreum-setup", Range: `bytes=${start}-${end}` },
      signal,
      redirect: "manual",
    });
    if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
      try { await r.body?.cancel(); } catch {}
      if (hops >= maxHops) throw new Error(`${who}: too many redirects for ${u.href}`);
      u = new URL(r.headers.get("location"), u);
      continue;
    }
    if (r.status !== 206 || !r.body) {
      try { await r.body?.cancel(); } catch {}
      throw new Error(`${who}: server ignored Range (status ${r.status}) for ${u.href}`);
    }
    return r;
  }
}

export async function parallelDownload({
  url, total, part, signal, fetchImpl, hostOk,
  who = "Hugging Face", maxHops = 6,
  threads = DL_DEFAULTS.threads,
  chunkBytes = DL_DEFAULTS.chunkBytes,
  maxRetries = DL_DEFAULTS.maxRetries,
  onBytes = () => {},
}) {
  // Work-stealing queue of inclusive byte ranges [start, end] covering 0..total-1.
  const queue = [];
  for (let start = 0; start < total; start += chunkBytes) {
    queue.push([start, Math.min(start + chunkBytes - 1, total - 1)]);
  }
  let qi = 0;

  const fh = await fsp.open(part, "wx"); // no-overwrite safety, same as open()
  try {
    const worker = async () => {
      while (qi < queue.length) {
        if (signal?.aborted) throw abortErr(signal);
        const [start, end] = queue[qi++];
        const expected = end - start + 1;
        for (let attempt = 0; ; attempt++) {
          let writtenInAttempt = 0;
          let pos = start;
          try {
            const r = await fetchRange({ url, start, end, signal, fetchImpl, hostOk, who, maxHops });
            const reader = r.body.getReader();
            for (;;) {
              if (signal?.aborted) {
                try { await reader.cancel(); } catch {}
                throw abortErr(signal);
              }
              const { value, done } = await reader.read();
              if (done) break;
              await fh.write(value, 0, value.length, pos);
              pos += value.length;
              writtenInAttempt += value.length;
              onBytes(value.length);
            }
            if (writtenInAttempt !== expected) {
              throw new Error(`${who}: chunk wrote ${writtenInAttempt} of ${expected} bytes`);
            }
            break; // chunk done
          } catch (err) {
            const aborted = Boolean(signal?.aborted);
            if (writtenInAttempt > 0) {
              // Roll back this attempt's progress so the retry rewrites the range.
              await fh.write(Buffer.alloc(writtenInAttempt), 0, writtenInAttempt, start);
              onBytes(-writtenInAttempt);
            }
            if (aborted) throw abortErr(signal);
            if (attempt >= maxRetries) throw err;
            await sleepMs(250 * (attempt + 1), signal);
          }
        }
      }
    };
    const workers = [];
    const n = Math.min(threads, queue.length);
    for (let i = 0; i < n; i++) workers.push(worker());
    await Promise.all(workers);
  } finally {
    await fh.close().catch(() => {}); // ALWAYS closed (Windows unlinkSync safety)
  }

  // Sequential sha256 over the assembled part file.
  const hash = createHash("sha256");
  const stream = createReadStream(part);
  try {
    for await (const chunk of stream) {
      if (signal?.aborted) throw abortErr(signal);
      hash.update(chunk);
    }
  } finally {
    stream.destroy();
  }
  return { bytes: total, sha: hash.digest("hex") };
}