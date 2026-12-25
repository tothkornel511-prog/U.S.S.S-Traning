/* Terep, úthálózat, útvonaltervezés. Minden koordináta játékbeli méter. */
import { CAL, HELY } from "./const.js?v=107";

const base = new URL("../../assets/maps/", import.meta.url);
let T = null, R = null, loading = null;
export const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const lineLength = (p, closed) => { let h = 0; for (let i = 0; i < p.length - (closed ? 0 : 1); i++) h += dist(p[i], p[(i + 1) % p.length]); return h; };
export const fmtDist = (m) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1).replace(".", ",")} km`);
export const fmtTime = (s) => ((s = Math.round(s)), 0) || (s < 60 ? `${Math.round(s)} mp` : `${Math.floor(s / 60)} perc${Math.round(s % 60) ? ` ${Math.round(s % 60)} mp` : ""}`);
export const toUV = (x, y) => [(CAL.x0 + x * CAL.kx) / CAL.w, (CAL.y0 - y * CAL.ky) / CAL.h];
export const fromPct = (px, py) => [((px / 100) * CAL.w - CAL.x0) / CAL.kx, (CAL.y0 - (py / 100) * CAL.h) / CAL.ky];
export const inMap = (p) => { const [u, v] = toUV(p[0], p[1]); return u >= 0 && u <= 1 && v >= 0 && v <= 1; };

export function loadGeo() {
  return (loading ||= Promise.all(["terrain.json", "roads.json"].map((f) => fetch(new URL(f, base)).then((r) => { if (!r.ok) throw new Error(f); return r.json(); }))).then(([t, r]) => {
    const raw = atob(t.z), n = t.nx * t.ny, z = new Float32Array(n);
    for (let i = 0; i < n; i++) z[i] = (raw.charCodeAt(i * 2) | (raw.charCodeAt(i * 2 + 1) << 8)) / 10;
    T = { ...t, z };
    const nodes = []; for (let i = 0; i < r.n.length; i += 2) nodes.push([r.n[i], r.n[i + 1]]);
    const edges = r.e.map((e) => { const p = [nodes[e[0]]]; for (let i = 3; i < e.length; i += 2) p.push([e[i], e[i + 1]]); p.push(nodes[e[1]]); return { a: e[0], b: e[1], c: e[2], p, l: lineLength(p) }; });
    const adj = nodes.map(() => []); edges.forEach((e, i) => { adj[e.a].push(i); if (e.b !== e.a) adj[e.b].push(i); });
    // Csak az összefüggő főhálózat számít: az elszigetelt útdarabokról sehová nem vezetne út.
    const comp = new Int32Array(nodes.length).fill(-1), size = []; nodes.forEach((_, i) => { if (comp[i] >= 0) return; const st = [i]; comp[i] = size.length; let n = 0; while (st.length) { const v = st.pop(); n++; adj[v].forEach((k) => { const e = edges[k], w = e.a === v ? e.b : e.a; if (comp[w] < 0) { comp[w] = size.length; st.push(w); } }); } size.push(n); });
    const main = size.indexOf(Math.max(...size)); edges.forEach((e) => { e.off = comp[e.a] !== main; });
    R = { nodes, edges, adj };
  }).catch((e) => { loading = null; throw e; }));
}
/* Háztestek: [magasság, alaprajz (0 szögletes, 1 kör), szín, x, y, dx, dy, ...] fél méteres egységben; fák: x, y párok. */
let houses = null;
export const loadHouses = () => (houses ||= fetch(new URL("epuletek.json?v=107", base)).then((r) => { if (!r.ok) throw new Error("epuletek"); return r.json(); }).then((d) => ({
  list: d.b.map((o) => { const p = [[o[3] / 2, o[4] / 2]]; for (let i = 5; i < o.length; i += 2) p.push([p.at(-1)[0] + o[i] / 2, p.at(-1)[1] + o[i + 1] / 2]); return { h: o[0], c: [(o[2] >> 8) * 17, ((o[2] >> 4) & 15) * 17, (o[2] & 15) * 17], p }; }),
  trees: new Int16Array(Uint8Array.from(atob(d.t), (c) => c.charCodeAt(0)).buffer),
})).catch((e) => { houses = null; throw e; }));
/* Sokszög háromszögekre bontása: a csúcsok sorszámai. */
export function ears(p) {
  const x = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]), out = [], v = p.map((_, i) => i); if (p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0) v.reverse();
  let g = 0; while (v.length > 3 && g++ < 400) { let ok = false; for (let i = 0; i < v.length; i++) { const a = v[(i + v.length - 1) % v.length], b = v[i], c = v[(i + 1) % v.length]; if (x(p[a], p[b], p[c]) <= 0 || v.some((k) => k !== a && k !== b && k !== c && x(p[a], p[b], p[k]) >= 0 && x(p[b], p[c], p[k]) >= 0 && x(p[c], p[a], p[k]) >= 0)) continue; out.push(a, b, c); v.splice(i, 1); ok = true; break; } if (!ok) v.splice(0, 1); }
  if (v.length === 3) out.push(...v); return out;
}
export const terrain = () => T;
export const roads = () => R;

export function heightAt(x, y) {
  if (!T) return 0;
  const u = ((x - T.x0) / (T.x1 - T.x0)) * T.nx - .5, v = ((T.y1 - y) / (T.y1 - T.y0)) * T.ny - .5;
  const i = Math.max(0, Math.min(T.nx - 2, Math.floor(u))), j = Math.max(0, Math.min(T.ny - 2, Math.floor(v)));
  const a = Math.max(0, Math.min(1, u - i)), b = Math.max(0, Math.min(1, v - j)), z = T.z, k = j * T.nx + i;
  return (z[k] * (1 - a) + z[k + 1] * a) * (1 - b) + (z[k + T.nx] * (1 - a) + z[k + T.nx + 1] * a) * b;
}

/* ---- Útvonal valódi utakon ---- */
const SPEED = [32, 20, 13];           // m/s: gyorsforgalmi, főút, mellékút
function snap(q) {
  let best = null, bd = Infinity;
  R.edges.forEach((e, ei) => {
    if (e.off) return;
    let run = 0;
    for (let i = 0; i < e.p.length - 1; i++) {
      const [x, y] = e.p[i], [u, v] = e.p[i + 1], dx = u - x, dy = v - y, l2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((q[0] - x) * dx + (q[1] - y) * dy) / l2)), p = [x + dx * t, y + dy * t], d = dist(p, q), l = Math.sqrt(l2);
      if (d < bd) { bd = d; best = { ei, i, p, at: run + l * t, d }; }
      run += l;
    }
  });
  return best;
}
const slice = (e, s, toB) => (toB ? [s.p, ...e.p.slice(s.i + 1)] : [s.p, ...e.p.slice(0, s.i + 1).reverse()]);
export function inside(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) if ((poly[i][1] > p[1]) !== (poly[j][1] > p[1]) && p[0] < ((poly[j][0] - poly[i][0]) * (p[1] - poly[i][1])) / (poly[j][1] - poly[i][1]) + poly[i][0]) c = !c; return c; }

/* opts.avoid: kerülendő [{pts}|{c:[x,y],r}] · opts.used: már használt élek (tartalék útvonalhoz) */
export function route(from, to, opts = {}) {
  if (!R) return null;
  const A = snap(from), B = snap(to), used = opts.used || new Set(), bad = new Map();
  const blocked = (i) => {
    if (!opts.avoid || !opts.avoid.length) return false;
    if (!bad.has(i)) { const e = R.edges[i], n = Math.max(2, Math.ceil(e.l / 40)); let hit = false; for (let k = 0; k <= n && !hit; k++) { const q = along(e.p, (e.l * k) / n); hit = opts.avoid.some((z) => (z.pts ? inside(q, z.pts) : dist(q, z.c) < z.r)); } bad.set(i, hit); }
    return bad.get(i);
  };
  const cost = (i, l) => (l / SPEED[R.edges[i].c]) * (used.has(i) ? 4 : 1) * (blocked(i) ? 60 : 1);
  const n = R.nodes.length, D = new Float64Array(n).fill(Infinity), via = new Int32Array(n).fill(-1), prev = new Int32Array(n).fill(-1);
  const heap = [], push = (d, i) => { heap.push([d, i]); let c = heap.length - 1; while (c) { const p = (c - 1) >> 1; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; c = p; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let p = 0; for (;;) { let c = 2 * p + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[p][0] <= heap[c][0]) break; [heap[p], heap[c]] = [heap[c], heap[p]]; p = c; } } return t; };
  const ea = R.edges[A.ei], eb = R.edges[B.ei];
  let direct = null;
  if (A.ei === B.ei) { const fw = B.at >= A.at; direct = { c: cost(A.ei, Math.abs(B.at - A.at)), p: fw ? [A.p, ...ea.p.slice(A.i + 1, B.i + 1), B.p] : [A.p, ...ea.p.slice(B.i + 1, A.i + 1).reverse(), B.p] }; }
  const start = (i, d) => { if (d < D[i]) { D[i] = d; push(d, i); } };
  start(ea.a, cost(A.ei, A.at)); start(ea.b, cost(A.ei, ea.l - A.at));
  let end = -1, best = direct ? direct.c : Infinity;
  while (heap.length) {
    const [d, i] = pop();
    if (d > D[i]) continue;
    if (d >= best) break;
    if (i === eb.a || i === eb.b) { const t = d + cost(B.ei, i === eb.a ? B.at : eb.l - B.at); if (t < best) { best = t; end = i; } }
    for (const k of R.adj[i]) { const e = R.edges[k], j = e.a === i ? e.b : e.a, t = d + cost(k, e.l); if (t < D[j]) { D[j] = t; prev[j] = i; via[j] = k; push(t, j); } }
  }
  let pts, set = new Set([A.ei, B.ei]);
  if (end < 0) { if (!direct) return null; pts = direct.p; } else {
    const parts = []; let i = end;
    while (prev[i] >= 0) { const e = R.edges[via[i]]; set.add(via[i]); parts.unshift(e.a === prev[i] ? e.p : [...e.p].reverse()); i = prev[i]; }
    const tail = (end === eb.a ? [...eb.p.slice(0, B.i + 1), B.p] : [...eb.p.slice(B.i + 1).reverse(), B.p]);
    pts = [...slice(ea, A, i === ea.b && !(ea.a === ea.b && A.at < ea.l / 2)), ...parts.flat(), ...tail];
  }
  if (dist(from, pts[0]) > 6) pts.unshift(from);
  if (dist(to, pts[pts.length - 1]) > 6) pts.push(to);
  pts = pts.filter((p, i) => !i || dist(p, pts[i - 1]) > 2).map((p) => [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]);
  const len = lineLength(pts);
  return { pts, len, edges: set, crosses: [...set].some(blocked), time: [...set].length ? len / 17 : 0 };
}
/* Fő + tartalék: a második lehetőleg más utakat használ. */
/* Útvonal több kötelező ponton át. */
export function through(way) { const out = []; for (let i = 1; i < way.length; i++) { const r = route(way[i - 1], way[i]), s = r ? r.pts : [way[i - 1], way[i]]; out.push(...(out.length ? s.slice(1) : s)); } return out; }
/* A vonal mentén mért távolság a ponthoz legközelebbi helyig. */
export function placeOn(pts, q) { let best = Infinity, at = 0, run = 0; for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i], l = dist(a, b) || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (l * l))), d = dist([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], q); if (d < best) { best = d; at = run + l * t; } run += l; } return at; }
/* „441.1, -982.5”, „X 441 Y -982” vagy a játékból másolt vector3(...) → [x, y] */
export function readXY(t) { const n = String(t).replace(/vec(tor)?[234]/gi, "").match(/-?\d+(?:\.\d+)?/g); if (!n || n.length < 2) return null; const p = [+(+n[0]).toFixed(1), +(+n[1]).toFixed(1)]; return inMap(p) ? p : null; }
export function twoRoutes(a, b, opts = {}) {
  const one = route(a, b, opts); if (!one) return [];
  const two = route(a, b, { ...opts, used: one.edges });
  let common = 0; if (two) two.edges.forEach((i) => { if (one.edges.has(i)) common += R.edges[i].l; });
  return two ? [one, { ...two, common: Math.min(1, common / two.len) }] : [one];
}
export function along(p, d) {
  if (d < 0) d = 0;
  for (let i = 0; i < p.length - 1; i++) { const h = dist(p[i], p[i + 1]); if (d <= h || i === p.length - 2) { const f = h ? Math.min(1, d / h) : 0; return [p[i][0] + (p[i + 1][0] - p[i][0]) * f, p[i][1] + (p[i + 1][1] - p[i][1]) * f, Math.atan2(p[i + 1][1] - p[i][1], p[i + 1][0] - p[i][0])]; } d -= h; }
  return [...p[0], 0];
}
export const circle = (c, r, n = 40) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((i / n) * 2 * Math.PI), c[1] + r * Math.sin((i / n) * 2 * Math.PI)]);

const plain = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
export { plain };
/* Köznyelvi nevek: szó eleji egyezés, ékezet nélkül. A "gen" csak akkor számít, ha nincs mellette pontosabb helynév. */
export const ALIAS = [["onkormanyzat", "Városháza"], ["kormanyzat", "Városháza"], ["kormanyepulet", "Városháza"], ["varoshaz", "Városháza"], ["feher haz", "Városháza"], ["city hall", "Városháza"], ["ems", "Pillbox Hill kórház", 1], ["mento", "Pillbox Hill kórház", 1], ["korhaz", "Pillbox Hill kórház", 1], ["pillbox", "Pillbox Hill kórház"], ["repter", "Los Santos repülőtér", 1], ["repulot", "Los Santos repülőtér", 1], ["lspd", "Mission Row rendőrség"], ["mission row", "Mission Row rendőrség"], ["rendorseg", "Mission Row rendőrség", 1], ["kapitanysag", "Mission Row rendőrség", 1], ["borton", "Bolingbroke börtön"], ["bolingbroke", "Bolingbroke börtön"], ["kikoto", "Kikötő"], ["dokk", "Kikötő"], ["kaszino", "Kaszinó"], ["casino", "Kaszinó"], ["paleto", "Paleto Bay rendőrség"], ["sandy", "Sandy Shores rendőrség"], ["sheriff", "Sandy Shores rendőrség", 1], ["seriff", "Sandy Shores rendőrség", 1], ["zancudo", "Fort Zancudo"], ["katonai bazis", "Fort Zancudo"], ["grapeseed", "Grapeseed"], ["chiliad", "Chiliad-hegy"], ["golf", "Golfklub"], ["egyetem", "Egyetem (ULSA)"], ["molo", "Del Perro móló"], ["bank", "Pacific Standard Bank", 1], ["fib", "FIB-épület"], ["mirror park", "Mirror Park"], ["humane", "Humane Labs"], ["davis", "Davis rendőrség"], ["vespucci", "Vespucci rendőrség"], ["legion", "Legion Square"], ["arena", "Maze Bank Arena"], ["stadion", "Maze Bank Arena"], ["vinewood", "Vinewood Bowl", 1], ["csillagvizsgal", "Csillagvizsgáló"], ["kortz", "Kortz Center"], ["muzeum", "Kortz Center"]];
/* Helynév → koordináta; a ragozott alakot is megtalálja ("a kórházból", "városházáig"). */
export function findPlace(text, extra = []) {
  const q = plain(text), xy = String(text).match(/(-?\d{1,5}(?:[.]\d+)?)\s*[,; ]\s*(-?\d{1,5}(?:[.]\d+)?)/);
  if (xy) { const p = [+xy[1], +xy[2]]; if (inMap(p) && Math.abs(p[0]) + Math.abs(p[1]) > 60) return { name: `${nearestPlace(p).name} közelében`, p }; }
  let best = null, score = 0;
  [...extra.map((l) => [l.name, l.p[0], l.p[1], 1.2]), ...HELY.map((h) => [h[0], h[1], h[2], 1])].forEach(([name, x, y, w]) => {
    const words = plain(name).split(" ").filter((t) => t.length > 2); if (!words.length) return;
    let hit = 0; words.forEach((t) => { const stem = t.length > 5 ? t.slice(0, Math.max(5, t.length - 2)) : t; if (q.includes(stem)) hit += t.length; });
    const s = hit ? w * (hit / words.join("").length + hit / 40 + (q.includes(plain(name)) ? 1 : 0)) : 0;
    if (s > score) { score = s; best = { name, p: [x, y] }; }
  });
  if (score > .42) return best;
  const a = ALIAS.filter(([k]) => ` ${q}`.includes(` ${k}`)).sort((x, y) => (x[2] || 0) - (y[2] || 0) || y[0].length - x[0].length)[0], h = a && HELY.find((x) => x[0] === a[1]);
  return h ? { name: h[0], p: [h[1], h[2]] } : null;
}
export const nearestPlace = (p) => HELY.map((h) => ({ name: h[0], d: dist(p, [h[1], h[2]]) })).sort((a, b) => a.d - b.d)[0];
export const hospitals = () => HELY.filter((h) => /kórház/i.test(h[0])).map((h) => ({ name: h[0], p: [h[1], h[2]] }));
export const nearestHospital = (p) => hospitals().sort((a, b) => dist(p, a.p) - dist(p, b.p))[0];
