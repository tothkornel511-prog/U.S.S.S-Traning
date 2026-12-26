/* MŰVELETTERVEZŐ – teljes képernyős tervezőtérkép.
   Bal oldalt a műveletek és a rétegek, középen a műholdas, 3D-s térkép, jobbra a nyitott művelet kezelője
   (ugyanaz a nézet, mint a Műveleti központban, külön címmel, így a kettő egymástól függetlenül nyitva lehet). */
import { deleteLocation, getLocations, upsertLocation, getDistricts, upsertDistrict, deleteDistrict } from "../store.js?v=112";
import { hasRole, hasSection, actorLabel } from "../auth.js?v=112";
import { esc, toast, openModal, closeModal } from "../utils.js?v=112";
import { navigate } from "../router.js?v=112";
import { TacMap } from "../ops/map3d.js?v=112";
import { JEL } from "../ops/const.js?v=112";
import { fromPct, toUV, loadGeo, readXY, nearestPlace, fmtDist } from "../ops/geo.js?v=112";
import * as M from "../ops/model.js?v=112";
import { ask, delPlan, renderCommand, wizard, stop, redraw } from "./command.js?v=112";
import { known, movePlace, dropPlace, resetPlaces, deleteHq, hqs, saveHq, alapHq, hqIcon, nev, szin, EPULET } from "../ops/hq.js?v=112";
import { addImage, pickFile } from "./kepterv.js?v=112";
import { hqForm } from "./hqform.js?v=112";
import { openLocationForm } from "./locations.js?v=112";

const MAP = "los-santos", LAY = [["szek", "Állami szervek székhelyei"], ["ism", "Ismert helyek"], ["hely", "Védett helyszínek"], ["korzet", "Körzetek"], ["terv", "Többi művelet"]];
let moving = false, on = { szek: true, ism: true, hely: true, korzet: true, terv: true }, rail = null, V = null;
try { on = { ...on, ...JSON.parse(localStorage.getItem("usss_map_layers") || "{}") }; } catch { /* alapbeállítás */ }
const sites = () => getLocations().filter((l) => (l.map || MAP) === MAP && Number.isFinite(l.x)).map((l) => ({ ...l, p: fromPct(l.x, l.y) }));
const districts = () => getDistricts().filter((d) => (d.map || MAP) === MAP).map((d) => ({ ...d, p: fromPct(d.x, d.y) }));
const xy = (p) => `${Math.round(p[0])}, ${Math.round(p[1])}`;
const COLOR = { ELO: "#4ec98a", SZUNET: "#e0b04a", TERV: "#4da3ff" };

/* A rétegek kirajzolása; a nyitott műveletet nem ismétli meg. */
function layers(skip) {
  return (m, x) => {
    const hits = [];
    if (on.terv && canOps()) M.plans().filter((p) => p.id !== skip && p.status !== "LEZART").forEach((p) => { const r = M.mainRoute(p), s = p.draw.find((d) => d.k === "jel" && (d.t === "helyszin" || d.t === "veszely"))?.pts[0] || r?.pts.at(-1), c = COLOR[p.status]; if (r) m.stroke(m.path(r.pts), c, skip ? 2 : 4, skip ? [6, 6] : undefined); if (s && !skip) { const a = m.pin(s, JEL.helyszin[1], c, { text: p.name }); if (a) hits.push({ a, plan: p.id }); } });
    if (on.hely) sites().forEach((l) => { const a = m.pin(l.p, JEL.poszt[1], "#d2ae52", { size: 11, text: l.name, up: 18, sel: V?.sel?.id === l.id }); if (a) hits.push({ a, site: l }); });
    if (on.szek) hqs().forEach((h) => { const q = V?.moved?.id === h.id ? V.moved.p : h.p, a = m.pin(q, hqIcon(h.fajta), szin(h), { size: h.fajta === "hq" ? 15 : 11, text: h.fajta === "hq" || m.scale() < 5 ? h.name : "", sel: V?.sel?.id === h.id }); if (a) hits.push({ a, hq: h }); });
    if (on.ism && !skip && (m.scale() < 9 || moving)) known().forEach((h) => { const a = m.pin(h.p, "M12 21s-7-6.200-7-11a7 7 0 0 1 14 0c0 4.800-7 11-7 11z", "#8fa0b8", { size: 9, text: h.name, up: 14, sel: V?.sel?.be && V.sel.name === h.name }); if (a) hits.push({ a, be: h }); });
    if (on.korzet) districts().forEach((d) => { const s = m.at(d.p[0], d.p[1]); if (s) { m.label(s[0], s[1], d.name, "#b9c4d6", 11); hits.push({ a: [s[0], s[1] + 9], dist: d }); } });
    if (V) V.hits = hits;
  };
}
const canOps = () => hasSection("command") || hasSection("sso");

export function renderMapPage(box, { id } = {}) {
  stop(); if (V) { V.map.destroy(); V = null; }
  const pid = canOps() && id && M.getPlan(id) ? id : null, wide = innerWidth > 1500 || document.body.classList.contains("solo");
  rail = innerWidth > 900 && (wide || !pid);
  box.innerHTML = `<div class="pl ${rail ? "" : "pl-min"}" id="pl"><aside class="pl-rail" id="pl-rail"></aside><button class="pl-tog" id="pl-tog" aria-label="Műveletek és rétegek">${rail ? "‹" : "›"}</button><div class="pl-main" id="pl-main"></div></div>`;
  const root = box.firstElementChild, main = document.getElementById("pl-main");
  document.getElementById("pl-tog").onclick = (e) => { rail = !rail; root.classList.toggle("pl-min", !rail); e.currentTarget.textContent = rail ? "‹" : "›"; };
  const sig = () => JSON.stringify([M.plans().map((p) => [p.id, p.name, p.status, p.date, p.time]), getLocations(), getDistricts(), hqs(), known()]);
  let was = sig(); drawRail(pid);
  const iv = setInterval(() => { if (!document.contains(root)) { clearInterval(iv); return; } const n = sig(); if (n !== was) { was = n; drawRail(pid); pid ? redraw() : V?.map.redraw(); } }, 700);
  if (pid) renderCommand(main, { id: pid }, { base: "/map", over: layers(pid) }); else overview(main, id);
  if (id?.startsWith("MV-") && !pid) toast("Ez a művelet nem található.", "warn");
}

function drawRail(pid) {
  const el = document.getElementById("pl-rail"); if (!el) return; const edit = hasRole("TRAINING"), all = canOps() ? M.plans() : [];
  const row = (p) => `<div class="pl-opw">${edit ? `<button data-dp="${esc(p.id)}" aria-label="${esc(p.name)} törlése">×</button>` : ""}<a class="pl-op ${p.id === pid ? "on" : ""}" href="#/map/${esc(p.id)}"><i style="background:${COLOR[p.status] || "#6b7484"}"></i><span><b>${esc(p.name)}</b><small>${esc(M.STATUS[p.status])}, ${esc(p.date)} ${esc(p.time)}</small></span></a></div>`;
  const grp = (t, l) => (l.length ? `<h4>${t}</h4>${l.map(row).join("")}` : "");
  el.innerHTML = `${canOps() && edit ? `<button class="btn btn-gold btn-block" data-n="uj">Új művelet</button><div class="pl-two"><button class="btn btn-sm" data-n="ures">Üres terv</button><button class="btn btn-sm" data-n="sso">SSO-bevetés</button></div><button class="btn btn-block" data-n="kep">Tervezés saját képre</button>` : ""}
    ${canOps() ? grp("Élő", all.filter((p) => p.status === "ELO" || p.status === "SZUNET")) + grp("Tervek", all.filter((p) => p.status === "TERV")) + grp("Lezárt", all.filter((p) => p.status === "LEZART").slice(0, 12)) || `<p class="pl-none">Még nincs művelet. Kattints a térképre, és onnan is indíthatsz egyet.</p>` : `<p class="pl-none">A műveletekhez nincs hozzáférésed, a helyszíneket látod.</p>`}
    <h4>Rétegek</h4>${LAY.map(([k, n]) => `<label class="pl-ly"><input type="checkbox" data-ly="${k}" ${on[k] ? "checked" : ""}>${n}</label>`).join("")}
    <h4>Állami szervek</h4>${szervek(edit)}
    <h4>Védett helyszínek</h4>${sites().map((l) => `<button class="pl-si" data-site="${esc(l.id)}">${esc(l.name)}</button>`).join("") || `<p class="pl-none">Nincs felvett helyszín.</p>`}
    ${districts().length ? `<h4>Körzetek</h4>${districts().map((d) => `<div class="pl-di"><button class="pl-si" data-dist="${esc(d.id)}">${esc(d.name)}</button>${edit ? `<button data-dd="${esc(d.id)}" aria-label="${esc(d.name)} törlése">×</button>` : ""}</div>`).join("")}` : ""}`;
  el.onchange = (e) => { const k = e.target.dataset.ly; if (!k) return; on[k] = e.target.checked; localStorage.setItem("usss_map_layers", JSON.stringify(on)); pid ? redraw() : V?.map.redraw(); };
  el.onclick = async (e) => {
    const b = e.target.closest("button"), d = b?.dataset; if (!b) return;
    if (d.dp) return delPlan(d.dp, () => { if (d.dp === pid) navigate("/map"); else drawRail(pid); });
    if (d.vissza) return ask("Ismert helyek alaphelyzetbe", "Az áthelyezett és törölt ismert helyek visszakerülnek a játék eredeti helyére. A székhelyeket nem érinti.", () => { resetPlaces(); toast("Alaphelyzetben"); });
    if (d.n === "uj") wizard(); if (d.n === "sso") wizard("rajtautes"); if (d.n === "kep") return pickFile(async (f) => { const p = M.savePlan(M.blank((f.name || "").replace(/\.[a-z0-9]+$/i, "").slice(0, 60) || "Képes terv")); toast("A kép feldolgozása…"); const k = await addImage(p.id, f); if (!k) return M.deletePlan(p.id); sessionStorage.setItem("usss_kep_nyit", k); navigate(`/map/${p.id}`); }); if (d.n === "ures") navigate(`/map/${M.savePlan(M.blank()).id}`);
    if (d.alap) { const n = alapHq(); return toast(n ? `${n} ismert épület felvéve. Húzd vagy szerkeszd őket, ha nálatok máshol vannak.` : "Már mind fent van."); }
    if (d.ujhq) { toast("Kattints a térképen az épületre."); if (V) V.addHq = true; else (await import("./command.js?v=112")).pickPoint((w) => hqForm({ p: w }, () => redraw())); return; }
    if (d.hq) { const h = hqs().find((q) => q.id === d.hq); if (pid) (await import("./command.js?v=112")).flyTo(h.p, 500); else { V.map.fly({ x: h.p[0], y: h.p[1], d: 500 }); card({ ...h, hq: true }); } if (innerWidth <= 900) document.getElementById("pl-tog").click(); return; }
    if (d.dd) { deleteDistrict(d.dd, actorLabel()); toast("Körzet törölve"); }
    const t = d.site ? sites().find((l) => l.id === d.site) : d.dist ? districts().find((l) => l.id === d.dist) : null;
    if (t) { if (pid) { const C = await import("./command.js?v=112"); C.flyTo(t.p, 700, 0); } else { V.map.fly({ x: t.p[0], y: t.p[1], d: 700 }); card({ ...t, [d.site ? "site" : "dist"]: true }); } if (innerWidth <= 900) document.getElementById("pl-tog").click(); }
  };
}

function szervek(edit) {
  const l = hqs(), g = new Map(); l.forEach((h) => { const n = nev(h); g.set(n, [...(g.get(n) || []), h]); });
  return ([...g].sort((a, b) => a[0].localeCompare(b[0], "hu")).map(([n, k]) => `<details class="pl-sz" open><summary><i style="background:${szin(k[0])}"></i>${esc(n)}<span>${k.length}</span></summary>${k.sort((a, b) => (b.fajta === "hq") - (a.fajta === "hq")).map((h) => `<button class="pl-si" data-hq="${esc(h.id)}">${esc(h.name)}<small>${esc(EPULET[h.fajta] || "")}</small></button>`).join("")}</details>`).join("") || `<p class="pl-none">Még nincs felvett székhely.</p>`) + (edit ? `<div class="pl-two"><button class="btn btn-sm" data-ujhq="1">Új székhely</button><button class="btn btn-sm" data-alap="1">Ismert épületek</button></div><button class="btn btn-sm btn-block" data-vissza="1">Ismert helyek alaphelyzetbe</button>` : "");
}

/* Áttekintő nézet: minden művelet egy térképen, és bármely pontról indítható új. */
function overview(main, id) {
  main.innerHTML = `<div class="pl-map" id="pl-map"></div><div class="cc-view" id="pl-view"><button data-v="n" title="Észak felfelé">▲</button><button data-v="3d">3D</button><button data-v="hz" title="Házak ki vagy be, ha takarják az utcát">Házak</button><button data-v="mode">Műhold</button><button data-v="fit" title="Az egész térkép látszik">Teljes</button><button data-v="+">+</button><button data-v="-">−</button></div>${hasRole("TRAINING") ? `<button class="btn pl-mv ${moving ? "btn-gold" : ""}" id="pl-mv" aria-pressed="${moving}">${moving ? "Kész, pontok rögzítése" : "Pontok áthelyezése"}</button>` : ""}<div class="pl-tip">Kattints bárhová: műveletet tervezhetsz, vagy székhelyet vehetsz fel oda.</div><div class="pl-card" id="pl-card" hidden></div>`;
  const draw = layers(null), self = (V = { sel: null, hits: [], map: null });
  const map = (V.map = new TacMap(document.getElementById("pl-map"), {
    onDraw: (m, x) => { draw(m, x); if (self.sel && !self.sel.site) m.pin(self.sel.p, JEL.erk[1], "#fff", { size: 13, sel: true }); if (self.ghost) m.pin(self.ghost, JEL.erk[1], "#fff", { size: 13, sel: true }); }, bar: true,
    onClick: (w, s) => { const h = self.hits.map((k) => ({ ...k, d: Math.hypot(k.a[0] - s[0], k.a[1] - s[1]) })).filter((k) => k.d < 20).sort((a, b) => a.d - b.d)[0]; if (self.addHq) { self.addHq = false; return hqForm({ p: w }, (s) => s && card({ ...s, hq: true })); } if (h?.plan) return navigate(`/map/${h.plan}`); card(h?.be ? { ...h.be, be: true } : h?.hq ? { ...h.hq, hq: true } : h?.site ? { ...h.site, site: true } : h?.dist ? { ...h.dist, dist: true } : { p: w, name: nearestPlace(w).name }); },
    onMove: (k, w, s, e, moved) => {
      if (k === "down") { const h = moving && hasRole("TRAINING") && self.hits.map((q) => ({ ...q, d: Math.hypot(q.a[0] - s[0], q.a[1] - s[1]) })).filter((q) => q.d < 20 && (q.site || q.dist || q.hq || q.be)).sort((a, b) => a.d - b.d)[0]; self.grab = h || null; return !!h; }
      if (k === "drag" && self.grab) { self.ghost = w; map.redraw(); } if (k === "up") { const g = self.grab; self.grab = self.ghost = null; if (g && moved) card(put(g.be ? { ...g.be, be: true } : g.hq ? { ...g.hq, hq: true } : g.site ? { ...g.site, site: true } : { ...g.dist, dist: true }, w)); }
    },
  }));
  const mv = document.getElementById("pl-mv"), tip = main.querySelector(".pl-tip"), tipp = tip.textContent, mvs = () => { mv.classList.toggle("btn-gold", moving); mv.setAttribute("aria-pressed", moving); mv.textContent = moving ? "Kész, pontok rögzítése" : "Pontok áthelyezése"; tip.textContent = moving ? "Fogj meg bármilyen pontot, és húzd a helyére. Magától mentődik." : tipp; map.redraw(); }; if (mv) { mv.onclick = () => { moving = !moving; mvs(); }; if (moving) mvs(); }
  const pts = M.plans().filter((p) => canOps() && p.status !== "LEZART").flatMap((p) => M.mainRoute(p)?.pts || []); map.fit(pts, pts.length ? 1.5 : 1.1, true);
  document.getElementById("pl-view").onclick = (e) => { const v = e.target.closest("[data-v]")?.dataset.v; if (v === "n") map.fly({ b: 0 }); if (v === "3d") map.fly({ p: map.cam.p > .2 ? 0 : .95 }); if (v === "hz") { map.built = map.built === false; e.target.style.opacity = map.built === false ? .45 : 1; map.redraw(); } if (v === "mode") { map.mode = (map.mode + 1) % 3; e.target.textContent = ["Műhold", "Éjszaka", "Taktikai"][map.mode]; map.redraw(); } if (v === "fit") map.fit(pts, pts.length ? 1.5 : 1.1); if (v === "+") map.fly({ d: map.cam.d * .6 }, 250); if (v === "-") map.fly({ d: map.cam.d / .6 }, 250); };
  const iv = setInterval(() => { if (document.contains(main) && V === self) return; clearInterval(iv); if (V === self) { map.destroy(); V = null; } }, 600);
  if (id?.startsWith("hely-")) { const l = sites().find((q) => q.id === id.slice(5)); if (l) { map.fly({ x: l.p[0], y: l.p[1], d: 700 }); card({ ...l, site: true }); } }
  loadGeo().then(() => V === self && map.redraw());
}
/* Helyszín vagy körzet új helyre; a helyszín bejáratai vele mozdulnak. */
function put(t, w) {
  if (t.be) { movePlace(t.name, w); toast(`${t.name}: új pozíció mentve`); return { ...t, p: w, elozo: t.p }; }
  if (t.hq) { const { hq, elozo, ...o } = t, s = saveHq({ ...o, p: w }); toast(`${s.name}: új pozíció mentve`); return { ...s, hq: true, elozo: t.p }; }
  const { p, site, dist, elozo, ...o } = t, [u, v] = toUV(w[0], w[1]), x = +(u * 100).toFixed(3), y = +(v * 100).toFixed(3);
  if (site) upsertLocation({ ...o, x, y, entrances: (o.entrances || []).map((e) => (e.x === undefined ? e : { ...e, x: +(e.x + x - o.x).toFixed(3), y: +(e.y + y - o.y).toFixed(3) })) }, actorLabel()); else upsertDistrict({ ...o, x, y }, actorLabel());
  toast(`${o.name}: új pozíció mentve`); return { ...(site ? sites() : districts()).find((l) => l.id === o.id), site, dist, elozo: p };
}
function card(t) {
  const el = document.getElementById("pl-card"); if (!el || !V) return; V.sel = t; V.map.redraw(); const edit = hasRole("TRAINING"), ops = canOps() && edit, near = nearestPlace(t.p), name = t.site || t.hq || t.be ? t.name : xy(t.p), own = t.site || t.dist || t.hq || t.be;
  el.hidden = false; el.innerHTML = `<button class="pl-x" data-c="x" aria-label="Bezárás">×</button><b>${esc(own ? t.name : `${near.name} közelében`)}</b><small>${t.be ? "Ismert hely" : t.hq ? esc([nev(t), EPULET[t.fajta], t.radio && `${t.radio}. csatorna`, t.kapcsolat].filter(Boolean).join(" · ")) : t.site ? "Védett helyszín" : t.dist ? "Körzet" : `${fmtDist(near.d)} távolságra`}</small>${t.hq && t.note ? `<p class="pl-none">${esc(t.note)}</p>` : ""}<label class="pl-xy">X, Y<input id="pl-xy" value="${t.p[0].toFixed(1)}, ${t.p[1].toFixed(1)}" ${own && !edit ? "disabled" : ""} spellcheck="false"></label>
    ${ops ? `<div class="pl-acts"><button class="btn btn-gold btn-sm" data-c="ide">Művelet ide</button><button class="btn btn-sm" data-c="innen">Konvoj innen</button><button class="btn btn-sm" data-c="sso">SSO-célpont</button></div>` : ""}
    <div class="pl-acts">${t.site ? `<button class="btn btn-sm" data-c="lap">Helyszín adatlapja</button>` : t.be && edit ? `<button class="btn btn-sm" data-c="hqva">Székhellyé alakítás</button>` : t.hq ? (edit ? `<button class="btn btn-sm" data-c="szerk">Szerkesztés</button>` : "") : edit && !own ? `<button class="btn btn-sm" data-c="szek">Állami székhely ide</button><button class="btn btn-sm" data-c="hely">Védett helyszín felvétele</button><button class="btn btn-sm" data-c="korzet">Körzet felvétele</button>` : ""}${own && edit && t.elozo ? `<button class="btn btn-sm" data-c="elozo">Vissza az előző helyére</button>` : ""}${own && edit ? `<button class="btn btn-danger btn-sm" data-c="torol">Törlés</button>` : ""}</div>`;
  document.getElementById("pl-xy").onchange = (e) => { const w = readXY(e.target.value); if (!w) return toast("Ezt nem tudom koordinátaként olvasni. Példa: 441.1, -982.5", "warn"); card(own ? put(t, w) : { p: w }); V.map.fly({ x: w[0], y: w[1] }); };
  el.onclick = (e) => {
    const c = e.target.closest("[data-c]")?.dataset.c; if (!c) return; const [u, v] = toUV(t.p[0], t.p[1]);
    if (c === "x") { el.hidden = true; V.sel = null; V.map.redraw(); } if (c === "ide") wizard(null, { to: name }); if (c === "innen") wizard(null, { from: name, to: "Városháza" }); if (c === "sso") wizard("rajtautes", { to: name }); if (c === "lap") navigate(`/locations/${t.id}`);
    if (c === "elozo") { const { elozo, ...o } = t; card({ ...put(o, elozo), elozo: null }); }
    if (c === "torol") ask(`${t.name} törlése`, t.site ? "A védett helyszín az adatlapjával együtt mindenkinél törlődik. Nem visszavonható." : "Lekerül a térképről, mindenkinél.", () => { if (t.hq) deleteHq(t.id); else if (t.be) dropPlace(t.name); else if (t.site) deleteLocation(t.id, actorLabel()); else deleteDistrict(t.id, actorLabel()); toast(`Törölve: ${t.name}`); el.hidden = true; V.sel = null; V.map.redraw(); });
    if (c === "hqva") hqForm({ p: t.p, name: t.name, regi: t.name, szerv: /kórház/i.test(t.name) ? "ems" : /rendőrség/i.test(t.name) ? "pd" : /Zancudo/.test(t.name) ? "hadsereg" : /börtön/.test(t.name) ? "borton" : /FIB/.test(t.name) ? "fib" : "egyeb", fajta: /kórház/i.test(t.name) ? "korhaz" : "hq" }, (s) => s && card({ ...s, hq: true }));
    if (c === "szek") hqForm({ p: t.p }, (s) => s && card({ ...s, hq: true })); if (c === "szerk") { const { hq, elozo, ...o } = t; hqForm(o, (s) => { if (s) card({ ...s, hq: true }); else { el.hidden = true; V.sel = null; V.map.redraw(); } }); }
    if (c === "hely") openLocationForm(null, { map: MAP, x: u * 100, y: v * 100 });
    if (c === "korzet") { openModal(`<div class="modal-head"><h3>Új körzet</h3><button class="modal-close" data-close-modal>×</button></div><form id="df"><div class="field"><label>Körzet neve</label><input required id="df-name" maxlength="60" autofocus></div><div class="flex justify-between mt-2"><button type="button" class="btn" data-close-modal>Mégse</button><button class="btn btn-gold">Mentés</button></div></form>`); document.getElementById("df").onsubmit = (ev) => { ev.preventDefault(); const n = document.getElementById("df-name").value.trim(); if (!n) return; upsertDistrict({ map: MAP, name: n, x: u * 100, y: v * 100 }, actorLabel()); closeModal(); toast("Körzet hozzáadva"); }; }
  };
}
