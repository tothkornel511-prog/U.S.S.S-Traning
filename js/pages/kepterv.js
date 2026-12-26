/* TERVEZÉS SAJÁT KÉPRE – alaprajz, képernyőkép vagy bármilyen fotó tervlapként.
   A képek az op_kepek közös adatban vannak (belépéshez kötve), a rájuk rajzolt elemek a művelet p.kepek listájában. */
import { esc, toast, openModal, closeModal } from "../utils.js?v=112";
import { readDoc, writeDoc, newId } from "../store.js?v=112";
import { onLive } from "../live.js?v=112";
import { TacMap } from "../ops/map3d.js?v=112";
import { JEL } from "../ops/const.js?v=112";
import * as M from "../ops/model.js?v=112";

const MAXDB = 24, OLDAL = 1800, HATAR = 420000;
const COL = ["#d2ae52", "#4da3ff", "#ff5a4d", "#4ec98a", "#b48cff", "#f2efe7", "#0a0d13"];
const TOOLS = [["pan", "Kijelölés"], ["jel", "Jelölő"], ["ut", "Útvonal"], ["nyil", "Nyíl"], ["toll", "Szabadkéz"], ["zona", "Terület"], ["tegla", "Téglalap"], ["kor", "Kör"], ["szov", "Felirat"], ["mer", "Mérés"]];
const HINT = { jel: "Kattints oda, ahová a jelölő kerül.", ut: "Kattintsd végig az utat, aztán Kész.", nyil: "Húzd a kezdőponttól oda, ahová mutat.", toll: "Rajzolj lenyomott gombbal vagy ujjal.", zona: "Kattintsd körbe a területet, aztán Kész.", tegla: "Húzd át a sarkot a másik sarokig.", kor: "Húzd a közepétől a széléig.", szov: "Kattints oda, ahová a felirat kerül.", mer: "Húzz vonalat két pont közé." };
const NEV = { jel: "Jelölő", ut: "Útvonal", nyil: "Nyíl", toll: "Szabadkézi rajz", zona: "Terület", tegla: "Téglalap", kor: "Kör", szov: "Felirat" };
const ICONS = new Map(), icon = (t) => { if (!ICONS.has(t)) ICONS.set(t, new Path2D((JEL[t] || JEL.poszt)[1])); return ICONS.get(t); };
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), len = (l) => l.reduce((s, q, i) => s + (i ? dist(l[i - 1], q) : 0), 0);
const images = () => readDoc("op_kepek", []);
const opt = (l, v) => l.map(([a, b]) => `<option value="${esc(a)}"${a === (v || "") ? " selected" : ""}>${esc(b)}</option>`).join("");

/* ---- képek felvétele, törlése ---- */
async function shrink(file) {                                        // akkora kép, ami gyorsan átmegy mindenkihez, de még éles
  const b = await createImageBitmap(file); let k = Math.min(1, OLDAL / Math.max(b.width, b.height)), q = .86;
  for (let i = 0; i < 9; i++) {
    const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(b.width * k)); c.height = Math.max(1, Math.round(b.height * k)); const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(b, 0, 0, c.width, c.height);
    let src = c.toDataURL("image/webp", q); if (!src.startsWith("data:image/webp")) src = c.toDataURL("image/jpeg", q);
    if (src.length < HATAR) { b.close(); return { src, w: c.width, h: c.height }; } if (q > .62) q -= .12; else k *= .8;
  }
  throw new Error("nagy");
}
export async function addImage(pid, file) {
  if (!file || !/^image\//.test(file.type)) { toast("Ez nem képfájl. PNG, JPG vagy WEBP képet válassz.", "warn"); return null; }
  if (images().length >= MAXDB) { toast(`Egyszerre legfeljebb ${MAXDB} kép lehet az összes műveletben. Törölj egy régit.`, "warn"); return null; }
  let k; try { k = await shrink(file); } catch { toast("Ezt a képet nem sikerült megnyitni. Mentsd el PNG vagy JPG formában, és próbáld újra.", "warn"); return null; }
  if (images().reduce((s, q) => s + (q.src?.length || 0), k.src.length) > 6e6) { toast("Betelt a képek közös tárhelye. Törölj egy régi képet, és próbáld újra.", "warn"); return null; }
  const p = M.getPlan(pid); if (!p) return null; const id = newId("KP") + Date.now().toString(36), n = (file.name || "").replace(/\.[a-z0-9]+$/i, "").slice(0, 60) || "Beillesztett kép";
  if (writeDoc("op_kepek", [...images(), { id, src: k.src }]) === false) { toast("Nem fér el a böngésző tárhelyén. Törölj egy régebbi képet.", "warn"); return null; }
  (p.kepek ||= []).push({ id, n, w: k.w, h: k.h, m: 0, draw: [] }); M.savePlan(p); return id;
}
export const purge = () => { const u = new Set([...M.plans(), ...M.templates()].flatMap((p) => (p.kepek || []).map((k) => k.id))), l = images(); if (l.some((k) => !u.has(k.id))) writeDoc("op_kepek", l.filter((k) => u.has(k.id))); };
export function dropImage(pid, id) { const p = M.getPlan(pid); if (!p) return; p.kepek = (p.kepek || []).filter((k) => k.id !== id); M.savePlan(p); purge(); }
export function pickFile(done) { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => i.files[0] && done(i.files[0]); i.click(); }

export function kepPane(p, ed) {
  const src = new Map(images().map((k) => [k.id, k.src])), l = p.kepek || [];
  return `${ed ? `<button class="btn btn-gold btn-block" data-kep="uj">Kép feltöltése</button><p class="cc-why">Alaprajz, képernyőkép vagy bármilyen fotó. Be is illesztheted Ctrl+V-vel, vagy ráhúzhatod a térképre.</p>` : ""}<div class="kt-l">${l.map((k) => `<div class="kt-k"><button class="kt-b" data-kep="nyit" data-i="${esc(k.id)}">${src.has(k.id) ? `<img src="${esc(src.get(k.id))}" alt="">` : `<span class="kt-n">A kép még töltődik</span>`}<b>${esc(k.n)}</b><small>${k.draw.length ? `${k.draw.length} rajz` : "Még nincs rajta rajz"}</small></button>${ed ? `<button class="rp-x" data-kep="del" data-i="${esc(k.id)}" aria-label="${esc(k.n)} törlése">×</button>` : ""}</div>`).join("") || (ed ? "" : `<p class="cc-why">Ehhez a művelethez nincs kép.</p>`)}</div>`;
}

/* ---- a tervlap ---- */
let B = null;
export const boardOpen = () => !!B;
export function closeBoard() { if (!B) return; const b = B; B = null; b.off.forEach((f) => f()); b.el.remove(); b.done?.(); }
export function openBoard(pid, kid, { ed = false, done } = {}) {
  closeBoard(); const k0 = M.getPlan(pid)?.kepek?.find((k) => k.id === kid); if (!k0) return;
  const el = document.createElement("div"); el.className = "kt cc"; el.innerHTML = `<header class="kt-h"><button class="kt-x" data-a="zar" aria-label="Vissza a művelethez">‹</button><input class="kt-nev" maxlength="60" aria-label="A kép neve" ${ed ? "" : "disabled"}><select class="kt-fz" aria-label="Melyik fázis látszik"></select><button class="btn btn-sm" data-a="fit">Teljes kép</button><button class="btn btn-sm" data-a="ment">Mentés képként</button></header><div class="kt-m"><canvas></canvas><div class="cc-tools kt-t"></div><div class="cc-hint kt-hi" hidden></div><div class="kt-p" hidden></div></div>`;
  document.body.append(el); const band = document.elementsFromPoint(innerWidth / 2, 3).find((q) => !el.contains(q) && q !== document.body && getComputedStyle(q).position === "fixed" && q.offsetHeight < 60); if (band) el.style.top = `${band.offsetHeight}px`; const cv = el.querySelector("canvas");
  const b = (B = { el, pid, kid, ed, done, cv, img: null, cam: { x: k0.w / 2, y: k0.h / 2, z: 1, p: 0 }, tool: "pan", jt: "poszt", c: COL[0], v: 4, sel: null, d: null, hover: null, fz: "", undo: [], off: [], dirty: true });
  const load = () => { const s = images().find((k) => k.id === kid)?.src; if (s && b.src !== s) { b.src = s; const i = new Image(); i.onload = () => { b.img = i; b.dirty = true; }; i.src = s; } }; load();
  const size = () => { const r = cv.parentElement.getBoundingClientRect(); if (!r.width) return; const first = !b.w; b.w = r.width; b.h = r.height; b.k = Math.min(2, devicePixelRatio || 1); cv.width = Math.round(b.w * b.k); cv.height = Math.round(b.h * b.k); if (first) fit(); b.dirty = true; };
  const ro = new ResizeObserver(size); ro.observe(cv.parentElement); b.off.push(() => ro.disconnect());
  const loop = () => { if (B !== b) return; requestAnimationFrame(loop); if (b.dirty && b.w) { b.dirty = false; paint(cv.getContext("2d"), b.w, b.h, b.k, b.cam, true); } }; requestAnimationFrame(loop);
  b.off.push(onLive((t, keys) => { if (t !== "change" || B !== b) return; if (keys.includes("op_kepek")) load(); if (keys.includes("op_plans")) { if (!board()) { toast("Ezt a képet közben törölték.", "warn"); return closeBoard(); } b.dirty = true; if (!el.contains(document.activeElement) || !/^(INPUT|SELECT)$/.test(document.activeElement.tagName)) { head(); props(); } } }));
  const on = (t, n, f, o) => { t.addEventListener(n, f, o); b.off.push(() => t.removeEventListener(n, f, o)); };
  on(window, "hashchange", closeBoard); on(window, "keydown", keys); input(on);
  el.querySelector(".kt-h").addEventListener("click", (e) => { const a = e.target.closest("[data-a]")?.dataset.a; if (a === "zar") closeBoard(); if (a === "fit") { fit(); b.dirty = true; } if (a === "ment") save(); });
  el.querySelector(".kt-nev").addEventListener("change", (e) => { const v = e.target.value.trim(); if (v) edit((k) => (k.n = v), true); else head(); });
  el.querySelector(".kt-fz").addEventListener("change", (e) => { b.fz = e.target.value; b.sel = null; props(); b.dirty = true; });
  el.querySelector(".kt-t").addEventListener("click", (e) => { const d = e.target.closest("button")?.dataset; if (!d) return; if (d.t) { b.tool = d.t; b.d = null; b.sel = null; props(); } if (d.jt) b.jt = d.jt; if (d.c) b.c = d.c; if (d.w) b.v = +d.w; if ("un" in d) { const s = b.undo.pop(); if (s) { const p = M.getPlan(pid), k = p.kepek.find((q) => q.id === kid); k.draw = JSON.parse(s); M.savePlan(p); b.sel = null; props(); } } bar(); b.dirty = true; });
  el.querySelector(".kt-hi").addEventListener("click", (e) => { if (e.target.closest("[data-ok]")) finish(); if (e.target.closest("[data-no]")) { b.d = null; bar(); b.dirty = true; } });
  const pr = el.querySelector(".kt-p"); pr.addEventListener("change", propChange); pr.addEventListener("click", (e) => { const a = e.target.closest("[data-p]")?.dataset.p; if (a === "del") remove(); if (a === "x") { b.sel = null; props(); b.dirty = true; } if (a === "dup") { const r = JSON.parse(JSON.stringify(shapeOf(b.sel))), o = 24 / b.cam.z; r.id = newId("R"); r.pts = r.pts.map((q) => [q[0] + o, q[1] + o]); b.sel = r.id; edit((k) => k.draw.push(r)); } });
  head(); bar(); props();
}
const plan = () => M.getPlan(B.pid), board = () => plan()?.kepek?.find((k) => k.id === B.kid), shapeOf = (i) => board()?.draw.find((r) => r.id === i);
function edit(f, noUndo) { const p = plan(), k = p?.kepek?.find((q) => q.id === B.kid); if (!k || !B.ed) return; if (!noUndo) { B.undo.push(JSON.stringify(k.draw)); if (B.undo.length > 40) B.undo.shift(); } f(k); M.savePlan(p); B.dirty = true; head(); bar(); props(); }
function remove() { const i = B.sel; if (!i) return; B.sel = null; edit((k) => (k.draw = k.draw.filter((r) => r.id !== i))); toast("Törölve. A Visszavonás gombbal visszahozható."); }
function fit() { const k = board(); if (k) Object.assign(B.cam, { x: k.w / 2, y: k.h / 2, z: Math.min(B.w / k.w, B.h / k.h) * .96 }); }
function head() { const k = board(), p = plan(); if (!k) return; B.el.querySelector(".kt-nev").value = k.n; const f = B.el.querySelector(".kt-fz"); f.hidden = !p.phases.length; f.innerHTML = opt([["", "Minden fázis"], ...p.phases.map((q, i) => [q.id, `${i + 1}. ${q.text}`])], B.fz); }
function bar() {
  const t = B.el.querySelector(".kt-t"), h = B.el.querySelector(".kt-hi"); if (!B.ed) { t.innerHTML = ""; return; }
  t.innerHTML = `<div class="cc-tl">${TOOLS.map(([k, n]) => `<button data-t="${k}" class="${B.tool === k ? "on" : ""}">${n}</button>`).join("")}<button data-un ${B.undo.length ? "" : "disabled"}>Visszavonás</button></div>${B.tool === "jel" ? `<div class="cc-tl cc-pal">${Object.entries(JEL).map(([k, v]) => `<button data-jt="${k}" class="${B.jt === k ? "on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${v[1]}"/></svg>${v[0]}</button>`).join("")}</div>` : ""}${B.tool === "pan" || B.tool === "mer" ? "" : `<div class="cc-tl cc-cols">${COL.map((c) => `<button data-c="${c}" class="${B.c === c ? "on" : ""}" style="background:${c}" aria-label="Szín"></button>`).join("")}${["jel", "szov"].includes(B.tool) ? "" : [[3, "Vékony"], [5, "Közepes"], [9, "Vastag"]].map(([v, n]) => `<button class="cc-rz ${Math.abs(B.v - v) < 1.5 ? "on" : ""}" data-w="${v}">${n}</button>`).join("")}</div>`}`;
  const s = HINT[B.tool]; h.hidden = !s; h.innerHTML = s ? `<span>${s}</span>${B.d?.pts.length > 1 && ["ut", "zona"].includes(B.d.k) ? `<button class="btn btn-gold btn-sm" data-ok>Kész</button>` : ""}${B.d && ["ut", "zona"].includes(B.d.k) ? `<button class="btn btn-sm" data-no>Elvetés</button>` : ""}` : "";
}
function props() {
  const e = B.el.querySelector(".kt-p"), r = B.sel && shapeOf(B.sel), p = plan(); e.hidden = !r; if (!r) { e.innerHTML = ""; return; } const dis = B.ed ? "" : "disabled", F = (l, h) => `<label class="cc-f"><span>${l}</span>${h}</label>`, k = board();
  const L = ["ut", "nyil", "toll"].includes(r.k) && k.m ? `<p class="cc-why">Hossza: ${metre(len(r.pts) * k.m)}</p>` : r.k === "kor" && k.m ? `<p class="cc-why">Sugara: ${metre(dist(r.pts[0], r.pts[1]) * k.m)}</p>` : "";
  e.innerHTML = `<div class="kt-ph"><h4>${NEV[r.k]}</h4><button data-p="x" aria-label="Bezárás">×</button></div>${F(r.k === "szov" ? "Szöveg" : "Név", `<input data-r="n" maxlength="120" value="${esc(r.n)}" ${dis}>`)}${r.k === "jel" ? F("Fajta", `<select data-r="t" ${dis}>${opt(Object.entries(JEL).map(([a, v]) => [a, v[0]]), r.t)}</select>`) : ""}${F("Felelős", `<select data-r="own" ${dis}>${opt([["", "Senki"], ...M.teams(p).map((t) => [`T:${t}`, `${t} csapat`]), ...p.people.map((x) => [x.id, M.who(p, x.id)])], r.own)}</select>`)}${p.phases.length ? F("Mikor látszik", `<select data-r="fz" ${dis}>${opt([["", "Végig"], ...p.phases.map((f, i) => [f.id, `${i + 1}. ${f.text}`])], r.fz?.[0])}</select>`) : ""}${F("Szín", `<input type="color" data-r="c" value="${/^#[0-9a-f]{6}$/i.test(r.c) ? r.c : "#d2ae52"}" ${dis}>`)}${L}${B.ed ? `<div class="cc-bt"><button class="btn btn-sm" data-p="dup">Másolat</button><button class="btn btn-danger btn-sm" data-p="del">Törlés</button></div>` : ""}`;
}
function propChange(e) { const d = e.target.dataset.r, v = e.target.value, i = B.sel; if (!d) return; e.target.blur(); edit((k) => { const r = k.draw.find((q) => q.id === i); if (!r) return; if (d === "fz") r.fz = v ? [v] : []; else { if (d === "t" && (!r.n || r.n === JEL[r.t]?.[0])) r.n = JEL[v][0]; r[d] = v; } }); }
const metre = (m) => (m < 10 ? `${m.toFixed(1).replace(".", ",")} m` : m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(2).replace(".", ",")} km`);

/* ---- rajzolás ---- */
function paint(x, w, h, k, cam, live) {
  const bd = board(), p = plan(); if (!bd) return; const T = Object.create(TacMap.prototype), at = (q) => [(q[0] - cam.x) * cam.z + w / 2, (q[1] - cam.y) * cam.z + h / 2]; Object.assign(T, { ctx: x, w, h, cam: { p: 0 }, rects: [], lq: [] }); T.at = (a, b) => at([a, b]);
  x.setTransform(k, 0, 0, k, 0, 0); x.fillStyle = "#06090e"; x.fillRect(0, 0, w, h); const o = at([0, 0]); x.imageSmoothingQuality = "high"; if (B.img) x.drawImage(B.img, o[0], o[1], bd.w * cam.z, bd.h * cam.z);
  const ord = { zona: 0, tegla: 0, kor: 0, toll: 1, ut: 1, nyil: 2, szov: 3, jel: 4 }, L = bd.draw.filter((r) => M.inPhase(p, r, B.fz || null)).sort((a, b) => ord[a.k] - ord[b.k]), q0 = Math.max(.6, Math.min(3, cam.z / (Math.min(w / bd.w, h / bd.h) || 1))) ** .5;
  const one = (r, on) => {
    const s = r.pts.map(at), c = r.c, lw = (r.w || 4) * q0, txt = [r.n, r.own && M.who(p, r.own)].filter(Boolean).join(" · "); x.lineJoin = x.lineCap = "round"; x.setLineDash([]);
    if (r.k === "jel") { T.pin(r.pts[0], icon(r.t), c, { text: txt, sel: on, size: 15 }); return; }
    if (r.k === "szov") { T.label(s[0][0], s[0][1] - 12, r.n || "Felirat", c, 15, 0); return; }
    x.beginPath(); if (r.k === "kor") { if (s[1]) x.arc(s[0][0], s[0][1], dist(s[0], s[1]), 0, 7); } else if (r.k === "tegla") { if (s[1]) x.rect(s[0][0], s[0][1], s[1][0] - s[0][0], s[1][1] - s[0][1]); } else { s.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); if (r.k === "zona" && s.length > 2) x.closePath(); }
    if (["zona", "tegla", "kor"].includes(r.k)) { x.globalAlpha = on ? .34 : .2; x.fillStyle = c; x.fill(); x.globalAlpha = 1; }
    x.strokeStyle = "rgba(3,5,9,.7)"; x.lineWidth = lw + 3; x.stroke(); x.strokeStyle = c; x.lineWidth = on ? lw + 1.5 : lw; x.stroke();
    if ((r.k === "ut" || r.k === "nyil") && s.length > 1) { const b = s.at(-1); let i = s.length - 2; while (i > 0 && dist(s[i], b) < 6) i--; const a = Math.atan2(b[1] - s[i][1], b[0] - s[i][0]), z = lw * 1.5 + 8; x.save(); x.translate(b[0], b[1]); x.rotate(a); x.beginPath(); x.moveTo(z * .7, 0); x.lineTo(-z * .7, z * .7); x.lineTo(-z * .3, 0); x.lineTo(-z * .7, -z * .7); x.closePath(); x.strokeStyle = "rgba(3,5,9,.7)"; x.lineWidth = 3; x.stroke(); x.fillStyle = c; x.fill(); x.restore(); }
    if (txt) { const m = r.k === "kor" ? s[0] : ["zona", "tegla"].includes(r.k) ? [s.reduce((a, q) => a + q[0], 0) / s.length, s.reduce((a, q) => a + q[1], 0) / s.length] : s[s.length >> 1]; T.label(m[0], m[1] - 10, txt, c, 12, on ? 0 : 2); }
  };
  L.forEach((r) => one(r, live && r.id === B.sel));
  if (live && B.d) { const d = B.d, r = { ...d, pts: ["ut", "zona"].includes(d.k) && B.hover ? [...d.pts, B.hover] : d.pts }; if (d.k === "mer") { if (d.pts[1]) { const [a, b] = d.pts.map(at); x.beginPath(); x.moveTo(...a); x.lineTo(...b); x.strokeStyle = "#fff"; x.lineWidth = 2.5; x.setLineDash([8, 6]); x.stroke(); x.setLineDash([]); if (bd.m) T.label((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - 24, metre(dist(...d.pts) * bd.m), "#fff", 13, 0); } } else one({ n: "", ...r }, false); }
  T.labels(); const s = live && B.ed && B.sel && shapeOf(B.sel); if (s && s.k !== "toll" && s.pts.length > 1) s.pts.forEach((q) => { const a = at(q); x.fillStyle = "#0a0d13"; x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(a[0], a[1], 7, 0, 7); x.fill(); x.stroke(); });
}
function hit(s) {
  const b = B, bd = board(), p = plan(), at = (q) => [(q[0] - b.cam.x) * b.cam.z + b.w / 2, (q[1] - b.cam.y) * b.cam.z + b.h / 2]; let best = null, bd2 = 16;
  const seg = (a, c) => { const dx = c[0] - a[0], dy = c[1] - a[1], t = Math.max(0, Math.min(1, ((s[0] - a[0]) * dx + (s[1] - a[1]) * dy) / (dx * dx + dy * dy || 1))); return Math.hypot(a[0] + dx * t - s[0], a[1] + dy * t - s[1]); };
  const vis = bd.draw.filter((r) => M.inPhase(p, r, b.fz || null));
  vis.forEach((r) => { const q = r.pts.map(at); let d = 99; if (r.k === "jel" || r.k === "szov") d = dist(q[0], s) - 9; else if (r.k === "kor") d = Math.abs(dist(q[0], s) - dist(q[0], q[1])); else { const l = r.k === "tegla" ? [q[0], [q[1][0], q[0][1]], q[1], [q[0][0], q[1][1]], q[0]] : r.k === "zona" ? [...q, q[0]] : q; for (let i = 1; i < l.length; i++) d = Math.min(d, seg(l[i - 1], l[i])); } if (d <= bd2) { bd2 = d; best = r; } });
  if (best) return best;                                              // vonal nem volt közel: a terület belseje is megfogható
  return vis.filter((r) => { const q = r.pts.map(at); if (r.k === "kor") return dist(q[0], s) < dist(q[0], q[1]); if (r.k === "tegla") return (s[0] - q[0][0]) * (s[0] - q[1][0]) < 0 && (s[1] - q[0][1]) * (s[1] - q[1][1]) < 0; if (r.k !== "zona") return false; let c = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > s[1] !== q[j][1] > s[1] && s[0] < ((q[j][0] - q[i][0]) * (s[1] - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) c = !c; return c; }).at(-1) || null;
}

/* ---- egér, érintés, billentyűk ---- */
const rnd = (q) => [+q[0].toFixed(1), +q[1].toFixed(1)];
function add(r) { B.sel = ["jel", "szov"].includes(r.k) ? r.id : null; if (B.fz) r.fz = [B.fz]; edit((k) => k.draw.push(r)); if (B.sel) { B.tool = "pan"; bar(); props(); if (r.k === "szov") { const i = B.el.querySelector('.kt-p [data-r="n"]'); i?.focus(); i?.select(); } } }
const make = (k, pts, x) => ({ id: newId("R") + Date.now().toString(36).slice(-3), k, t: "", n: "", c: B.c, w: B.v, own: "", pts: pts.map(rnd), ...x });
function finish() { const d = B.d; if (!d) return; if (d.pts.length < (d.k === "zona" ? 3 : 2)) return toast("Kell még legalább egy pont.", "warn"); B.d = null; add(make(d.k, d.pts)); }
function measured(d) {
  const k = board(), px = dist(...d.pts); if (px < 3) return; if (!B.ed) return;
  openModal(`<div class="modal-head"><h3>${k.m ? `Ez a távolság ${metre(px * k.m)}` : "Méretarány megadása"}</h3><button class="modal-close" data-close-modal>×</button></div><form id="kt-mf"><p>${k.m ? "Ha nem jó, írd be a valódi hosszát, és az egész kép ehhez igazodik." : "Írd be, hány méter ez a vonal a valóságban. Utána a kép minden távolságot méterben mutat."}</p><div class="field"><label for="kt-mi">A vonal hossza méterben</label><input id="kt-mi" inputmode="decimal" autocomplete="off"></div><div class="flex justify-between"><button type="button" class="btn" data-close-modal>${k.m ? "Rendben" : "Mégse"}</button><button class="btn btn-gold">Méretarány mentése</button></div></form>`);
  document.getElementById("kt-mf").onsubmit = (e) => { e.preventDefault(); const v = +document.getElementById("kt-mi").value.trim().replace(",", "."); if (!(v > 0)) return toast("Egy nullánál nagyobb számot írj be.", "warn"); closeModal(); edit((q) => (q.m = v / px), true); toast("Méretarány elmentve"); };
}
function input(on) {
  const cv = B.cv, P = new Map(); let st = null, mv = 0, drag = null, g = null;
  const xy = (e) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }, W = (s) => [(s[0] - B.w / 2) / B.cam.z + B.cam.x, (s[1] - B.h / 2) / B.cam.z + B.cam.y];
  const zoom = (f, s) => { const a = W(s), k = board(), m = Math.min(B.w / k.w, B.h / k.h); B.cam.z = Math.max(m * .4, Math.min(m * 30, B.cam.z * f)); const b = W(s); B.cam.x += a[0] - b[0]; B.cam.y += a[1] - b[1]; B.dirty = true; };
  on(cv, "contextmenu", (e) => e.preventDefault()); on(cv, "wheel", (e) => { e.preventDefault(); zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY * (e.deltaMode ? 30 : 1))) * .0035), xy(e)); }, { passive: false });
  on(cv, "pointerdown", (e) => {
    try { cv.setPointerCapture(e.pointerId); } catch { /* nem minden mutatónál lehet */ } const s = xy(e); P.set(e.pointerId, s); if (document.activeElement?.blur && B.el.contains(document.activeElement)) document.activeElement.blur();
    if (P.size > 1) { drag = null; g = null; if (B.d && !["ut", "zona"].includes(B.d.k)) B.d = null; mv = 99; return; } st = s; mv = 0; drag = "pan"; if (e.button) { mv = 9; return; } const w = W(s);
    if (["nyil", "tegla", "kor", "toll", "mer"].includes(B.tool) && (B.ed || B.tool === "mer")) { B.d = { k: B.tool, pts: [w], c: B.c, w: B.v }; drag = "rajz"; return; }
    if (B.tool === "pan" && B.ed) { const r = B.sel && shapeOf(B.sel); if (r && r.k !== "toll") { const i = r.pts.findIndex((q) => Math.hypot((q[0] - w[0]) * B.cam.z, (q[1] - w[1]) * B.cam.z) < 15); if (i >= 0) { drag = { id: r.id, i, w, old: JSON.stringify(board().draw) }; return; } } const h = hit(s); if (h && (h.id === B.sel || h.k === "jel" || h.k === "szov")) drag = { id: h.id, i: -1, w, old: JSON.stringify(board().draw) }; }
  });
  on(cv, "pointermove", (e) => {
    const s = xy(e), a = P.get(e.pointerId); if (!a) { if (B.d) { B.hover = W(s); B.dirty = true; } return; } P.set(e.pointerId, s);
    if (P.size > 1) { const [p, q] = [...P.values()], n = { d: dist(p, q), c: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] }; if (g) { B.cam.x -= (n.c[0] - g.c[0]) / B.cam.z; B.cam.y -= (n.c[1] - g.c[1]) / B.cam.z; zoom(n.d / Math.max(20, g.d), n.c); } g = n; return; }
    mv = Math.max(mv, dist(s, st)); const w = W(s); if (drag === "rajz" && B.d) { if (B.d.k === "toll") { if (dist(B.d.pts.at(-1), w) * B.cam.z > 3) B.d.pts.push(w); } else B.d.pts[1] = w; B.dirty = true; return; }
    if (mv < 5) return; if (drag === "pan") { B.cam.x -= (s[0] - a[0]) / B.cam.z; B.cam.y -= (s[1] - a[1]) / B.cam.z; B.dirty = true; return; }
    if (drag?.id) { const p = plan(), k = p.kepek.find((q) => q.id === B.kid), r = k?.draw.find((q) => q.id === drag.id), o = JSON.parse(drag.old).find((q) => q.id === drag.id); if (!r) return; if (!drag.s) { drag.s = 1; B.undo.push(drag.old); } const dx = w[0] - drag.w[0], dy = w[1] - drag.w[1]; r.pts = o.pts.map((q, i) => (drag.i < 0 || drag.i === i || (r.k === "kor" && drag.i === 0) ? rnd([q[0] + dx, q[1] + dy]) : q)); M.savePlan(p, 250); B.dirty = true; }
  });
  const up = (e) => {
    if (!P.has(e.pointerId)) return; P.delete(e.pointerId); g = null; const s = xy(e), w = W(s), d = drag; if (P.size) return; drag = null;
    if (d === "rajz" && B.d) { const r = B.d; B.d = null; B.dirty = true; if (r.k === "mer") { if (r.pts[1]) measured(r); return; } if (r.pts.length < 2 || (r.k !== "toll" && dist(...r.pts) * B.cam.z < 6)) return; add(make(r.k, r.k === "toll" ? thin(r.pts, 1.2 / B.cam.z) : r.pts)); return; }
    if (d?.s) { B.sel = d.id; M.savePlan(plan()); bar(); props(); B.dirty = true; return; } if (mv >= 5 || e.type === "pointercancel") return;
    if (B.tool === "pan" || !B.ed) { B.sel = hit(s)?.id || null; props(); B.dirty = true; return; }
    if (B.tool === "jel") return add(make("jel", [w], { t: B.jt, n: JEL[B.jt][0] })); if (B.tool === "szov") return add(make("szov", [w], { n: "Felirat" }));
    if (B.tool === "ut" || B.tool === "zona") { B.d ? B.d.pts.push(w) : (B.d = { k: B.tool, pts: [w], c: B.c, w: B.v }); B.hover = null; bar(); B.dirty = true; }
  };
  on(cv, "pointerup", up); on(cv, "pointercancel", up); on(cv, "dblclick", () => { if (B.d && ["ut", "zona"].includes(B.d.k)) { if (B.d.pts.length > 2 && dist(B.d.pts.at(-1), B.d.pts.at(-2)) * B.cam.z < 8) B.d.pts.pop(); finish(); } });
}
/* a szabadkézi vonalból kiveszi a fölösleges pontokat, hogy kicsi maradjon a mentés */
function thin(l, e) { if (l.length < 3) return l; let m = 0, k = 0; const [a, b] = [l[0], l.at(-1)], L = dist(a, b) || 1e-6; for (let i = 1; i < l.length - 1; i++) { const d = dist(a, b) < 1e-6 ? dist(a, l[i]) : Math.abs((b[0] - a[0]) * (a[1] - l[i][1]) - (a[0] - l[i][0]) * (b[1] - a[1])) / L; if (d > m) { m = d; k = i; } } return m > e ? [...thin(l.slice(0, k + 1), e).slice(0, -1), ...thin(l.slice(k), e)] : [a, b]; }
function keys(e) {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName) || document.querySelector(".modal-overlay")) return;
  if (e.key === "Escape") { e.preventDefault(); if (B.d) B.d = null; else if (B.sel) B.sel = null; else if (B.tool !== "pan") B.tool = "pan"; else return closeBoard(); bar(); props(); B.dirty = true; }
  if (e.key === "Enter" && B.d) finish(); if (e.key === "Delete" && B.ed) remove(); if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); B.el.querySelector("[data-un]:not(:disabled)")?.click(); }
}
async function save() { const b = await render(); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${B.pid}_${board().n.replace(/[^\p{L}\p{N}]+/gu, "-")}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); toast("A kép letöltve"); }
export function render() {
  const k = board(), p = plan(), z = Math.max(1, 1600 / Math.max(k.w, k.h)), w = 1100, sc = Math.max(1, (k.w * z) / w), h = (w * k.h) / k.w, H = 52, c = document.createElement("canvas"), t = document.createElement("canvas"), f = p.phases.find((q) => q.id === B.fz); t.width = Math.round(w * sc); t.height = Math.round(h * sc); paint(t.getContext("2d"), w, h, sc, { x: k.w / 2, y: k.h / 2, z: w / k.w, p: 0 }, false);
  c.width = t.width; c.height = t.height + Math.round(H * sc); const x = c.getContext("2d"); x.fillStyle = "#0a0d13"; x.fillRect(0, 0, c.width, c.height); x.drawImage(t, 0, Math.round(H * sc)); x.scale(sc, sc); x.fillStyle = "#d2ae52"; x.fillRect(0, H - 2, w, 2); x.textBaseline = "middle"; x.fillStyle = "#f2efe7"; x.font = "700 17px Inter, sans-serif"; x.fillText(`${p.name} – ${k.n}`, 14, 18, w * .72); x.fillStyle = "#d2ae52"; x.font = "500 12px Inter, sans-serif"; x.fillText(f ? f.text : "Minden fázis", 14, 38, w * .72); x.textAlign = "right"; x.fillStyle = "#c9ccd4"; x.fillText(`${p.id} · ${p.date} ${p.time}`, w - 14, 18);
  return new Promise((r) => c.toBlob(r, "image/png"));
}
