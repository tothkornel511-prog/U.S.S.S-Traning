/* ARGUS nagy kijelző: minden felirata élő adat, és ARGUS maga is átírhatja (kijelzo eszköz). */
import { esc } from "../utils.js?v=32";
import { currentSession, hasSection, ROLES } from "../auth.js?v=24";
import { live, ping, onLive } from "../live.js?v=1";
import { argus, onArgus } from "../argus/engine.js?v=1";
import { hud } from "../argus/hud.js?v=1";
import { mountChat, STATE } from "../argus/chat.js?v=1";
import { plans, units, UNIT, mainRoute, elapsed } from "../ops/model.js?v=1";
import { state as sso, ALERT } from "../ops/sso.js?v=1";
import { toUV } from "../ops/geo.js?v=1";
const C = { zold: "#46e04a", arany: "#ffb83e", piros: "#ff5a4d", kek: "#5fb0ff", feher: "#d9dbe0" };
const two = (n) => String(Math.floor(n)).padStart(2, "0"), up = (s) => `${two(s / 3600)}:${two((s / 60) % 60)}:${two(s % 60)}`;
export function renderAi(box) {
  const s = currentSession(), ops = hasSection("command") || hasSection("sso");
  box.innerHTML = `<div class="hud" id="hud"><i class="hud-flag"></i><i class="hud-house"></i><i class="hud-line"></i>
    <header class="hud-h"><div class="hx hud-t"><div><img src="assets/argus/jelveny.webp" alt="" width="54" height="54"><span><b id="hd-t"></b><em id="hd-s"></em></span></div></div><div class="hud-r"><b id="hd-c"></b><span id="hd-d"></span><button id="hd-f">Teljes képernyő</button></div></header>
    <div class="hud-l"><section class="hx"><div><h3 id="hd-lt"></h3><dl id="hd-l"></dl></div></section><section class="hx"><div><h3>Folyamatos figyelés</h3><div id="hd-w"></div></div></section></div>
    <div class="hud-m"><canvas id="hd-star"></canvas><p id="hd-sub" aria-live="polite"></p></div>
    <div class="hud-x"><section class="hx hud-chat"><div><h3 id="hd-rt"></h3><dl id="hd-r"></dl><div class="ag-log" id="hd-log"></div></div></section><section class="hx hud-mini"><div><figure><canvas id="hd-map"></canvas><figcaption>Los Santos</figcaption></figure><figure><canvas id="hd-rad"></canvas><figcaption id="hd-rc"></figcaption></figure></div></section></div>
    <div class="hx hud-b"><div><strong id="hd-st"></strong><div class="ag-bar" id="hd-bar"></div></div></div><footer class="hud-f"><span>EST. 1865</span><i></i><span>GTA-szerepjátékhoz készült, nem az amerikai hivatal oldala</span></footer></div>`;
  const $ = (i) => document.getElementById(i), root = $("hud"), set = (i, t) => { const e = $(i); if (e && e.textContent !== t) e.textContent = t; };
  hud($("hd-star")); mountChat($("hd-log"), $("hd-bar")); $("hd-f").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : root.requestFullscreen?.().catch(() => {}));
  const map = new Image(); map.src = "assets/maps/sat-2048.webp"; let rows = "", rrows = "";
  const dl = (r) => r.slice(0, 9).map((x) => `<div><dt>${esc(x.nev)}</dt><dd style="color:${C[x.szin] || C.feher}">${esc(x.ertek)}</dd></div>`).join("");
  const sys = () => { const on = live.mode === "live", all = ops ? plans() : [], l = all.filter((p) => p.status === "ELO"), a = ALERT[sso().alert]; return [
    { nev: "Rendszer", ertek: argus.feed.some((f) => f.lvl === "hiba" && !f.key.startsWith("terv:")) ? "Riasztás" : "Működik", szin: argus.feed.some((f) => f.lvl === "hiba" && !f.key.startsWith("terv:")) ? "piros" : "zold" }, { nev: "Kapcsolat", ertek: !on ? "Helyi mód" : !live.connected ? "Újracsatlakozás" : live.rtt == null ? "Élő" : `Élő, ${live.rtt} ms`, szin: !on ? "arany" : live.connected ? "zold" : "piros" },
    { nev: "AI-mag", ertek: argus.engine() === "claude" ? "Claude Opus 5.6" : "Beépített szabályok", szin: argus.engine() === "claude" ? "zold" : "arany" }, { nev: "Jogosultság", ertek: ROLES[s.role]?.label || s.role, szin: "feher" }, ...(on ? [{ nev: "Bent van", ertek: `${live.users.length} fő`, szin: "feher" }] : []),
    ...(ops ? [{ nev: "Élő művelet", ertek: String(l.length), szin: l.length ? "arany" : "feher" }, { nev: "Terv", ertek: String(all.filter((p) => p.status === "TERV").length), szin: "feher" }] : []), ...(hasSection("sso") ? [{ nev: "SSO", ertek: a[0], szin: { NORMAL: "zold", EMELT: "arany", AZONNALI: "piros" }[sso().alert] }] : []), { nev: "Üzemidő", ertek: up((Date.now() - argus.started) / 1000), szin: "feher" }]; };
  const paint = () => {
    const h = argus.hud, d = new Date(); set("hd-t", h.cim || "U.S. SECRET SERVICE"); set("hd-s", h.alcim || "ARGUS – MESTERSÉGES INTELLIGENCIA"); set("hd-c", `${s.usssId} // ${live.mode === "live" && live.connected ? "ÉLŐ KAPCSOLAT" : live.mode === "live" ? "NINCS KAPCSOLAT" : "HELYI MÓD"}`); set("hd-d", d.toLocaleString("hu-HU", { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }));
    set("hd-lt", h.bal?.cim || "Rendszerállapot"); const r = dl(h.bal?.sorok?.length ? h.bal.sorok : sys()); if (r !== rows) { rows = r; $("hd-l").innerHTML = r; } set("hd-rt", h.jobb?.cim || "Beszélgetés"); const q = h.jobb ? dl(h.jobb.sorok) : ""; if (q !== rrows) { rrows = q; $("hd-r").innerHTML = q; }
    set("hd-st", STATE[argus.state]); root.dataset.s = argus.state; const last = argus.log.at(-1), t = argus.state === "listen" ? argus.partial || "" : h.kozep || (last && (last.role === "argus" || last.role === "alert") ? last.text : last?.role === "tool" ? `${last.text}…` : ""); set("hd-sub", t.length > 240 ? t.slice(0, 238) + "…" : t);
  };
  const feed = () => { const l = ops ? plans().filter((p) => p.status === "ELO") : []; $("hd-w").innerHTML = (l.map((p) => `<a href="#/command/${esc(p.id)}" class="live">${esc(p.name)}<small>${esc(p.phases[p.phase]?.text || "")}, ${Math.max(0, Math.round(elapsed(p)))}. perc</small></a>`).join("") + argus.feed.slice(0, 6).map((f) => `<a href="#/command/${esc(f.plan)}" class="${f.lvl}">${esc(f.text)}<small>${esc(f.name)}</small></a>`).join("")) || `<p>${ops ? "Nincs riasztás. A terveket és az élő műveleteket folyamatosan figyelem." : "A műveletekhez nincs hozzáférésed."}</p>`; };
  const fitc = (c) => { const k = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (c.width !== Math.round(w * k)) { c.width = Math.round(w * k); c.height = Math.round(h * k); } const x = c.getContext("2d"); x.setTransform(k, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h); return [x, w, h]; };
  const minis = (t) => {
    if (!document.contains(root)) return; requestAnimationFrame(minis); if (t - (minis.t || 0) < 60) return; minis.t = t; const act = ops ? plans().filter((p) => p.status === "ELO" || (p.status === "TERV" && mainRoute(p))).slice(0, 6) : [], L = act.find((p) => p.status === "ELO");
    { const [x, w, h] = fitc($("hd-map")), m = Math.min(w / 2400, h / 3260), W = 2400 * m, H = 3260 * m, ox = (w - W) / 2, oy = (h - H) / 2; if (map.width) { x.globalAlpha = .62; x.filter = "grayscale(1) contrast(1.15)"; x.drawImage(map, ox, oy, W, H); x.filter = "none"; x.globalAlpha = 1; } act.forEach((p) => { const r = mainRoute(p)?.pts; if (!r) return; x.strokeStyle = p.status === "ELO" ? "#ffb83e" : "rgba(255,184,62,.45)"; x.lineWidth = p.status === "ELO" ? 2 : 1; x.beginPath(); r.forEach((q, i) => { const [u, v] = toUV(...q); i ? x.lineTo(ox + u * W, oy + v * H) : x.moveTo(ox + u * W, oy + v * H); }); x.stroke(); }); if (L) units(L.id).forEach((u) => { const [a, b] = toUV(u.x, u.y); x.fillStyle = UNIT[u.st][1]; x.beginPath(); x.arc(ox + a * W, oy + b * H, 2.6, 0, 7); x.fill(); }); }
    { const [x, w, h] = fitc($("hd-rad")), R = Math.min(w, h) / 2 - 3, a = (t / 1400) % 6.2832, U = L ? units(L.id) : []; x.translate(w / 2, h / 2); x.strokeStyle = "rgba(255,190,84,.35)"; [1, .72, .44, .18].forEach((r) => { x.beginPath(); x.arc(0, 0, R * r, 0, 7); x.stroke(); }); x.beginPath(); x.moveTo(-R, 0); x.lineTo(R, 0); x.moveTo(0, -R); x.lineTo(0, R); x.stroke(); for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(255,190,84,${.5 * (1 - i / 26)})`; x.beginPath(); x.moveTo(0, 0); x.lineTo(Math.cos(a - i * .03) * R, Math.sin(a - i * .03) * R); x.stroke(); }
      if (U.length) { const cx = U.reduce((q, u) => q + u.x, 0) / U.length, cy = U.reduce((q, u) => q + u.y, 0) / U.length, far = Math.max(120, ...U.map((u) => Math.hypot(u.x - cx, u.y - cy))); U.forEach((u) => { x.fillStyle = UNIT[u.st][1]; x.beginPath(); x.arc(((u.x - cx) / far) * R * .85, (-(u.y - cy) / far) * R * .85, 3, 0, 7); x.fill(); }); set("hd-rc", `${U.length} egység, ${Math.round(far)} m`); } else set("hd-rc", "Nincs élő egység"); }
  };
  requestAnimationFrame(minis); paint(); feed(); if (live.connected) ping();
  const off = onArgus((t) => { if (!document.contains(root)) return off(); paint(); if (t === "feed") feed(); }), off2 = onLive((t) => { if (!document.contains(root)) return off2(); paint(); if (t === "change") feed(); });
  let n = 0; const iv = setInterval(() => { if (!document.contains(root)) return clearInterval(iv); paint(); if (++n % 5 === 0) { feed(); if (live.connected) ping(); } }, 1000);
}
