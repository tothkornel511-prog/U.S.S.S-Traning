/* Székhely felvétele és szerkesztése – a tervezőtérkép és a nyitott művelet is ezt az űrlapot használja. */
import { esc, toast, openModal, closeModal } from "../utils.js?v=110";
import { readXY } from "../ops/geo.js?v=110";
import { SZERV, EPULET, saveHq, deleteHq, szin } from "../ops/hq.js?v=110";

export function hqForm(h, done = () => {}) {
  const uj = !h.id, o = (l, v) => Object.entries(l).map(([k, n]) => `<option value="${k}"${k === v ? " selected" : ""}>${esc(Array.isArray(n) ? n[0] : n)}</option>`).join("");
  openModal(`<div class="modal-head"><h3>${uj && h.regi ? `${esc(h.regi)} – székhely adatai` : uj ? "Új székhely vagy épület" : esc(h.name)}</h3><button class="modal-close" data-close-modal>×</button></div><form id="hq">
    <div class="grid grid-2"><div class="field"><label for="hq-szerv">Szervezet</label><select id="hq-szerv">${o(SZERV, h.szerv || "pd")}</select></div><div class="field"><label for="hq-fajta">Mi ez?</label><select id="hq-fajta">${o(EPULET, h.fajta || "hq")}</select></div></div>
    <div class="field" id="hq-mas"><label for="hq-szn">A szervezet neve</label><input id="hq-szn" maxlength="60" value="${esc(h.szervnev || "")}" placeholder="például LSNTA"></div>
    <div class="field"><label for="hq-nev">Az épület neve</label><input id="hq-nev" maxlength="80" required value="${esc(h.name || "")}" placeholder="például Mission Row rendőrség"></div>
    <div class="grid grid-2"><div class="field"><label for="hq-xy">Pozíció (X, Y)</label><input id="hq-xy" required value="${h.p[0].toFixed(1)}, ${h.p[1].toFixed(1)}" spellcheck="false"></div><div class="field"><label for="hq-c">Szín</label><input type="color" id="hq-c" value="${esc(szin(h.szerv ? h : { szerv: "pd" }))}"></div></div>
    <div class="grid grid-2"><div class="field"><label for="hq-radio">Rádiócsatorna</label><input id="hq-radio" maxlength="40" value="${esc(h.radio || "")}"></div><div class="field"><label for="hq-kap">Kapcsolattartó</label><input id="hq-kap" maxlength="80" value="${esc(h.kapcsolat || "")}"></div></div>
    <div class="field"><label for="hq-note">Megjegyzés</label><textarea id="hq-note" rows="2" maxlength="600">${esc(h.note || "")}</textarea></div>
    <div class="flex justify-between mt-2">${uj ? `<button type="button" class="btn" data-close-modal>Mégse</button>` : `<button type="button" class="btn btn-danger" id="hq-del">Törlés</button>`}<button class="btn btn-gold">Mentés</button></div></form>`);
  const g = (i) => document.getElementById(`hq-${i}`), mas = () => { g("mas").hidden = g("szerv").value !== "egyeb"; }; mas(); let sajat = !!h.c; g("c").oninput = () => (sajat = true);
  g("szerv").onchange = () => { mas(); if (!sajat) g("c").value = SZERV[g("szerv").value][1]; };
  if (!uj) g("del").onclick = () => { const b = g("del"); if (!b.dataset.ok) { b.dataset.ok = 1; b.textContent = "Biztosan törlöd?"; return; } deleteHq(h.id); closeModal(); toast("Székhely törölve"); done(null); };
  document.getElementById("hq").onsubmit = (e) => { e.preventDefault(); const p = readXY(g("xy").value); if (!p) return toast("Ezt nem tudom koordinátaként olvasni. Példa: 441.1, -982.5", "warn"); const sz = g("szerv").value, s = saveHq({ ...h, name: g("nev").value.trim(), szerv: sz, szervnev: g("szn").value.trim(), fajta: g("fajta").value, p, c: sajat && g("c").value !== SZERV[sz][1] ? g("c").value : "", radio: g("radio").value.trim(), kapcsolat: g("kap").value.trim(), note: g("note").value.trim() }); closeModal(); toast(`Mentve: ${s.name}`); done(s); };
}
