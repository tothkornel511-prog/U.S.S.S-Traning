/* PRAETOR minden oldalon: jobb alsó jelvény, kattintásra beszélgetőablak. */
import { hasSection } from "./auth.js?v=106";
import { currentPath } from "./router.js?v=106";
import { argus, onArgus, ask, watch } from "./argus/engine.js?v=106";
import { hud } from "./argus/hud.js?v=106";
import { mountChat, STATE } from "./argus/chat.js?v=106";
let box = null, off = null;
export function mountArgus() {
  box?.remove(); off?.(); box = null; if (!hasSection("ai")) return;
  box = document.createElement("div"); box.className = "ag-dock"; box.innerHTML = `<section class="ag-win" hidden aria-label="PRAETOR"><header><b>PRAETOR</b><span></span><a href="#/ai">Nagy kijelző</a><button aria-label="Bezárás">×</button></header><div class="ag-log"></div><div class="ag-bar"></div></section><button class="ag-fab" aria-label="PRAETOR megnyitása"><canvas></canvas></button>`;
  document.getElementById("root").appendChild(box); const win = box.querySelector(".ag-win"), show = (v) => { win.hidden = !v; if (v) win.querySelector(".ag-log").scrollTop = 1e6; };
  hud(box.querySelector("canvas"), { wave: false }); mountChat(win.querySelector(".ag-log"), win.querySelector(".ag-bar")); box.querySelector(".ag-fab").onclick = () => show(win.hidden); win.querySelector("header button").onclick = () => show(false);
  const place = () => { if (!box) return; box.hidden = currentPath() === "/ai"; }, st = () => { box.querySelector("header span").textContent = STATE[argus.state]; box.classList.toggle("busy", argus.state !== "idle"); };
  off = onArgus((t) => { if (!box || !document.contains(box)) return; st(); if (t === "log" && argus.log.at(-1)?.role === "alert" && !box.hidden && innerWidth > 900 && !currentPath().match(/^\/(command|map)\/MV/)) show(true); }); window.addEventListener("hashchange", place); place(); st(); watch();
}
window.addEventListener("argus", (e) => { if (box) { box.querySelector(".ag-win").hidden = false; ask(e.detail); } });
