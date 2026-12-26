/* SSO NYOMOZATI RÉSZLEG – adatok. Zárt rész: a hozzáférést az auth.js canInvestigate, élő módban a szerver dönti el. */
import { readDoc, writeDoc, newId, getPersonnel } from "../store.js?v=114";
import { currentSession, hasSection, isSuperAdmin, isLeader, investigators, NYOM_HELY, SUPER_ADMIN_ID } from "../auth.js?v=114";

export const TYPES = ["Terrorveszély", "Merényletterv", "Nagy szervezet", "Korrupció", "Beépített ember, kiszivárgás", "Fegyver- és kábítószer-kereskedelem", "Pénzmosás", "Emberrablás, zsarolás", "Egyéb"];
export const PRIO = { K: ["Kritikus", "#ff5a4d"], M: ["Magas", "#e08a3c"], N: ["Normál", "#d2ae52"], A: ["Alacsony", "#8d93a1"] };
export const STATUS = { NYITOTT: ["Nyitott", "#d2ae52"], MEGFIGYELES: ["Megfigyelés", "#4da3ff"], BEVETES: ["Bevetésre kész", "#ff5a4d"], SZUNETEL: ["Szünetel", "#8d93a1"], LEZART: ["Lezárva", "#4ec98a"] };
export const ROLES = ["Fő célszemély", "Gyanúsított", "Társ", "Tanú", "Informátor", "Sértett", "Ismeretlen szerep"];
export const DANGER = { 0: ["Nincs adat", "#8d93a1"], 1: ["Alacsony veszély", "#4ec98a"], 2: ["Közepes veszély", "#d2ae52"], 3: ["Magas veszély", "#ff5a4d"] };
export const EVID = ["Tanúvallomás", "Fénykép, felvétel", "Tárgyi bizonyíték", "Megfigyelés", "Lehallgatás", "Pénzügyi adat", "Dokumentum", "Informátor jelzése"];
export const REL = { 3: ["Megerősített", "#4ec98a"], 2: ["Valószínű", "#d2ae52"], 1: ["Ellenőrizetlen", "#e08a3c"], 0: ["Cáfolt", "#8d93a1"] };
export const NODES = { hely: ["Helyszín", "#4ec98a"], jarmu: ["Jármű", "#4da3ff"], szerv: ["Szervezet", "#b48cff"], jegyzet: ["Jegyzet", "#d2ae52"] };
const MAXKEP = 40, KEPHATAR = 5e6;

export const me = () => currentSession()?.usssId || "";
export const person = (id) => getPersonnel().find((p) => p.usssId === id);
export const nameOf = (id) => person(id)?.name || id || "";
const need = () => { if (!hasSection("nyomozas")) throw new Error("Ehhez nincs hozzáférésed."); };

/* ---- kik férnek hozzá ---- */
export const seats = () => investigators().map((t) => t.usssId);
export function team() {
  const P = getPersonnel(), s = seats(), r = P.filter((p) => p.usssId === SUPER_ADMIN_ID || isLeader(p)).map((p) => p.usssId);
  return { fix: r, seats: s, all: [...new Set([...r, ...s])] };
}
export const canManage = () => isSuperAdmin();                       // helyet csak az SSO parancsnoka oszt
export const canDelete = () => isSuperAdmin() || isLeader(person(me()));
export function addSeat(id) {
  if (!canManage()) throw new Error("Helyet csak az SSO parancsnoka oszthat.");
  const l = investigators(); if (team().all.includes(id)) throw new Error("Már hozzáfér a részleghez."); if (l.length >= NYOM_HELY) throw new Error("Mind az öt hely foglalt.");
  if (!person(id)) throw new Error("Nincs ilyen ember az állományban.");
  return writeDoc("sso_nyom_tagok", [...l, { usssId: id, at: new Date().toISOString() }]);
}
export function dropSeat(id) { if (!canManage()) throw new Error("Helyet csak az SSO parancsnoka vehet el."); return writeDoc("sso_nyom_tagok", investigators().filter((t) => t.usssId !== id)); }

/* ---- ügyek ---- */
export const cases = () => readDoc("sso_nyom_ugyek", []);
export const getCase = (id) => cases().find((c) => c.id === id);
const uid = (p) => newId(p) + Math.random().toString(36).slice(2, 6);
const note = (c, text) => { c.log = [{ at: new Date().toISOString(), by: me(), text }, ...(c.log || [])].slice(0, 200); };
function store(c) { const l = cases(), i = l.findIndex((x) => x.id === c.id); if (i < 0) l.unshift(c); else l[i] = c; if (writeDoc("sso_nyom_ugyek", l) === false) throw new Error("Betelt a böngésző tárhelye. Törölj egy régi képet."); return c; }
/* Minden módosítás a legfrissebb állapotból indul, így más közben írt adata nem vész el. */
export function edit(id, text, fn) { need(); const c = getCase(id); if (!c) throw new Error("Ez az ügy már nincs meg."); fn(c); c.mod = new Date().toISOString(); if (text) note(c, text); return store(c); }
export function create(f) {
  need(); if (!f.name?.trim()) throw new Error("Adj nevet az ügynek.");
  const no = Math.max(0, ...cases().map((c) => +String(c.no).replace(/\D/g, "") || 0)) + 1, now = new Date().toISOString();
  const c = { id: uid("NYU"), no: `NY-${String(no).padStart(3, "0")}`, name: f.name.trim(), type: f.type || TYPES[0], prio: f.prio || "N", status: "NYITOTT", lead: f.lead || me(), team: [], goal: f.goal || "", theory: "", open: now, mod: now, due: f.due || "", persons: [], evid: [], tasks: [], ev: [], nodes: [], links: [], pos: {}, log: [] };
  note(c, "Ügy megnyitva"); return store(c);
}
export function remove(id) { if (!canDelete()) throw new Error("Ügyet csak a vezetés törölhet."); const r = writeDoc("sso_nyom_ugyek", cases().filter((c) => c.id !== id)); purge(); return r; }
export const LISTS = { persons: "SZ", evid: "BZ", tasks: "FE", ev: "ES", nodes: "PT", links: "KP" };
const NEV = { persons: "Személy", evid: "Bizonyíték", tasks: "Feladat", ev: "Esemény", nodes: "Tábla elem", links: "Kapcsolat" };
const label = (r) => r.name || r.title || r.text || r.label || "";
export function put(cid, list, rec) {
  let id = rec.id; edit(cid, `${NEV[list]} ${id ? "módosítva" : "felvéve"}${label(rec) ? `: ${label(rec).slice(0, 80)}` : ""}`, (c) => {
    if (id) { const r = c[list].find((x) => x.id === id); if (!r) throw new Error("Ezt közben más törölte."); Object.assign(r, rec); } else { id = uid(LISTS[list]); c[list].push({ ...rec, id, by: me(), at: new Date().toISOString() }); }
  }); return id;
}
export function drop(cid, list, id) {
  edit(cid, `${NEV[list]} törölve: ${label(getCase(cid)?.[list].find((x) => x.id === id) || {}).slice(0, 80)}`, (c) => { c[list] = c[list].filter((x) => x.id !== id); if (list !== "links") { c.links = c.links.filter((l) => l.a !== id && l.b !== id); delete c.pos[id]; } }); purge();
}
export function seen(id) { const k = "usss_nyom_lattam", l = (sessionStorage.getItem(k) || "").split(","); if (l.includes(id)) return; sessionStorage.setItem(k, [...l, id].join(",")); edit(id, "Megnyitotta az ügyet", () => {}); }

/* ---- képek: külön adatban, mert nagyok ---- */
export const image = (id) => (id ? readDoc("sso_nyom_kepek", []).find((k) => k.id === id)?.src : "") || "";
export function saveImage(src) {
  need(); const l = readDoc("sso_nyom_kepek", []); if (l.length >= MAXKEP || l.reduce((s, k) => s + k.src.length, src.length) > KEPHATAR) throw new Error("Betelt a nyomozati képek tárhelye. Törölj egy régi képet.");
  const id = uid("NK"); if (writeDoc("sso_nyom_kepek", [...l, { id, src }]) === false) throw new Error("Nem fér el a böngésző tárhelyén."); return id;
}
export function purge() { const u = new Set(cases().flatMap((c) => [...c.persons, ...c.evid].map((x) => x.kep))), l = readDoc("sso_nyom_kepek", []); if (l.some((k) => !u.has(k.id))) writeDoc("sso_nyom_kepek", l.filter((k) => u.has(k.id))); }

/* ---- kapcsolati tábla ---- */
export const nodes = (c) => [...c.persons.map((p) => ({ id: p.id, k: "szemely", t: p.name, s: p.role, c: DANGER[p.danger || 0][1], kep: p.kep })), ...c.evid.map((e) => ({ id: e.id, k: "biz", t: e.title, s: e.type, c: REL[e.rel ?? 1][1], kep: e.kep })), ...c.nodes.map((n) => ({ id: n.id, k: "pont", t: n.label, s: NODES[n.k]?.[0] || "", c: NODES[n.k]?.[1] || "#d2ae52" }))];
export function layout(c) {                                          // személyek középen, a többi köréjük
  const N = nodes(c), out = {}, P = N.filter((n) => n.k === "szemely"), Q = N.filter((n) => n.k !== "szemely");
  const ring = (l, r0, ph) => { let i = 0, r = r0; while (i < l.length) { const n = Math.min(l.length - i, Math.max(1, Math.floor((2 * Math.PI * r) / 235))); for (let j = 0; j < n; j++) { const a = ph + (j / n) * 2 * Math.PI; out[l[i + j].id] = [Math.round(Math.cos(a) * r * 1.35), Math.round(Math.sin(a) * r)]; } i += n; r += 170; } return r; };
  if (P.length) { const f = P.findIndex((n) => n.s === ROLES[0]), [m] = P.splice(Math.max(0, f), 1); out[m.id] = [0, 0]; }
  ring(Q, ring(P, 190, 0), -Math.PI / 2 + .3); return out;
}
/* Akinek még nincs helye, az automatikus helyet kap; a kézzel mozgatott a helyén marad. */
export const places = (c) => { const a = layout(c), o = {}; nodes(c).forEach((n) => (o[n.id] = c.pos[n.id] || a[n.id])); return o; };

export const timeline = (c) => [...c.ev.map((e) => ({ id: e.id, d: e.date, h: e.time || "", t: e.text, s: "", l: "ev" })), ...c.evid.filter((e) => e.date).map((e) => ({ id: e.id, d: e.date, h: e.time || "", t: e.title, s: e.type, l: "evid" }))].sort((a, b) => (a.d + a.h).localeCompare(b.d + b.h));
export const late = (t) => !t.done && t.due && t.due < new Date().toLocaleDateString("sv-SE");
/* Mi hiányzik még ahhoz, hogy az ügy megálljon? */
export function gaps(c) {
  const g = []; if (!c.goal) g.push("Nincs leírva, mit kell kideríteni."); if (!c.persons.length) g.push("Nincs még egyetlen személy sem az ügyben."); else if (!c.persons.some((p) => p.role === ROLES[0])) g.push("Nincs kijelölve fő célszemély.");
  if (!c.evid.length) g.push("Nincs bizonyíték."); else if (!c.evid.some((e) => +(e.rel ?? 1) === 3)) g.push("Egyik bizonyíték sincs megerősítve.");
  const n = c.persons.filter((p) => !c.links.some((l) => l.a === p.id || l.b === p.id)); if (c.persons.length > 1 && n.length) g.push(`Nincs bekötve a kapcsolati táblába: ${n.map((p) => p.name).join(", ")}.`);
  const l = c.tasks.filter(late); if (l.length) g.push(`${l.length} feladat határideje lejárt.`); if (!c.tasks.some((t) => !t.done) && c.status !== "LEZART") g.push("Nincs nyitott feladat, az ügy nem halad."); return g;
}
export function report(c) {
  const h = (t, l) => (l.length ? `\n**${t}**\n${l.map((x) => `- ${x}`).join("\n")}\n` : "");
  const s = `# ${c.no} – ${c.name}\n${c.type} · ${PRIO[c.prio][0]} fontosság · ${STATUS[c.status][0]}\nVezető nyomozó: ${nameOf(c.lead)}${c.team.length ? ` · Csapat: ${c.team.map(nameOf).join(", ")}` : ""}\n${c.goal ? `\n**Mit kell kideríteni**\n${c.goal}\n` : ""}${c.theory ? `\n**Jelenlegi feltételezés**\n${c.theory}\n` : ""}${h("Személyek", c.persons.map((p) => `${p.name}${p.alias ? ` („${p.alias}”)` : ""}: ${p.role}, ${DANGER[p.danger || 0][0].toLowerCase()}`))}${h("Bizonyítékok", c.evid.map((e) => `${e.title} (${e.type}, ${REL[e.rel ?? 1][0].toLowerCase()})`))}${h("Idővonal", timeline(c).map((t) => `${t.d} ${t.h} ${t.t}`))}${h("Nyitott feladatok", c.tasks.filter((t) => !t.done).map((t) => `${t.text}${t.who ? ` – ${nameOf(t.who)}` : ""}${t.due ? `, ${t.due}` : ""}`))}`;
  return s.length > 3990 ? s.slice(0, 3960).replace(/\n[^\n]*$/, "") + "\n…a teljes ügy az oldalon." : s;
}
export const info = () => { need(); return cases().map((c) => ({ ugy: `${c.no} ${c.name}`, fajta: c.type, fontossag: PRIO[c.prio][0], allapot: STATUS[c.status][0], vezeto: nameOf(c.lead), cel: c.goal, feltetelezes: c.theory, szemelyek: c.persons.map((p) => `${p.name} (${p.role})`), bizonyitekok: c.evid.map((e) => `${e.title} – ${REL[e.rel ?? 1][0]}`), nyitott_feladatok: c.tasks.filter((t) => !t.done).map((t) => `${t.text}${t.due ? `, határidő: ${t.due}` : ""}`), hianyok: gaps(c) })); };
