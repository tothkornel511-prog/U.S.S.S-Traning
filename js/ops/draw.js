/* Egy művelet kirajzolása a taktikai térképre. */
import { JEL, UTV, AUTO } from "./const.js?v=112";
import { along, lineLength, circle, dist, fmtDist, RACS } from "./geo.js?v=112";
import { UNIT, units, orders, mainRoute, inPhase, who } from "./model.js?v=112";

const ICONS = new Map(), icon = (t) => { if (!ICONS.has(t)) ICONS.set(t, new Path2D((JEL[t] || JEL.poszt)[1])); return ICONS.get(t); };
const MAN = new Path2D("M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4.500 3.600-7 8-7s8 2.500 8 7");

export function drawPlan(map, p, { sel, picked, conv, showUnits = true, labels = true, t = 0, fz = null, multi = null } = {}) {
  const x = map.ctx, ord = { zona: 0, kor: 0, ut: 1, nyil: 2, szov: 3, jel: 4 }, hits = [], sc = map.scale(), far = sc > 9, wide = sc > 16;
  const own = (r) => (r.own ? who(p, r.own) : ""), D = p.draw.filter((r) => inPhase(p, r, fz)), group = clusters(map, D, sc, sel, multi);
  [...D].sort((a, b) => (ord[a.k] ?? 9) - (ord[b.k] ?? 9)).forEach((r) => {
    if (group.in.has(r.id)) return;
    const on = sel === r.id || !!multi?.has(r.id), c = r.c || "#d2ae52";
    if (r.k === "ut" || r.k === "nyil") {
      const s = map.path(r.pts), main = r.id === p.convoy.route;
      map.stroke(s, "rgba(3,5,9,.72)", on ? 11 : main ? 9 : 6.5); map.stroke(s, c, on ? 6 : main ? 4.6 : 3, r.t === "tart" ? [11, 8] : null);
      if (main && map.anim) map.stroke(s, "rgba(255,255,255,.75)", 1.6, [4, 30], -t / 22);
      const e = s[s.length - 1]; if (e) { const b = e[e.length - 1], a = e[Math.max(0, e.length - 3)], w = Math.atan2(b[1] - a[1], b[0] - a[0]); x.save(); x.translate(b[0], b[1]); x.rotate(w); x.fillStyle = c; x.beginPath(); x.moveTo(10, 0); x.lineTo(-8, 7.5); x.lineTo(-4, 0); x.lineTo(-8, -7.5); x.fill(); x.restore(); }
      if (labels && (on || r.k === "nyil" || !far || (main && !wide))) { const m = along(r.pts, lineLength(r.pts) / 2), q = map.at(m[0], m[1]); if (q && (r.n || on)) map.label(q[0], q[1] + 9, r.k === "ut" ? `${UTV[r.t]?.[0] || r.n} · ${fmtDist(lineLength(r.pts))}` : r.n, c, 11); }
      hits.push({ r, line: s });
    } else if (r.k === "zona" || r.k === "kor") {
      const pts = r.k === "kor" ? circle(r.pts[0], r.r || 50) : r.pts; map.volume(pts, c, r.h || 45, on ? .3 : .16);
      const m = r.k === "kor" ? [r.pts[0][0], r.pts[0][1] - (r.r || 50)] : [r.pts.reduce((a, b) => a + b[0], 0) / r.pts.length, r.pts.reduce((a, b) => a + b[1], 0) / r.pts.length], q = map.at(m[0], m[1]);
      if (q && labels && (r.n || on) && (!far || on || r.n)) map.label(q[0], q[1] + 4, `${r.k === "kor" ? `${r.n || "Kör"} · ${Math.round(r.r)} m` : r.n}${own(r) && !far ? ` · ${own(r)}` : ""}`, c, 11, sel === r.id ? 0 : far ? .5 : 2); if (q) hits.push({ r, at: q });
    } else if (r.k === "szov") { const q = map.at(...r.pts[0]); if (q) { map.label(q[0], q[1] - 10, r.n || "Felirat", c, 13); hits.push({ r, at: q }); } }
    else { const q = map.pin(r.pts[0], icon(r.t), c, { text: labels && (!wide || on) ? `${r.n || JEL[r.t]?.[0] || ""}${own(r) && sc < 3 ? ` · ${own(r)}` : ""}` : "", sel: on, pri: sel === r.id ? 0 : 1, size: far ? 11 : 15 }); if (q) hits.push({ r, at: q }); }
  });
  group.list.forEach((g) => { const q = map.pin(g.c, null, "#d2ae52", { size: 14 }); if (!q) return; x.fillStyle = "#f2efe7"; x.font = "700 13px Inter, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(String(g.l.length), q[0], q[1] + .5); hits.push({ cl: g.l.map((r) => r.pts[0]), at: q }); });
  if (conv && conv.t > 0) convoy(map, p, conv.t);
  if (showUnits && p.status !== "TERV") {
    const U = units(p.id), O = orders(p.id);
    O.filter((o) => o.x != null && (o.ack === "KIADVA" || o.ack === "VETTE")).forEach((o) => { const u = U.find((k) => k.id === o.to); if (!u) return; map.stroke(map.path([[u.x, u.y], [o.x, o.y]]), o.ack === "VETTE" ? "#4da3ff" : "#e0b04a", 2, [6, 6], -t / 40); const q = map.at(o.x, o.y); if (q) { x.strokeStyle = "#e0b04a"; x.lineWidth = 2; x.beginPath(); x.arc(q[0], q[1], 7, 0, 7); x.moveTo(q[0] - 11, q[1]); x.lineTo(q[0] + 11, q[1]); x.moveTo(q[0], q[1] - 11); x.lineTo(q[0], q[1] + 11); x.stroke(); } });
    U.forEach((u) => { const c = UNIT[u.st][1], s = picked?.has(u.id); if (u.st === "LE" || s) { const g = map.at(u.x, u.y); if (g) { const k = (t / 1000) % 1; x.globalAlpha = 1 - k; x.strokeStyle = c; x.lineWidth = 3; x.beginPath(); x.arc(g[0], g[1], 14 + k * 26, 0, 7); x.stroke(); x.globalAlpha = 1; } } const q = map.pin([u.x, u.y], MAN, c, { text: labels && (!far || s || u.st === "LE") ? u.name.split(" – ")[0] : "", sel: s, size: far ? 9 : 13, up: 22 }); if (q) hits.push({ u, at: q }); });
  }
  return hits;
}
/* Messziről az egymásra csúszó jelölők egy számozott körbe kerülnek; rákattintva a térkép rájuk közelít. */
function clusters(map, D, sc, sel, multi) {
  const out = { in: new Set(), list: [] }; if (sc < 3) return out; const L = [];
  D.forEach((r) => { if (r.k !== "jel" || r.id === sel || multi?.has(r.id)) return; const s = map.at(r.pts[0][0], r.pts[0][1]); if (!s) return; const g = L.find((k) => Math.hypot(k.s[0] - s[0], k.s[1] - s[1]) < 24); if (g) g.l.push(r); else L.push({ s, l: [r] }); });
  L.filter((g) => g.l.length > 2).forEach((g) => { g.l.forEach((r) => out.in.add(r.id)); g.c = [g.l.reduce((a, r) => a + r.pts[0][0], 0) / g.l.length, g.l.reduce((a, r) => a + r.pts[0][1], 0) / g.l.length]; out.list.push(g); }); return out;
}
/* Szektorrács a terepen: 1 km-es mezők, közelről a kilenc negyed is. */
export function drawGrid(map) {
  const x = map.ctx, sc = map.scale(), c = map.cam, R = RACS, x1 = R.x0 + R.l * R.nx, y0 = R.y1 - R.l * R.ny, fine = sc < 3.4, M = Math.max(1500, sc * Math.max(map.w, map.h) * (c.p > .5 ? 1.8 : 1.1));
  const line = (a, b, w, al) => { const n = Math.min(90, Math.ceil(dist(a, b) / Math.max(60, sc * 40))); x.beginPath(); let on = false; for (let i = 0; i <= n; i++) { const p = [a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n], q = map.at(p[0], p[1], 1); if (!q || Math.abs(q[0]) > 6000 || Math.abs(q[1]) > 6000 || map.city?.hidden([p[0], p[1], map.zs(p[0], p[1]) + 2])) { on = false; continue; } if (on) x.lineTo(q[0], q[1]); else x.moveTo(q[0], q[1]); on = true; } x.globalAlpha = al * .7; x.strokeStyle = "#05070b"; x.lineWidth = w + 2; x.stroke(); x.globalAlpha = al; x.strokeStyle = "#f0dca4"; x.lineWidth = w; x.stroke(); };
  const s = fine ? R.l / 3 : R.l, ax = Math.max(R.x0, c.x - M), bx = Math.min(x1, c.x + M), ay = Math.max(y0, c.y - M), by = Math.min(R.y1, c.y + M); if (ax >= bx || ay >= by) return;
  x.setLineDash([]); for (let i = Math.ceil((ax - R.x0) / s - 1e-6); R.x0 + i * s <= bx + .1; i++) { const big = !fine || i % 3 === 0, g = R.x0 + i * s; line([g, ay], [g, by], big ? 1.6 : .8, big ? .8 : .4); }
  for (let j = Math.ceil((R.y1 - by) / s - 1e-6); R.y1 - j * s >= ay - .1; j++) { const big = !fine || j % 3 === 0, g = R.y1 - j * s; line([ax, g], [bx, g], big ? 1.6 : .8, big ? .8 : .4); }
  x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
  const text = (t, a, b, z) => { const q = map.at(a, b); if (!q || q[0] < 0 || q[1] < 0 || q[0] > map.w || q[1] > map.h) return; x.font = `700 ${z}px Inter, sans-serif`; x.lineWidth = 3.5; x.strokeStyle = "rgba(5,7,11,.75)"; x.globalAlpha = .9; x.strokeText(t, q[0], q[1]); x.fillStyle = "#f6e7b8"; x.fillText(t, q[0], q[1]); };
  for (let i = 0; i < R.nx; i++) for (let j = 0; j < R.ny; j++) { const a = R.x0 + i * R.l, b = R.y1 - j * R.l, n = `${"ABCDEFGHI"[i]}${j + 1}`; if (a > bx || a + R.l < ax || b < ay || b - R.l > by) continue; if (!fine) text(n, a + R.l / 2, b - R.l / 2, Math.max(11, Math.min(22, 210 / sc))); else for (let k = 0; k < 9; k++) text(`${n}-${k + 1}`, a + ((k % 3) + .5) * s, b - (Math.floor(k / 3) + .5) * s, 12); }
  x.globalAlpha = 1;
}
/* t: 0–1, a konvoj eleje hol tart */
export function convoy(map, p, t) {
  const r = mainRoute(p); if (!r || r.pts.length < 2) return; const L = lineLength(r.pts); let o = t * L; const k = map.scale() * 19;
  [...p.convoy.cars].map((c, i) => { const q = o >= 0 ? along(r.pts, o) : null; o -= Math.max(k, AUTO[c.t][2] + p.convoy.gap); return { c, q, i }; }).reverse().forEach(({ c, q }) => { if (q) map.car(q, q[2], AUTO[c.t][2], c.t === "limo" ? "#d2ae52" : AUTO[c.t][3]); });
  const f = along(r.pts, t * L), q = map.at(f[0], f[1], 14); if (q) map.label(q[0], q[1] - 32, "Konvoj eleje", "#d2ae52", 11);
}
export function hitTest(hits, px, py) {
  let best = null, bd = 20;
  hits.forEach((h) => { if (h.at) { const d = Math.hypot(h.at[0] - px, h.at[1] - py) - (h.u ? 3 : 0); if (d < bd) { bd = d; best = h; } } });
  if (best) return best; bd = 9;
  hits.forEach((h) => h.line?.forEach((s) => { for (let i = 1; i < s.length; i++) { const a = s[i - 1], b = s[i], dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / l)), d = Math.hypot(a[0] + dx * t - px, a[1] + dy * t - py); if (d < bd) { bd = d; best = h; } } })); return best;
}
export { dist };
