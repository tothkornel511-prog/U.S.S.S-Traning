/* Állami szervek székhelyei és a hozzájuk tartozó épületek. Közös adat: aki szerkeszt, mindenkinek változtatja. */
import { readDoc, writeDoc, newId, logAudit } from "../store.js?v=111";
import { actorLabel } from "../auth.js?v=111";
import { HELY } from "./const.js?v=111";
import { hely, setPlaces } from "./geo.js?v=111";

export const SZERV = { usss: ["U.S. Secret Service", "#d2ae52"], kormany: ["Kormány", "#f2efe7"], pd: ["Rendőrség", "#4da3ff"], sheriff: ["Seriffhivatal", "#c98a4a"], fib: ["Szövetségi nyomozók", "#8f7bff"], ems: ["Mentők", "#ff6b5e"], tuz: ["Tűzoltóság", "#ff9340"], hadsereg: ["Hadsereg", "#8fae5a"], birosag: ["Bíróság", "#cfd6e2"], borton: ["Büntetés-végrehajtás", "#a3917a"], hatar: ["Határőrség, vám", "#3fc0b0"], egyeb: ["Más szervezet", "#b9c4d6"] };
export const EPULET = { hq: "Székhely", ors: "Őrs, kirendeltség", korhaz: "Kórház", garazs: "Garázs, járműtelep", heli: "Helikopter-leszálló", biztos: "Biztos ház", raktar: "Raktár, fegyverszoba", kikepzo: "Kiképzőközpont", mas: "Más épület" };
const PAJZS = "M12 2.500l8 3v6c0 5-3.400 8.600-8 10-4.600-1.400-8-5-8-10v-6z", IK = { hq: PAJZS, ors: "M4 21V9l8-5 8 5v12zM9 21v-6h6v6", korhaz: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z", garazs: "M3 20V9l9-5 9 5v11M6 20v-7h12v7M6 16.500h12", heli: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 8v8M15 8v8M9 12h6", biztos: "M4 11l8-7 8 7v9H4zM10 20v-6h4v6", raktar: "M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9", kikepzo: "M2 9l10-5 10 5-10 5zM6 11.500V17c3 2.600 9 2.600 12 0v-5.500", mas: "M5 21V4h14v17zM9 8h2M13 8h2M9 12h2M13 12h2M10 21v-4h4v4" };
const utak = new Map(); export const hqIcon = (k) => { if (!utak.has(k)) utak.set(k, new Path2D(IK[k] || IK.mas)); return utak.get(k); };
export const nev = (h) => (h.szerv === "egyeb" && h.szervnev) || SZERV[h.szerv]?.[0] || "Szervezet";
export const szin = (h) => h.c || SZERV[h.szerv]?.[1] || "#b9c4d6";
/* A beépített ismert helyek (kórház, reptér, bank…) áthelyezése és törlése. */
export const places = () => readDoc("op_places", {});
const off = (n) => { const v = places(); writeDoc("op_places", { ...v, off: [...new Set([...(v.off || []), ...n.filter(Boolean)])] }); };
export function movePlace(n, p) { const v = places(); writeDoc("op_places", { ...v, pos: { ...v.pos, [n]: p.map((k) => +k.toFixed(1)) } }); logAudit(actorLabel(), "Ismert hely áthelyezve", n); }
export function dropPlace(n) { off([n]); logAudit(actorLabel(), "Ismert hely törölve", n); }
export function resetPlaces() { const r = hqs().map((h) => h.regi).filter(Boolean); writeDoc("op_places", { off: r }); logAudit(actorLabel(), "Ismert helyek alaphelyzetben", ""); }
export const known = () => hely().map((h) => ({ name: h[0], p: [h[1], h[2]] }));
export const hqs = () => readDoc("op_hq", []);
export function saveHq(h) { const l = hqs(), i = l.findIndex((x) => x.id === h.id); h = { ...h, id: h.id || newId("SZ") + Date.now().toString(36), p: h.p.map((v) => +v.toFixed(1)) }; if (i >= 0) l[i] = h; else { l.push(h); if (h.regi) off([h.regi]); } writeDoc("op_hq", l); logAudit(actorLabel(), i >= 0 ? "Székhely módosítva" : "Székhely felvéve", h.name); return h; }
export function deleteHq(id) { const h = hqs().find((x) => x.id === id); writeDoc("op_hq", hqs().filter((x) => x.id !== id)); if (h) logAudit(actorLabel(), "Székhely törölve", h.name); return h; }
/* A játék ismert épületei kiindulásnak: a hiányzókat veszi fel, a meglévőket nem bántja. */
const ALAP = [["Kormányépület", "kormany", "hq", -545, -204], ["Mission Row rendőrség", "pd", "hq", 441, -982], ["Vespucci rendőrség", "pd", "ors", -1095, -835], ["Davis rendőrség", "pd", "ors", 360, -1585], ["Sandy Shores seriffhivatal", "sheriff", "hq", 1853, 3686], ["Paleto Bay seriffhivatal", "sheriff", "ors", -440, 6020], ["Szövetségi nyomozók székháza", "fib", "hq", 105, -745], ["Pillbox Hill kórház", "ems", "hq", 300, -585], ["Strawberry kórház", "ems", "korhaz", 338, -1395], ["Mount Zonah kórház", "ems", "korhaz", -449, -340], ["Paleto Bay kórház", "ems", "korhaz", -247, 6331], ["Fort Zancudo", "hadsereg", "hq", -2050, 3130], ["Bolingbroke börtön", "borton", "hq", 1850, 2600]];
export function alapHq() { const l = hqs(), uj = ALAP.filter((a) => !l.some((h) => Math.hypot(h.p[0] - a[3], h.p[1] - a[4]) < 120)).map((a, i) => ({ id: newId("SZ") + Date.now().toString(36) + i, name: a[0], szerv: a[1], fajta: a[2], p: [a[3], a[4]], regi: HELY.find((h) => h[1] === a[3] && h[2] === a[4])?.[0] || "", radio: "", note: "" })); if (uj.length) { off(uj.map((h) => h.regi)); writeDoc("op_hq", [...l, ...uj]); logAudit(actorLabel(), "Székhely felvéve", `${uj.length} ismert épület`); } return uj.length; }
setPlaces(() => hqs().map((h) => ({ name: h.name, regi: h.regi, p: h.p, korhaz: h.fajta === "korhaz" || h.szerv === "ems", biztos: h.fajta === "biztos" || (h.fajta === "hq" && h.szerv !== "ems") })), places);
