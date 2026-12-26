/* Műveletek adatmodellje: tervek, élő vezetés, egységek, parancsok, napló, értékelés, tervkészítés.
   Mind a kezelőfelület, mind az AI-parancsnok ezeken a függvényeken keresztül dolgozik. */
import { readDoc, writeDoc, newId, getPersonnel, getLocations, createTrainingPlan, getTrainingPlans, moduleByCode, getInstructors, getModuleInstructor, logAudit, THEORY_PASS_THRESHOLD } from "../store.js?v=114";
import { actorLabel, currentSession } from "../auth.js?v=114";
import { AUTO, KSAB, UTV, JEL } from "./const.js?v=114";
import "./hq.js?v=114";
import { hely, ownPlaces, route, twoRoutes, lineLength, dist, fmtDist, fmtTime, nearestHospital, nearestPlace, heightAt, circle, findPlace, fromPct, plain, roads, szektor } from "./geo.js?v=114";

export const KINDS = { konvoj: "Konvoj, átszállítás", rendezveny: "Rendezvénybiztosítás", objektum: "Objektumvédelem", sso: "SSO különleges művelet", gyakorlat: "Kiképzési gyakorlat", egyeb: "Más művelet" };
export const kindOf = (p) => p.kindName || KINDS[p.kind] || "Művelet";
export const RISKS = ["Alacsony", "Közepes", "Magas", "Kritikus"];
export const STATUS = { TERV: "Tervezet", ELO: "Élő", SZUNET: "Felfüggesztve", LEZART: "Lezárva" };
export const UNIT = { KESZ: ["Készen áll", "#8fa3bf"], UTON: ["Úton", "#4da3ff"], HELYSZIN: ["Helyszínen", "#4ec98a"], AKCIO: ["Akcióban", "#e8c887"], VISSZA: ["Visszavonul", "#b48cff"], LE: ["SÉRÜLT / LESZÁLLT", "#ff5a4d"] };
export const ACK = { KIADVA: ["Kiadva, válaszra vár", "#e0b04a"], VETTE: ["Vette", "#4da3ff"], KESZ: ["Végrehajtva", "#4ec98a"], NEM: ["Nem hajtható végre", "#ff5a4d"] };
export const CASES = ["Támadás a védett személy ellen", "Sérült az egységnél", "Lezárt vagy járhatatlan útvonal", "Rádiókiesés", "Eltérés a programtól"];
const CASE_TEXT = ["A Műszakvezető kiadja a kivonást: a védett személy a limuzinba, a CAT leköti a támadót, indulás a kimenekítési útvonalon a biztos házba.", "Tűz alól ki, elsősegély, a legközelebbi egység biztosít. A mentő a kórházi útvonalon indul, a központ értesíti a kórházat.", "Az útvonalautó jelenti, a Vezetőautó a tartalék útvonalra tér. Megállni csak zárt gyűrűben szabad.", "Mindenki a tartalék csatornára vált. 60 másodperc csend után a csapatvezetők az utolsó parancs szerint a gyülekezőpontra vonulnak.", "Új helyszínre csak a Műveletvezető engedélyével indulunk, előtte egy előkészítő ügynök körbenéz."];
const now = () => new Date().toISOString();
export const me = () => currentSession()?.usssId || "";
export const clock = (min) => (min < 0 ? "−" : "+") + `${String(Math.floor(Math.abs(min) / 60)).padStart(2, "0")}:${String(Math.round(Math.abs(min)) % 60).padStart(2, "0")}`;

/* ---- tárolás ---- */
export const plans = () => readDoc("op_plans", []);
export const getPlan = (id) => plans().find((p) => p.id === id) || null;
export function savePlan(p, delay) { p.updatedAt = now(); const l = plans(), i = l.findIndex((x) => x.id === p.id); if (i >= 0) l[i] = p; else l.unshift(p); writeDoc("op_plans", l, delay); return p; }
export function deletePlan(id) { const p = getPlan(id); if (p?.kepek?.length) { const u = new Set([...plans().filter((x) => x.id !== id), ...templates()].flatMap((x) => (x.kepek || []).map((k) => k.id))); writeDoc("op_kepek", readDoc("op_kepek", []).filter((k) => u.has(k.id) || !p.kepek.some((q) => q.id === k.id))); } writeDoc("op_plans", plans().filter((x) => x.id !== id)); for (const d of ["op_units", "op_orders", "op_log"]) writeDoc(d, readDoc(d, []).filter((x) => x.plan !== id)); logAudit(actorLabel(), "Művelet törölve", p ? `${p.id} – ${p.name}` : id); }
export const log = (id) => readDoc("op_log", []).filter((x) => x.plan === id);
export function note(id, text, kind = "info") { writeDoc("op_log", [{ id: newId("N") + Date.now().toString(36), plan: id, at: now(), by: currentSession()?.name || "Rendszer", text, kind }, ...readDoc("op_log", [])].slice(0, 2000)); }
export const units = (id) => readDoc("op_units", []).filter((x) => x.plan === id);
export const orders = (id) => readDoc("op_orders", []).filter((x) => x.plan === id);

/* ---- sablonok: egy terv bármikor újraindítható kiindulásként ---- */
export const templates = () => readDoc("op_templates", []);
const tiszta = (q) => { q.phases.forEach((f) => (f.done = "")); q.objectives.forEach((o) => (o.state = "nyitott")); q.checks.forEach((c) => (c.ok = false)); Object.assign(q, { status: "TERV", phase: -1, startedAt: "", endedAt: "", heldAt: "", result: "" }); return q; };
export function saveTemplate(p, tnev) { const t = { ...tiszta(JSON.parse(JSON.stringify(p))), tid: newId("SB") + Date.now().toString(36), tnev }; writeDoc("op_templates", [t, ...templates()].slice(0, 60)); logAudit(actorLabel(), "Műveletsablon mentve", tnev); return t; }
export function deleteTemplate(tid) { const t = templates().find((x) => x.tid === tid); writeDoc("op_templates", templates().filter((x) => x.tid !== tid)); if (t) logAudit(actorLabel(), "Műveletsablon törölve", t.tnev); }
export function fromTemplate(tid, ch = {}) { const t = templates().find((x) => x.tid === tid), n = blank(ch.name || t.tnev, t.kind), q = JSON.parse(JSON.stringify(t)); delete q.tid; delete q.tnev; Object.assign(q, { id: n.id, name: n.name, date: ch.date || n.date, time: ch.time || t.time, createdAt: n.createdAt, createdBy: n.createdBy }); return savePlan(q); }

/* Alapidő: ma 20:00, este hét után már holnap */
export function soon() { const d = new Date(); if (d.getHours() >= 19) d.setDate(d.getDate() + 1); return { date: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`, time: "20:00" }; }
export function blank(name, kind = "konvoj") {
  const year = new Date().getFullYear(), n = plans().reduce((m, p) => Math.max(m, +(String(p.id).split("-")[2] || 0)), 0) + 1;
  return { id: `MV-${year}-${String(n).padStart(3, "0")}`, name: name || "Új művelet", kind, status: "TERV", ...soon(), place: "", risk: "Közepes", goal: "", notes: "", channel: "1", backupChannel: "2", people: [], convoy: { speed: 60, gap: 12, route: "", cars: [] }, draw: [], phases: [], objectives: [], checks: [], conting: [], phase: -1, startedAt: "", endedAt: "", createdBy: actorLabel(), createdAt: now(), updatedAt: now() };
}
export const cars = (l) => l.map((t) => ({ id: newId("J"), t, name: AUTO[t][0], plate: "", seats: AUTO[t][1].map(() => "") }));
export const shape = (k, t, pts, n, x) => ({ id: newId("R"), k, t, n: n || "", c: t && UTV[t] ? UTV[t][1] : "#d2ae52", pts, own: "", ...x });
export const person = (p, id) => p.people.find((x) => x.id === id);
/* Rajz felelőse lehet egy ember vagy egy egész csapat („T:Alfa”). */
export const teams = (p) => [...new Set(p.people.map((x) => (x.team || "").trim()).filter(Boolean))].sort();
/* A rajz csak a megadott fázisokban látszik; ha nincs megadva egy sem, akkor végig. */
export const inPhase = (p, r, fz) => { if (!fz || !r.fz?.length) return true; const l = r.fz.filter((i) => p.phases.some((f) => f.id === i)); return !l.length || l.includes(fz); };
export const who = (p, id) => { if (String(id || "").startsWith("T:")) return `${id.slice(2)} csapat`; const x = person(p, id); return x ? (x.call ? `${x.name} (${x.call})` : x.name) : ""; };
export const mainRoute = (p) => p.draw.find((r) => r.id === p.convoy.route && r.k === "ut") || p.draw.find((r) => r.k === "ut" && r.t === "fo");
export const travel = (m, kmh) => m / (Math.max(5, kmh) / 3.6);
export const siteLocations = () => ownPlaces().map((l) => ({ name: l.name, p: l.p })).concat(siteOnly());
export const siteOnly = () => getLocations().filter((l) => l.map === "los-santos" && Number.isFinite(l.x) && Number.isFinite(l.y)).map((l) => ({ name: l.name, p: fromPct(l.x, l.y) }));
export const place = (t) => findPlace(t, siteLocations());

/* ---- állomány: ki mire alkalmas ---- */
const NEED = { Sofőr: ["B1", "B2", "C", "A"], "CAT-ügynök": ["F2", "D", "F", "G2"], Mesterlövész: ["F1", "F3", "F"], Mentőtiszt: ["GSD2", "GSD3", "GSD1", "E"], Híradós: ["K", "L"], "Személyi védő": ["G2", "F", "O", "A", "G1"], Megfigyelő: ["K", "L", "A"], Műveletvezető: ["R", "K", "L"], Műszakvezető: ["R", "K", "A"], "Védelmi vezető": ["O", "A", "R"], "Előkészítő ügynök": ["O", "A", "R"], Hírszerző: ["P", "L", "K"], "Rendőrségi összekötő": ["M", "K"], Őrhely: ["A", "G1"] };
const LEAD = { "Műveleti parancsnok": 40, "State Special Operations / Secretary of Homeland Security": 45 };
const VIP = ["Elnök", "Alelnök"], SKIP = /karbantartó|nyomdai|személyi edző|főügyész|^bíró|ügyvéd|jogász|adminisztrátor|attorney|^judge|^lawyer|^administration/i;
/* Vezetők, akiket védünk: magától nem osztja be őket ügynöknek. Az SSO vezetője kivétel, ő ügynök is. */
export const isLeader = (p) => VIP.includes(p.position) || (/miniszter|államtitkár|kabinet|kampány|LSNTA|president|secretary|chief of staff/i.test(p.position || "") && !/special operations/i.test(p.position || ""));
const OFFICES = [["alelnok", "Alelnök", /^(alelnök|vice president)/i], ["elnok", "Elnök", /^(elnök|president)/i], ["kabinet+fonok", "Kabinetfőnök", /kabinett?főnök|chief of staff/i], ["(belbiztonsagi|belugy)", "Belbiztonsági miniszter", /homeland|belbiztonsági/i], ["(vedelmi minisz|honvedelmi|hadugy)", "Védelmi miniszter", /secretary of defense|^védelmi miniszter/i], ["igazsagugyi? ?minisz", "Igazságügyi miniszter", /secretary of justice|igazságügyi/i], ["(penzugy|gazdasagi (es penzugyi )?minisz)", "Gazdasági és pénzügyi miniszter", /treasury|pénzügyi/i], ["(kommunikacios|sajtominisz)", "Kommunikációs miniszter", /communications|public relations|kommunikációs/i], ["egeszsegugyi? allamtitkar", "Egészségügyi államtitkár", /egészségügyi államtitkár/i], ["egeszsegugyi? ?minisz", "Egészségügyi miniszter", /secretary of health|egészségügyi miniszter/i], ["(kozlekedesi|fejlesztesi) (es fejlesztesi )?minisz", "Közlekedési és fejlesztési miniszter", /secretary of (development|transportation)|közlekedési|fejlesztési/i], ["kampanymenedzser", "Kampánymenedzser", /kampánymenedzser|campaign/i], ["lsnta", "LSNTA vezetője", /LSNTA/i]];
/* Védett személyek kiolvasása szabad szövegből: tisztség ("védelmi miniszter"), "minden miniszter" vagy az állomány vezetőinek neve. */
export function leadersIn(text) {
  const q = ` ${plain(text)} `, P = getPersonnel(), out = [], add = (x) => { if (!out.some((o) => (x.usssId ? o.usssId === x.usssId : plain(o.name) === plain(x.name)))) out.push(x); };
  P.filter(isLeader).forEach((p) => { const w = plain(p.name).split(" "); if (q.includes(` ${w.join(" ")}`) || (w.at(-1).length > 3 && q.includes(` ${w.at(-1)}`) && P.filter((o) => plain(o.name).split(" ").includes(w.at(-1))).length === 1)) add({ usssId: p.usssId, name: p.name, post: p.position }); });
  OFFICES.forEach(([k, name, re]) => { if (!new RegExp(` ${k}`).test(q)) return; const p = P.find((x) => re.test(x.position || "")); add(p ? { usssId: p.usssId, name: p.name, post: name } : { usssId: "", name, post: name }); });
  if (/ (minden|osszes|az egesz|teljes) (minisz|kabinet|kormany)| miniszterek| kormanytagok| a kormany /.test(q)) P.filter((x) => isLeader(x) && /miniszter|secretary/i.test(x.position)).concat(P.filter((x) => /homeland/i.test(x.position || ""))).forEach((p) => add({ usssId: p.usssId, name: p.name, post: p.position }));
  return out;
}
/* Egy megadott név vagy tisztség → védett személy; ismeretlen név is lehet (például vendég). */
export function asVip(t) { const s = String(t).trim(), p = getPersonnel().find((x) => x.usssId.toLowerCase() === s.toLowerCase()) || getPersonnel().find((x) => plain(x.name) === plain(s)); if (p) return { usssId: p.usssId, name: p.name, post: p.position }; return leadersIn(s)[0] || { usssId: "", name: s, post: "" }; }
const vipRow = (v, i) => ({ id: newId("E"), usssId: v.usssId, name: v.name, call: i ? `Sas ${i + 1}` : "Sas", role: "", team: "", task: v.post && plain(v.post) !== plain(v.name) ? `Védett személy – ${v.post}` : "Védett személy", weapon: "", vip: true });
export const score = (p, c) => p.modules?.[c]?.theory ?? null;
export function skill(p) { const v = Object.values(p.modules || {}).map((m) => m.theory).filter((x) => x != null); return { avg: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : 0, n: v.length, fail: Object.entries(p.modules || {}).filter(([, m]) => m.theory != null && m.theory < THEORY_PASS_THRESHOLD).map(([c]) => c) }; }
export function fitness(p, role) {
  const s = skill(p); let v = s.avg * .35 + s.n * 3 - s.fail.length * 4; const why = [];
  (NEED[role] || []).forEach((c, i) => { const t = score(p, c); if (t != null) { v += (t >= THEORY_PASS_THRESHOLD ? t : -40) * (i ? .35 : .6); why.push(`${c}: ${t}%`); } });
  if (/vezető/i.test(role)) v += LEAD[p.position] || 0;
  if (p.status === "Újonc") v -= 45;
  if (p.status === "Inaktív" || p.status === "Felfüggesztett" || SKIP.test(p.position || "")) v -= 1000;
  return { v, why: why.join(", ") || (s.n ? `átlag ${s.avg}%` : "nincs vizsgája") };
}
export const busyAt = (usssId, date, time, skipId) => plans().find((p) => p.id !== skipId && p.status !== "LEZART" && p.date === date && Math.abs(mins(p.time) - mins(time)) < 120 && p.people.some((x) => x.usssId === usssId));
const mins = (t) => { const [a, b] = String(t || "0:0").split(":"); return +a * 60 + +b; };
export function staff(p, roles, only, must) {
  const pool = getPersonnel().filter((x) => (only || must?.includes(x.usssId) || !isLeader(x)) && !p.people.some((y) => y.usssId === x.usssId) && (!only || only.includes(x.usssId)));
  roles.forEach(([role, call, team, task, weapon]) => {
    const best = pool.map((x) => { const f = fitness(x, role); return { x, ...f, v: f.v + (must?.includes(x.usssId) ? 300 : 0) }; }).filter((x) => x.v > -500 && !busyAt(x.x.usssId, p.date, p.time, p.id)).sort((a, b) => b.v - a.v)[0];
    const m = { id: newId("E"), usssId: "", name: `Betöltendő: ${role}`, call, role, team, task, weapon: weapon || "Glock 17", vip: false, why: "" };
    if (best) { pool.splice(pool.indexOf(best.x), 1); Object.assign(m, { usssId: best.x.usssId, name: best.x.name, why: best.why }); }
    p.people.push(m);
  });
}

/* ---- tervkészítő: a kész, térképes műveletet rakja össze ---- */
const PH = {
  konvoj: [[-30, "Eligazítás, felszerelés és rádiópróba"], [-15, "Az útvonalautó végigmegy az útvonalon"], [0, "Beszállás és indulás"], ["ut", "Érkezés, a védett személy bekísérése"], ["ut+5", "Biztosítás a helyszínen"], ["ut+45", "Visszaindulás vagy lezárás"]],
  rendezveny: [[-60, "Helyszín átvizsgálása"], [-30, "Külső gyűrű lezárása, posztok elfoglalása"], [-10, "Mesterlövész és megfigyelők a helyükön"], [0, "Érkezés, a védett személy bekísérése"], [10, "A rendezvény kezdete"], [60, "Kivonulás a kijelölt kijáraton"], [75, "Posztok bontása, értékelés"]],
  objektum: [[-20, "Posztok felállítása"], [0, "Beléptetés indul"], [30, "Első őrségváltás"], [60, "Második őrségváltás"], [90, "Átadás, lezárás"]],
};
export const SSO_TYPES = {
  rajtautes: { name: "Rajtaütés", goal: "Célszemély elfogása a célépületben, veszteség nélkül.", ph: [[-20, "Eligazítás, célterület felderítése"], [-8, "Megfigyelők a helyükön, gyűrű zárul"], [0, "Behatolás két irányból"], [3, "Épület tisztázása, célszemély őrizetben"], [8, "Kivonás a gyülekezőpontra"], [15, "Átadás, értékelés"]] },
  tuszmentes: { name: "Túszmentés", goal: "A túszok épségben kihozása, a fenyegetés megszüntetése.", ph: [[-30, "Tárgyaló kapcsolatfelvétele, felderítés"], [-10, "Mesterlövészek a helyükön, külső gyűrű zárva"], [0, "Összehangolt behatolás"], [2, "Túszok fedezése és kivitele"], [6, "Sérültek ellátása, épület átvizsgálása"], [15, "Túszok átadása a mentőknek"]] },
  kivonas: { name: "Védett személy kivonása", goal: "A védett személy kimentése veszélyes helyzetből a biztos házba.", ph: [[-10, "Készenlét, kapcsolat a védett személlyel"], [0, "Kiérkezés, védőgyűrű"], [2, "A védett személy az autóban, indulás"], ["ut", "Érkezés a biztos házba"], ["ut+5", "Orvosi vizsgálat, jelentés"]] },
  ellencsapas: { name: "Ellencsapás konvojtámadásnál", goal: "A támadó lekötése, amíg a konvoj elhagyja a veszélyes területet.", ph: [[-5, "CAT-készenlét a konvoj mögött"], [0, "Támadás jelzése, a CAT kiválik"], [1, "Tűzelnyomás, a limuzin távozik"], [4, "A támadó bekerítése"], [10, "Terület biztosítása, sérültek"]] },
  legi: { name: "Légi bevetés", goal: "Az egység gyors célba juttatása helikopterrel.", ph: [[-20, "Berepülés egyeztetése, leszállóhely ellenőrzése"], [-5, "Felszállás"], [0, "Kirakás a célnál"], [5, "Feladat végrehajtása"], [12, "Felvétel, visszarepülés"]] },
  vizi: { name: "Vízi bevetés", goal: "Megközelítés a víz felől, a célterület biztosítása.", ph: [[-25, "Hajók és búvárok ellenőrzése"], [-10, "Megközelítés, motor halk"], [0, "Partraszállás"], [5, "Célterület biztosítása"], [15, "Visszavonulás a hajókhoz"]] },
  felderites: { name: "Felderítés", goal: "A célterület rejtett megfigyelése, adatgyűjtés.", ph: [[-15, "Megfigyelőpontok elfoglalása"], [0, "Megfigyelés kezdete"], [30, "Köztes jelentés"], [60, "Kivonás, összefoglaló"]] },
};
const phases = (list, ride = 10) => list.map(([a, t]) => ({ id: newId("F"), at: typeof a === "number" ? a : ride + (+(a.split("+")[1] || 0)), text: t, done: "" }));
const offset = (p, ang, r) => [p[0] + Math.cos(ang) * r, p[1] + Math.sin(ang) * r];
const roadNear = (p, min, max) => { const R = roads(); let b = null, bd = 1e9; if (R) R.nodes.forEach((n) => { const d = dist(n, p); if (d >= min && d <= max && Math.abs(d - (min + max) / 2) < bd) { bd = Math.abs(d - (min + max) / 2); b = n; } }); return b || offset(p, .8, (min + max) / 2); };
/* Figyelőpont: a cél körüli legmagasabb, egymástól távol eső pontok */
const lookouts = (p, r, n) => { const c = circle(p, r, 24).map((q) => ({ q, z: heightAt(q[0], q[1]) })).sort((a, b) => b.z - a.z), out = []; c.forEach((x) => { if (out.length < n && out.every((o) => dist(o, x.q) > r * .9)) out.push(x.q); }); return out; };

export function addRoutes(p, from, to, { avoid = [], hospital = true, safe = true } = {}) {
  const r = twoRoutes(from.p, to.p, { avoid }), out = [];
  p.draw = p.draw.filter((d) => !(d.k === "ut" && d.auto));
  if (r[0]) { const s = shape("ut", "fo", r[0].pts, `${from.name} – ${to.name}`, { auto: true }); p.draw.push(s); p.convoy.route = s.id; out.push(s); }
  if (r[1]) { const s = shape("ut", "tart", r[1].pts, "Tartalék útvonal", { auto: true, common: Math.round((r[1].common || 0) * 100) }); p.draw.push(s); out.push(s); }
  if (hospital) { const h = nearestHospital(to.p), q = route(to.p, h.p, { avoid }); if (!p.draw.some((d) => d.k === "jel" && d.t === "korhaz")) p.draw.push(shape("jel", "korhaz", [h.p], h.name, { c: "#4ec98a" })); if (q) p.draw.push(shape("ut", "korh", q.pts, `Kórház: ${h.name}`, { auto: true })); }
  if (safe) { const s = safeHouse(to.p, from.p); if (!p.draw.some((d) => d.k === "jel" && d.t === "biztos")) p.draw.push(shape("jel", "biztos", [s.p], `Biztos ház: ${s.name}`, { c: "#4da3ff" })); const q = route(to.p, s.p, { avoid, used: r[0]?.edges }); if (q) p.draw.push(shape("ut", "kim", q.pts, "Kimenekítési útvonal", { auto: true })); }
  return out;
}
function safeHouse(p, not) { const o = ownPlaces().filter((l) => l.biztos && dist(l.p, p) > 400 && dist(l.p, not || [1e6, 1e6]) > 300).sort((a, b) => dist(a.p, p) - dist(b.p, p))[0]; if (o) return o; const c = hely().filter((h) => /rendőrség|FIB|Városháza|Zancudo/.test(h[0])).map((h) => ({ name: h[0], p: [h[1], h[2]] })).filter((h) => dist(h.p, p) > 400 && dist(h.p, not || [1e6, 1e6]) > 300); return c.sort((a, b) => dist(a.p, p) - dist(b.p, p))[0]; }

/* Létszám pontos beállítása: a hiányzó helyekre őrhelyet, CAT-ügynököt és személyi védőt ad, a többletet hátulról veszi ki. */
export function resize(p, count, only, must) {
  const team = () => p.people.filter((x) => !x.vip), keep = (x) => ["Műveletvezető", "Védelmi vezető"].includes(x.role);
  count = Math.max(2, Math.min(80, Math.round(count)));
  while (team().length > count) { const l = team(), x = l.filter((y) => !y.usssId).at(-1) || l.filter((y) => !keep(y) && y.role !== "Sofőr").at(-1) || l.at(-1); p.people = p.people.filter((y) => y !== x); p.convoy.cars.forEach((c) => (c.seats = c.seats.map((s) => (s === x.id ? "" : s)))); if (x.post) p.draw = p.draw.filter((d) => d.id !== x.post); }
  const site = p.draw.find((d) => d.k === "jel" && (d.t === "helyszin" || d.t === "veszely"))?.pts[0], n = (r) => team().filter((x) => x.role === r).length;
  for (let i = team().length, k = 0; i < count; i++, k++) {
    const r = p.kind === "sso" ? "CAT-ügynök" : ["Őrhely", "CAT-ügynök", "Őrhely", "Személyi védő"][k % 4], j = n(r) + 1;
    staff(p, [[r, `${{ "Őrhely": "Őr", "CAT-ügynök": "Charlie", "Személyi védő": "Bravó" }[r]} ${r === "Személyi védő" ? j + 1 : j}`, r === "Személyi védő" ? "1" : "3", r === "Őrhely" ? `${j}. őrhely a helyszín körül: beléptetés, a gyűrű zárása.` : r === "CAT-ügynök" ? "Tartalékerő: támadásnál azonnal bevethető." : "A védett személyek kísérése, a tömeg távol tartása.", r === "CAT-ügynök" ? "HK 416" : "Glock 17"]], only, must);
    if (r === "Őrhely" && site) { const m = p.people.at(-1), a = j * 2.399, d = shape("jel", "poszt", [offset(site, a, 70 + (j % 3) * 25)], `${j}. őrhely`, { own: m.id }); m.post = d.id; p.draw.push(d); }
  }
}
/* spec: {name, kind, type, from, to, date, time, risk, size, vip | vips:[név vagy tisztség], count: létszám, must:[usssId], goal, people:[usssId]} */
export function generate(spec) {
  const kind = KINDS[spec.kind] ? spec.kind : spec.type && SSO_TYPES[spec.type] ? "sso" : "konvoj", p = blank(spec.name, kind), risk = RISKS.includes(spec.risk) ? spec.risk : "Közepes", hi = RISKS.indexOf(risk) >= 2;
  if (spec.skip) p.id = spec.skip;
  // Ha nem mondtak időpontot, az első olyan estére teszi, amikor nincs másik művelet.
  else if (!spec.date) for (let k = 0; k < 14 && plans().some((x) => x.status !== "LEZART" && x.date === p.date && Math.abs(mins(x.time) - mins(spec.time || p.time)) < 120); k++) { const d = new Date(`${p.date}T12:00`); d.setDate(d.getDate() + 1); p.date = d.toLocaleDateString("sv-SE"); }
  Object.assign(p, { risk, ...(spec.date ? { date: spec.date } : {}), ...(spec.time ? { time: spec.time } : {}), goal: spec.goal || "" });
  const to = spec.to || place("Városháza"), from = spec.from || (kind === "konvoj" ? place(to.name === "Városháza" ? "Los Santos repülőtér" : "Városháza") : null), jel = (t, q, n, c) => p.draw.push(shape("jel", t, [q], n, { c: c || "#d2ae52" }));
  p.place = to.name;
  const asked = (spec.vips?.length ? spec.vips : spec.vip ? [spec.vip] : []).map(asVip), V = asked.length ? asked.filter((v, i) => asked.findIndex((o) => o.name === v.name) === i) : getPersonnel().filter((x) => x.position === "Elnök").slice(0, 1).map((x) => ({ usssId: x.usssId, name: x.name, post: x.position }));
  const addVip = () => V.forEach((v, i) => p.people.push(vipRow(v, i))), n0 = spec.count ? Math.max(2, Math.min(80, Math.round(spec.count))) : 0, trim = (l) => (n0 ? l.slice(0, n0) : l), must = spec.must;
  if (kind === "sso") {
    const T = SSO_TYPES[spec.type] || SSO_TYPES.rajtautes; p.ssoType = SSO_TYPES[spec.type] ? spec.type : "rajtautes"; p.goal ||= T.goal; if (!spec.name) p.name = `${T.name}: ${to.name}`;
    const stage = roadNear(to.p, 420, 800), look = lookouts(to.p, 190, 2), w1 = Math.atan2(stage[1] - to.p[1], stage[0] - to.p[0]);
    jel("veszely", to.p, "Célpont", "#ff5a4d"); p.draw.push(shape("kor", "", [to.p], "Belső gyűrű", { r: 90, c: "#ff5a4d" }), shape("kor", "", [to.p], "Külső gyűrű", { r: 260, c: "#e0b04a" }));
    jel("gyul", stage, "Gyülekezőpont"); look.forEach((q, i) => jel("lovesz", q, `Overwatch ${i + 1}`, "#b48cff"));
    p.draw.push(shape("nyil", "", [offset(to.p, w1, 230), offset(to.p, w1, 25)], "Alfa behatol", { c: "#4da3ff" }), shape("nyil", "", [offset(to.p, w1 + 2.4, 230), offset(to.p, w1 + 2.4, 25)], "Bravó behatol", { c: "#4ec98a" }));
    if (["legi", "tuszmentes", "kivonas"].includes(p.ssoType)) jel("heli", offset(to.p, w1 + 1.3, 330), "Leszállóhely", "#4da3ff");
    if (p.ssoType === "kivonas" || asked.length) addVip();
    staff(p, trim([["Műveletvezető", "SSO-1", "Parancsnokság", "Az egész bevetést irányítja, ő ad jelet a behatolásra.", "Glock 18C"], ["CAT-ügynök", "Alfa-1", "Alfa", "Elsőként hatol be, a főbejárat irányából.", "HK 416"], ["CAT-ügynök", "Alfa-2", "Alfa", "Alfa-1 fedezése, helyiségek tisztázása.", "HK 416"], ["CAT-ügynök", "Bravó-1", "Bravó", "Behatolás a hátsó irányból.", "HK 416"], ["CAT-ügynök", "Bravó-2", "Bravó", "Kijáratok zárása, menekülők elfogása.", "AR-15"], ["Mesterlövész", "Sólyom-1", "Overwatch", "Az Overwatch 1 pontról fedezi az Alfát.", "AR-15"], ["Megfigyelő", "Sólyom-2", "Overwatch", "Az Overwatch 2 pontról jelenti a mozgást.", "AR-15"], ["Mentőtiszt", "Medic", "Támogatás", "A gyülekezőponton vár, jelre indul.", "Glock 17"], ["Híradós", "Híd", "Támogatás", "Rádió, napló, kapcsolat a központtal.", "Glock 17"]]), spec.people, must);
    const s = { name: "Gyülekezőpont", p: stage }; addRoutes(p, from || { name: "Bázis", p: place("Városháza").p }, s, { safe: p.ssoType === "kivonas" });
    p.convoy.cars = cars(["cat", "cat", "comm", "mento"]); p.convoy.speed = 80;
    [["Alfa-1", "Alfa-2", "SSO-1", "Sólyom-1"], ["Bravó-1", "Bravó-2", "Sólyom-2"], ["Híd"], ["Medic"]].forEach((l, i) => l.forEach((call, j) => { const m = p.people.find((x) => x.call === call); if (m?.usssId) p.convoy.cars[i].seats[j] = m.id; }));
    p.phases = phases(T.ph, Math.max(3, Math.round(travel(lineLength(mainRoute(p)?.pts || [[0, 0], [0, 0]]), 80) / 60)));
    p.objectives = [T.goal, "Saját veszteség nélkül", "A gyűrűn senki nem jut át ellenőrzés nélkül"].map((t) => ({ id: newId("C"), text: t, state: "nyitott" }));
  } else {
    if (!spec.name) p.name = kind === "konvoj" ? `Átszállítás: ${from.name} – ${to.name}` : `${KINDS[kind]}: ${to.name}`;
    p.goal ||= kind === "konvoj" ? `A védett személy biztonságos eljuttatása ide: ${to.name}.` : `A védett személy és a helyszín biztosítása: ${to.name}.`;
    addVip(); jel("helyszin", to.p, to.name); const look = lookouts(to.p, 150, hi ? 2 : 1); look.forEach((q, i) => jel(i ? "figy" : "lovesz", q, i ? "Megfigyelő" : "Mesterlövész", "#b48cff"));
    p.draw.push(shape("kor", "", [to.p], "Biztosított terület", { r: hi ? 160 : 110, c: "#e0b04a" }));
    const q = roadNear(to.p, 180, 420); jel("gyul", q, "Gyülekezőpont"); jel("ellen", roadNear(to.p, 90, 200), "Ellenőrzőpont");
    const size = spec.size && KSAB[spec.size] ? spec.size : n0 ? (n0 <= 9 ? "Könnyű" : n0 <= 16 ? "Közepes" : "Teljes") : risk === "Alacsony" ? "Könnyű" : hi ? "Teljes" : "Közepes"; p.convoy.cars = cars(KSAB[size]); p.convoy.size = size;
    if (from) { jel("erk", from.p, `Indulás: ${from.name}`); addRoutes(p, from, to); } else { const h = nearestHospital(to.p), r = route(to.p, h.p), s = safeHouse(to.p), e = route(to.p, s.p); jel("korhaz", h.p, h.name, "#4ec98a"); jel("biztos", s.p, `Biztos ház: ${s.name}`, "#4da3ff"); if (r) p.draw.push(shape("ut", "korh", r.pts, `Kórház: ${h.name}`, { auto: true })); if (e) p.draw.push(shape("ut", "kim", e.pts, "Kimenekítési útvonal", { auto: true })); }
    const L = [["Műveletvezető", "Alfa 1", "1", "Az egész műveletet irányítja, ő ad engedélyt az indulásra."], ["Védelmi vezető", "Alfa 2", "1", "Végig a védett személy mellett marad."], ["Sofőr", "Kerék 1", "1", "A limuzint vezeti, veszélynél azonnal a tartalék útvonalra tér."], ["Műszakvezető", "Bravó 1", "1", "A halfback parancsnoka, a testőrök helyét osztja."], ["Személyi védő", "Bravó 2", "1", "Bal oldali védelem ki- és beszálláskor."], ["Személyi védő", "Bravó 3", "1", "Jobb oldali védelem ki- és beszálláskor."], ["Sofőr", "Kerék 2", "2", "A Vezetőautót vezeti, tartja a sebességet és az útvonalat."], ["Mentőtiszt", "Medic", "2", "Azonnali ellátás, a kórházi útvonalat ismeri."], ["Híradós", "Híd", "2", "Rádió, napló, kapcsolat a központtal."]];
    if (RISKS.indexOf(risk)) L.push(["CAT-ügynök", "Charlie 1", "3", "Támadásnál leköti a támadókat.", "HK 416"], ["Mesterlövész", "Sólyom 1", "3", "Magas pontról fedezi az érkezést.", "AR-15"]); if (hi) L.push(["CAT-ügynök", "Charlie 2", "3", "Charlie 1 párja, oldalbiztosítás.", "HK 416"], ["Előkészítő ügynök", "Előőrs", "3", "A helyszín előzetes átvizsgálása."], ["Megfigyelő", "Sólyom 2", "3", "A tömeget és a tetőket figyeli."]);
    if (V.length > 1) L.splice(6, 0, ["Személyi védő", "Bravó 4", "1", "A többi védett személy kísérése ki- és beszálláskor."]);
    staff(p, trim(L), spec.people, must); seatCore(p);
    const full = (c) => c.seats.filter(Boolean).length;
    p.convoy.cars.filter((c) => !c.seats[0]).sort((a, b) => b.seats.some((s) => person(p, s)?.vip) - a.seats.some((s) => person(p, s)?.vip) || full(b) - full(a)).forEach((c) => { const n = p.people.length, room = !n0 || p.people.filter((x) => !x.vip).length < n0; staff(p, room ? [["Sofőr", `Kerék ${p.people.filter((x) => x.role === "Sofőr").length + 1}`, "2", `${c.name}: ${AUTO[c.t][4]}`]] : [], spec.people, must); const m = p.people[n]; if (m?.usssId) c.seats[0] = m.id; else { if (m) p.people.pop(); const k = c.seats.findIndex((x, i) => i && x && !person(p, x)?.vip && !["Műveletvezető", "Védelmi vezető", "Műszakvezető"].includes(person(p, x)?.role)); if (k > 0) { c.seats[0] = c.seats[k]; c.seats[k] = ""; } } });
    // Akkora konvoj, amekkorához ember is van (ha nem kértek kifejezetten méretet).
    if (!spec.size) p.convoy.cars = p.convoy.cars.filter((c) => full(c));
    const m = mainRoute(p); p.phases = phases(PH[kind] || PH.rendezveny, m && kind === "konvoj" ? Math.max(3, Math.ceil(travel(lineLength(m.pts), p.convoy.speed) / 60)) : 10);
    p.objectives = [p.goal, "A védett személy végig fedezve van", "Minden poszt időben elfoglalva"].map((t) => ({ id: newId("C"), text: t, state: "nyitott" }));
  }
  if (n0) resize(p, n0, spec.people, must); fillSeats(p);
  p.conting = CASES.map((c, i) => ({ id: newId("V"), case: c, action: CASE_TEXT[i] }));
  const lead = p.people.find((x) => x.role === "Műveletvezető")?.id || "";
  p.checks = ["Az útvonal bejárva, nincs akadály", "Rádiópróba mindkét csatornán", "Fegyver és felszerelés ellenőrizve", "Kórház értesítve", "Minden résztvevő tudja a feladatát", "Járművek tankolva, átvizsgálva"].map((t) => ({ id: newId("L"), text: t, own: lead, ok: false }));
  return p;
}
/* A posztra nem osztott embereket beülteti a szabad helyekre, a vezetőülést üresen hagyva. */
const POST = ["Őrhely", "Mesterlövész", "Megfigyelő", "Előkészítő ügynök"];
function fillSeats(p) { const C = p.convoy.cars.filter((c) => ["half", "cat", "lead", "spare", "id", "rear", "comm", "route"].includes(c.t)), sat = new Set(p.convoy.cars.flatMap((c) => c.seats)); p.people.filter((x) => !x.vip && x.usssId && !sat.has(x.id) && (p.kind === "sso" || !POST.includes(x.role))).forEach((x) => { const c = [...C].sort((a, b) => (x.role === "CAT-ügynök" ? (b.t === "cat") - (a.t === "cat") : 0)).find((k) => k.seats.some((s, i) => i && !s)); if (c) c.seats[c.seats.findIndex((s, i) => i && !s)] = x.id; }); }
export function seat(p) { seatCore(p); fillSeats(p); }
function seatCore(p) {
  const V = p.people.filter((x) => x.vip), need = Math.ceil(Math.max(0, V.length - 2) / 3), have = p.convoy.cars.filter((c) => c.t === "staff").length;
  if (p.convoy.cars.some((c) => c.t === "limo") && have < need) p.convoy.cars.splice(p.convoy.cars.findIndex((c) => c.t === "half") + 1, 0, ...cars(Array(need - have).fill("staff")));
  const C = p.convoy.cars, f = (r) => p.people.filter((x) => !x.vip && x.role === r), used = new Set(), put = (t, i, x) => { const c = C.find((k) => k.t === t); if (c && x && !used.has(x.id) && !c.seats[i]) { c.seats[i] = x.id; used.add(x.id); } };
  C.forEach((c) => c.seats.fill("")); const D = f("Sofőr"), G = f("Személyi védő"), T = f("CAT-ügynök");
  put("limo", 0, D[0]); put("limo", 1, f("Védelmi vezető")[0]); put("limo", 2, V[0]); put("limo", 4, V[1]); V.slice(2).forEach((x) => { const c = C.find((k) => k.t === "staff" && k.seats.slice(1).some((s) => !s)); if (c) { c.seats[c.seats.findIndex((s, i) => i && !s)] = x.id; used.add(x.id); } }); put("lead", 0, D[1]); put("lead", 1, f("Műveletvezető")[0]); put("half", 1, f("Műszakvezető")[0]); D.slice(2).forEach((d) => { const c = C.find((k) => !k.seats[0] && d.task.startsWith(k.name)); if (c) put(c.t, 0, d); }); put("half", 2, G[0]); put("half", 3, G[1]); put("cat", 1, T[0]); put("cat", 2, T[1]); put("mento", 1, f("Mentőtiszt")[0]); put("comm", 1, f("Híradós")[0]); if (!C.some((c) => c.t === "comm")) put("lead", 2, f("Híradós")[0]); if (!C.some((c) => c.t === "mento")) put("lead", 3, f("Mentőtiszt")[0]);
}

/* Védett személyek cseréje vagy a terv újraszámolása új adatokkal; az azonosító megmarad. */
export function setVips(p, names) {
  const V = names.map(asVip), n = p.people.filter((x) => !x.vip).length; p.people = [...V.map(vipRow), ...p.people.filter((x) => !x.vip && !V.some((v) => v.usssId && v.usssId === x.usssId))]; resize(p, n || 9); seat(p);
}
export function rebuild(p, ch) {
  const m = mainRoute(p), vips = p.people.filter((x) => x.vip).map((x) => x.usssId || x.name), team = p.people.filter((x) => !x.vip), site = p.draw.find((d) => d.k === "jel" && (d.t === "helyszin" || d.t === "veszely"))?.pts[0];
  const g = generate({ kind: p.kind, type: p.ssoType, name: /^(Átszállítás|Rendezvénybiztosítás|Objektumvédelem|Új művelet)/.test(p.name) ? "" : p.name, from: m && p.kind === "konvoj" ? { name: nearestPlace(m.pts[0]).name, p: m.pts[0] } : null, to: site ? { name: p.place || nearestPlace(site).name, p: site } : null, date: p.date, time: p.time, risk: p.risk, vips, count: team.length || undefined, must: team.map((x) => x.usssId).filter(Boolean), skip: p.id, ...ch });
  return savePlan({ ...g, id: p.id, createdAt: p.createdAt, createdBy: p.createdBy, notes: p.notes, channel: p.channel, backupChannel: p.backupChannel });
}
/* ---- értékelés: terv és élő helyzet ---- */
export function evaluate(p) {
  const it = [], add = (lvl, text, w, fix) => it.push({ lvl, text, w: w || 0, fix }), has = (t) => p.draw.some((d) => d.k === "jel" && d.t === t), rt = (t) => p.draw.find((d) => d.k === "ut" && d.t === t), hi = RISKS.indexOf(p.risk) >= 2, m = mainRoute(p), P = getPersonnel();
  const vip = p.people.filter((x) => x.vip), team = p.people.filter((x) => !x.vip);
  if (p.kind !== "objektum" && p.kind !== "rendezveny") { if (!m) add("hiba", "Nincs fő útvonal.", 14, "utvonal"); else if (!rt("tart")) add("hiba", "Nincs tartalék útvonal.", 10, "utvonal"); else { const c = rt("tart").common; if (c > 55) add("figyelem", `A tartalék útvonal ${c}%-ban ugyanazon az úton megy, mint a fő.`, 4); else add("ok", "Fő és tartalék útvonal is van."); } }
  if (!has("korhaz")) add("hiba", "Nincs kórház kijelölve.", 7, "korhaz"); else if (!rt("korh")) add("figyelem", "A kórházhoz nincs útvonal.", 3, "korhaz"); else add("ok", `Kórházi útvonal kész (${fmtDist(lineLength(rt("korh").pts))}).`);
  if (p.kind !== "sso" || p.ssoType === "kivonas") { if (!has("biztos")) add("figyelem", "Nincs biztos ház kijelölve.", 5, "biztos"); if (!rt("kim")) add("figyelem", "Nincs kimenekítési útvonal.", 4, "biztos"); }
  if (!has("gyul")) add("figyelem", "Nincs gyülekezőpont.", 4, "gyul");
  if (!team.length) add("hiba", "Nincs beosztott ember.", 18, "emberek"); else {
    if (!team.some((x) => x.role === "Műveletvezető")) add("hiba", "Nincs kijelölt Műveletvezető.", 10);
    const e = team.filter((x) => !x.usssId); if (e.length) add("hiba", `${e.length} beosztás betöltetlen: ${e.map((x) => x.role).join(", ")}.`, Math.min(15, e.length * 3));
    const n = team.filter((x) => !x.task); if (n.length) add("figyelem", `Nincs feladata: ${n.map((x) => x.name).join(", ")}.`, 4);
    team.forEach((x) => { const q = P.find((y) => y.usssId === x.usssId); if (!q) return; const s = skill(q), bad = (NEED[x.role] || []).filter((c) => score(q, c) != null && score(q, c) < THEORY_PASS_THRESHOLD); if (bad.length) add("figyelem", `${x.name} (${x.role}) nem érte el a ${THEORY_PASS_THRESHOLD}%-ot: ${bad.map((c) => `${c} ${score(q, c)}%`).join(", ")}.`, 3); else if (!s.n) add("figyelem", `${x.name} (${x.role}) még egy vizsgát sem tett le.`, 3); const b = busyAt(x.usssId, p.date, p.time, p.id); if (b && p.status !== "LEZART") add("hiba", `${x.name} ugyanekkor másik műveletben is szerepel: ${b.name}.`, 5); });
    if (!team.some((x) => x.role === "Mentőtiszt")) add("figyelem", "Nincs mentőtiszt a műveletben.", 4);
    if (hi && !team.some((x) => x.role === "Mesterlövész")) add("figyelem", "Magas kockázatnál kell mesterlövész.", 4);
  }
  if (p.kind !== "sso" && p.kind !== "gyakorlat") { if (!vip.length) add("figyelem", "Nincs megadva védett személy.", 4); else if (team.filter((x) => /védő|Védelmi|Műszak/.test(x.role)).length < 2) add("hiba", "A védett személy mellett kevesebb mint két testőr van.", 7); if (p.kind === "konvoj") { const S = new Set(p.convoy.cars.flatMap((c) => c.seats)), o = vip.slice(1).filter((x) => !S.has(x.id)); if (o.length) add("figyelem", `Nincs ülőhelye a konvojban: ${o.map((x) => x.name).join(", ")}.`, 4); } }
  const C = p.convoy.cars, seen = new Map(); C.forEach((c) => c.seats.forEach((s) => { if (s) seen.set(s, (seen.get(s) || 0) + 1); }));
  if (C.length && m) { const nd = C.filter((c) => !c.seats[0]); if (nd.length) add("figyelem", `${nd.length} járműnek nincs sofőrje: ${nd.slice(0, 4).map((c) => c.name).join(", ")}${nd.length > 4 ? "…" : ""}.`, Math.min(6, nd.length)); if (vip.length && !C.some((c) => c.t === "limo" && c.seats.includes(vip[0].id))) add("figyelem", "A védett személy nincs beültetve a limuzinba.", 3); } [...seen].filter(([, n]) => n > 1).forEach(([i]) => add("hiba", `${who(p, i)} egyszerre két járműben ül.`, 4));
  if (m) { const L = lineLength(m.pts); add("ok", `Fő útvonal: ${fmtDist(L)}, ${p.convoy.speed} km/h mellett ${fmtTime(travel(L, p.convoy.speed))}.`); if (p.kind !== "sso") p.draw.filter((d) => d.k === "jel" && d.t === "veszely").forEach((d) => { const q = Math.min(...m.pts.slice(1).map((b, i) => segDist(d.pts[0], m.pts[i], b))); if (q < 150) add("hiba", `A fő útvonal ${Math.round(q)} méterre elmegy egy veszélyforrás mellett${d.n ? ` (${d.n})` : ""}.`, 8, "kerul"); }); }
  if (p.phases.length < 3) add("figyelem", "Kevés a fázis, nincs rendes időrend.", 4); const cs = p.conting.filter((c) => c.action); if (cs.length < 3) add("figyelem", "Kevés a tartalékterv.", 5, "tartalek"); else add("ok", `${cs.length} esetre van tartalékterv.`);
  if (!p.goal) add("figyelem", "Nincs megfogalmazva a cél.", 3); const o = p.checks.filter((c) => !c.ok).length; if (o && p.status === "TERV") add("info", `${o} ellenőrzőpont még nyitott.`, 0);
  const total = Math.max(0, 100 - it.reduce((s, x) => s + x.w, 0)), ord = { hiba: 0, figyelem: 1, info: 2, ok: 3 };
  it.sort((a, b) => ord[a.lvl] - ord[b.lvl] || b.w - a.w);
  return { score: total, verdict: it.some((x) => x.lvl === "hiba") ? "Még nem indítható" : total >= 90 ? "Indítható" : "Indítható, hiányokkal", items: it };
}
export function segDist(q, a, b) { const dx = b[0] - a[0], dy = b[1] - a[1], l = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l)); return Math.hypot(a[0] + dx * t - q[0], a[1] + dy * t - q[1]); }
export function liveCheck(p) {
  if (p.status !== "ELO") return []; const out = [], t = elapsed(p), add = (lvl, key, text) => out.push({ lvl, key, text });
  units(p.id).forEach((u) => { if (u.st === "LE") add("hiba", `le:${u.id}:${u.at}`, `${u.name} sérült${u.x != null ? `, a legközelebbi hely: ${nearestPlace([u.x, u.y]).name}` : ""}.`); });
  orders(p.id).forEach((o) => { const s = (Date.now() - new Date(o.at)) / 1000; if (o.ack === "KIADVA" && s > 60) add("figyelem", `pr:${o.id}`, `${o.toName} nem nyugtázta a parancsot: „${o.text}”.`); if (o.ack === "NEM") add("figyelem", `nem:${o.id}`, `${o.toName} jelezte, hogy nem tudja végrehajtani: „${o.text}”.`); });
  const n = p.phases[p.phase + 1]; if (n && t > n.at + 2) add("figyelem", `ph:${n.id}`, `Késésben vagyunk: „${n.text}” ${Math.round(t - n.at)} perce esedékes.`); else if (n && n.at - t < 2 && n.at - t > 0) add("info", `ko:${n.id}`, `Két percen belül: „${n.text}”.`);
  p.objectives.filter((o) => o.state === "sikertelen").forEach((o) => add("figyelem", `ob:${o.id}`, `Nem teljesült cél: „${o.text}”.`)); return out;
}

/* ---- élő vezetés ---- */
export const elapsed = (p) => (p.startedAt ? (new Date(p.endedAt || p.heldAt || Date.now()) - new Date(p.startedAt)) / 60000 : p.phases[0]?.at ?? 0);
export function start(p, atPhase = 0) {
  p.status = "ELO"; p.endedAt = ""; p.heldAt = ""; p.phase = atPhase; const lead = p.phases[atPhase]?.at ?? 0; p.startedAt = new Date(Date.now() - lead * 60000).toISOString(); if (p.phases[atPhase]) p.phases[atPhase].done = now(); savePlan(p);
  const g = p.draw.find((d) => d.k === "jel" && (d.t === "gyul" || d.t === "erk"))?.pts[0] || mainRoute(p)?.pts[0] || p.draw[0]?.pts[0] || [0, 0], have = units(p.id);
  const add = p.people.filter((x) => !x.vip && !have.some((u) => u.id === `${p.id}:${x.id}`)).map((x, i) => ({ id: `${p.id}:${x.id}`, plan: p.id, name: x.call ? `${x.call} – ${x.name}` : x.name, usssId: x.usssId, team: x.team, st: "KESZ", x: g[0] + Math.cos(i * 2.4) * (14 + i * 5), y: g[1] + Math.sin(i * 2.4) * (14 + i * 5), at: now() }));
  if (add.length) writeDoc("op_units", [...readDoc("op_units", []), ...add]); note(p.id, "A művelet elindult.", "start"); logAudit(actorLabel(), "Művelet elindítva", `${p.id} – ${p.name}`); return p;
}
export function setPhase(p, i) { p.phase = Math.max(0, Math.min(p.phases.length - 1, i)); p.phases.forEach((f, k) => { f.done = k <= p.phase ? f.done || now() : ""; }); savePlan(p); note(p.id, `Fázis: ${p.phases[p.phase]?.text}`, "fazis"); }
export function hold(p) { if (p.status === "ELO") { p.status = "SZUNET"; p.heldAt = now(); note(p.id, "A művelet felfüggesztve.", "figyelem"); } else { p.startedAt = new Date(new Date(p.startedAt).getTime() + (Date.now() - new Date(p.heldAt || Date.now()))).toISOString(); p.heldAt = ""; p.status = "ELO"; note(p.id, "A művelet folytatódik.", "start"); } savePlan(p); }
export function finish(p, result) { p.endedAt = p.heldAt || now(); p.heldAt = ""; p.status = "LEZART"; p.result = result || ""; savePlan(p); note(p.id, `A művelet lezárva.${result ? " " + result : ""}`, "stop"); logAudit(actorLabel(), "Művelet lezárva", `${p.id} – ${p.name}`); }
export function setUnit(id, patch, delay) { const l = readDoc("op_units", []), u = l.find((x) => x.id === id); if (!u) return null; const old = u.st; Object.assign(u, patch, { at: now() }); writeDoc("op_units", l, delay); if (patch.st && patch.st !== old) note(u.plan, `${u.name}: ${UNIT[patch.st][0]}`, patch.st === "LE" ? "riaszt" : "info"); return u; }
export function order(p, unitIds, text, at) {
  const U = units(p.id), l = readDoc("op_orders", []), add = unitIds.map((i) => U.find((u) => u.id === i)).filter(Boolean).map((u) => ({ id: newId("P") + Date.now().toString(36), plan: p.id, to: u.id, usssId: u.usssId, toName: u.name, text, x: at ? at[0] : null, y: at ? at[1] : null, at: now(), by: currentSession()?.name || "", ack: "KIADVA", ackAt: "" }));
  writeDoc("op_orders", [...add, ...l]); add.forEach((o) => note(p.id, `Parancs – ${o.toName}: ${text}`, "parancs")); return add;
}
export function ack(id, st) { const l = readDoc("op_orders", []), o = l.find((x) => x.id === id); if (!o) return; o.ack = st; o.ackAt = now(); writeDoc("op_orders", l); note(o.plan, `${o.toName}: ${ACK[st][0]} – „${o.text}”`, st === "NEM" ? "figyelem" : "info"); if (st === "VETTE" && o.x != null) setUnit(o.to, { st: "UTON" }); }

/* ---- eligazítás és jelentés (Discordra másolható, 4000 karakterenként darabolva) ---- */
export function briefing(p) {
  const T = [], m = mainRoute(p), b = p.draw.filter((d) => d.k === "ut"), j = p.draw.filter((d) => d.k === "jel");
  T.push(`# 🦅 ${p.name}\n**Azonosító:** ${p.id}\n**Időpont:** ${p.date} ${p.time}\n**Helyszín:** ${p.place || "nincs megadva"}\n**Kockázat:** ${p.risk}\n**Rádió:** ${p.channel}. csatorna, tartalék: ${p.backupChannel}.`);
  if (p.goal) T.push(`## 🎯 Cél\n${p.goal}`); if (p.people.some((x) => x.vip)) T.push(`## 🛡️ Védett személy${p.people.filter((x) => x.vip).length > 1 ? "ek" : ""}\n${p.people.filter((x) => x.vip).map((x) => `${who(p, x.id)}${x.task.includes(" – ") ? `, ${x.task.split(" – ")[1]}` : ""}`).join("\n")}`);
  const te = p.people.filter((x) => !x.vip); if (te.length) T.push(`## 👥 Beosztás\n${te.map((x) => `**${who(p, x.id)}** – ${x.role}${x.weapon ? `, ${x.weapon}` : ""}\n${x.task || "Nincs feladat megadva."}`).join("\n")}`);
  if (p.phases.length) T.push(`## ⏱️ Fázisok\n${p.phases.map((f) => `**H${clock(f.at)}** ${f.text}`).join("\n")}`);
  if (b.length) T.push(`## 🛣️ Útvonalak\n${b.map((r) => `**${UTV[r.t]?.[0] || "Útvonal"}:** ${r.n || ""} (${fmtDist(lineLength(r.pts))}, ${fmtTime(travel(lineLength(r.pts), p.convoy.speed))})`).join("\n")}`);
  if (j.length) T.push(`## 📍 Pontok\n${j.map((r) => `**${r.n || JEL[r.t]?.[0]}** – ${nearestPlace(r.pts[0]).name} közelében${szektor(r.pts[0]) ? `, ${szektor(r.pts[0])} szektor` : ""}${r.own ? `, felelős: ${who(p, r.own)}` : ""}`).join("\n")}`);
  { const z = p.draw.filter((d) => (d.k === "zona" || d.k === "kor") && (d.n || d.own)); if (z.length) T.push(`## 🗺️ Területek\n${z.map((r) => { const c = r.k === "kor" ? r.pts[0] : [r.pts.reduce((a, q) => a + q[0], 0) / r.pts.length, r.pts.reduce((a, q) => a + q[1], 0) / r.pts.length], f = (r.fz || []).map((i) => p.phases.find((x) => x.id === i)?.text).filter(Boolean); return `**${r.n || (r.k === "kor" ? "Kör" : "Zóna")}** – ${szektor(c) ? `${szektor(c)} szektor` : nearestPlace(c).name}${r.own ? `, felelős: ${who(p, r.own)}` : ""}${f.length ? `. Csak ekkor: ${f.join(", ")}` : ""}`; }).join("\n")}`); }
  if (m && p.convoy.cars.length) T.push(`## 🚘 Konvoj (${p.convoy.speed} km/h, ${p.convoy.gap} m követés)\n${p.convoy.cars.map((c, i) => `**${i + 1}. ${c.name}**${c.plate ? ` (${c.plate})` : ""}: ${c.seats.map((s, k) => (s ? `${AUTO[c.t][1][k]}: ${who(p, s)}` : "")).filter(Boolean).join(", ") || "nincs beosztva"}`).join("\n")}`);
  if (p.conting.length) T.push(`## ⚠️ Tartaléktervek\n${p.conting.map((c) => `**${c.case}:** ${c.action}`).join("\n")}`); if (p.notes) T.push(`## 📝 Megjegyzés\n${p.notes}`);
  return split(T);
}
export function report(p) {
  const L = log(p.id).slice().reverse(), O = orders(p.id), t = (x) => new Date(x).toLocaleTimeString("hu-HU", { hour: "2-digit", minute: "2-digit", second: "2-digit" }), k = O.filter((o) => o.ackAt && o.ack !== "NEM").map((o) => (new Date(o.ackAt) - new Date(o.at)) / 1000), done = p.objectives.filter((o) => o.state === "kész").length;
  return split([`# 📋 Műveleti jelentés: ${p.name}\n**Azonosító:** ${p.id}\n**Kezdés:** ${p.startedAt ? new Date(p.startedAt).toLocaleString("hu-HU") : "–"}\n**Időtartam:** ${fmtTime(Math.max(0, elapsed(p) * 60))}\n**Eredmény:** ${p.result || STATUS[p.status]}`, `## 🎯 Célok (${done}/${p.objectives.length})\n${p.objectives.map((o) => `${o.state === "kész" ? "✅" : o.state === "sikertelen" ? "❌" : "⬜"} ${o.text}`).join("\n")}`, `## 📡 Parancsok\nKiadva: ${O.length}, végrehajtva: ${O.filter((o) => o.ack === "KESZ").length}, elutasítva: ${O.filter((o) => o.ack === "NEM").length}${k.length ? `\nÁtlagos válaszidő: ${fmtTime(k.reduce((a, b) => a + b, 0) / k.length)}` : ""}\nSérült egységek: ${L.filter((x) => x.kind === "riaszt").length}`, `## 🕐 Napló\n${L.map((x) => `${t(x.at)} ${x.text}`).join("\n") || "Üres."}`]);
}
function split(parts) { const out = []; let c = ""; parts.join("\n\n").split("\n").forEach((l) => { if ((c + "\n" + l).length > 3900) { out.push(c); c = l; } else c = c ? c + "\n" + l : l; }); if (c) out.push(c); return out; }

/* ---- kiképzés: a valós vizsgaeredményekből ---- */
const DRILL = {
  0: ["Bázisbejárás, beléptetési rend", "Őrhely átadása és átvétele"], ADM: ["Ügyirat kitöltése és iktatása", "Ügyfélfogadás szimulált ügyféllel"], LSNTA: ["Adóellenőrzés lépései szerepjátékban", "Bizonylatok ellenőrzése"], A: ["A szolgálat felépítése, jogkörök", "Alapállás és mozgás a védett személy körül"], G1: ["Futás menetfelszerelésben, 2 km", "Akadálypálya időre"], K: ["Rádióforgalmazás zavarásban", "Jelentés 15 másodpercben"], L: ["Rádiókódok felismerése hallás után", "Kódváltás riasztásnál"], R: ["Szolgálati napló vezetése", "Jelentés írása egy lejátszott esetről"], E: ["Elsősegély tűz alatt", "Sérült szállítása"], F: ["Lőtéri alapgyakorlat, Glock 17", "Tárcsere mozgás közben"], G2: ["Lefegyverzés közelről", "Bilincselés ellenálló személynél"], C: ["Konvoj együtt tartása forgalomban", "Kiválás és felzárkózás"], B1: ["Kormányzati jármű vezetése városban", "Vészfékezés, kikerülés"], B2: ["Üldözés elől kitérés", "J-forduló és tolatásból kiállás"], D: ["Épület megközelítése párban", "Fedezés és mozgás"], F2: ["Szobatisztázás", "Behatolás két irányból"], O: ["Helyszínbejárás és kockázatlista", "Útvonal és tartalék kijelölése"], GSD1: ["Állapotfelmérés 60 másodperc alatt", "Vérzéscsillapítás"], GSD2: ["Harctéri ellátás füstben", "Sebesült kivonása"], GSD3: ["Tömeges sérülteset rangsorolása", "Átadás a kórháznak"] };
export function trainingNeeds() { const by = {}; getPersonnel().forEach((p) => { if (SKIP.test(p.position || "") || VIP.includes(p.position)) return; Object.entries(p.modules || {}).forEach(([c, m]) => { if (m.theory != null && m.theory < THEORY_PASS_THRESHOLD) (by[c] ||= { fail: [], none: [] }).fail.push(p); }); ["0", "A", "K"].forEach((c) => { if (score(p, c) == null) (by[c] ||= { fail: [], none: [] }).none.push(p); }); }); return Object.entries(by).map(([code, v]) => ({ code, name: moduleByCode(code)?.name || code, ...v, n: v.fail.length * 2 + v.none.length })).sort((a, b) => b.n - a.n); }
/* spec: {title, modules, people:[usssId], date, time, place, instructor, minutes, steps, drills, criteria, notes} */
/* Ki oktathat egy modult? Csak az, aki az Oktatói nyilvántartásban az adott modulhoz fel van véve ÉS a jelenlegi
   állomány aktív tagja. Az LSNTA-modult az LSNTA mindenkori vezetője is oktathatja. */
const FAM = { H1: "H", H2: "H", I1: "I", I2: "I", J1: "J", J2: "J" };
export function teachers(code) {
  const P = getPersonnel(), key = FAM[code] || code, free = plain(getModuleInstructor(key)), out = [];
  getInstructors().filter((i) => (i.modules || []).some((m) => m === code || m === key)).forEach((i) => { const p = P.find((x) => plain(x.name) === plain(i.name)); out.push({ name: i.name, usssId: p?.usssId || "", ok: !!p && p.status === "Aktív", why: !p ? "Nincs a jelenlegi állományban" : p.status !== "Aktív" ? `Állapota: ${p.status}` : "Kijelölt oktató" }); });
  P.filter((p) => !out.some((o) => o.usssId === p.usssId) && ((free && free.includes(plain(p.name))) || (code === "LSNTA" && /LSNTA/.test(p.position)))).forEach((p) => out.push({ name: p.name, usssId: p.usssId, ok: p.status === "Aktív", why: code === "LSNTA" ? "Az LSNTA vezetője" : "Kijelölt oktató" }));
  return out;
}
export const canTeach = (p, codes) => codes.filter((c) => !teachers(c).some((t) => t.ok && t.usssId === p?.usssId));   // amit NEM oktathat
export function makeTraining(spec) {
  const need = trainingNeeds(), codes = (spec.modules || []).filter((c) => moduleByCode(c)); if (!codes.length) codes.push(need[0]?.code || "A"); const P = getPersonnel(), v = codes.map((c) => need.find((n) => n.code === c)).filter(Boolean);
  const ids = spec.people?.length ? spec.people : [...new Set(v.flatMap((n) => [...n.fail, ...n.none]).map((p) => p.usssId))].slice(0, 12), names = codes.map((c) => moduleByCode(c).name);
  const T = codes.map(teachers), teach = spec.instructor || T.flat().filter((t) => t.ok && T.every((l) => l.some((o) => o.ok && o.usssId === t.usssId))).sort((a, b) => ids.includes(a.usssId) - ids.includes(b.usssId))[0]?.name || "", tp = P.find((p) => p.name === teach); if (tp && !spec.people?.length) { const k = ids.indexOf(tp.usssId); if (k >= 0) ids.splice(k, 1); }
  const total = Math.max(30, +spec.minutes || 90), dr = spec.drills?.length ? spec.drills : codes.flatMap((c) => DRILL[c] || [`${moduleByCode(c).name}: gyakorlati feladat`]), [hh, mm] = (spec.time || "19:00").split(":").map(Number); let t = hh * 60 + (mm || 0);
  const plan = spec.steps?.length ? spec.steps.map((s) => ({ min: +s.min || 10, text: s.text })) : [{ min: Math.round(total * .1), text: "Eligazítás, létszámellenőrzés, balesetvédelem" }, { min: Math.round(total * .25), text: `Elmélet: ${names.join(", ")}` }, ...dr.slice(0, 5).map((d) => ({ min: Math.max(5, Math.round((total * .45) / Math.min(5, dr.length))), text: `Gyakorlat: ${d}` })), { min: Math.round(total * .12), text: "Számonkérés" }, { min: Math.round(total * .08), text: "Értékelés, visszajelzés egyenként" }];
  const program = plan.map((s) => { const a = `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; t += s.min; return { at: a, min: s.min, text: s.text, done: false }; });
  const criteria = spec.criteria?.length ? spec.criteria : [`Elméleti eredmény legalább ${THEORY_PASS_THRESHOLD}%`, "A gyakorlatot önállóan, segítség nélkül hajtja végre", "Szabályos, rövid rádiójelentés", "Biztonsági szabályok betartása"];
  return createTrainingPlan({ title: spec.title || `Kiképzés: ${names.join(", ")}`, moduleCodes: codes, plannedDate: spec.date || new Date(Date.now() + 864e5).toISOString().slice(0, 10), location: spec.place || "", instructor: teach, participants: ids, objectives: spec.objectives || `A résztvevők a végén önállóan alkalmazzák: ${names.join(", ")}.`, notes: spec.notes || "", startTime: spec.time || "19:00", program, criteria }, actorLabel());
}
export const upcomingTrainings = () => getTrainingPlans().filter((t) => t.status === "TERVEZETT" || t.status === "FOLYAMATBAN");
