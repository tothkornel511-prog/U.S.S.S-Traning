/* MŰVELETI KÖZPONT – tervezés, élő vezetés, kivetítő. */
import { esc, toast, openModal, closeModal, applyBranding } from "../utils.js?v=113";
import { hasRole, currentSession, actorLabel } from "../auth.js?v=113";
import { getPersonnel, logAudit, newId } from "../store.js?v=113";
import { onLive } from "../live.js?v=113";
import { navigate, currentPath, openWindow, solo } from "../router.js?v=113";
import { TacMap } from "../ops/map3d.js?v=113";
import { drawPlan, drawGrid, hitTest } from "../ops/draw.js?v=113";
import { UTV, JEL, AUTO, KSAB, BEO, FEGY } from "../ops/const.js?v=113";
import { hely, MOD, variants, loadGeo, route, through, placeOn, readXY, lineLength, dist, fmtDist, fmtTime, nearestPlace, nearestHospital, szektor } from "../ops/geo.js?v=113";
import { addImage, dropImage, pickFile, kepPane, openBoard, boardOpen, closeBoard } from "./kepterv.js?v=113";
import { hqForm } from "./hqform.js?v=113";
import * as M from "../ops/model.js?v=113";

const TOOLS = [["pan", "Kijelölés"], ["cso", "Csoport"], ["ut", "Útvonal"], ["jel", "Jelölő"], ["hq", "Székhely"], ["zona", "Rajz"], ["mer", "Mérés"]], RAJZ = [["zona", "Terület"], ["kor", "Kör"], ["nyil", "Nyíl"], ["szov", "Felirat"]];
const HINT = { cso: "Húzz keretet a rajzok köré, vagy koppints rájuk egyesével. A kijelölteket együtt húzhatod arrébb.", hq: "Kattints az épületre: ott veheted fel a székhelyet.", ut: "Kattints az indulásra, aztán a célra. A kész vonalat bárhol megfoghatod, és áthúzhatod egy másik útra.", jel: "Kattints oda, ahová a jelölő kerül.", zona: "Kattintsd körbe a területet, aztán Kész.", kor: "Kattints a közepére, aztán a szélére.", nyil: "Kattints a kezdőpontra, aztán oda, ahová mutat.", szov: "Kattints oda, ahová a felirat kerül.", mer: "Kattints két pontra.", hely: "Kattints a térképen a célpontra." };
const COL = ["#d2ae52", "#4da3ff", "#ff5a4d", "#4ec98a", "#b48cff", "#f2efe7"];
const opt = (l, v) => l.map((o) => { const [a, b] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(a)}"${a === v ? " selected" : ""}>${esc(b)}</option>`; }).join("");
const badge = (s) => `<span class="cc-st cc-${s.toLowerCase()}">${M.STATUS[s]}</span>`;
let base = "/command", over = null;   // a tervezőtérkép is ezt a nézetet használja, saját címmel és rétegekkel
let ui = null;   // a nyitott művelet kezelőfelületének állapota

export function renderCommand(box, params = {}, opt = {}) { stop(); base = opt.base || "/command"; over = opt.over || null; if (params.id) return detail(box, params.id); list(box); }
export const openPlanId = () => (ui && document.contains(ui.box) ? ui.id : null);
export const flyTo = (p, d = 900, tilt) => { if (ui?.map) ui.map.fly({ x: p[0], y: p[1], d, ...(tilt == null ? {} : { p: tilt }) }); };
export const pickPoint = (f) => { if (!ui) return; ui.pick = f; tools(); };
export const redraw = () => ui?.map.redraw();
export function stop() { if (ui) { closeBoard(); ui.off(); clearInterval(ui.iv); ui.map.destroy(); ui = null; } }

/* Rákérdezés törlés előtt, és a művelet törlése – a listából, a térkép sávjából és a nyitott műveletből is. */
export function ask(title, text, go) { openModal(`<div class="modal-head"><h3>${esc(title)}</h3><button class="modal-close" data-close-modal>×</button></div><p>${esc(text)}</p><div class="flex justify-between mt-2"><button class="btn" data-close-modal>Mégse</button><button class="btn btn-danger" id="go">Törlés</button></div>`); document.getElementById("go").onclick = () => { closeModal(); go(); }; }
export function delPlan(ids, after = () => {}) { ids = [ids].flat(); const l = ids.map(M.getPlan).filter(Boolean); if (!l.length) return; ask(l.length > 1 ? `${l.length} művelet törlése` : "Művelet törlése", `${l.map((p) => p.name).join(", ")} a naplóval és a parancsokkal együtt mindenkinél törlődik. Nem visszavonható.`, () => { l.forEach((p) => M.deletePlan(p.id)); toast(l.length > 1 ? "Műveletek törölve" : "Művelet törölve"); after(); }); }

/* ================= LISTA ================= */
function list(box) {
  const edit = hasRole("TRAINING"), all = M.plans(), live = all.filter((p) => p.status === "ELO" || p.status === "SZUNET"), plan = all.filter((p) => p.status === "TERV"), done = all.filter((p) => p.status === "LEZART");
  const card = (p) => { const e = p.status === "TERV" ? M.evaluate(p) : null, m = M.mainRoute(p); return `<div class="cc-cw">${edit ? `<button class="cc-cx" data-dp="${esc(p.id)}" aria-label="${esc(p.name)} törlése">×</button>` : ""}<a class="cc-card" href="#/command/${esc(p.id)}"><div class="cc-row"><span class="cc-id">${esc(p.id)}</span>${badge(p.status)}</div><h3>${esc(p.name)}</h3><p>${esc(M.kindOf(p))} · ${esc(p.risk)} kockázat</p><p>${esc(p.date)} ${esc(p.time)}${p.place ? ` · ${esc(p.place)}` : ""}</p><div class="cc-row cc-foot"><span>${p.people.filter((x) => !x.vip).length} fő</span><span>${p.convoy.cars.length} jármű</span>${m ? `<span>${fmtDist(lineLength(m.pts))}</span>` : ""}${e ? `<b class="${e.score >= 80 ? "ok" : e.score >= 55 ? "mid" : "bad"}">${e.score}/100</b>` : ""}</div></a></div>`; };
  const sec = (t, l, empty) => `<div class="section-head"><h2>${t} <span class="text-low small">${l.length}</span></h2></div>${l.length ? `<div class="cc-grid">${l.map(card).join("")}</div>` : `<p class="text-low">${empty}</p>`}`;
  box.innerHTML = `<div class="page-banner page-banner-command"><div class="page-banner-body"><div class="eyebrow">MŰVELET ÉS AI</div><h2>Műveleti központ</h2><p>Műveletek tervezése műholdas és 3D-s térképen, élő vezetés, parancsok, értékelés.</p></div></div>
    ${edit ? `<div class="cc-bar"><button class="btn btn-gold" id="cc-new">Új művelet összeállítása</button><button class="btn" id="cc-empty">Üres terv</button>${done.length ? `<button class="btn" id="cc-dd">Lezártak törlése (${done.length})</button>` : ""}</div>` : ""}
    ${live.length ? sec("Élő műveletek", live, "") : ""}${sec("Tervek", plan, "Még nincs terv. Állíttass össze egyet: a rendszer útvonalat, beosztást, konvojt és tartaléktervet is ad hozzá.")}${done.length ? sec("Lezárt műveletek", done, "") : ""}`;
  applyBranding(box.querySelector(".page-banner"), "hero-command-ops");
  box.querySelector("#cc-new")?.addEventListener("click", () => wizard());
  box.querySelector("#cc-empty")?.addEventListener("click", () => { const p = M.savePlan(M.blank()); navigate(`/command/${p.id}`); });
  box.querySelector("#cc-dd")?.addEventListener("click", () => delPlan(done.map((p) => p.id), () => list(box)));
  box.querySelectorAll("[data-dp]").forEach((b) => (b.onclick = () => delPlan(b.dataset.dp, () => list(box))));
  const off = onLive((t, keys) => { if (!document.contains(probe)) return off(); if (t === "change" && keys.includes("op_plans") && !document.getElementById("modal-overlay")) { off(); list(box); } }), probe = box.firstElementChild;
}
export function wizard(sso, pre = {}) {
  const places = [...M.siteLocations().map((l) => l.name), ...hely().map((h) => h[0])], P = getPersonnel();
  openModal(`<div class="modal-head"><h3>${sso ? "Új SSO-bevetés" : "Új művelet"}</h3><button class="modal-close" data-close-modal>×</button></div><form id="wz">
    ${!sso && M.templates().length ? `<div class="field"><label for="wz-sab">Miből induljon?</label><div class="wz-sab"><select id="wz-sab"><option value="">Állítsa össze a rendszer</option>${opt(M.templates().map((t) => [t.tid, `Sablon: ${t.tnev}`]))}</select><button type="button" class="btn btn-sm" id="wz-sdel" hidden>Sablon törlése</button></div></div>` : ""}
    ${sso ? `<div class="field"><label>Bevetés fajtája</label><select id="wz-type">${opt(Object.entries(M.SSO_TYPES).map(([k, v]) => [k, v.name]), sso)}</select></div>` : `<div class="field"><label>Művelet fajtája</label><select id="wz-kind">${opt(Object.entries(M.KINDS).filter(([k]) => k !== "sso"))}</select></div>`}
    <div class="field"><label>Név (ha üres, magától kap)</label><input id="wz-name" maxlength="90"></div>
    <datalist id="wz-pl">${places.map((n) => `<option value="${esc(n)}">`).join("")}</datalist>
    <div class="grid grid-2"><div class="field"><label>${sso ? "Bázis" : "Honnan"}</label><input id="wz-from" list="wz-pl" value="${esc(pre.from || (sso ? "Városháza" : "Los Santos repülőtér"))}"></div><div class="field"><label>${sso ? "Célpont" : "Hová"}</label><input id="wz-to" list="wz-pl" value="${esc(pre.to || (sso ? "Kikötő" : "Városháza"))}" required></div></div>
    <div class="grid grid-2"><div class="field"><label>Nap</label><input type="date" id="wz-date" value="${M.soon().date}"></div><div class="field"><label>Kezdés</label><input type="time" id="wz-time" value="20:00"></div></div>
    <div class="grid grid-2"><div class="field"><label>Kockázat</label><select id="wz-risk">${opt(M.RISKS, sso ? "Magas" : "Közepes")}</select></div>${sso ? "" : `<div class="field"><label>Konvoj</label><select id="wz-size"><option value="">Kockázat szerint</option>${opt(Object.keys(KSAB))}</select></div>`}</div>
    <div class="field"><label>Ügynökök száma (ha üres, a kockázathoz igazodik)</label><input type="number" id="wz-count" min="2" max="80"></div><fieldset class="wz-vips"><legend>Kik lesznek ott? (védett személyek)</legend>${P.filter((x) => M.isLeader(x) || /homeland/i.test(x.position)).map((x) => `<label><input type="checkbox" value="${esc(x.usssId)}"><span>${esc(x.name)}<small>${esc(x.position.replace(/^State Special Operations \/ /, ""))}</small></span></label>`).join("")}</fieldset><div class="field"><label>További védett személy vagy vendég (vesszővel több is)</label><input id="wz-guest" maxlength="200"></div>
    <div class="flex justify-between mt-2"><button type="button" class="btn" data-close-modal>Mégse</button><button class="btn btn-gold">Összeállítás</button></div></form>`);
  const g = (i) => document.getElementById(`wz-${i}`)?.value || "";
  const sab = document.getElementById("wz-sab"), sd = document.getElementById("wz-sdel"), wf = document.getElementById("wz"); if (sab) { sab.onchange = () => { sd.hidden = !sab.value; delete sd.dataset.ok; sd.textContent = "Sablon törlése"; wf.classList.toggle("wz-t", !!sab.value); }; sd.onclick = () => { if (!sd.dataset.ok) { sd.dataset.ok = 1; sd.textContent = "Biztosan?"; return; } M.deleteTemplate(sab.value); sab.selectedOptions[0].remove(); sab.onchange(); toast("Sablon törölve"); }; }
  document.getElementById("wz").onsubmit = async (e) => {
    e.preventDefault(); if (sab?.value) { const q = M.fromTemplate(sab.value, { name: g("name"), date: g("date"), time: g("time") }); logAudit(actorLabel(), "Művelet létrehozva", `${q.id} – ${q.name}`); closeModal(); toast(`Sablonból létrehozva: ${q.name}`); return navigate(`${currentPath().startsWith("/map") ? "/map" : "/command"}/${q.id}`); } await loadGeo(); const from = g("from") ? M.place(g("from")) : null, to = M.place(g("to"));
    if (!to || (g("from") && !from)) return toast(`Nem ismerem ezt a helyet: ${!to ? g("to") : g("from")}`, "warn");
    const p = M.savePlan(M.generate({ kind: sso ? "sso" : g("kind"), type: g("type"), name: g("name"), from, to, date: g("date"), time: g("time"), risk: g("risk"), size: g("size"), count: +g("count") || undefined, vips: [...document.querySelectorAll(".wz-vips input:checked")].map((x) => x.value).concat(g("guest").split(",").map((x) => x.trim()).filter(Boolean)) }));
    logAudit(actorLabel(), "Művelet létrehozva", `${p.id} – ${p.name}`); closeModal(); toast(`Összeállítva: ${p.name}`); navigate(`${currentPath().startsWith("/map") ? "/map" : "/command"}/${p.id}`);
  };
}

/* ================= EGY MŰVELET ================= */
function detail(box, id) {
  const p0 = M.getPlan(id);
  if (!p0) { box.innerHTML = `<div class="empty-state"><h3>Ez a művelet nem található</h3><a class="btn mt-2" href="#${base}">Vissza</a></div>`; return; }
  box.innerHTML = `<div class="cc" id="cc"><header class="cc-top" id="cc-top"></header><div class="cc-body"><section class="cc-mapbox"><div class="cc-map" id="cc-map"></div><div class="cc-tools" id="cc-tools"></div><div class="cc-view" id="cc-view"></div><div class="cc-hint" id="cc-hint" hidden></div><div class="cc-alerts" id="cc-alerts"></div><div class="cc-fzb" id="cc-fzb"></div><div class="cc-play" id="cc-play"></div><div class="cc-hud" id="cc-hud"></div></section><aside class="cc-side"><nav class="cc-tabs" id="cc-tabs"></nav><div class="cc-pane" id="cc-pane"></div></aside></div></div>`;
  const live = p0.status !== "TERV";
  ui = { box: box.firstElementChild, id, tab: live ? "vez" : "utv", tool: "pan", ut: "fo", jt: "poszt", col: COL[0], sel: null, draw: null, meas: null, picked: new Set(), play: 0, playing: false, hits: [], orbit: false, pick: null, hover: null, roadsOn: true, orderText: "", orderAt: null, undo: [], multi: new Set(), fz: null, grid: localStorage.getItem("usss_racs") === "1" };
  const U = ui, map = (U.map = new TacMap(document.getElementById("cc-map"), {
    onDraw: (m, x, t) => { const p = M.getPlan(id); if (!p) return; if (U.grid) drawGrid(m); U.hits = drawPlan(m, p, { sel: U.sel, picked: U.picked, fz: U.fz, multi: U.multi, conv: { t: U.play }, t, labels: !(U.rp && U.tool === "ut") }); over?.(m, x); overlay(m, x, p); },
    onClick: (w, s) => click(w, s), onMove: (k, w, s, e, moved) => move(k, w, s, moved),
    bar: true, onView: () => { const c = document.getElementById("cc-north"); if (c) c.style.transform = `rotate(${-U.map.cam.b}rad)`; },
  }));
  map.fit(allPts(p0), 1.45, true); if (!allPts(p0).length) map.fit([], 1.1, true);
  U.off = onLive((t, keys) => { if (ui === U && t === "change" && keys.some((k) => /^op_|personnel/.test(k))) fresh(); });
  U.iv = setInterval(() => { if (!document.contains(U.box)) return stop(); clockTick(); }, 500);
  let lt = 0; const step = (t) => { if (ui !== U) return; const dt = Math.min(.1, (t - lt) / 1000); lt = t; const p = M.getPlan(id); if (U.playing && p) { const m = M.mainRoute(p), T = m ? M.travel(lineLength(m.pts), p.convoy.speed) : 60; U.play = Math.min(1, U.play + dt / Math.max(12, Math.min(45, T / 8))); if (U.play >= 1) U.playing = false; const r = document.getElementById("cc-scrub"); if (r) r.value = U.play * 1000; if (!U.playing) playbar(); map.redraw(); } if (U.orbit) { map.cam.b += dt * .07; map.redraw(); } map.anim = !!p && (p.status === "ELO" || U.playing || U.picked.size > 0 || !!U.draw); requestAnimationFrame(step); }; requestAnimationFrame(step);
  document.getElementById("cc-pane").addEventListener("click", paneClick); document.getElementById("cc-pane").addEventListener("change", paneChange); document.getElementById("cc-pane").addEventListener("input", (e) => { if (e.target.id === "or-t") U.orderText = e.target.value; });
  document.getElementById("cc-top").addEventListener("click", topClick); document.getElementById("cc-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (b) { U.tab = b.dataset.tab; tabs(); pane(); } });
  document.getElementById("cc-tools").addEventListener("click", toolClick); document.getElementById("cc-tools").addEventListener("change", (e) => { if (e.target.id === "tl-ut") U.ut = e.target.value; if (e.target.id === "tl-jt") U.jt = e.target.value; if (e.target.id === "tl-road") U.roadsOn = e.target.checked; });
  document.getElementById("cc-view").addEventListener("click", viewClick); document.getElementById("cc-play").addEventListener("input", (e) => { if (e.target.id === "cc-scrub") { U.play = +e.target.value / 1000; U.playing = false; map.redraw(); } }); document.getElementById("cc-play").addEventListener("click", (e) => { if (e.target.closest("button")) { if (U.play >= 1) U.play = 0; U.playing = !U.playing; playbar(); } });
  document.getElementById("cc-fzb").addEventListener("click", (e) => { const v = e.target.closest("[data-fb]")?.dataset.fb; if (v) stepPhase(+v); }); document.getElementById("cc-fzb").addEventListener("change", (e) => setFz(e.target.value || null));
  document.getElementById("cc-alerts").addEventListener("click", (e) => { const b = e.target.closest("[data-u]"); if (b) focusUnit(b.dataset.u); });
  fresh(); view(); const k = sessionStorage.getItem("usss_kep_nyit"); if (k) { sessionStorage.removeItem("usss_kep_nyit"); if (p0.kepek?.some((x) => x.id === k)) { ui.tab = "kep"; fresh(); board(k); } }
}
const plan = () => M.getPlan(ui.id), canEdit = () => hasRole("TRAINING"), allPts = (p) => p.draw.flatMap((d) => (d.k === "kor" ? [[d.pts[0][0] - d.r, d.pts[0][1] - d.r], [d.pts[0][0] + d.r, d.pts[0][1] + d.r]] : d.pts));
/* módosítás: másolaton dolgozik, visszavonható */
function edit(f, quiet) { const p = plan(); if (!p || !canEdit()) return; ui.undo.push(JSON.stringify(p.draw)); if (ui.undo.length > 40) ui.undo.shift(); f(p); M.savePlan(p); if (!quiet) fresh(); else ui.map.redraw(); }
export function fresh() {
  if (!ui) return; const p = plan(); if (!p) { navigate(base); return; }
  if (ui.fz && !p.phases.some((f) => f.id === ui.fz)) ui.fz = null; ui.multi.forEach((i) => { if (!p.draw.some((r) => r.id === i)) ui.multi.delete(i); });
  top(p); tabs(); tools(); playbar(); phasebar(p); clockTick(); ui.map.redraw();
  const a = document.activeElement, typing = a && ui.box.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.type !== "checkbox" && a.type !== "range";
  if (!typing) pane();
}

function top(p) {
  const e = M.evaluate(p), ed = canEdit(), n = p.phases[p.phase + 1];
  document.getElementById("cc-top").innerHTML = `<a href="#${base}" class="cc-back" aria-label="Vissza a műveletekhez">‹</a><div class="cc-title"><b>${esc(p.name)}</b><span>${esc(p.id)} · ${esc(p.date)} ${esc(p.time)} · ${esc(p.risk)} kockázat</span></div>${badge(p.status)}<div class="cc-clock"><small>${p.status === "TERV" ? "Kezdésig" : "Műveleti idő"}</small><b id="cc-h"></b></div>
    <div class="cc-acts">${ed && p.status === "TERV" ? `<span class="cc-score ${e.score >= 80 ? "ok" : e.score >= 55 ? "mid" : "bad"}" title="${esc(e.verdict)}">${e.score}</span><button class="btn btn-gold btn-sm" data-a="start">Művelet indítása</button>` : ""}${ed && p.status === "ELO" ? (n ? `<button class="btn btn-gold btn-sm" data-a="next">Tovább: ${esc(n.text.length > 34 ? n.text.slice(0, 32) + "…" : n.text)}</button>` : "") + `<button class="btn btn-sm" data-a="hold">Felfüggesztés</button><button class="btn btn-danger btn-sm" data-a="end">Lezárás</button>` : ""}${ed && p.status === "SZUNET" ? `<button class="btn btn-gold btn-sm" data-a="hold">Folytatás</button><button class="btn btn-danger btn-sm" data-a="end">Lezárás</button>` : ""}<button class="btn btn-sm" data-a="brief">${p.status === "LEZART" ? "Jelentés" : "Eligazítás"}</button><button class="btn btn-sm" data-a="proj">Kivetítő</button>${solo ? "" : `<button class="btn btn-sm" data-a="win">Külön ablak</button>`}</div>`;
}
function topClick(e) {
  const a = e.target.closest("[data-a]")?.dataset.a, p = plan(); if (!a) return;
  if (a === "win" && !openWindow(`${base}/${p.id}`)) toast("A böngésző letiltotta az új ablakot. A címsor jobb szélén engedélyezheted.", "warn");
  if (a === "start") { const v = M.evaluate(p), bad = v.items.filter((x) => x.lvl === "hiba"); const go = () => { closeModal(); M.start(p); ui.tab = "vez"; fresh(); toast("A művelet elindult."); }; if (!bad.length) return go(); openModal(`<div class="modal-head"><h3>Hiányok vannak a tervben</h3><button class="modal-close" data-close-modal>×</button></div><ul class="cc-ev">${bad.map((x) => `<li class="hiba">${esc(x.text)}</li>`).join("")}</ul><div class="flex justify-between mt-2"><button class="btn" data-close-modal>Vissza a tervhez</button><button class="btn btn-gold" id="go">Indítás így is</button></div>`); document.getElementById("go").onclick = go; }
  if (a === "next") { M.setPhase(p, p.phase + 1); fresh(); } if (a === "hold") { M.hold(p); fresh(); }
  if (a === "end") { openModal(`<div class="modal-head"><h3>Művelet lezárása</h3><button class="modal-close" data-close-modal>×</button></div><div class="field"><label>Eredmény</label><select id="en-r">${opt(["Sikeres", "Részben sikeres", "Sikertelen", "Megszakítva"])}</select></div><div class="field"><label>Összegzés</label><textarea id="en-t" rows="4"></textarea></div><div class="flex justify-between"><button class="btn" data-close-modal>Mégse</button><button class="btn btn-gold" id="go">Lezárás</button></div>`); document.getElementById("go").onclick = () => { M.finish(plan(), [document.getElementById("en-r").value, document.getElementById("en-t").value.trim()].filter(Boolean).join(". ")); closeModal(); fresh(); showText("Műveleti jelentés", M.report(plan())); }; }
  if (a === "brief") showText(p.status === "LEZART" ? "Műveleti jelentés" : "Eligazítás", p.status === "LEZART" ? M.report(p) : M.briefing(p));
  if (a === "proj") { const c = ui.box, on = !c.classList.contains("cc-proj"); c.classList.toggle("cc-proj", on); if (on) c.requestFullscreen?.().catch(() => {}); else if (document.fullscreenElement) document.exitFullscreen(); document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement) { c.classList.remove("cc-proj"); if (ui) { ui.orbit = false; fresh(); view(); } } }, { once: !on }); fresh(); }
}
export function showText(title, parts) {
  openModal(`<div class="modal-head"><h3>${esc(title)}</h3><button class="modal-close" data-close-modal>×</button></div><p class="text-low small">Discordra másolható${parts.length > 1 ? `, ${parts.length} üzenetben` : ""}.</p>${parts.map((t, i) => `<div class="cc-out"><button class="btn btn-sm" data-c="${i}">${parts.length > 1 ? `${i + 1}. rész másolása` : "Másolás"}</button><pre>${esc(t)}</pre></div>`).join("")}`, { large: true });
  document.querySelectorAll("[data-c]").forEach((b) => (b.onclick = () => navigator.clipboard.writeText(parts[+b.dataset.c]).then(() => toast("Kimásolva"), () => toast("Nem sikerült másolni, jelöld ki kézzel.", "warn"))));
}
function clockTick() {
  const p = plan(), h = document.getElementById("cc-h"); if (!p || !h) return;
  if (p.status === "TERV") { const d = (new Date(`${p.date}T${p.time || "00:00"}`) - Date.now()) / 60000; h.textContent = isNaN(d) ? "–" : d < 0 ? "lejárt" : d > 2880 ? `${Math.floor(d / 1440)} nap` : `${Math.floor(d / 60)} ó ${Math.floor(d % 60)} p`; }
  else { const t = M.elapsed(p), s = Math.abs(Math.round(t * 60)); h.textContent = `H${t < 0 ? "−" : "+"}${[Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((v) => String(v).padStart(2, "0")).join(":")}`; }
  const al = M.liveCheck(p).filter((a) => a.lvl !== "info"), k = al.map((a) => a.key).join(); if (k !== ui.ak) { ui.ak = k; document.getElementById("cc-alerts").innerHTML = al.slice(0, 4).map((a) => `<button class="cc-al ${a.lvl}" data-u="${esc(a.key.startsWith("le:") ? a.key.split(":").slice(1, 3).join(":") : "")}">${esc(a.text)}</button>`).join(""); }
  const f = p.phases[p.phase], n = p.phases[p.phase + 1], hud = document.getElementById("cc-hud");
  if (ui.box.classList.contains("cc-proj")) { const U = M.units(p.id); hud.innerHTML = `<div class="cc-hp"><small>Jelenlegi fázis</small><b>${esc(f?.text || "Előkészület")}</b>${n ? `<span>Következő, H${M.clock(n.at)}: ${esc(n.text)}</span>` : ""}</div><div class="cc-hu">${U.map((u) => `<span style="--c:${M.UNIT[u.st][1]}">${esc(u.name.split(" – ")[0])}<i>${M.UNIT[u.st][0]}</i></span>`).join("")}</div><div class="cc-ho">${p.objectives.map((o) => `<span class="${o.state === "kész" ? "ok" : o.state === "sikertelen" ? "bad" : ""}">${esc(o.text)}</span>`).join("")}</div>`; } else hud.innerHTML = "";
}

/* ---- térkép: eszközök ---- */
function tools() {
  const t = document.getElementById("cc-tools"); if (!canEdit()) { t.innerHTML = ""; return; }
  t.innerHTML = `<div class="cc-tl">${TOOLS.map(([k, n]) => `<button data-t="${k}" class="${ui.tool === k || (k === "zona" && RAJZ.some((r) => r[0] === ui.tool)) ? "on" : ""}">${n}</button>`).join("")}<button data-un ${ui.undo.length ? "" : "disabled"}>Visszavonás</button></div>${ui.tool === "jel" ? `<div class="cc-tl cc-pal">${Object.entries(JEL).map(([k, v]) => `<button data-jt="${k}" class="${ui.jt === k ? "on" : ""}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${v[1]}"/></svg>${v[0]}</button>`).join("")}</div>` : ["zona", "kor", "nyil", "szov"].includes(ui.tool) ? `<div class="cc-tl cc-cols">${RAJZ.map(([k, n]) => `<button data-t="${k}" class="cc-rz ${ui.tool === k ? "on" : ""}">${n}</button>`).join("")}${COL.map((c) => `<button data-c="${c}" class="${ui.col === c ? "on" : ""}" style="background:${c}" aria-label="Szín"></button>`).join("")}</div>` : ""}`;
  const h = document.getElementById("cc-hint"), key = ui.pick ? "hely" : ui.tool; h.hidden = !HINT[key] || (key === "ut" && !!ui.rp?.way.every(Boolean)); h.innerHTML = HINT[key] ? `<span>${HINT[key]}</span>${ui.draw?.pts.length > 1 ? `<button class="btn btn-gold btn-sm" data-ok>Kész</button>` : ""}${ui.draw || ui.meas || ui.pick ? `<button class="btn btn-sm" data-no>Elvetés</button>` : ""}` : "";
  h.onclick = (e) => { if (e.target.closest("[data-ok]")) close(); if (e.target.closest("[data-no]")) { ui.draw = null; ui.meas = null; ui.pick = null; tools(); ui.map.redraw(); } };
}
function toolClick(e) { const b = e.target.closest("button"); if (!b) return; if (b.dataset.t) { ui.tool = b.dataset.t; ui.draw = null; if (ui.tool === "cso") { ui.sel = null; ui.tab = "ter"; tabs(); pane(); } else if (ui.multi.size) { ui.multi.clear(); pane(); } if (ui.tool === "ut") { rpNew(); ui.tab = "utv"; tabs(); pane(); } else if (ui.rp) { ui.rp = null; if (ui.tab === "utv") pane(); } ui.meas = null; ui.pick = null; } if (b.dataset.c) ui.col = b.dataset.c; if (b.dataset.jt) ui.jt = b.dataset.jt; if ("un" in b.dataset) { const d = ui.undo.pop(), p = plan(); if (d) { p.draw = JSON.parse(d); M.savePlan(p); ui.sel = null; fresh(); } } tools(); ui.map.redraw(); }
function view() { const m = ui.map; if (!document.getElementById("cc-view")) return; document.getElementById("cc-view").innerHTML = `<button data-v="n" title="Észak felfelé"><i id="cc-north">▲</i></button><button data-v="3d" class="${m.cam.p > .2 || m.goal?.b.p > .2 ? "on" : ""}">3D</button><button data-v="hz" class="${m.built === false ? "" : "on"}" title="Házak ki vagy be, ha takarják az utcát. Ahol a város még nincs felmérve, a házmagasság becsült.">Házak</button><button data-v="orb" class="${ui.orbit ? "on" : ""}" title="Lassú körbefordulás">Körbe</button><button data-v="racs" class="${ui.grid ? "on" : ""}" title="Szektorrács: 1 km-es mezők betűvel és számmal, közelről kilenc negyeddel">Rács</button><button data-v="mode">${["Műhold", "Éjszaka", "Taktikai"][m.mode]}</button><button data-v="fit" title="Az egész művelet látszik">Teljes</button><button data-v="kep" title="A térkép mentése képként">Kép</button><button data-v="+">+</button><button data-v="-">−</button>`; }
function viewClick(e) { const v = e.target.closest("[data-v]")?.dataset.v, m = ui.map; if (!v) return; if (v === "n") m.fly({ b: 0 }); if ((v === "3d" || v === "orb") && !m.gl) { toast("A 3D most nem elérhető, mert megtelt a videókártya memóriája. Újrapróbálom. Ha így marad, zárd be a játékot vagy más nagy programot, és nyisd meg újra az oldalt.", "warn"); m.tries = 0; return m.lost(); } if (v === "3d") m.fly({ p: m.cam.p > .2 ? 0 : .95 }); if (v === "hz") { m.built = m.built === false; m.redraw(); } if (v === "orb") { ui.orbit = !ui.orbit; if (ui.orbit && m.cam.p < .5) m.fly({ p: .95 }); } if (v === "mode") { m.mode = (m.mode + 1) % 3; m.redraw(); } if (v === "fit") m.fit(allPts({ draw: plan().draw.filter((r) => M.inPhase(plan(), r, ui.fz)) }), 1.45); if (v === "racs") { ui.grid = !ui.grid; localStorage.setItem("usss_racs", ui.grid ? "1" : "0"); m.redraw(); } if (v === "kep") return saveDialog(); if (v === "+") m.fly({ d: m.cam.d * .6 }, 250); if (v === "-") m.fly({ d: m.cam.d / .6 }, 250); view(); }
function playbar() { const p = plan(), r = M.mainRoute(p), b = document.getElementById("cc-play"); if (!r || !p.convoy.cars.length) { b.innerHTML = ""; return; } b.innerHTML = `<button class="btn btn-sm">${ui.playing ? "Megállítás" : "Konvoj lejátszása"}</button><input type="range" id="cc-scrub" min="0" max="1000" value="${ui.play * 1000}" aria-label="A konvoj helye"><span>${fmtTime(M.travel(lineLength(r.pts), p.convoy.speed))}</span>`; }
function overlay(m, x, p) {
  if (ui.rp && ui.tool === "ut") rpDraw(m, x);
  const d = ui.draw, h = ui.hover;
  if (d) { const pts = h && d.k !== "ut" ? [...d.pts, h] : d.pts; if (d.k === "kor") { if (h) m.volume(Array.from({ length: 40 }, (_, i) => [d.pts[0][0] + dist(d.pts[0], h) * Math.cos(i * .157), d.pts[0][1] + dist(d.pts[0], h) * Math.sin(i * .157)]), d.c, 30); } else if (pts.length > 1) m.stroke(m.path(pts, { closed: d.k === "zona" && pts.length > 2 }), d.c, 4, [10, 7]); d.way?.concat(d.k === "ut" ? [] : d.pts).forEach((q) => { const s = m.at(q[0], q[1]); if (s) { x.fillStyle = "#fff"; x.beginPath(); x.arc(s[0], s[1], 5, 0, 7); x.fill(); } }); }
  if (ui.meas) { const a = ui.meas[0], b = ui.meas[1] || h; if (b) { m.stroke(m.path([a, b]), "#fff", 2.5, [7, 5]); const s = m.at((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); if (s) m.label(s[0], s[1] - 26, fmtDist(dist(a, b)), "#fff"); } }
  if (ui.ghost) m.stroke(m.path(ui.ghost), "#fff", 3, [8, 7]);
  if (ui.box2) { const [a, b] = ui.box2; x.fillStyle = "rgba(210,174,82,.16)"; x.strokeStyle = "#f0dca4"; x.lineWidth = 1.5; x.setLineDash([6, 4]); x.beginPath(); x.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]); x.fill(); x.stroke(); x.setLineDash([]); }
  const s = ui.sel && p.draw.find((r) => r.id === ui.sel && M.inPhase(p, r, ui.fz)); if (s && canEdit() && ui.tool === "pan") handles(s).forEach(({ q }) => { const k = m.at(q[0], q[1]); if (k) { x.fillStyle = "#0a0d13"; x.strokeStyle = "#fff"; x.lineWidth = 2; x.beginPath(); x.arc(k[0], k[1], 6, 0, 7); x.fill(); x.stroke(); } });
}
function click(w, s) {
  const p = plan();
  if (ui.pick) { const f = ui.pick; ui.pick = null; f(w); tools(); return; }
  if (ui.tool === "cso" && canEdit()) { const h = hitTest(ui.hits, s[0], s[1]); if (h?.cl) return ui.map.fit(h.cl, 1.7); if (h?.r) ui.multi.has(h.r.id) ? ui.multi.delete(h.r.id) : ui.multi.add(h.r.id); else if (!h) ui.multi.clear(); pane(); return ui.map.redraw(); }
  if (ui.tool === "pan" || !canEdit()) {
    const h = hitTest(ui.hits, s[0], s[1]); if (h?.cl) return ui.map.fit(h.cl, 1.7);
    if (h?.u) { ui.sel = null; ui.picked.has(h.u.id) ? ui.picked.delete(h.u.id) : ui.picked.add(h.u.id); ui.tab = "vez"; tabs(); pane(); }
    else { ui.sel = h?.r?.id || null; if (ui.sel) { ui.tab = "ter"; tabs(); } pane(); } return ui.map.redraw();
  }
  if (ui.tool === "hq") { ui.tool = "pan"; tools(); return hqForm({ p: w }, () => ui?.map.redraw()); }
  if (ui.tool === "ut") return rpClick(w, s);
  if (ui.tool === "mer") { ui.meas = !ui.meas || ui.meas[1] ? [w] : [ui.meas[0], w]; tools(); return ui.map.redraw(); }
  if (ui.tool === "jel" || ui.tool === "szov") { const r = M.shape(ui.tool, ui.tool === "jel" ? ui.jt : "", [w], ui.tool === "jel" ? JEL[ui.jt][0] : "Felirat", { c: ui.tool === "szov" ? ui.col : ui.jt === "korhaz" ? "#4ec98a" : ui.jt === "veszely" ? "#ff5a4d" : "#d2ae52" }); ui.sel = r.id; ui.tab = "ter"; ui.tool = "pan"; edit((q) => q.draw.push(ph(r))); return; }
  if (!ui.draw) { ui.draw = { k: ui.tool, pts: [w], way: [w], c: ui.tool === "ut" ? UTV[ui.ut][1] : ui.col }; tools(); return ui.map.redraw(); }
  const d = ui.draw; d.way.push(w);
  if (d.k === "ut") { const r = ui.roadsOn ? route(d.way[d.way.length - 2], w) : null; d.pts = d.way.length === 2 ? (r ? r.pts : [d.way[0], w]) : [...d.pts, ...(r ? r.pts : [w])]; } else d.pts.push(w);
  if (d.k === "kor" || d.k === "nyil") return close(); tools(); ui.map.redraw();
}
function close() {
  const d = ui.draw; if (!d) return; if (d.pts.length < (d.k === "zona" ? 3 : 2)) return toast("Kell még legalább egy pont.", "warn"); ui.draw = null; ui.tool = "pan"; ui.tab = "ter";
  const r = M.shape(d.k, d.k === "ut" ? ui.ut : "", d.k === "kor" ? [d.pts[0]] : d.pts, d.k === "ut" ? UTV[ui.ut][0] : d.k === "zona" ? "Zóna" : "", { c: d.c, ...(d.k === "kor" ? { r: Math.round(dist(d.pts[0], d.pts[1])) } : {}) }); ui.sel = r.id; edit((p) => { p.draw.push(ph(r)); if (r.k === "ut" && r.t === "fo") p.convoy.route = r.id; });
}
let dragging = null;
function move(k, w, s, moved) {
  if (ui.tool === "ut" && ui.rp && !ui.pick && k !== "hover") return rpMove(k, w, s, moved);
  if (ui.tool === "cso" && !ui.pick && k !== "hover" && canEdit()) return groupMove(k, w, s, moved);
  if (k === "hover") { ui.hover = w; if (ui.draw || ui.meas) ui.map.redraw(); return; }
  if (k === "down") {
    dragging = null; if (ui.tool !== "pan" || ui.pick) return false; const h = hitTest(ui.hits, s[0], s[1]), p = plan();
    if (h?.u && (canEdit() || h.u.usssId === M.me())) { dragging = { u: h.u.id }; return true; }
    if (!canEdit()) return false; const r = p.draw.find((x) => x.id === ui.sel);
    if (r) { const g = handles(r).find(({ q }) => { const a = ui.map.at(q[0], q[1]); return a && Math.hypot(a[0] - s[0], a[1] - s[1]) < 14; }); if (g) { dragging = { r: r.id, key: g.key }; return true; } }
    if (h?.r && h.r.pts.length === 1) { dragging = { r: h.r.id, key: "0" }; return true; }
    if (h?.r && h.r.id === ui.sel) { dragging = { r: h.r.id, key: h.r.k === "ut" ? "uj" : "test", w }; return true; } return false;
  }
  if (!dragging) return; const pt = [Math.round(w[0] * 10) / 10, Math.round(w[1] * 10) / 10];
  if (k === "drag") { if (dragging.u) M.setUnit(dragging.u, { x: pt[0], y: pt[1] }, 250); else {
    const p = plan(), r = p.draw.find((x) => x.id === dragging.r), g = dragging; if (!r) return; if (!g.s) { g.s = 1; g.draw = JSON.stringify(p.draw); ui.undo.push(g.draw); ui.sel = r.id; ui.tab = "ter"; }
    if (r.k === "ut") { const way = wayOf(r), i = g.key === "uj" ? slot(r, g.w) : +g.key; const k = (g.key === "uj" ? [way[i - 1], pt, way[i]] : [way[i - 1], pt, way[i + 1]]).filter(Boolean); if (!g.at || performance.now() - g.at > 70) { g.at = performance.now(); ui.ghost = r.free ? k : through(k, optsOf(p, r)); } }
    else { if (g.key === "test") { const o = JSON.parse(g.draw).find((x) => x.id === r.id); r.pts = o.pts.map((q) => [+(q[0] + w[0] - g.w[0]).toFixed(1), +(q[1] + w[1] - g.w[1]).toFixed(1)]); } else if (g.key === "r") r.r = Math.max(5, Math.round(dist(r.pts[0], w))); else r.pts[+g.key] = pt; M.savePlan(p, 250); }
  } ui.map.redraw(); }
  if (k === "up") { const g = dragging; dragging = null; ui.ghost = null; if (moved && g.r && g.draw) { const p = plan(), r = p.draw.find((x) => x.id === g.r), old = JSON.parse(g.draw).find((x) => x.id === g.r); if (r) { if (r.k === "ut") place(p, r, g.key === "uj" ? `+${slot(r, g.w)}` : g.key, pt); else if (g.key === "0") follow(p, old.pts[0], r); M.savePlan(p); } } if (moved) fresh(); }
}
/* Szakasz kiválasztása közben készült rajz ahhoz a szakaszhoz tartozik. */
const ph = (r) => { if (ui.fz) r.fz = [ui.fz]; return r; };
/* ---- csoport: keretes kijelölés és közös mozgatás ---- */
const shifted = (pts, a, b) => pts.map((q) => [+(q[0] + a).toFixed(1), +(q[1] + b).toFixed(1)]);
const chosen = (p) => p.draw.filter((r) => ui.multi.has(r.id));
function groupMove(k, w, s, moved) {
  if (k === "down") { const h = hitTest(ui.hits, s[0], s[1]); dragging = h?.r && ui.multi.has(h.r.id) ? { m: 1, w } : { b: s }; return true; }
  if (!dragging) return; const g = dragging, p = plan();
  if (k === "drag") {
    if (g.b) ui.box2 = [g.b, s];
    else { if (!g.draw) { g.draw = JSON.stringify(p.draw); g.old = JSON.parse(g.draw); ui.undo.push(g.draw); if (ui.undo.length > 40) ui.undo.shift(); } const a = w[0] - g.w[0], b = w[1] - g.w[1]; chosen(p).forEach((r) => { const o = g.old.find((q) => q.id === r.id); r.pts = shifted(o.pts, a, b); if (o.via) r.via = shifted(o.via, a, b); }); M.savePlan(p, 250); }
    return ui.map.redraw();
  }
  if (k === "up") {
    dragging = null;
    if (g.b && moved) { const [a, b] = [g.b, s], X = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], Y = [Math.min(a[1], b[1]), Math.max(a[1], b[1])], inside = (q) => { const c = ui.map.at(q[0], q[1]); return c && c[0] >= X[0] && c[0] <= X[1] && c[1] >= Y[0] && c[1] <= Y[1]; }; p.draw.forEach((r) => { if (M.inPhase(p, r, ui.fz) && (r.k === "ut" ? wayOf(r) : r.pts).every(inside)) ui.multi.add(r.id); }); }
    ui.box2 = null;
    if (g.m && g.draw && moved) { chosen(p).forEach((r) => { const o = g.old.find((q) => q.id === r.id); if (r.k === "ut" && !r.free) { const way = wayOf(r); if (way.length === 2 && r.t !== "fo" && r.pts.length > 4) way.splice(1, 0, r.pts[r.pts.length >> 1]); r.pts = through(way, optsOf(p, r)); r.via = way.slice(1, -1); delete r.common; } else if (r.k === "jel") follow(p, o.pts[0], r, ui.multi); }); M.savePlan(p); return fresh(); }
    if (moved) { pane(); ui.map.redraw(); }
  }
}
function groupPane(p) {
  const l = chosen(p), own = [["", "Válassz…"], ["-", "Senki"], ...owners(p).slice(1)];
  if (!l.length) return `<p class="cc-why">Húzz keretet a térképen a rajzok köré, vagy koppints rájuk. Az útvonal akkor kerül be, ha az indulás és a cél is a keretben van.</p><button class="btn btn-sm" data-g="all">Mind kijelölése</button>`;
  return `<div class="cc-selbox"><h4>${l.length} rajz kijelölve</h4>${fld("Felelős mindnek", `<select data-g="own">${opt(own, "")}</select>`)}${fld("Szín mindnek", `<input type="color" data-g="c" value="${/^#[0-9a-f]{6}$/i.test(l[0].c) ? l[0].c : "#d2ae52"}">`)}<h4>Mikor látszik</h4>${phaseChecks(p, l)}<div class="cc-bt"><button class="btn btn-sm" data-g="copy">Másolat</button><button class="btn btn-sm" data-g="none">Kijelölés törlése</button><button class="btn btn-danger btn-sm" data-g="del">Rajzok törlése</button></div></div>`;
}
const owners = (p) => [["", "Senki"], ...M.teams(p).map((t) => [`T:${t}`, `${t} csapat`]), ...p.people.map((x) => [x.id, M.who(p, x.id)])];
/* Pipák szakaszonként; ha egy sincs bejelölve, a rajz végig látszik. */
const phaseChecks = (p, l) => (p.phases.length ? `<div class="cc-fzl">${p.phases.map((f) => `<label class="cc-ck"><input type="checkbox" data-fz="${f.id}" ${l.every((r) => r.fz?.includes(f.id)) ? "checked" : ""}><span>H${M.clock(f.at)} ${esc(f.text)}</span></label>`).join("")}</div><p class="cc-why">Ha egyet sem jelölsz be, végig látszik.</p>` : `<p class="cc-why">Az Időrend fülön vegyél fel fázisokat, és itt megadhatod, melyikben látszódjon.</p>`);
function groupAct(k, v) {
  if (k === "none") { ui.multi.clear(); pane(); return ui.map.redraw(); }
  if (k === "all") { const p = plan(); p.draw.forEach((r) => M.inPhase(p, r, ui.fz) && ui.multi.add(r.id)); pane(); return ui.map.redraw(); }
  if (k === "del") { const s = new Set(ui.multi); ui.multi.clear(); edit((q) => { q.draw = q.draw.filter((r) => !s.has(r.id)); }); return toast("Törölve. A Visszavonás gombbal visszahozható."); }
  if (k === "copy") return edit((q) => { const s = ui.map.scale() * 40, n = chosen(q).map((r) => { const c = JSON.parse(JSON.stringify(r)); c.id = newId("R"); delete c.auto; if (c.k !== "ut" || c.free) { c.pts = shifted(c.pts, s, -s); if (c.via) c.via = shifted(c.via, s, -s); } return c; }); q.draw.push(...n); ui.multi = new Set(n.map((r) => r.id)); });
  if (k === "own" && v) return edit((q) => chosen(q).forEach((r) => (r.own = v === "-" ? "" : v))); if (k === "c") return edit((q) => chosen(q).forEach((r) => (r.c = v)));
}
/* ---- szakaszok: a térkép csak a kiválasztott szakasz rajzait mutatja ---- */
function phasebar(p) {
  const b = document.getElementById("cc-fzb"); if (!b) return; if (!p.phases.length) { b.innerHTML = ""; return; } if (b.contains(document.activeElement) && document.activeElement.tagName === "SELECT") document.activeElement.blur();
  b.innerHTML = `<button data-fb="-1" aria-label="Előző fázis">‹</button><select aria-label="Melyik fázis látszik a térképen">${opt([["", "Minden fázis"], ...p.phases.map((f, i) => [f.id, `${i + 1}. H${M.clock(f.at)} ${f.text}`])], ui.fz || "")}</select><button data-fb="1" aria-label="Következő fázis">›</button>`;
}
function setFz(v) { ui.fz = v; ui.sel = null; ui.multi.clear(); phasebar(plan()); pane(); ui.map.redraw(); }
function stepPhase(d) { const l = [null, ...plan().phases.map((f) => f.id)], i = l.indexOf(ui.fz); setFz(l[(i + d + l.length) % l.length]); }
/* ---- a térkép mentése képként, fejléccel ---- */
function saveDialog() {
  const p = plan(); openModal(`<div class="modal-head"><h3>Térkép mentése képként</h3><button class="modal-close" data-close-modal>×</button></div><p>A kép pontosan azt mutatja, amit most a térképen látsz, felül a művelet nevével és a fázissal.</p><div class="cc-bt"><button class="btn btn-gold" id="kp-1">Ez a nézet</button>${p.phases.length ? `<button class="btn" id="kp-n">Minden fázis külön képen (${p.phases.length} db)</button>` : ""}</div>`);
  document.getElementById("kp-1").onclick = async () => { closeModal(); await snapshot(p, ui.fz); toast("A kép letöltve"); };
  const n = document.getElementById("kp-n"); if (n) n.onclick = async () => { closeModal(); const old = ui.fz, U = ui; for (const f of p.phases) { if (ui !== U) return; ui.fz = f.id; await snapshot(p, f.id); await new Promise((r) => setTimeout(r, 350)); } setFz(old); toast(`${p.phases.length} kép letöltve`); };
}
export async function snapshot(p, fz, get) {
  const m = ui.map, keep = [ui.sel, ui.multi, ui.hover]; ui.sel = null; ui.multi = new Set();
  // mentéskor a feliratok és rajzok nagyobb felbontással készülnek; a 3D kép marad a mostani méretű, hogy ne fogyjon el a videókártya memóriája
  const q0 = Math.min(3, Math.max(m.ok, 2600 / m.w)); m.ok = q0; m.oc.width = Math.round(m.w * q0); m.oc.height = Math.round(m.h * q0); m.paint();
  const w = m.oc.width, h = m.oc.height, k = m.ok, H = Math.round(64 * k), c = document.createElement("canvas"); c.width = w; c.height = h + H; const x = c.getContext("2d"), f = p.phases.find((q) => q.id === fz), i = p.phases.indexOf(f);
  x.fillStyle = "#0a0d13"; x.fillRect(0, 0, w, h + H); x.imageSmoothingQuality = "high"; x.drawImage(m.gc, 0, H, w, h); x.drawImage(m.oc, 0, H); [ui.sel, ui.multi, ui.hover] = keep; m.resize();
  x.fillStyle = "#d2ae52"; x.fillRect(0, H - 2 * k, w, 2 * k); x.textBaseline = "middle"; x.font = `700 ${18 * k}px Inter, sans-serif`; x.fillStyle = "#f2efe7"; x.fillText(p.name, 16 * k, 22 * k, w * .62); x.font = `500 ${12.5 * k}px Inter, sans-serif`; x.fillStyle = "#d2ae52"; x.fillText(f ? `${i + 1}. fázis, H${M.clock(f.at)}: ${f.text}` : "Minden fázis", 16 * k, 45 * k, w * .62);
  x.textAlign = "right"; x.fillStyle = "#c9ccd4"; x.fillText(`${p.id} · ${p.date} ${p.time}`, w - 16 * k, 22 * k); x.fillText(`Közép: ${[szektor([m.cam.x, m.cam.y]), `X ${Math.round(m.cam.x)}, Y ${Math.round(m.cam.y)}`].filter(Boolean).join(" · ")}`, w - 16 * k, 45 * k);
  const b = await new Promise((r) => c.toBlob(r, "image/png")); if (get) return b; const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `${p.id}${f ? `_${i + 1}-fazis` : ""}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 20000);
}
/* ---- pozíciók: minden pont megfogható és beírható ---- */
const wayOf = (r) => [r.pts[0], ...(r.via || []), r.pts.at(-1)];
const slot = (r, w) => { const a = placeOn(r.pts, w); return 1 + (r.via || []).filter((q) => placeOn(r.pts, q) < a).length; };
const handles = (r) => (r.k === "ut" ? wayOf(r) : r.pts).map((q, i) => ({ q, key: String(i) })).concat(r.k === "kor" ? [{ q: [r.pts[0][0] + r.r, r.pts[0][1]], key: "r" }] : []);
/* key: hányadik pont; „+n”: új köztes pont az n. helyre. Az útvonal ilyenkor az utakon újratervezi magát. */
function place(p, r, key, pt) {
  if (r.k !== "ut") { const old = r.pts[+key]; r.pts[+key] = pt; if (r.pts.length === 1) follow(p, old, r); return; }
  const way = wayOf(r); if (key[0] === "+") way.splice(+key.slice(1), 0, pt); else way[+key] = pt;
  r.pts = r.free ? way : through(way, optsOf(p, r)); r.via = way.slice(1, -1); delete r.common;
}
const optsOf = (p, r) => ({ mode: r.mode, avoid: r.kerul === false ? [] : danger(p) });
/* Ha egy jelölő elmozdul, a benne kezdődő vagy végződő útvonalak vele mennek. */
function follow(p, old, r, skip) { const to = r.pts[0]; if (r.k !== "jel" || dist(old, to) < 1) return; p.draw.filter((x) => x.k === "ut" && x.id !== r.id && !skip?.has(x.id)).forEach((x) => { [0, 1].forEach((e) => { if (dist(e ? x.pts.at(-1) : x.pts[0], old) < 25) place(p, x, String(e ? wayOf(x).length - 1 : 0), to); }); }); }
function points(r, ed) {
  const l = r.k === "ut" ? wayOf(r) : r.pts, name = (i) => (l.length === 1 ? "Pozíció (X, Y)" : r.k === "ut" ? (i === 0 ? "Indulás" : i === l.length - 1 ? "Cél" : `${i}. köztes pont`) : `${i + 1}. pont`);
  return `<h4>Pozíció</h4>${l.slice(0, 24).map((q, i) => `<div class="cc-pt">${fld(name(i), `<input data-p="${i}" value="${q[0].toFixed(1)}, ${q[1].toFixed(1)}" ${ed ? "" : "disabled"} spellcheck="false">`)}${ed && r.k === "ut" && i && i < l.length - 1 ? `<button data-via="${i}" aria-label="Köztes pont törlése">×</button>` : ""}</div>`).join("")}${ed ? `<p class="cc-why">${r.k === "ut" ? "Fogd meg az útvonalat bárhol, és húzd át egy másik útra." : "Húzd a térképen, vagy léptesd a nyilakkal (1 m, Shifttel 10 m)."} A játékból másolt vector3 is beilleszthető.</p>` : ""}`;
}
window.addEventListener("keydown", (e) => {
  if (boardOpen()) return;
  if (e.key === "Delete" && ui?.multi.size && ui.tool === "cso" && document.contains(ui.box) && canEdit() && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.querySelector("#modal-overlay")) return groupAct("del");
  if (e.key === "Delete" && ui?.sel && ui.tool === "pan" && document.contains(ui.box) && canEdit() && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) && !document.querySelector("#modal-overlay")) { const i = ui.sel; ui.sel = null; edit((q) => { q.draw = q.draw.filter((r) => r.id !== i); }); return toast("Törölve. A Visszavonás gombbal visszahozható."); }
  const v = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]; if (!v || !ui?.sel || !document.contains(ui.box) || !canEdit() || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.querySelector(".modal-overlay")) return;
  const r = plan()?.draw.find((x) => x.id === ui.sel); if (!r || r.k === "ut") return; e.preventDefault(); const k = e.shiftKey ? 10 : 1; edit((p) => { const x = p.draw.find((y) => y.id === ui.sel), to = x.pts.map((q) => [+(q[0] + v[0] * k).toFixed(1), +(q[1] + v[1] * k).toFixed(1)]); if (to.length === 1) place(p, x, "0", to[0]); else x.pts = to; });
});
function focusUnit(i) { const u = M.units(ui.id).find((x) => x.id === i); if (u) { ui.picked = new Set([i]); ui.map.fly({ x: u.x, y: u.y, d: 700 }); ui.tab = "vez"; tabs(); pane(); } }

/* ---- oldalsáv ---- */
const TABS = { vez: "Vezetés", adat: "Adatok", utv: "Útvonalak", ter: "Rajzok", kep: "Képek", emb: "Emberek", konv: "Konvoj", faz: "Időrend", tart: "Tartalékterv", ert: "Értékelés", nap: "Napló" };
function tabs() { const p = plan(); document.getElementById("cc-tabs").innerHTML = Object.entries(TABS).filter(([k]) => (p.status === "TERV" ? k !== "vez" && k !== "nap" : true)).map(([k, n]) => `<button data-tab="${k}" class="${ui.tab === k ? "on" : ""}">${n}</button>`).join(""); }
const fld = (l, h) => `<label class="cc-f"><span>${l}</span>${h}</label>`, inp = (k, v, a = "") => `<input data-k="${k}" value="${esc(v ?? "")}" ${a}>`, sel = (k, l, v, a = "") => `<select data-k="${k}" ${a}>${opt(l, v)}</select>`;
function pane() {
  const p = plan(), el = document.getElementById("cc-pane"), ed = canEdit() && p.status !== "LEZART", y = el.scrollTop, PP = getPersonnel(), team = [["", "Senki"], ...p.people.map((x) => [x.id, M.who(p, x.id)])], DR = p.draw.filter((x) => M.inPhase(p, x, ui.fz)); let h = "";
  if (ui.tab === "vez") h = command(p); if (ui.tab === "utv") h = rpPane(p, ed);
  if (ui.tab === "kep") h = kepPane(p, ed);
  if (ui.tab === "ert") { const e = M.evaluate(p); h = `<div class="cc-eval"><div class="cc-ring" style="--v:${e.score};--c:${e.score >= 80 ? "#4ec98a" : e.score >= 55 ? "#e0b04a" : "#ff5a4d"}"><b>${e.score}</b></div><div><b>${e.verdict}</b><p>A terv minden módosításnál újraértékelődik.</p></div></div><ul class="cc-ev">${e.items.map((x) => `<li class="${x.lvl}">${esc(x.text)}${x.fix && ed ? `<button data-fix="${x.fix}">Javítsd</button>` : ""}</li>`).join("")}</ul><button class="btn btn-block" data-ask="Értékeld részletesen a ${esc(p.id)} műveletet: mi a leggyengébb pontja, és mit javítanál?">PRAETOR véleménye</button>`; }
  if (ui.tab === "adat") h = ed ? `${fld("Név", inp("name", p.name))}${fld("Fajta", sel("kind", Object.entries(M.KINDS), p.kind))}${fld("Saját megnevezés a fajtára", inp("kindName", p.kindName, `placeholder="${esc(M.KINDS[p.kind])}" maxlength="50"`))}<div class="cc-2">${fld("Nap", inp("date", p.date, 'type="date"'))}${fld("Kezdés", inp("time", p.time, 'type="time"'))}</div>${fld("Helyszín", inp("place", p.place))}${fld("Kockázat", sel("risk", M.RISKS, p.risk))}<div class="cc-2">${fld("Rádiócsatorna", inp("channel", p.channel))}${fld("Tartalék csatorna", inp("backupChannel", p.backupChannel))}</div>${fld("Cél", `<textarea data-k="goal" rows="3">${esc(p.goal)}</textarea>`)}${fld("Megjegyzés", `<textarea data-k="notes" rows="3">${esc(p.notes)}</textarea>`)}<h4>Célkitűzések</h4>${p.objectives.map((o) => `<div class="cc-li"><input data-l="objectives" data-i="${o.id}" data-k="text" value="${esc(o.text)}"><button data-del="objectives" data-i="${o.id}" aria-label="Törlés">×</button></div>`).join("")}<button class="btn btn-sm" data-add="objectives">+ Célkitűzés</button><h4>Mentés és másolás</h4><div class="cc-bt"><button class="btn btn-sm" data-x="copy">Másolat készítése</button><button class="btn btn-sm" data-x="sab">Mentés sablonként</button><button class="btn btn-danger btn-sm" data-x="del">Művelet törlése</button></div>` : `<dl class="cc-dl">${[["Cél", p.goal], ["Helyszín", p.place], ["Rádió", `${p.channel}. csatorna, tartalék: ${p.backupChannel}.`], ["Megjegyzés", p.notes], ["Eredmény", p.result]].filter((x) => x[1]).map((x) => `<dt>${x[0]}</dt><dd>${esc(x[1])}</dd>`).join("")}</dl>`;
  if (ui.tab === "emb") h = `<datalist id="beo-l">${BEO.map((b) => `<option value="${b}">`).join("")}</datalist><datalist id="feg-l">${FEGY.map((b) => `<option value="${b}">`).join("")}</datalist>` + p.people.map((x) => { const q = PP.find((y) => y.usssId === x.usssId); return `<details class="cc-p" data-d="${x.id}" ${ui.open === x.id ? "open" : ""}><summary><b>${esc(M.who(p, x.id))}</b><span>${esc(x.vip ? "Védett személy" : x.role || "Nincs beosztás")}</span></summary>${ed ? `${fld("Ember", `<select data-l="people" data-i="${x.id}" data-k="usssId">${opt([["", x.usssId ? "Nincs megadva" : x.name], ...PP.map((y) => [y.usssId, `${y.name} (${y.usssId})`])], x.usssId)}</select>`)}<div class="cc-2">${fld("Hívójel", `<input data-l="people" data-i="${x.id}" data-k="call" value="${esc(x.call)}">`)}${fld("Beosztás", `<input list="beo-l" data-l="people" data-i="${x.id}" data-k="role" value="${esc(x.role)}" placeholder="Válassz vagy írj be">`)}</div><div class="cc-2">${fld("Fegyver", `<input list="feg-l" data-l="people" data-i="${x.id}" data-k="weapon" value="${esc(x.weapon)}">`)}${fld("Csapat", `<input data-l="people" data-i="${x.id}" data-k="team" value="${esc(x.team)}">`)}</div>${fld("Feladat", `<textarea data-l="people" data-i="${x.id}" data-k="task" rows="2">${esc(x.task)}</textarea>`)}<button class="btn btn-danger btn-sm" data-del="people" data-i="${x.id}">Kivétel a műveletből</button>` : `<p>${esc(x.task)}</p>`}${q ? `<p class="cc-why">${esc(q.position)}${x.why ? ` · ${esc(x.why)}` : ""}</p>` : ""}</details>`; }).join("") + (ed ? `<div class="cc-bt"><button class="btn btn-sm" data-add="people">+ Ember</button><button class="btn btn-sm" data-add="vip">+ Védett személy</button><button class="btn btn-sm" data-x="fill">Üres helyek betöltése</button></div>` : "");
  if (ui.tab === "konv") h = `${ed ? `<div class="cc-2">${fld("Sebesség, km/h", inp("convoy.speed", p.convoy.speed, 'inputmode="numeric"'))}${fld("Követési távolság, m", inp("convoy.gap", p.convoy.gap, 'inputmode="numeric"'))}</div><div class="cc-bt">${Object.keys(KSAB).map((k) => `<button class="btn btn-sm" data-size="${k}">${k} konvoj</button>`).join("")}<button class="btn btn-sm" data-x="seat">Ültetés magától</button></div>` : ""}<div class="cc-cars">${p.convoy.cars.map((c, i) => `<details class="cc-p" data-d="${c.id}" ${ui.open === c.id ? "open" : ""}><summary><i style="background:${c.t === "limo" ? "#d2ae52" : AUTO[c.t][3]}"></i><b>${i + 1}. ${esc(c.name)}</b><span>${c.seats.filter(Boolean).length}/${c.seats.length} hely</span></summary><p class="cc-why">${AUTO[c.t][4]}</p>${c.seats.map((s, k) => fld(AUTO[c.t][1][k] || `${k + 1}. hely`, ed ? `<select data-seat="${c.id}" data-i="${k}">${opt(team, s)}</select>` : `<b>${esc(M.who(p, s) || "Üres")}</b>`)).join("")}${ed ? `${fld("Rendszám", `<input data-car="${c.id}" value="${esc(c.plate)}">`)}${fld("Elnevezés", `<input data-cn="${c.id}" maxlength="50" value="${esc(c.name)}">`)}<div class="cc-bt"><button class="btn btn-sm" data-hely="1" data-i="${c.id}">+ Hely</button><button class="btn btn-sm" data-hely="-1" data-i="${c.id}">− Hely</button><button class="btn btn-sm" data-mv="-1" data-i="${c.id}">Előrébb</button><button class="btn btn-sm" data-mv="1" data-i="${c.id}">Hátrébb</button><button class="btn btn-danger btn-sm" data-dc="${c.id}">Törlés</button></div>` : ""}</details>`).join("")}</div>${ed ? fld("Jármű hozzáadása", `<select data-ac><option value="">Válassz…</option>${opt(Object.entries(AUTO).map(([k, v]) => [k, v[0]]))}</select>`) : ""}`;
  if (ui.tab === "faz") h = `<ol class="cc-ph">${p.phases.map((f, i) => `<li class="${i < p.phase ? "done" : i === p.phase && p.status !== "TERV" ? "now" : ""}">${ed ? `<span class="cc-hh">H<input data-l="phases" data-i="${f.id}" data-k="at" value="${f.at}" inputmode="numeric" aria-label="Perc H-hoz képest"></span><input data-l="phases" data-i="${f.id}" data-k="text" value="${esc(f.text)}" aria-label="Fázis"><button data-del="phases" data-i="${f.id}" aria-label="Törlés">×</button>` : `<span class="cc-hh">H${M.clock(f.at)}</span><span>${esc(f.text)}</span>`}</li>`).join("")}</ol>${ed ? `<p class="cc-why">A szám: hány perccel a kezdés (H) előtt vagy után.</p><button class="btn btn-sm" data-add="phases">+ Fázis</button>` : ""}<h4>Ellenőrzőlista</h4>${p.checks.map((c) => `<label class="cc-ck"><input type="checkbox" data-ck="${c.id}" ${c.ok ? "checked" : ""} ${ed ? "" : "disabled"}><span>${esc(c.text)}${c.own ? `<small>${esc(M.who(p, c.own))}</small>` : ""}</span>${ed ? `<button data-del="checks" data-i="${c.id}" aria-label="Törlés">×</button>` : ""}</label>`).join("")}${ed ? `<div class="cc-li"><input id="ck-n" placeholder="Új ellenőrzőpont"><button data-x="ck">Hozzáad</button></div>` : ""}`;
  if (ui.tab === "ter" && ui.tool === "cso" && ed) h = groupPane(p); else if (ui.tab === "ter") { const r = p.draw.find((x) => x.id === ui.sel), L = r && r.k === "ut" ? lineLength(r.pts) : 0; h = `${r ? `<div class="cc-selbox"><h4>${esc(r.n || "Kijelölt rajz")}</h4>${ed ? `${fld("Név", `<input data-r="n" value="${esc(r.n)}">`)}${r.k === "ut" ? fld("Fajta", `<select data-r="t">${opt(Object.entries(UTV).map(([k, v]) => [k, v[0]]), r.t)}</select>`) : r.k === "jel" ? fld("Fajta", `<select data-r="t">${opt(Object.entries(JEL).map(([k, v]) => [k, v[0]]), r.t)}</select>`) : r.k === "kor" ? fld("Sugár, m", `<input data-r="r" inputmode="numeric" value="${r.r}">`) : ""}${fld("Szín", `<input type="color" data-r="c" value="${esc(/^#[0-9a-f]{6}$/i.test(r.c) ? r.c : "#d2ae52")}">`)}${r.k === "zona" || r.k === "kor" ? `<label class="cc-ck"><input type="checkbox" data-r="tilt" ${r.tilt ? "checked" : ""}><span>Az útvonalak kerüljék el</span></label>` : ""}${fld("Megjegyzés", `<input data-r="note" maxlength="200" value="${esc(r.note || "")}">`)}${fld("Felelős", `<select data-r="own">${opt(owners(p), r.own)}</select>`)}<details class="cc-p" ${r.fz?.length ? "open" : ""}><summary><b>Mikor látszik</b><span>${r.fz?.length ? `${r.fz.length} fázisban` : "Végig"}</span></summary>${phaseChecks(p, [r])}</details>` : ""}${L ? `<p class="cc-why">${fmtDist(L)}, ${p.convoy.speed} km/h mellett ${fmtTime(M.travel(L, p.convoy.speed))}.${r.common ? ` ${r.common}%-ban közös a fő útvonallal.` : ""}</p>` : r.pts.length === 1 ? `<p class="cc-why">${esc(nearestPlace(r.pts[0]).name)} közelében (X ${Math.round(r.pts[0][0])}, Y ${Math.round(r.pts[0][1])})${szektor(r.pts[0]) ? `, ${szektor(r.pts[0])} szektor` : ""}</p>` : ""}${ed ? `<div class="cc-bt">${r.k === "ut" && p.convoy.route !== r.id ? `<button class="btn btn-sm" data-x="conv">Ezen menjen a konvoj</button>` : ""}${r.k === "ut" ? `<button class="btn btn-gold btn-sm" data-rp="${r.id}">Szerkesztés a tervezőben</button>` : ""}<button class="btn btn-sm" data-x="rdup">Másolat</button><button class="btn btn-danger btn-sm" data-x="rdel">Törlés</button></div>` : ""}${points(r, ed)}</div>` : `<p class="cc-why">Koppints egy rajzra a térképen vagy a listában.</p>`}${ed ? `` : ""}<h4>Rajzok (${DR.length}${DR.length < p.draw.length ? ` a fázisban, összesen ${p.draw.length}` : ""})</h4>${DR.map((x) => `<div class="cc-drw"><button class="cc-dr ${x.id === ui.sel ? "on" : ""}" data-sel="${x.id}"><i style="background:${x.c}"></i><span>${esc(x.n || { zona: "Zóna", kor: "Kör", nyil: "Nyíl" }[x.k] || "Rajz")}</span><small>${x.k === "ut" ? fmtDist(lineLength(x.pts)) : x.own ? esc(M.who(p, x.own)) : ""}</small></button>${ed ? `<button class="rp-x" data-xr="${x.id}" aria-label="${esc(x.n || "Rajz")} törlése">×</button>` : ""}</div>`).join("")}${ed && p.draw.length ? `<button class="btn btn-danger btn-sm" data-x="alldel">Minden rajz törlése</button>` : ""}`; }
  if (ui.tab === "tart") h = p.conting.map((c) => `<div class="cc-ct">${ed ? `<div class="cc-li"><input data-l="conting" data-i="${c.id}" data-k="case" value="${esc(c.case)}"><button data-del="conting" data-i="${c.id}" aria-label="Törlés">×</button></div><textarea data-l="conting" data-i="${c.id}" data-k="action" rows="4">${esc(c.action)}</textarea>` : `<b>${esc(c.case)}</b><p>${esc(c.action)}</p>`}</div>`).join("") + (ed ? `<button class="btn btn-sm" data-add="conting">+ Eset</button>` : "");
  if (ui.tab === "nap") h = `<div class="cc-log">${M.log(p.id).map((l) => `<div class="${l.kind}"><time>${new Date(l.at).toLocaleTimeString("hu-HU")}</time><span>${esc(l.text)}</span><small>${esc(l.by)}</small></div>`).join("") || `<p class="text-low">Még üres.</p>`}</div>${p.status !== "LEZART" ? `<div class="cc-li"><input id="lg-t" placeholder="Bejegyzés a naplóba"><button data-x="log">Beír</button></div>` : ""}`;
  el.innerHTML = h; el.scrollTop = y;
}
const QUICK = ["Haladj a megjelölt pontra", "Tartsd a pozíciót", "Biztosítsd a területet", "Vonulj vissza a gyülekezőpontra", "Jelentsd a helyzeted"];
function command(p) {
  const U = M.units(p.id), O = M.orders(p.id), mine = U.filter((u) => u.usssId && u.usssId === M.me()), ed = canEdit() && p.status !== "LEZART", on = p.status !== "LEZART", old = (d) => { const s = Math.round((Date.now() - new Date(d)) / 1000); return s < 60 ? `${s} mp` : `${Math.floor(s / 60)} p`; };
  const my = mine.map((u) => { const mo = O.filter((o) => o.to === u.id && (o.ack === "KIADVA" || o.ack === "VETTE")); return `<section class="cc-me"><h4>Az én egységem: ${esc(u.name)}</h4><div class="cc-sts">${Object.entries(M.UNIT).map(([k, v]) => `<button data-st="${k}" data-u="${u.id}" class="${u.st === k ? "on" : ""}" style="--c:${v[1]}">${v[0]}</button>`).join("")}</div>${mo.map((o) => `<div class="cc-or new"><b>${esc(o.text)}</b><small>${esc(o.by)}, ${old(o.at)}</small><div class="cc-bt">${o.ack === "KIADVA" ? `<button class="btn btn-gold btn-sm" data-ack="VETTE" data-i="${o.id}">Vettem</button>` : ""}<button class="btn btn-sm" data-ack="KESZ" data-i="${o.id}">Végrehajtva</button><button class="btn btn-danger btn-sm" data-ack="NEM" data-i="${o.id}">Nem megy</button></div></div>`).join("")}<button class="btn btn-sm" data-pos="${u.id}">Helyem megadása a térképen</button></section>`; }).join("");
  return `${on ? my : ""}${ed ? `<section><h4>Parancs ${ui.picked.size ? `(${ui.picked.size} egységnek)` : ""}</h4><p class="cc-why">${ui.picked.size ? U.filter((u) => ui.picked.has(u.id)).map((u) => esc(u.name.split(" – ")[0])).join(", ") : "Jelöld ki az egységeket a listában vagy a térképen."}</p><div class="cc-bt">${QUICK.map((q) => `<button class="btn btn-sm" data-q="${q}">${q}</button>`).join("")}</div><textarea id="or-t" rows="2" placeholder="Parancs szövege">${esc(ui.orderText)}</textarea><div class="cc-bt"><button class="btn btn-sm" data-x="pt">${ui.orderAt ? `Célpont: ${esc(nearestPlace(ui.orderAt).name)}` : "Célpont a térképen"}</button><button class="btn btn-gold btn-sm" data-x="send" ${ui.picked.size ? "" : "disabled"}>Kiadás</button></div></section>` : ""}
    <section><h4>Egységek <button class="cc-lk" data-x="all">${ui.picked.size ? "Kijelölés törlése" : "Mind"}</button></h4>${U.map((u) => `<div class="cc-un ${ui.picked.has(u.id) ? "on" : ""}" style="--c:${M.UNIT[u.st][1]}"><button data-pick="${u.id}"><b>${esc(u.name)}</b><span>${M.UNIT[u.st][0]} · ${esc(nearestPlace([u.x, u.y]).name)} · ${old(u.at)}</span></button>${ed ? `<select data-us="${u.id}" aria-label="Állapot">${opt(Object.entries(M.UNIT).map(([k, v]) => [k, v[0]]), u.st)}</select>` : ""}<button data-fo="${u.id}" aria-label="Mutasd a térképen">⌖</button></div>`).join("") || `<p class="cc-why">Nincs egység.</p>`}</section>
    <section><h4>Célkitűzések</h4>${p.objectives.map((o) => `<div class="cc-ob ${o.state === "kész" ? "ok" : o.state === "sikertelen" ? "bad" : ""}"><span>${esc(o.text)}</span>${ed ? `<button data-ob="kész" data-i="${o.id}">Kész</button><button data-ob="sikertelen" data-i="${o.id}">Nem sikerült</button>` : ""}</div>`).join("")}</section>
    <section><h4>Fázisok</h4>${p.phases.map((f, i) => `<button class="cc-fz ${i < p.phase ? "done" : i === p.phase ? "now" : ""}" ${ed ? `data-ph="${i}"` : "disabled"}><span>H${M.clock(f.at)}</span>${esc(f.text)}</button>`).join("")}</section>
    <section><h4>Parancsok</h4>${O.slice(0, 25).map((o) => `<div class="cc-or"><b>${esc(o.text)}</b><small>${esc(o.toName)} · ${old(o.at)}</small><em style="color:${M.ACK[o.ack][1]}">${M.ACK[o.ack][0]}</em></div>`).join("") || `<p class="cc-why">Még nem ment ki parancs.</p>`}</section>`;
}
/* ---- saját képek: feltöltés gombbal, beillesztéssel vagy ráhúzással ---- */
async function newImage(file) { const id = ui.id; toast("A kép feldolgozása…"); const k = await addImage(id, file); if (k && ui?.id === id) { ui.tab = "kep"; fresh(); board(k); } }
const board = (k) => openBoard(ui.id, k, { ed: canEdit() && plan().status !== "LEZART", done: () => ui && fresh() });
function kepAct(d) {
  if (d.kep === "uj") return pickFile(newImage); if (d.kep === "nyit") return board(d.i);
  const k = plan().kepek.find((x) => x.id === d.i); if (d.kep === "del") ask("Kép törlése", `${k?.n || "A kép"} és a ráírt ${k?.draw.length || 0} rajz mindenkinél törlődik. Nem visszavonható.`, () => { dropImage(ui.id, d.i); fresh(); toast("Kép törölve"); });
}
const mayDrop = () => ui && document.contains(ui.box) && canEdit() && plan()?.status !== "LEZART" && !document.querySelector(".modal-overlay");
window.addEventListener("paste", (e) => { if (!mayDrop() || boardOpen() || /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName)) return; const f = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type)); if (f) { e.preventDefault(); newImage(f); } });
window.addEventListener("dragover", (e) => { if (mayDrop() && [...(e.dataTransfer?.types || [])].includes("Files")) e.preventDefault(); });
window.addEventListener("drop", (e) => { const f = e.dataTransfer?.files?.[0]; if (!f || !mayDrop()) return; e.preventDefault(); if (!boardOpen()) newImage(f); });
async function paneClick(e) {
  const b = e.target.closest("button,summary"); if (!b) return; const d = b.dataset, p = plan();
  if (b.tagName === "SUMMARY") { const i = b.parentElement.dataset.d; ui.open = ui.open === i ? null : i; return; }
  if (d.kep) return kepAct(d);
  if (d.ask) return window.dispatchEvent(new CustomEvent("argus", { detail: d.ask }));
  if (d.st) { M.setUnit(d.u, { st: d.st }); return fresh(); } if (d.ack) { M.ack(d.i, d.ack); return fresh(); }
  if (d.pos) { ui.pick = (w) => { M.setUnit(d.pos, { x: Math.round(w[0]), y: Math.round(w[1]) }); fresh(); }; return tools(); }
  if (d.pick) { ui.picked.has(d.pick) ? ui.picked.delete(d.pick) : ui.picked.add(d.pick); pane(); return ui.map.redraw(); } if (d.fo) return focusUnit(d.fo);
  if (d.q) { ui.orderText = d.q; if (d.q.startsWith("Haladj") && !ui.orderAt) { ui.pick = (w) => { ui.orderAt = w; pane(); }; tools(); } if (d.q.startsWith("Vonulj")) ui.orderAt = p.draw.find((r) => r.t === "gyul")?.pts[0] || ui.orderAt; return pane(); }
  if (d.ob) { const o = p.objectives.find((x) => x.id === d.i); o.state = o.state === d.ob ? "nyitott" : d.ob; M.savePlan(p); M.note(p.id, `Cél: ${o.text} – ${o.state}`, "fazis"); return fresh(); } if (d.ph) { M.setPhase(p, +d.ph); return fresh(); }
  if (d.via) return edit((q) => { const r = q.draw.find((x) => x.id === ui.sel), way = wayOf(r); way.splice(+d.via, 1); r.via = way.slice(1, -1); r.pts = r.free ? way : through(way, optsOf(q, r)); });
  if (d.xr) { toast("Törölve. A Visszavonás gombbal visszahozható."); return edit((q) => { q.draw = q.draw.filter((r) => r.id !== d.xr); if (ui.sel === d.xr) ui.sel = null; }); }
  if (d.g) return groupAct(d.g); if (d.rp || d.rx) return rpAct(d, p);
  if (d.sel) { ui.sel = d.sel; const r = p.draw.find((x) => x.id === d.sel); ui.map.fit(r.k === "kor" ? allPts({ draw: [r] }) : r.pts, 1.7); return pane(); }
  if (d.fix) { await loadGeo(); return edit((q) => fix(q, d.fix)); }
  if (d.del) return edit((q) => { if (d.del === "people") { q.people = q.people.filter((x) => x.id !== d.i); q.convoy.cars.forEach((c) => (c.seats = c.seats.map((s) => (s === d.i ? "" : s)))); } else q[d.del] = q[d.del].filter((x) => x.id !== d.i); });
  if (d.add) return edit((q) => { const i = newId("X"); if (d.add === "people" || d.add === "vip") { q.people.push({ id: i, usssId: "", name: d.add === "vip" ? "Védett személy" : "Új résztvevő", call: "", role: "", team: "", task: "", weapon: "", vip: d.add === "vip" }); ui.open = i; } if (d.add === "phases") q.phases.push({ id: i, at: (q.phases.at(-1)?.at ?? -10) + 10, text: "Új fázis", done: "" }); if (d.add === "objectives") q.objectives.push({ id: i, text: "Új célkitűzés", state: "nyitott" }); if (d.add === "conting") q.conting.push({ id: i, case: "Új eset", action: "" }); });
  if (d.size) return edit((q) => { q.convoy.cars = M.cars(KSAB[d.size]); q.convoy.size = d.size; M.seat(q); }); if (d.dc) return edit((q) => { q.convoy.cars = q.convoy.cars.filter((c) => c.id !== d.dc); });
  if (d.hely) return edit((q) => { const c = q.convoy.cars.find((x) => x.id === d.i); if (+d.hely > 0) c.seats.push(""); else if (c.seats.length > 1) c.seats.pop(); }); if (d.mv) return edit((q) => { const c = q.convoy.cars, i = c.findIndex((x) => x.id === d.i), j = i + +d.mv; if (j >= 0 && j < c.length) [c[i], c[j]] = [c[j], c[i]]; });
  const val = (i) => document.getElementById(i)?.value.trim() || "";
  switch (d.x) {
    case "all": ui.picked = ui.picked.size ? new Set() : new Set(M.units(p.id).map((u) => u.id)); pane(); return ui.map.redraw();
    case "pt": ui.pick = (w) => { ui.orderAt = w; pane(); }; return tools();
    case "send": if (!ui.orderText.trim()) return toast("Írd be a parancsot.", "warn"); M.order(p, [...ui.picked], ui.orderText.trim(), ui.orderAt); toast("Parancs kiadva"); ui.orderText = ""; ui.orderAt = null; ui.picked = new Set(); return fresh();
    case "log": if (val("lg-t")) { M.note(p.id, val("lg-t")); document.activeElement.blur(); fresh(); } return;
    case "ck": if (val("ck-n")) edit((q) => q.checks.push({ id: newId("L"), text: val("ck-n"), own: "", ok: false })); return;
    case "seat": return edit((q) => M.seat(q)); case "fill": return edit((q) => fillGaps(q)); case "conv": return edit((q) => { q.convoy.route = ui.sel; }); case "rdup": return edit((q) => { const r = JSON.parse(JSON.stringify(q.draw.find((x) => x.id === ui.sel))); r.id = newId("R"); delete r.auto; if (r.k !== "ut") r.pts = r.pts.map((a) => [a[0] + 25, a[1] - 25]); r.n = `${r.n || "Rajz"} 2`; q.draw.push(r); ui.sel = r.id; }); case "rdel": return edit((q) => { q.draw = q.draw.filter((r) => r.id !== ui.sel); ui.sel = null; });
    case "route": { await loadGeo(); const a = M.place(val("rt-a")), c = M.place(val("rt-b")); if (!a || !c) return toast("Adj meg két ismert helyet vagy koordinátát.", "warn"); edit((q) => M.addRoutes(q, a, c, { avoid: danger(q) })); return ui.map.fit(allPts(plan()), 1.45); }
    case "sab": { openModal(`<div class="modal-head"><h3>Mentés sablonként</h3><button class="modal-close" data-close-modal>×</button></div><form id="sb"><p class="text-low small">A sablonból új műveletet indíthatsz ugyanezzel a konvojjal, beosztással, időrenddel és rajzokkal.</p><div class="field"><label for="sb-n">A sablon neve</label><input id="sb-n" required maxlength="80" value="${esc(p.name)}"></div><div class="flex justify-between"><button type="button" class="btn" data-close-modal>Mégse</button><button class="btn btn-gold">Mentés</button></div></form>`); document.getElementById("sb").onsubmit = (ev) => { ev.preventDefault(); M.saveTemplate(p, document.getElementById("sb-n").value.trim()); closeModal(); toast("Sablon mentve. Az Új művelet ablakban találod."); }; return; }
    case "copy": { const q = JSON.parse(JSON.stringify(p)), n = M.blank(`${p.name} (másolat)`, p.kind); Object.assign(q, { id: n.id, name: n.name, status: "TERV", phase: -1, startedAt: "", endedAt: "", heldAt: "", result: "", createdAt: n.createdAt, createdBy: n.createdBy }); q.phases.forEach((f) => (f.done = "")); q.objectives.forEach((o) => (o.state = "nyitott")); q.checks.forEach((c) => (c.ok = false)); M.savePlan(q); return navigate(`${base}/${q.id}`); }
    case "del": return delPlan(p.id, () => navigate(base));
    case "alldel": return ask("Minden rajz törlése", "Az összes útvonal, jelölő és terület lekerül erről a műveletről. A Visszavonás gombbal visszahozható.", () => { ui.sel = null; edit((q) => { q.draw = []; q.convoy.route = ""; }); });
  }
}
/* Amit az útvonalak kerülnek: veszélyforrás, útzár és a „kerülendő” jelölésű területek. */
const danger = (p) => p.draw.flatMap((r) => (r.k === "jel" && r.t === "veszely" ? [{ c: r.pts[0], r: 200 }] : r.k === "jel" && r.t === "utzar" ? [{ c: r.pts[0], r: 35 }] : r.tilt ? [r.k === "kor" ? { c: r.pts[0], r: r.r } : { pts: r.pts }] : []));
export function fillGaps(q) { q.people.filter((x) => !x.vip && !x.usssId && x.role).forEach((x) => { const t = { ...q, people: q.people.filter((y) => y !== x) }; M.staff(t, [[x.role, x.call, x.team, x.task, x.weapon]]); const n = t.people.at(-1); if (n.usssId) Object.assign(x, { usssId: n.usssId, name: n.name, why: n.why }); }); }
export function fix(q, k) {
  const m = M.mainRoute(q), site = q.draw.find((r) => r.k === "jel" && (r.t === "helyszin" || r.t === "veszely"))?.pts[0] || m?.pts.at(-1) || M.place(q.place || "Városháza")?.p || [-545, -204], to = { name: q.place || nearestPlace(site).name, p: site };
  if (k === "utvonal" || k === "kerul" || k === "korhaz" || k === "biztos") { const a = m ? { name: nearestPlace(m.pts[0]).name, p: m.pts[0] } : M.place("Los Santos repülőtér"); M.addRoutes(q, a, to, { avoid: danger(q) }); }
  if (k === "gyul") { const r = route(site, nearestHospital(site).p); q.draw.push(M.shape("jel", "gyul", [r ? r.pts[Math.min(r.pts.length - 1, 4)] : [site[0] + 150, site[1]]], "Gyülekezőpont")); } if (k === "tartalek") q.conting = M.generate({ kind: "objektum", to }).conting; if (k === "emberek") { const g = M.generate({ kind: q.kind, type: q.ssoType, to, risk: q.risk, date: q.date, time: q.time }); q.people = [...q.people.filter((x) => x.vip), ...g.people.filter((x) => !x.vip)]; M.seat(q); }
}
function paneChange(e) {
  const t = e.target, d = t.dataset, v = t.type === "checkbox" ? t.checked : t.value, p = plan(); t.blur();
  if (d.us) { M.setUnit(d.us, { st: v }); return fresh(); } if (d.ck) return edit((q) => { q.checks.find((c) => c.id === d.ck).ok = v; });
  if (d.p) { const to = readXY(v); if (!to) { toast("Ezt nem tudom koordinátaként olvasni. Példa: 441.1, -982.5", "warn"); return pane(); } edit((q) => { const r = q.draw.find((x) => x.id === ui.sel); if (r) place(q, r, d.p, to); }); return ui.map.fly({ x: to[0], y: to[1] }); }
  if (d.g) return groupAct(d.g, v); if (d.fz) return edit((q) => { const s = new Set(ui.tool === "cso" ? ui.multi : [ui.sel]), ok = (i) => q.phases.some((f) => f.id === i); q.draw.filter((r) => s.has(r.id)).forEach((r) => { const l = new Set((r.fz || []).filter(ok)); v ? l.add(d.fz) : l.delete(d.fz); r.fz = [...l]; }); });
  if (d.rs || d.ro) return rpChange(d, v);
  if (d.r) return edit((q) => { const r = q.draw.find((x) => x.id === ui.sel); if (!r) return; r[d.r] = d.r === "r" ? Math.max(5, +v || 50) : v; if (d.r === "t" && r.k === "ut") r.c = UTV[v][1]; }); if (d.cn) return edit((q) => { q.convoy.cars.find((x) => x.id === d.cn).name = v.trim() || "Jármű"; });
  if (d.seat) return edit((q) => { const c = q.convoy.cars.find((x) => x.id === d.seat); if (v) q.convoy.cars.forEach((o) => (o.seats = o.seats.map((s) => (s === v ? "" : s)))); c.seats[+d.i] = v; }); if (d.car) return edit((q) => { q.convoy.cars.find((x) => x.id === d.car).plate = v; }); if ("ac" in d) return v && edit((q) => q.convoy.cars.push(...M.cars([v])));
  if (d.l) return edit((q) => { const o = q[d.l].find((x) => x.id === d.i); if (!o) return; if (d.k === "usssId") { const x = getPersonnel().find((y) => y.usssId === v); if (v && q.people.some((y) => y !== o && y.usssId === v)) return toast("Ez az ember már szerepel a műveletben.", "warn"); o.usssId = v; if (x) o.name = x.name; o.why = x ? M.fitness(x, o.role).why : ""; } else if (d.k === "at") { o.at = +String(v).replace(",", ".") || 0; q.phases.sort((a, b) => a.at - b.at); } else o[d.k] = v; });
  if (d.k) return edit((q) => { if (d.k.startsWith("convoy.")) q.convoy[d.k.slice(7)] = Math.max(1, +String(v).replace(",", ".") || 1); else q[d.k] = v; });
}

/* ================= ÚTVONALTERVEZŐ =================
   Megállók sorban, több változat egyszerre a térképen, a vonal és a megállók húzhatók, közben élőben újratervez. */
const LET = "ABCDEFGHIJKL";
const helyek = () => [...M.siteLocations(), ...hely().map((h) => ({ name: h[0], p: [h[1], h[2]] }))];
const nevHely = (w) => { const n = helyek().map((l) => ({ ...l, d: dist(l.p, w) })).sort((a, b) => a.d - b.d)[0]; return n && n.d < 45 ? { n: n.name, p: n.p } : { n: n && n.d < 600 ? `${n.name} közelében` : `${Math.round(w[0])}, ${Math.round(w[1])}`, p: [+w[0].toFixed(1), +w[1].toFixed(1)] }; };
function rpNew(r) { ui.rp = { way: r ? wayOf(r).map((q) => nevHely(q)) : [null, null], mode: r?.mode || "gyors", kerul: r ? r.kerul !== false : true, free: !!r?.free, alts: [], i: 0, id: r?.id || null, t: r?.t || (M.mainRoute(plan()) ? "tart" : "fo") }; if (r) { ui.rp.way = wayOf(r).map((q) => ({ ...nevHely(q), p: q })); rpCalc(); } }
function rpCalc(fast) {
  const R = ui.rp, w = R.way.filter(Boolean).map((s) => s.p); if (w.length < 2) { R.alts = []; return; }
  if (R.free) { const len = lineLength(w); R.alts = [{ pts: w, len, common: 0 }]; } else { const o = { mode: R.mode, avoid: R.kerul ? danger(plan()) : [] }; R.alts = variants(w, o, fast ? 1 : 3); }
  if (R.i >= R.alts.length || fast) R.i = 0;
}
const rpGo = () => { rpCalc(); tools(); if (ui.tab === "utv") pane(); ui.map.redraw(); };
function rpClick(w, s) {
  const R = ui.rp || (rpNew(), ui.rp), k = R.way.findIndex((x) => !x);
  if (k >= 0) { loadGeo().then(() => { if (ui?.rp !== R) return; R.way[k] = nevHely(w); rpGo(); }); return; }
  const h = hitTest((R.hits || []).map((x) => ({ ...x })), s[0], s[1]); if (h?.alt != null) { R.i = h.alt; pane(); ui.map.redraw(); }
}
function rpMove(k, w, s, moved) {
  const R = ui.rp;
  if (k === "down") {
    R.g = null; const n = R.way.findIndex((q) => { const a = q && ui.map.at(q.p[0], q.p[1]); return a && Math.hypot(a[0] - s[0], a[1] - s[1]) < 16; });
    if (n >= 0) R.g = { n }; else if (R.alts[R.i] && !R.way.includes(null)) { const h = hitTest((R.hits || []).filter((x) => x.alt === R.i), s[0], s[1]); if (h) { const a = R.alts[R.i].pts, at = placeOn(a, w); R.g = { uj: 1 + R.way.slice(1, -1).filter((q) => placeOn(a, q.p) < at).length }; } }
    return !!R.g;
  }
  if (!R.g) return;
  if (k === "drag") { if (R.g.uj) { R.way.splice(R.g.uj, 0, null); R.g = { n: R.g.uj }; } R.way[R.g.n] = { n: "", p: [+w[0].toFixed(1), +w[1].toFixed(1)] }; if (!R.g.at || performance.now() - R.g.at > 70) { R.g.at = performance.now(); rpCalc(true); } ui.map.redraw(); }
  if (k === "up") { const g = R.g; R.g = null; if (moved && g.n != null) { R.way[g.n] = nevHely(w); rpGo(); } else if (g.uj) rpClick(w, s); }
}
function rpDraw(m, x) {
  const R = ui.rp; R.hits = [];
  R.alts.map((a, i) => ({ a, i })).sort((p, q) => (p.i === R.i) - (q.i === R.i)).forEach(({ a, i }) => { const on = i === R.i, l = m.path(a.pts); m.stroke(l, "rgba(3,5,9,.8)", on ? 12 : 8); m.stroke(l, on ? UTV[R.t][1] : "#9aa5b8", on ? 7 : 4.5); R.hits.push({ alt: i, line: l }); });
  R.way.forEach((q, i) => { const a = q && m.at(q.p[0], q.p[1]); if (!a) return; x.beginPath(); x.arc(a[0], a[1], 12, 0, 7); x.fillStyle = i === 0 ? "#4ec98a" : i === R.way.length - 1 ? "#ff5a4d" : "#f2efe7"; x.fill(); x.lineWidth = 2.5; x.strokeStyle = "#0a0d13"; x.stroke(); x.fillStyle = "#0a0d13"; x.font = "700 12.5px Inter, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(LET[i] || i + 1, a[0], a[1] + .5); x.textBaseline = "alphabetic"; });
}
function rpPane(p, ed) {
  const R = ui.rp, idő = (l) => fmtTime(M.travel(l, p.convoy.speed));
  if (!R) { const l = p.draw.filter((r) => r.k === "ut"); return `${ed ? `<button class="btn btn-gold btn-block" data-rx="uj">Új útvonal tervezése</button>` : ""}<h4>Útvonalak (${l.length})</h4>${l.map((r) => { const L = lineLength(r.pts); return `<div class="rp-r ${r.id === p.convoy.route ? "on" : ""}"><button data-sel="${r.id}"><i style="background:${r.c}"></i><span><b>${esc(UTV[r.t]?.[0] || "Útvonal")}</b><small>${r.id === p.convoy.route ? "A konvoj ezen megy" : esc(r.n)}</small></span><em>${fmtDist(L)}<small>${idő(L)}</small></em></button>${ed ? `<button class="btn btn-sm" data-rp="${r.id}">Szerkesztés</button><button class="rp-x" data-xr="${r.id}" aria-label="Útvonal törlése">×</button>` : ""}</div>`; }).join("") || `<p class="cc-why">Még nincs útvonal.</p>`}${ed ? `<h4>Teljes útvonalcsomag</h4><p class="cc-why">Fő, tartalék, kórházi és kimenekítési útvonal egyszerre.</p>${dl()}<div class="cc-2">${fld("Honnan", `<input id="rt-a" list="pl-l">`)}${fld("Hová", `<input id="rt-b" list="pl-l" value="${esc(p.place)}">`)}</div><button class="btn btn-sm btn-block" data-x="route">Csomag tervezése</button>` : ""}`; }
  const teli = R.way.every(Boolean);
  return `${dl()}<h4>${R.id ? "Útvonal szerkesztése" : "Új útvonal"}</h4><div class="rp-way">${R.way.map((q, i) => `<div><b class="${i === 0 ? "a" : i === R.way.length - 1 ? "z" : ""}">${LET[i] || i + 1}</b><input list="pl-l" data-rs="${i}" value="${esc(q?.n || "")}" placeholder="${i === 0 ? "Indulás" : i === R.way.length - 1 ? "Cél" : "Megálló"}: név, X Y, vagy kattints" aria-label="${i + 1}. megálló">${R.way.length > 2 ? `<button data-rx="ki" data-i="${i}" aria-label="Megálló törlése">×</button>` : ""}</div>`).join("")}</div>
    <div class="cc-bt"><button class="btn btn-sm" data-rx="meg">+ Megálló</button><button class="btn btn-sm" data-rx="ford">Megfordítás</button></div>
    <div class="rp-mod" role="group" aria-label="Milyen úton menjen">${Object.entries(MOD).map(([k, v]) => `<button data-rx="mod" data-i="${k}" class="${!R.free && R.mode === k ? "on" : ""}">${v[0]}</button>`).join("")}<button data-rx="szabad" class="${R.free ? "on" : ""}">Szabad vonal</button></div>
    <label class="cc-ck"><input type="checkbox" data-ro="kerul" ${R.kerul ? "checked" : ""}><span>Kerülje a veszélyforrást, az útzárat és a kerülendő területeket</span></label>
    ${R.alts.length ? `<h4>${R.alts.length > 1 ? "Válassz változatot" : "Útvonal"}</h4>${R.alts.map((a, i) => `<button class="rp-alt ${i === R.i ? "on" : ""}" data-rx="alt" data-i="${i}"><b>${i + 1}. változat</b><span>${fmtDist(a.len)} · ${idő(a.len)}</span><small>${[a.crosses ? "Kerülendő területen megy át" : "", i && a.common ? `${a.common}%-ban közös az elsővel` : ""].filter(Boolean).join(" · ")}</small></button>`).join("")}` : teli ? `<p class="cc-why">Ezek között nem találtam utat. Próbáld a Szabad vonalat.</p>` : `<p class="cc-why">Add meg az indulást és a célt a térképen vagy névvel.</p>`}
    ${fld("Mire való?", `<select data-ro="t">${opt(Object.entries(UTV).map(([k, v]) => [k, v[0]]), R.t)}</select>`)}
    <div class="cc-bt"><button class="btn btn-gold" data-rx="ment" ${R.alts.length ? "" : "disabled"}>${R.id ? "Módosítás mentése" : "Útvonal mentése"}</button>${!R.id && R.alts.length > 1 ? `<button class="btn" data-rx="ketto">Fő és tartalék egyszerre</button>` : ""}<button class="btn" data-rx="nem">Mégse</button></div>`;
}
const dl = () => `<datalist id="pl-l">${[...new Set(helyek().map((l) => l.name))].map((n) => `<option value="${esc(n)}">`).join("")}</datalist>`;
async function rpAct(d, p) {
  await loadGeo(); const R = ui.rp;
  if (d.rp || d.rx === "uj") { const r = d.rp && p.draw.find((x) => x.id === d.rp); ui.tool = "ut"; ui.tab = "utv"; ui.sel = null; rpNew(r); if (r) ui.map.fit(r.pts, 1.5); tabs(); tools(); pane(); return ui.map.redraw(); }
  if (!R) return; const i = +d.i;
  if (d.rx === "ki") R.way.splice(i, 1); if (d.rx === "meg") R.way.splice(R.way.length - 1, 0, null); if (d.rx === "ford") R.way.reverse();
  if (d.rx === "mod") { R.mode = d.i; R.free = false; } if (d.rx === "szabad") R.free = true; if (d.rx === "alt") { R.i = i; pane(); return ui.map.redraw(); }
  if (d.rx === "nem") { ui.rp = null; ui.tool = "pan"; tools(); pane(); return ui.map.redraw(); }
  if (d.rx === "ment" || d.rx === "ketto") {
    const w = R.way.filter(Boolean), nev = `${w[0].n} – ${w.at(-1).n}`, tul = { mode: R.mode, kerul: R.kerul, free: R.free, via: w.slice(1, -1).map((q) => q.p) }; ui.rp = null; ui.tool = "pan";
    const mk = (a, t) => M.shape("ut", t, a.pts, nev, { ...tul, ...(t === "tart" && a.common ? { common: a.common } : {}) });
    edit((q) => { const old = R.id && q.draw.find((x) => x.id === R.id); if (old) { delete old.common; delete old.auto; Object.assign(old, tul, { pts: R.alts[R.i].pts, t: R.t, c: old.t === R.t ? old.c : UTV[R.t][1], n: nev }); ui.sel = old.id; } else { const uj = d.rx === "ketto" ? [mk(R.alts[R.i], "fo"), mk(R.alts[R.i ? 0 : 1], "tart")] : [mk(R.alts[R.i], R.t)]; q.draw.push(...uj); ui.sel = uj[0].id; if (uj[0].t === "fo") q.convoy.route = uj[0].id; } });
    return toast("Útvonal mentve");
  }
  rpGo();
}
async function rpChange(d, v) {
  const R = ui.rp; if (!R) return; await loadGeo();
  if (d.rs) { const xy = readXY(v), q = !String(v).trim() ? null : /^[^a-záéíóöőúüű]*$/i.test(v) && xy ? { n: `${Math.round(xy[0])}, ${Math.round(xy[1])}`, p: xy } : (() => { const h = helyek().find((l) => l.name === v) || M.place(v); return h ? { n: h.name, p: h.p } : undefined; })(); if (q === undefined) { toast(`Ezt a helyet nem ismerem: ${v}`, "warn"); return pane(); } R.way[+d.rs] = q; rpGo(); const w = R.way.filter(Boolean).map((s) => s.p); if (w.length > 1) ui.map.fit(w, 2.1); else if (q) ui.map.fly({ x: q.p[0], y: q.p[1] }); return; }
  if (d.ro === "kerul") R.kerul = v; if (d.ro === "t") R.t = v; rpGo();
}
