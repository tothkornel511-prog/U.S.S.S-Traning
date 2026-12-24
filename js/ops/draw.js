/* Egy művelet kirajzolása a taktikai térképre. */
import { JEL, UTV, AUTO } from "./const.js?v=106";
import { along, lineLength, circle, dist, fmtDist } from "./geo.js?v=106";
import { UNIT, units, orders, mainRoute } from "./model.js?v=106";

const ICONS = new Map(), icon = (t) => { if (!ICONS.has(t)) ICONS.set(t, new Path2D((JEL[t] || JEL.poszt)[1])); return ICONS.get(t); };
const MAN = new Path2D("M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c0-4.500 3.600-7 8-7s8 2.500 8 7");

export function drawPlan(map, p, { sel, picked, conv, showUnits = true, labels = true, t = 0 } = {}) {
  const x = map.ctx, ord = { zona: 0, kor: 0, ut: 1, nyil: 2, szov: 3, jel: 4 }, hits = [], far = map.scale() > 9;
  [...p.draw].sort((a, b) => (ord[a.k] ?? 9) - (ord[b.k] ?? 9)).forEach((r) => {
    const on = sel === r.id, c = r.c || "#d2ae52";
    if (r.k === "ut" || r.k === "nyil") {
      const s = map.path(r.pts), main = r.id === p.convoy.route;
      map.stroke(s, "rgba(3,5,9,.72)", on ? 11 : main ? 9 : 6.5); map.stroke(s, c, on ? 6 : main ? 4.6 : 3, r.t === "tart" ? [11, 8] : null);
      if (main && map.anim) map.stroke(s, "rgba(255,255,255,.75)", 1.6, [4, 30], -t / 22);
      const e = s[s.length - 1]; if (e) { const b = e[e.length - 1], a = e[Math.max(0, e.length - 3)], w = Math.atan2(b[1] - a[1], b[0] - a[0]); x.save(); x.translate(b[0], b[1]); x.rotate(w); x.fillStyle = c; x.beginPath(); x.moveTo(10, 0); x.lineTo(-8, 7.5); x.lineTo(-4, 0); x.lineTo(-8, -7.5); x.fill(); x.restore(); }
      if (labels && (on || r.k === "nyil" || !far)) { const m = along(r.pts, lineLength(r.pts) / 2), q = map.at(m[0], m[1]); if (q && (r.n || on)) map.label(q[0], q[1] + 9, r.k === "ut" ? `${UTV[r.t]?.[0] || r.n} · ${fmtDist(lineLength(r.pts))}` : r.n, c, 11); }
      hits.push({ r, line: s });
    } else if (r.k === "zona" || r.k === "kor") {
      const pts = r.k === "kor" ? circle(r.pts[0], r.r || 50) : r.pts; map.volume(pts, c, r.h || 45, on ? .3 : .16);
      const m = r.k === "kor" ? [r.pts[0][0], r.pts[0][1] - (r.r || 50)] : [r.pts.reduce((a, b) => a + b[0], 0) / r.pts.length, r.pts.reduce((a, b) => a + b[1], 0) / r.pts.length], q = map.at(m[0], m[1]);
      if (q && labels && (r.n || on) && (!far || on)) map.label(q[0], q[1] + 4, r.k === "kor" ? `${r.n || "Kör"} · ${Math.round(r.r)} m` : r.n, c, 11); if (q) hits.push({ r, at: q });
    } else if (r.k === "szov") { const q = map.at(...r.pts[0]); if (q) { map.label(q[0], q[1] - 10, r.n || "Felirat", c, 13); hits.push({ r, at: q }); } }
    else { const q = map.pin(r.pts[0], icon(r.t), c, { text: labels && (!far || on) ? r.n || JEL[r.t]?.[0] : "", sel: on, size: far ? 11 : 15 }); if (q) hits.push({ r, at: q }); }
  });
  if (conv && conv.t > 0) convoy(map, p, conv.t);
  if (showUnits && p.status !== "TERV") {
    const U = units(p.id), O = orders(p.id);
    O.filter((o) => o.x != null && (o.ack === "KIADVA" || o.ack === "VETTE")).forEach((o) => { const u = U.find((k) => k.id === o.to); if (!u) return; map.stroke(map.path([[u.x, u.y], [o.x, o.y]]), o.ack === "VETTE" ? "#4da3ff" : "#e0b04a", 2, [6, 6], -t / 40); const q = map.at(o.x, o.y); if (q) { x.strokeStyle = "#e0b04a"; x.lineWidth = 2; x.beginPath(); x.arc(q[0], q[1], 7, 0, 7); x.moveTo(q[0] - 11, q[1]); x.lineTo(q[0] + 11, q[1]); x.moveTo(q[0], q[1] - 11); x.lineTo(q[0], q[1] + 11); x.stroke(); } });
    U.forEach((u) => { const c = UNIT[u.st][1], s = picked?.has(u.id); if (u.st === "LE" || s) { const g = map.at(u.x, u.y); if (g) { const k = (t / 1000) % 1; x.globalAlpha = 1 - k; x.strokeStyle = c; x.lineWidth = 3; x.beginPath(); x.arc(g[0], g[1], 14 + k * 26, 0, 7); x.stroke(); x.globalAlpha = 1; } } const q = map.pin([u.x, u.y], MAN, c, { text: labels && (!far || s || u.st === "LE") ? u.name.split(" – ")[0] : "", sel: s, size: far ? 9 : 13, up: 22 }); if (q) hits.push({ u, at: q }); });
  }
  return hits;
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
