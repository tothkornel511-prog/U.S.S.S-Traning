/* PRAETOR hangja: mondatonként készül el, és hézag nélkül, sorban szólal meg. */
let W = null, AC = null, id = 0, job = null, up = false;
export const voice = { load: null, ready: () => up };
const MON = ["január", "február", "március", "április", "május", "június", "július", "augusztus", "szeptember", "október", "november", "december"];
/* Kimondható szöveg: jelölés nélkül, rövidítések és számformák kiírva. */
export const spoken = (t) => t.replace(/```[\s\S]*?```/g, " ").replace(/https?:\S+/g, "").replace(/[*#_`>|„”"]/g, "").replace(/\bPRAETOR\b/g, "Prétor").replace(/\bSSO\b/g, "es-es-ó").replace(/\bMV-\d+-0*(\d+)/g, "$1-es művelet")
  .replace(/\b20\d\d-(\d\d)-(\d\d)\b/g, (_, m, d) => `${MON[m - 1]} ${+d}.`).replace(/\b(\d{1,2}):00\b/g, "$1 óra").replace(/\b(\d{1,2}):(\d\d)\b/g, "$1 óra $2 perc").replace(/(\d+)\/100\b/g, "$1 pont a százból").replace(/(\d),(\d)/g, "$1 egész $2").replace(/\bkm\b/g, "kilométer").replace(/\bmp\b/g, "másodperc").replace(/(\d)\s*%/g, "$1 százalék").replace(/ [–—-] /g, ", ").replace(/\p{Extended_Pictographic}/gu, "");
export const sentences = (t) => { const out = []; spoken(t).split(/\n+/).forEach((l) => { let b = ""; (l.replace(/([a-záéíóöőúüű]{3,}[.!?]) +/gi, "$1\n").split("\n")).forEach((s) => { b = b ? `${b} ${s}` : s; if (b.length > 25) { out.push(b.trim()); b = ""; } }); if (b.trim()) out.push(b.trim()); }); return out.flatMap((s) => (s.length > 260 ? s.match(/.{1,220}(?:[,;:] |$)|.{1,220}(?: |$)/g) : [s])).filter((s) => /[\p{L}\d]/u.test(s)).slice(0, 16); };

/* A böngésző csak kattintás vagy billentyű után enged hangot. */
export function unlock() { try { AC ||= new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === "suspended") AC.resume(); } catch { /* nincs hang */ } }
["pointerdown", "keydown"].forEach((e) => window.addEventListener(e, () => { if (AC) unlock(); }, { passive: true }));
function worker(onLoad) {
  if (W) return W; W = new Worker(new URL("./voice-worker.js?v=109", import.meta.url), { type: "module" });
  W.onerror = () => { W = null; up = false; voice.load = null; const j = job; job = null; j?.fail("A hang nem indult el."); };
  W.onmessage = ({ data: m }) => {
    if (m.load != null) { voice.load = m.load; onLoad?.(); return; } voice.load = null;
    if (m.ready) { up = true; onLoad?.(); return; } if (!job || m.id !== job.id) return;
    if (m.error) { const j = job; stop(); console.warn("PRAETOR hang:", m.error); j.fail("A hang nem töltődött be, írásban válaszolok."); return; }
    up = true; onLoad?.(); play(m);
  }; return W;
}
function play({ n, pcm, rate }) {
  const j = job, b = AC.createBuffer(1, pcm.length, rate); let top = 0; for (const x of pcm) top = Math.max(top, Math.abs(x)); const g = top ? .8 / top : 1; b.getChannelData(0).set(pcm.map((x) => x * g));
  const s = AC.createBufferSource(); s.buffer = b; s.connect(AC.destination); const t = Math.max(AC.currentTime + .04, j.end); s.start(t); j.end = t + b.duration + .16; j.src.push(s);
  if (!j.on) { j.on = true; j.start(); } s.onended = () => { if (job === j && n === j.total - 1) { job = null; j.done(); } };
}
export function stop() { const j = job; job = null; id++; W?.postMessage({ stop: id }); j?.src.forEach((s) => { s.onended = null; try { s.stop(); } catch { /* még nem szólt */ } }); }
export function talk(text, { start, done, fail, onLoad }) {
  stop(); unlock(); const l = sentences(text); if (!l.length || !AC) return done(); job = { id, total: l.length, end: 0, src: [], start, done, fail };
  const w = worker(onLoad); l.forEach((t, n) => w.postMessage({ id, n, text: t }));
}
