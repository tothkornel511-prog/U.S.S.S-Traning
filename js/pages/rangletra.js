/* RANGLÉTRA – ki kinek a felettese, mi a dolga, és most ki tölti be a tisztséget. */
import { getPersonnel } from "../store.js?v=113";
import { hasSection } from "../auth.js?v=113";
import { esc } from "../utils.js?v=113";
import { GROUPS, RANKS, holders, boss, rankOf, rankIndex } from "../rangok.js?v=113";

export function renderRanks(box = document.getElementById("content")) {
  const P = getPersonnel(), link = hasSection("personnel"), rest = P.filter((p) => !rankOf(p.position)).sort((a, b) => rankIndex(a.position) - rankIndex(b.position) || a.name.localeCompare(b.name, "hu"));
  const who = (p, post) => { const t = `${esc(p.name)}${post ? `<small>${esc(post)}</small>` : ""}`; return link ? `<a class="rl-p" href="#/personnel/${esc(p.usssId)}">${t}</a>` : `<span class="rl-p">${t}</span>`; };
  const card = (r) => { const h = holders(r, P), b = boss(r); return `<article class="rl-c" id="rang-${r.id}"><header><span class="rl-n">${r.n}</span><div><h3>${esc(r.hu)}</h3><p>${esc(r.en)}</p></div></header><ul>${r.d.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>${r.no ? `<div class="rl-no"><b>Fontos</b>${r.no.map((x) => `<span>${esc(x)}</span>`).join("")}</div>` : ""}<footer><div class="rl-w">${h.map((p) => who(p, p.position !== r.hu && !/secretary of homeland/i.test(p.position) ? p.position : /special operations/i.test(p.position) ? "az SSO vezetője is" : "")).join("") || `<em>Nincs betöltve</em>`}</div>${b ? `<small>Felettese: ${esc(b)}</small>` : ""}${r.v ? `<small class="rl-v">Kiemelten védett személy</small>` : ""}</footer></article>`; };
  box.innerHTML = `<div class="rl">${GROUPS.map(([g, n]) => `<section class="rl-g rl-${g}"><h2>${n}</h2><div class="rl-r">${RANKS.filter((r) => r.g === g).map(card).join("")}</div></section>`).join("")}${rest.length ? `<section class="rl-g"><h2>További beosztások</h2><div class="rl-e">${rest.map((p) => who(p, p.position || "Nincs beosztás")).join("")}</div></section>` : ""}</div>`;
}
