/* SSO NYOMOZATI RÉSZLEG – ügyek, személyek, bizonyítékok, kapcsolati tábla, idővonal, feladatok. */
import { esc, toast, openModal, closeModal, fmtDateTime, shrinkImage } from "../utils.js?v=114";
import { getPersonnel } from "../store.js?v=114";
import { hasSection, NYOM_HELY } from "../auth.js?v=114";
import { onLive } from "../live.js?v=114";
import { navigate } from "../router.js?v=114";
import * as N from "../ops/nyomozas.js?v=114";

const opt = (l, v) => l.map(([a, b]) => `<option value="${esc(a)}"${String(a) === String(v ?? "") ? " selected" : ""}>${esc(b)}</option>`).join("");
const pairs = (o) => Object.entries(o).map(([k, v]) => [k, v[0]]), same = (l) => l.map((x) => [x, x]);
const tag = ([t, c]) => `<span class="ny-tag" style="--c:${c}">${esc(t)}</span>`;
const staff = () => N.team().all.map((id) => [id, N.nameOf(id)]);
const DENIED = `<div class="denied"><div class="ic">⚠</div><h3>Hozzáférés megtagadva</h3><p class="text-low">Ehhez a részhez nincs jogosultságod.</p></div>`;
const tryIt = (f, ok) => { try { const r = f(); if (r === false) throw new Error("Nem sikerült menteni: betelt a böngésző tárhelye."); if (ok) toast(ok); return true; } catch (e) { toast(e.message, "warn"); return false; } };

/* Közös űrlap: mezők [kulcs, felirat, fajta, extra] */
function form(title, fields, v, save, del) {
  let kep = v.kep || "", friss = null;
  const f = ([k, l, t, x]) => { const a = `id="ny-${k}" name="${k}"`, val = esc(v[k] ?? ""); return `<div class="field${t === "area" || t === "kep" ? " ny-w" : ""}"><label for="ny-${k}">${l}</label>${t === "area" ? `<textarea ${a} rows="3" placeholder="${esc(x || "")}">${val}</textarea>` : t === "sel" ? `<select ${a}>${opt(x, v[k] ?? x[0]?.[0])}</select>` : t === "kep" ? `<div class="ny-kf"><div id="ny-kepbox">${kep ? `<img src="${esc(N.image(kep))}" alt="">` : "Nincs kép"}</div><button type="button" class="btn btn-sm" id="ny-kepbtn">Kép választása</button><button type="button" class="btn btn-sm" id="ny-kepx">Kép levétele</button><small>Ctrl+V-vel is beillesztheted.</small></div>` : `<input ${a} type="${t || "text"}" value="${val}" maxlength="200" placeholder="${esc(x === true ? "" : x || "")}" ${x === true ? "required" : ""}>`}</div>`; };
  const o = openModal(`<div class="modal-head"><h3>${esc(title)}</h3><button class="modal-close" data-close-modal aria-label="Bezárás">×</button></div><form id="ny-form"><div class="ny-form">${fields.map(f).join("")}</div><div class="ny-fb">${del ? `<button type="button" class="btn btn-danger" id="ny-del">Törlés</button>` : ""}<span></span><button type="button" class="btn" data-close-modal>Mégse</button><button class="btn btn-gold">Mentés</button></div></form>`);
  const box = o.querySelector("#ny-kepbox"), take = async (file) => { if (!file || !/^image\//.test(file.type)) return toast("Ez nem képfájl.", "warn"); try { friss = (await shrinkImage(file, 1100, 130000)).src; box.innerHTML = `<img src="${friss}" alt="">`; } catch { toast("Ezt a képet nem sikerült megnyitni.", "warn"); } };
  if (box) {
    o.querySelector("#ny-kepbtn").onclick = () => { const i = document.createElement("input"); i.type = "file"; i.accept = "image/*"; i.onchange = () => i.files[0] && take(i.files[0]); i.click(); };
    o.querySelector("#ny-kepx").onclick = () => { kep = ""; friss = null; box.textContent = "Nincs kép"; };
    o.addEventListener("paste", (e) => { const q = [...(e.clipboardData?.files || [])].find((x) => /^image\//.test(x.type)); if (q) { e.preventDefault(); take(q); } });
  }
  const d = o.querySelector("#ny-del"); if (d) d.onclick = () => { if (!d.dataset.ok) { d.dataset.ok = 1; d.textContent = "Biztosan törlöd?"; return; } if (tryIt(del, "Törölve.")) { closeModal(); redraw(); } };
  o.querySelector("form").onsubmit = (e) => {
    e.preventDefault(); const r = Object.fromEntries(new FormData(e.target)); Object.keys(r).forEach((k) => (r[k] = r[k].trim()));
    if (tryIt(() => { if (box) r.kep = friss ? N.saveImage(friss) : kep; const q = save(r); if (box) N.purge(); return q; }, "Mentve.")) { closeModal(); redraw(); }
  };
  o.querySelector("input,textarea,select")?.focus();
}

let redraw = () => {};
/* Más ember módosítása azonnal látszik, de gépelés, húzás és nyitott űrlap közben nem ugrik el semmi. */
function follow(box, draw) {
  redraw = draw; let timer = 0; const probe = box.firstElementChild, off = onLive((t, k) => {
    if (!probe.isConnected) return off(); if (t === "session" && !hasSection("nyomozas")) { off(); box.innerHTML = DENIED; return; }
    if (t !== "change" || !k.some((x) => /^(sso_nyom|personnel)/.test(x))) return;
    if (timer) return; timer = setInterval(() => { const a = document.activeElement; if (!probe.isConnected) return clearInterval(timer); if (B?.d || document.getElementById("modal-overlay") || (box.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName))) return; clearInterval(timer); timer = 0; if (probe.isConnected) { off(); draw(); } }, 250);
  });
  box._off?.(); box._off = off;
}

/* ================= Kezdőlap ================= */
let F = { q: "", st: "nyitott" };
export function renderNyomozas(box) {
  if (!hasSection("nyomozas")) { box.innerHTML = DENIED; return; }
  const all = N.cases(), T = N.team(), man = N.canManage(), mine = all.filter((c) => c.status !== "LEZART").flatMap((c) => c.tasks.filter((t) => !t.done && t.who === N.me()).map((t) => ({ t, c }))), late = all.filter((c) => c.status !== "LEZART").flatMap((c) => c.tasks.filter(N.late)).length;
  const kartya = (id, cim, x = "") => { const p = N.person(id); return `<div class="ny-p"><b>${esc(N.nameOf(id))}</b><span>${esc(cim)}</span><small>${esc(id)}${p ? "" : " · nincs az állományban"}</small>${x}</div>`; };
  const free = getPersonnel().filter((p) => !T.all.includes(p.usssId));
  box.innerHTML = `<div class="ny"><header class="ny-h"><div><div class="eyebrow">SSO · ZÁRT RÉSZLEG</div><h2>Nyomozati részleg</h2><p>Az itt lévő ügyeket csak a lent felsorolt emberek látják.</p></div><button class="btn btn-gold" id="ny-uj">Új ügy</button></header>
    <div class="ny-n"><div><b>${all.filter((c) => c.status !== "LEZART").length}</b>folyamatban</div><div><b>${all.filter((c) => c.prio === "K" && c.status !== "LEZART").length}</b>kritikus</div><div><b>${mine.length}</b>a te feladatod</div><div class="${late ? "bad" : ""}"><b>${late}</b>lejárt határidő</div></div>
    ${mine.length ? `<section class="ny-s"><h3>A te feladataid</h3>${mine.map(({ t, c }) => `<a class="ny-r ${N.late(t) ? "bad" : ""}" href="#/nyomozas/${esc(c.id)}" data-tab="feladat"><b>${esc(t.text)}</b><span>${esc(c.no)} ${esc(c.name)}${t.due ? ` · ${esc(t.due)}` : ""}</span></a>`).join("")}</section>` : ""}
    <div class="ny-f"><input id="ny-q" type="search" placeholder="Keresés ügyre, személyre, rendszámra, bizonyítékra" aria-label="Keresés" value="${esc(F.q)}"><select id="ny-st" aria-label="Állapot">${opt([["nyitott", "Folyamatban lévők"], ["mind", "Minden ügy"], ...pairs(N.STATUS)], F.st)}</select></div>
    <div class="ny-g" id="ny-lista"></div>
    <section class="ny-s"><h3>Akik hozzáférnek <span>${T.seats.length} / ${NYOM_HELY} kijelölt hely foglalt</span></h3><div class="ny-pg">${T.fix.map((id) => kartya(id, id === "USSS-118" ? "SSO parancsnok" : N.person(id).position)).join("")}</div>
      <h4>Kijelölt helyek</h4><div class="ny-pg">${T.seats.map((id) => kartya(id, N.person(id)?.position || "Nyomozó", man ? `<button class="btn btn-sm" data-ki="${esc(id)}">Hely elvétele</button>` : "")).join("")}${Array.from({ length: Math.max(0, NYOM_HELY - T.seats.length) }, (_, i) => `<div class="ny-p ures"><b>Szabad hely</b>${man && !i ? `<select id="ny-hely" aria-label="Kit veszel fel?">${opt([["", "Válassz embert"], ...free.map((p) => [p.usssId, `${p.name} · ${p.position}`])], "")}</select>` : ""}</div>`).join("")}</div>
      <p class="ny-why">${man ? "Az elnök, az alelnök és a kabinetfőnök a tisztségével együtt kapja meg és veszíti el a hozzáférést." : "Helyet csak az SSO parancsnoka oszthat."}</p></section></div>`;
  const list = () => {
    const q = F.q.toLowerCase(), l = all.filter((c) => (F.st === "mind" || (F.st === "nyitott" ? c.status !== "LEZART" : c.status === F.st)) && (!q || JSON.stringify([c.no, c.name, c.type, c.goal, c.theory, c.persons, c.evid, c.nodes, c.ev, c.tasks]).toLowerCase().includes(q))).sort((a, b) => "KMNA".indexOf(a.prio) - "KMNA".indexOf(b.prio) || b.mod.localeCompare(a.mod));
    box.querySelector("#ny-lista").innerHTML = l.map((c) => `<a class="ny-c" style="--c:${N.PRIO[c.prio][1]}" href="#/nyomozas/${esc(c.id)}"><div class="ny-ct"><span class="cc-id">${esc(c.no)}</span>${tag(N.STATUS[c.status])}</div><h3>${esc(c.name)}</h3><p>${esc(c.type)} · ${N.PRIO[c.prio][0].toLowerCase()} fontosság</p><p>Vezető: ${esc(N.nameOf(c.lead))}</p><footer>${c.persons.length} személy · ${c.evid.length} bizonyíték · ${c.tasks.filter((t) => !t.done).length} nyitott feladat</footer></a>`).join("") || `<p class="ny-ures">${all.length ? "Erre a szűrésre nincs találat." : "Még nincs ügy. Nyisd meg az elsőt az Új ügy gombbal."}</p>`;
  }; list();
  box.querySelector("#ny-q").oninput = (e) => { F.q = e.target.value; list(); }; box.querySelector("#ny-st").onchange = (e) => { F.st = e.target.value; list(); };
  box.querySelector("#ny-uj").onclick = () => { let c; form("Új ügy", [["name", "Az ügy neve", "text", true], ["type", "Fajta", "sel", same(N.TYPES)], ["prio", "Fontosság", "sel", pairs(N.PRIO)], ["lead", "Vezető nyomozó", "sel", staff()], ["due", "Határidő", "date"], ["goal", "Mit kell kideríteni?", "area", "Mi a gyanú, mi indította az ügyet, mit kell bizonyítani"]], { prio: "N", lead: N.me() }, (r) => { c = N.create(r); setTimeout(() => navigate(`/nyomozas/${c.id}`)); }); };
  box.firstElementChild.onclick = (e) => { const b = e.target.closest("[data-ki]"); if (e.target.closest("[data-tab]")) tab = "feladat"; if (!b) return; if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = "Biztosan?"; return; } if (tryIt(() => N.dropSeat(b.dataset.ki), "A hely felszabadult.")) renderNyomozas(box); };
  const h = box.querySelector("#ny-hely"); if (h) h.onchange = () => { if (h.value && tryIt(() => N.addSeat(h.value), "Megkapta a hozzáférést.")) renderNyomozas(box); };
  follow(box, () => { const y = scrollY; renderNyomozas(box); scrollTo(0, y); });
}

/* ================= Egy ügy ================= */
const TABS = [["attekintes", "Áttekintés"], ["szemely", "Személyek"], ["biz", "Bizonyítékok"], ["tabla", "Kapcsolati tábla"], ["ido", "Idővonal"], ["feladat", "Feladatok"], ["naplo", "Napló"]];
let tab = "attekintes", utolso = "";
const FP = (v = {}) => [["name", "Név", "text", true], ["alias", "Becenév, álnév"], ["role", "Szerepe az ügyben", "sel", same(N.ROLES)], ["danger", "Veszélyesség", "sel", pairs(N.DANGER)], ["org", "Szervezet, banda"], ["job", "Foglalkozás"], ["phone", "Telefonszám"], ["plate", "Jármű, rendszám"], ["addr", "Lakcím, szokásos hely"], ["st", "Állapot", "sel", same(["Szabadlábon", "Megfigyelés alatt", "Körözött", "Őrizetben", "Együttműködik", "Elhunyt"])], ["note", "Megjegyzés", "area", "Külső jegyek, szokások, előélet"], ["kep", "Fénykép", "kep"]];
const FE = () => [["title", "Megnevezés", "text", true], ["type", "Fajta", "sel", same(N.EVID)], ["rel", "Mennyire biztos?", "sel", [["1", N.REL[1][0]], ["2", N.REL[2][0]], ["3", N.REL[3][0]], ["0", N.REL[0][0]]]], ["src", "Honnan származik?"], ["date", "Dátum", "date"], ["time", "Időpont", "time"], ["place", "Helyszín"], ["note", "Leírás", "area", "Mit bizonyít, hogyan került hozzátok"], ["kep", "Kép", "kep"]];
const FT = () => [["text", "Feladat", "text", true], ["who", "Felelős", "sel", [["", "Nincs kijelölve"], ...staff()]], ["due", "Határidő", "date"]];
const FV = () => [["text", "Mi történt?", "text", true], ["date", "Dátum", "date"], ["time", "Időpont", "time"]];
const FN = () => [["label", "Megnevezés", "text", true], ["k", "Fajta", "sel", pairs(N.NODES)]];
const FL = () => [["label", "Mi köti össze őket?", "text", "például: tőle vette a fegyvert"], ["st", "Mennyire biztos?", "sel", [["biztos", "Biztos kapcsolat"], ["gyanu", "Csak gyanú"]]]];
const MEZO = { persons: ["személy", FP], evid: ["bizonyíték", FE], tasks: ["feladat", FT], ev: ["esemény", FV], nodes: ["tábla elem", FN], links: ["kapcsolat", FL] };
function open(cid, list, id, pre = {}) {
  const c = N.getCase(cid), r = id ? c[list].find((x) => x.id === id) : pre; if (!r) return;
  const [n, f] = MEZO[list]; form(id ? `${n[0].toUpperCase() + n.slice(1)} szerkesztése` : `Új ${n}`, f(), r, (v) => { if (list === "ev" && !v.date) throw new Error("Add meg a dátumot."); N.put(cid, list, { ...(id ? { id } : pre), ...v }); }, id ? () => N.drop(cid, list, id) : null);
}
const ma = () => new Date().toLocaleDateString("sv-SE");

const PANE = {
  attekintes(c) {
    const g = N.gaps(c); return `<div class="ny-2"><div><section class="ny-s"><h3>Mit kell kideríteni?</h3><p class="ny-txt">${esc(c.goal || "Még nincs leírva.")}</p><h3>Jelenlegi feltételezés</h3><p class="ny-txt">${esc(c.theory || "Még nincs leírva.")}</p><button class="btn btn-sm" data-a="alap">Szerkesztés</button></section>
      <section class="ny-s"><h3>Nyomozócsapat</h3><div class="ny-cs">${N.team().all.map((id) => `<label class="${id === c.lead ? "on" : ""}"><input type="checkbox" data-cs="${esc(id)}" ${id === c.lead || c.team.includes(id) ? "checked" : ""} ${id === c.lead ? "disabled" : ""}>${esc(N.nameOf(id))}${id === c.lead ? " (vezető)" : ""}</label>`).join("")}</div></section></div>
      <div><section class="ny-s"><h3>Állapot</h3><select data-st aria-label="Állapot">${opt(pairs(N.STATUS), c.status)}</select><p class="ny-why">Megnyitva: ${fmtDateTime(c.open)}<br>Utolsó változás: ${fmtDateTime(c.mod)}${c.due ? `<br>Határidő: ${esc(c.due)}` : ""}</p></section>
      <section class="ny-s"><h3>Ami még hiányzik</h3>${g.length ? `<ul class="ny-gap">${g.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : `<p>Az ügy minden része ki van töltve.</p>`}</section>
      <section class="ny-s"><h3>Továbbvitel</h3><div class="ny-bt"><button class="btn btn-sm" data-a="jelentes">Jelentés másolása</button><button class="btn btn-sm" data-a="bevetes">SSO-bevetés tervezése</button>${N.canDelete() ? `<button class="btn btn-danger btn-sm" data-a="torol">Ügy törlése</button>` : ""}</div><p class="ny-why">A bevetési tervet mindenki látja, akinek joga van a műveletekhez. Az ügy adatai nem kerülnek bele.</p></section></div></div>`;
  },
  szemely: (c) => `<div class="ny-bar"><button class="btn btn-gold" data-uj="persons">Új személy</button></div><div class="ny-g">${c.persons.map((p) => `<button class="ny-c ny-sz" style="--c:${N.DANGER[p.danger || 0][1]}" data-e="persons" data-i="${esc(p.id)}">${N.image(p.kep) ? `<img src="${esc(N.image(p.kep))}" alt="">` : `<i>${esc(p.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join(""))}</i>`}<span><h3>${esc(p.name)}</h3>${p.alias ? `<p>„${esc(p.alias)}”</p>` : ""}<p>${esc(p.role)}${p.org ? ` · ${esc(p.org)}` : ""}</p><p>${tag(N.DANGER[p.danger || 0])} ${esc(p.st || "")}</p>${p.plate ? `<p>Jármű: ${esc(p.plate)}</p>` : ""}${p.phone ? `<p>Telefon: ${esc(p.phone)}</p>` : ""}</span></button>`).join("") || `<p class="ny-ures">Még nincs személy az ügyben.</p>`}</div>`,
  biz: (c) => `<div class="ny-bar"><button class="btn btn-gold" data-uj="evid">Új bizonyíték</button></div><div class="ny-g">${c.evid.map((e) => `<button class="ny-c" style="--c:${N.REL[e.rel ?? 1][1]}" data-e="evid" data-i="${esc(e.id)}">${N.image(e.kep) ? `<img class="ny-bk" src="${esc(N.image(e.kep))}" alt="">` : ""}<h3>${esc(e.title)}</h3><p>${esc(e.type)}${e.src ? ` · forrás: ${esc(e.src)}` : ""}</p>${e.note ? `<p class="ny-rov">${esc(e.note)}</p>` : ""}<footer>${tag(N.REL[e.rel ?? 1])} ${esc([e.date, e.time, e.place].filter(Boolean).join(" · "))}</footer></button>`).join("") || `<p class="ny-ures">Még nincs bizonyíték.</p>`}</div>`,
  tabla: () => `<div class="ny-bar"><button class="btn btn-gold" data-b="kot">Összekötés</button><button class="btn" data-uj="nodes">Új elem</button><button class="btn" data-b="rend">Automatikus elrendezés</button><button class="btn" data-b="mind">Teljes tábla</button></div><div class="ny-tb" id="ny-tb"><span id="ny-hint" aria-live="polite"></span><div class="ny-vi"><svg><g></g></svg><div class="ny-no"></div></div></div>`,
  ido: (c) => `<div class="ny-bar"><button class="btn btn-gold" data-uj="ev">Új esemény</button></div><ol class="ny-ido">${N.timeline(c).map((t) => `<li><time>${esc(t.d)} ${esc(t.h)}</time><button data-e="${t.l}" data-i="${esc(t.id)}">${esc(t.t)}${t.s ? `<small>${esc(t.s)}</small>` : ""}</button></li>`).join("") || `<p class="ny-ures">Még üres. A dátummal felvett bizonyítékok maguktól ide kerülnek.</p>`}</ol>`,
  feladat: (c) => `<div class="ny-bar"><button class="btn btn-gold" data-uj="tasks">Új feladat</button></div><section class="ny-s">${[...c.tasks].sort((a, b) => !!a.done - !!b.done || (a.due || "9").localeCompare(b.due || "9")).map((t) => `<div class="ny-t ${t.done ? "kesz" : N.late(t) ? "bad" : ""}"><input type="checkbox" data-k="${esc(t.id)}" ${t.done ? "checked" : ""} aria-label="${esc(t.text)} kész"><button data-e="tasks" data-i="${esc(t.id)}"><b>${esc(t.text)}</b><span>${esc(t.who ? N.nameOf(t.who) : "Nincs felelőse")}${t.due ? ` · ${esc(t.due)}${N.late(t) ? ", lejárt" : ""}` : ""}</span></button></div>`).join("") || `<p>Még nincs feladat.</p>`}</section>`,
  naplo: (c) => `<section class="ny-s"><p class="ny-why">Az is látszik, ki nyitotta meg az ügyet.</p>${c.log.map((l) => `<div class="ny-l"><time>${fmtDateTime(l.at)}</time><b>${esc(N.nameOf(l.by))}</b><span>${esc(l.text)}</span></div>`).join("")}</section>`,
};

export function renderUgy(box, { id }) {
  if (!hasSection("nyomozas")) { box.innerHTML = DENIED; return; }
  if (utolso !== id) { if (utolso) tab = "attekintes"; utolso = id; cam = null; }
  if (N.getCase(id)) tryIt(() => { N.seen(id); }); const c = N.getCase(id);
  if (!c) { box.innerHTML = `<div class="empty-state"><h3>Ez az ügy már nincs meg</h3><a class="btn mt-2" href="#/nyomozas">Vissza az ügyekhez</a></div>`; return; }
  const again = () => { const y = scrollY; renderUgy(box, { id }); scrollTo(0, y); };
  box.innerHTML = `<div class="ny"><a class="ny-v" href="#/nyomozas">‹ Minden ügy</a><header class="ny-h" style="--c:${N.PRIO[c.prio][1]}"><div><div class="eyebrow">${esc(c.no)} · ${esc(c.type)}</div><h2>${esc(c.name)}</h2><p>${tag(N.STATUS[c.status])} ${tag(N.PRIO[c.prio])} Vezető nyomozó: <b>${esc(N.nameOf(c.lead))}</b></p></div></header><nav class="ny-tabs">${TABS.map(([k, l]) => { const n = { szemely: c.persons.length, biz: c.evid.length, feladat: c.tasks.filter((t) => !t.done).length }[k]; return `<button data-t="${k}" class="${k === tab ? "on" : ""}">${l}${n ? ` <i>${n}</i>` : ""}</button>`; }).join("")}</nav>${PANE[tab](c)}</div>`;
  const sav = box.querySelector(".ny-tabs"); sav.scrollLeft = sav.querySelector(".on").offsetLeft - sav.offsetLeft - 60;
  B = null; if (tab === "tabla") board(box, id);
  const root = box.firstElementChild; root.onclick = async (e) => {
    const b = e.target.closest("button"), d = b?.dataset; if (!b) return;
    if (d.t) { tab = d.t; again(); } else if (d.uj) open(id, d.uj, null, d.uj === "ev" ? { date: ma() } : {}); else if (d.e) open(id, d.e, d.i);
    else if (d.a === "alap") form("Az ügy adatai", [["name", "Az ügy neve", "text", true], ["type", "Fajta", "sel", same(N.TYPES)], ["prio", "Fontosság", "sel", pairs(N.PRIO)], ["lead", "Vezető nyomozó", "sel", staff()], ["due", "Határidő", "date"], ["goal", "Mit kell kideríteni?", "area"], ["theory", "Jelenlegi feltételezés", "area", "Mit gondoltok most, ki áll mögötte és miért"]], N.getCase(id), (r) => { N.edit(id, "Alapadatok módosítva", (q) => { Object.assign(q, r); q.team = q.team.filter((x) => x !== r.lead); }); });
    else if (d.a === "jelentes") { const t = N.report(N.getCase(id)); try { await navigator.clipboard.writeText(t); toast("A jelentés a vágólapon van."); } catch { openModal(`<div class="modal-head"><h3>Jelentés</h3><button class="modal-close" data-close-modal>×</button></div><div class="field"><textarea rows="16" readonly>${esc(t)}</textarea></div>`); } }
    else if (d.a === "bevetes") { const m = await import("./command.js?v=114"); m.wizard("rajtautes"); }
    else if (d.a === "torol") { if (!d.ok) { d.ok = 1; b.textContent = "Végleg törlöd?"; return; } if (tryIt(() => N.remove(id), "Az ügy törölve.")) navigate("/nyomozas"); }
    else if (d.b) B?.cmd(d.b);
  };
  root.onchange = (e) => {
    const t = e.target, d = t.dataset;
    if ("st" in d) tryIt(() => { N.edit(id, `Állapot: ${N.STATUS[t.value][0]}`, (q) => (q.status = t.value)); }); else if (d.cs) tryIt(() => { N.edit(id, `${N.nameOf(d.cs)} ${t.checked ? "bekerült a csapatba" : "kikerült a csapatból"}`, (q) => (q.team = t.checked ? [...new Set([...q.team, d.cs])] : q.team.filter((x) => x !== d.cs))); }); else if (d.k) tryIt(() => { N.edit(id, `Feladat ${t.checked ? "kész" : "újra nyitva"}: ${N.getCase(id).tasks.find((x) => x.id === d.k)?.text || ""}`, (q) => { const x = q.tasks.find((z) => z.id === d.k); if (x) x.done = t.checked ? new Date().toISOString() : ""; }); }); else return;
    again();
  };
  follow(box, again);
}

/* ================= Kapcsolati tábla: húzható kártyák, köztük feliratozott vonalak ================= */
let B = null, cam = null;
function board(box, id) {
  const el = box.querySelector("#ny-tb"), vi = el.querySelector(".ny-vi"), g = el.querySelector("g"), no = el.querySelector(".ny-no"), hint = box.querySelector("#ny-hint"), c = N.getCase(id), L = N.nodes(c), pos = N.places(c), P = new Map();
  const b = (B = { d: null, kot: false, a: null, cmd }), HW = 95, HH = 34;
  if (!L.length) { el.innerHTML = `<p class="ny-ures">Vegyél fel személyt vagy bizonyítékot, és itt megjelenik.</p>`; return; }
  const set = () => { vi.style.transform = `translate(${cam.x}px,${cam.y}px) scale(${cam.z})`; };
  const fit = () => { const X = L.map((n) => pos[n.id][0]), Y = L.map((n) => pos[n.id][1]), x0 = Math.min(...X) - 120, x1 = Math.max(...X) + 120, y0 = Math.min(...Y) - 70, y1 = Math.max(...Y) + 70, z = Math.max(.25, Math.min(1.15, el.clientWidth / (x1 - x0), el.clientHeight / (y1 - y0))); cam = { z, x: el.clientWidth / 2 - ((x0 + x1) / 2) * z, y: el.clientHeight / 2 - ((y0 + y1) / 2) * z }; set(); };
  const lines = () => { g.innerHTML = c.links.filter((l) => pos[l.a] && pos[l.b]).map((l) => { const [x, y] = pos[l.a], [u, v] = pos[l.b], t = l.label || "kapcsolat", w = Math.min(210, t.length * 6.6 + 18); return `<g class="ny-ln ${l.st === "gyanu" ? "gy" : ""}" data-l="${esc(l.id)}"><line class="h" x1="${x}" y1="${y}" x2="${u}" y2="${v}"/><line x1="${x}" y1="${y}" x2="${u}" y2="${v}"/><rect x="${(x + u) / 2 - w / 2}" y="${(y + v) / 2 - 11}" width="${w}" height="22" rx="4"/><text x="${(x + u) / 2}" y="${(y + v) / 2 + 4}">${esc(t.length > 30 ? t.slice(0, 29) + "…" : t)}</text></g>`; }).join(""); };
  const at = (n) => { P.get(n).style.transform = `translate(${pos[n][0] - HW}px,${pos[n][1] - HH}px)`; };
  L.forEach((n) => { const q = document.createElement("div"); q.className = `ny-nd ${n.k}`; q.dataset.n = n.id; q.style.setProperty("--c", n.c); q.tabIndex = 0; q.innerHTML = `${N.image(n.kep) ? `<img src="${esc(N.image(n.kep))}" alt="" draggable="false">` : ""}<span><b>${esc(n.t)}</b><small>${esc(n.s)}</small></span>`; no.append(q); P.set(n.id, q); at(n.id); });
  const say = (t) => { hint.textContent = t; }, hold = (on) => { b.kot = on; b.a = null; P.forEach((q) => q.classList.remove("on")); box.querySelector('[data-b="kot"]').classList.toggle("ny-on", on); say(on ? "Kattints az egyik kártyára, aztán a másikra." : ""); };
  const tap = (n) => {
    if (!b.kot) { const l = c.persons.some((x) => x.id === n) ? "persons" : c.evid.some((x) => x.id === n) ? "evid" : "nodes"; return open(id, l, n); }
    if (!b.a) { b.a = n; P.get(n).classList.add("on"); return say("Most a másikra."); } if (b.a === n) return hold(true);
    const a = b.a; hold(false); const van = c.links.find((l) => (l.a === a && l.b === n) || (l.a === n && l.b === a)); van ? open(id, "links", van.id) : open(id, "links", null, { a, b: n });
  };
  function cmd(k) { if (k === "kot") hold(!b.kot); if (k === "mind") fit(); if (k === "rend") { tryIt(() => { N.edit(id, "", (q) => (q.pos = {})); }); cam = null; redraw(); } }
  const pt = new Map(); let pin = null;
  el.onpointerdown = (e) => { if (e.button) return; const n = e.target.closest("[data-n]")?.dataset.n, l = e.target.closest("[data-l]")?.dataset.l; el.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 2) { b.d = null; const [p, q] = [...pt.values()]; pin = Math.hypot(p[0] - q[0], p[1] - q[1]); return; } b.d = { n, l, x: e.clientX, y: e.clientY, p: n ? [...pos[n]] : [cam.x, cam.y], m: false }; };
  const zoom = (f, cx, cy) => { const r = el.getBoundingClientRect(), x = cx - r.left, y = cy - r.top, z = Math.max(.2, Math.min(2.5, cam.z * f)); cam.x = x - ((x - cam.x) * z) / cam.z; cam.y = y - ((y - cam.y) * z) / cam.z; cam.z = z; set(); };
  el.onpointermove = (e) => {
    if (!pt.has(e.pointerId)) return; pt.set(e.pointerId, [e.clientX, e.clientY]);
    if (pt.size === 2) { const [p, q] = [...pt.values()], d = Math.hypot(p[0] - q[0], p[1] - q[1]); if (pin) zoom(d / pin, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2); pin = d; return; }
    const d = b.d; if (!d) return; const u = e.clientX - d.x, v = e.clientY - d.y; if (!d.m && Math.hypot(u, v) < 5) return; d.m = true;
    if (d.n) { pos[d.n] = [Math.round(d.p[0] + u / cam.z), Math.round(d.p[1] + v / cam.z)]; at(d.n); lines(); } else { cam.x = d.p[0] + u; cam.y = d.p[1] + v; set(); }
  };
  const up = (e, ok) => { pt.delete(e.pointerId); pin = null; const d = b.d; b.d = null; if (!d) return; if (d.m) { if (d.n) tryIt(() => { N.edit(id, "", (q) => (q.pos = { ...N.places(q), [d.n]: pos[d.n] })); }); } else if (ok && d.n) tap(d.n); else if (ok && d.l) open(id, "links", d.l); };
  el.onpointerup = (e) => up(e, true); el.onpointercancel = (e) => up(e, false);
  el.onkeydown = (e) => { const n = e.target.dataset?.n; if (n && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); tap(n); } };
  el.addEventListener("wheel", (e) => { e.preventDefault(); zoom(Math.exp(-e.deltaY * .0014), e.clientX, e.clientY); }, { passive: false });
  lines(); if (cam) set(); else fit();
}
