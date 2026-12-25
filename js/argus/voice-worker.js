/* PRAETOR beszédmotorja külön szálon: a Piper neurális hangja (hu_HU-imre, CC0) a böngészőben fut.
   Külön szál, hogy a felület ne akadjon, és hogy a külső könyvtár ne érje el a bejelentkezés adatait. */
const CDN = "https://cdn.jsdelivr.net/npm/", PHON = CDN + "@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize", ORT = CDN + "onnxruntime-web@1.20.1/dist/";
const MODEL = "https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/hu/hu_HU/imre/medium/hu_HU-imre-medium.onnx", STORE = "usss-praetor-hang-1";
const SIZE = { [MODEL]: 63.2e6, [PHON + ".data"]: 18.1e6, [PHON + ".wasm"]: .7e6 }, ALL = Object.values(SIZE).reduce((a, b) => a + b), got = {};
let ready = null;

async function file(url) {
  const c = await caches.open(STORE).catch(() => null), hit = await c?.match(url); if (hit) { got[url] = SIZE[url]; return new Uint8Array(await hit.arrayBuffer()); }
  const r = await fetch(url); if (!r.ok) throw new Error(`Letöltési hiba (${r.status})`);
  const parts = [], rd = r.body.getReader(); let n = 0, last = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; got[url] = n; if (Date.now() - last > 250) { last = Date.now(); postMessage({ load: Math.min(.99, Object.values(got).reduce((a, b) => a + b) / ALL) }); } }
  const want = +r.headers.get("content-length"); if (want && !r.headers.get("content-encoding") && n !== want) throw new Error("Megszakadt a letöltés");
  const out = new Uint8Array(n); let i = 0; parts.forEach((p) => { out.set(p, i); i += p.length; });
  await c?.put(url, new Response(out)).catch(() => {}); return out;
}
async function init() {
  const [{ createPiperPhonemize }, ort, cfg, model, data, wasm] = await Promise.all([import(CDN + "@mintplex-labs/piper-tts-web@1.0.4/dist/piper-o91UDS6e.js"), import(ORT + "ort.wasm.min.mjs"), fetch(MODEL + ".json").then((r) => r.json()), file(MODEL), file(PHON + ".data"), file(PHON + ".wasm")]);
  ort.env.wasm.wasmPaths = ORT; ort.env.wasm.numThreads = 1;
  return { ort, cfg, ses: await ort.InferenceSession.create(model, { executionProviders: ["wasm"] }), phon: (text) => new Promise((ok, no) => {
    createPiperPhonemize({ wasmBinary: wasm, getPreloadedPackage: () => data.buffer, print: (l) => { try { ok(JSON.parse(l).phoneme_ids); } catch { /* nem adat */ } }, printErr: (l) => no(new Error(l)), locateFile: (f) => PHON + f.slice(f.lastIndexOf(".")) })
      .then((m) => m.callMain(["-l", cfg.espeak.voice, "--input", JSON.stringify([{ text }]), "--espeak_data", "/espeak-ng-data"])).catch(no);
  }) };
}
let line = Promise.resolve(), cur = 0;
onmessage = ({ data: q }) => {
  if (q.stop) { cur = q.stop; return; }
  line = line.then(async () => {
    try {
      const k = await (ready ||= init().catch((e) => { ready = null; throw e; })); if (q.warm) return postMessage({ ready: true }); if (q.id < cur) return;
      const ids = await k.phon(q.text), T = k.ort.Tensor, o = await k.ses.run({ input: new T("int64", BigInt64Array.from(ids, BigInt), [1, ids.length]), input_lengths: new T("int64", BigInt64Array.of(BigInt(ids.length)), [1]), scales: new T("float32", Float32Array.of(.5, 1.04, .6), [3]) });
      const pcm = Float32Array.from(o.output.data); postMessage({ id: q.id, n: q.n, pcm, rate: k.cfg.audio.sample_rate }, [pcm.buffer]);
    } catch (e) { postMessage({ id: q.id, n: q.n, error: String(e?.message || e) }); }
  });
};
