/* ==========================================================================
   U.S.S.S. ELITE TRAINING SYSTEM — APP ENTRY
   ========================================================================== */

import { seedIfNeeded, globalSearch, getCustomCss, SECTIONS, syncSharedDataFromGithub } from "./store.js?v=114";
import { isAuthenticated, currentSession, logout, hasSection, isSuperAdmin, ROLES, storeLiveSession } from "./auth.js?v=114";
import { live, probe, connect, onLive, poke, token as liveToken } from "./live.js?v=114";
import { mountArgus } from "./argus-dock.js?v=114";
import { registerRoute, resolve, startRouter, navigate, currentPath, solo, openWindow } from "./router.js?v=114";
import { esc, sealMark, closeModal, applyBranding, toast } from "./utils.js?v=114";
import { renderLogin } from "./pages/login.js?v=114";
import { renderDashboard } from "./pages/dashboard.js?v=114";
import { renderPersonnelList } from "./pages/personnel.js?v=114";
import { renderProfile } from "./pages/profile.js?v=114";
import { renderMatrix } from "./pages/matrix.js?v=114";
import { renderInstructors } from "./pages/instructors.js?v=114";
import { renderProtocolsList, renderProtocolDetail } from "./pages/protocols.js?v=114";
import { renderTrainingPlansList, renderTrainingPlanDetail } from "./pages/plans.js?v=114";
import { renderLocationsList, renderLocationDetail } from "./pages/locations.js?v=114";
import { renderRecruitmentHub, renderApplicantDetail } from "./pages/recruitment.js?v=114";
import { renderExamList, renderExamDetail } from "./pages/exam.js?v=114";
import { renderAdmin } from "./pages/admin.js?v=114";
import { renderOperations } from "./pages/operations.js?v=114";
import { renderReadiness } from "./pages/readiness.js?v=114";
import { renderInvestigationList, renderInvestigationDetail } from "./pages/investigations.js?v=114";
import { renderCovertOpList, renderCovertOpDetail } from "./pages/covert-ops.js?v=114";
import { renderRanks } from "./pages/rangletra.js?v=114";
import { renderChannelsCategories, renderChannelsCategory, renderChannelsDoc } from "./pages/channels.js?v=114";
import { renderTrainingCenterCategories, renderTrainingCenterCategory } from "./pages/training-center.js?v=114";

seedIfNeeded();
applyCustomCss();
applyBranding(document.body, "hero-main");

export function applyCustomCss() {
  let styleEl = document.getElementById("custom-css");
  if (!styleEl) {
    styleEl = document.createElement("style");
    styleEl.id = "custom-css";
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = getCustomCss();
}

const root = document.getElementById("root");

/* A NAV a SECTIONS katalógusból épül fel (lásd store.js) — így a menü, a
   route-védelem és az admin jogosultság-kezelő űrlap sosem futhat szét. */
const NAV = Object.values(
  SECTIONS.reduce((groups, s) => {
    (groups[s.group] ||= { group: s.group, items: [] }).items.push({
      path: "/" + s.id, label: s.label, icon: s.icon, section: s.id,
    });
    return groups;
  }, {})
);
/* A nyomozati részleget csak az látja, akit az auth.js canInvestigate beenged; kiosztani nem lehet. */
{ const g = NAV.find((x) => x.items.some((i) => i.section === "sso")); g.items.splice(g.items.findIndex((i) => i.section === "sso") + 1, 0, { path: "/nyomozas", label: "SSO nyomozati részleg", icon: "⚿", section: "nyomozas" }); }
/* A ranglétrát minden bejelentkezett ember látja. */
{ const g = NAV.find((x) => x.items.some((i) => i.section === "personnel")) || NAV[0]; g.items.splice(g.items.findIndex((i) => i.section === "personnel") + 1, 0, { path: "/rangletra", label: "Ranglétra", icon: "≣", section: null }); }

function pageTitleFor(path) {
  if (path.startsWith("/personnel/")) return { crumb: "Állomány", title: "Személyi profil" };
  if (path.startsWith("/protocols/")) return { crumb: "Jegyzőkönyvek", title: "Jegyzőkönyv részletei" };
  if (path.startsWith("/plans/")) return { crumb: "Kiképzési tervek", title: "Kiképzési terv részletei" };
  if (path.startsWith("/recruitment/")) return { crumb: "Felvételi", title: "Jelentkező részletei" };
  if (path.startsWith("/exam/")) return { crumb: "Felvételi Vizsga", title: "Vizsga részletei" };
  if (path.startsWith("/locations/")) return { crumb: "Objektumok", title: "Helyszín részletei" };
  if (path.startsWith("/operations/")) return { crumb: "Command Center", title: "Operációs központ" };
  if (path.startsWith("/investigations/")) return { crumb: "Belső Vizsgálatok", title: "Vizsgálat részletei" };
  if (path.startsWith("/covert-ops/")) return { crumb: "Fedett Műveletek", title: "Művelet részletei" };
  if (path === "/channels") return { crumb: "Csatornák", title: "Csatornák" };
  if (path.startsWith("/channels/")) return { crumb: "Csatornák", title: "Dokumentum" };
  if (path === "/training-center") return { crumb: "Training Center", title: "Training Center" };
  if (path.startsWith("/training-center/")) return { crumb: "Training Center", title: "Kategória" };
  if (path.startsWith("/command")) return { crumb: "Művelet és AI", title: "Műveleti központ" };
  if (path.startsWith("/sso")) return { crumb: "Művelet és AI", title: "SSO – State Special Operations" };
  if (path.startsWith("/nyomozas")) return { crumb: "SSO", title: "Nyomozati részleg" };
  if (path.startsWith("/ai")) return { crumb: "Művelet és AI", title: "PRAETOR AI-parancsnok" };
  if (path.startsWith("/map")) return { crumb: "Művelet és AI", title: "Művelettervező" };
  const flat = NAV.flatMap((g) => g.items);
  const found = flat.find((i) => i.path === path);
  return found ? { crumb: found.label, title: found.label } : { crumb: "", title: "U.S.S.S." };
}

function classificationRibbon(text) {
  return `<div class="global-classification"><span>${esc(text)}</span></div>`;
}

function renderShell() {
  const session = currentSession();
  document.body.classList.toggle("solo", solo);
  root.innerHTML = `
    ${classificationRibbon(`U.S.S.S. // RESTRICTED SYSTEM — ${ROLES[session.role]?.label || session.role} CLEARANCE // ${session.usssId}`)}
    <div class="app-shell">
      <aside class="sidebar" id="sidebar">
        <div class="brand">
          <div class="brand-seal">${sealMark(44)}</div>
          <div>
            <div class="brand-name">U.S.S.S. COMMAND</div>
            <div class="brand-sub">Védelmi Műveletek</div>
          </div>
        </div>
        <nav id="nav-root" style="flex:1; overflow-y:auto;"></nav>
        <div class="sidebar-footer">
          <div class="session-card">
            <div class="session-name">${esc(session.name)}</div>
            <div class="session-role">${esc(ROLES[session.role]?.label || session.role)} · ${esc(session.usssId)}</div>
          </div>
          <a href="#" id="logout-btn" class="logout-link">Kijelentkezés</a>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="menu-toggle" id="menu-toggle">☰</button>
          <div class="page-heading">
            <div class="crumb" id="crumb"></div>
            <h1 id="page-title"></h1>
          </div>
          <div class="search-wrap">
            <span class="ic">⌕</span>
            <input id="global-search" type="text" placeholder="Keresés: név, USSS ID, modul, jegyzőkönyv, helyszín…" autocomplete="off" />
            <div id="search-results" style="display:none;"></div>
          </div>
          <button class="win-btn" id="win-btn">${solo ? "Teljes menü" : "Külön ablak"}</button>
          <span class="live-pill" id="live-pill"></span>
        </header>
        <main class="content" id="content"></main>
      </div>
    </div>
  `;

  renderNav();
  livePill();
  mountArgus();

  document.getElementById("logout-btn").addEventListener("click", (e) => {
    e.preventDefault();
    logout();
    boot();
  });
  const pop = (path) => { if (!openWindow(path)) toast("A böngésző letiltotta az új ablakot. A címsor jobb szélén engedélyezheted.", "warn"); };
  document.getElementById("win-btn").addEventListener("click", () => { if (solo) window.location.href = `${window.location.pathname}#${currentPath()}`; else pop(currentPath()); });
  document.getElementById("nav-root").addEventListener("click", (e) => { const b = e.target.closest("[data-win]"); if (b) { e.preventDefault(); e.stopPropagation(); pop(b.dataset.win); } });
  document.getElementById("menu-toggle").addEventListener("click", () => {
    document.getElementById("sidebar").classList.toggle("open");
  });

  // Telefonon a menü választás után vagy mellé koppintva becsukódik.
  root.onclick = (e) => { const s = document.getElementById("sidebar"); if (s?.classList.contains("open") && !e.target.closest("#menu-toggle") && (!s.contains(e.target) || e.target.closest(".nav-link"))) s.classList.remove("open"); };
  const searchInput = document.getElementById("global-search");
  const searchResults = document.getElementById("search-results");
  searchInput.addEventListener("input", () => {
    const q = searchInput.value;
    if (!q.trim()) { searchResults.style.display = "none"; return; }
    renderSearchResults(globalSearch(q), searchResults);
  });
  document.addEventListener("click", (e) => {
    if (!e.target.closest(".search-wrap")) searchResults.style.display = "none";
  });
}

function renderSearchResults(results, container) {
  const total = results.personnel.length + results.modules.length + results.protocols.length + results.locations.length + (results.operations || []).length + (results.plans || []).length;
  if (!total) {
    container.innerHTML = `<div class="search-results"><div class="sr-empty">Nincs találat.</div></div>`;
    container.style.display = "block";
    return;
  }
  const block = (label, items, render) => items.length ? `
    <div class="sr-group">
      <div class="sr-label">${esc(label)}</div>
      ${items.slice(0, 5).map(render).join("")}
    </div>` : "";

  container.innerHTML = `<div class="search-results">
    ${block("Állomány", results.personnel, (p) => `<div class="sr-item" data-nav="/personnel/${esc(p.usssId)}"><span>${esc(p.name)}</span><span class="text-low small">${esc(p.usssId)}</span></div>`)}
    ${block("Modulok", results.modules, (m) => `<div class="sr-item" data-nav="/matrix"><span>${esc(m.code)} — ${esc(m.name)}</span></div>`)}
    ${block("Jegyzőkönyvek", results.protocols, (p) => `<div class="sr-item" data-nav="/protocols/${esc(p.id)}"><span>${esc(p.id)}</span><span class="text-low small">${esc(p.moduleCode)}</span></div>`)}
    ${block("Kiképzési tervek", results.plans || [], (p) => `<div class="sr-item" data-nav="/plans/${esc(p.id)}"><span>${esc(p.title)}</span><span class="text-low small">${esc(p.id)}</span></div>`)}
    ${block("Helyszínek", results.locations, (l) => `<div class="sr-item" data-nav="/locations/${esc(l.id)}"><span>${esc(l.name)}</span></div>`)}
    ${block("Command Center", results.operations || [], (r) => `<div class="sr-item" data-nav="/operations/${esc(r.type)}"><span>${esc(r.title)}</span><span class="text-low small">${esc(r.id)}</span></div>`)}
  </div>`;
  container.style.display = "block";
  container.querySelectorAll("[data-nav]").forEach((it) =>
    it.addEventListener("click", () => {
      navigate(it.getAttribute("data-nav"));
      container.style.display = "none";
      document.getElementById("global-search").value = "";
    })
  );
}

function renderNav() {
  const navRoot = document.getElementById("nav-root");
  const path = currentPath();
  navRoot.innerHTML = NAV.map((group) => {
    const items = group.items.filter((i) => !i.section || hasSection(i.section));
    if (!items.length) return "";
    return `
      <div class="nav-group">
        <div class="nav-group-label">${esc(group.group)}</div>
        ${items.map((i) => `
          <div class="nav-row"><a href="#${i.path}" class="nav-link ${(path === i.path || path.startsWith(i.path + "/")) ? "active" : ""}">
            <span class="ic">${i.icon}</span>${esc(i.label)}
          </a><button class="nav-win" data-win="${i.path}" title="Megnyitás külön ablakban" aria-label="${esc(i.label)} külön ablakban">↗</button></div>`).join("")}
      </div>`;
  }).join("") + (isSuperAdmin() ? `
      <div class="nav-group">
        <div class="nav-group-label">Csak Super Admin</div>
        <a href="#/channels" class="nav-link ${path === "/channels" || path.startsWith("/channels/") ? "active" : ""}">
          <span class="ic">▧</span>Csatornák
        </a>
        <a href="#/training-center" class="nav-link ${path === "/training-center" || path.startsWith("/training-center/") ? "active" : ""}">
          <span class="ic">🎓</span>Training Center
        </a>
        <a href="#/covert-ops" class="nav-link ${path === "/covert-ops" || path.startsWith("/covert-ops/") ? "active" : ""}">
          <span class="ic">◐</span>Fedett Műveletek
        </a>
      </div>` : "");
}

/* ---------- Routes -------------------------------------------------- */
registerRoute("/dashboard", () => renderDashboard(document.getElementById("content")));
registerRoute("/personnel", () => renderPersonnelList(document.getElementById("content")));
registerRoute("/personnel/:id", (p) => renderProfile(document.getElementById("content"), p.id));
registerRoute("/matrix", () => renderMatrix(document.getElementById("content")));
registerRoute("/instructors", () => renderInstructors(document.getElementById("content")));
registerRoute("/protocols", () => renderProtocolsList(document.getElementById("content")));
registerRoute("/protocols/:id", (p) => renderProtocolDetail(document.getElementById("content"), p.id));
registerRoute("/plans", () => renderTrainingPlansList(document.getElementById("content")));
registerRoute("/plans/:id", (p) => renderTrainingPlanDetail(document.getElementById("content"), p.id));
registerRoute("/recruitment", () => renderRecruitmentHub(document.getElementById("content")));
registerRoute("/recruitment/:id", (p) => renderApplicantDetail(document.getElementById("content"), p.id));
registerRoute("/exam", () => renderExamList(document.getElementById("content")));
registerRoute("/exam/:id", (p) => renderExamDetail(document.getElementById("content"), p.id));
registerRoute("/locations", () => renderLocationsList(document.getElementById("content")));
registerRoute("/locations/:id", (p) => renderLocationDetail(document.getElementById("content"), p.id));
registerRoute("/admin", () => renderAdmin(document.getElementById("content")));
registerRoute("/readiness", () => renderReadiness(document.getElementById("content")));
registerRoute("/operations/:type", (p) => renderOperations(document.getElementById("content"), p.type));
registerRoute("/investigations", () => renderInvestigationList(document.getElementById("content")));
registerRoute("/investigations/:id", (p) => renderInvestigationDetail(document.getElementById("content"), p.id));
registerRoute("/covert-ops", () => renderCovertOpList(document.getElementById("content")));
registerRoute("/covert-ops/:id", (p) => renderCovertOpDetail(document.getElementById("content"), p.id));
registerRoute("/channels", () => renderChannelsCategories(document.getElementById("content")));
registerRoute("/channels/:categoryId", (p) => renderChannelsCategory(document.getElementById("content"), p.categoryId));
registerRoute("/channels/:categoryId/:docId", (p) => renderChannelsDoc(document.getElementById("content"), p.categoryId, p.docId));
registerRoute("/training-center", () => renderTrainingCenterCategories(document.getElementById("content")));
registerRoute("/training-center/:categoryId", (p) => renderTrainingCenterCategory(document.getElementById("content"), p.categoryId));

/* A nagy, térképes oldalak csak akkor töltődnek le, amikor megnyitják őket. */
const lazy = (file, fn) => (p) => {
  const box = document.getElementById("content");
  box.innerHTML = `<div class="empty-state"><h3>Betöltés…</h3></div>`;
  const at = currentPath();
  import(file).then((m) => { if (currentPath() === at) m[fn](box, p); }).catch((e) => {
    console.error(e);
    box.innerHTML = `<div class="empty-state"><h3>Nem sikerült betölteni az oldalt</h3><p>Frissítsd a böngészőt, és próbáld újra.</p></div>`;
  });
};
registerRoute("/rangletra", () => renderRanks());
registerRoute("/command", lazy("./pages/command.js?v=114", "renderCommand"));
registerRoute("/command/:id", lazy("./pages/command.js?v=114", "renderCommand"));
registerRoute("/map", lazy("./pages/map.js?v=114", "renderMapPage"));
registerRoute("/map/:id", lazy("./pages/map.js?v=114", "renderMapPage"));
registerRoute("/sso", lazy("./pages/sso.js?v=114", "renderSso"));
registerRoute("/nyomozas", lazy("./pages/nyomozas.js?v=114", "renderNyomozas"));
registerRoute("/nyomozas/:id", lazy("./pages/nyomozas.js?v=114", "renderUgy"));
registerRoute("/ai", lazy("./pages/ai.js?v=114", "renderAi"));

/* Az útvonal első (operations esetén első két) szegmenséből számolja ki,
   melyik "szoba" felel meg neki — ugyanaz az id, mint a SECTIONS-ban. */
function sectionForPath(path) {
  const clean = path.replace(/^\//, "");
  const first = clean.split("/")[0];
  if (first === "operations") return clean.split("/").slice(0, 2).join("/");
  if (first === "exam") return "recruitment";
  return first;
}

function onRouteChange() {
  if (!isAuthenticated()) { boot(); return; }
  document.getElementById("sidebar")?.classList.remove("open");
  const match = resolve();
  const content = document.getElementById("content");
  if (!content) return;
  const { crumb, title } = pageTitleFor(currentPath());
  document.getElementById("crumb").textContent = crumb;
  document.getElementById("page-title").textContent = title;
  renderNav();
  if (!match) { navigate("/dashboard"); return; }
  const section = sectionForPath(currentPath());
  const superAdminOnly = section === "training-center" || section === "channels" || section === "covert-ops";
  const allowed = superAdminOnly ? isSuperAdmin() : section === "rangletra" || hasSection(section);
  if (!allowed) {
    content.innerHTML = `<div class="denied"><div class="ic">⚠</div><h3>Hozzáférés megtagadva</h3><p class="text-low">Ehhez a részhez nincs jogosultságod. Kérj hozzáférést egy adminisztrátortól.</p></div>`;
    return;
  }
  content.innerHTML = "";
  match.handler(match.params);
}

function boot() {
  if (!isAuthenticated()) {
    renderLogin(root, async () => { if (live.mode === "live") await connect(); boot(); });
    return;
  }
  renderShell();
  if (started) onRouteChange(); else { started = true; startRouter(onRouteChange); }
}
let started = false;

function livePill() {
  const el = document.getElementById("live-pill");
  if (!el) return;
  const on = live.mode === "live";
  el.className = "live-pill " + (!on ? "lp-local" : live.connected ? "lp-on" : "lp-off");
  el.textContent = !on ? "Helyi mód" : !live.connected ? "Újracsatlakozás…" : live.pending ? "Mentés…" : `Élő · ${live.users.length} fő`;
  el.title = !on ? "A közös szerver még nincs beüzemelve: az adatok ebben a böngészőben maradnak." : live.users.map((u) => u.name).join(", ");
}

/* Ha más módosít valamit, a nyitott oldal magától frissül — kivéve, ha épp
   gépelsz vagy nyitva van egy űrlap; akkor megvárja, amíg végzel. */
let stale = false;
const busy = () => {
  const a = document.activeElement;
  return !!document.getElementById("modal-overlay") || (a && document.getElementById("content")?.contains(a) && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName));
};
const ownRefresh = () => /^\/(command|sso|nyomozas|ai|map)/.test(currentPath());
onLive((type, data) => {
  if (type === "state") livePill();
  if (type === "session") { storeLiveSession(data); if (document.getElementById("nav-root")) renderNav(); }
  if (type === "error") toast(data, "warn");
  if (type === "auth") { logout(); boot(); }
  if (type === "change" && started && isAuthenticated() && !ownRefresh()) stale = true;
});
setInterval(() => {
  if (!stale || busy()) return;
  stale = false;
  const y = document.querySelector(".main")?.scrollTop || window.scrollY;
  onRouteChange();
  window.scrollTo(0, y);
}, 400);

/* Az Állomány és a Hozzáférési kódok mostantól GitHub-on, megosztva élnek
   (lásd store.js syncSharedDataFromGithub) — ezt itt, még az első render
   ELŐTT lefuttatjuk, hogy mindenki a legfrissebb, közös adatokat lássa,
   ne egy esetleg elavult helyi másolatot. Ha nincs net / GitHub nem
   elérhető, a függvény csendben meghagyja a helyi másolatot, és az app
   ugyanúgy elindul azzal. */
(async () => {
  await probe();
  if (live.mode === "live") {
    // Élő módban csak a szerver által kiadott belépés érvényes.
    if (isAuthenticated() && !(liveToken() && (await connect()))) logout();
  } else await syncSharedDataFromGithub();
  boot();
})();
/* Ugyanennek a böngészőnek egy másik ablaka mentett: ez az ablak is frissül, a térkép helyzete megmarad. */
window.addEventListener("storage", (e) => {
  if (!isAuthenticated() || live.mode === "live" || !e.key?.startsWith("usss_ets_v7_") || e.key.endsWith("audit_log")) return;
  poke([e.key.slice(12)]);
});

/* Globális gyorsbillentyűk: "/" a kereséshez, Esc a modál/keresés záráshoz. */
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (document.getElementById("modal-overlay")) { closeModal(); return; }
    const results = document.getElementById("search-results");
    if (results && results.style.display !== "none") { results.style.display = "none"; document.getElementById("global-search")?.blur(); }
    return;
  }
  if (e.key !== "/") return;
  const active = document.activeElement;
  const typing = active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT" || active.isContentEditable);
  if (typing) return;
  const search = document.getElementById("global-search");
  if (!search) return;
  e.preventDefault();
  search.focus();
});
